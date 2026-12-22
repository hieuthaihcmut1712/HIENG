package com.hie.hieng.auth;

import com.hie.hieng.auth.JwtService.IssuedToken;
import com.hie.hieng.auth.JwtService.JwtClaims;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class AuthService {

	private static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-zA-Z0-9._-]{3,40}$");
	private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
	private static final String BEARER_PREFIX = "Bearer ";

	private final JdbcTemplate jdbcTemplate;
	private final PasswordHasher passwordHasher;
	private final JwtService jwtService;
	private final ObjectMapper objectMapper;
	private final String googleClientId;
	private final HttpClient httpClient;

	public AuthService(
		JdbcTemplate jdbcTemplate,
		PasswordHasher passwordHasher,
		JwtService jwtService,
		ObjectMapper objectMapper,
		@Value("${app.auth.google-client-id:}") String googleClientId
	) {
		this.jdbcTemplate = jdbcTemplate;
		this.passwordHasher = passwordHasher;
		this.jwtService = jwtService;
		this.objectMapper = objectMapper;
		this.googleClientId = googleClientId != null ? googleClientId.trim() : "";
		this.httpClient = HttpClient.newBuilder()
			.connectTimeout(Duration.ofSeconds(8))
			.build();
	}

	public record UserProfile(
		Long id,
		String username,
		String email,
		String displayName,
		String avatarUrl,
		String authProvider,
		String role
	) {
	}

	public record AuthResult(
		String token,
		String expiresAt,
		UserProfile user
	) {
	}

	public record GoogleIdentity(
		String sub,
		String email,
		String name,
		String picture
	) {
	}

	private record UserRow(
		Long id,
		String username,
		String email,
		String displayName,
		String avatarUrl,
		String passwordHash,
		String authProvider,
		String role,
		boolean enabled
	) {
		UserProfile toProfile() {
			return new UserProfile(id, username, email, displayName, avatarUrl, authProvider, role);
		}
	}

	public String getGoogleClientId() {
		return googleClientId;
	}

	public AuthResult register(
		String rawUsername,
		String rawEmail,
		String rawPassword,
		String rawDisplayName,
		String ip,
		String userAgent
	) {
		String username = rawUsername == null ? "" : rawUsername.trim().toLowerCase(Locale.ROOT);
		String email = rawEmail == null ? "" : rawEmail.trim().toLowerCase(Locale.ROOT);
		String password = rawPassword == null ? "" : rawPassword;
		String displayName = (rawDisplayName == null || rawDisplayName.isBlank())
			? username
			: rawDisplayName.trim();
		if (displayName.length() > 100) {
			displayName = displayName.substring(0, 100);
		}

		if (!USERNAME_PATTERN.matcher(username).matches()) {
			throw new ResponseStatusException(
				HttpStatus.BAD_REQUEST,
				"Tên đăng nhập gồm 3–40 ký tự (chữ không dấu, số, ., _, -)"
			);
		}
		if (!EMAIL_PATTERN.matcher(email).matches() || email.length() > 150) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email không hợp lệ");
		}
		if (password.length() < 6) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mật khẩu tối thiểu 6 ký tự");
		}

		Integer usernameCount = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM app_users WHERE LOWER(username) = ?",
			Integer.class,
			username
		);
		if (usernameCount != null && usernameCount > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Tên đăng nhập đã tồn tại");
		}

		Integer emailCount = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM app_users WHERE LOWER(email) = ?",
			Integer.class,
			email
		);
		if (emailCount != null && emailCount > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Email đã được đăng ký");
		}

		String passwordHash = passwordHasher.hash(password);
		Long newId = jdbcTemplate.queryForObject(
			"INSERT INTO app_users "
				+ "(username, email, display_name, password_hash, auth_provider, role, enabled, "
				+ "all_decks_allowed, created_at, updated_at, last_login_at) "
				+ "VALUES (?, ?, ?, ?, 'LOCAL', 'USER', true, true, NOW(), NOW(), NOW()) "
				+ "RETURNING id",
			Long.class,
			username,
			email,
			displayName,
			passwordHash
		);

		UserProfile profile = new UserProfile(newId, username, email, displayName, null, "LOCAL", "USER");
		return issueAndStoreToken(profile, "LOCAL", ip, userAgent);
	}

	public AuthResult login(String rawIdentifier, String rawPassword, String ip, String userAgent) {
		String identifier = rawIdentifier == null ? "" : rawIdentifier.trim();
		String password = rawPassword == null ? "" : rawPassword;
		if (identifier.isEmpty() || password.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vui lòng nhập tài khoản và mật khẩu");
		}

		List<UserRow> rows = jdbcTemplate.query(
			"SELECT id, username, email, display_name, avatar_url, password_hash, auth_provider, role, enabled "
				+ "FROM app_users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1",
			(rs, rowNum) -> new UserRow(
				rs.getLong("id"),
				rs.getString("username"),
				rs.getString("email"),
				rs.getString("display_name"),
				rs.getString("avatar_url"),
				rs.getString("password_hash"),
				rs.getString("auth_provider"),
				rs.getString("role"),
				rs.getBoolean("enabled")
			),
			identifier,
			identifier
		);

		if (rows.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sai tài khoản hoặc mật khẩu");
		}
		UserRow user = rows.get(0);
		if (!user.enabled()) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tài khoản đã bị vô hiệu hóa");
		}
		if (user.passwordHash() == null || !passwordHasher.verify(password, user.passwordHash())) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sai tài khoản hoặc mật khẩu");
		}

		jdbcTemplate.update(
			"UPDATE app_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = ?",
			user.id()
		);
		return issueAndStoreToken(user.toProfile(), "LOCAL", ip, userAgent);
	}

	public AuthResult loginWithGoogle(String idToken, String ip, String userAgent) {
		if (googleClientId.isEmpty()) {
			throw new ResponseStatusException(
				HttpStatus.SERVICE_UNAVAILABLE,
				"Chưa cấu hình GOOGLE_CLIENT_ID trên máy chủ"
			);
		}
		if (idToken == null || idToken.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu Google credential token");
		}

		GoogleIdentity identity = verifyGoogleIdToken(idToken.trim());
		return authenticateVerifiedGoogleUser(identity, ip, userAgent);
	}

	private GoogleIdentity verifyGoogleIdToken(String idToken) {
		String encoded = URLEncoder.encode(idToken, StandardCharsets.UTF_8);
		HttpRequest request = HttpRequest.newBuilder()
			.uri(URI.create("https://oauth2.googleapis.com/tokeninfo?id_token=" + encoded))
			.timeout(Duration.ofSeconds(8))
			.GET()
			.build();

		try {
			HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
			if (response.statusCode() != 200) {
				throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Token Google không hợp lệ hoặc đã hết hạn");
			}
			JsonNode node = objectMapper.readTree(response.body());
			String aud = node.path("aud").asString("");
			String iss = node.path("iss").asString("");
			String sub = node.path("sub").asString("");
			String email = node.path("email").asString("");
			String name = node.path("name").asString("");
			String picture = node.path("picture").asString("");
			long exp = node.path("exp").asLong(0);

			JsonNode emailVerifiedNode = node.path("email_verified");
			boolean emailVerified = emailVerifiedNode.isBoolean()
				? emailVerifiedNode.asBoolean(false)
				: "true".equalsIgnoreCase(emailVerifiedNode.asString(""));

			boolean validIssuer = "https://accounts.google.com".equals(iss) || "accounts.google.com".equals(iss);
			if (!googleClientId.equals(aud)
				|| !validIssuer
				|| !emailVerified
				|| exp <= Instant.now().getEpochSecond()
				|| sub.isBlank()
				|| email.isBlank()) {
				throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Xác thực tài khoản Google thất bại");
			}

			return new GoogleIdentity(sub, email.toLowerCase(Locale.ROOT), name, picture);
		} catch (IOException ex) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Không thể xác minh token Google");
		} catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Xác minh token Google bị gián đoạn");
		}
	}

	public AuthResult authenticateVerifiedGoogleUser(GoogleIdentity identity, String ip, String userAgent) {
		String email = identity.email().trim().toLowerCase(Locale.ROOT);
		String sub = identity.sub().trim();
		String name = identity.name() != null ? identity.name().trim() : "";
		String picture = identity.picture() != null ? identity.picture().trim() : "";
		if (name.length() > 100) {
			name = name.substring(0, 100);
		}
		if (picture.length() > 500) {
			picture = picture.substring(0, 500);
		}

		List<UserRow> rows = jdbcTemplate.query(
			"SELECT id, username, email, display_name, avatar_url, password_hash, auth_provider, role, enabled "
				+ "FROM app_users WHERE google_id = ? OR LOWER(email) = LOWER(?) "
				+ "ORDER BY CASE WHEN google_id = ? THEN 0 ELSE 1 END LIMIT 1",
			(rs, rowNum) -> new UserRow(
				rs.getLong("id"),
				rs.getString("username"),
				rs.getString("email"),
				rs.getString("display_name"),
				rs.getString("avatar_url"),
				rs.getString("password_hash"),
				rs.getString("auth_provider"),
				rs.getString("role"),
				rs.getBoolean("enabled")
			),
			sub,
			email,
			sub
		);

		UserProfile profile;
		if (!rows.isEmpty()) {
			UserRow existing = rows.get(0);
			if (!existing.enabled()) {
				throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tài khoản đã bị vô hiệu hóa");
			}
			String nextAvatar = picture.isEmpty() ? existing.avatarUrl() : picture;
			String nextDisplayName = (existing.displayName() == null || existing.displayName().isBlank())
				? (name.isEmpty() ? existing.username() : name)
				: existing.displayName();

			jdbcTemplate.update(
				"UPDATE app_users SET "
					+ "google_id = COALESCE(google_id, ?), "
					+ "avatar_url = COALESCE(NULLIF(?, ''), avatar_url), "
					+ "display_name = COALESCE(NULLIF(display_name, ''), ?), "
					+ "last_login_at = NOW(), updated_at = NOW() "
					+ "WHERE id = ?",
				sub,
				picture,
				nextDisplayName,
				existing.id()
			);
			profile = new UserProfile(
				existing.id(),
				existing.username(),
				existing.email(),
				nextDisplayName,
				nextAvatar,
				existing.authProvider(),
				existing.role()
			);
		} else {
			String username = generateUniqueUsername(email);
			String displayName = name.isEmpty() ? username : name;
			String placeholderHash = passwordHasher.hash(UUID.randomUUID().toString());
			Long newId = jdbcTemplate.queryForObject(
				"INSERT INTO app_users "
					+ "(username, email, display_name, avatar_url, password_hash, auth_provider, google_id, "
					+ "role, enabled, all_decks_allowed, created_at, updated_at, last_login_at) "
					+ "VALUES (?, ?, ?, NULLIF(?, ''), ?, 'GOOGLE', ?, 'USER', true, true, NOW(), NOW(), NOW()) "
					+ "RETURNING id",
				Long.class,
				username,
				email,
				displayName,
				picture,
				placeholderHash,
				sub
			);
			profile = new UserProfile(
				newId,
				username,
				email,
				displayName,
				picture.isEmpty() ? null : picture,
				"GOOGLE",
				"USER"
			);
		}

		return issueAndStoreToken(profile, "GOOGLE", ip, userAgent);
	}

	private String generateUniqueUsername(String email) {
		int atIdx = email.indexOf('@');
		String rawPrefix = atIdx > 0 ? email.substring(0, atIdx) : email;
		String sanitized = rawPrefix.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "");
		if (sanitized.length() < 3) {
			sanitized = "user";
		}
		if (sanitized.length() > 36) {
			sanitized = sanitized.substring(0, 36);
		}

		String candidate = sanitized;
		int suffix = 1;
		while (true) {
			Integer count = jdbcTemplate.queryForObject(
				"SELECT COUNT(*) FROM app_users WHERE LOWER(username) = ?",
				Integer.class,
				candidate
			);
			if (count == null || count == 0) {
				return candidate;
			}
			candidate = sanitized + suffix;
			suffix += 1;
		}
	}

	private AuthResult issueAndStoreToken(
		UserProfile profile,
		String authMethod,
		String ip,
		String userAgent
	) {
		IssuedToken issued = jwtService.issueToken(profile.id(), profile.username(), profile.role());
		String safeIp = truncate(ip, 100);
		String safeUa = truncate(userAgent, 500);

		jdbcTemplate.update(
			"INSERT INTO user_tokens "
				+ "(user_id, jti, auth_method, token_preview, ip_address, user_agent, revoked, created_at, expires_at, last_used_at) "
				+ "VALUES (?, ?, ?, ?, ?, ?, false, NOW(), ?, NOW())",
			profile.id(),
			issued.jti(),
			authMethod,
			issued.preview(),
			safeIp,
			safeUa,
			Timestamp.from(issued.expiresAt())
		);

		return new AuthResult(issued.token(), issued.expiresAt().toString(), profile);
	}

	public Optional<UserProfile> authenticateBearerHeader(String authorizationHeader) {
		if (authorizationHeader == null || authorizationHeader.isBlank()) {
			return Optional.empty();
		}
		if (!authorizationHeader.startsWith(BEARER_PREFIX)) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authorization header không hợp lệ");
		}
		String token = authorizationHeader.substring(BEARER_PREFIX.length()).trim();
		JwtClaims claims = jwtService.verifyToken(token)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập đã hết hạn"));

		Integer validTokenCount = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM user_tokens WHERE jti = ? AND revoked = false AND expires_at > NOW()",
			Integer.class,
			claims.jti()
		);
		if (validTokenCount == null || validTokenCount == 0) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập đã bị thu hồi");
		}

		List<UserProfile> users = jdbcTemplate.query(
			"SELECT id, username, email, display_name, avatar_url, auth_provider, role "
				+ "FROM app_users WHERE id = ? AND enabled = true LIMIT 1",
			(rs, rowNum) -> new UserProfile(
				rs.getLong("id"),
				rs.getString("username"),
				rs.getString("email"),
				rs.getString("display_name"),
				rs.getString("avatar_url"),
				rs.getString("auth_provider"),
				rs.getString("role")
			),
			claims.userId()
		);
		if (users.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tài khoản không khả dụng");
		}

		jdbcTemplate.update("UPDATE user_tokens SET last_used_at = NOW() WHERE jti = ?", claims.jti());
		return Optional.of(users.get(0));
	}

	public UserProfile requireUser(String authorizationHeader) {
		return authenticateBearerHeader(authorizationHeader)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Vui lòng đăng nhập"));
	}

	public String resolveProfile(String fallbackProfile) {
		RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
		if (attrs instanceof ServletRequestAttributes servletAttrs) {
			HttpServletRequest request = servletAttrs.getRequest();
			String authHeader = request.getHeader("Authorization");
			Optional<UserProfile> authenticated = authenticateBearerHeader(authHeader);
			if (authenticated.isPresent()) {
				return authenticated.get().username();
			}
		}
		return (fallbackProfile == null || fallbackProfile.isBlank()) ? "hieng" : fallbackProfile.trim();
	}

	public void logout(String authorizationHeader) {
		if (authorizationHeader == null || !authorizationHeader.startsWith(BEARER_PREFIX)) {
			return;
		}
		String token = authorizationHeader.substring(BEARER_PREFIX.length()).trim();
		jwtService.verifyToken(token).ifPresent(claims ->
			jdbcTemplate.update("UPDATE user_tokens SET revoked = true WHERE jti = ?", claims.jti())
		);
	}

	private String truncate(String value, int maxLen) {
		if (value == null) {
			return null;
		}
		String trimmed = value.trim();
		return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
	}
}
