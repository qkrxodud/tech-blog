// 9편 컨슈머 리밸런싱 심화 — 사실은 content/kafka-rebalancing-deep-dive/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 150, y: 110, w: 170, sublabel: 'logs-0 리더' },
  { id: 'co', label: 'Broker1', kind: 'broker', x: 500, y: 110, w: 280, sublabel: 'group coordinator · Stable' },
  { id: 'b2', label: 'Broker2', kind: 'broker', x: 850, y: 110, w: 170, sublabel: 'logs-2 리더' },
  { id: 'c1', label: 'C1', kind: 'consumer', x: 200, y: 470, w: 220, sublabel: 'analyzer-group' },
  { id: 'c2', label: 'C2', kind: 'consumer', x: 500, y: 470, w: 200, sublabel: 'analyzer-group' },
  { id: 'c3', label: 'C3', kind: 'consumer', x: 800, y: 470, w: 200, sublabel: '새로 합류' },
]
type Id = 'b0' | 'co' | 'b2' | 'c1' | 'c2' | 'c3'
const EDGES = ['c1-co', 'c2-co', 'c3-co', 'c1-b0', 'c1-b2', 'c3-b2']
const GROUP = ['c1-co', 'c2-co', 'c3-co']

// 리밸런싱 전 할당: C1 logs-0·logs-2, C2 logs-1. 끝나면 C1 logs-0, C2 logs-1, C3 logs-2.
const before = {
  c1: { items: [chip('p0', 'logs-0'), chip('p2', 'logs-2')] },
  c2: { items: [chip('p1', 'logs-1')] },
  c3: { status: 'removed' as const, items: [] },
}
const after = {
  c1: { sublabel: '리더', items: [chip('p0', 'logs-0')] },
  c2: { items: [chip('p1', 'logs-1')] },
  c3: { status: 'running' as const, items: [chip('p2', 'logs-2', 'new')] },
}
const q = (...names: string[]) => names.map((nm) => chip(nm, nm, 'warn'))
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = GROUP) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-rebalancing-deep-dive',
  category: 'kafka-challenge',
  order: 9,
  title: '컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup',
  subtitle: '새 컨슈머가 합류했을 때 Eager 방식 리밸런싱이 JoinGroup과 SyncGroup으로 진행되는 흐름을 group coordinator의 상태 변화와 함께 따라갑니다.',
  nodes,
  edges: [
    { id: 'c1-co', from: 'c1', to: 'co' },
    { id: 'c2-co', from: 'c2', to: 'co' },
    { id: 'c3-co', from: 'c3', to: 'co' },
    { id: 'c1-b0', from: 'c1', to: 'b0', label: 'Fetch' },
    { id: 'c1-b2', from: 'c1', to: 'b2', label: 'Fetch' },
    { id: 'c3-b2', from: 'c3', to: 'b2', label: 'Fetch', hidden: true },
  ],
  intro: {
    problem: '리밸런싱이 일어난다는 것은 알아도, 컨슈머와 group coordinator가 어떤 요청을 주고받고 그동안 무엇을 기다리는지는 잘 보이지 않습니다.',
    why: [
      'Eager 방식 리밸런싱은 JoinGroup으로 참여할 컨슈머를 모으고, 리더 컨슈머가 파티션을 할당한 뒤, SyncGroup으로 각자 할당을 받는 순서로 진행됩니다. 이 동안 poll() 안에서 비즈니스 로직이 멈추기 때문에, 순서를 알아야 Eager의 문제점과 Cooperative의 차이가 보입니다.',
    ],
    goals: [
      'member id를 발급받고 다시 JoinGroup을 보내는 새 컨슈머',
      'Heartbeat로 리밸런싱을 알고 poll()에서 revoke 후 JoinGroup을 보내는 기존 컨슈머',
      'JoinGroup 응답과 리더 컨슈머 주도의 파티션 할당',
      '리더의 할당이 오기 전 SyncGroup이 보류되는 모습',
      '할당이 바뀐 파티션만 revoke하는 Cooperative',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '예시 상황: C1·C2가 logs 토픽을 나눠 읽는다',
      detail: [
        'analyzer-group이 logs 토픽을 subscribe하고, C1이 logs-0과 logs-2를, C2가 logs-1을 맡고 있습니다. Broker1이 group coordinator이고, Heartbeat 스레드는 coordinator로 heartbeat를, 호출 스레드는 poll() 안에서 파티션 리더로 Fetch를 보냅니다.',
      ],
      enter: enter(before, [...GROUP.filter((e) => e !== 'c3-co'), 'c1-b0', 'c1-b2']),
      events: [
        ev('1', 'c1', 'co', 'control', 'heartbeat', 'C1의 Heartbeat 스레드가 group coordinator에게 heartbeat를 보낸다', { co: { status: 'active' } }),
        ev('2', 'c1', 'b0', 'request', 'Fetch', 'C1이 poll() 안에서 logs-0의 리더인 Broker0에 Fetch를 보낸다', { b0: { status: 'leader' } }),
        ev('3', 'c1', 'b2', 'request', 'Fetch', 'C1이 logs-2의 리더인 Broker2에도 Fetch를 보낸다', { b2: { status: 'leader' } }),
        ev('4', 'c2', 'co', 'request', 'Fetch', 'C2가 logs-1의 리더인 Broker1에서 레코드를 읽어 온다', { c2: { status: 'running' } }),
      ],
    },
    {
      id: 's2',
      title: '새 컨슈머 C3가 member id를 받아 다시 JoinGroup을 보낸다',
      detail: [
        'C3는 member id가 없어 1차 JoinGroup에 `MEMBER_ID_REQUIRED` 에러와 새 member id를 받습니다. 새 member id를 담아 2차 JoinGroup을 보내면 coordinator는 그룹을 PreparingRebalance로 바꾸고, 요청에 바로 응답하지 않고 대기 큐에 넣습니다.',
      ],
      enter: enter({ ...before, c3: { status: 'active', items: [] } }),
      events: [
        ev('1', 'c3', 'co', 'request', '1차 JoinGroup', 'C3가 member id 없이 JoinGroup을 보낸다', { co: { status: 'active' } }),
        ev('2', 'co', 'c3', 'error', 'MEMBER_ID_REQUIRED', 'coordinator가 에러와 함께 새 member id를 돌려준다', { c3: { items: [chip('id', '새 member id', 'new')] } }),
        ev('3', 'c3', 'co', 'request', '2차 JoinGroup', 'C3가 새 member id를 담아 다시 JoinGroup을 보낸다'),
        ev('4', 'co', 'co', 'control', 'PreparingRebalance', 'coordinator가 그룹을 Stable에서 PreparingRebalance로 바꾼다', { co: { sublabel: 'group coordinator · PreparingRebalance' } }),
        ev('5', 'co', 'co', 'control', '대기 큐', 'coordinator가 C3의 요청을 대기 큐에 넣고 응답을 보류한다', { co: { items: q('C3_join') } }),
      ],
    },
    {
      id: 's3',
      title: 'C1은 Heartbeat로 알고, 다음 poll()에서 revoke 후 JoinGroup',
      detail: [
        'C1의 Heartbeat 스레드는 응답으로 `REBALANCE_IN_PROGRESS`를 받습니다. C1은 비즈니스 로직을 다 처리하고 poll()을 다시 호출했을 때 리밸런싱을 인지하고, 할당받았던 모든 partition을 revoke한 뒤 member id를 담아 JoinGroup을 보냅니다.',
      ],
      enter: enter({ ...before, c3: { status: 'active' }, co: { status: 'active', sublabel: 'group coordinator · PreparingRebalance', items: q('C3_join') } }),
      events: [
        ev('1', 'c1', 'co', 'control', 'Heartbeat', 'C1의 Heartbeat 스레드가 Heartbeat 요청을 보낸다', { c1: { status: 'running' } }),
        ev('2', 'co', 'c1', 'error', 'REBALANCE_IN_PROGRESS', 'coordinator가 응답에 REBALANCE_IN_PROGRESS 에러를 담는다'),
        ev('3', 'c1', 'c1', 'control', 'revoke', 'C1이 다음 poll()에서 logs-0과 logs-2를 모두 revoke한다', { c1: { status: 'active', items: [chip('p0', 'logs-0', 'expired'), chip('p2', 'logs-2', 'expired')] } }),
        ev('4', 'c1', 'co', 'request', 'JoinGroup', 'C1이 member id를 담아 JoinGroup을 보낸다', { c1: { items: [] }, co: { items: q('C3_join', 'C1_join') } }),
      ],
      note: '이때 `ConsumerRebalanceListener.onPartitionsRevoked()` 콜백이 호출됩니다. Cooperative 방식은 revoke가 다르게 동작합니다.',
    },
    {
      id: 's4',
      title: 'coordinator는 기존 멤버의 JoinGroup을 최대 max.poll.interval.ms 기다린다',
      detail: [
        '기다리는 시간은 `rebalanceTimeoutMs`로 관리되고 이 값은 `max.poll.interval.ms`로 세팅됩니다. 기다리는 대상은 기존 consumer들이고, 기다리는 동안 합류한 신규 컨슈머도 이번 리밸런싱에 포함됩니다.',
      ],
      enter: enter({ ...before, c1: { status: 'active', items: [] }, c3: { status: 'active' }, co: { status: 'active', sublabel: 'group coordinator · PreparingRebalance', items: q('C3_join', 'C1_join') } }),
      events: [
        ev('1', 'co', 'c2', 'error', 'RIP', 'C2도 Heartbeat 응답으로 REBALANCE_IN_PROGRESS를 받는다', { c2: { status: 'running' } }),
        ev('2', 'c2', 'c2', 'control', 'revoke', 'C2가 비즈니스 로직을 마친 뒤 poll()에서 logs-1을 revoke한다', { c2: { status: 'active', items: [chip('p1', 'logs-1', 'expired')] } }),
        ev('3', 'c2', 'co', 'request', 'JoinGroup', 'C2가 JoinGroup을 보내 기존 멤버의 요청이 모두 모인다', { c2: { items: [] }, co: { items: q('C3_join', 'C1_join', 'C2_join') } }),
      ],
      note: 'consumer들의 `max.poll.interval.ms`가 다르면 가장 큰 값만큼 기다립니다.',
    },
    {
      id: 's5',
      title: 'JoinGroup 응답: 리더 C1만 모든 consumer 정보를 받는다',
      detail: [
        '요청이 다 모이거나 rebalance timeout이 지나면 그룹은 CompletingRebalance가 되고 대기 큐에 응답이 나갑니다. 모두 generation id, protocol, leader의 member id, 자신의 member id를 받고, 리더는 그룹 내 모든 consumer 정보를 더 받습니다.',
      ],
      enter: enter({ ...before, c1: { status: 'active', items: [] }, c2: { status: 'active', items: [] }, c3: { status: 'active' }, co: { status: 'active', sublabel: 'group coordinator · PreparingRebalance', items: q('C3_join', 'C1_join', 'C2_join') } }),
      events: [
        ev('1', 'co', 'co', 'control', 'CompletingRebalance', 'coordinator가 그룹을 CompletingRebalance로 바꾼다', { co: { sublabel: 'group coordinator · CompletingRebalance', items: [] } }),
        ev('2', 'co', 'c1', 'response', '응답 + 모든 멤버', '리더인 C1이 C1·C2·C3의 member id와 metadata까지 받는다', { c1: { label: 'C1 (리더)', items: [chip('m', '모든 consumer 정보', 'new')] } }),
        ev('3', 'co', 'c3', 'response', 'JoinGroup 응답', 'C3가 공통 항목만 담긴 응답을 받는다'),
        ev('4', 'co', 'c2', 'response', 'JoinGroup 응답', 'C2도 공통 항목만 담긴 응답을 받는다'),
      ],
      note: '기존 리더가 이번에도 참여하면 그 리더를 유지하고, 최초 리밸런싱이거나 리더가 이탈했으면 JoinGroup 선착순으로 정합니다.',
    },
    {
      id: 's6',
      title: '리더가 할당하고, SyncGroup으로 각자 파티션을 받는다',
      detail: [
        '리더는 JoinGroup 응답의 protocol 방식으로 파티션을 할당해 SyncGroup에 담아 보냅니다. coordinator는 이를 `__consumer_offsets`에 영속화하고 Stable로 바꿉니다. 리더보다 먼저 온 SyncGroup은 그때까지 보류됩니다.',
      ],
      enter: enter({ c1: { label: 'C1 (리더)', status: 'active' }, c2: { status: 'active' }, c3: { status: 'active' }, co: { status: 'active', sublabel: 'group coordinator · CompletingRebalance' } }),
      events: [
        ev('1', 'c3', 'co', 'request', 'SyncGroup', 'C3의 SyncGroup이 리더보다 먼저 도착해 응답이 보류된다', { co: { items: q('C3_sync') } }),
        ev('2', 'c1', 'co', 'request', 'SyncGroup + 할당', '리더 C1이 결정한 할당을 SyncGroup에 담아 보낸다'),
        ev('3', 'co', 'co', 'control', 'Stable', 'coordinator가 할당을 영속화하고 그룹을 Stable로 바꾼다', { co: { sublabel: 'group coordinator · Stable', items: [] } }),
        ev('4', 'co', 'c3', 'response', 'logs-2', 'coordinator가 보류했던 C3에게 logs-2를 응답한다', { c3: { items: [chip('p2', 'logs-2', 'new')] } }),
        ev('5', 'c2', 'co', 'request', 'SyncGroup', '뒤에 온 C2의 SyncGroup은 기다리지 않는다'),
        ev('6', 'co', 'c2', 'response', 'logs-1', 'coordinator가 C2에게 logs-1을 바로 응답하고 C1도 logs-0을 받는다', { c2: { items: [chip('p1', 'logs-1', 'new')] }, c1: { items: [chip('p0', 'logs-0', 'new')] } }),
      ],
      note: 'SyncGroup은 CompletingRebalance 시작부터 최대 `max.poll.interval.ms` 기다리고, timeout이 나면 리밸런싱이 다시 발생합니다.',
    },
    {
      id: 's7',
      title: 'SyncGroup 응답 처리: 콜백, OffsetFetch, Fetch',
      detail: [
        'SyncGroup 응답을 받은 consumer는 `ConsumerRebalanceListener.onPartitionsAssigned()` 콜백을 호출하고, coordinator로 OffsetFetch를 보내 commit된 offset을 알아낸 뒤, 파티션 리더가 있는 브로커에서 그 offset부터 레코드를 fetch합니다.',
      ],
      enter: enter({ ...after, co: { sublabel: 'group coordinator · Stable' } }, [...GROUP, 'c3-b2']),
      events: [
        ev('1', 'c3', 'c3', 'control', 'onPartitionsAssigned()', 'C3가 onPartitionsAssigned() 콜백을 호출한다', { c3: { status: 'active' } }),
        ev('2', 'c3', 'co', 'request', 'OffsetFetch', 'C3가 group coordinator에게 logs-2의 commit된 offset을 묻는다', { co: { status: 'active' } }),
        ev('3', 'c3', 'b2', 'request', 'Fetch', 'C3가 logs-2의 리더인 Broker2에서 commit된 offset부터 레코드를 읽는다', { b2: { status: 'leader' } }),
        ev('4', 'c3', 'c3', 'data', '비즈니스 로직', 'C3가 읽어 온 레코드로 비즈니스 로직을 처리한다', { c3: { status: 'running', items: [chip('p2', 'logs-2', 'committed')] } }),
      ],
      note: 'Eager는 JoinGroup부터 Fetch까지 모든 컨슈머의 비즈니스 로직이 멈추고, 할당이 그대로인 파티션도 revoke 후 다시 읽습니다.',
    },
    {
      id: 's8',
      title: 'Cooperative: 할당이 바뀐 파티션만 revoke한다',
      detail: [
        'Cooperative는 JoinGroup/SyncGroup을 두 번 합니다. 첫 번째 SyncGroup 응답에는 이동할 파티션을 빼고 내려주고, 컨슈머는 기존 할당에서 빠진 것만 revoke합니다. 나머지는 계속 컨슘하고, 두 번째 SyncGroup에서 이동한 파티션이 할당됩니다.',
      ],
      enter: enter({ ...before, c3: { status: 'active', items: [] }, co: { sublabel: 'group coordinator · Cooperative' } }, [...GROUP, 'c1-b0']),
      events: [
        ev('1', 'co', 'c1', 'response', '1차 SyncGroup', 'C1이 logs-2가 빠진 할당을 받는다', { co: { status: 'active' } }),
        ev('2', 'c1', 'c1', 'control', 'logs-2만 revoke', 'C1이 기존 할당에서 빠진 logs-2만 revoke한다', { c1: { status: 'active', items: [chip('p0', 'logs-0'), chip('p2', 'logs-2', 'expired')] } }),
        ev('3', 'c1', 'b0', 'request', 'Fetch', 'C1이 할당이 그대로인 logs-0은 계속 컨슘한다', { c1: { status: 'running', items: [chip('p0', 'logs-0')] }, c2: { status: 'running' } }),
        ev('4', 'co', 'c3', 'response', '2차 SyncGroup', 'C3가 두 번째 SyncGroup 응답으로 logs-2를 받는다', { c3: { status: 'running', items: [chip('p2', 'logs-2', 'new')] } }),
      ],
      note: '리밸런싱 동안 비즈니스 로직이 멈추는 문제와 한 컨슈머가 늦으면 모두 기다리는 문제는 Cooperative에도 남아 있고, `group.protocol=consumer`로 해결합니다.',
    },
  ],
  summary: {
    points: [
      '새 컨슈머는 member id를 발급받아 다시 JoinGroup을 보내고, coordinator는 그룹을 PreparingRebalance로 바꿔 요청을 대기 큐에 모읍니다.',
      '기존 컨슈머는 Heartbeat로 리밸런싱을 알고, 다음 poll()에서 모든 파티션을 revoke한 뒤 JoinGroup을 보냅니다. coordinator는 최대 max.poll.interval.ms 기다립니다.',
      'JoinGroup 응답에서 리더만 모든 consumer 정보를 받고, 리더가 protocol 방식으로 파티션을 할당합니다.',
      '리더의 SyncGroup 할당이 __consumer_offsets에 영속화되면 Stable이 되고, 각 컨슈머는 OffsetFetch와 Fetch로 다시 읽기 시작합니다.',
      'Eager는 모든 파티션을 revoke하고, Cooperative는 2-phase로 할당이 바뀐 파티션만 revoke합니다.',
    ],
  },
}

export default lesson
