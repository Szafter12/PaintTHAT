using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using WebApi.DTOs;
using WebApi.Services;

namespace WebApi.Controllers;

[ApiController]
[Route("api/rooms")]
public class RoomsController : ControllerBase
{
    private readonly IGameService _gameService;

    public RoomsController(IGameService gameService)
    {
        _gameService = gameService;
    }

    [HttpPost("create")]
    public async Task<ActionResult<CreateRoomResponseDto>> CreateRoom(
        [FromBody] CreateRoomRequestDto? request = null
    )
    {
        var userIdRaw = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var email = User.FindFirstValue(ClaimTypes.Email);

        Guid? hostUserId = Guid.TryParse(userIdRaw, out var parsedId) ? parsedId : null;
        var effectiveHostName = !string.IsNullOrWhiteSpace(email) ? email : request?.HostUsername;

        var result = await _gameService.CreateRoomAsync(effectiveHostName, hostUserId);
        return Ok(result);
    }

    [HttpPost("{pin}/close")]
    public async Task<IActionResult> CloseRoom([FromRoute] string pin)
    {
        await _gameService.CloseRoomAsync(pin);
        return Ok(new { message = $"Pokój {pin} został zamknięty." });
    }
}
