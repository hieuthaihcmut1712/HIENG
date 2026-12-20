package com.hie.hieng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.hie.hieng.vocabulary.DeckController;
import com.hie.hieng.vocabulary.DeckController.DeckSummary;
import com.hie.hieng.vocabulary.DeckController.ModeProgress;
import com.hie.hieng.vocabulary.DeckController.ReviewRequest;
import com.hie.hieng.vocabulary.DeckController.ReviewResponse;
import com.hie.hieng.vocabulary.DeckController.WeightOutcome;
import com.hie.hieng.vocabulary.DeckController.WordItem;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
class HiengApplicationTests {

	@Autowired
	private DeckController deckController;

	@Test
	void loadsAllTenToeicDecksWithSixtyWordsAndProgress() {
		List<DeckSummary> decks = deckController.getAllDecks("hieu");
		assertEquals(10, decks.size());

		for (DeckSummary deck : decks) {
			assertEquals(60, deck.wordCount(), "Expected 60 words in deck " + deck.id());
			assertEquals(4, deck.previewWords().size());
			Map<String, ModeProgress> progress = deck.progress();
			assertEquals(3, progress.size());
			for (ModeProgress mp : progress.values()) {
				assertEquals(60, mp.mastered() + mp.remembering() + mp.learning());
				assertTrue(mp.percent() >= 0 && mp.percent() <= 100);
			}
		}

		DeckSummary deck19 = decks.stream().filter(d -> d.id() == 19L).findFirst().orElseThrow();
		ModeProgress d19Quiz = deck19.progress().get("en-to-vi");
		assertEquals(60, d19Quiz.mastered());
		assertEquals(100, d19Quiz.percent());

		DeckSummary deck21 = decks.stream().filter(d -> d.id() == 21L).findFirst().orElseThrow();
		ModeProgress d21Quiz = deck21.progress().get("en-to-vi");
		assertEquals(56, d21Quiz.mastered());
		assertEquals(2, d21Quiz.remembering());
		assertEquals(2, d21Quiz.learning());
		assertEquals(95, d21Quiz.percent());

		ModeProgress d21Reverse = deck21.progress().get("vi-to-en");
		assertEquals(0, d21Reverse.mastered());
		assertEquals(0, d21Reverse.remembering());
		assertEquals(60, d21Reverse.learning());
		assertEquals(0, d21Reverse.percent());

		List<WordItem> firstDeckWords = deckController.getDeckWords(decks.get(0).id(), "hieu");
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

		WeightOutcome listenPerfect = DeckController.calculateWeightOutcome("listen-spell", 5, true, 2.0, 0);
		assertEquals(3, listenPerfect.newWeight());
		assertEquals(-2, listenPerfect.delta());
		assertEquals("Perfect", listenPerfect.rating());

		WeightOutcome listenGood1 = DeckController.calculateWeightOutcome("listen-spell", 5, true, 2.0, 1);
		assertEquals(4, listenGood1.newWeight());
		assertEquals(-1, listenGood1.delta());

		WeightOutcome listenGood2 = DeckController.calculateWeightOutcome("listen-spell", 5, true, 2.0, 2);
		assertEquals(4, listenGood2.newWeight());
		assertEquals(-1, listenGood2.delta());

		WeightOutcome listenSlow = DeckController.calculateWeightOutcome("listen-spell", 5, true, 2.0, 3);
		assertEquals(5, listenSlow.newWeight());
		assertEquals(0, listenSlow.delta());

		WeightOutcome listenWrong = DeckController.calculateWeightOutcome("listen-spell", 5, false, 2.0, 0);
		assertEquals(6, listenWrong.newWeight());
		assertEquals(1, listenWrong.delta());
		assertEquals("Wrong", listenWrong.rating());
	}

	@Test
	@Transactional
	void persistsProgressAndRollsBackSafely() {
		List<WordItem> deck22Words = deckController.getDeckWords(22L, "hieu");
		WordItem target = deck22Words.get(0);

		// Quiz: 10 -> 7 (still learning: >= 5)
		ReviewResponse q1 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.1, null, "hieu")
		);
		assertEquals(10, q1.oldWeight());
		assertEquals(7, q1.newWeight());
		assertEquals(-3, q1.delta());
		assertEquals("Perfect", q1.rating());
		assertEquals(0, q1.deckProgress().remembering());
		assertEquals(60, q1.deckProgress().learning());
		assertEquals(0, q1.deckProgress().percent());

		// Quiz: 7 -> 4 (now remembering: 1 < w < 5, 1 point -> 1/120 = 1%)
		ReviewResponse q2 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.2, null, "hieu")
		);
		assertEquals(4, q2.newWeight());
		assertEquals(1, q2.deckProgress().remembering());
		assertEquals(59, q2.deckProgress().learning());
		assertEquals(1, q2.deckProgress().percent());

		// Quiz: 4 -> 1 (now mastered: w = 1, 2 points -> 2/120 = 2%)
		ReviewResponse q3 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "en-to-vi", true, 1.0, null, "hieu")
		);
		assertEquals(1, q3.newWeight());
		assertEquals(1, q3.deckProgress().mastered());
		assertEquals(0, q3.deckProgress().remembering());
		assertEquals(59, q3.deckProgress().learning());
		assertEquals(2, q3.deckProgress().percent());

		// Listening: 5 -> 3 (still learning: >= 3)
		ReviewResponse l1 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "listen-spell", true, 2.0, 0, "hieu")
		);
		assertEquals(5, l1.oldWeight());
		assertEquals(3, l1.newWeight());
		assertEquals(-2, l1.delta());
		assertEquals("Perfect", l1.rating());
		assertEquals(0, l1.deckProgress().remembering());
		assertEquals(60, l1.deckProgress().learning());

		// Listening: 3 -> 2 (now remembering: 1 < w < 3, 1 point -> 1%)
		ReviewResponse l2 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "listen-spell", true, 2.0, 1, "hieu")
		);
		assertEquals(2, l2.newWeight());
		assertEquals(1, l2.deckProgress().remembering());
		assertEquals(1, l2.deckProgress().percent());

		// Listening: 2 -> 1 (now mastered: w = 1, 2 points -> 2%)
		ReviewResponse l3 = deckController.recordProgress(
			22L,
			new ReviewRequest(target.id(), "listen-spell", true, 2.0, 0, "hieu")
		);
		assertEquals(1, l3.newWeight());
		assertEquals(1, l3.deckProgress().mastered());
		assertEquals(0, l3.deckProgress().remembering());
		assertEquals(2, l3.deckProgress().percent());
	}
}
