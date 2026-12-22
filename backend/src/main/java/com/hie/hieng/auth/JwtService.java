package com.hie.hieng.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class JwtService {

	private static final String HMAC_ALG = "HmacSHA256";
	private static final Base64.Encoder B64_URL_ENC = Base64.getUrlEncoder().withoutPadding();
	private static final Base64.Decoder B64_URL_DEC = Base64.getUrlDecoder();

	private final byte[] secretBytes;
	private final long expirationMs;
	private final ObjectMapper objectMapper;

	public JwtService(
		@Value("${app.auth.jwt-secret}") String secret,
		@Value("${app.auth.jwt-expiration-ms:604800000}") long expirationMs,
		ObjectMapper objectMapper
	) {
		this.secretBytes = secret.getBytes(StandardCharsets.UTF_8);
		this.expirationMs = expirationMs > 0 ? expirationMs : 604800000L;
		this.objectMapper = objectMapper;
	}

	public record JwtClaims(
		String jti,
		long userId,
		String username,
		String role,
		long expiresAtEpochSec
	) {
	}

	public record IssuedToken(
		String token,
		String jti,
		String preview,
		Instant expiresAt
	) {
	}

	public IssuedToken issueToken(long userId, String username, String role) {
		String jti = UUID.randomUUID().toString();
		Instant now = Instant.now();
		Instant expiresAt = now.plusMillis(expirationMs);

		Map<String, Object> header = new LinkedHashMap<>();
		header.put("alg", "HS256");
		header.put("typ", "JWT");

		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("jti", jti);
		payload.put("sub", username);
		payload.put("uid", userId);
		payload.put("role", role);
		payload.put("iat", now.getEpochSecond());
		payload.put("exp", expiresAt.getEpochSecond());

		String headerPart = B64_URL_ENC.encodeToString(objectMapper.writeValueAsBytes(header));
		String payloadPart = B64_URL_ENC.encodeToString(objectMapper.writeValueAsBytes(payload));
		String signingInput = headerPart + "." + payloadPart;
		String signaturePart = B64_URL_ENC.encodeToString(sign(signingInput));
		String token = signingInput + "." + signaturePart;

		String preview = buildPreview(token);
		return new IssuedToken(token, jti, preview, expiresAt);
	}

	public Optional<JwtClaims> verifyToken(String token) {
		if (token == null || token.isBlank()) {
			return Optional.empty();
		}
		String[] parts = token.split("\\.");
		if (parts.length != 3) {
			return Optional.empty();
		}
		try {
			String signingInput = parts[0] + "." + parts[1];
			byte[] expectedSig = sign(signingInput);
			byte[] actualSig = B64_URL_DEC.decode(parts[2]);
			if (!MessageDigest.isEqual(expectedSig, actualSig)) {
				return Optional.empty();
			}

			byte[] payloadBytes = B64_URL_DEC.decode(parts[1]);
			JsonNode claims = objectMapper.readTree(payloadBytes);
			long exp = claims.path("exp").asLong(0);
			if (exp <= Instant.now().getEpochSecond()) {
				return Optional.empty();
			}

			String jti = claims.path("jti").asString("");
			long uid = claims.path("uid").asLong(0);
			String sub = claims.path("sub").asString("");
			String role = claims.path("role").asString("USER");
			if (jti.isBlank() || uid <= 0 || sub.isBlank()) {
				return Optional.empty();
			}

			return Optional.of(new JwtClaims(jti, uid, sub, role, exp));
		} catch (RuntimeException ex) {
			return Optional.empty();
		}
	}

	private byte[] sign(String signingInput) {
		try {
			Mac mac = Mac.getInstance(HMAC_ALG);
			mac.init(new SecretKeySpec(secretBytes, HMAC_ALG));
			return mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8));
		} catch (GeneralSecurityException ex) {
			throw new IllegalStateException("JWT signing unavailable", ex);
		}
	}

	private String buildPreview(String token) {
		if (token.length() <= 27) {
			return token;
		}
		return token.substring(0, 16) + "..." + token.substring(token.length() - 8);
	}
}
