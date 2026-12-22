package com.hie.hieng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.hie.hieng.auth.AuthController;
import com.hie.hieng.auth.AuthController.LoginRequest;
import com.hie.hieng.auth.AuthController.RegisterRequest;
import com.hie.hieng.auth.AuthService;
import com.hie.hieng.auth.AuthService.AuthResult;
import com.hie.hieng.auth.AuthService.GoogleIdentity;
import com.hie.hieng.auth.AuthService.UserProfile;
import com.hie.hieng.vocabulary.DeckController;
import com.hie.hieng.vocabulary.DeckController.DeckSummary;
import com.hie.hieng.vocabulary.DeckController.ModeProgress;
import com.hie.hieng.vocabulary.DeckController.ReviewRequest;
import com.hie.hieng.vocabulary.DeckController.ReviewResponse;
import com.hie.hieng.vocabulary.DeckController.WeightOutcome;
import com.hie.hieng.vocabulary.DeckController.WordItem;
import com.hie.hieng.vocabulary.ExerciseHistoryController;
import com.hie.hieng.vocabulary.ExerciseHistoryController.MiniTestHistoryItem;
import com.hie.hieng.vocabulary.ExerciseHistoryController.SaveMiniTestRequest;
import com.hie.hieng.vocabulary.ToeicLessonController;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest
class HiengApplicationTests {

	@Autowired
	private DeckController deckController;

	@Autowired
	private ExerciseHistoryController exerciseHistoryController;

	@Autowired
	private ToeicLessonController toeicLessonController;

	@Autowired
	private AuthController authController;

	@Autowired
	private AuthService authService;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Test
	void loadsFreshHiengProfileAtZeroPercentAndKeepsHieuIntact() {
		List<DeckSummary> hiengDecks = deckController.getAllDecks("hieng");
		assertEquals(10, hiengDecks.size());
		for (DeckSummary deck : hiengDecks) {
			assertEquals(60, deck.wordCount(), "Expected 60 words in deck " + deck.id());
			assertEquals(4, deck.previewWords().size());
			Map<String, ModeProgress> progress = deck.progress();
			assertEquals(3, progress.size());
			for (ModeProgress mp : progress.values()) {
				assertEquals(0, mp.mastered());
				assertEquals(0, mp.remembering());
				assertEquals(60, mp.learning());
				assertEquals(0, mp.percent());
			}
		}

		// Verify legacy hieu data was not modified
		List<DeckSummary> hieuDecks = deckController.getAllDecks("hieu");
		DeckSummary deck19 = hieuDecks.stream().filter(d -> d.id() == 19L).findFirst().orElseThrow();
		assertEquals(60, deck19.progress().get("en-to-vi").mastered());
		assertEquals(100, deck19.progress().get("en-to-vi").percent());

		DeckSummary deck21 = hieuDecks.stream().filter(d -> d.id() == 21L).findFirst().orElseThrow();
		ModeProgress d21Quiz = deck21.progress().get("en-to-vi");
		assertEquals(56, d21Quiz.mastered());
		assertEquals(2, d21Quiz.remembering());
		assertEquals(2, d21Quiz.learning());
		assertEquals(95, d21Quiz.percent());

		List<WordItem> firstDeckWords = deckController.getDeckWords(hiengDecks.get(0).id(), "hieng");
		assertEquals(60, firstDeckWords.size());
	}

	@Test
	void calculatesQuizAndListeningWeightOutcomesCorrectly() {
		WeightOutcome perfect = DeckController.calculateWeightOutcome("en-to-vi", 10, true, 1.2, 0);
		assertEquals(7, perfect.newWeight());
		assertEquals(-3, perfect.delta());
		assertEquals("Perfect", perfect.rating());

		WeightOutcome great = DeckController.calculateWeightOutcome("vi-to-en", 10, true, 2.5, 0);
		assertEquals(8, great.newWeight());
		assertEquals(-2, great.delta());
		assertEquals("Great", great.rating());

		WeightOutcome good = DeckController.calculateWeightOutcome("en-to-vi", 10, true, 4.2, 0);
		assertEquals(9, good.newWeight());
		assertEquals(-1, good.delta());
		assertEquals("Good", good.rating());

		WeightOutcome slow = DeckController.calculateWeightOutcome("en-to-vi", 10, true, 5.5, 0);
		assertEquals(10, slow.newWeight());
		assertEquals(0, slow.delta());
		assertEquals("Slow", slow.rating());

		WeightOutcome floor = DeckController.calculateWeightOutcome("en-to-vi", 2, true, 0.8, 0);
		assertEquals(1, floor.newWeight());

		WeightOutcome quizWrong = DeckController.calculateWeightOutcome("en-to-vi", 5, false, 1.0, 0);
		assertEquals(7, quizWrong.newWeight());
		assertEquals(2, quizWrong.delta());
		assertEquals("Wrong", quizWrong.rating());

		// Listening ignores elapsed time completely
		WeightOutcome listenPerfect = DeckController.calculateWeightOutcome("listen-spell", 5, true, 99.0, 0);
		assertEquals(3, listenPerfect.newWeight());
		assertEquals(-2, listenPerfect.delta());
		assertEquals("Perfect", listenPerfect.rating());

		WeightOutcome listenGood1 = DeckController.calculateWeightOutcome("listen-spell", 5, true, 45.0, 1);
		assertEquals(4, listenGood1.newWeight());
		assertEquals(-1, listenGood1.delta());

		WeightOutcome listenGood2 = DeckController.calculateWeightOutcome("listen-spell", 5, true, 120.0, 2);
		assertEquals(4, listenGood2.newWeight());
		assertEquals(-1, listenGood2.delta());

		WeightOutcome listenSlow = DeckController.calculateWeightOutcome("listen-spell", 5, true, 0.5, 3);
		assertEquals(5, listenSlow.newWeight());
		assertEquals(0, listenSlow.delta());

		WeightOutcome listenWrong = DeckController.calculateWeightOutcome("listen-spell", 5, false, 0.5, 0);
		assertEquals(6, listenWrong.newWeight());
		assertEquals(1, listenWrong.delta());
		assertEquals("Wrong", listenWrong.rating());
	}

	@Test
	@Transactional
	void persistsProgressForHiengProfileAndRollsBackSafely() {
		List<WordItem> deck19Words = deckController.getDeckWords(19L, "hieng");
		WordItem target = deck19Words.get(0);

		// Quiz INSERT: 10 -> 7 (still learning: >= 5)
		ReviewResponse q1 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.1, null, "hieng")
		);
		assertEquals(10, q1.oldWeight());
		assertEquals(7, q1.newWeight());
		assertEquals(-3, q1.delta());
		assertEquals(0, q1.deckProgress().remembering());
		assertEquals(60, q1.deckProgress().learning());
		assertEquals(0, q1.deckProgress().percent());

		// Quiz UPDATE: 7 -> 4 (now remembering: 1 < w < 5, 1/120 = 1%)
		ReviewResponse q2 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.2, null, "hieng")
		);
		assertEquals(4, q2.newWeight());
		assertEquals(1, q2.deckProgress().remembering());
		assertEquals(59, q2.deckProgress().learning());
		assertEquals(1, q2.deckProgress().percent());

		// Quiz UPDATE: 4 -> 1 (now mastered: w = 1, 2/120 = 2%)
		ReviewResponse q3 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.0, null, "hieng")
		);
		assertEquals(1, q3.newWeight());
		assertEquals(1, q3.deckProgress().mastered());
		assertEquals(0, q3.deckProgress().remembering());
		assertEquals(2, q3.deckProgress().percent());

		// Listening INSERT: 5 -> 3 (still learning: >= 3)
		ReviewResponse l1 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "listen-spell", true, null, 0, "hieng")
		);
		assertEquals(5, l1.oldWeight());
		assertEquals(3, l1.newWeight());
		assertEquals(0, l1.deckProgress().remembering());

		// Listening UPDATE: 3 -> 2 (now remembering: 1%)
		ReviewResponse l2 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "listen-spell", true, null, 1, "hieng")
		);
		assertEquals(2, l2.newWeight());
		assertEquals(1, l2.deckProgress().remembering());
		assertEquals(1, l2.deckProgress().percent());

		// Listening UPDATE: 2 -> 1 (now mastered: 2%)
		ReviewResponse l3 = deckController.recordProgress(
			19L,
			new ReviewRequest(target.id(), "listen-spell", true, null, 0, "hieng")
		);
		assertEquals(1, l3.newWeight());
		assertEquals(1, l3.deckProgress().mastered());
		assertEquals(2, l3.deckProgress().percent());
	}

	@Test
	@Transactional
	void savesAndLoadsMiniTestHistoryAndRollsBackSafely() {
		MiniTestHistoryItem saved = exerciseHistoryController.saveHistory(
			1,
			new SaveMiniTestRequest(
				"Lesson 1: Contracts Mini-test",
				5,
				6,
				4,
				6,
				9,
				12,
				75.0,
				"[{\"q\":1,\"correct\":true}]",
				"{\"1\":\"A\"}",
				"hieng"
			)
		);
		assertNotNull(saved.id());
		assertEquals(1, saved.lessonId());
		assertEquals(9, saved.score());
		assertEquals(12, saved.totalQuestions());
		assertEquals(75.0, saved.percentage());

		List<MiniTestHistoryItem> items = exerciseHistoryController.getHistory(1, "hieng");
		assertTrue(items.stream().anyMatch(item -> saved.id().equals(item.id())));
	}

	@Test
	void servesAllFiftyLessonsAndAudioResources() throws IOException {
		for (int lessonId = 1; lessonId <= 50; lessonId++) {
			ClassPathResource res = new ClassPathResource("data/lessons/lesson-" + lessonId + ".json");
			assertTrue(res.exists(), "Missing lesson JSON for lesson " + lessonId);
		}

		ResponseEntity<String> lesson1 = toeicLessonController.getLesson(1);
		assertEquals(HttpStatus.OK, lesson1.getStatusCode());
		assertNotNull(lesson1.getBody());
		assertTrue(lesson1.getBody().contains("\"cloze\""));
		assertTrue(lesson1.getBody().contains("\"miniTest\""));

		ResponseEntity<String> lesson50 = toeicLessonController.getLesson(50);
		assertEquals(HttpStatus.OK, lesson50.getStatusCode());
		assertNotNull(lesson50.getBody());
		assertTrue(lesson50.getBody().contains("\"cloze\""));
		assertTrue(lesson50.getBody().contains("\"miniTest\""));

		ResponseEntity<Resource> audio1 = toeicLessonController.getLessonAudio(1);
		assertEquals(HttpStatus.OK, audio1.getStatusCode());
		assertNotNull(audio1.getBody());
		assertTrue(audio1.getBody().exists());

		ResponseEntity<Resource> audio50 = toeicLessonController.getLessonAudio(50);
		assertEquals(HttpStatus.OK, audio50.getStatusCode());
		assertNotNull(audio50.getBody());
		assertTrue(audio50.getBody().exists());
	}

	@Test
	@Transactional
	void registerLoginMeLogoutAndProfileIsolationFlow() {
		MockHttpServletRequest req = new MockHttpServletRequest();
		req.setRemoteAddr("127.0.0.1");
		req.addHeader("User-Agent", "JUnit-HIENG-Test");

		AuthResult registered = authController.register(
			new RegisterRequest("hieng_test_user", "hieng_test_user@example.com", "Secret123!", "Test User"),
			req
		);
		assertNotNull(registered.token());
		assertEquals("hieng_test_user", registered.user().username());
		assertEquals("LOCAL", registered.user().authProvider());

		String storedHash = jdbcTemplate.queryForObject(
			"SELECT password_hash FROM app_users WHERE id = ?",
			String.class,
			registered.user().id()
		);
		assertNotNull(storedHash);
		assertTrue(storedHash.startsWith("65536:"));

		// Duplicate username & email return 409
		ResponseStatusException dupUser = assertThrows(
			ResponseStatusException.class,
			() -> authController.register(
				new RegisterRequest("hieng_test_user", "other@example.com", "Secret123!", "Other"),
				req
			)
		);
		assertEquals(HttpStatus.CONFLICT, dupUser.getStatusCode());

		ResponseStatusException dupEmail = assertThrows(
			ResponseStatusException.class,
			() -> authController.register(
				new RegisterRequest("other_user_name", "hieng_test_user@example.com", "Secret123!", "Other"),
				req
			)
		);
		assertEquals(HttpStatus.CONFLICT, dupEmail.getStatusCode());

		// Login by username and email
		AuthResult byUsername = authController.login(new LoginRequest("hieng_test_user", "Secret123!"), req);
		assertEquals(registered.user().id(), byUsername.user().id());

		AuthResult byEmail = authController.login(new LoginRequest("HIENG_TEST_USER@example.com", "Secret123!"), req);
		assertEquals(registered.user().id(), byEmail.user().id());

		// Wrong password returns 401
		ResponseStatusException badPwd = assertThrows(
			ResponseStatusException.class,
			() -> authController.login(new LoginRequest("hieng_test_user", "WrongPass!"), req)
		);
		assertEquals(HttpStatus.UNAUTHORIZED, badPwd.getStatusCode());

		// /me and authenticateBearerHeader resolve properly
		String bearer = "Bearer " + byEmail.token();
		UserProfile me = authController.me(bearer);
		assertEquals("hieng_test_user", me.username());
		assertEquals(
			"hieng_test_user",
			authService.authenticateBearerHeader(bearer).orElseThrow().username()
		);

		// Logout revokes token
		authController.logout(bearer);
		ResponseStatusException afterLogout = assertThrows(
			ResponseStatusException.class,
			() -> authController.me(bearer)
		);
		assertEquals(HttpStatus.UNAUTHORIZED, afterLogout.getStatusCode());
	}

	@Test
	@Transactional
	void googleAuthLinksExistingAccountAndCreatesNewAccount() {
		AuthResult existing = authService.authenticateVerifiedGoogleUser(
			new GoogleIdentity("google-sub-existing-test", "hieua3xyz@gmail.com", "Hiếu Thái Trung", ""),
			"127.0.0.1",
			"JUnit-Google"
		);
		assertEquals(4L, existing.user().id());
		assertEquals("hieua3xyz", existing.user().username());
		assertNotNull(existing.token());

		AuthResult fresh = authService.authenticateVerifiedGoogleUser(
			new GoogleIdentity("google-sub-fresh-999", "fresh_google_tester@gmail.com", "Fresh Tester", "https://example.com/a.png"),
			"127.0.0.1",
			"JUnit-Google"
		);
		assertNotNull(fresh.user().id());
		assertEquals("fresh_google_tester", fresh.user().username());
		assertEquals("GOOGLE", fresh.user().authProvider());
		assertEquals(
			"fresh_google_tester",
			authService.authenticateBearerHeader("Bearer " + fresh.token()).orElseThrow().username()
		);
	}
}
