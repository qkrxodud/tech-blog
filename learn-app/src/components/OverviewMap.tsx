import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DiagramNode, EventKind } from '../lessons/types'
import type { Overview, OverviewFlow } from '../overview/types'
import { NodeView } from './NodeView'
import { Packet } from './Packet'

interface Props {
  data: Overview
  flow: OverviewFlow | null
  hop: number
  flying: boolean
  travelMs: number
  selectedId: string | null
  onSelect: (id: string) => void
  /** true면 지도 전체를 프레임 폭에 맞춘다. false면 확대해서 프레임 안에서 민다. */
  fit: boolean
  reduced: boolean
}

const FLOW_KIND: Record<string, EventKind> = { deploy: 'data', request: 'request', event: 'message', scale: 'control', failure: 'error', config: 'data', rollback: 'control' }
/** 이보다 작게 그려지면 보조 라벨은 읽을 수 없으니 숨긴다 */
const SUBLABEL_MIN_SCALE = 0.6

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

// 전체 지도. 레슨 다이어그램처럼 논리 캔버스(data.width x data.height)에 그리고 scale로 맞춘다.
export function OverviewMap({ data, flow, hop, flying, travelMs, selectedId, onSelect, fit, reduced }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const sizer = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const stage = { w: data.width, h: data.height }

  useLayoutEffect(() => {
    const el = sizer.current
    if (!el) return
    const measure = () => setScale(el.clientWidth / data.width)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [data.width])

  const current = flow && hop >= 0 ? flow.hops[hop] : null

  // 확대 상태에서 고른 노드나 지금 hop이 프레임 밖이면 그쪽으로 민다
  const focusIds = current ? [current.from, current.to] : selectedId ? [selectedId] : []
  const focusKey = focusIds.join('>')
  useEffect(() => {
    const el = frame.current
    if (!el) return
    // 맞춤 상태는 늘 전체가 보여야 한다. 확대 중에 밀어 둔 위치나 측정 중 생긴 스크롤을 지운다.
    if (fit) {
      el.scrollTo(0, 0)
      return
    }
    if (!scale || !focusKey) return
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return
    const pts = focusKey.split('>').map((id) => data.nodes.find((n) => n.id === id)).filter((n) => n !== undefined)
    if (pts.length === 0) return
    const xs = pts.map((n) => n.x * scale)
    const ys = pts.map((n) => n.y * scale)
    const margin = 80
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const inView = x0 - margin >= el.scrollLeft && x1 + margin <= el.scrollLeft + el.clientWidth && y0 - margin >= el.scrollTop && y1 + margin <= el.scrollTop + el.clientHeight
    if (inView) return
    el.scrollTo({ left: (x0 + x1) / 2 - el.clientWidth / 2, top: (y0 + y1) / 2 - el.clientHeight / 2, behavior: reduced ? 'auto' : 'smooth' })
  }, [focusKey, scale, fit, reduced, data.nodes])

  const onPath = new Set<string>()
  const pathPairs = new Set<string>()
  for (const h of flow?.hops ?? []) {
    onPath.add(h.from)
    onPath.add(h.to)
    pathPairs.add(pairKey(h.from, h.to))
  }
  const currentPair = current ? pairKey(current.from, current.to) : null
  const byId = new Map(data.nodes.map((n) => [n.id, n]))

  // NodeView·Packet이 같은 객체를 받아야 다시 그릴 때 패킷 애니메이션이 처음부터 돌지 않는다
  const diagramNodes = useMemo(() => {
    const m = new Map<string, DiagramNode>()
    for (const n of data.nodes) {
      const active = current && (current.from === n.id || current.to === n.id)
      m.set(n.id, { id: n.id, label: n.label, kind: n.kind, x: n.x, y: n.y, w: n.w, sublabel: n.sublabel, status: active ? 'active' : 'idle' })
    }
    return m
  }, [data.nodes, current])
  const from = current ? diagramNodes.get(current.from) : undefined
  const to = current ? diagramNodes.get(current.to) : undefined

  return (
    <div className={`ov-frame${fit ? ' is-fit' : ''}`} ref={frame}>
      <div className="ov-sizer" ref={sizer} style={{ aspectRatio: `${data.width} / ${data.height}`, ["--ov-ratio" as string]: data.width / data.height }}>
        <div
          className={`ov-stage${scale < SUBLABEL_MIN_SCALE ? ' is-small' : ''}${flow ? ' has-flow' : ''}`}
          style={{ width: data.width, height: data.height, transform: `scale(${scale})`, visibility: scale ? undefined : 'hidden' }}
        >
          {data.zones.map((z) => (
            <div key={z.id} className="ov-zone" style={{ left: z.x, top: z.y, width: z.w, height: z.h }}>
              <span className="ov-zone-label">{z.label}</span>
            </div>
          ))}
          <svg className="edges" viewBox={`0 0 ${data.width} ${data.height}`} aria-hidden="true">
            {data.edges.map((e) => {
              const a = byId.get(e.from)!
              const b = byId.get(e.to)!
              const key = pairKey(e.from, e.to)
              const state = !flow ? '' : key === currentPair ? ' edge-current' : pathPairs.has(key) ? ' edge-on' : ' edge-dim'
              return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`edge${e.dashed ? ' edge-dashed' : ''}${state}`} />
            })}
          </svg>
          {data.edges
            .filter((e) => e.label)
            .map((e) => {
              const a = byId.get(e.from)!
              const b = byId.get(e.to)!
              const dim = flow && !pathPairs.has(pairKey(e.from, e.to))
              return (
                <span key={e.id} className={`edge-label${dim ? ' is-dimmed' : ''}`} style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }} aria-hidden="true">
                  {e.label}
                </span>
              )
            })}
          {data.nodes.map((n) => (
            <NodeView
              key={n.id}
              node={diagramNodes.get(n.id)!}
              stage={stage}
              select={{ selected: n.id === selectedId, dimmed: !!flow && !onPath.has(n.id), onSelect: () => onSelect(n.id) }}
            />
          ))}
          {flying && current && from && to && (
            <Packet key={`${flow!.id}-${hop}`} event={{ kind: FLOW_KIND[flow!.id] ?? 'data', label: current.label }} from={from} to={to} duration={travelMs} reduced={reduced} stage={stage} />
          )}
        </div>
      </div>
    </div>
  )
}
