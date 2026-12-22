import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowCounterClockwise,
  ArrowLeft,
  BookOpenText,
  CheckCircle,
  ClipboardText,
  ClockCounterClockwise,
  Headphones,
  PencilSimpleLine,
  SpeakerHigh,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react'
import { normalizeAnswer, speakEnglish } from '../utils/vocabQuiz.js'
import { authFetch } from '../utils/authClient.js'
import './TopicExercisePage.css'

const PLAYBACK_RATES = [0.75, 1, 1.25]

function splitPassageTokens(passage) {
  const parts = []
  const regex = /\{\{(\d+)\}\}/g
  let lastIndex = 0
  let match = regex.exec(passage)
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: passage.slice(lastIndex, match.index) })
    }
    parts.push({ type: 'blank', number: match[1] })
    lastIndex = regex.lastIndex
    match = regex.exec(passage)
  }
  if (lastIndex < passage.length) {
    parts.push({ type: 'text', value: passage.slice(lastIndex) })
  }
  return parts
}

function ClozeTab({ cloze, t }) {
  const blankNumbers = useMemo(() => {
    const keys = Object.keys(cloze?.answers ?? {}).sort((a, b) => Number(a) - Number(b))
    if (keys.length > 0) return keys
    return Array.from({ length: 12 }, (_, i) => String(i + 1))
  }, [cloze])

  const [answers, setAnswers] = useState({})
  const [activeBlank, setActiveBlank] = useState(blankNumbers[0] ?? '1')
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    setAnswers({})
    setActiveBlank(blankNumbers[0] ?? '1')
    setSubmitted(false)
  }, [cloze, blankNumbers])

  const paragraphs = useMemo(() => {
    const raw = String(cloze?.passage ?? '')
    return raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
  }, [cloze])

  const usedWords = useMemo(() => {
    const set = new Set()
    for (const val of Object.values(answers)) {
      const norm = normalizeAnswer(val)
      if (norm) set.add(norm)
    }
    return set
  }, [answers])

  const score = useMemo(() => {
    if (!submitted) return 0
    return blankNumbers.reduce((sum, num) => {
      const expected = cloze?.answers?.[num] ?? ''
      return sum + (normalizeAnswer(answers[num]) === normalizeAnswer(expected) ? 1 : 0)
    }, 0)
  }, [submitted, blankNumbers, cloze, answers])

  const wordBank = cloze?.wordBank ?? []

  function handleWordBankClick(word) {
    if (submitted) return
    let target = activeBlank
    if (!target || answers[target]?.trim()) {
      const firstEmpty = blankNumbers.find((num) => !answers[num]?.trim())
      if (firstEmpty) target = firstEmpty
    }
    if (!target) return
    setAnswers((prev) => ({ ...prev, [target]: word }))
    const curIdx = blankNumbers.indexOf(target)
    const nextEmpty = blankNumbers.slice(curIdx + 1).find((num) => !answers[num]?.trim())
    if (nextEmpty) setActiveBlank(nextEmpty)
  }

  function handleReset() {
    setAnswers({})
    setActiveBlank(blankNumbers[0] ?? '1')
    setSubmitted(false)
  }

  return (
    <div className="ex-panel">
      <div className="ex-panel-head">
        <h2>{t.exercise.clozeTitle}</h2>
        <p>{t.exercise.clozeSubtitle}</p>
      </div>

      <div className="word-bank-box">
        <span className="word-bank-label">{t.exercise.wordBank}</span>
        <div className="word-bank-grid">
          {wordBank.map((word) => {
            const isUsed = usedWords.has(normalizeAnswer(word))
            return (
              <button
                key={word}
                type="button"
                className={`bank-chip${isUsed ? ' is-used' : ''}`}
                disabled={submitted}
                onClick={() => handleWordBankClick(word)}
              >
                {word}
              </button>
            )
          })}
        </div>
      </div>

      <div className="cloze-passage-card">
        {paragraphs.map((para, pIdx) => {
          const tokens = splitPassageTokens(para)
          return (
            <p key={pIdx} className="cloze-paragraph">
              {tokens.map((tok, tIdx) => {
                if (tok.type === 'text') {
                  return <span key={tIdx}>{tok.value}</span>
                }
                const num = tok.number
                const val = answers[num] ?? ''
                const expected = cloze?.answers?.[num] ?? ''
                const isCorrect =
                  submitted && normalizeAnswer(val) === normalizeAnswer(expected)
                const isWrong = submitted && !isCorrect
                const isActive = !submitted && activeBlank === num

                return (
                  <span key={`${pIdx}-${num}-${tIdx}`} className="cloze-inline-wrap">
                    <span className="cloze-inline-num">({num})</span>
                    <input
                      type="text"
                      className={`cloze-input cloze-input-inline${isActive ? ' is-active' : ''}${isCorrect ? ' is-correct' : isWrong ? ' is-wrong' : ''}`}
                      value={val}
                      disabled={submitted}
                      placeholder={t.exercise.blankPlaceholder}
                      aria-label={`Blank ${num}`}
                      onFocus={() => setActiveBlank(num)}
                      onChange={(event) =>
                        setAnswers((prev) => ({ ...prev, [num]: event.target.value }))
                      }
                    />
                  </span>
                )
              })}
            </p>
          )
        })}
      </div>

      {submitted && (
        <div className="cloze-answer-review">
          {blankNumbers.map((num) => {
            const expected = cloze?.answers?.[num] ?? ''
            const val = answers[num] ?? ''
            const isCorrect = normalizeAnswer(val) === normalizeAnswer(expected)
            return (
              <div
                key={num}
                className={`cloze-review-chip${isCorrect ? ' is-correct' : ' is-wrong'}`}
              >
                <span className="ex-num">{num}</span>
                <div className="cloze-review-body">
                  <strong>{expected}</strong>
                  {!isCorrect && (
                    <span className="cloze-review-user">{val || '—'}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="ex-speak-mini"
                  aria-label={`${t.vocab.listenPronunciation} ${expected}`}
                  onClick={() => speakEnglish(expected, 0.95)}
                >
                  <SpeakerHigh size={18} weight="duotone" aria-hidden="true" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      <div className="ex-actions-bar">
        {submitted && (
          <div className="ex-score-pill" role="status" aria-live="polite">
            <CheckCircle size={24} weight="fill" aria-hidden="true" />
            <span>{t.exercise.clozeScore(score, blankNumbers.length)}</span>
          </div>
        )}
        <div className="ex-actions-btns">
          {!submitted ? (
            <button
              type="button"
              className="clay-btn clay-btn-primary"
              onClick={() => setSubmitted(true)}
            >
              <CheckCircle size={24} weight="bold" aria-hidden="true" />
              <span>{t.exercise.checkAll}</span>
            </button>
          ) : (
            <button type="button" className="clay-btn clay-btn-primary" onClick={handleReset}>
              <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
              <span>{t.exercise.resetCloze}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function MiniTestTab({
  lessonId,
  subtopicTitle,
  lesson,
  t,
  onSaved,
  onGoHistory,
}) {
  const miniTest = lesson.miniTest
  const listening = miniTest.listening
  const reading = miniTest.reading

  const allQuestions = useMemo(() => {
    const lqs = listening?.questions ?? []
    const p5 = reading?.part5 ?? []
    const p6 = reading?.part6?.questions ?? []
    const p7 = reading?.part7?.questions ?? []
    return [...lqs, ...p5, ...p6, ...p7]
  }, [listening, reading])

  const listeningQs = useMemo(
    () => listening?.questions ?? [],
    [listening]
  )
  const readingCount = allQuestions.length - listeningQs.length

  const [selected, setSelected] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [warning, setWarning] = useState('')
  const [saveStatus, setSaveStatus] = useState('')
  const [saveError, setSaveError] = useState('')
  const [summary, setSummary] = useState(null)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [showTapescript, setShowTapescript] = useState(false)

  const questionRefs = useRef({})
  const audioRef = useRef(null)

  useEffect(() => {
    setSelected({})
    setSubmitted(false)
    setWarning('')
    setSaveStatus('')
    setSaveError('')
    setSummary(null)
    setShowTapescript(false)
    setPlaybackRate(1)
  }, [lessonId])

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  const answeredCount = Object.keys(selected).length

  async function handleSubmit() {
    const firstMissing = allQuestions.find((q) => !selected[q.number])
    if (firstMissing) {
      const missingCount = allQuestions.length - answeredCount
      setWarning(t.exercise.unansweredWarn(missingCount))
      questionRefs.current[firstMissing.number]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
      return
    }

    setWarning('')
    let listeningScore = 0
    let readingScore = 0
    const results = []
    const userAnswers = {}

    for (const q of allQuestions) {
      const chosenLetter = selected[q.number] ?? ''
      const isCorrect = Boolean(chosenLetter && q.answer && chosenLetter === q.answer)
      userAnswers[q.number] = chosenLetter

      if (q.part === 'listening' && isCorrect) listeningScore += 1
      if (q.part === 'reading' && isCorrect) readingScore += 1

      const chosenObj = (q.choices ?? []).find((c) => c.letter === chosenLetter)
      const correctObj = (q.choices ?? []).find((c) => c.letter === q.answer)

      results.push({
        number: q.number,
        part: q.part,
        toeicPart: q.toeicPart,
        prompt: q.prompt,
        selected: chosenObj?.text ? `${chosenLetter}. ${chosenObj.text}` : chosenLetter,
        correctAnswer: correctObj?.text ? `${q.answer}. ${correctObj.text}` : q.answer,
        correct: isCorrect,
      })
    }

    const totalScore = listeningScore + readingScore
    const totalQuestions = allQuestions.length
    const percentage = Number(((totalScore * 100) / totalQuestions).toFixed(1))

    setSummary({
      listeningScore,
      listeningTotal: listeningQs.length,
      readingScore,
      readingTotal: readingCount,
      score: totalScore,
      totalQuestions,
      percentage,
    })
    setSubmitted(true)
    setSaveError('')
    setSaveStatus('')

    try {
      const response = await authFetch(`/api/exercises/lessons/${lessonId}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonTitle: `Lesson ${lessonId}: ${lesson.title || subtopicTitle} Mini-test`,
          listeningScore,
          listeningTotal: listeningQs.length,
          readingScore,
          readingTotal: readingCount,
          score: totalScore,
          totalQuestions,
          percentage,
          resultsJson: JSON.stringify(results),
          userAnswersJson: JSON.stringify(userAnswers),
        }),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      setSaveStatus(t.exercise.savedHistoryOk)
      onSaved()
    } catch {
      setSaveError(t.exercise.savedHistoryErr)
    }
  }

  function handleRetake() {
    setSelected({})
    setSubmitted(false)
    setWarning('')
    setSaveStatus('')
    setSaveError('')
    setSummary(null)
    setShowTapescript(false)
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
  }

  function renderQuestionCard(q, includePhoto = false) {
    const chosenLetter = selected[q.number] ?? ''
    const isCorrect = submitted && chosenLetter === q.answer
    const isWrong = submitted && !isCorrect

    return (
      <article
        key={q.number}
        ref={(el) => {
          questionRefs.current[q.number] = el
        }}
        className={`mt-question-card${isCorrect ? ' is-correct' : isWrong ? ' is-wrong' : ''}`}
      >
        <div className="mt-q-head">
          <span className="ex-num">{q.number}</span>
          <div className="mt-reading-prompt">
            <p>{q.prompt}</p>
          </div>
        </div>

        {includePhoto && (listening?.photoUrl || lesson.photoUrl) && (
          <div className="mt-photo-wrap">
            <img
              src={listening?.photoUrl || lesson.photoUrl}
              alt={t.exercise.part1PhotoAlt(lessonId)}
              className="mt-part1-photo"
              loading="lazy"
            />
          </div>
        )}

        <div className="choices-grid mt-choices">
          {(q.choices ?? []).map((choice) => {
            let stateClass = ''
            if (submitted) {
              if (choice.letter === q.answer) stateClass = ' is-correct'
              else if (choice.letter === chosenLetter) stateClass = ' is-wrong'
              else stateClass = ' is-dimmed'
            } else if (choice.letter === chosenLetter) {
              stateClass = ' is-selected'
            }

            return (
              <button
                key={choice.letter}
                type="button"
                className={`choice-btn mt-choice-btn${stateClass}`}
                disabled={submitted}
                onClick={() => {
                  setSelected((prev) => ({ ...prev, [q.number]: choice.letter }))
                  setWarning('')
                }}
              >
                <span className="choice-letter">{choice.letter}</span>
                <span className="choice-text">{choice.text || `(${choice.letter})`}</span>
                {submitted && choice.letter === q.answer && (
                  <CheckCircle size={22} weight="fill" className="choice-status-icon" aria-hidden="true" />
                )}
                {submitted && choice.letter !== q.answer && choice.letter === chosenLetter && (
                  <XCircle size={22} weight="fill" className="choice-status-icon" aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      </article>
    )
  }

  const part1 = listeningQs.filter((q) => q.toeicPart === 1)
  const part2 = listeningQs.filter((q) => q.toeicPart === 2)
  const part3 = listeningQs.filter((q) => q.toeicPart === 3)
  const part4 = listeningQs.filter((q) => q.toeicPart === 4)

  const part5 = reading?.part5 ?? []
  const part6 = reading?.part6
  const part7 = reading?.part7

  return (
    <div className="ex-panel">
      <div className="ex-panel-head">
        <h2>{t.exercise.minitestTitle}</h2>
        <p>{t.exercise.minitestSubtitle}</p>
      </div>

      {summary && (
        <div className="mt-result-card" role="status" aria-live="polite">
          <h3>{t.exercise.scoreSummary}</h3>
          <div className="mt-result-grid">
            <div className="stat-pill">
              <span className="stat-label">{t.exercise.listeningLabel}</span>
              <strong className="stat-value">
                {summary.listeningScore} / {summary.listeningTotal}
              </strong>
            </div>
            <div className="stat-pill">
              <span className="stat-label">{t.exercise.readingLabel}</span>
              <strong className="stat-value">
                {summary.readingScore} / {summary.readingTotal}
              </strong>
            </div>
            <div className="stat-pill">
              <span className="stat-label">Total</span>
              <strong className="stat-value">
                {summary.score} / {summary.totalQuestions} ({summary.percentage}%)
              </strong>
            </div>
          </div>
          {saveStatus && <p className="mt-save-ok">{saveStatus}</p>}
          {saveError && <p className="speech-warning" role="alert">{saveError}</p>}
          <div className="ex-actions-btns">
            <button
              type="button"
              className="clay-btn clay-btn-soft"
              aria-expanded={showTapescript}
              onClick={() => setShowTapescript((prev) => !prev)}
            >
              <BookOpenText size={22} weight="duotone" aria-hidden="true" />
              <span>
                {showTapescript ? t.exercise.hideTapescript : t.exercise.showTapescript}
              </span>
            </button>
          </div>
          {showTapescript && (
            <div className="mt-tapescript-box">
              <h4>{t.exercise.tapescriptTitle}</h4>
              <pre>{listening?.tapescript || t.exercise.tapescriptEmpty}</pre>
            </div>
          )}
        </div>
      )}

      {/* Audio player bar */}
      <div className="mt-audio-player-card">
        <div className="mt-audio-head">
          <span className="mt-audio-title">
            <Headphones size={24} weight="duotone" aria-hidden="true" />
            <span>{t.exercise.audioPlayerTitle}</span>
          </span>
          <div className="mt-speed-group" role="group" aria-label={t.exercise.audioSpeedLabel}>
            <span className="mt-speed-label">{t.exercise.audioSpeedLabel}</span>
            {PLAYBACK_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                className={`mt-speed-btn${playbackRate === rate ? ' is-active' : ''}`}
                onClick={() => setPlaybackRate(rate)}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
        <audio
          ref={audioRef}
          className="mt-native-audio"
          controls
          preload="metadata"
          src={listening?.audioUrl || lesson.audioUrl}
        />
      </div>

      {/* Listening Parts 1–4 */}
      <section className="mt-part-block">
        <h3 className="mt-part-title">{t.exercise.partListening}</h3>

        {part1.length > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart1}</h4>
            <div className="mt-questions-list">
              {part1.map((q) => renderQuestionCard(q, true))}
            </div>
          </>
        )}

        {part2.length > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart2}</h4>
            <div className="mt-questions-list">
              {part2.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}

        {part3.length > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart3}</h4>
            <div className="mt-questions-list">
              {part3.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}

        {part4.length > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart4}</h4>
            <div className="mt-questions-list">
              {part4.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}
      </section>

      {/* Reading Parts 5–7 */}
      <section className="mt-part-block">
        <h3 className="mt-part-title">{t.exercise.partReading}</h3>

        {part5.length > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart5}</h4>
            <div className="mt-questions-list">
              {part5.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}

        {part6 && (part6.questions?.length ?? 0) > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart6}</h4>
            {part6.passage && (
              <div className="mt-passage-card">
                <pre>{part6.passage}</pre>
              </div>
            )}
            <div className="mt-questions-list">
              {part6.questions.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}

        {part7 && (part7.questions?.length ?? 0) > 0 && (
          <>
            <h4 className="mt-subpart-title">{t.exercise.toeicPart7}</h4>
            {(part7.passages ?? []).length > 0 && (
              <div
                className={`mt-passages-grid${part7.passages.length > 1 ? ' is-double' : ''}`}
              >
                {part7.passages.map((docText, idx) => (
                  <div key={idx} className="mt-passage-card">
                    {part7.passages.length > 1 && (
                      <span className="mt-doc-badge">
                        {t.exercise.documentLabel(idx + 1)}
                      </span>
                    )}
                    <pre>{docText}</pre>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-questions-list">
              {part7.questions.map((q) => renderQuestionCard(q))}
            </div>
          </>
        )}
      </section>

      {warning && (
        <p className="speech-warning" role="alert">
          {warning}
        </p>
      )}

      <div className="ex-actions-bar">
        <span className="ex-answered-meta">
          {t.exercise.answeredCount(answeredCount, allQuestions.length)}
        </span>
        <div className="ex-actions-btns">
          {!submitted ? (
            <button type="button" className="clay-btn clay-btn-primary" onClick={handleSubmit}>
              <CheckCircle size={24} weight="bold" aria-hidden="true" />
              <span>{t.exercise.submitTest}</span>
            </button>
          ) : (
            <>
              <button type="button" className="clay-btn clay-btn-soft" onClick={onGoHistory}>
                <ClockCounterClockwise size={24} weight="duotone" aria-hidden="true" />
                <span>{t.exercise.viewHistory}</span>
              </button>
              <button type="button" className="clay-btn clay-btn-primary" onClick={handleRetake}>
                <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
                <span>{t.exercise.retakeTest}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function HistoryTab({ history, loading, error, lang, t, onRetry, onStartMinitest }) {
  const [expandedId, setExpandedId] = useState(null)

  const summary = useMemo(() => {
    if (history.length === 0) return { count: 0, best: 0, avg: 0 }
    let best = 0
    let sumPct = 0
    for (const item of history) {
      if (item.percentage > best) best = item.percentage
      sumPct += item.percentage
    }
    return {
      count: history.length,
      best: Math.round(best),
      avg: Math.round(sumPct / history.length),
    }
  }, [history])

  function formatDate(iso) {
    if (!iso) return ''
    try {
      return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso))
    } catch {
      return iso
    }
  }

  function parseResults(resultsJson) {
    if (!resultsJson) return []
    try {
      const parsed = JSON.parse(resultsJson)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  return (
    <div className="ex-panel">
      <div className="ex-panel-head">
        <h2>{t.exercise.historyTitle}</h2>
      </div>

      {loading ? (
        <div className="vocab-state-card" role="status">
          <p>{t.exercise.historyLoading}</p>
        </div>
      ) : error ? (
        <div className="vocab-state-card is-error" role="alert">
          <WarningCircle size={44} weight="duotone" className="state-error-icon" aria-hidden="true" />
          <p>{error}</p>
          <button type="button" className="clay-btn clay-btn-primary" onClick={onRetry}>
            <ArrowCounterClockwise size={22} weight="bold" aria-hidden="true" />
            <span>{t.vocab.retry}</span>
          </button>
        </div>
      ) : history.length === 0 ? (
        <div className="vocab-state-card">
          <ClockCounterClockwise size={48} weight="duotone" aria-hidden="true" />
          <p>{t.exercise.historyEmpty}</p>
          <button type="button" className="clay-btn clay-btn-primary" onClick={onStartMinitest}>
            <ClipboardText size={24} weight="duotone" aria-hidden="true" />
            <span>{t.exercise.startMinitestNow}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="history-summary-grid">
            <div className="stat-pill">
              <span className="stat-label">{t.exercise.attemptsStat}</span>
              <strong className="stat-value">{summary.count}</strong>
            </div>
            <div className="stat-pill">
              <span className="stat-label">{t.exercise.bestStat}</span>
              <strong className="stat-value">{summary.best}%</strong>
            </div>
            <div className="stat-pill">
              <span className="stat-label">{t.exercise.avgStat}</span>
              <strong className="stat-value">{summary.avg}%</strong>
            </div>
          </div>

          <div className="history-list">
            {history.map((item) => {
              const isOpen = expandedId === item.id
              const details = isOpen ? parseResults(item.resultsJson) : []
              return (
                <article key={item.id} className="history-card">
                  <div className="history-card-top">
                    <div className="history-card-info">
                      <strong>{item.lessonTitle}</strong>
                      <span className="history-date">{formatDate(item.createdAt)}</span>
                    </div>
                    <div className="history-score-badges">
                      <span className="history-pill is-total">
                        {item.score}/{item.totalQuestions} ({Math.round(item.percentage)}%)
                      </span>
                      <span className="history-pill">
                        L: {item.listeningScore}/{item.listeningTotal}
                      </span>
                      <span className="history-pill">
                        R: {item.readingScore}/{item.readingTotal}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="clay-btn clay-btn-muted audio-mini-btn"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : item.id)}
                  >
                    {isOpen ? t.exercise.hideDetails : t.exercise.showDetails}
                  </button>

                  {isOpen && details.length > 0 && (
                    <ul className="history-details-list">
                      {details.map((row, idx) => (
                        <li
                          key={`${item.id}-${idx}`}
                          className={`history-detail-row ${row.correct ? 'is-correct' : 'is-wrong'}`}
                        >
                          <span className="ex-num">{row.number ?? idx + 1}</span>
                          <div className="history-detail-body">
                            <strong>{row.prompt}</strong>
                            <p>
                              {t.exercise.yourAnswer}: <strong>{row.selected || '—'}</strong> ·{' '}
                              {t.exercise.correctAnswer}: <strong>{row.correctAnswer}</strong>
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

export default function TopicExercisePage({
  deck,
  lessonId,
  subtopicTitle,
  lang,
  t,
  user,
  onBack,
}) {
  const [activeTab, setActiveTab] = useState('cloze')
  const [lesson, setLesson] = useState(null)
  const [lessonLoading, setLessonLoading] = useState(true)
  const [lessonError, setLessonError] = useState('')
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')

  const loadLesson = useCallback(async () => {
    setLessonLoading(true)
    setLessonError('')
    try {
      const response = await fetch(`/api/exercises/lessons/${lessonId}`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setLesson(data)
    } catch {
      setLessonError(t.exercise.loadLessonError)
    } finally {
      setLessonLoading(false)
    }
  }, [lessonId, t.exercise.loadLessonError])

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    setHistoryError('')
    try {
      const url = user
        ? `/api/exercises/lessons/${lessonId}/history`
        : `/api/exercises/lessons/${lessonId}/history?profile=hieng`
      const response = await authFetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setHistory(data)
    } catch {
      setHistoryError(t.exercise.historyError)
    } finally {
      setHistoryLoading(false)
    }
  }, [lessonId, t.exercise.historyError, user])

  useEffect(() => {
    loadLesson()
    loadHistory()
  }, [loadLesson, loadHistory])

  const tabs = [
    { id: 'cloze', label: t.exercise.tabs.cloze, Icon: PencilSimpleLine },
    { id: 'minitest', label: t.exercise.tabs.minitest, Icon: ClipboardText },
    {
      id: 'history',
      label: `${t.exercise.tabs.history} (${history.length})`,
      Icon: ClockCounterClockwise,
    },
  ]

  const headingTitle = lesson?.title || subtopicTitle

  return (
    <section className="vocab-section" aria-label={`Lesson ${lessonId}: ${headingTitle}`}>
      <div className="practice-topbar">
        <button type="button" className="clay-btn clay-btn-muted" onClick={onBack}>
          <ArrowLeft size={24} weight="bold" aria-hidden="true" />
          <span>{t.vocab.backToDecks}</span>
        </button>

        <div className="practice-title-group">
          <span className={`vocab-badge accent-${deck.accent}`}>
            {t.exercise.lessonBadge(lessonId)}
          </span>
          <h2>{headingTitle}</h2>
          <span className="vocab-count">23 Q · Cloze 12</span>
        </div>
      </div>

      <p className="ex-parent-label">{deck.displayTitle}</p>

      <div className="mode-switcher" role="tablist" aria-label={t.exercise.lessonBadge(lessonId)}>
        {tabs.map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`mode-tab${isActive ? ' is-active' : ''}`}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={24} weight="duotone" aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {activeTab === 'history' ? (
        <HistoryTab
          history={history}
          loading={historyLoading}
          error={historyError}
          lang={lang}
          t={t}
          onRetry={loadHistory}
          onStartMinitest={() => setActiveTab('minitest')}
        />
      ) : lessonLoading ? (
        <div className="vocab-state-card" role="status">
          <p>{t.exercise.loadingLesson(lessonId)}</p>
        </div>
      ) : lessonError || !lesson ? (
        <div className="vocab-state-card is-error" role="alert">
          <WarningCircle size={48} weight="duotone" className="state-error-icon" aria-hidden="true" />
          <h2>{lessonError || t.exercise.loadLessonError}</h2>
          <button type="button" className="clay-btn clay-btn-primary" onClick={loadLesson}>
            <ArrowCounterClockwise size={24} weight="bold" aria-hidden="true" />
            <span>{t.vocab.retry}</span>
          </button>
        </div>
      ) : activeTab === 'cloze' ? (
        <ClozeTab cloze={lesson.cloze} t={t} />
      ) : (
        <MiniTestTab
          lessonId={lessonId}
          subtopicTitle={headingTitle}
          lesson={lesson}
          t={t}
          onSaved={loadHistory}
          onGoHistory={() => setActiveTab('history')}
        />
      )}
    </section>
  )
}
