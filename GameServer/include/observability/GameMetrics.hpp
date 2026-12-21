#pragma once

#include <array>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <iomanip>
#include <mutex>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_map>

namespace obs {

inline std::string escapePromLabel(std::string_view input) {
    std::string out;
    out.reserve(input.size());
    for (char c : input) {
        switch (c) {
            case '\\': out += "\\\\"; break;
            case '"':  out += "\\\""; break;
            case '\n': out += "\\n";  break;
            default:   out += c;      break;
        }
    }
    return out;
}

class GameMetrics {
public:
    static GameMetrics& instance() {
        static GameMetrics metrics;
        return metrics;
    }

    GameMetrics(const GameMetrics&) = delete;
    GameMetrics& operator=(const GameMetrics&) = delete;

    // --- Gauges ---
    void setActiveRooms(int64_t count) {
        activeRooms_.store(count < 0 ? 0 : count, std::memory_order_relaxed);
    }
    void incActiveRooms() { activeRooms_.fetch_add(1, std::memory_order_relaxed); }
    void decActiveRooms() {
        auto prev = activeRooms_.fetch_sub(1, std::memory_order_relaxed);
        if (prev <= 0) activeRooms_.store(0, std::memory_order_relaxed);
    }
    int64_t activeRooms() const { return activeRooms_.load(std::memory_order_relaxed); }

    void incActiveConnections() { activeConnections_.fetch_add(1, std::memory_order_relaxed); }
    void decActiveConnections() {
        auto prev = activeConnections_.fetch_sub(1, std::memory_order_relaxed);
        if (prev <= 0) activeConnections_.store(0, std::memory_order_relaxed);
    }
    int64_t activeConnections() const { return activeConnections_.load(std::memory_order_relaxed); }

    void setCircuitBreakerOpen(bool open) {
        circuitBreakerOpen_.store(open ? 1 : 0, std::memory_order_relaxed);
    }
    bool isCircuitBreakerOpen() const {
        return circuitBreakerOpen_.load(std::memory_order_relaxed) == 1;
    }

    void setWebApiQueueDepth(int64_t depth) {
        webApiQueueDepth_.store(depth < 0 ? 0 : depth, std::memory_order_relaxed);
    }

    // --- Counters ---
    void incPacket(std::string_view type) {
        incLabeledCounter(packetCounts_, type);
    }

    void incError(std::string_view code) {
        incLabeledCounter(errorCounts_, code);
    }

    void incWebApiFailure(std::string_view endpoint) {
        incLabeledCounter(webApiFailures_, endpoint);
    }

    void incWebApiSuccess(std::string_view endpoint) {
        incLabeledCounter(webApiSuccesses_, endpoint);
    }

    // --- Histogram czasu przetwarzania onPacket ---
    void observePacketDurationUs(uint64_t durationUs) {
        const double seconds = static_cast<double>(durationUs) / 1'000'000.0;
        std::size_t idx = kBucketBounds.size();
        for (std::size_t i = 0; i < kBucketBounds.size(); ++i) {
            if (seconds <= kBucketBounds[i]) {
                idx = i;
                break;
            }
        }
        packetBuckets_[idx].fetch_add(1, std::memory_order_relaxed);
        packetDurationSumUs_.fetch_add(durationUs, std::memory_order_relaxed);
        packetDurationCount_.fetch_add(1, std::memory_order_relaxed);
    }

    int64_t uptimeSeconds() const {
        const auto elapsed = std::chrono::steady_clock::now() - startTime_;
        return std::chrono::duration_cast<std::chrono::seconds>(elapsed).count();
    }

    std::string renderPrometheus() const {
        std::ostringstream oss;
        oss << std::fixed << std::setprecision(6);

        oss << "# HELP paintthat_ws_uptime_seconds Czas dzialania GameServer w sekundach.\n"
            << "# TYPE paintthat_ws_uptime_seconds gauge\n"
            << "paintthat_ws_uptime_seconds " << uptimeSeconds() << "\n\n";

        oss << "# HELP paintthat_ws_active_rooms Liczba aktywnych pokojow w pamieci.\n"
            << "# TYPE paintthat_ws_active_rooms gauge\n"
            << "paintthat_ws_active_rooms " << activeRooms() << "\n\n";

        oss << "# HELP paintthat_ws_active_connections Liczba aktywnych polaczen WebSocket.\n"
            << "# TYPE paintthat_ws_active_connections gauge\n"
            << "paintthat_ws_active_connections " << activeConnections() << "\n\n";

        oss << "# HELP paintthat_webapi_circuit_breaker_open Stan bezpiecznika HTTP do WebApi (1 = otwarty).\n"
            << "# TYPE paintthat_webapi_circuit_breaker_open gauge\n"
            << "paintthat_webapi_circuit_breaker_open " << circuitBreakerOpen_.load(std::memory_order_relaxed) << "\n\n";

        oss << "# HELP paintthat_webapi_queue_depth Liczba zadan oczekujacych w kolejce do WebApi.\n"
            << "# TYPE paintthat_webapi_queue_depth gauge\n"
            << "paintthat_webapi_queue_depth " << webApiQueueDepth_.load(std::memory_order_relaxed) << "\n\n";

        {
            std::lock_guard<std::mutex> lock(mapsMutex_);

            oss << "# HELP paintthat_ws_packets_total Laczna liczba odebranych pakietow WS.\n"
                << "# TYPE paintthat_ws_packets_total counter\n";
            for (const auto& [type, cnt] : packetCounts_) {
                oss << "paintthat_ws_packets_total{type=\"" << escapePromLabel(type) << "\"} " << cnt << "\n";
            }
            oss << "\n";

            oss << "# HELP paintthat_ws_errors_total Laczna liczba bledow i wyjatkow WS.\n"
                << "# TYPE paintthat_ws_errors_total counter\n";
            for (const auto& [code, cnt] : errorCounts_) {
                oss << "paintthat_ws_errors_total{code=\"" << escapePromLabel(code) << "\"} " << cnt << "\n";
            }
            oss << "\n";

            oss << "# HELP paintthat_webapi_sync_failures_total Nieudane synchronizacje HTTP do WebApi.\n"
                << "# TYPE paintthat_webapi_sync_failures_total counter\n";
            for (const auto& [ep, cnt] : webApiFailures_) {
                oss << "paintthat_webapi_sync_failures_total{endpoint=\"" << escapePromLabel(ep) << "\"} " << cnt << "\n";
            }
            oss << "\n";

            oss << "# HELP paintthat_webapi_sync_success_total Udane synchronizacje HTTP do WebApi.\n"
                << "# TYPE paintthat_webapi_sync_success_total counter\n";
            for (const auto& [ep, cnt] : webApiSuccesses_) {
                oss << "paintthat_webapi_sync_success_total{endpoint=\"" << escapePromLabel(ep) << "\"} " << cnt << "\n";
            }
            oss << "\n";
        }

        // Histogram kumulatywny
        oss << "# HELP paintthat_ws_packet_duration_seconds Czas przetwarzania pakietow onPacket.\n"
            << "# TYPE paintthat_ws_packet_duration_seconds histogram\n";
        uint64_t cumulative = 0;
        for (std::size_t i = 0; i < kBucketBounds.size(); ++i) {
            cumulative += packetBuckets_[i].load(std::memory_order_relaxed);
            oss << "paintthat_ws_packet_duration_seconds_bucket{le=\"" << kBucketBounds[i] << "\"} " << cumulative << "\n";
        }
        cumulative += packetBuckets_.back().load(std::memory_order_relaxed);
        oss << "paintthat_ws_packet_duration_seconds_bucket{le=\"+Inf\"} " << cumulative << "\n"
            << "paintthat_ws_packet_duration_seconds_sum "
            << (static_cast<double>(packetDurationSumUs_.load(std::memory_order_relaxed)) / 1'000'000.0) << "\n"
            << "paintthat_ws_packet_duration_seconds_count "
            << packetDurationCount_.load(std::memory_order_relaxed) << "\n";

        return oss.str();
    }

private:
    GameMetrics() = default;

    static constexpr std::size_t kMaxLabelKeys = 64;
    static constexpr std::array<double, 8> kBucketBounds{
        0.0005, 0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1.0
    };

    void incLabeledCounter(std::unordered_map<std::string, uint64_t>& map, std::string_view rawKey) {
        std::string key = (rawKey.empty() || rawKey.size() > 40) ? "other" : std::string(rawKey);
        std::lock_guard<std::mutex> lock(mapsMutex_);
        auto it = map.find(key);
        if (it != map.end()) {
            ++(it->second);
            return;
        }
        if (map.size() < kMaxLabelKeys) {
            map.emplace(std::move(key), 1);
        } else {
            ++map["other"];
        }
    }

    const std::chrono::steady_clock::time_point startTime_ = std::chrono::steady_clock::now();

    std::atomic<int64_t> activeRooms_{0};
    std::atomic<int64_t> activeConnections_{0};
    std::atomic<int> circuitBreakerOpen_{0};
    std::atomic<int64_t> webApiQueueDepth_{0};

    std::array<std::atomic<uint64_t>, kBucketBounds.size() + 1> packetBuckets_{};
    std::atomic<uint64_t> packetDurationSumUs_{0};
    std::atomic<uint64_t> packetDurationCount_{0};

    mutable std::mutex mapsMutex_;
    std::unordered_map<std::string, uint64_t> packetCounts_;
    std::unordered_map<std::string, uint64_t> errorCounts_;
    std::unordered_map<std::string, uint64_t> webApiFailures_;
    std::unordered_map<std::string, uint64_t> webApiSuccesses_;
};

// Pomiar czasu metodą RAII
class ScopedPacketTimer {
public:
    ScopedPacketTimer() : start_(std::chrono::steady_clock::now()) {}
    ~ScopedPacketTimer() {
        const auto elapsed = std::chrono::duration_cast<std::chrono::microseconds>(
            std::chrono::steady_clock::now() - start_).count();
        if (elapsed >= 0) {
            GameMetrics::instance().observePacketDurationUs(static_cast<uint64_t>(elapsed));
        }
    }

    ScopedPacketTimer(const ScopedPacketTimer&) = delete;
    ScopedPacketTimer& operator=(const ScopedPacketTimer&) = delete;

private:
    std::chrono::steady_clock::time_point start_;
};

} // namespace obs