import { useEffect, useRef, useState } from 'react'
import overview from '../overview/data'
import type { OverviewNode } from '../overview/types'
import type { Category } from '../lessons/types'
import { findLesson, lessons } from '../lessons'
import { lessonHref, overviewHref } from '../engine/useHashRoute'
import { useFlowPlayer } from '../engine/useFlowPlayer'
import { useReducedMotion } from '../engine/useReducedMotion'
import { Icon, KindIcon } from './icons'
import { NODE_KIND_LABEL } from './labels'
import { OverviewMap } from './OverviewMap'

// 레슨 카테고리마다 먼저 고를 노드. 도커는 이미지가 실제로 도는 클러스터의 파드다.
const PREFERRED: Record<Category, (n: OverviewNode) => boolean> = {
  // 흐름 상세 레슨은 노드 대신 흐름을 고른다 (readParams)
  flows: () => false,
  lab: (n) => n.zone === 'cluster',
  'docker-lab': (n) => n.zone === 'cluster' && n.kind === 'pod',
  'kafka-lab': (n) => n.zone === 'stream',
  'nginx-lab': (n) => n.zone === 'edge',
  'cicd-lab': (n) => n.zone === 'dev',
  kafka: (n) => n.zone === 'stream',
  k8s: (n) => n.zone === 'cluster',
  nginx: (n) => n.zone === 'edge',
  cicd: (n) => n.zone === 'dev',
  docker: (n) => n.zone === 'cluster' && n.kind === 'pod',
}

/**
 * 레슨에서 "전체 지도에서 보기"로 왔을 때 고를 노드.
 * 레슨이 여러 노드에 붙어 있으면 레슨 카테고리와 맞는 영역의 노드를 먼저 고르고,
 * 그래도 여럿이면 lessons 배열에서 그 레슨이 더 앞에 있는 노드를 고른다.
 */
function nodeForLesson(lessonId: string) {
  const all = overview.nodes.filter((n) => n.lessons.includes(lessonId))
  const category = findLesson(lessonId)?.category
  const preferred = category ? all.filter(PREFERRED[category]) : []
  const pool = preferred.length > 0 ? preferred : all
  const rank = (n: OverviewNode) => n.lessons.indexOf(lessonId)
  return pool.reduce<OverviewNode | null>((best, n) => (!best || rank(n) < rank(best) ? n : best), null)?.id ?? null
}

function readParams(query: string) {
  const p = new URLSearchParams(query)
  const node = p.get('node')
  const lesson = p.get('lesson')
  const flow = p.get('flow')
  // 흐름 상세 레슨에서 왔으면 그 레슨의 흐름을 고른다
  const lessonFlow = lesson ? findLesson(lesson)?.overviewFlow : undefined
  const flowId = flow ?? lessonFlow ?? null
  return {
    node: node && overview.nodes.some((n) => n.id === node) ? node : lesson && !lessonFlow ? nodeForLesson(lesson) : null,
    flow: flowId && overview.flows.some((f) => f.id === flowId) ? flowId : null,
  }
}

// 주소는 지금 고른 노드와 흐름을 담는다. hashchange를 일으키지 않게 replaceState로만 바꾼다.
function writeParams(node: string | null, flow: string | null) {
  try {
    history.replaceState(null, '', overviewHref({ node, flow }))
  } catch {
    // 주소를 못 바꿔도 화면은 그대로 동작한다
  }
}

const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches

export default function OverviewPage({ query, onOpenToc }: { query: string; onOpenToc: () => void }) {
  const initial = readParams(query)
  const [selectedId, setSelectedId] = useState<string | null>(initial.node)
  const [flowId, setFlowId] = useState<string | null>(initial.flow)
  // 좁은 화면은 확대해서 시작한다. 맞추면 글자가 너무 작아진다.
  const [fit, setFit] = useState(() => !narrow())
  const reduced = useReducedMotion()
  const segRef = useRef<HTMLDivElement>(null)

  // 좁은 화면에서 흐름 칩은 가로로 민다. 고른 칩이 가려져 있으면 칩 줄 안에서만 보이게 옮긴다.
  useEffect(() => {
    const bar = segRef.current
    const chip = bar?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!bar || !chip) return
    const left = chip.offsetLeft - bar.offsetLeft
    if (left < bar.scrollLeft) bar.scrollLeft = left - 8
    else if (left + chip.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left + chip.offsetWidth - bar.clientWidth + 8
  }, [flowId])
  const flow = overview.flows.find((f) => f.id === flowId) ?? null
  const player = useFlowPlayer(flow?.hops.length ?? 0)
  const { hop, playing, flying } = player.state
  const current = flow && hop >= 0 ? flow.hops[hop] : null
  // 흐름 ↔ 흐름 상세 레슨은 레슨의 overviewFlow로 잇는다
  const flowLesson = flow ? lessons.find((l) => l.overviewFlow === flow.id) : undefined
  const selected = overview.nodes.find((n) => n.id === selectedId) ?? null
  const nameOf = (id: string) => overview.nodes.find((n) => n.id === id)?.label ?? id

  const chooseFlow = (id: string | null) => {
    setFlowId(id)
    player.reset()
    writeParams(selectedId, id)
  }
  const select = (id: string) => {
    const next = id === selectedId ? null : id
    setSelectedId(next)
    writeParams(next, flowId)
  }

  return (
    <div className="player overview">
      <header className="lesson-head">
        <button type="button" className="btn btn-icon toc-toggle" onClick={onOpenToc} aria-label="목차 열기">
          <Icon name="menu" />
        </button>
        <div className="lesson-head-text">
          <p className="eyebrow">전체 지도</p>
          <h1 className="lesson-title">한 서비스로 보는 전체 흐름</h1>
          <p className="lesson-sub">도커, 카프카, 쿠버네티스, Nginx, CI/CD가 주문 서비스 하나에서 어떻게 이어지는지 한 장으로 본다. 노드를 누르면 관련 레슨으로 갈 수 있다.</p>
        </div>
      </header>

      <section className="panel main" aria-label="전체 지도">
        <div className="ov-toolbar">
          <div className="segmented" role="group" aria-label="흐름 고르기" ref={segRef}>
            <button type="button" className="seg" aria-pressed={flowId === null} onClick={() => chooseFlow(null)}>
              전체 보기
            </button>
            {overview.flows.map((f) => (
              <button key={f.id} type="button" className="seg" aria-pressed={flowId === f.id} onClick={() => chooseFlow(f.id)}>
                {f.short ?? f.title}
              </button>
            ))}
          </div>
          <button type="button" className="btn ov-zoom" onClick={() => setFit((v) => !v)} aria-pressed={fit}>
            {fit ? '확대해서 보기' : '전체 맞추기'}
          </button>
        </div>
        <div className="stage-wrap">
          <OverviewMap
            data={overview}
            flow={flow}
            hop={hop}
            flying={flying}
            travelMs={player.travelMs}
            selectedId={selectedId}
            onSelect={select}
            fit={fit}
            reduced={reduced}
          />
        </div>
        {flow ? (
          <div className="controls ov-controls">
            <div className="transport">
              <button type="button" className="btn btn-icon" onClick={player.prev} disabled={hop <= 0} aria-label="이전 hop">
                <Icon name="prev" />
              </button>
              <button type="button" className="btn btn-primary btn-play" onClick={player.toggle}>
                <Icon name={playing ? 'pause' : 'play'} />
                <span>{playing ? '일시정지' : hop >= flow.hops.length - 1 ? '다시 재생' : hop < 0 ? '재생' : '이어서'}</span>
              </button>
              <button type="button" className="btn btn-icon" onClick={player.next} disabled={hop >= flow.hops.length - 1} aria-label="다음 hop">
                <Icon name="next" />
              </button>
            </div>
            {flowLesson && (
              <a className="btn ov-deep" href={lessonHref(flowLesson.id)}>
                <span>이 흐름 자세히 보기</span>
                <Icon name="arrow" />
              </a>
            )}
            <p className="ov-caption" aria-live="polite">
              {current ? (
                <>
                  <span className="ov-caption-step">
                    {hop + 1}/{flow.hops.length} · {nameOf(current.from)}
                    {current.from !== current.to && ` → ${nameOf(current.to)}`}
                  </span>
                  {current.description}
                </>
              ) : (
                flow.description
              )}
            </p>
          </div>
        ) : (
          <p className="ov-hint">흐름을 고르면 그 경로만 강조되고, 재생하면 패킷이 hop마다 이동한다.</p>
        )}
      </section>

      <aside className="panel details" aria-labelledby="details-title">
        <div className="panel-head">
          <h2 className="eyebrow" id="details-title">
            노드 상세
          </h2>
        </div>
        <div className="details-body">
          {selected ? (
            <>
              <p className="ov-kind">
                <KindIcon kind={selected.kind} />
                {NODE_KIND_LABEL[selected.kind]} · {overview.zones.find((z) => z.id === selected.zone)?.label}
              </p>
              <h3 className="details-title">{selected.label}</h3>
              <p className="prose">{selected.summary}</p>
              <h4 className="eyebrow ov-lessons-title">관련 레슨</h4>
              <ul className="ov-lessons">
                {selected.lessons.map((id) => {
                  const l = findLesson(id)
                  return (
                    <li key={id}>
                      <a href={lessonHref(id)}>
                        <span>{l?.title ?? id}</span>
                        <Icon name="arrow" />
                      </a>
                    </li>
                  )
                })}
              </ul>
            </>
          ) : (
            <p className="prose ov-empty">지도에서 노드를 누르거나 Tab으로 옮겨 Enter를 누르면 한 줄 설명과 관련 레슨이 여기에 나온다.</p>
          )}
        </div>
      </aside>

      <section className="panel events" aria-labelledby="hops-title">
        <div className="panel-head">
          <h2 className="eyebrow" id="hops-title">
            {flow ? `${flow.title} 단계` : '흐름 3개'}
          </h2>
        </div>
        {flow ? (
          <ol className="ov-hops">
            {flow.hops.map((h, i) => (
              <li key={i}>
                <button type="button" className={`ov-hop${i === hop ? ' is-current' : ''}${i < hop ? ' is-past' : ''}`} onClick={() => player.seek(i)} aria-current={i === hop ? 'step' : undefined}>
                  <span className="ov-hop-num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="ov-hop-route">
                    {nameOf(h.from)}
                    {h.from !== h.to && ` → ${nameOf(h.to)}`}
                  </span>
                  <span className="ov-hop-label">{h.label}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <ul className="ov-flows">
            {overview.flows.map((f) => (
              <li key={f.id}>
                <button type="button" className="ov-flow" onClick={() => chooseFlow(f.id)}>
                  <span className="ov-flow-title">{f.title}</span>
                  <span className="ov-flow-desc">{f.description}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
