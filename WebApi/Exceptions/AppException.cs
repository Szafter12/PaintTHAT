namespace WebApi.Exceptions;

public class BadRequestException(string message) : Exception(message);
public class UnauthorizedException(string message) : Exception(message);
public class ConflictException(string message) : Exception(message);