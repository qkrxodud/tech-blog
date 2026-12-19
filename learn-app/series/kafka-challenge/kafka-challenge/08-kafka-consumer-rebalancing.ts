// 8편 컨슈머 리밸런싱 — 사실은 content/kafka-consumer-rebalancing/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
const offsets = (count: number, tone: NodeItem['tone'] = 'default') => Array.from({ length: count }, (_, i) => chip(`o${i}`, String(i), tone))

const nodes: DiagramNode[] = [
  { id: 'coord', label: 'Broker1', kind: 'broker', x: 500, y: 90, w: 240, sublabel: 'group coordinator' },
  { id: 'p0', label: 'logs-0', kind: 'partition', x: 170, y: 220, w: 240, sublabel: 'partition' },
  { id: 'p1', label: 'logs-1', kind: 'partition', x: 170, y: 350, w: 240, sublabel: 'partition' },
  { id: 'p2', label: 'logs-2', kind: 'partition', x: 170, y: 480, w: 240, sublabel: '추가된 partition' },
  { id: 'c1', label: 'Consumer 1', kind: 'consumer', x: 820, y: 240, w: 240, sublabel: 'analyzer-group' },
  { id: 'c2', label: 'Consumer 2', kind: 'consumer', x: 820, y: 370, w: 240, sublabel: 'analyzer-group' },
  { id: 'c3', label: 'Consumer 3', kind: 'consumer', x: 820, y: 500, w: 240, sublabel: 'analyzer-group' },
]
type Id = 'coord' | 'p0' | 'p1' | 'p2' | 'c1' | 'c2' | 'c3'
const EDGES = ['p0-c1', 'p1-c2', 'p2-c2', 'p0-c2', 'c1-coord', 'c2-coord', 'c3-coord']
const ASSIGN = ['p0-c1', 'p1-c2']
const HB = ['c1-coord', 'c2-coord', 'c3-coord']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  p2: { status: 'hidden' },
  c3: { status: 'hidden' },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = ASSIGN) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})

const three = { c1: { status: 'running' }, c2: { status: 'running' }, c3: { status: 'running' } } as const
const hidePartitions = { p0: { status: 'hidden' }, p1: { status: 'hidden' } } as const
const sticky: Record<'c1' | 'c2' | 'c3', NodePatch> = {
  c1: { status: 'running', label: 'C1', items: [chip('a0', 'A0'), chip('a3', 'A3'), chip('b1', 'B1')] },
  c2: { status: 'running', label: 'C2', items: [chip('a1', 'A1'), chip('a4', 'A4'), chip('b2', 'B2')] },
  c3: { status: 'running', label: 'C3', items: [chip('a2', 'A2'), chip('b0', 'B0'), chip('b3', 'B3')] },
}

const lesson: Lesson = {
  id: 'kafka-consumer-rebalancing',
  category: 'kafka-challenge',
  order: 8,
  title: '컨슈머 리밸런싱',
  subtitle: '파티션이 늘거나 컨슈머가 빠질 때 그룹 안에서 파티션을 다시 나누는 흐름과, coordinator가 컨슈머의 비정상 상태를 판단하는 방식을 따라갑니다.',
  nodes,
  edges: [
    { id: 'p0-c1', from: 'p0', to: 'c1' },
    { id: 'p1-c2', from: 'p1', to: 'c2' },
    { id: 'p2-c2', from: 'p2', to: 'c2', hidden: true },
    { id: 'p0-c2', from: 'p0', to: 'c2', hidden: true },
    { id: 'c1-coord', from: 'c1', to: 'coord', dashed: true, hidden: true },
    { id: 'c2-coord', from: 'c2', to: 'coord', dashed: true, hidden: true },
    { id: 'c3-coord', from: 'c3', to: 'coord', dashed: true, hidden: true },
  ],
  intro: {
    problem: '같은 그룹의 컨슈머들이 파티션을 나눠 갖는데, 파티션이 늘거나 컨슈머가 들어오고 빠지거나 장애가 나면 누가 무엇을 맡을지 다시 정해야 합니다.',
    why: [
      '리밸런싱은 consumer group이 구독하는 topic의 파티션들을 그룹 안의 consumer들에게 다시 분배하는 것입니다. 컨슈머가 정상이어도 heartbeat가 끊기거나 처리가 오래 걸리면 일어날 수 있어서, 언제 일어나고 무엇을 감수해야 하는지 알아야 합니다.',
    ],
    goals: [
      '파티션 추가처럼 구성이 바뀔 때 일어나는 리밸런싱',
      'group coordinator가 정해지는 방식과 heartbeat',
      '`session.timeout.ms`와 `max.poll.interval.ms`로 비정상 상태를 판단하는 쪽',
      '커밋 전에 리밸런싱되면 생기는 중복 처리',
      'Eager와 Cooperative, 롤링 배포와 static membership',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '파티션이 추가되면 리밸런싱이 일어난다',
      detail: [
        '`analyzer-group`의 컨슈머 두 개가 `logs` 토픽의 파티션을 하나씩 맡고 있습니다. topic에 partition이 추가되면 리밸런싱이 일어나 새 파티션도 그룹 안의 컨슈머에게 할당됩니다.',
      ],
      enter: enter({ c1: { status: 'running', items: [chip('l0', 'logs-0')] }, c2: { status: 'running', items: [chip('l1', 'logs-1')] } }),
      events: [
        ev('1', 'p2', 'p2', 'control', 'partition 추가', 'logs 토픽에 logs-2 파티션이 추가된다', { p2: { status: 'active' } }),
        ev('2', 'c2', 'c2', 'control', 'Rebalancing', '그룹 안에서 파티션을 다시 나누는 리밸런싱이 일어난다', { c1: { status: 'active' }, c2: { status: 'active' } }),
        ev('3', 'p2', 'c2', 'message', 'logs-2', 'Consumer 2가 logs-2도 맡는다', { c2: { status: 'running', items: [chip('l1', 'logs-1'), chip('l2', 'logs-2', 'new')] }, c1: { status: 'running' } }, { 'p2-c2': { hidden: false } }),
      ],
      note: '컨슈머가 그룹에 추가되거나 정상 이탈할 때, `subscribe()` 대상 topic을 바꿨을 때, 컨슈머가 비정상 상태로 판단될 때도 리밸런싱이 일어납니다.',
    },
    {
      id: 's2',
      title: 'group.id로 group coordinator가 정해진다',
      detail: [
        'Group coordinator는 heartbeat 감지, 오프셋 커밋 저장, 리밸런싱을 총괄하는 브로커입니다. `hash(group.id)`를 `__consumer_offsets`의 파티션 수로 나눈 나머지 번째 파티션의 리더가 있는 브로커가 맡습니다.',
      ],
      enter: enter({ ...hidePartitions }, []),
      events: [
        ev('1', 'coord', 'coord', 'control', 'hash 125', '`hash("analyzer-group")`이 125라고 하자', { coord: { status: 'active', items: [chip('h', 'hash = 125')] } }),
        ev('2', 'coord', 'coord', 'control', '125 % 50', '파티션 수 기본값 50으로 나눈 나머지 25를 구한다', { coord: { status: 'active', items: [chip('h', 'hash = 125'), chip('m', '125 % 50 = 25')] } }),
        ev('3', 'coord', 'coord', 'control', '-25의 리더', '`__consumer_offsets-25`의 리더가 있는 Broker1이 coordinator가 된다', { coord: { status: 'leader', items: [chip('p', '__consumer_offsets-25 (L)', 'committed')] } }),
      ],
      note: '`__consumer_offsets`의 파티션 수는 브로커 설정 `offsets.topic.num.partitions`로 정하고 기본값은 50입니다.',
    },
    {
      id: 's3',
      title: 'Heartbeat Thread가 coordinator에 heartbeat를 보낸다',
      detail: [
        '`heartbeat.interval.ms`(기본 3초)마다 consumer가 group coordinator에게 heartbeat를 보냅니다. 0.10.1부터는 `poll()` 호출과 별개로 백그라운드 스레드(Heartbeat Thread)에서 전송합니다.',
      ],
      enter: enter({ ...hidePartitions, ...three }, HB),
      events: [
        ev('1', 'c1', 'coord', 'control', 'heartbeat', 'Consumer 1이 coordinator에 heartbeat를 보낸다', { coord: { status: 'active' } }),
        ev('2', 'c2', 'coord', 'control', 'heartbeat', 'Consumer 2가 heartbeat를 보낸다'),
        ev('3', 'c3', 'coord', 'control', 'heartbeat', 'Consumer 3이 heartbeat를 보낸다', { coord: { status: 'idle' } }),
      ],
    },
    {
      id: 's4',
      title: 'heartbeat가 끊기면 coordinator가 제거한다',
      detail: [
        '`session.timeout.ms`(기본 45초) 동안 heartbeat를 받지 못하면 group coordinator는 그 consumer에 문제가 생겼다고 판단하고 그룹에서 제거한 뒤 리밸런싱합니다. 이 조건은 브로커 쪽에서 감시합니다.',
      ],
      enter: enter({ ...hidePartitions, ...three }, HB),
      events: [
        ev('1', 'c1', 'coord', 'control', 'heartbeat', 'Consumer 1과 3은 heartbeat를 계속 보낸다'),
        ev('2', 'c2', 'c2', 'error', '45초 동안 없음', 'Consumer 2의 heartbeat가 45초 동안 도착하지 않는다', { c2: { status: 'error' } }, { 'c2-coord': { hidden: true } }),
        ev('3', 'coord', 'coord', 'control', '제거', 'coordinator가 Consumer 2를 그룹에서 빼고 리밸런싱한다', { coord: { status: 'active' }, c2: { status: 'removed', sublabel: '그룹에서 제거' } }),
      ],
    },
    {
      id: 's5',
      title: 'poll()이 멈추면 컨슈머가 스스로 빠진다',
      detail: [
        '`max.poll.interval.ms`(기본 5분) 동안 `poll()`을 호출하지 않으면 consumer가 스스로 consume할 수 없는 상태라고 판단합니다. Heartbeat Thread가 마지막 `poll()` 호출 시간을 기준으로 감시하고, coordinator에 그룹 제외 요청을 보냅니다.',
      ],
      enter: enter({ ...hidePartitions, ...three }, HB),
      events: [
        ev('1', 'c3', 'c3', 'error', '5분 초과', 'Consumer 3이 레코드 처리로 5분 넘게 poll()을 호출하지 못한다', { c3: { status: 'error', items: [chip('t', '마지막 poll() 5분 초과', 'warn')] } }),
        ev('2', 'c3', 'coord', 'request', '제외 요청', 'Consumer 3의 Heartbeat Thread가 coordinator에 그룹 제외 요청을 보낸다'),
        ev('3', 'coord', 'coord', 'control', '제거', 'coordinator가 Consumer 3을 그룹에서 빼고 리밸런싱한다', { coord: { status: 'active' }, c3: { status: 'removed', sublabel: '그룹에서 제거' } }, { 'c3-coord': { hidden: true } }),
      ],
      note: 'static membership이면 제외 요청 대신 heartbeat 전송만 중단합니다. 이 조건은 컨슈머 쪽에서 감시합니다.',
    },
    {
      id: 's6',
      title: '커밋 전에 리밸런싱되면 같은 레코드를 다시 처리한다',
      detail: [
        '이전 컨슈머가 커밋하지 않았는데 리밸런싱이 되면, 새로 할당받은 컨슈머가 같은 레코드를 중복 처리할 수 있습니다. 그래서 컨슈머 로직은 멱등성을 보장하도록 구현하는 것이 중요합니다.',
      ],
      enter: enter({ p0: { items: offsets(8) }, p1: { status: 'hidden' }, c1: { status: 'running' }, c2: { status: 'running' } }, ['p0-c1']),
      events: [
        ev('1', 'p0', 'c1', 'message', '3~5', 'Consumer 1이 마지막 커밋 offset 3부터 5까지 처리한다', { c1: { status: 'active', items: [chip('r', '3~5 처리', 'new')] } }),
        ev('2', 'c1', 'c1', 'error', '커밋 전 이탈', 'Consumer 1이 커밋하기 전에 그룹에서 빠진다', { c1: { status: 'removed', items: [chip('r', '커밋 안 됨', 'expired')] } }, { 'p0-c1': { hidden: true } }),
        ev('3', 'p0', 'c2', 'message', '3부터 다시', 'logs-0을 새로 받은 Consumer 2가 offset 3부터 다시 읽어 중복 처리한다', { c2: { status: 'active', items: [chip('r', '3~5 다시 처리', 'warn')] } }, { 'p0-c2': { hidden: false } }),
      ],
      note: '그림의 offset 값은 예시입니다.',
    },
    {
      id: 's7',
      title: 'Cooperative는 옮길 파티션만 내려놓는다',
      detail: [
        '`partition.assignment.strategy`로 할당 방식을 정합니다. Eager는 모든 consumer가 소유권을 내려놓는 STW 방식이고, CooperativeStickyAssignor는 Sticky처럼 기존 할당을 유지하면서 이동할 파티션만 내려놓습니다.',
      ],
      enter: enter({ ...hidePartitions, ...sticky, coord: { status: 'hidden' } }, []),
      events: [
        ev('1', 'c1', 'c1', 'control', 'A0 revoke', 'C4가 합류하자 C1이 옮길 A0만 내려놓는다', { c1: { ...sticky.c1, items: [chip('a0', 'A0', 'expired'), chip('a3', 'A3'), chip('b1', 'B1')] } }),
        ev('2', 'c2', 'c2', 'control', 'A1 revoke', 'C2도 옮길 A1만 내려놓고 나머지는 계속 consume한다', { c2: { ...sticky.c2, items: [chip('a1', 'A1', 'expired'), chip('a4', 'A4'), chip('b2', 'B2')] } }),
        ev('3', 'c3', 'c3', 'control', 'consume 중', 'C3는 소유권을 내려놓지 않고 그대로 consume한다'),
      ],
      note: '그 사이 A0과 A1은 C4로 옮겨집니다. 할당 결과는 StickyAssignor와 같고, 그룹 전체가 멈추는 STW가 없습니다.',
    },
    {
      id: 's8',
      title: '롤링 배포는 리밸런싱을 여섯 번 일으킨다',
      detail: [
        '컨슈머 세 개를 한 대씩 배포하면, 내릴 때 LeaveGroup으로 한 번, 다시 올라와 JoinGroup으로 한 번씩 리밸런싱이 일어나 모두 여섯 번입니다. 매번 조율 비용과 Eager일 때 STW 비용이 듭니다.',
      ],
      enter: enter({ ...hidePartitions, ...three }, HB),
      events: [
        ev('1', 'c1', 'coord', 'request', 'LeaveGroup', 'Consumer 1이 내려가며 LeaveGroup을 보내 리밸런싱이 일어난다', { c1: { status: 'stopped', sublabel: '배포 중' } }),
        ev('2', 'c1', 'coord', 'request', 'JoinGroup', 'Consumer 1이 다시 올라와 JoinGroup을 보내 또 리밸런싱이 일어난다', { c1: { status: 'running', sublabel: 'analyzer-group' } }),
        ev('3', 'c2', 'coord', 'request', 'Leave · Join', 'Consumer 2와 3도 같은 과정을 거친다', { c2: { status: 'active' }, c3: { status: 'active' } }),
      ],
    },
    {
      id: 's9',
      title: 'static membership은 재시작해도 리밸런싱하지 않는다',
      detail: [
        '`group.instance.id`를 지정하면 consumer가 종료될 때 LeaveGroup을 보내지 않고, coordinator는 아직 살아 있다고 간주합니다. `session.timeout.ms` 안에 같은 `group.instance.id`로 돌아오면 리밸런싱하지 않습니다.',
      ],
      enter: enter({ ...hidePartitions, ...three }, HB),
      events: [
        ev('1', 'c1', 'c1', 'control', '종료', 'Consumer 1이 LeaveGroup 없이 종료된다', { c1: { status: 'stopped', sublabel: '재시작 중' } }, { 'c1-coord': { hidden: true } }),
        ev('2', 'coord', 'coord', 'control', '살아 있다고 간주', 'coordinator가 Consumer 1을 그룹에 그대로 둔다', { coord: { status: 'active' } }),
        ev('3', 'c1', 'coord', 'control', '같은 id로 복귀', 'Consumer 1이 같은 group.instance.id로 돌아와 리밸런싱 없이 이어 간다', { c1: { status: 'running', sublabel: 'analyzer-group' }, coord: { status: 'idle' } }, { 'c1-coord': { hidden: false } }),
      ],
      note: 'session.timeout.ms는 재시작 시간보다 넉넉하고, 허용 가능한 레코드 적체 시간보다는 짧게 잡습니다. 기본값은 45초입니다.',
    },
  ],
  summary: {
    points: [
      '리밸런싱은 consumer group이 구독하는 topic의 파티션을 그룹 안의 consumer들에게 다시 분배하는 것이고, consumer group 단위로 일어납니다.',
      '`hash(group.id)`로 고른 `__consumer_offsets` 파티션의 리더 브로커가 group coordinator가 되어 heartbeat를 받습니다.',
      '`session.timeout.ms`는 브로커가 heartbeat 도착을, `max.poll.interval.ms`는 컨슈머가 마지막 `poll()` 호출 시간을 감시합니다.',
      '커밋 전에 리밸런싱되면 중복 처리가 생길 수 있어 컨슈머 로직은 멱등하게 구현합니다.',
      'Cooperative는 옮길 파티션만 내려놓고, static membership은 재시작할 때 불필요한 리밸런싱을 줄입니다.',
    ],
  },
}

export default lesson
