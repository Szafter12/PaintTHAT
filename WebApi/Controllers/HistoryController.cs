using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebApi.DTOs;
using WebApi.Services;

namespace WebApi.Controllers;

[ApiController]
[Route("api/history")]
public class HistoryController : ControllerBase
{
    private readonly IGameService _gameService;

    public HistoryController(IGameService gameService)
    {
        _gameService = gameService;
    }

    [HttpPost("save-round")]
    public async Task<IActionResult> SaveRound([FromBody] SaveRoundDto dto)
    {
        try
        {
            var imageUrl = await _gameService.SaveRoundDrawingAsync(dto);
            return Ok(new { imageUrl });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
    }

    [Authorize]
    [HttpGet]
    public async Task<ActionResult<List<GameHistoryDto>>> GetHistory()
    {
        var userIdRaw = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var email = User.FindFirstValue(ClaimTypes.Email);

        Guid? hostUserId = Guid.TryParse(userIdRaw, out var parsedId) ? parsedId : null;
        if (hostUserId == null && string.IsNullOrWhiteSpace(email))
        {
            return Unauthorized(new { message = "Brak identyfikatora użytkownika w tokenie." });
        }

        var history = await _gameService.GetGamesHistoryAsync(hostUserId, email);
        return Ok(history);
    }
}