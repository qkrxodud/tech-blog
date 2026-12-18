import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FlowEvent } from '../lessons/types'
import type { DiagramState } from '../engine/state'
import { NodeView } from './NodeView'
import { Packet } from './Packet'
import { anchor, isRegion } from './region'

interface Props {
  diagram: DiagramState
  flying: { key: string; event: FlowEvent } | null
  travelMs: number
  reduced: boolean
}

const HINT_KEY = 'flow.swipeHintSeen'
/** 직접 민 뒤 자동 따라가기를 멈추는 시간 */
const FOLLOW_PAUSE_MS = 3000

// 다이어그램은 1000 x 600 논리 스테이지에 그리고 transform: scale로 통째로 맞춘다.
// 화면 폭과 상관없이 노드·칩·글자 비율이 같다. 좁은 화면은 최소 폭(CSS)을 두고 프레임 안에서만 가로로 민다.
export function Diagram({ diagram, flying, travelMs, reduced }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const sizer = useRef<HTMLDivElement>(null)
  const lastSwipe = useRef(0)
  const [scale, setScale] = useState(0)
  const [hint, setHint] = useState(false)

  // 사용자가 프레임을 직접 밀면 잠시 자동 따라가기를 멈춘다.
  // scroll 이벤트는 자동 스크롤에도 나므로 입력 이벤트로만 판단한다.
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const mark = () => {
      lastSwipe.current = Date.now()
    }
    const opts = { passive: true }
    el.addEventListener('pointerdown', mark, opts)
    el.addEventListener('touchstart', mark, opts)
    el.addEventListener('touchmove', mark, opts)
    el.addEventListener('wheel', mark, opts)
    return () => {
      el.removeEventListener('pointerdown', mark)
      el.removeEventListener('touchstart', mark)
      el.removeEventListener('touchmove', mark)
      el.removeEventListener('wheel', mark)
    }
  }, [])

  // 프레임이 넘칠 때 날아가는 이벤트의 출발·도착이 보이도록 프레임을 민다
  const followKey = flying?.key
  const followFrom = flying?.event.from
  const followTo = flying?.event.to
  useEffect(() => {
    const el = frame.current
    if (!el || !followKey || !scale || el.scrollWidth <= el.clientWidth) return
    if (Date.now() - lastSwipe.current < FOLLOW_PAUSE_MS) return
    const xOf = (id?: string) => {
      const n = el.querySelector<HTMLElement>(`[data-node="${CSS.escape(id ?? '')}"]`)
      return n ? n.offsetLeft * scale + (sizer.current?.offsetLeft ?? 0) : null
    }
    const a = xOf(followFrom)
    const b = xOf(followTo)
    if (a === null || b === null) return
    const margin = 48
    const view = el.clientWidth
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    if (lo - margin >= el.scrollLeft && hi + margin <= el.scrollLeft + view) return
    // 둘 다 들어가면 가운데, 아니면 도착 쪽을 보인다
    const target = hi - lo + margin * 2 <= view ? (lo + hi) / 2 : b
    el.scrollTo({ left: target - view / 2, behavior: reduced ? 'auto' : 'smooth' })
  }, [followKey, followFrom, followTo, scale, reduced])

  useLayoutEffect(() => {
    const el = sizer.current
    if (!el) return
    const measure = () => setScale(el.clientWidth / 1000)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 넘치면 처음엔 가운데에 맞추고, 밀어서 보라는 힌트를 한 번만 보인다
  useEffect(() => {
    const el = frame.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    let seen = false
    try {
      seen = sessionStorage.getItem(HINT_KEY) === '1'
    } catch {
      // 저장소를 못 쓰면 이번 화면에서만 한 번 보인다
    }
    if (seen) return
    // 측정 뒤 다음 프레임에 띄운다 (effect 안에서 바로 setState하지 않는다)
    const raf = requestAnimationFrame(() => setHint(true))
    const hide = () => {
      setHint(false)
      try {
        sessionStorage.setItem(HINT_KEY, '1')
      } catch {
        // 무시
      }
    }
    const t = window.setTimeout(hide, 4000)
    el.addEventListener('scroll', hide, { once: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(t)
      el.removeEventListener('scroll', hide)
    }
  }, [])

  const byId = new Map(diagram.nodes.map((n) => [n.id, n]))
  const visible = diagram.nodes.filter((n) => n.status !== 'hidden')
  const ordered = [...visible.filter(isRegion), ...visible.filter((n) => !isRegion(n))]
  const edges = diagram.edges.filter((e) => {
    const a = byId.get(e.from)
    const b = byId.get(e.to)
    return !e.hidden && a && b && a.status !== 'hidden' && b.status !== 'hidden'
  })
  const from = flying && byId.get(flying.event.from)
  const to = flying && byId.get(flying.event.to)

  return (
    <div className="stage-frame" ref={frame}>
      <div className="stage-sizer" ref={sizer}>
        <div className="stage" role="img" aria-label="흐름 다이어그램" style={{ transform: `scale(${scale})`, visibility: scale ? undefined : 'hidden' }}>
          <svg className="edges" viewBox="0 0 1000 600" aria-hidden="true">
            {edges.map((e) => {
              const a = byId.get(e.from)!
              const b = byId.get(e.to)!
              const faded = a.status === 'removed' || b.status === 'removed'
              const p = anchor(a, b)
              const q = anchor(b, a)
              return <line key={e.id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`edge${e.dashed ? ' edge-dashed' : ''}${faded ? ' edge-faded' : ''}`} />
            })}
          </svg>
          {edges
            .filter((e) => e.label)
            .map((e) => {
              const a = byId.get(e.from)!
              const b = byId.get(e.to)!
              const p = anchor(a, b)
              const q = anchor(b, a)
              return (
                <span key={e.id} className="edge-label" style={{ left: (p.x + q.x) / 2, top: (p.y + q.y) / 2 }}>
                  {e.label}
                </span>
              )
            })}
          {ordered.map((n) => (
            <NodeView key={n.id} node={n} />
          ))}
          {flying && from && to && <Packet key={flying.key} event={flying.event} from={from} to={to} duration={travelMs} reduced={reduced} />}
        </div>
      </div>
      {hint && (
        <p className="swipe-hint" aria-hidden="true">
          ← 밀어서 전체 보기 →
        </p>
      )}
    </div>
  )
}
