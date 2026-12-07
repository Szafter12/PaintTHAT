#include <gtest/gtest.h>
#include "Room.hpp"
#include "PacketBuilder.hpp"
#include "../FakeConn.hpp"

class GuessingAndPacketTest : public ::testing::Test {
protected:
    FakeConn hostConn{};
    Room room{hostConn, "9999"};
};

TEST_F(GuessingAndPacketTest, ExactMatchReturnsGuessed) {
    room.setGuessingWord("komputer");
    EXPECT_EQ(room.checkGuess("komputer"), Guessing::Guessed);
}

TEST_F(GuessingAndPacketTest, CaseInsensitiveAndWhitespaceTrimmedMatchReturnsGuessed) {
    room.setGuessingWord("Samochod");
    EXPECT_EQ(room.checkGuess("SAMOCHOD"), Guessing::Guessed);
    EXPECT_EQ(room.checkGuess("  samochod  "), Guessing::Guessed);
}

TEST_F(GuessingAndPacketTest, SingleTypoReturnsAlmostGuess) {
    room.setGuessingWord("zamek");

    EXPECT_EQ(room.checkGuess("zamki"), Guessing::Miss); // odległość 2
    EXPECT_EQ(room.checkGuess("zame"), Guessing::Almost_Guess); // usunięcie 1 znaku
    EXPECT_EQ(room.checkGuess("zamekk"), Guessing::Almost_Guess); // dodanie 1 znaku
    EXPECT_EQ(room.checkGuess("samek"), Guessing::Almost_Guess); // zamiana 1 znaku
}

TEST_F(GuessingAndPacketTest, CompletelyDifferentWordReturnsMiss) {
    room.setGuessingWord("drzewo");
    EXPECT_EQ(room.checkGuess("telewizor"), Guessing::Miss);
    EXPECT_EQ(room.checkGuess(""), Guessing::Miss);
}

TEST_F(GuessingAndPacketTest, PacketBuilderFormatsErrorCorrectly) {
    json pkt = Packet::makeError("ROOM_NOT_FOUND", "Nie znaleziono pokoju");

    EXPECT_EQ(pkt.at("type"), "ERROR");
    EXPECT_EQ(pkt.at("payload").at("code"), "ROOM_NOT_FOUND");
    EXPECT_EQ(pkt.at("payload").at("message"), "Nie znaleziono pokoju");
}

TEST_F(GuessingAndPacketTest, PacketBuilderGameSummarySortsLeaderboardDescending) {
    FakeConn c1, c2, c3;
    std::vector<Player> players;
    players.emplace_back("Ala", c1);
    players.emplace_back("Bartek", c2);
    players.emplace_back("Celina", c3);

    players[0].addPoints(150);
    players[1].addPoints(500);
    players[2].addPoints(300);

    json summary = Packet::makeGameSummary(players);
    ASSERT_EQ(summary.at("type"), "GAME_OVER");

    const auto &lb = summary.at("payload").at("leaderboard");
    ASSERT_EQ(lb.size(), 3);
    EXPECT_EQ(lb[0].at("nickname"), "Bartek");
    EXPECT_EQ(lb[0].at("place"), 1);
    EXPECT_EQ(lb[0].at("score"), 500);

    EXPECT_EQ(lb[1].at("nickname"), "Celina");
    EXPECT_EQ(lb[1].at("place"), 2);

    EXPECT_EQ(lb[2].at("nickname"), "Ala");
    EXPECT_EQ(lb[2].at("place"), 3);
}
