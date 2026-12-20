import { useState } from 'react'
import Header from './components/Header.jsx'
import VocabularySection from './components/VocabularySection.jsx'

const TAB_PREVIEW = {
  home: {
    title: 'Chào mừng đến với HIENG',
    description: 'Chọn Vocabulary hoặc Lesson trên thanh điều hướng để bắt đầu.',
  },
  lesson: {
    title: 'Lesson',
    description: 'Khu vực bài học đang sẵn sàng để thiết kế chi tiết.',
  },
}

export default function App() {
  const [activeTab, setActiveTab] = useState('vocabulary')
  const current = TAB_PREVIEW[activeTab]

  return (
    <>
      <Header activeTab={activeTab} onSelectTab={setActiveTab} />
      <main className="page-main">
        {activeTab === 'vocabulary' ? (
          <VocabularySection />
        ) : (
          <section className="section-placeholder" aria-live="polite">
            <h1>{current.title}</h1>
            <p>{current.description}</p>
          </section>
        )}
      </main>
    </>
  )
}
