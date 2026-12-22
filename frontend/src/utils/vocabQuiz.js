export function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function buildChoices(targetWord, allWords, field) {
  const distractors = shuffle(
    allWords.filter((item) => item.id !== targetWord.id && item[field] !== targetWord[field])
  ).slice(0, 3)

  const options = [
    { id: targetWord.id, text: targetWord[field], isCorrect: true },
    ...distractors.map((item) => ({
      id: item.id,
      text: item[field],
      isCorrect: false,
    })),
  ]

  return shuffle(options)
}

export function normalizeAnswer(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function evaluateSpelling(input, targetWord) {
  const normalizedInput = normalizeAnswer(input)
  const normalizedTarget = normalizeAnswer(targetWord)
  const isCorrect = normalizedInput === normalizedTarget

  const chars = [...normalizedTarget].map((expected, index) => {
    const typed = normalizedInput[index] ?? ''
    return {
      expected,
      typed,
      match: typed === expected,
    }
  })

  return { isCorrect, chars }
}

export function buildMaskHint(word) {
  const chars = [...word]
  if (chars.length <= 2) return chars.join(' ')
  return chars
    .map((ch, idx) => {
      if (ch === ' ') return '  '
      if (idx === 0 || idx === chars.length - 1) return ch
      return '_'
    })
    .join(' ')
}

const MAIN_TOPIC_EN = {
  'Kinh doanh tổng quát': 'General Business',
  'Công nghệ & Văn phòng': 'Office Issues',
  'Quản trị nhân sự': 'Personnel',
  'Mua hàng & Chuỗi cung ứng': 'Purchasing',
  'Tài chính & Kế toán': 'Financing & Budgeting',
  'Vận hành & Tài sản': 'Management Issues',
  'Nhà hàng & Dịch vụ khách hàng': 'Restaurants & Events',
  'Du lịch & Đi lại công tác': 'Travel',
  'Văn hóa & Truyền thông': 'Entertainment',
  'Chăm sóc y tế & Sức khỏe': 'Health',
}

export function parseDeckMeta(deck, index) {
  const rawDesc = String(deck?.description ?? '').trim()
  const colonIdx = rawDesc.indexOf(':')
  if (colonIdx === -1) {
    return {
      displayTitle: deck?.name ?? '',
      subtopics: rawDesc ? [rawDesc] : [],
    }
  }

  const rawMainTopic = rawDesc.slice(0, colonIdx).trim()
  const mainTopic = MAIN_TOPIC_EN[rawMainTopic] ?? rawMainTopic

  const subtopics = rawDesc
    .slice(colonIdx + 1)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const match = item.match(/\(([^)]+)\)\s*$/)
      return match ? match[1].trim() : item
    })

  return {
    displayTitle: `600 TOEIC: Topic ${index + 1}: ${mainTopic}`,
    subtopics,
  }
}

export function evaluateQuizWeight(oldWeight, correct, responseTimeSeconds) {
  if (!correct) {
    return { newWeight: oldWeight + 2, delta: 2, rating: 'Wrong' }
  }
  if (responseTimeSeconds < 1.5) {
    return { newWeight: Math.max(1, oldWeight - 3), delta: -3, rating: 'Perfect' }
  }
  if (responseTimeSeconds < 3.0) {
    return { newWeight: Math.max(1, oldWeight - 2), delta: -2, rating: 'Great' }
  }
  if (responseTimeSeconds < 5.0) {
    return { newWeight: Math.max(1, oldWeight - 1), delta: -1, rating: 'Good' }
  }
  return { newWeight: oldWeight, delta: 0, rating: 'Slow' }
}

export function evaluateListeningWeight(oldWeight, correct, replayCount) {
  if (!correct) {
    return { newWeight: oldWeight + 1, delta: 1, rating: 'Wrong' }
  }
  if (replayCount <= 0) {
    return { newWeight: Math.max(1, oldWeight - 2), delta: -2, rating: 'Perfect' }
  }
  if (replayCount <= 2) {
    return { newWeight: Math.max(1, oldWeight - 1), delta: -1, rating: 'Good' }
  }
  return { newWeight: oldWeight, delta: 0, rating: 'Slow' }
}

export function pickWeightedWord(candidates, getWeight, excludeId = null) {
  if (!candidates || candidates.length === 0) return null
  const pool =
    candidates.length > 1 && excludeId !== null
      ? candidates.filter((item) => item.id !== excludeId)
      : candidates

  const totalWeight = pool.reduce((sum, item) => sum + Math.max(1, getWeight(item)), 0)
  let roll = Math.random() * totalWeight
  for (const item of pool) {
    roll -= Math.max(1, getWeight(item))
    if (roll <= 0) {
      return item
    }
  }
  return pool[pool.length - 1]
}

export function computeModeProgress(weightsMap, totalWords, rememberingThreshold) {
  let mastered = 0
  let remembering = 0
  for (const value of Object.values(weightsMap)) {
    if (value <= 1) {
      mastered += 1
    } else if (value < rememberingThreshold) {
      remembering += 1
    }
  }
  const learning = Math.max(0, totalWords - mastered - remembering)
  const percent =
    totalWords > 0
      ? Math.round(((mastered * 2 + remembering) * 100) / (totalWords * 2))
      : 0
  return { mastered, remembering, learning, percent }
}

export function getLessonWords(deckWords, subIndex) {
  const start = subIndex * 12
  return deckWords.slice(start, start + 12)
}

export function speakEnglish(text, rate = 0.95) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false
  }
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = rate
    window.speechSynthesis.speak(utterance)
    return true
  } catch {
    return false
  }
}
