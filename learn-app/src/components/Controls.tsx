import type { PointerEvent } from 'react'
import type { Lesson } from '../lessons/types'
import { globalIndex, totalEvents } from '../engine/state'
import { SPEEDS, type PlayerState, type Speed } from '../engine/usePlayer'
import { Icon } from './icons'

interface Props {
  lesson: Lesson
  state: PlayerState
  onToggle: () => void
  onPrev: () => void
  onNext: () => void
  onSpeed: (s: Speed) => void
  onSeek: (g: number) => void
}

export function Controls({ lesson, state, onToggle, onPrev, onNext, onSpeed, onSeek }: Props) {
  const total = totalEvents(lesson)
  const current = state.summary ? total : globalIndex(lesson, state)
  const atStart = state.intro
  const stepNo = state.summary ? lesson.steps.length : state.intro ? 0 : state.step + 1

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    onSeek(Math.round(ratio * total))
  }

  return (
    <div className="controls">
      <div className="transport">
        <button type="button" className="btn btn-icon" onClick={onPrev} disabled={atStart} aria-label="이전 단계" title="이전 단계 (←)">
          <Icon name="prev" />
        </button>
        <button type="button" className="btn btn-primary" onClick={onToggle} aria-label={state.playing ? '일시정지' : '재생'} title="재생/일시정지 (Space)">
          <Icon name={state.playing ? 'pause' : state.summary ? 'replay' : 'play'} />
          <span>{state.playing ? '일시정지' : state.summary ? '다시 재생' : state.intro ? '시작' : '재생'}</span>
        </button>
        <button type="button" className="btn btn-icon" onClick={onNext} disabled={state.summary} aria-label="다음 단계" title="다음 단계 (→)">
          <Icon name="next" />
        </button>
      </div>

      <div className="progress-wrap">
        <div
          className="progress"
          role="slider"
          tabIndex={0}
          aria-label="레슨 진행"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={current}
          aria-valuetext={`이벤트 ${current} / ${total}`}
          onPointerDown={seekFromPointer}
          onKeyDown={(e) => {
            // 전역 ←/→(단계 이동) 대신 이벤트 단위로 움직인다. Home/End는 처음과 끝.
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              e.stopPropagation()
              onSeek(Math.min(total, Math.max(0, current + (e.key === 'ArrowRight' ? 1 : -1))))
            } else if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault()
              onSeek(e.key === 'Home' ? 0 : total)
            }
          }}
        >
          {lesson.steps.map((s, i) => {
            const start = lesson.steps.slice(0, i).reduce((sum, p) => sum + p.events.length, 0)
            const fill = s.events.length === 0 ? (current >= start ? 1 : 0) : Math.min(1, Math.max(0, (current - start) / s.events.length))
            return (
              <div key={s.id} className={`progress-seg${i === state.step && !state.summary && !state.intro ? ' is-current' : ''}`} style={{ flexGrow: Math.max(1, s.events.length) }}>
                <div className="progress-fill" style={{ transform: `scaleX(${fill})` }} />
              </div>
            )
          })}
        </div>
        <div className="progress-meta">
          <span>
            단계 {stepNo}/{lesson.steps.length}
          </span>
          <span>
            이벤트 {current}/{total}
          </span>
        </div>
      </div>

      <div className="speed" role="group" aria-label="재생 속도">
        {SPEEDS.map((s) => (
          <button key={s} type="button" className="speed-btn" aria-pressed={state.speed === s} onClick={() => onSpeed(s)}>
            {s}x
          </button>
        ))}
      </div>
    </div>
  )
}
