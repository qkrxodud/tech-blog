import { lazy, Suspense, useEffect, useState } from 'react'
import { course, lessons, findLesson, loadLesson } from './lessons'
import type { Lesson } from './lessons/types'
import { lessonHref, OVERVIEW, splitRoute, useHashRoute } from './engine/useHashRoute'
import { Icon } from './components/icons'
import { Player, PlayerError, PlayerSkeleton } from './components/Player'
import { Sidebar } from './components/Sidebar'

// 전체 지도는 처음 열 때만 받는다
const OverviewPage = lazy(() => import('./components/OverviewPage'))

export default function App() {
  const route = useHashRoute()
  const [path, query] = splitRoute(route)
  const isOverview = !!course.overview && path === OVERVIEW
  // 해시가 없거나 모르는 id면 도커 소개 레슨, 그것도 없으면 첫 레슨.
  // 전체 지도에 있는 동안에도 이 레슨을 미리 받아 둔다.
  const lesson = findLesson(route) ?? lessons[0]
  const [tocOpen, setTocOpen] = useState(false)
  const next = lessons[lessons.indexOf(lesson) + 1]
  // 본문은 레슨별 청크로 불러온다. 받는 동안에는 이전 레슨 화면을 그대로 두어 레이아웃이 튀지 않게 한다.
  const [loaded, setLoaded] = useState<{ lesson: Lesson } | { failed: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 모르는 id는 주소도 실제로 보여 주는 레슨으로 바꾼다
    if (route && !isOverview && lesson && route !== lesson.id) window.location.replace(lessonHref(lesson.id))
  }, [route, isOverview, lesson])

  useEffect(() => {
    if (!lesson) return
    let alive = true
    loadLesson(lesson.id).then(
      (l) => alive && setLoaded({ lesson: l }),
      (err: unknown) => {
        console.error(err)
        if (alive) setLoaded({ failed: lesson.id })
      },
    )
    return () => {
      alive = false
    }
  }, [lesson, attempt])

  useEffect(() => {
    document.title = isOverview ? `전체 지도 · ${course.brand}` : lesson ? `${lesson.title} · ${course.brand}` : course.brand
  }, [lesson, isOverview])

  useEffect(() => {
    if (!tocOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTocOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tocOpen])

  if (!lesson) return <p className="empty">레슨이 없습니다.</p>

  return (
    <div className={`app${tocOpen ? ' toc-open' : ''}`}>
      <div className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">{course.brand}</span>
          <span className="brand-desc">{course.desc}</span>
          <button type="button" className="btn btn-icon toc-close" onClick={() => setTocOpen(false)} aria-label="목차 닫기">
            <Icon name="close" />
          </button>
        </div>
        <Sidebar currentId={isOverview ? OVERVIEW : lesson.id} open={tocOpen} onNavigate={() => setTocOpen(false)} />
      </div>
      <div className="scrim" onClick={() => setTocOpen(false)} aria-hidden="true" />
      {isOverview ? (
        <Suspense fallback={<PlayerSkeleton onOpenToc={() => setTocOpen(true)} />}>
          <OverviewPage key={route} query={query} onOpenToc={() => setTocOpen(true)} />
        </Suspense>
      ) : loaded && 'lesson' in loaded ? (
        <Player key={loaded.lesson.id} lesson={loaded.lesson} next={next} loading={loaded.lesson.id !== lesson.id} onOpenToc={() => setTocOpen(true)} />
      ) : loaded && loaded.failed === lesson.id ? (
        <PlayerError onRetry={() => setAttempt((n) => n + 1)} onOpenToc={() => setTocOpen(true)} />
      ) : (
        <PlayerSkeleton onOpenToc={() => setTocOpen(true)} />
      )}
    </div>
  )
}
