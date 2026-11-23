using FluentValidation;
using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Exceptions;

namespace WeatherAL.Application.Features.Auth;

public record LoginCommand(string Username, string Password) : IRequest<LoginResultDto>;

public class LoginValidator : AbstractValidator<LoginCommand>
{
    public LoginValidator()
    {
        RuleFor(x => x.Username).NotEmpty();
        RuleFor(x => x.Password).NotEmpty();
    }
}

public class LoginHandler : IRequestHandler<LoginCommand, LoginResultDto>
{
    private readonly IUserRepository _userRepository;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IJwtTokenGenerator _jwtGenerator;

    public LoginHandler(
        IUserRepository userRepository,
        IPasswordHasher passwordHasher,
        IJwtTokenGenerator jwtGenerator)
    {
        _userRepository = userRepository;
        _passwordHasher = passwordHasher;
        _jwtGenerator = jwtGenerator;
    }

    public async Task<LoginResultDto> Handle(LoginCommand request, CancellationToken ct)
    {
        var user = await _userRepository.GetByUsernameWithRoleAsync(request.Username.Trim(), ct);
        if (user is null || !user.IsActive || !_passwordHasher.Verify(request.Password, user.PasswordHash))
        {
            throw new UnauthorizedException("Invalid username or password.");
        }

        var (token, expiresAtUtc) = _jwtGenerator.GenerateToken(user);
        return new LoginResultDto(token, user.Username, user.FullName, user.Role.Name, expiresAtUtc);
    }
}
