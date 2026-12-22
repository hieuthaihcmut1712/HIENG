package com.hie.hieng.auth;

import com.hie.hieng.auth.AuthService.AuthResult;
import com.hie.hieng.auth.AuthService.UserProfile;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = { "http://localhost:5173", "http://localhost:5174" })
public class AuthController {

	private final AuthService authService;

	public AuthController(AuthService authService) {
		this.authService = authService;
	}

	public record AuthConfigResponse(String googleClientId, boolean googleEnabled) {
	}

	public record RegisterRequest(
		String username,
		String email,
		String password,
		String displayName
	) {
	}

	public record LoginRequest(String identifier, String password) {
	}

	public record GoogleLoginRequest(String credential) {
	}

	@GetMapping("/config")
	public AuthConfigResponse getConfig() {
		String clientId = authService.getGoogleClientId();
		return new AuthConfigResponse(clientId, !clientId.isEmpty());
	}

	@PostMapping("/register")
	public AuthResult register(@RequestBody RegisterRequest request, HttpServletRequest httpRequest) {
		return authService.register(
			request != null ? request.username() : null,
			request != null ? request.email() : null,
			request != null ? request.password() : null,
			request != null ? request.displayName() : null,
			resolveClientIp(httpRequest),
			httpRequest.getHeader("User-Agent")
		);
	}

	@PostMapping("/login")
	public AuthResult login(@RequestBody LoginRequest request, HttpServletRequest httpRequest) {
		return authService.login(
			request != null ? request.identifier() : null,
			request != null ? request.password() : null,
			resolveClientIp(httpRequest),
			httpRequest.getHeader("User-Agent")
		);
	}

	@PostMapping("/google")
	public AuthResult loginWithGoogle(@RequestBody GoogleLoginRequest request, HttpServletRequest httpRequest) {
		return authService.loginWithGoogle(
			request != null ? request.credential() : null,
			resolveClientIp(httpRequest),
			httpRequest.getHeader("User-Agent")
		);
	}

	@GetMapping("/me")
	public UserProfile me(@RequestHeader(value = "Authorization", required = false) String authHeader) {
		return authService.requireUser(authHeader);
	}

	@PostMapping("/logout")
	public Map<String, Boolean> logout(
		@RequestHeader(value = "Authorization", required = false) String authHeader
	) {
		authService.logout(authHeader);
		return Map.of("ok", true);
	}

	private String resolveClientIp(HttpServletRequest request) {
		String forwarded = request.getHeader("X-Forwarded-For");
		if (forwarded != null && !forwarded.isBlank()) {
			int commaIdx = forwarded.indexOf(',');
			return commaIdx > 0 ? forwarded.substring(0, commaIdx).trim() : forwarded.trim();
		}
		return request.getRemoteAddr();
	}
}
