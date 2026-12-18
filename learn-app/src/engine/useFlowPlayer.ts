import { useEffect, useReducer } from 'react'

// 전체 지도의 흐름 재생. 레슨 플레이어보다 단순하다: hop 하나 = 패킷 한 번 이동.
// hop -1은 아직 아무 hop도 보이지 않은 상태다.
const TRAVEL_MS = 820
const HOLD_MS = 520

interface State {
  hop: number
  playing: boolean
  flying: boolean
}

type Action = { type: 'toggle' } | { type: 'arrive' } | { type: 'advance' } | { type: 'seek'; hop: number } | { type: 'reset' }

const initial: State = { hop: -1, playing: false, flying: false }

function reducer(last: number) {
  return (s: State, a: Action): State => {
    switch (a.type) {
      case 'toggle':
        if (s.playing) return { ...s, playing: false }
        // 처음이거나 끝까지 봤으면 처음부터
        if (s.hop < 0 || s.hop >= last) return { hop: 0, playing: true, flying: true }
        return { ...s, playing: true }
      case 'arrive':
        return { ...s, flying: false }
      case 'advance':
        return s.hop < last ? { ...s, hop: s.hop + 1, flying: true } : { ...s, playing: false }
      case 'seek':
        if (a.hop < 0 || a.hop > last) return s
        return { hop: a.hop, playing: false, flying: true }
      case 'reset':
        return initial
    }
  }
}

export function useFlowPlayer(hopCount: number) {
  const last = hopCount - 1
  const [state, dispatch] = useReducer(reducer(last), initial)

  useEffect(() => {
    if (state.flying) {
      const t = window.setTimeout(() => dispatch({ type: 'arrive' }), TRAVEL_MS)
      return () => window.clearTimeout(t)
    }
    if (state.playing) {
      const t = window.setTimeout(() => dispatch({ type: 'advance' }), HOLD_MS)
      return () => window.clearTimeout(t)
    }
  }, [state])

  return {
    state,
    travelMs: TRAVEL_MS,
    toggle: () => dispatch({ type: 'toggle' }),
    seek: (hop: number) => dispatch({ type: 'seek', hop }),
    prev: () => dispatch({ type: 'seek', hop: state.hop - 1 }),
    next: () => dispatch({ type: 'seek', hop: state.hop + 1 }),
    reset: () => dispatch({ type: 'reset' }),
  }
}
