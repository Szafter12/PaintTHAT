#include <atomic>
#include <cctype>
#include <chrono>
#include <csignal>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

#include "crow.h"
#include <nlohmann/json.hpp>

#include "PacketBuilder.hpp"
#include "../include/Room.hpp"
#include "../include/observability/CrashGuard.hpp"
#include "../include/observability/GameMetrics.hpp"
#include "../include/observability/JsonLogger.hpp"
#include "../include/observability/WebApiClient.hpp"

using json = nlohmann::json;

namespace {
    constexpr std::size_t kMaxWsPayloadBytes = 4 * 1024 * 1024;
    constexpr std::size_t kMaxPinLength = 12;

    class CrowJsonLogHandler : public crow::ILogHandler {
    public:
        void log(std::string message, crow::LogLevel level) override {
            switch (level) {
                case crow::LogLevel::Debug:
                    obs::JsonLogger::instance().debug(message, {{"source", "crow"}});
                    break;
                case crow::LogLevel::Info:
                    obs::JsonLogger::instance().info(message, {{"source", "crow"}});
                    break;
                case crow::LogLevel::Warning:
                    obs::JsonLogger::instance().warn(message, {{"source", "crow"}});
                    break;
                case crow::LogLevel::Error:
                    obs::JsonLogger::instance().error(message, {{"source", "crow"}});
                    break;
                case crow::LogLevel::Critical:
                    obs::JsonLogger::instance().critical(message, {{"source", "crow"}});
                    break;
            }
        }
    };

    bool isValidPin(const std::string &pin) {
        if (pin.empty() || pin.size() > kMaxPinLength) {
            return false;
        }
        for (unsigned char c: pin) {
            if (!std::isalnum(c) && c != '-' && c != '_') {
                return false;
            }
        }
        return true;
    }

    std::string makeErrorJson(const std::string &code, const std::string &message) {
        try {
            return Packet::makeError(code, message).dump();
        } catch (...) {
            return R"({"type":"ERROR","payload":{"code":"SERVER_ERROR","message":"Blad serwera"}})";
        }
    }

    void safeSendText(crow::websocket::connection &conn, const std::string &text) {
        try {
            conn.send_text(text);
        } catch (const std::exception &e) {
            obs::JsonLogger::instance().warn("Nie udalo sie wyslac ramki WS", {
                                                 {"event", "ws_send_error"},
                                                 {"error", e.what()}
                                             });
        } catch (...) {
            obs::JsonLogger::instance().warn("Nieznany blad podczas wysylania ramki WS", {
                                                 {"event", "ws_send_error"}
                                             });
        }
    }

    void eraseRoomConnectionsLocked(
        std::unordered_map<crow::websocket::connection *, std::string> &connectionToRoom,
        const std::string &pin) {
        for (auto it = connectionToRoom.begin(); it != connectionToRoom.end();) {
            if (it->second == pin) {
                it = connectionToRoom.erase(it);
            } else {
                ++it;
            }
        }
    }
}

int main() {
    obs::installCrashAndSignalHandlers();
    obs::JsonLogger::instance().initFromEnv();
    obs::WebApiClient::instance().initFromEnv();

    CrowJsonLogHandler crowLogHandler;
    crow::logger::setHandler(&crowLogHandler);
    crow::logger::setLogLevel(crow::LogLevel::Warning);

    std::atomic<bool> isShuttingDown{false};
    std::atomic<int> exitCode{0};

    try {
        std::unordered_map<crow::websocket::connection *, std::string> connectionToRoom;
        std::mutex roomsMutex;
        std::unordered_map<std::string, std::unique_ptr<Room> > rooms;
        crow::SimpleApp app;
        app.signal_clear();

        CROW_ROUTE(app, "/health")
        ([]() {
            json body = {
                {"status", "Healthy"},
                {"activeRooms", obs::GameMetrics::instance().activeRooms()},
                {"activeConnections", obs::GameMetrics::instance().activeConnections()},
                {"uptimeSeconds", obs::GameMetrics::instance().uptimeSeconds()},
                {"circuitBreakerOpen", obs::GameMetrics::instance().isCircuitBreakerOpen()},
                {"droppedLogs", obs::JsonLogger::instance().droppedCount()}
            };
            crow::response res(200, body.dump());
            res.set_header("Content-Type", "application/json");
            return res;
        });

        CROW_ROUTE(app, "/metrics")
        ([]() {
            crow::response res(200, obs::GameMetrics::instance().renderPrometheus());
            res.set_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
            return res;
        });

        CROW_WEBSOCKET_ROUTE(app, "/ws")
                .onopen([&](crow::websocket::connection &conn) {
                    (void) conn;
                    try {
                        obs::GameMetrics::instance().incActiveConnections();
                        obs::JsonLogger::instance().info("Nowe polaczenie WS", {
                                                             {"event", "ws_open"}
                                                         });
                    } catch (...) {
                        obs::GameMetrics::instance().incError("OPEN_ERROR");
                    }
                })
                .onclose([&](crow::websocket::connection &conn, const std::string &reason) {
                    obs::GameMetrics::instance().decActiveConnections();

                    std::string closedPin;
                    bool hostExited = false;
                    bool playerDisconnected = false;

                    try {
                        std::lock_guard<std::mutex> lock(roomsMutex);

                        auto it = connectionToRoom.find(&conn);
                        if (it != connectionToRoom.end()) {
                            std::string PIN = it->second;
                            connectionToRoom.erase(it);

                            auto roomIt = rooms.find(PIN);
                            if (roomIt != rooms.end()) {
                                if (roomIt->second->getHostConn() == &conn) {
                                    closedPin = PIN;
                                    hostExited = true;
                                    auto closingRoom = std::move(roomIt->second);
                                    rooms.erase(roomIt);
                                    eraseRoomConnectionsLocked(connectionToRoom, PIN);
                                    obs::GameMetrics::instance().setActiveRooms(static_cast<int64_t>(rooms.size()));

                                    try {
                                        closingRoom->onHostDisconnect(PIN);
                                    } catch (const std::exception &e) {
                                        obs::GameMetrics::instance().incError("HOST_DISCONNECT_EXCEPTION");
                                        obs::JsonLogger::instance().error("Wyjatek w onHostDisconnect", {
                                                                              {"event", "host_disconnect_exception"},
                                                                              {"pin", PIN},
                                                                              {"error", e.what()}
                                                                          });
                                    } catch (...) {
                                        obs::GameMetrics::instance().incError("HOST_DISCONNECT_UNKNOWN");
                                        obs::JsonLogger::instance().error("Nieznany wyjatek w onHostDisconnect", {
                                                                              {"event", "host_disconnect_exception"},
                                                                              {"pin", PIN}
                                                                          });
                                    }
                                } else {
                                    closedPin = PIN;
                                    playerDisconnected = true;
                                    try {
                                        roomIt->second->onClose(conn);
                                    } catch (const std::exception &e) {
                                        obs::GameMetrics::instance().incError("PLAYER_CLOSE_EXCEPTION");
                                        obs::JsonLogger::instance().error("Wyjatek w onClose gracza", {
                                                                              {"event", "player_close_exception"},
                                                                              {"pin", PIN},
                                                                              {"error", e.what()}
                                                                          });
                                    } catch (...) {
                                        obs::GameMetrics::instance().incError("PLAYER_CLOSE_UNKNOWN");
                                        obs::JsonLogger::instance().error("Nieznany wyjatek w onClose gracza", {
                                                                              {"event", "player_close_exception"},
                                                                              {"pin", PIN}
                                                                          });
                                    }
                                }
                            }
                        }
                    } catch (const std::exception &e) {
                        obs::GameMetrics::instance().incError("CLOSE_EXCEPTION");
                        obs::JsonLogger::instance().error("Wyjatek podczas obslugi onclose", {
                                                              {"event", "ws_close_exception"},
                                                              {"error", e.what()}
                                                          });
                    } catch (...) {
                        obs::GameMetrics::instance().incError("CLOSE_UNKNOWN");
                        obs::JsonLogger::instance().error("Nieznany wyjatek podczas obslugi onclose", {
                                                              {"event", "ws_close_exception"}
                                                          });
                    }

                    if (hostExited) {
                        obs::JsonLogger::instance().info("Host rozlaczyl sie — pokoj usuniety", {
                                                             {"event", "room_closed_host_exit"},
                                                             {"pin", closedPin},
                                                             {"reason", reason}
                                                         });
                        obs::WebApiClient::instance().enqueueCloseRoom(closedPin);
                    } else if (playerDisconnected) {
                        obs::JsonLogger::instance().info("Gracz rozlaczyl sie z pokoju", {
                                                             {"event", "player_disconnect"},
                                                             {"pin", closedPin},
                                                             {"reason", reason}
                                                         });
                    } else {
                        obs::JsonLogger::instance().debug("Zamknieto nieprzypisane polaczenie WS", {
                                                              {"event", "ws_close"},
                                                              {"reason", reason}
                                                          });
                    }
                })
                .onmessage([&](crow::websocket::connection &conn, const std::string &data, bool is_binary) {
                    obs::ScopedPacketTimer timer;

                    if (isShuttingDown.load(std::memory_order_acquire)) {
                        obs::GameMetrics::instance().incError("SERVER_RESTART");
                        safeSendText(conn, makeErrorJson("SERVER_RESTART", "Serwer gry jest chwilowo restartowany."));
                        return;
                    }

                    if (is_binary || data.empty() || data.size() > kMaxWsPayloadBytes) {
                        obs::GameMetrics::instance().incError("PAYLOAD_INVALID");
                        obs::JsonLogger::instance().warn("Odrzucono ramke WS (binarna, pusta lub za duza)", {
                                                             {"event", "ws_payload_invalid"},
                                                             {"bytes", std::to_string(data.size())},
                                                             {"binary", is_binary ? "true" : "false"}
                                                         });
                        safeSendText(conn, makeErrorJson("BAD_PACKET", "Nieprawidlowy typ lub rozmiar pakietu."));
                        return;
                    }

                    std::string errorCode;
                    std::string errorMsg;
                    std::string createdPin;
                    std::string packetPin;
                    std::string packetType;

                    try {
                        json packet = json::parse(data);

                        if (!packet.is_object() ||
                            !packet.contains("pin") || !packet["pin"].is_string() ||
                            !packet.contains("type") || !packet["type"].is_string()) {
                            errorCode = "BAD_PACKET";
                            errorMsg = "Brak poprawnego pola pin lub type";
                        } else {
                            packetPin = packet["pin"].get<std::string>();
                            packetType = packet["type"].get<std::string>();

                            if (!isValidPin(packetPin)) {
                                errorCode = "INVALID_PIN";
                                errorMsg = "Nieprawidlowy format kodu PIN";
                            } else {
                                obs::GameMetrics::instance().incPacket(packetType);

                                std::lock_guard<std::mutex> lock(roomsMutex);

                                if (isShuttingDown.load(std::memory_order_acquire)) {
                                    errorCode = "SERVER_RESTART";
                                    errorMsg = "Serwer gry jest chwilowo restartowany.";
                                } else if (packetType == "HOST_INIT") {
                                    if (rooms.find(packetPin) != rooms.end()) {
                                        errorCode = "ROOM_EXISTS";
                                        errorMsg = "Pokoj o tym PIN-ie juz istnieje";
                                    } else {
                                        rooms.emplace(packetPin, std::make_unique<Room>(conn, packetPin));
                                        connectionToRoom[&conn] = packetPin;
                                        createdPin = packetPin;
                                        obs::GameMetrics::instance().setActiveRooms(static_cast<int64_t>(rooms.size()));
                                    }
                                } else {
                                    const auto it = rooms.find(packetPin);
                                    if (it == rooms.end()) {
                                        errorCode = "ROOM_NOT_FOUND";
                                        errorMsg = "Nie znaleziono pokoju";
                                    } else {
                                        if (packetType == "PLAYER_JOIN") {
                                            connectionToRoom[&conn] = packetPin;
                                        }
                                        it->second->onPacket(conn, packet);
                                    }
                                }
                            }
                        }
                    } catch (const json::exception &e) {
                        errorCode = "BAD_JSON";
                        errorMsg = "Niepoprawny format danych";
                        obs::JsonLogger::instance().warn("Blad parsowania lub dostepu JSON", {
                                                             {"event", "ws_json_error"},
                                                             {"pin", packetPin},
                                                             {"type", packetType},
                                                             {"error", e.what()}
                                                         });
                    } catch (const std::exception &e) {
                        errorCode = "SERVER_ERROR";
                        errorMsg = "Blad przetwarzania pakietu";
                        obs::JsonLogger::instance().error("Wyjatek podczas obslugi pakietu WS", {
                                                              {"event", "ws_packet_exception"},
                                                              {"pin", packetPin},
                                                              {"type", packetType},
                                                              {"error", e.what()}
                                                          });
                    } catch (...) {
                        errorCode = "UNKNOWN_ERROR";
                        errorMsg = "Nieoczekiwany blad serwera";
                        obs::JsonLogger::instance().error("Nieznany wyjatek w onmessage", {
                                                              {"event", "ws_packet_unknown_exception"},
                                                              {"pin", packetPin},
                                                              {"type", packetType}
                                                          });
                    }

                    if (!createdPin.empty()) {
                        obs::JsonLogger::instance().info("Utworzono nowy pokoj", {
                                                             {"event", "room_created"},
                                                             {"pin", createdPin}
                                                         });
                    }

                    if (!errorCode.empty()) {
                        obs::GameMetrics::instance().incError(errorCode);
                        if (errorCode == "ROOM_EXISTS" || errorCode == "ROOM_NOT_FOUND" ||
                            errorCode == "BAD_PACKET" || errorCode == "INVALID_PIN") {
                            obs::JsonLogger::instance().warn("Odrzucono pakiet WS", {
                                                                 {"event", "ws_packet_rejected"},
                                                                 {"code", errorCode},
                                                                 {"pin", packetPin},
                                                                 {"type", packetType}
                                                             });
                        }
                        safeSendText(conn, makeErrorJson(errorCode, errorMsg));
                    }
                });

        obs::JsonLogger::instance().info("PaintThat GameServer startuje na porcie 18080", {
                                             {"event", "server_start"}
                                         });

        std::thread serverThread([&]() {
            try {
                app.port(18080).multithreaded().run();
            } catch (const std::exception &e) {
                exitCode.store(1, std::memory_order_release);
                obs::JsonLogger::instance().critical("Krytyczny blad petli Crow", {
                                                         {"event", "crow_crash"},
                                                         {"error", e.what()}
                                                     });
                obs::g_shutdownSignal = SIGTERM;
            } catch (...) {
                exitCode.store(1, std::memory_order_release);
                obs::JsonLogger::instance().critical("Nieznany krytyczny blad petli Crow", {
                                                         {"event", "crow_crash"}
                                                     });
                obs::g_shutdownSignal = SIGTERM;
            }
        });

        while (obs::g_shutdownSignal == 0) {
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
        }

        isShuttingDown.store(true, std::memory_order_release);
        obs::JsonLogger::instance().info("Rozpoczynam graceful shutdown", {
                                             {"event", "server_shutdown_start"},
                                             {"signal", std::to_string(static_cast<int>(obs::g_shutdownSignal))}
                                         });

        std::vector<std::string> activePins;
        {
            std::lock_guard<std::mutex> lock(roomsMutex);
            activePins.reserve(rooms.size());
            for (auto &[pin, room]: rooms) {
                activePins.push_back(pin);
                try {
                    room->onHostDisconnect(pin);
                } catch (const std::exception &e) {
                    obs::JsonLogger::instance().warn("Wyjatek podczas zamykania pokoju w shutdown", {
                                                         {"event", "shutdown_room_exception"},
                                                         {"pin", pin},
                                                         {"error", e.what()}
                                                     });
                } catch (...) {
                    obs::JsonLogger::instance().warn("Nieznany wyjatek podczas zamykania pokoju w shutdown", {
                                                         {"event", "shutdown_room_exception"},
                                                         {"pin", pin}
                                                     });
                }
            }
            rooms.clear();
            connectionToRoom.clear();
            obs::GameMetrics::instance().setActiveRooms(0);
        }

        std::this_thread::sleep_for(std::chrono::milliseconds(100));

        app.stop();
        if (serverThread.joinable()) {
            serverThread.join();
        }

        for (const auto &pin: activePins) {
            obs::WebApiClient::instance().closeRoomSync(pin, 2);
        }
    } catch (const std::exception &e) {
        exitCode.store(1, std::memory_order_release);
        obs::JsonLogger::instance().critical("Krytyczny blad uruchamiania GameServer", {
                                                 {"event", "server_fatal"},
                                                 {"error", e.what()}
                                             });
    } catch (...) {
        exitCode.store(1, std::memory_order_release);
        obs::JsonLogger::instance().critical("Nieznany krytyczny blad uruchamiania GameServer", {
                                                 {"event", "server_fatal"}
                                             });
    }

    crow::logger::setHandler(nullptr);

    obs::WebApiClient::instance().shutdown();
    obs::JsonLogger::instance().shutdown();
    return exitCode.load(std::memory_order_acquire);
}
