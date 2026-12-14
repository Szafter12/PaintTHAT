#include <gtest/gtest.h>
#include "Room.hpp"
#include "../FakeConn.hpp"

class RoomIntegrationTest : public ::testing::Test {
protected:
    FakeConn hostConn {};
    FakeConn p1Conn {};
    FakeConn p2Conn {};
    Room room{hostConn, "1234"};

    void joinPlayer(FakeConn &conn, const std::string &nick) {
        room.onPacket(conn, {
                          {"type", "PLAYER_JOIN"},
                          {"pin", "1234"},
                          {"payload", {{"nickname", nick}}}
                      });
    }

    void startGame(int maxRounds = 1, int roundTime = 60) {
        room.onPacket(hostConn, {
                          {"type", "START_GAME"},
                          {"pin", "1234"},
                          {
                              "payload", {
                                  {"maxRounds", maxRounds},
                                  {"roundTime", roundTime},
                                  {"words", {"Pies", "Kot", "Dom", "Auto", "Rower", "Słońce"}}
                              }
                          }
                      });
    }
};

TEST_F(RoomIntegrationTest, CannotStartGameWithFewerThanTwoPlayers) {
    joinPlayer(p1Conn, "Ala");
    startGame();

    ASSERT_TRUE(hostConn.hasPacketType("ERROR"));
    json err = hostConn.findLastPacketOfType("ERROR");
    EXPECT_EQ(err.at("payload").at("code"), "NOT_ENOUGH_PLAYERS");
    EXPECT_FALSE(hostConn.hasPacketType("GAME_STARTED"));
}

TEST_F(RoomIntegrationTest, FullTurnFlowFromLobbyToRoundEndAndBackToLobby) {
    joinPlayer(p1Conn, "Ala");
    joinPlayer(p2Conn, "Bartek");
    ASSERT_EQ(room.getPlayersCount(), 2);

    startGame(1, 60);
    ASSERT_TRUE(hostConn.hasPacketType("GAME_STARTED"));

    Player *drawer = room.getCurrentDrawer();
    ASSERT_NE(drawer, nullptr);

    FakeConn *drawerConn = (drawer->getConn() == &p1Conn) ? &p1Conn : &p2Conn;
    FakeConn *guesserConn = (drawerConn == &p1Conn) ? &p2Conn : &p1Conn;

    ASSERT_TRUE(drawerConn->hasPacketType("CHOOSE_WORD"));
    ASSERT_TRUE(guesserConn->hasPacketType("WAITING_FOR_WORD"));

    json choosePkt = drawerConn->findLastPacketOfType("CHOOSE_WORD");
    std::vector<std::string> choices = choosePkt.at("payload").at("words").get<std::vector<std::string> >();
    ASSERT_EQ(choices.size(), 3);
    std::string chosenWord = choices[0];

    room.onPacket(*guesserConn, {
                      {"type", "PICKED_WORD"},
                      {"pin", "1234"},
                      {"payload", {{"guessWord", chosenWord}}}
                  });
    EXPECT_TRUE(room.getSecretWord().empty());

    room.onPacket(*drawerConn, {
                      {"type", "PICKED_WORD"},
                      {"pin", "1234"},
                      {"payload", {{"guessWord", chosenWord}}}
                  });
    EXPECT_EQ(room.getSecretWord(), chosenWord);

    room.onPacket(*drawerConn, {
                      {"type", "SUBMIT_GUESS"},
                      {"pin", "1234"},
                      {"payload", {{"guess", chosenWord}}}
                  });
    EXPECT_FALSE(hostConn.hasPacketType("PLAYER_GUESSED_CORRECTLY"));

    room.onPacket(*guesserConn, {
                      {"type", "SUBMIT_GUESS"},
                      {"pin", "1234"},
                      {"payload", {{"guess", "zupelnie_zle_slowo"}}}
                  });
    EXPECT_TRUE(hostConn.hasPacketType("PLAYER_GUESSED_MISS"));

    room.onPacket(*guesserConn, {
                      {"type", "SUBMIT_GUESS"},
                      {"pin", "1234"},
                      {"payload", {{"guess", chosenWord}}}
                  });

    ASSERT_TRUE(hostConn.hasPacketType("PLAYER_GUESSED_CORRECTLY"));
    ASSERT_TRUE(hostConn.hasPacketType("ROUND_END"));

    json roundEnd = hostConn.findLastPacketOfType("ROUND_END");
    EXPECT_EQ(roundEnd.at("payload").at("word"), chosenWord);

    room.onPacket(hostConn, {{"type", "NEXT_ROUND"}, {"pin", "1234"}, {"payload", json::object()}});
    Player *secondDrawer = room.getCurrentDrawer();
    ASSERT_NE(secondDrawer, nullptr);
    EXPECT_NE(secondDrawer->getNick(), drawer->getNick());

    FakeConn *drawer2Conn = (secondDrawer->getConn() == &p1Conn) ? &p1Conn : &p2Conn;
    FakeConn *guesser2Conn = (drawer2Conn == &p1Conn) ? &p2Conn : &p1Conn;
    std::string secondWord = drawer2Conn->findLastPacketOfType("CHOOSE_WORD").at("payload").at("words")[0];

    room.onPacket(*drawer2Conn, {
                      {"type", "PICKED_WORD"},
                      {"pin", "1234"},
                      {"payload", {{"guessWord", secondWord}}}
                  });
    room.onPacket(*guesser2Conn, {
                      {"type", "SUBMIT_GUESS"},
                      {"pin", "1234"},
                      {"payload", {{"guess", secondWord}}}
                  });

    room.onPacket(hostConn, {{"type", "NEXT_ROUND"}, {"pin", "1234"}, {"payload", json::object()}});
    ASSERT_TRUE(hostConn.hasPacketType("GAME_OVER"));

    room.onPacket(hostConn, {{"type", "BACK_TO_LOBBY"}, {"pin", "1234"}, {"payload", json::object()}});
    ASSERT_TRUE(hostConn.hasPacketType("BACK_TO_LOBBY"));
    for (const auto &p: room.getPlayers()) {
        EXPECT_EQ(p.getPoints(), 0);
    }
}

TEST_F(RoomIntegrationTest, PlayerDisconnectBelowMinimumPlayersEndsGame) {
    joinPlayer(p1Conn, "Ala");
    joinPlayer(p2Conn, "Bartek");
    startGame(2, 60);

    room.onClose(p1Conn);

    EXPECT_EQ(room.getPlayersCount(), 1);
    ASSERT_TRUE(hostConn.hasPacketType("ERROR"));
    EXPECT_EQ(hostConn.findLastPacketOfType("ERROR").at("payload").at("code"), "NOT_ENOUGH_PLAYERS");
    ASSERT_TRUE(hostConn.hasPacketType("GAME_OVER"));
}
