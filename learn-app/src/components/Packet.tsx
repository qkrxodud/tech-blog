import { useLayoutEffect, useRef } from 'react'
import type { DiagramNode, FlowEvent } from '../lessons/types'
import { anchor } from './region'

/** 그려진 노드 박스(스테이지 밖으로 밀린 위치 포함)를 캔버스 단위로 읽는다 */
function box(stage: Element | null | undefined, n: DiagramNode) {
  const el = stage?.querySelector<HTMLElement>(`[data-node="${CSS.escape(n.id)}"]`)
  if (!el) return { x: n.x, y: n.y, w: 160, h: 60 }
  return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
}

const LESSON_STAGE = { w: 1000, h: 600 }
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

// 패킷 레이어는 스테이지(레슨은 1000 x 600)와 같은 크기다. translate의 %가 자기 크기 기준이라
// 캔버스 좌표를 %로 옮긴다 (transform만 움직인다).
// from === to 이면 이동 대신 노드 테두리를 감싸는 링이 퍼지고, 라벨은 노드 위 바깥에 뜬다.
interface Props {
  event: Pick<FlowEvent, 'kind' | 'label'>
  from: DiagramNode
  to: DiagramNode
  duration: number
  reduced: boolean
  stage?: { w: number; h: number }
}

export function Packet({ event, from, to, duration, reduced, stage = LESSON_STAGE }: Props) {
  const layer = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const same = from.id === to.id

  useLayoutEffect(() => {
    const l = layer.current
    const p = pill.current
    if (!l || !p) return
    const at = (p: { x: number; y: number }) => `translate(${(p.x / stage.w) * 100}%, ${(p.y / stage.h) * 100}%)`
    const a = box(l.parentElement, from)
    const b = box(l.parentElement, to)
    const anims: Animation[] = []

    if (same) {
      const r = ring.current!
      const pad = 6
      r.style.width = `${b.w + pad * 2}px`
      r.style.height = `${b.h + pad * 2}px`
      l.style.transform = at(b)
      // 라벨 배지: 링 위쪽 바깥
      p.style.transform = `translate(-50%, calc(-100% - ${b.h / 2 + pad + 6}px))`
      if (reduced) return
      anims.push(
        r.animate(
          [
            { transform: 'translate(-50%, -50%) scale(0.97)', opacity: 0 },
            { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.3 },
            { transform: 'translate(-50%, -50%) scale(1.03)', opacity: 0 },
          ],
          { duration, easing: EASE_OUT, fill: 'both' },
        ),
        p.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1 }], { duration, easing: EASE_OUT, fill: 'both' }),
      )
    } else {
      // 영역 노드는 중심 대신 테두리에서 출발·도착한다
      const pa = anchor({ ...from, ...a }, b)
      const pb = anchor({ ...to, ...b }, a)
      // 움직임 줄이기: 이동 없이 도착 노드에 바로 보인다
      l.style.transform = at(reduced ? pb : pa)
      if (reduced) return
      anims.push(
        l.animate([{ transform: at(pa) }, { transform: at(pb) }], { duration, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'both' }),
        p.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1 }], { duration, fill: 'both' }),
      )
    }
    return () => anims.forEach((x) => x.cancel())
  }, [from, to, same, duration, reduced, stage.w, stage.h])

  return (
    <div ref={layer} className={`packet-layer ev-${event.kind}`} aria-hidden="true">
      {same && <div ref={ring} className="pulse-ring" />}
      <div ref={pill} className="packet">
        <span className="packet-dot" />
        {event.label}
      </div>
    </div>
  )
}
