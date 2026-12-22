package com.hie.hieng.vocabulary;

import com.hie.hieng.auth.AuthService;
import java.sql.Timestamp;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/exercises")
@CrossOrigin(origins = { "http://localhost:5173", "http://localhost:5174" })
public class ExerciseHistoryController {

	private final JdbcTemplate jdbcTemplate;
	private final AuthService authService;

	public ExerciseHistoryController(JdbcTemplate jdbcTemplate, AuthService authService) {
		this.jdbcTemplate = jdbcTemplate;
		this.authService = authService;
	}

	public record SaveMiniTestRequest(
		String lessonTitle,
		int listeningScore,
		int listeningTotal,
		int readingScore,
		int readingTotal,
		int score,
		int totalQuestions,
		double percentage,
		String resultsJson,
		String userAnswersJson,
		String profile
	) {
	}

	public record MiniTestHistoryItem(
		Long id,
		int lessonId,
		String lessonTitle,
		int listeningScore,
		int listeningTotal,
		int readingScore,
		int readingTotal,
		int score,
		int totalQuestions,
		double percentage,
		String resultsJson,
		String userAnswersJson,
		String createdAt
	) {
	}

	private void validateLessonId(int lessonId) {
		if (lessonId < 1 || lessonId > 50) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lessonId must be between 1 and 50");
		}
	}

	@GetMapping("/lessons/{lessonId}/history")
	public List<MiniTestHistoryItem> getHistory(
		@PathVariable int lessonId,
		@RequestParam(defaultValue = "hieng") String profile
	) {
		validateLessonId(lessonId);
		String effectiveProfile = authService.resolveProfile(profile);
		String sql = "SELECT id, lesson_id, lesson_title, "
			+ "COALESCE(listening_score, 0) AS listening_score, "
			+ "COALESCE(listening_total, 0) AS listening_total, "
			+ "COALESCE(reading_score, 0) AS reading_score, "
			+ "COALESCE(reading_total, 0) AS reading_total, "
			+ "score, total_questions, percentage, results_json, user_answers_json, created_at "
			+ "FROM toeic_test_history "
			+ "WHERE lesson_id = ? AND user_profile = ? "
			+ "ORDER BY created_at DESC, id DESC";

		return jdbcTemplate.query(
			sql,
			(rs, rowNum) -> {
				Timestamp ts = rs.getTimestamp("created_at");
				return new MiniTestHistoryItem(
					rs.getLong("id"),
					rs.getInt("lesson_id"),
					rs.getString("lesson_title"),
					rs.getInt("listening_score"),
					rs.getInt("listening_total"),
					rs.getInt("reading_score"),
					rs.getInt("reading_total"),
					rs.getInt("score"),
					rs.getInt("total_questions"),
					rs.getDouble("percentage"),
					rs.getString("results_json"),
					rs.getString("user_answers_json"),
					ts != null ? ts.toInstant().toString() : ""
				);
			},
			lessonId,
			effectiveProfile
		);
	}

	@PostMapping("/lessons/{lessonId}/history")
	public MiniTestHistoryItem saveHistory(
		@PathVariable int lessonId,
		@RequestBody SaveMiniTestRequest request
	) {
		validateLessonId(lessonId);
		if (request == null || request.totalQuestions() <= 0) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "totalQuestions must be positive");
		}
		if (request.score() < 0 || request.score() > request.totalQuestions()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "score out of range");
		}

		String profile = authService.resolveProfile(request.profile());

		String sql = "INSERT INTO toeic_test_history "
			+ "(lesson_id, lesson_title, listening_score, listening_total, reading_score, reading_total, "
			+ "score, total_questions, percentage, results_json, user_answers_json, user_profile, created_at) "
			+ "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW()) "
			+ "RETURNING id, created_at";

		Object[] meta = jdbcTemplate.queryForObject(
			sql,
			(rs, rowNum) -> new Object[] { rs.getLong("id"), rs.getTimestamp("created_at") },
			lessonId,
			request.lessonTitle(),
			request.listeningScore(),
			request.listeningTotal(),
			request.readingScore(),
			request.readingTotal(),
			request.score(),
			request.totalQuestions(),
			request.percentage(),
			request.resultsJson(),
			request.userAnswersJson(),
			profile
		);

		Long newId = meta != null ? (Long) meta[0] : null;
		Timestamp createdAt = meta != null ? (Timestamp) meta[1] : null;

		return new MiniTestHistoryItem(
			newId,
			lessonId,
			request.lessonTitle(),
			request.listeningScore(),
			request.listeningTotal(),
			request.readingScore(),
			request.readingTotal(),
			request.score(),
			request.totalQuestions(),
			request.percentage(),
			request.resultsJson(),
			request.userAnswersJson(),
			createdAt != null ? createdAt.toInstant().toString() : ""
		);
	}
}
