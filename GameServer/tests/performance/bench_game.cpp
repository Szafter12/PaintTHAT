#include <benchmark/benchmark.h>
#include <vector>
#include <string>
#include "Room.hpp"
#include "PacketBuilder.hpp"
#include "../FakeConn.hpp"

static void BM_CheckGuess_ExactMatch(benchmark::State &state) {
    FakeConn host;
    Room room(host, "1111");
    room.setGuessingWord("Konstantynopolitanczykowianeczka");

    for (auto _: state) {
        auto res = room.checkGuess("KONSTANTYNOPOLITANCZYKOWIANECZKA");
        benchmark::DoNotOptimize(res);
    }
}

BENCHMARK(BM_CheckGuess_ExactMatch);

static void BM_CheckGuess_LevenshteinWorstCase(benchmark::State &state) {
    FakeConn host;
    Room room(host, "1111");
    room.setGuessingWord("Konstantynopolitanczykowianeczka");

    for (auto _: state) {
        auto res = room.checkGuess("ZupelnieInneBardzoDlugieSlowoTestowe");
        benchmark::DoNotOptimize(res);
    }
}

BENCHMARK(BM_CheckGuess_LevenshteinWorstCase);

static void BM_Packet_GameSummarySerialization(benchmark::State &state) {
    const int playerCount = static_cast<int>(state.range(0));
    std::vector<FakeConn> conns(playerCount);
    std::vector<Player> players;
    players.reserve(playerCount);

    for (int i = 0; i < playerCount; ++i) {
        players.emplace_back("Gracz_" + std::to_string(i), conns[i]);
        players.back().addPoints((i * 137) % 1000);
    }

    for (auto _: state) {
        json pkt = Packet::makeGameSummary(players);
        std::string dumped = pkt.dump();
        benchmark::DoNotOptimize(dumped);
    }
    state.SetComplexityN(playerCount);
}

BENCHMARK(BM_Packet_GameSummarySerialization)->RangeMultiplier(2)->Range(2, 64)->Complexity();

static void BM_Room_DrawBroadcastProcessing(benchmark::State &state) {
    FakeConn host, p1, p2;
    Room room(host, "2222");

    room.onPacket(p1, {{"type", "PLAYER_JOIN"}, {"pin", "2222"}, {"payload", {{"nickname", "Ala"}}}});
    room.onPacket(p2, {{"type", "PLAYER_JOIN"}, {"pin", "2222"}, {"payload", {{"nickname", "Bob"}}}});
    room.onPacket(host, {
                      {"type", "START_GAME"},
                      {"pin", "2222"},
                      {"payload", {{"maxRounds", 1}, {"roundTime", 60}, {"words", {"Kot", "Pies", "Dom"}}}}
                  });

    Player *drawer = room.getCurrentDrawer();
    FakeConn &drawerConn = (drawer->getConn() == &p1) ? p1 : p2;
    std::string word = drawerConn.findLastPacketOfType("CHOOSE_WORD").at("payload").at("words")[0];

    room.onPacket(drawerConn, {{"type", "PICKED_WORD"}, {"pin", "2222"}, {"payload", {{"guessWord", word}}}});

    json drawPacket = {
        {"type", "DRAW_BROADCAST"},
        {"pin", "2222"},
        {
            "payload", {
                {"x", 0.512}, {"y", 0.344},
                {"prevX", 0.501}, {"prevY", 0.330},
                {"color", "#ff0000"}, {"size", 6}, {"isEraser", false}
            }
        }
    };

    for (auto _: state) {
        state.PauseTiming();
        host.sentMessages.clear();
        state.ResumeTiming();

        room.onPacket(drawerConn, drawPacket);
    }

    room.stopCountdown();
}

BENCHMARK(BM_Room_DrawBroadcastProcessing);
