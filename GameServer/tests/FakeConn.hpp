#ifndef GAMESERVER_FAKECONN_HPP
#define GAMESERVER_FAKECONN_HPP

#include <string>
#include <vector>
#include <nlohmann/json.hpp>
#include "crow.h"

class FakeConn : public crow::websocket::connection {
public:
    std::vector<std::string> sentMessages;
    bool closed = false;

    void send_binary(std::string) override {
    }

    void send_text(std::string msg) override {
        sentMessages.push_back(std::move(msg));
    }

    void send_ping(std::string) override {
    }

    void send_pong(std::string) override {
    }

    void close(std::string const & = "quit") override {
        closed = true;
    }

    std::string get_remote_ip() override {
        return "127.0.0.1";
    }

    nlohmann::json lastJson() const {
        if (sentMessages.empty()) return nlohmann::json::object();
        return nlohmann::json::parse(sentMessages.back());
    }

    bool hasPacketType(const std::string &type) const {
        for (const auto &raw: sentMessages) {
            auto parsed = nlohmann::json::parse(raw);
            if (parsed.value("type", "") == type) return true;
        }
        return false;
    }

    nlohmann::json findLastPacketOfType(const std::string &type) const {
        for (auto it = sentMessages.rbegin(); it != sentMessages.rend(); ++it) {
            auto parsed = nlohmann::json::parse(*it);
            if (parsed.value("type", "") == type) return parsed;
        }
        return nlohmann::json::object();
    }
};

#endif // GAMESERVER_FAKECONN_HPP
