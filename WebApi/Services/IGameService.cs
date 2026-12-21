using WebApi.DTOs;

namespace WebApi.Services;

public interface IGameService
{
    Task<CreateRoomResponseDto> CreateRoomAsync(string? hostUsername, Guid? hostUserId = null);
    Task<string> SaveRoundDrawingAsync(SaveRoundDto dto);
    Task<List<GameHistoryDto>> GetGamesHistoryAsync(Guid? hostUserId, string? hostEmail = null);
    Task CloseRoomAsync(string pin);
}