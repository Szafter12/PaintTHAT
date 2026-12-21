#pragma once

#include "JsonLogger.hpp"

#include <csignal>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <string_view>
#include <thread>
#include <utility>

#ifndef _WIN32
#include <unistd.h>
#endif

namespace obs {

inline volatile std::sig_atomic_t g_shutdownSignal = 0;

inline void handleShutdownSignal(int sig) {
    g_shutdownSignal = sig;
}

inline void writeStderrSafe(const char* text) {
#ifndef _WIN32
    const auto ignored = ::write(STDERR_FILENO, text, std::strlen(text));
    (void)ignored;
#else
    std::fputs(text, stderr);
#endif
}

inline void terminateHandler() noexcept {
    writeStderrSafe("[FATAL] PaintThat.GameServer: nieobsluzony wyjatek (std::terminate)\n");
    if (auto eptr = std::current_exception()) {
        try {
            std::rethrow_exception(eptr);
        } catch (const std::exception& ex) {
            writeStderrSafe(ex.what());
            writeStderrSafe("\n");
        } catch (...) {
            writeStderrSafe("(wyjatek nieznanego typu)\n");
        }
    }
    std::_Exit(1);
}

inline void installCrashAndSignalHandlers() {
    std::set_terminate(&terminateHandler);
    std::signal(SIGINT, &handleShutdownSignal);
    std::signal(SIGTERM, &handleShutdownSignal);
}

// Bezpieczne uruchamianie dowolnego wątku (np. timera rundy)
template <typename Fn>
std::thread spawnSafeThread(std::string_view taskName, Fn&& fn) {
    std::string name(taskName);
    return std::thread([name = std::move(name), f = std::forward<Fn>(fn)]() mutable {
        try {
            f();
        } catch (const std::exception& ex) {
            JsonLogger::instance().error("Nieobsluzony wyjatek w watku roboczym", {
                {"event", "thread_exception"},
                {"task", name},
                {"error", ex.what()}
            });
        } catch (...) {
            JsonLogger::instance().error("Nieznany wyjatek w watku roboczym", {
                {"event", "thread_unknown_exception"},
                {"task", name}
            });
        }
    });
}

} // namespace obs