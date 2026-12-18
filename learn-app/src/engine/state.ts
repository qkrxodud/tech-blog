import type { DiagramEdge, DiagramNode, EdgePatch, Lesson, NodePatch, Step } from '../lessons/types'

// 재생 위치는 (단계 번호, 그 단계에서 도착을 마친 이벤트 수)로 나타낸다.
// 다이어그램 상태는 이 위치만으로 처음부터 다시 계산한다. 이전/다음/진행 바 이동이
// 재생 경로와 상관없이 늘 같은 화면을 보이게 하려는 것이다.
export interface Position {
  step: number
  done: number
}

export interface DiagramState {
  nodes: DiagramNode[]
  edges: DiagramEdge[]
}

type Patch = { nodes?: Record<string, NodePatch>; edges?: Record<string, EdgePatch> }

function applyPatch(nodes: Map<string, DiagramNode>, edges: Map<string, DiagramEdge>, patch?: Patch) {
  if (!patch) return
  for (const [id, p] of Object.entries(patch.nodes ?? {})) {
    const n = nodes.get(id)
    if (n) nodes.set(id, { ...n, ...definedOnly(p) })
  }
  for (const [id, p] of Object.entries(patch.edges ?? {})) {
    const e = edges.get(id)
    if (e) edges.set(id, { ...e, ...definedOnly(p) })
  }
}

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
}

export function computeDiagram(lesson: Lesson, pos: Position): DiagramState {
  const nodes = new Map(lesson.nodes.map((n) => [n.id, n]))
  const edges = new Map(lesson.edges.map((e) => [e.id, e]))
  lesson.steps.forEach((s, i) => {
    if (i > pos.step) return
    applyPatch(nodes, edges, s.enter)
    const upto = i < pos.step ? s.events.length : pos.done
    s.events.slice(0, upto).forEach((ev) => applyPatch(nodes, edges, ev.apply))
  })
  return { nodes: [...nodes.values()], edges: [...edges.values()] }
}

export function totalEvents(lesson: Lesson): number {
  return lesson.steps.reduce((sum, s) => sum + s.events.length, 0)
}

/** 레슨 전체에서 지금까지 도착한 이벤트 수 */
export function globalIndex(lesson: Lesson, pos: Position): number {
  return lesson.steps.slice(0, pos.step).reduce((sum, s) => sum + s.events.length, 0) + pos.done
}

/** 전체 이벤트 수 기준 위치를 단계 위치로 바꾼다. 단계 경계는 다음 단계의 시작으로 본다. */
export function positionAt(lesson: Lesson, g: number): Position {
  let rest = Math.max(0, g)
  for (let i = 0; i < lesson.steps.length; i++) {
    const n = lesson.steps[i].events.length
    if (rest < n || i === lesson.steps.length - 1) return { step: i, done: Math.min(rest, n) }
    rest -= n
  }
  return { step: 0, done: 0 }
}

export function stepAt(lesson: Lesson, pos: Position): Step {
  return lesson.steps[pos.step]
}

/**
 * 단계의 각 이벤트가 일어나는 시점(단계 enter 적용, 그 이벤트 앞까지 apply 누적)의
 * 출발·도착 노드 이름. 레슨이 노드 label을 바꿔도 이벤트 흐름 표가 그때의 이름을 보이게 한다.
 */
export function eventEndpointLabels(lesson: Lesson, step: number): { from: string; to: string }[] {
  const nodes = new Map(computeDiagram(lesson, { step, done: 0 }).nodes.map((n) => [n.id, n]))
  const edges = new Map<string, DiagramEdge>()
  return lesson.steps[step].events.map((ev) => {
    const at = { from: nodes.get(ev.from)?.label ?? ev.from, to: nodes.get(ev.to)?.label ?? ev.to }
    applyPatch(nodes, edges, { nodes: ev.apply?.nodes })
    return at
  })
}
