#pragma once

#include "GameMetrics.hpp"
#include "JsonLogger.hpp"

#include <asio.hpp>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdlib>
#include <deque>
#include <iomanip>
#include <mutex>
#include <random>
#include <sstream>
#include <string>
#include <thread>

namespace obs {

inline std::string generateCorrelationId() {
    thread_local std::mt19937_64 rng(std::random_device{}());
    thread_local std::uniform_int_distribution<uint64_t> dist;
    std::ostringstream oss;
    oss << std::hex << std::setfill('0') << std::setw(16) << dist(rng);
    return oss.str();
}

struct HttpResult {
    int statusCode = 0;
    std::string error;
    bool ok() const { return statusCode >= 200 && statusCode < 300; }
    bool retryable() const { return statusCode == 0 || statusCode == 429 || statusCode >= 500; }
};

class WebApiClient {
public:
    static WebApiClient& instance() {
        static WebApiClient client;
        return client;
    }

    WebApiClient(const WebApiClient&) = delete;
    WebApiClient& operator=(const WebApiClient&) = delete;

    void initFromEnv() {
        const char* envHost = std::getenv("WEBAPI_HOST");
        const char* envPort = std::getenv("WEBAPI_PORT");
        init(envHost ? envHost : "webapi", envPort ? envPort : "5098");
    }

    void init(std::string host, std::string port) {
        std::lock_guard<std::mutex> lock(queueMutex_);
        if (started_) return;
        host_ = std::move(host);
        port_ = std::move(port);
        stopRequested_ = false;
        started_ = true;
        worker_ = std::thread(&WebApiClient::workerLoop, this);
    }

    // Asynchroniczne zamknięcie pokoju (wywoływane z onClose Hosta)
    void enqueueCloseRoom(const std::string& pin) {
        enqueueTask("rooms_close", "/api/rooms/" + pin + "/close", "");
    }

    // Asynchroniczny zapis rysunku rundy
    void enqueueSaveRound(const std::string& jsonPayload) {
        enqueueTask("history_save_round", "/api/history/save-round", jsonPayload);
    }

    // Synchroniczne zamknięcie przy graceful shutdown (krótki timeout)
    bool closeRoomSync(const std::string& pin, int timeoutSeconds = 2) {
        const std::string corrId = generateCorrelationId();
        const auto res = postOnce("/api/rooms/" + pin + "/close", "", timeoutSeconds, corrId);
        if (res.ok()) {
            GameMetrics::instance().incWebApiSuccess("rooms_close");
            JsonLogger::instance().info("Zamknieto pokoj na WebApi (shutdown)", {
                {"event", "webapi_close_room"},
                {"pin", pin},
                {"correlationId", corrId},
                {"status", std::to_string(res.statusCode)}
            });
            return true;
        }
        GameMetrics::instance().incWebApiFailure("rooms_close");
        JsonLogger::instance().warn("Nie udalo sie zamknac pokoju przy shutdown", {
            {"event", "webapi_close_room_failed"},
            {"pin", pin},
            {"correlationId", corrId},
            {"status", std::to_string(res.statusCode)},
            {"error", res.error}
        });
        return false;
    }

    void shutdown() {
        std::thread toJoin;
        {
            std::lock_guard<std::mutex> lock(queueMutex_);
            if (!started_) return;
            stopRequested_ = true;
            started_ = false;
            toJoin = std::move(worker_);
        }
        cv_.notify_all();
        if (toJoin.joinable()) {
            toJoin.join();
        }
    }

    ~WebApiClient() { shutdown(); }

private:
    WebApiClient() = default;

    struct Task {
        std::string metricName;
        std::string path;
        std::string body;
        std::string correlationId;
    };

    enum class BreakerState { Closed, Open, HalfOpen };

    static constexpr std::size_t kMaxQueueSize = 256;
    static constexpr int kMaxAttempts = 3;
    static constexpr int kFailureThreshold = 5;
    static constexpr std::chrono::seconds kOpenCooldown{20};

    void enqueueTask(std::string metricName, std::string path, std::string body) {
        {
            std::lock_guard<std::mutex> lock(queueMutex_);
            if (!started_) return;
            if (queue_.size() >= kMaxQueueSize) {
                GameMetrics::instance().incWebApiFailure(metricName);
                JsonLogger::instance().warn("Kolejka WebApi pelna — odrzucam zadanie", {
                    {"event", "webapi_queue_full"},
                    {"endpoint", metricName}
                });
                return;
            }
            queue_.push_back(Task{
                std::move(metricName),
                std::move(path),
                std::move(body),
                generateCorrelationId()
            });
            GameMetrics::instance().setWebApiQueueDepth(static_cast<int64_t>(queue_.size()));
        }
        cv_.notify_one();
    }

    bool allowRequest() {
        std::lock_guard<std::mutex> lock(cbMutex_);
        if (cbState_ == BreakerState::Closed) return true;
        if (cbState_ == BreakerState::Open) {
            if (std::chrono::steady_clock::now() >= openUntil_) {
                cbState_ = BreakerState::HalfOpen;
                halfOpenProbeInFlight_ = true;
                return true;
            }
            return false;
        }
        // HalfOpen: przepuszczamy tylko jedno zadanie testowe naraz
        if (!halfOpenProbeInFlight_) {
            halfOpenProbeInFlight_ = true;
            return true;
        }
        return false;
    }

    void recordSuccess() {
        std::lock_guard<std::mutex> lock(cbMutex_);
        consecutiveFailures_ = 0;
        halfOpenProbeInFlight_ = false;
        if (cbState_ != BreakerState::Closed) {
            cbState_ = BreakerState::Closed;
            GameMetrics::instance().setCircuitBreakerOpen(false);
            JsonLogger::instance().info("Circuit breaker WebApi zamkniety (usluga odzyskala sprawnosc)", {
                {"event", "circuit_breaker_closed"}
            });
        }
    }

    void recordFailure() {
        std::lock_guard<std::mutex> lock(cbMutex_);
        halfOpenProbeInFlight_ = false;
        ++consecutiveFailures_;
        if (cbState_ == BreakerState::HalfOpen || consecutiveFailures_ >= kFailureThreshold) {
            cbState_ = BreakerState::Open;
            openUntil_ = std::chrono::steady_clock::now() + kOpenCooldown;
            GameMetrics::instance().setCircuitBreakerOpen(true);
            JsonLogger::instance().error("Circuit breaker WebApi OTWARTY — wstrzymuje proby na 20s", {
                {"event", "circuit_breaker_open"},
                {"consecutiveFailures", std::to_string(consecutiveFailures_)}
            });
        }
    }

    HttpResult postOnce(const std::string& path,
                        const std::string& jsonBody,
                        int timeoutSeconds,
                        const std::string& correlationId) const {
        try {
            asio::ip::tcp::iostream stream;
            stream.expires_after(std::chrono::seconds(timeoutSeconds));
            stream.connect(host_, port_);
            if (!stream) {
                return {0, stream.error().message()};
            }

            stream << "POST " << path << " HTTP/1.1\r\n"
                   << "Host: " << host_ << ":" << port_ << "\r\n"
                   << "Content-Type: application/json\r\n"
                   << "X-Correlation-Id: " << correlationId << "\r\n"
                   << "Content-Length: " << jsonBody.size() << "\r\n"
                   << "Connection: close\r\n\r\n"
                   << jsonBody;
            stream.flush();

            std::string statusLine;
            if (!std::getline(stream, statusLine)) {
                return {0, "brak odpowiedzi lub timeout"};
            }

            int statusCode = 0;
            std::string httpVersion;
            std::istringstream iss(statusLine);
            iss >> httpVersion >> statusCode;
            return {statusCode, statusCode == 0 ? "nieprawidlowy naglowek HTTP" : ""};
        } catch (const std::exception& ex) {
            return {0, ex.what()};
        } catch (...) {
            return {0, "nieznany wyjatek sieciowy"};
        }
    }

    void processTask(const Task& task) {
        if (!allowRequest()) {
            GameMetrics::instance().incWebApiFailure(task.metricName);
            JsonLogger::instance().warn("Zadanie odrzucone przez otwarty circuit breaker", {
                {"event", "webapi_circuit_short_circuit"},
                {"endpoint", task.metricName},
                {"correlationId", task.correlationId}
            });
            return;
        }

        HttpResult lastResult;
        for (int attempt = 1; attempt <= kMaxAttempts; ++attempt) {
            const auto t0 = std::chrono::steady_clock::now();
            lastResult = postOnce(task.path, task.body, 3, task.correlationId);
            const auto durationMs = std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - t0).count();

            if (lastResult.ok()) {
                recordSuccess();
                GameMetrics::instance().incWebApiSuccess(task.metricName);
                JsonLogger::instance().info("Synchronizacja WebApi OK", {
                    {"event", "webapi_sync_ok"},
                    {"endpoint", task.metricName},
                    {"status", std::to_string(lastResult.statusCode)},
                    {"durationMs", std::to_string(durationMs)},
                    {"correlationId", task.correlationId}
                });
                return;
            }

            JsonLogger::instance().warn("Nieudana proba HTTP do WebApi", {
                {"event", "webapi_sync_retry"},
                {"endpoint", task.metricName},
                {"attempt", std::to_string(attempt)},
                {"status", std::to_string(lastResult.statusCode)},
                {"error", lastResult.error},
                {"correlationId", task.correlationId}
            });

            if (!lastResult.retryable() || attempt == kMaxAttempts) {
                break;
            }

            // Exponential backoff przerywalny przy shutdown
            const auto backoff = std::chrono::milliseconds(500 * (1 << (attempt - 1)));
            std::unique_lock<std::mutex> lock(queueMutex_);
            if (cv_.wait_for(lock, backoff, [this] { return stopRequested_; })) {
                break;
            }
        }

        // Błędów 4xx (poza 429) nie traktujemy jako awarii usługi w circuit breakerze
        if (lastResult.retryable()) {
            recordFailure();
        }
        GameMetrics::instance().incWebApiFailure(task.metricName);
    }

    void workerLoop() {
        while (true) {
            Task task;
            {
                std::unique_lock<std::mutex> lock(queueMutex_);
                cv_.wait(lock, [this] { return stopRequested_ || !queue_.empty(); });
                if (queue_.empty() && stopRequested_) {
                    break;
                }
                task = std::move(queue_.front());
                queue_.pop_front();
                GameMetrics::instance().setWebApiQueueDepth(static_cast<int64_t>(queue_.size()));
            }
            try {
                processTask(task);
            } catch (const std::exception& ex) {
                JsonLogger::instance().error("Wyjatek w watku WebApiClient", {
                    {"event", "webapi_worker_exception"},
                    {"error", ex.what()}
                });
            } catch (...) {
                JsonLogger::instance().error("Nieznany wyjatek w watku WebApiClient");
            }
        }
    }

    std::string host_ = "webapi";
    std::string port_ = "5098";

    std::mutex queueMutex_;
    std::condition_variable cv_;
    std::deque<Task> queue_;
    bool started_ = false;
    bool stopRequested_ = false;
    std::thread worker_;

    std::mutex cbMutex_;
    BreakerState cbState_ = BreakerState::Closed;
    int consecutiveFailures_ = 0;
    bool halfOpenProbeInFlight_ = false;
    std::chrono::steady_clock::time_point openUntil_{};
};

} // namespace obs