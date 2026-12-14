#include <gtest/gtest.h>
#include "Player.hpp"
#include "../FakeConn.hpp"

namespace {
    class PlayerUnitTest : public ::testing::Test {
    protected:
        FakeConn conn{};
        Player player{"Marek", conn};
    };
}

TEST_F(PlayerUnitTest, InitializesWithDefaultValues) {
    EXPECT_EQ(player.getNick(), "Marek");
    EXPECT_EQ(player.getPoints(), 0);
    EXPECT_EQ(player.getPointsCurrentRound(), 0);
    EXPECT_FALSE(player.getIsDrawer());
    EXPECT_FALSE(player.getIsGuessed());
    EXPECT_EQ(player.getConn(), &conn);
}

TEST_F(PlayerUnitTest, GuesserPointsSetRoundScoreAndAddToTotal) {
    player.setIsDrawer(false);
    player.addPoints(250);

    EXPECT_EQ(player.getPoints(), 250);
    EXPECT_EQ(player.getPointsCurrentRound(), 250);
}

TEST_F(PlayerUnitTest, DrawerPointsAccumulateDuringSameRound) {
    player.setIsDrawer(true);
    player.addPoints(50);
    player.addPoints(50);
    player.addPoints(50);

    EXPECT_EQ(player.getPoints(), 150);
    EXPECT_EQ(player.getPointsCurrentRound(), 150);
}

TEST_F(PlayerUnitTest, ResetCurrentRoundPointsPreservesTotalScore) {
    player.addPoints(300);
    player.resetCurrentRoundPoints();

    EXPECT_EQ(player.getPointsCurrentRound(), 0);
    EXPECT_EQ(player.getPoints(), 300);
}

TEST_F(PlayerUnitTest, ResetPointsClearsTotalScore) {
    player.addPoints(450);
    player.resetPoints();
    player.resetCurrentRoundPoints();

    EXPECT_EQ(player.getPoints(), 0);
    EXPECT_EQ(player.getPointsCurrentRound(), 0);
}

TEST_F(PlayerUnitTest, ConnectionResetAndReassignWorksCorrectly) {
    FakeConn newConn;

    player.resetConn();
    EXPECT_EQ(player.getConn(), nullptr);

    player.setConn(newConn);
    EXPECT_EQ(player.getConn(), &newConn);
}
