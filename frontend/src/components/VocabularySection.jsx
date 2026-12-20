import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowsLeftRight,
  BookOpenText,
  CheckCircle,
  Clock,
  Lightbulb,
  ListBullets,
  Play,
  Scales,
  SpeakerHigh,
  Translate,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react'
import {
  buildChoices,
  buildMaskHint,
  computeModeProgress,
  evaluateListeningWeight,
  evaluateQuizWeight,
  evaluateSpelling,
  parseDeckMeta,
  pickWeightedWord,
  speakEnglish,
} from '../utils/vocabQuiz.js'
import './VocabularySection.css'

const ACCENTS = ['peach', 'blue', 'mint', 'lilac']

const MODES = [
  {
    id: 'en-to-vi',
    label: 'Anh → Việt',
    Icon: Translate,
    weightKey: 'quizWeight',
    learnMaxWeight: 10,
  },
  {
    id: 'vi-to-en',
    label: 'Việt → Anh',
    Icon: ArrowsLeftRight,
    weightKey: 'reverseWeight',
    learnMaxWeight: 10,
  },
  {
    id: 'listen-spell',
    label: 'Nghe & Chính tả',
    Icon: SpeakerHigh,
    weightKey: 'listeningWeight',
    learnMaxWeight: 5,
  },
]

const CHOICE_LETTERS = ['A', 'B', 'C', 'D']
const EMPTY_PROGRESS = { mastered: 0, remembering: 0, learning: 0, percent: 0 }

function initWeightsMap(words, mode, studyType) {
  const modeMeta = MODES.find((item) => item.id === mode)
  const weightKey = modeMeta?.weightKey ?? 'quizWeight'
  const fallback = modeMeta?.learnMaxWeight ?? 10
  const map = {}
  for (const item of words) {
    map[item.id] = studyType === 'practice' ? 5 : (item[weightKey] ?? fallback)
  }
  return map
}

function getRatingMeta(rating, delta, mode) {
  const deltaText = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '0'
  if (rating === 'Perfect') {
    return {
      className: 'is-perfect',
      label:
        mode === 'listen-spell'
          ? `Perfect! (${deltaText} trọng số · không nghe lại)`
          : `Perfect! (${deltaText} trọng số)`,
    }
  }
  if (rating === 'Great') {
    return { className: 'is-great', label: `Great! (${deltaText} trọng số)` }
  }
  if (rating === 'Good') {
    return {
      className: 'is-good',
      label:
        mode === 'listen-spell'
          ? `Good! (${deltaText} trọng số)`
          : `Good! (${deltaText} trọng số)`,
    }
  }
  if (rating === 'Slow') {
    return {
      className: 'is-slow',
      label:
        mode === 'listen-spell'
          ? 'Chính xác (nghe lại >2 lần, không trừ)'
          : 'Chính xác (≥5s, không trừ)',
    }
  }
  return {
    className: 'is-wrong',
    label: `Chưa đúng (${deltaText} trọng số)`,
  }
}

function DeckPreviewModal({ deck, words, loading, error, onRetry, onClose }) {
  const [query, setQuery] = useState('')
  const closeBtnRef = useRef(null)

  useEffect(() => {
    setQuery('')
    closeBtnRef.current?.focus()

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [deck.id, onClose])

  const filteredWords = useMemo(() => {
    if (!Array.isArray(words)) return []
    const q = query.trim().toLowerCase()
    if (!q) return words
    return words.filter(
      (item) =>
        item.word.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.partOfSpeech ?? '').toLowerCase().includes(q)
    )
  }, [words, query])

  return (
    <div
      className="preview-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        className="preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-modal-title"
      >
        <div className="preview-modal-header">
          <div className="preview-modal-heading">
            <div className="preview-modal-badges">
              <span className={`vocab-badge accent-${deck.accent}`}>{deck.badge}</span>
              <span className="vocab-count">{deck.wordCount} từ</span>
            </div>
            <h2 id="preview-modal-title">{deck.displayTitle}</h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="preview-close-btn"
            aria-label="Đóng xem trước từ vựng"
            onClick={onClose}
          >
            <X size={26} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="preview-search-wrap">
          <label htmlFor="preview-word-search" className="sr-only">
            Tìm từ tiếng Anh hoặc nghĩa tiếng Việt
          </label>
          <input
            id="preview-word-search"
            type="search"
            className="preview-search-input"
            value={query}
            placeholder="Tìm từ tiếng Anh hoặc nghĩa tiếng Việt..."
            onChange={(event) => setQuery(event.target.value)}
          />
          {Array.isArray(words) && words.length > 0 && (
            <span className="preview-search-count">
              {filteredWords.length} / {words.length}
            </span>
          )}
        </div>

        <div className="preview-words-list">
          {error ? (
            <div className="preview-state" role="alert">
              <WarningCircle size={42} weight="duotone" className="state-error-icon" aria-hidden="true" />
              <p>{error}</p>
              <button type="button" className="clay-btn clay-btn-primary" onClick={onRetry}>
                <ArrowCounterClockwise size={22} weight="bold" aria-hidden="true" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : loading && !words ? (
            <div className="preview-state" role="status">
              <p>Đang tải danh sách {deck.wordCount} từ vựng...</p>
            </div>
          ) : filteredWords.length === 0 ? (
            <div className="preview-state" role="status">
              <p>Không tìm thấy từ nào khớp với "{query}".</p>
            </div>
          ) : (
            <ol className="preview-ol">
              {filteredWords.map((item, idx) => (
                <li key={item.id} className="preview-word-row">
                  <span className="preview-word-num">{idx + 1}</span>
                  <div className="preview-word-main">
                    <div className="preview-word-top">
                      <span className="preview-word-en">{item.word}</span>
                      {item.partOfSpeech && (
                        <span className="pos-tag">{item.partOfSpeech}</span>
                      )}
                      {item.phonetic?.trim() && (
                        <span className="preview-word-phonetic">{item.phonetic.trim()}</span>
                      )}
                    </div>
                    <p className="preview-word-vi">{item.meaning}</p>
                  </div>
                  <button
                    type="button"
                    className="preview-speak-btn"
                    aria-label={`Nghe phát âm ${item.word}`}
                    onClick={() => speakEnglish(item.word, 0.95)}
                  >
                    <SpeakerHigh size={24} weight="duotone" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}

function VocabPractice({
  deck,
  words,
  mode,
  studyType,
  onChangeMode,
  onSwitchStudyType,
  onProgressSaved,
  onBack,
}) {
  const modeInfo = MODES.find((item) => item.id === mode)
  const maxWeight = studyType === 'practice' ? 5 : (modeInfo?.learnMaxWeight ?? 10)
  const rememberingThreshold = mode === 'listen-spell' ? 3 : 5

  const [weightsById, setWeightsById] = useState(() => initWeightsMap(words, mode, studyType))
  const [currentWordId, setCurrentWordId] = useState(() => {
    const initial = initWeightsMap(words, mode, studyType)
    const pending = words.filter((w) => initial[w.id] > 1)
    return pickWeightedWord(pending, (w) => initial[w.id])?.id ?? null
  })
  const [answeredCount, setAnsweredCount] = useState(0)
  const [completed, setCompleted] = useState(() => {
    const initial = initWeightsMap(words, mode, studyType)
    return words.every((w) => initial[w.id] <= 1)
  })
  const [saveError, setSaveError] = useState('')

  // Multiple-choice state
  const [selectedChoiceId, setSelectedChoiceId] = useState(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [answerFeedback, setAnswerFeedback] = useState(null)

  // Listen & spelling state
  const [spellInput, setSpellInput] = useState('')
  const [replayCount, setReplayCount] = useState(0)
  const [spellResult, setSpellResult] = useState(null)
  const [solved, setSolved] = useState(false)
  const [hintLevel, setHintLevel] = useState(0)
  const [speechSupported, setSpeechSupported] = useState(true)

  const questionStartRef = useRef(performance.now())
  const inputRef = useRef(null)
  const nextBtnRef = useRef(null)
  const currentWordRef = useRef(null)

  const currentWord = useMemo(
    () => words.find((item) => item.id === currentWordId) ?? null,
    [words, currentWordId]
  )
  currentWordRef.current = currentWord

  const liveProgress = useMemo(
    () => computeModeProgress(weightsById, words.length, rememberingThreshold),
    [weightsById, words.length, rememberingThreshold]
  )

  const currentWeight = currentWord ? (weightsById[currentWord.id] ?? maxWeight) : 0
  const phoneticText = currentWord?.phonetic?.trim() || ''

  const choices = useMemo(() => {
    if (!currentWord || mode === 'listen-spell') return []
    const field = mode === 'en-to-vi' ? 'meaning' : 'word'
    return buildChoices(currentWord, words, field)
  }, [currentWord, mode, words])

  function resetQuestionState() {
    setSelectedChoiceId(null)
    setElapsedSec(0)
    setAnswerFeedback(null)
    setSpellInput('')
    setReplayCount(0)
    setSpellResult(null)
    setSolved(false)
    setHintLevel(0)
    setSaveError('')
    questionStartRef.current = performance.now()
  }

  function startFreshSession(targetMode = mode, targetStudyType = studyType) {
    const initial = initWeightsMap(words, targetMode, targetStudyType)
    const pending = words.filter((w) => initial[w.id] > 1)
    setWeightsById(initial)
    setCurrentWordId(pickWeightedWord(pending, (w) => initial[w.id])?.id ?? null)
    setAnsweredCount(0)
    setCompleted(pending.length === 0)
    resetQuestionState()
  }

  useEffect(() => {
    startFreshSession(mode, studyType)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id, mode, studyType])

  // Live timer for multiple-choice speed scoring
  useEffect(() => {
    if (completed || !currentWord || mode === 'listen-spell' || selectedChoiceId !== null) {
      return undefined
    }
    questionStartRef.current = performance.now()
    setElapsedSec(0)
    const timer = window.setInterval(() => {
      setElapsedSec((performance.now() - questionStartRef.current) / 1000)
    }, 100)
    return () => window.clearInterval(timer)
  }, [completed, currentWord, mode, selectedChoiceId])

  // Auto-play audio for listen-spell when a new word appears
  useEffect(() => {
    if (completed || !currentWord || mode !== 'listen-spell') return
    const ok = speakEnglish(currentWord.word, 0.95)
    setSpeechSupported(ok)
    inputRef.current?.focus()
  }, [completed, currentWord, mode])

  useEffect(() => {
    if (solved && mode === 'listen-spell') {
      nextBtnRef.current?.focus()
    }
  }, [solved, mode])

  function handleSpeak(rate = 0.95, countAsReplay = false) {
    if (!currentWord) return
    const ok = speakEnglish(currentWord.word, rate)
    setSpeechSupported(ok)
    if (countAsReplay && mode === 'listen-spell' && !solved) {
      setReplayCount((prev) => prev + 1)
    }
  }

  async function persistProgress({ wordId, correct, responseTimeSeconds, replays }) {
    setSaveError('')
    try {
      const response = await fetch(`/api/decks/${deck.id}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wordId,
          mode,
          correct,
          responseTimeSeconds,
          replayCount: replays,
          profile: 'hieu',
        }),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setWeightsById((prev) => ({ ...prev, [wordId]: data.newWeight }))
      setAnswerFeedback({
        oldWeight: data.oldWeight,
        newWeight: data.newWeight,
        delta: data.delta,
        rating: data.rating,
        responseTimeSeconds,
      })
      onProgressSaved(deck.id, mode, wordId, data.newWeight, data.deckProgress)
    } catch {
      setSaveError('Không lưu được tiến độ lên máy chủ (đang cập nhật tạm trên màn hình).')
    }
  }

  function handleSelectChoice(choice) {
    if (selectedChoiceId !== null || !currentWord) return
    const elapsed = Number(((performance.now() - questionStartRef.current) / 1000).toFixed(2))
    setElapsedSec(elapsed)
    setSelectedChoiceId(choice.id)
    setAnsweredCount((prev) => prev + 1)

    const oldWeight = weightsById[currentWord.id] ?? maxWeight
    const outcome = evaluateQuizWeight(oldWeight, choice.isCorrect, elapsed)
    setWeightsById((prev) => ({ ...prev, [currentWord.id]: outcome.newWeight }))
    setAnswerFeedback({
      oldWeight,
      newWeight: outcome.newWeight,
      delta: outcome.delta,
      rating: outcome.rating,
      responseTimeSeconds: elapsed,
    })

    if (studyType === 'learn') {
      persistProgress({
        wordId: currentWord.id,
        correct: choice.isCorrect,
        responseTimeSeconds: elapsed,
        replays: 0,
      })
    }
  }

  function handleSpellSubmit(event) {
    event.preventDefault()
    if (solved || !currentWord) return
    if (!spellInput.trim()) {
      inputRef.current?.focus()
      return
    }

    const result = evaluateSpelling(spellInput, currentWord.word)
    setSpellResult(result)

    const oldWeight = weightsById[currentWord.id] ?? maxWeight
    const outcome = evaluateListeningWeight(oldWeight, result.isCorrect, replayCount)
    setWeightsById((prev) => ({ ...prev, [currentWord.id]: outcome.newWeight }))
    setAnswerFeedback({
      oldWeight,
      newWeight: outcome.newWeight,
      delta: outcome.delta,
      rating: outcome.rating,
      responseTimeSeconds: null,
    })

    if (result.isCorrect) {
      setSolved(true)
      setAnsweredCount((prev) => prev + 1)
    } else {
      inputRef.current?.focus()
    }

    if (studyType === 'learn') {
      persistProgress({
        wordId: currentWord.id,
        correct: result.isCorrect,
        responseTimeSeconds: null,
        replays: replayCount,
      })
    }
  }

  function handleNext() {
    const pending = words.filter((w) => (weightsById[w.id] ?? maxWeight) > 1)
    if (pending.length === 0) {
      setCompleted(true)
      setCurrentWordId(null)
      return
    }
    const next = pickWeightedWord(pending, (w) => weightsById[w.id] ?? maxWeight, currentWord?.id)
    setCurrentWordId(next?.id ?? null)
    resetQuestionState()
  }

  const isChoiceAnswered = selectedChoiceId !== null
  const chosenOption = isChoiceAnswered ? choices.find((c) => c.id === selectedChoiceId) : null
  const ratingMeta = answerFeedback
    ? getRatingMeta(answerFeedback.rating, answerFeedback.delta, mode)
    : null
  const isCompleteBar = liveProgress.percent >= 100

  return (
    <section className="vocab-section" aria-label={`Luyện tập ${deck.displayTitle}`}>
      <div className="practice-topbar">
        <button type="button" className="clay-btn clay-btn-muted" onClick={onBack}>
          <ArrowLeft size={24} weight="bold" aria-hidden="true" />
          <span>Quay lại bộ từ</span>
        </button>

        <div className="practice-title-group">
          <span className={`vocab-badge accent-${deck.accent}`}>{deck.badge}</span>
          <h2>{deck.displayTitle}</h2>
        </div>
      </div>

      <div className="mode-switcher" role="tablist" aria-label="Chế độ luyện tập">
        {MODES.map(({ id, label, Icon }) => {
          const isActive = mode === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`mode-tab${isActive ? ' is-active' : ''}`}
              onClick={() => onChangeMode(id)}
            >
              <Icon size={24} weight="duotone" aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      <div className="progress-wrap" aria-label="Tiến độ học">
        <div className="progress-meta">
          <span>
            <span className={`study-type-chip ${studyType === 'learn' ? 'is-learn' : 'is-practice'}`}>
              {studyType === 'learn' ? 'Học (lưu tiến độ)' : 'Luyện tập (trọng số 5)'}
            </span>{' '}
            {modeInfo?.label}
          </span>
          <span className="progress-score">{liveProgress.percent}%</span>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={liveProgress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`progress-fill${isCompleteBar ? ' is-complete' : ''}`}
            style={{ width: `${liveProgress.percent}%` }}
          />
        </div>

        <div className="mode-stats-row practice-stats-strip">
          <div className="mode-stat-cell stat-mastered">
            <span>Thuộc</span>
            <strong>{liveProgress.mastered}</strong>
          </div>
          <div className="mode-stat-cell stat-remembering">
            <span>Đang nhớ</span>
            <strong>{liveProgress.remembering}</strong>
          </div>
          <div className="mode-stat-cell stat-learning">
            <span>Đang học</span>
            <strong>{liveProgress.learning}</strong>
          </div>
        </div>
      </div>

      {saveError && (
        <p className="speech-warning" role="alert">
          {saveError}
        </p>
      )}

      {completed || !currentWord ? (
        <div className="practice-card summary-card" aria-live="polite">
          <CheckCircle size={64} weight="duotone" className="summary-icon" aria-hidden="true" />
          <h3>
            {studyType === 'learn' && answeredCount === 0
              ? 'Bạn đã thuộc 100% bộ từ này!'
              : 'Hoàn thành tất cả từ!'}
          </h3>
          <p className="summary-desc">
            {studyType === 'learn'
              ? `Tất cả ${words.length} từ trong ${deck.displayTitle} (${modeInfo?.label}) đã đạt trọng số 1.`
              : `Bạn đã đưa tất cả ${words.length} từ của phiên luyện tập về trọng số 1.`}
          </p>
          <div className="summary-actions">
            {studyType === 'learn' ? (
              <button
                type="button"
                className="clay-btn clay-btn-primary"
                onClick={onSwitchStudyType}
              >
                <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
                <span>Chuyển sang Luyện tập (trọng số 5)</span>
              </button>
            ) : (
              <button
                type="button"
                className="clay-btn clay-btn-primary"
                onClick={() => startFreshSession(mode, 'practice')}
              >
                <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
                <span>Luyện tập lại (trọng số 5)</span>
              </button>
            )}
            <button type="button" className="clay-btn clay-btn-muted" onClick={onBack}>
              <ArrowLeft size={24} weight="bold" aria-hidden="true" />
              <span>Quay lại bộ từ</span>
            </button>
          </div>
        </div>
      ) : mode !== 'listen-spell' ? (
        <div className="practice-card">
          <div className="prompt-status-bar">
            <span className="status-pill is-weight">
              <Scales size={20} weight="duotone" aria-hidden="true" />
              <span>Trọng số: {currentWeight}</span>
            </span>
            <span
              className={`status-pill is-timer${
                elapsedSec < 1.5
                  ? ' tier-perfect'
                  : elapsedSec < 3
                    ? ' tier-great'
                    : elapsedSec < 5
                      ? ' tier-good'
                      : ' tier-slow'
              }`}
            >
              <Clock size={20} weight="duotone" aria-hidden="true" />
              <span>{elapsedSec.toFixed(1)}s</span>
            </span>
          </div>

          <div className="prompt-area">
            <span className="prompt-label">
              {mode === 'en-to-vi'
                ? 'Chọn nghĩa tiếng Việt đúng:'
                : 'Chọn từ tiếng Anh tương ứng:'}
            </span>

            {mode === 'en-to-vi' ? (
              <div className="prompt-word-row">
                <p className="prompt-word">{currentWord.word}</p>
                {currentWord.partOfSpeech && (
                  <span className="pos-tag">{currentWord.partOfSpeech}</span>
                )}
                <button
                  type="button"
                  className="clay-btn clay-btn-soft audio-mini-btn"
                  aria-label={`Nghe phát âm từ ${currentWord.word}`}
                  onClick={() => handleSpeak(0.95, false)}
                >
                  <SpeakerHigh size={26} weight="duotone" aria-hidden="true" />
                  <span>Nghe</span>
                </button>
              </div>
            ) : (
              <p className="prompt-word prompt-meaning">{currentWord.meaning}</p>
            )}

            {mode === 'en-to-vi' && phoneticText && (
              <p className="prompt-phonetic">{phoneticText}</p>
            )}
          </div>

          <div className="choices-grid">
            {choices.map((choice, idx) => {
              let stateClass = ''
              if (isChoiceAnswered) {
                if (choice.isCorrect) {
                  stateClass = ' is-correct'
                } else if (choice.id === selectedChoiceId) {
                  stateClass = ' is-wrong'
                } else {
                  stateClass = ' is-dimmed'
                }
              }

              return (
                <button
                  key={choice.id}
                  type="button"
                  className={`choice-btn${stateClass}`}
                  disabled={isChoiceAnswered}
                  onClick={() => handleSelectChoice(choice)}
                >
                  <span className="choice-letter">{CHOICE_LETTERS[idx]}</span>
                  <span className="choice-text">{choice.text}</span>
                  {isChoiceAnswered && choice.isCorrect && (
                    <CheckCircle size={26} weight="fill" className="choice-status-icon" aria-hidden="true" />
                  )}
                  {isChoiceAnswered && !choice.isCorrect && choice.id === selectedChoiceId && (
                    <XCircle size={26} weight="fill" className="choice-status-icon" aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>

          {isChoiceAnswered && answerFeedback && (
            <div
              className={`feedback-banner ${chosenOption?.isCorrect ? 'is-correct' : 'is-wrong'}`}
              role="status"
              aria-live="polite"
            >
              <div className="feedback-text">
                <div className="feedback-rating-row">
                  <span className={`rating-badge ${ratingMeta.className}`}>
                    {ratingMeta.label}
                  </span>
                  <span className="weight-transition">
                    {answerFeedback.responseTimeSeconds?.toFixed(1)}s · Trọng số:{' '}
                    <strong>{answerFeedback.oldWeight}</strong> →{' '}
                    <strong>{answerFeedback.newWeight}</strong>
                  </span>
                </div>

                {!chosenOption?.isCorrect && (
                  <strong>
                    Đáp án đúng là "{mode === 'en-to-vi' ? currentWord.meaning : currentWord.word}".
                  </strong>
                )}

                {mode === 'vi-to-en' && (
                  <div className="feedback-pronounce">
                    {currentWord.partOfSpeech && (
                      <span className="pos-tag">{currentWord.partOfSpeech}</span>
                    )}
                    {phoneticText && <span>{phoneticText}</span>}
                    <button
                      type="button"
                      className="clay-btn clay-btn-soft audio-inline-btn"
                      onClick={() => handleSpeak(0.95, false)}
                    >
                      <SpeakerHigh size={22} weight="duotone" aria-hidden="true" />
                      <span>Nghe phát âm</span>
                    </button>
                  </div>
                )}
              </div>

              <button type="button" className="clay-btn clay-btn-primary" onClick={handleNext}>
                <span>Câu tiếp theo</span>
                <ArrowRight size={24} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="practice-card">
          <div className="prompt-status-bar">
            <span className="status-pill is-weight">
              <Scales size={20} weight="duotone" aria-hidden="true" />
              <span>Trọng số: {currentWeight}</span>
            </span>
            <span className="status-pill is-replay">
              <SpeakerHigh size={20} weight="duotone" aria-hidden="true" />
              <span>Nghe lại: {replayCount} lần</span>
            </span>
          </div>

          <div className="prompt-area">
            <span className="prompt-label">Nghe phát âm và nhập đúng chính tả tiếng Anh:</span>

            <div className="audio-controls">
              <button
                type="button"
                className="clay-btn clay-btn-primary"
                onClick={() => handleSpeak(0.95, true)}
              >
                <SpeakerHigh size={26} weight="fill" aria-hidden="true" />
                <span>Nghe từ</span>
              </button>
              <button
                type="button"
                className="clay-btn clay-btn-soft"
                onClick={() => handleSpeak(0.65, true)}
              >
                <SpeakerHigh size={24} weight="regular" aria-hidden="true" />
                <span>Nghe chậm</span>
              </button>
              {!solved && (
                <button
                  type="button"
                  className="clay-btn clay-btn-muted"
                  onClick={() => setHintLevel((prev) => Math.min(prev + 1, 2))}
                >
                  <Lightbulb size={24} weight="duotone" aria-hidden="true" />
                  <span>{hintLevel === 0 ? 'Gợi ý' : hintLevel === 1 ? 'Thêm gợi ý' : 'Đã mở hết gợi ý'}</span>
                </button>
              )}
            </div>

            {!speechSupported && (
              <p className="speech-warning" role="alert">
                Trình duyệt này chưa hỗ trợ đọc giọng nói Web Speech API. Bạn hãy mở gợi ý để xem nghĩa và chữ cái nhé.
              </p>
            )}

            {hintLevel >= 1 && !solved && (
              <div className="hint-box">
                <p>
                  <strong>Nghĩa:</strong> {currentWord.meaning}{' '}
                  {currentWord.partOfSpeech && (
                    <span className="pos-tag">{currentWord.partOfSpeech}</span>
                  )}
                </p>
                {hintLevel >= 2 && (
                  <p className="hint-mask">
                    <strong>Chữ cái:</strong> <code>{buildMaskHint(currentWord.word)}</code>
                  </p>
                )}
              </div>
            )}
          </div>

          <form className="spell-form" onSubmit={handleSpellSubmit} noValidate>
            <label htmlFor="spell-answer-input" className="spell-label">
              Nhập từ bạn nghe được:
            </label>
            <div className="spell-input-row">
              <input
                ref={inputRef}
                id="spell-answer-input"
                type="text"
                className={`spell-input${spellResult ? (spellResult.isCorrect ? ' is-correct' : ' is-wrong') : ''}`}
                value={spellInput}
                disabled={solved}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck="false"
                placeholder="Gõ từ tiếng Anh..."
                aria-invalid={spellResult ? !spellResult.isCorrect : undefined}
                aria-describedby={spellResult ? 'spell-feedback' : undefined}
                onChange={(event) => {
                  setSpellInput(event.target.value)
                  if (spellResult && !spellResult.isCorrect) {
                    setSpellResult(null)
                  }
                }}
              />
              {!solved ? (
                <button type="submit" className="clay-btn clay-btn-accent">
                  <span>Kiểm tra</span>
                  <CheckCircle size={24} weight="bold" aria-hidden="true" />
                </button>
              ) : (
                <button
                  ref={nextBtnRef}
                  type="button"
                  className="clay-btn clay-btn-primary"
                  onClick={handleNext}
                >
                  <span>Từ tiếp theo</span>
                  <ArrowRight size={24} weight="bold" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          {spellResult && !spellResult.isCorrect && answerFeedback && (
            <div id="spell-feedback" className="feedback-banner is-wrong spell-feedback" role="alert">
              <div className="feedback-text">
                <div className="feedback-rating-row">
                  <span className="rating-badge is-wrong">Sai (+1 trọng số)</span>
                  <span className="weight-transition">
                    Trọng số: <strong>{answerFeedback.oldWeight}</strong> →{' '}
                    <strong>{answerFeedback.newWeight}</strong>
                  </span>
                </div>
                <strong>Nghe lại và nhập tiếp đến khi chính xác nhé!</strong>
                <div className="char-diff" aria-label="Đối chiếu từng ký tự">
                  {spellResult.chars.map((item, idx) => {
                    const displayChar =
                      item.typed === ' '
                        ? '␣'
                        : item.typed || (item.expected === ' ' ? '␣' : '·')
                    return (
                      <span
                        key={`${currentWord.id}-${idx}`}
                        className={`char-cell ${item.match ? 'is-match' : 'is-miss'}`}
                      >
                        {displayChar}
                      </span>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {solved && answerFeedback && (
            <div id="spell-feedback" className="feedback-banner is-correct" role="status" aria-live="polite">
              <div className="feedback-text">
                <div className="feedback-rating-row">
                  <span className={`rating-badge ${ratingMeta.className}`}>
                    {ratingMeta.label}
                  </span>
                  <span className="weight-transition">
                    Trọng số: <strong>{answerFeedback.oldWeight}</strong> →{' '}
                    <strong>{answerFeedback.newWeight}</strong>
                  </span>
                </div>
                <p className="solved-detail">
                  <span className="solved-word">{currentWord.word}</span>{' '}
                  {currentWord.partOfSpeech && (
                    <span className="pos-tag">{currentWord.partOfSpeech}</span>
                  )}{' '}
                  {phoneticText && <span>{phoneticText}</span>} — {currentWord.meaning}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default function VocabularySection() {
  const [decks, setDecks] = useState([])
  const [decksLoading, setDecksLoading] = useState(true)
  const [decksError, setDecksError] = useState('')

  const [session, setSession] = useState(null)
  const [previewDeckId, setPreviewDeckId] = useState(null)
  const [wordsByDeck, setWordsByDeck] = useState({})
  const [wordsLoading, setWordsLoading] = useState(false)
  const [wordsError, setWordsError] = useState('')
  const wordsCacheRef = useRef({})
  const previewTriggerRef = useRef(null)

  const loadDecks = useCallback(async () => {
    setDecksLoading(true)
    setDecksError('')
    try {
      const response = await fetch('/api/decks')
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      const decorated = data.map((deck, idx) => {
        const meta = parseDeckMeta(deck, idx)
        return {
          ...deck,
          ...meta,
          accent: ACCENTS[idx % ACCENTS.length],
          badge: `Topic ${idx + 1}`,
        }
      })
      setDecks(decorated)
    } catch {
      setDecksError('Không thể tải danh sách bộ từ từ máy chủ. Hãy kiểm tra backend đang chạy.')
    } finally {
      setDecksLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDecks()
  }, [loadDecks])

  const loadDeckWords = useCallback(async (deckId) => {
    if (wordsCacheRef.current[deckId]) {
      return
    }
    setWordsLoading(true)
    setWordsError('')
    try {
      const response = await fetch(`/api/decks/${deckId}/words`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      wordsCacheRef.current[deckId] = data
      setWordsByDeck((prev) => ({ ...prev, [deckId]: data }))
    } catch {
      setWordsError('Không thể tải từ vựng của bộ này. Vui lòng thử lại.')
    } finally {
      setWordsLoading(false)
    }
  }, [])

  const handleProgressSaved = useCallback((deckId, mode, wordId, newWeight, deckProgress) => {
    const modeMeta = MODES.find((item) => item.id === mode)
    const weightKey = modeMeta?.weightKey ?? 'quizWeight'

    if (wordsCacheRef.current[deckId]) {
      wordsCacheRef.current[deckId] = wordsCacheRef.current[deckId].map((item) =>
        item.id === wordId ? { ...item, [weightKey]: newWeight } : item
      )
    }

    setWordsByDeck((prev) => {
      const existing = prev[deckId]
      if (!existing) return prev
      return {
        ...prev,
        [deckId]: existing.map((item) =>
          item.id === wordId ? { ...item, [weightKey]: newWeight } : item
        ),
      }
    })

    setDecks((prev) =>
      prev.map((deck) =>
        deck.id === deckId
          ? {
              ...deck,
              progress: {
                ...deck.progress,
                [mode]: deckProgress,
              },
            }
          : deck
      )
    )
  }, [])

  function handleStartSession(deckId, mode, studyType = 'practice') {
    setWordsError('')
    setPreviewDeckId(null)
    setSession({ deckId, mode, studyType })
    loadDeckWords(deckId)
  }

  function handleOpenPreview(deckId, triggerEl) {
    previewTriggerRef.current = triggerEl
    setWordsError('')
    setPreviewDeckId(deckId)
    loadDeckWords(deckId)
  }

  const handleClosePreview = useCallback(() => {
    setPreviewDeckId(null)
    const trigger = previewTriggerRef.current
    if (trigger) {
      requestAnimationFrame(() => trigger.focus())
    }
  }, [])

  const totalWords = useMemo(
    () => decks.reduce((sum, deck) => sum + (deck.wordCount || 0), 0),
    [decks]
  )

  const activeDeck = useMemo(() => {
    if (!session) return null
    return decks.find((item) => item.id === session.deckId) ?? null
  }, [decks, session])

  const previewDeck = useMemo(() => {
    if (!previewDeckId) return null
    return decks.find((item) => item.id === previewDeckId) ?? null
  }, [decks, previewDeckId])

  if (session && activeDeck) {
    const activeWords = wordsByDeck[activeDeck.id]
    if (activeWords && activeWords.length > 0) {
      return (
        <VocabPractice
          deck={activeDeck}
          words={activeWords}
          mode={session.mode}
          studyType={session.studyType}
          onChangeMode={(nextMode) =>
            setSession({ deckId: activeDeck.id, mode: nextMode, studyType: session.studyType })
          }
          onSwitchStudyType={() =>
            setSession({ deckId: activeDeck.id, mode: session.mode, studyType: 'practice' })
          }
          onProgressSaved={handleProgressSaved}
          onBack={() => setSession(null)}
        />
      )
    }

    return (
      <section className="vocab-section" aria-label={`Đang tải ${activeDeck.displayTitle}`}>
        <div className="practice-topbar">
          <button type="button" className="clay-btn clay-btn-muted" onClick={() => setSession(null)}>
            <ArrowLeft size={24} weight="bold" aria-hidden="true" />
            <span>Quay lại bộ từ</span>
          </button>
        </div>

        <div className="vocab-state-card" role={wordsError ? 'alert' : 'status'}>
          {wordsError ? (
            <>
              <WarningCircle size={48} weight="duotone" className="state-error-icon" aria-hidden="true" />
              <h2>{wordsError}</h2>
              <button
                type="button"
                className="clay-btn clay-btn-primary"
                onClick={() => loadDeckWords(activeDeck.id)}
              >
                <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
                <span>Thử lại</span>
              </button>
            </>
          ) : (
            <p>{wordsLoading ? `Đang tải từ vựng bộ "${activeDeck.displayTitle}"...` : 'Bộ từ này hiện chưa có từ vựng nào.'}</p>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="vocab-section" aria-labelledby="vocab-heading">
      <div className="vocab-hero-card">
        <div className="vocab-hero-title-row">
          <span className="vocab-hero-icon" aria-hidden="true">
            <BookOpenText size={32} weight="duotone" />
          </span>
          <h1 id="vocab-heading">Khu vực từ vựng</h1>
        </div>
        <p className="vocab-hero-subtitle">
          {decks.length > 0
            ? `${decks.length} bộ từ vựng · ${totalWords} từ thiết yếu TOEIC — chọn bộ từ và bắt đầu luyện ngay với 3 chế độ.`
            : 'Chọn một bộ từ vựng bên dưới và luyện ngay với 3 chế độ: Anh → Việt, Việt → Anh, và Nghe viết chính tả.'}
        </p>
      </div>

      {decksLoading ? (
        <div className="vocab-state-card" role="status" aria-live="polite">
          <p>Đang tải danh sách bộ từ từ cơ sở dữ liệu...</p>
        </div>
      ) : decksError ? (
        <div className="vocab-state-card is-error" role="alert">
          <WarningCircle size={48} weight="duotone" className="state-error-icon" aria-hidden="true" />
          <h2>{decksError}</h2>
          <button type="button" className="clay-btn clay-btn-primary" onClick={loadDecks}>
            <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </div>
      ) : (
        <div className="vocab-sets-grid">
          {decks.map((deck) => (
            <article key={deck.id} className={`vocab-set-box accent-${deck.accent}`}>
              <div className={`vocab-set-strip accent-${deck.accent}`} aria-hidden="true" />
              <div className="vocab-set-body">
                <div className="vocab-set-meta">
                  <span className={`vocab-badge accent-${deck.accent}`}>{deck.badge}</span>
                  <span className="vocab-count">{deck.wordCount} từ</span>
                </div>

                <h2 className="vocab-set-title">{deck.displayTitle}</h2>

                {deck.subtopics?.length > 0 ? (
                  <ul className="vocab-subtopics" aria-label="5 subtopics">
                    {deck.subtopics.map((topic) => (
                      <li key={topic} className="vocab-subtopic-pill">
                        {topic}
                      </li>
                    ))}
                  </ul>
                ) : (
                  deck.description && <p className="vocab-set-desc">{deck.description}</p>
                )}

                <button
                  type="button"
                  className="preview-all-btn"
                  onClick={(event) => handleOpenPreview(deck.id, event.currentTarget)}
                >
                  <ListBullets size={24} weight="bold" aria-hidden="true" />
                  <span>Xem trước tất cả {deck.wordCount} từ</span>
                </button>

                <div className="vocab-mode-actions">
                  {MODES.map(({ id, label, Icon }) => {
                    const stats = deck.progress?.[id] ?? {
                      ...EMPTY_PROGRESS,
                      learning: deck.wordCount || 0,
                    }
                    const isComplete = stats.percent >= 100
                    return (
                      <div key={id} className={`mode-card mode-${id}`}>
                        <div className="mode-card-head">
                          <span className="mode-card-title">
                            <Icon size={24} weight="duotone" className="mode-card-icon" aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                          <span className={`mode-percent${isComplete ? ' is-complete' : ''}`}>
                            {stats.percent}%
                          </span>
                        </div>

                        <div
                          className="mode-progress-track"
                          role="progressbar"
                          aria-valuenow={stats.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Tiến độ thuộc ${label}: ${stats.percent}%`}
                        >
                          <div
                            className={`mode-progress-fill${isComplete ? ' is-complete' : ''}`}
                            style={{ width: `${stats.percent}%` }}
                          />
                        </div>

                        <div className="mode-stats-row">
                          <div className="mode-stat-cell stat-mastered">
                            <span>Thuộc</span>
                            <strong>{stats.mastered}</strong>
                          </div>
                          <div className="mode-stat-cell stat-remembering">
                            <span>Đang nhớ</span>
                            <strong>{stats.remembering}</strong>
                          </div>
                          <div className="mode-stat-cell stat-learning">
                            <span>Đang học</span>
                            <strong>{stats.learning}</strong>
                          </div>
                        </div>

                        <div className="mode-btn-row">
                          <button
                            type="button"
                            className="mode-action-btn is-learn"
                            onClick={() => handleStartSession(deck.id, id, 'learn')}
                          >
                            <Play size={20} weight="fill" aria-hidden="true" />
                            <span>Học</span>
                          </button>
                          <button
                            type="button"
                            className="mode-action-btn is-practice"
                            onClick={() => handleStartSession(deck.id, id, 'practice')}
                          >
                            <ArrowCounterClockwise size={20} weight="bold" aria-hidden="true" />
                            <span>Luyện tập</span>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {previewDeck && (
        <DeckPreviewModal
          deck={previewDeck}
          words={wordsByDeck[previewDeck.id]}
          loading={wordsLoading}
          error={wordsError}
          onRetry={() => loadDeckWords(previewDeck.id)}
          onClose={handleClosePreview}
        />
      )}
    </section>
  )
}
