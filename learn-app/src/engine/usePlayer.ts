import { useCallback, useEffect, useReducer } from 'react'
import type { Lesson } from '../lessons/types'
import { positionAt, type Position } from './state'

export const SPEEDS = [0.5, 1, 1.5, 2] as const
export type Speed = (typeof SPEEDS)[number]

/** 1x에서 이벤트 한 박자 길이(ms). 이 중 TRAVEL 비율만큼 패킷이 움직이고 나머지는 쉰다. */
export const BEAT_MS = 1100
const TRAVEL = 0.72
/** 단계 마지막 이벤트 뒤 다음 단계로 넘어가기 전 쉬는 길이(박자 단위) */
const STEP_HOLD = 0.9

export interface PlayerState extends Position {
  playing: boolean
  speed: Speed
  /** 지금 날아가는 이벤트의 번호 (현재 단계 기준). 없으면 null. */
  flying: number | null
  summary: boolean
  /** 재생 전 LESSON INTRO 화면. 단계 1 앞에 있는 위치로 본다. */
  intro: boolean
}

type Action =
  | { type: 'toggle' }
  | { type: 'pause' }
  | { type: 'speed'; speed: Speed }
  | { type: 'goto'; pos: Position }
  | { type: 'prev' }
  | { type: 'next' }
  | { type: 'launch' }
  | { type: 'arrive' }
  | { type: 'advanceStep' }
  | { type: 'restart' }

function reducer(lesson: Lesson) {
  const last = lesson.steps.length - 1
  const count = (step: number) => lesson.steps[step].events.length
  return (s: PlayerState, a: Action): PlayerState => {
    switch (a.type) {
      case 'toggle':
        if (s.intro) return { ...s, step: 0, done: 0, flying: null, intro: false, playing: true }
        if (s.summary) return { ...s, step: 0, done: 0, flying: null, summary: false, playing: true }
        return { ...s, playing: !s.playing, flying: null }
      case 'pause':
        return { ...s, playing: false, flying: null }
      case 'speed':
        return { ...s, speed: a.speed }
      case 'goto':
        return { ...s, ...a.pos, flying: null, summary: false, intro: false }
      case 'prev':
        if (s.intro) return s
        if (s.summary) return { ...s, step: last, done: count(last), flying: null, summary: false }
        // 단계 1에서 더 앞으로 가면 소개 화면
        if (s.step === 0) return { ...s, done: 0, flying: null, intro: true, playing: false }
        return { ...s, step: Math.max(0, s.step - 1), done: 0, flying: null }
      case 'next':
        if (s.summary) return s
        if (s.intro) return { ...s, step: 0, done: 0, flying: null, intro: false }
        if (s.step === last) return { ...s, done: count(last), flying: null, summary: true, playing: false }
        return { ...s, step: s.step + 1, done: 0, flying: null }
      case 'launch':
        return { ...s, flying: s.done }
      case 'arrive':
        return { ...s, done: Math.min(s.done + 1, count(s.step)), flying: null }
      case 'advanceStep':
        if (s.step === last) return { ...s, summary: true, playing: false, flying: null }
        return { ...s, step: s.step + 1, done: 0, flying: null }
      case 'restart':
        return { ...s, step: 0, done: 0, flying: null, summary: false, intro: false }
    }
  }
}

export function usePlayer(lesson: Lesson) {
  const [state, dispatch] = useReducer(reducer(lesson), {
    step: 0,
    done: 0,
    playing: false,
    speed: 1,
    flying: null,
    summary: false,
    intro: true,
  })
  const beat = BEAT_MS / state.speed
  const travelMs = beat * TRAVEL

  // 재생 루프: 쉼 → 발사(launch) → 이동 → 도착(arrive, 패치 적용) → 다음 이벤트.
  // 단계의 이벤트를 다 보내면 잠깐 쉬고 다음 단계, 마지막 단계면 요약으로 간다.
  useEffect(() => {
    if (!state.playing || state.summary || state.intro) return
    const n = lesson.steps[state.step].events.length
    const timers: number[] = []
    if (state.flying !== null) {
      timers.push(window.setTimeout(() => dispatch({ type: 'arrive' }), travelMs))
    } else if (state.done < n) {
      const gap = state.done === 0 ? beat * 0.15 : beat - travelMs
      timers.push(window.setTimeout(() => dispatch({ type: 'launch' }), gap))
    } else {
      timers.push(window.setTimeout(() => dispatch({ type: 'advanceStep' }), beat * STEP_HOLD))
    }
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [lesson, state.playing, state.summary, state.intro, state.step, state.done, state.flying, beat, travelMs])

  const toggle = useCallback(() => dispatch({ type: 'toggle' }), [])
  const prev = useCallback(() => dispatch({ type: 'prev' }), [])
  const next = useCallback(() => dispatch({ type: 'next' }), [])
  const restart = useCallback(() => dispatch({ type: 'restart' }), [])
  const setSpeed = useCallback((speed: Speed) => dispatch({ type: 'speed', speed }), [])
  const seek = useCallback((g: number) => dispatch({ type: 'goto', pos: positionAt(lesson, g) }), [lesson])

  // 키보드: Space 재생/일시정지, ←/→ 단계 이동. 입력 요소 안에서는 가로채지 않는다.
  useEffect(() => {
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) toggle()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        prev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        next()
      }
    }
    // 포커스된 버튼은 Space를 keyup에서 클릭으로 바꾼다. 재생 토글과 겹치지 않게 막는다.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [toggle, prev, next])

  return { state, travelMs, toggle, prev, next, restart, setSpeed, seek }
}
