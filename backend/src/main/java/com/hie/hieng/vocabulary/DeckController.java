package com.hie.hieng.vocabulary;

import com.hie.hieng.auth.AuthService;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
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
@RequestMapping("/api/decks")
@CrossOrigin(origins = { "http://localhost:5173", "http://localhost:5174" })
public class DeckController {

	private static final Set<String> PROGRESS_TABLES = Set.of(
		"word_progress",
		"reverse_word_progress",
		"listening_progress"
	);

	private final DeckRepository deckRepository;
	private final WordRepository wordRepository;
	private final JdbcTemplate jdbcTemplate;
	private final AuthService authService;

	public DeckController(
		DeckRepository deckRepository,
		WordRepository wordRepository,
		JdbcTemplate jdbcTemplate,
		AuthService authService
	) {
		this.deckRepository = deckRepository;
		this.wordRepository = wordRepository;
		this.jdbcTemplate = jdbcTemplate;
		this.authService = authService;
	}

	public record ModeProgress(
		int mastered,
		int remembering,
		int learning,
		int percent
	) {
	}

	public record DeckSummary(
		Long id,
		String name,
		String description,
		int wordCount,
		List<String> previewWords,
		Map<String, ModeProgress> progress
	) {
	}

	public record WordItem(
		Long id,
		String word,
		String phonetic,
		String partOfSpeech,
		String meaning,
		String example,
		int quizWeight,
		int reverseWeight,
		int listeningWeight
	) {
	}

	public record ReviewRequest(
		Long wordId,
		String mode,
		boolean correct,
		Double responseTimeSeconds,
		Integer replayCount,
		String profile
	) {
	}

	public record WeightOutcome(
		int newWeight,
		int delta,
		String rating
	) {
	}

	public record ReviewResponse(
		Long wordId,
		int oldWeight,
		int newWeight,
		int delta,
		String rating,
		ModeProgress deckProgress
	) {
	}

	public static WeightOutcome calculateWeightOutcome(
		String mode,
		int oldWeight,
		boolean correct,
		double responseTimeSeconds,
		int replayCount
	) {
		if ("listen-spell".equals(mode)) {
			if (!correct) {
				return new WeightOutcome(oldWeight + 1, 1, "Wrong");
			}
			if (replayCount <= 0) {
				int next = Math.max(1, oldWeight - 2);
				return new WeightOutcome(next, -2, "Perfect");
			}
			if (replayCount <= 2) {
				int next = Math.max(1, oldWeight - 1);
				return new WeightOutcome(next, -1, "Good");
			}
			return new WeightOutcome(oldWeight, 0, "Slow");
		}

		if (!correct) {
			return new WeightOutcome(oldWeight + 2, 2, "Wrong");
		}
		if (responseTimeSeconds < 1.5) {
			int next = Math.max(1, oldWeight - 3);
			return new WeightOutcome(next, -3, "Perfect");
		}
		if (responseTimeSeconds < 3.0) {
			int next = Math.max(1, oldWeight - 2);
			return new WeightOutcome(next, -2, "Great");
		}
		if (responseTimeSeconds < 5.0) {
			int next = Math.max(1, oldWeight - 1);
			return new WeightOutcome(next, -1, "Good");
		}
		return new WeightOutcome(oldWeight, 0, "Slow");
	}

	private record ModeConfig(String table, int defaultWeight, int rememberingThreshold) {
	}

	private ModeConfig resolveModeConfig(String mode) {
		if (mode == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mode is required");
		}
		return switch (mode) {
			case "en-to-vi" -> new ModeConfig("word_progress", 10, 5);
			case "vi-to-en" -> new ModeConfig("reverse_word_progress", 10, 5);
			case "listen-spell" -> new ModeConfig("listening_progress", 5, 3);
			default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported mode: " + mode);
		};
	}

	private Map<Long, int[]> loadProgressCounts(String table, int maxWeight, String profile) {
		if (!PROGRESS_TABLES.contains(table)) {
			throw new IllegalArgumentException("Unsupported progress table: " + table);
		}
		String sql = "SELECT deck_id, "
			+ "COUNT(*) FILTER (WHERE weight <= 1) AS mastered, "
			+ "COUNT(*) FILTER (WHERE weight > 1 AND weight < ?) AS remembering "
			+ "FROM " + table + " "
			+ "WHERE user_profile = ? "
			+ "GROUP BY deck_id";

		Map<Long, int[]> result = new HashMap<>();
		jdbcTemplate.query(
			sql,
			rs -> {
				long deckId = rs.getLong("deck_id");
				int mastered = rs.getInt("mastered");
				int remembering = rs.getInt("remembering");
				result.put(deckId, new int[] { mastered, remembering });
			},
			maxWeight,
			profile
		);
		return result;
	}

	private ModeProgress loadSingleDeckProgress(
		String table,
		int maxWeight,
		Long deckId,
		int wordCount,
		String profile
	) {
		if (!PROGRESS_TABLES.contains(table)) {
			throw new IllegalArgumentException("Unsupported progress table: " + table);
		}
		String sql = "SELECT "
			+ "COUNT(*) FILTER (WHERE weight <= 1) AS mastered, "
			+ "COUNT(*) FILTER (WHERE weight > 1 AND weight < ?) AS remembering "
			+ "FROM " + table + " "
			+ "WHERE deck_id = ? AND user_profile = ?";

		int[] counts = jdbcTemplate.queryForObject(
			sql,
			(rs, rowNum) -> new int[] { rs.getInt("mastered"), rs.getInt("remembering") },
			maxWeight,
			deckId,
			profile
		);
		return toModeProgress(counts, wordCount);
	}

	private Map<Long, Integer> loadWordWeights(String table, Long deckId, String profile) {
		if (!PROGRESS_TABLES.contains(table)) {
			throw new IllegalArgumentException("Unsupported progress table: " + table);
		}
		String sql = "SELECT word_id, weight FROM " + table + " WHERE deck_id = ? AND user_profile = ?";
		Map<Long, Integer> result = new HashMap<>();
		jdbcTemplate.query(
			sql,
			rs -> {
				result.put(rs.getLong("word_id"), rs.getInt("weight"));
			},
			deckId,
			profile
		);
		return result;
	}

	private ModeProgress toModeProgress(int[] counts, int wordCount) {
		int mastered = counts != null ? counts[0] : 0;
		int remembering = counts != null ? counts[1] : 0;
		int learning = Math.max(0, wordCount - mastered - remembering);
		int percent = wordCount > 0
			? (int) Math.round(((mastered * 2 + remembering) * 100.0) / (wordCount * 2.0))
			: 0;
		return new ModeProgress(mastered, remembering, learning, percent);
	}

	@GetMapping
	public List<DeckSummary> getAllDecks(@RequestParam(defaultValue = "hieng") String profile) {
		String effectiveProfile = authService.resolveProfile(profile);
		List<Deck> decks = deckRepository.findAllByOrderByIdAsc();
		Map<Long, List<Word>> wordsByDeck = wordRepository.findAllByOrderByDeckIdAscIdAsc()
			.stream()
			.collect(Collectors.groupingBy(Word::getDeckId));

		Map<Long, int[]> quizCounts = loadProgressCounts("word_progress", 5, effectiveProfile);
		Map<Long, int[]> reverseCounts = loadProgressCounts("reverse_word_progress", 5, effectiveProfile);
		Map<Long, int[]> listeningCounts = loadProgressCounts("listening_progress", 3, effectiveProfile);

		return decks.stream()
			.map(deck -> {
				List<Word> deckWords = wordsByDeck.getOrDefault(deck.getId(), List.of());
				int wordCount = deckWords.size();
				List<String> preview = deckWords.stream()
					.limit(4)
					.map(Word::getTerm)
					.toList();

				Map<String, ModeProgress> progress = new LinkedHashMap<>();
				progress.put("en-to-vi", toModeProgress(quizCounts.get(deck.getId()), wordCount));
				progress.put("vi-to-en", toModeProgress(reverseCounts.get(deck.getId()), wordCount));
				progress.put("listen-spell", toModeProgress(listeningCounts.get(deck.getId()), wordCount));

				return new DeckSummary(
					deck.getId(),
					deck.getName(),
					deck.getDescription(),
					wordCount,
					preview,
					progress
				);
			})
			.toList();
	}

	@GetMapping("/{deckId}/words")
	public List<WordItem> getDeckWords(
		@PathVariable Long deckId,
		@RequestParam(defaultValue = "hieng") String profile
	) {
		if (!deckRepository.existsById(deckId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Deck not found");
		}
		String effectiveProfile = authService.resolveProfile(profile);
		Map<Long, Integer> quizWeights = loadWordWeights("word_progress", deckId, effectiveProfile);
		Map<Long, Integer> reverseWeights = loadWordWeights("reverse_word_progress", deckId, effectiveProfile);
		Map<Long, Integer> listeningWeights = loadWordWeights("listening_progress", deckId, effectiveProfile);

		return wordRepository.findByDeckIdOrderByIdAsc(deckId)
			.stream()
			.map(word -> new WordItem(
				word.getId(),
				word.getTerm(),
				word.getPhonetic(),
				word.getPartOfSpeech(),
				word.getMeaning(),
				word.getExample(),
				quizWeights.getOrDefault(word.getId(), 10),
				reverseWeights.getOrDefault(word.getId(), 10),
				listeningWeights.getOrDefault(word.getId(), 5)
			))
			.toList();
	}

	@PostMapping("/{deckId}/progress")
	public ReviewResponse recordProgress(
		@PathVariable Long deckId,
		@RequestBody ReviewRequest request
	) {
		if (request == null || request.wordId() == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "wordId is required");
		}
		ModeConfig config = resolveModeConfig(request.mode());
		String profile = authService.resolveProfile(request.profile());

		Integer matchCount = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM words WHERE id = ? AND deck_id = ?",
			Integer.class,
			request.wordId(),
			deckId
		);
		if (matchCount == null || matchCount == 0) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Word not found in deck");
		}

		List<Integer> existing = jdbcTemplate.query(
			"SELECT weight FROM " + config.table() + " WHERE word_id = ? AND user_profile = ?",
			(rs, rowNum) -> rs.getInt("weight"),
			request.wordId(),
			profile
		);
		int oldWeight = existing.isEmpty() ? config.defaultWeight() : existing.get(0);

		double responseTime = request.responseTimeSeconds() != null ? request.responseTimeSeconds() : 0.0;
		int replayCount = request.replayCount() != null ? Math.max(0, request.replayCount()) : 0;
		WeightOutcome outcome = calculateWeightOutcome(
			request.mode(),
			oldWeight,
			request.correct(),
			responseTime,
			replayCount
		);

		int correctInc = request.correct() ? 1 : 0;
		int wrongInc = request.correct() ? 0 : 1;

		if ("listening_progress".equals(config.table())) {
			String sql = "INSERT INTO listening_progress "
				+ "(deck_id, word_id, user_profile, weight, correct_count, wrong_count, last_listen_count, last_response_time_seconds, last_reviewed_at, created_at, updated_at) "
				+ "VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW()) "
				+ "ON CONFLICT (word_id, user_profile) DO UPDATE SET "
				+ "weight = EXCLUDED.weight, "
				+ "correct_count = listening_progress.correct_count + EXCLUDED.correct_count, "
				+ "wrong_count = listening_progress.wrong_count + EXCLUDED.wrong_count, "
				+ "last_listen_count = EXCLUDED.last_listen_count, "
				+ "last_response_time_seconds = EXCLUDED.last_response_time_seconds, "
				+ "last_reviewed_at = NOW(), "
				+ "updated_at = NOW()";
			jdbcTemplate.update(
				sql,
				deckId,
				request.wordId(),
				profile,
				outcome.newWeight(),
				correctInc,
				wrongInc,
				replayCount + 1,
				request.responseTimeSeconds()
			);
		} else {
			String sql = "INSERT INTO " + config.table() + " "
				+ "(deck_id, word_id, user_profile, weight, correct_count, wrong_count, last_response_time_seconds, last_reviewed_at, created_at, updated_at) "
				+ "VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW()) "
				+ "ON CONFLICT (word_id, user_profile) DO UPDATE SET "
				+ "weight = EXCLUDED.weight, "
				+ "correct_count = " + config.table() + ".correct_count + EXCLUDED.correct_count, "
				+ "wrong_count = " + config.table() + ".wrong_count + EXCLUDED.wrong_count, "
				+ "last_response_time_seconds = EXCLUDED.last_response_time_seconds, "
				+ "last_reviewed_at = NOW(), "
				+ "updated_at = NOW()";
			jdbcTemplate.update(
				sql,
				deckId,
				request.wordId(),
				profile,
				outcome.newWeight(),
				correctInc,
				wrongInc,
				request.responseTimeSeconds()
			);
		}

		Integer totalWordsObj = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM words WHERE deck_id = ?",
			Integer.class,
			deckId
		);
		int totalWords = totalWordsObj != null ? totalWordsObj : 0;
		ModeProgress updatedProgress = loadSingleDeckProgress(
			config.table(),
			config.rememberingThreshold(),
			deckId,
			totalWords,
			profile
		);

		return new ReviewResponse(
			request.wordId(),
			oldWeight,
			outcome.newWeight(),
			outcome.delta(),
			outcome.rating(),
			updatedProgress
		);
	}
}
