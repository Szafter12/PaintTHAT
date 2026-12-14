using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebApi.Migrations
{
    /// <inheritdoc />
    public partial class AddHostUserToGameSession : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "HostUserId",
                table: "Games",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Games_HostUserId",
                table: "Games",
                column: "HostUserId");

            migrationBuilder.AddForeignKey(
                name: "FK_Games_HostUsers_HostUserId",
                table: "Games",
                column: "HostUserId",
                principalTable: "HostUsers",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Games_HostUsers_HostUserId",
                table: "Games");

            migrationBuilder.DropIndex(
                name: "IX_Games_HostUserId",
                table: "Games");

            migrationBuilder.DropColumn(
                name: "HostUserId",
                table: "Games");
        }
    }
}
