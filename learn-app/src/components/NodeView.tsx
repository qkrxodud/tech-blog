import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { DiagramNode } from '../lessons/types'
import { ChipList } from './ChipList'
import { isRegion } from './region'
import { KindIcon } from './icons'
import { NODE_KIND_LABEL, STATUS_BADGE } from './labels'

const DEFAULT_W = 160
const LESSON_STAGE = { w: 1000, h: 600 }
const MARGIN = 6
/** 이보다 좁은 노드는 상태 배지를 글자 대신 색 점으로 줄인다. 보조 라벨 줄 폭을 지키기 위해서다. */
const COMPACT_W = 180

/** 노드 박스가 스테이지 안에 들어오도록 중심 좌표를 민다. 칩이 많아 커진 노드가 잘리지 않게 한다. */
function clampCenter(c: number, half: number, size: number) {
  if (half * 2 + MARGIN * 2 >= size) return size / 2
  return Math.min(size - half - MARGIN, Math.max(half + MARGIN, c))
}

interface Props {
  node: DiagramNode
  /** 캔버스 크기. 레슨은 1000 x 600, 전체 지도는 더 크다. */
  stage?: { w: number; h: number }
  /** 전체 지도처럼 노드를 눌러 고르는 화면에서만 준다 */
  select?: { selected: boolean; dimmed: boolean; onSelect: () => void }
}

export function NodeView({ node, stage = LESSON_STAGE, select }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: node.x, y: node.y })
  const status = node.status ?? 'idle'
  const region = isRegion(node)
  const badge = STATUS_BADGE[status]
  const compact = (node.w ?? DEFAULT_W) < COMPACT_W

  // offsetWidth/Height는 transform(scale) 이전 크기라 캔버스 단위 그대로다
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const x = clampCenter(node.x, el.offsetWidth / 2, stage.w)
    const y = clampCenter(node.y, el.offsetHeight / 2, stage.h)
    setPos((p) => (p.x === x && p.y === y ? p : { x, y }))
  }, [node, stage.w, stage.h])

  const style: CSSProperties = {
    left: pos.x,
    top: pos.y,
    width: node.w ?? DEFAULT_W,
    [region ? 'height' : 'minHeight']: node.h,
  }
  return (
    <div
      ref={ref}
      className={`node kind-${node.kind} status-${status}${region ? ' region' : ''}${select ? ' selectable' : ''}${select?.selected ? ' is-selected' : ''}${select?.dimmed ? ' is-dimmed' : ''}`}
      style={style}
      data-node={node.id}
      aria-label={`${NODE_KIND_LABEL[node.kind] ?? ''} ${node.label}${badge ? `, ${badge}` : ''}`}
      {...(select && {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': select.selected,
        onClick: select.onSelect,
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          select.onSelect()
        },
      })}
    >
      <div className="node-head">
        <KindIcon kind={node.kind} />
        <span className="node-label">{node.label}</span>
      </div>
      {/* 상태 배지는 라벨 줄 폭을 먹지 않게 보조 라벨 줄에 둔다 */}
      {(node.sublabel || badge) && (
        <div className="node-meta">
          {node.sublabel && <span className="node-sub">{node.sublabel}</span>}
          {badge &&
            (compact ? (
              <span className={`badge-dot badge-${status}`} title={badge} role="img" aria-label={badge} />
            ) : (
              <span className={`badge badge-${status}`}>{badge}</span>
            ))}
        </div>
      )}
      {node.items && node.items.length > 0 && <ChipList items={node.items} partition={node.kind === 'partition'} />}
    </div>
  )
}
