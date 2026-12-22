package com.hie.hieng.auth;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.stereotype.Component;

@Component
public class PasswordHasher {

	private static final int ITERATIONS = 65536;
	private static final int SALT_BYTES = 16;
	private static final int KEY_BITS = 256;
	private static final String ALGORITHM = "PBKDF2WithHmacSHA256";
	private static final SecureRandom RANDOM = new SecureRandom();

	public String hash(String rawPassword) {
		byte[] salt = new byte[SALT_BYTES];
		RANDOM.nextBytes(salt);
		byte[] derived = pbkdf2(rawPassword.toCharArray(), salt, ITERATIONS, KEY_BITS);
		return ITERATIONS + ":"
			+ Base64.getEncoder().encodeToString(salt) + ":"
			+ Base64.getEncoder().encodeToString(derived);
	}

	public boolean verify(String rawPassword, String storedHash) {
		if (rawPassword == null || storedHash == null || storedHash.isBlank()) {
			return false;
		}
		String[] parts = storedHash.split(":");
		if (parts.length != 3) {
			return false;
		}
		try {
			int iterations = Integer.parseInt(parts[0]);
			if (iterations <= 0) {
				return false;
			}
			byte[] salt = Base64.getDecoder().decode(parts[1]);
			byte[] expected = Base64.getDecoder().decode(parts[2]);
			byte[] actual = pbkdf2(rawPassword.toCharArray(), salt, iterations, expected.length * 8);
			return MessageDigest.isEqual(expected, actual);
		} catch (IllegalArgumentException ex) {
			return false;
		}
	}

	private byte[] pbkdf2(char[] password, byte[] salt, int iterations, int keyBits) {
		PBEKeySpec spec = new PBEKeySpec(password, salt, iterations, keyBits);
		try {
			SecretKeyFactory skf = SecretKeyFactory.getInstance(ALGORITHM);
			return skf.generateSecret(spec).getEncoded();
		} catch (GeneralSecurityException ex) {
			throw new IllegalStateException("Password hashing unavailable", ex);
		} finally {
			spec.clearPassword();
		}
	}
}
