import { useMemo } from 'react'
import { categories, course } from '../lessons'
import type { Lesson, LessonMeta } from '../lessons/types'
import { computeDiagram } from '../engine/state'
import { usePlayer } from '../engine/usePlayer'
import { useReducedMotion } from '../engine/useReducedMotion'
import { Controls } from './Controls'
import { Diagram } from './Diagram'
import { EventTable } from './EventTable'
import { Icon } from './icons'
import { overviewHref } from '../engine/useHashRoute'
import { StepDetails } from './StepDetails'
import { Intro } from './Intro'
import { Summary } from './Summary'

// 레슨 하나를 재생한다. App이 key={lesson.id}로 그려서 레슨이 바뀌면 상태가 처음으로 돌아간다.
// loading: 다음 레슨 본문을 받는 중이다. 이전 레슨을 그대로 두고 흐리게만 표시한다.
export function Player({ lesson, next, loading = false, onOpenToc }: { lesson: Lesson; next?: LessonMeta; loading?: boolean; onOpenToc: () => void }) {
  const { state, travelMs, toggle, prev, next: nextStep, setSpeed, seek } = usePlayer(lesson)
  const reduced = useReducedMotion()
  const diagram = useMemo(() => computeDiagram(lesson, { step: state.step, done: state.done }), [lesson, state.step, state.done])
  const step = lesson.steps[state.step]
  const flyingEvent = state.flying !== null ? step.events[state.flying] : undefined
  const active = state.summary || state.intro ? -1 : (state.flying ?? state.done - 1)
  const category = categories.find((c) => c.id === lesson.category)?.label

  return (
    <div className={`player${loading ? ' is-loading' : ''}`} aria-busy={loading || undefined}>
      <header className="lesson-head">
        <TocToggle onOpenToc={onOpenToc} />
        <div className="lesson-head-text">
          <p className="eyebrow">
            {category} · {lesson.order === 0 ? '소개' : String(lesson.order).padStart(2, '0')}
          </p>
          <h1 className="lesson-title">{lesson.title}</h1>
          <p className="lesson-sub">{lesson.subtitle}</p>
        </div>
        {course.overview && (
          <a className="ov-link" href={lesson.overviewFlow ? overviewHref({ flow: lesson.overviewFlow }) : overviewHref({ lesson: lesson.id })}>
            전체 지도에서 보기
          </a>
        )}
      </header>

      <section className="panel main" aria-label="다이어그램과 재생 조작">
        <div className="stage-wrap">
          {state.intro ? (
            <Intro lesson={lesson} onStart={toggle} />
          ) : state.summary ? (
            <Summary lesson={lesson} next={next} onReplay={toggle} />
          ) : (
            <Diagram
              diagram={diagram}
              flying={flyingEvent ? { key: `${state.step}-${state.flying}`, event: flyingEvent } : null}
              travelMs={travelMs}
              reduced={reduced}
            />
          )}
        </div>
        <Controls lesson={lesson} state={state} onToggle={toggle} onPrev={prev} onNext={nextStep} onSpeed={setSpeed} onSeek={seek} />
      </section>

      <StepDetails lesson={lesson} step={state.step} summary={state.summary} intro={state.intro} />
      <EventTable lesson={lesson} step={state.step} active={active} pastBefore={state.summary ? step.events.length : Math.max(0, active)} />
    </div>
  )
}

function TocToggle({ onOpenToc }: { onOpenToc: () => void }) {
  return (
    <button type="button" className="btn btn-icon toc-toggle" onClick={onOpenToc} aria-label="목차 열기">
      <Icon name="menu" />
    </button>
  )
}

// 첫 레슨 본문을 받기 전 자리. Player와 같은 칸을 같은 크기로 채워 레이아웃이 튀지 않게 한다.
export function PlayerSkeleton({ onOpenToc }: { onOpenToc: () => void }) {
  return (
    <div className="player is-skeleton" aria-busy="true">
      <header className="lesson-head">
        <TocToggle onOpenToc={onOpenToc} />
        <div className="lesson-head-text">
          <p className="eyebrow skel skel-text" style={{ width: 96 }} />
          <p className="lesson-title skel skel-text" style={{ width: '40%' }} />
          <p className="lesson-sub skel skel-text" style={{ width: '70%' }} />
        </div>
      </header>
      <section className="panel main" aria-label="레슨을 불러오는 중">
        <div className="stage-wrap">
          <div className="stage-frame">
            <div className="stage-sizer skel" />
          </div>
        </div>
        <div className="controls skel-controls" />
      </section>
      <aside className="panel details">
        <div className="panel-head">
          <p className="eyebrow skel skel-text" style={{ width: 80 }} />
        </div>
      </aside>
      <section className="panel events">
        <div className="panel-head">
          <p className="eyebrow skel skel-text" style={{ width: 80 }} />
        </div>
      </section>
    </div>
  )
}

export function PlayerError({ onRetry, onOpenToc }: { onRetry: () => void; onOpenToc: () => void }) {
  return (
    <div className="player">
      <header className="lesson-head">
        <TocToggle onOpenToc={onOpenToc} />
      </header>
      <section className="panel main load-error" role="alert">
        <p>레슨을 불러오지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.</p>
        <button type="button" className="btn" onClick={onRetry}>
          다시 시도
        </button>
      </section>
    </div>
  )
}
