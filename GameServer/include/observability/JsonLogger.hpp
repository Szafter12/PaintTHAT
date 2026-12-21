#pragma once

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdlib>
#include <ctime>
#include <deque>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <utility>
#include <vector>

namespace obs {

enum class LogLevel : int {
    Debug = 0,
    Info = 1,
    Warn = 2,
    Error = 3,
    Critical = 4
};

inline std::string_view levelToString(LogLevel level) {
    switch (level) {
        case LogLevel::Debug:    return "Debug";
        case LogLevel::Info:     return "Information";
        case LogLevel::Warn:     return "Warning";
        case LogLevel::Error:    return "Error";
        case LogLevel::Critical: return "Fatal";
    }
    return "Information";
}

inline LogLevel parseLogLevel(std::string_view value) {
    std::string lower;
    lower.reserve(value.size());
    for (unsigned char c : value) {
        lower.push_back(static_cast<char>(c >= 'A' && c <= 'Z' ? c + 32 : c));
    }
    if (lower == "debug") return LogLevel::Debug;
    if (lower == "warn" || lower == "warning") return LogLevel::Warn;
    if (lower == "error") return LogLevel::Error;
    if (lower == "critical" || lower == "fatal") return LogLevel::Critical;
    return LogLevel::Info;
}

inline std::string escapeJson(std::string_view input) {
    std::string out;
    out.reserve(input.size() + 8);
    for (unsigned char c : input) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b";  break;
            case '\f': out += "\\f";  break;
            case '\n': out += "\\n";  break;
            case '\r': out += "\\r";  break;
            case '\t': out += "\\t";  break;
            default:
                if (c < 0x20) {
                    static constexpr char kHex[] = "0123456789abcdef";
                    out += "\\u00";
                    out += kHex[(c >> 4) & 0x0F];
                    out += kHex[c & 0x0F];
                } else {
                    out += static_cast<char>(c);
                }
                break;
        }
    }
    return out;
}

inline std::string utcTimestampIso8601() {
    using namespace std::chrono;
    const auto now = system_clock::now();
    const auto ms = duration_cast<milliseconds>(now.time_since_epoch()) % 1000;
    const std::time_t t = system_clock::to_time_t(now);

    std::tm tmBuf{};
#ifdef _WIN32
    gmtime_s(&tmBuf, &t);
#else
    gmtime_r(&t, &tmBuf);
#endif

    std::ostringstream oss;
    oss << std::put_time(&tmBuf, "%Y-%m-%dT%H:%M:%S")
        << '.' << std::setfill('0') << std::setw(3) << ms.count() << 'Z';
    return oss.str();
}

using LogField = std::pair<std::string_view, std::string>;

class JsonLogger {
public:
    static JsonLogger& instance() {
        static JsonLogger logger;
        return logger;
    }

    JsonLogger(const JsonLogger&) = delete;
    JsonLogger& operator=(const JsonLogger&) = delete;

    void init(const std::string& logDir = "",
              LogLevel minLevel = LogLevel::Info,
              std::size_t maxFileBytes = 5 * 1024 * 1024,
              std::size_t maxBackupFiles = 3) {
        std::lock_guard<std::mutex> lock(queueMutex_);
        if (started_) return;

        minLevel_.store(minLevel, std::memory_order_relaxed);
        maxFileBytes_ = maxFileBytes;
        maxBackupFiles_ = maxBackupFiles;

        if (!logDir.empty()) {
            logDir_ = logDir;
            std::error_code ec;
            std::filesystem::create_directories(logDir_, ec);
            if (!ec) {
                openLogFileLocked();
            }
        }

        stopRequested_ = false;
        started_ = true;
        worker_ = std::thread(&JsonLogger::workerLoop, this);
    }

    void initFromEnv() {
        const char* envLevel = std::getenv("LOG_LEVEL");
        const char* envDir = std::getenv("LOG_DIR");
        init(envDir ? envDir : "logs", envLevel ? parseLogLevel(envLevel) : LogLevel::Info);
    }

    void log(LogLevel level,
             std::string_view message,
             const std::vector<LogField>& fields = {}) {
        if (level < minLevel_.load(std::memory_order_relaxed)) return;

        std::string line;
        line.reserve(160 + message.size() + fields.size() * 32);
        line += "{\"@t\":\"";
        line += utcTimestampIso8601();
        line += "\",\"@l\":\"";
        line += levelToString(level);
        line += "\",\"Service\":\"PaintThat.GameServer\",\"@m\":\"";
        line += escapeJson(message);
        line += '"';

        for (const auto& [k, v] : fields) {
            line += ",\"";
            line += escapeJson(k);
            line += "\":\"";
            line += escapeJson(v);
            line += '"';
        }
        line += "}\n";

        {
            std::lock_guard<std::mutex> lock(queueMutex_);
            if (!started_) {
                std::cout << line << std::flush;
                return;
            }
            if (queue_.size() >= kMaxQueueSize) {
                // Przy przepełnieniu odrzucamy najstarszy niekrytyczny wpis
                if (level < LogLevel::Error) {
                    droppedCount_.fetch_add(1, std::memory_order_relaxed);
                    return;
                }
                queue_.pop_front();
                droppedCount_.fetch_add(1, std::memory_order_relaxed);
            }
            queue_.push_back(std::move(line));
        }
        cv_.notify_one();
    }

    void debug(std::string_view msg, const std::vector<LogField>& f = {})    { log(LogLevel::Debug, msg, f); }
    void info(std::string_view msg, const std::vector<LogField>& f = {})     { log(LogLevel::Info, msg, f); }
    void warn(std::string_view msg, const std::vector<LogField>& f = {})     { log(LogLevel::Warn, msg, f); }
    void error(std::string_view msg, const std::vector<LogField>& f = {})    { log(LogLevel::Error, msg, f); }
    void critical(std::string_view msg, const std::vector<LogField>& f = {}) { log(LogLevel::Critical, msg, f); }

    uint64_t droppedCount() const {
        return droppedCount_.load(std::memory_order_relaxed);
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
        std::lock_guard<std::mutex> lock(fileMutex_);
        if (file_.is_open()) {
            file_.flush();
            file_.close();
        }
    }

    ~JsonLogger() { shutdown(); }

private:
    JsonLogger() = default;

    static constexpr std::size_t kMaxQueueSize = 10000;

    void openLogFileLocked() {
        const auto filePath = logDir_ / "gameserver.jsonl";
        std::error_code ec;
        currentFileSize_ = std::filesystem::exists(filePath, ec) && !ec
            ? std::filesystem::file_size(filePath, ec)
            : 0;
        if (ec) currentFileSize_ = 0;
        file_.open(filePath, std::ios::out | std::ios::app);
    }

    void rotateIfNeededLocked(std::size_t nextBytes) {
        if (logDir_.empty() || !file_.is_open()) return;
        if (currentFileSize_ + nextBytes <= maxFileBytes_) return;

        file_.flush();
        file_.close();

        std::error_code ec;
        const auto base = logDir_ / "gameserver.jsonl";
        for (std::size_t i = maxBackupFiles_; i > 0; --i) {
            const auto dst = logDir_ / ("gameserver.jsonl." + std::to_string(i));
            const auto src = (i == 1)
                ? base
                : (logDir_ / ("gameserver.jsonl." + std::to_string(i - 1)));
            if (std::filesystem::exists(src, ec)) {
                std::filesystem::rename(src, dst, ec);
            }
        }
        openLogFileLocked();
    }

    void workerLoop() {
        std::deque<std::string> batch;
        while (true) {
            {
                std::unique_lock<std::mutex> lock(queueMutex_);
                cv_.wait(lock, [this] { return stopRequested_ || !queue_.empty(); });
                if (queue_.empty() && stopRequested_) {
                    break;
                }
                batch.swap(queue_);
            }

            {
                std::lock_guard<std::mutex> fileLock(fileMutex_);
                for (const auto& entry : batch) {
                    std::cout << entry;
                    if (file_.is_open()) {
                        rotateIfNeededLocked(entry.size());
                        if (file_.is_open()) {
                            file_.write(entry.data(), static_cast<std::streamsize>(entry.size()));
                            currentFileSize_ += entry.size();
                        }
                    }
                }
                std::cout.flush();
                if (file_.is_open()) {
                    file_.flush();
                }
            }
            batch.clear();
        }
    }

    std::atomic<LogLevel> minLevel_{LogLevel::Info};
    std::atomic<uint64_t> droppedCount_{0};

    std::mutex queueMutex_;
    std::condition_variable cv_;
    std::deque<std::string> queue_;
    bool started_ = false;
    bool stopRequested_ = false;
    std::thread worker_;

    std::mutex fileMutex_;
    std::filesystem::path logDir_;
    std::ofstream file_;
    std::size_t maxFileBytes_ = 5 * 1024 * 1024;
    std::size_t maxBackupFiles_ = 3;
    std::size_t currentFileSize_ = 0;
};

} // namespace obs