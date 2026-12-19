// 10편 AsyncKafkaConsumer — 사실은 content/kafka-async-consumer/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
const parts = (names: string[], tones: Partial<Record<string, NodeItem['tone']>> = {}) => names.map((p) => chip(p, p, tones[p] ?? 'default'))

const nodes: DiagramNode[] = [
  { id: 'a', label: 'Member A', kind: 'consumer', x: 170, y: 120, w: 240 },
  { id: 'b', label: 'Member B', kind: 'consumer', x: 170, y: 300, w: 240 },
  { id: 'c', label: 'Member C', kind: 'consumer', x: 170, y: 480, w: 240, sublabel: '새로 합류' },
  { id: 'coord', label: 'Group Coordinator', kind: 'broker', x: 560, y: 300, w: 220, sublabel: '브로커' },
  { id: 'assign', label: 'Assignment', kind: 'group', x: 860, y: 300, w: 250, sublabel: '할당과 epoch' },
]
type Id = 'a' | 'b' | 'c' | 'coord' | 'assign'
const EDGES = ['a-coord', 'b-coord', 'c-coord', 'coord-assign']

const base: Partial<Record<Id, NodePatch>> = {
  a: { sublabel: 'epoch 0', items: parts(['P1', 'P2', 'P3']) },
  b: { sublabel: 'epoch 0', items: parts(['P4', 'P5', 'P6']) },
  assign: { sublabel: 'epoch 0', items: [chip('ea', 'A: P1 P2 P3'), chip('eb', 'B: P4 P5 P6')] },
}
const epoch1 = [chip('ea', 'A: P1 P2'), chip('eb', 'B: P4 P5'), chip('ec', 'C: P3 P6', 'new')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = EDGES) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-async-consumer',
  category: 'kafka-challenge',
  order: 10,
  title: 'AsyncKafkaConsumer와 새 리밸런싱 프로토콜',
  subtitle: 'Member C가 합류할 때 Eager, Cooperative, AsyncKafkaConsumer가 각각 어떻게 파티션을 다시 나누는지 따라갑니다.',
  nodes,
  edges: [
    { id: 'a-coord', from: 'a', to: 'coord', dashed: true },
    { id: 'b-coord', from: 'b', to: 'coord', dashed: true },
    { id: 'c-coord', from: 'c', to: 'coord', dashed: true },
    { id: 'coord-assign', from: 'coord', to: 'assign' },
  ],
  intro: {
    problem: 'ClassicKafkaConsumer의 리밸런싱은 JoinGroup과 SyncGroup에 그룹의 모든 멤버가 참여해야 하고, Eager 방식에서는 그동안 모든 멤버의 처리가 멈춥니다.',
    why: [
      'group.protocol=consumer로 두면 AsyncKafkaConsumer로 동작합니다. AsyncKafkaConsumer는 JoinGroup/SyncGroup 없이 heartbeat만으로 멤버마다 점진적으로 할당을 맞춥니다.',
    ],
    goals: [
      'Eager와 Cooperative가 JoinGroup/SyncGroup으로 리밸런싱하는 방식',
      'Group Coordinator가 epoch 1 할당을 정하고 heartbeat 응답으로 전달하는 흐름',
      '내려놓은 파티션부터 새 주인에게 넘어가는 점진적 리밸런싱',
      'group.remote.assignor를 지정하지 않을 때 assignor를 고르는 방식',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'Member A와 B가 파티션을 나눠 맡고 있다',
      detail: [
        'Member A가 P1, P2, P3를, Member B가 P4, P5, P6를 맡고 있습니다. 여기에 Member C가 합류하면 A는 P1, P2를, B는 P4, P5를, C는 P3, P6를 맡게 됩니다.',
      ],
      enter: enter({}, ['a-coord', 'b-coord', 'coord-assign']),
      events: [
        ev('1', 'a', 'a', 'control', 'P1 P2 P3', 'Member A가 P1, P2, P3를 처리한다', { a: { status: 'running' } }),
        ev('2', 'b', 'b', 'control', 'P4 P5 P6', 'Member B가 P4, P5, P6를 처리한다', { b: { status: 'running' } }),
        ev('3', 'c', 'coord', 'request', '합류', 'Member C가 그룹에 합류하려 한다', { c: { status: 'active' } }),
      ],
      note: '이후 단계는 이 같은 상황을 세 방식으로 비교합니다.',
    },
    {
      id: 's2',
      title: 'Eager: 모두 내려놓고 JoinGroup·SyncGroup 동안 멈춘다',
      detail: [
        'Member A와 B는 할당받은 파티션을 모두 스스로 revoke합니다. 세 멤버가 JoinGroup과 SyncGroup을 주고받는 동안 모든 멤버의 처리가 멈추고(Processing paused), SyncGroup 응답으로 새 할당을 받습니다.',
      ],
      enter: enter({ c: { status: 'active' } }, ['a-coord', 'b-coord', 'c-coord']),
      events: [
        ev('1', 'a', 'a', 'control', '모두 revoke', 'Member A와 B가 맡던 파티션을 모두 내려놓는다', { a: { status: 'stopped', items: [] }, b: { status: 'stopped', items: [] } }),
        ev('2', 'c', 'coord', 'request', 'JoinGroup', '세 멤버가 group coordinator에 JoinGroup을 보낸다', { coord: { status: 'active' } }),
        ev('3', 'coord', 'a', 'response', 'SyncGroup', '세 멤버가 SyncGroup을 주고받고 새 할당을 받는다', {
          a: { status: 'running', items: parts(['P1', 'P2']) }, b: { status: 'running', items: parts(['P4', 'P5']) }, c: { status: 'running', items: parts(['P3', 'P6'], { P3: 'new', P6: 'new' }) },
        }),
      ],
      note: '실제로 주인이 바뀌는 파티션은 P3와 P6뿐인데도 P1, P2, P4, P5까지 처리가 멈춥니다.',
    },
    {
      id: 's3',
      title: 'Cooperative: 옮길 것만 내려놓고 두 번에 나눈다',
      detail: [
        '1st rebalance to revoke에서 JoinGroup과 SyncGroup을 주고받고 P3와 P6만 revoke합니다. 2nd rebalance to assign에서 한 번 더 주고받고 P3와 P6를 Member C에게 할당합니다.',
      ],
      enter: enter({ a: { status: 'running' }, b: { status: 'running' }, c: { status: 'active' } }, ['a-coord', 'b-coord', 'c-coord']),
      events: [
        ev('1', 'c', 'coord', 'request', 'JoinGroup·SyncGroup', '세 멤버가 첫 번째 JoinGroup과 SyncGroup을 주고받는다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'a', 'control', 'P3·P6만 revoke', 'Member A와 B가 P3와 P6만 내려놓고 나머지는 계속 처리한다', { a: { status: 'running', items: parts(['P1', 'P2']) }, b: { status: 'running', items: parts(['P4', 'P5']) } }),
        ev('3', 'coord', 'c', 'response', 'JoinGroup·SyncGroup', '두 번째 JoinGroup과 SyncGroup에서 Member C가 P3와 P6를 받는다', { c: { status: 'running', items: parts(['P3', 'P6'], { P3: 'new', P6: 'new' }) } }),
      ],
      note: 'JoinGroup/SyncGroup을 두 번 주고받고, 그 과정에 그룹의 모든 멤버가 참여한다는 점은 Eager와 같습니다.',
    },
    {
      id: 's4',
      title: 'Async: Member C가 heartbeat로 합류하고 coordinator가 새 할당을 정한다',
      detail: [
        'AsyncKafkaConsumer에는 JoinGroup과 SyncGroup이 없습니다. Member C가 ConsumerGroupHeartbeat로 합류하면 Group Coordinator가 epoch 1의 할당을 새로 정합니다. A는 P1, P2, B는 P4, P5, C는 P3, P6입니다.',
      ],
      enter: enter({ a: { status: 'running' }, b: { status: 'running' } }),
      events: [
        ev('1', 'c', 'coord', 'request', 'ConsumerGroupHeartbeat', 'Member C가 heartbeat를 보내 그룹에 합류한다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'assign', 'control', 'epoch 1', 'Group Coordinator가 epoch 1 할당을 새로 정한다', { assign: { status: 'active', sublabel: 'epoch 1', items: epoch1 } }),
        ev('3', 'coord', 'c', 'response', 'epoch 1', 'Member C가 epoch 1이 되지만 아직 받은 파티션은 없다', { c: { status: 'running', sublabel: 'epoch 1' } }),
      ],
      note: 'Member A와 B는 이 동안에도 맡던 파티션을 계속 처리합니다.',
    },
    {
      id: 's5',
      title: 'Member A와 B가 heartbeat 응답으로 내려놓을 파티션을 받는다',
      detail: [
        'Member A와 B는 heartbeat로 새 할당을 전달받습니다. A는 P3를, B는 P6를 내려놓아야 하는 상태가 됩니다. 아직 epoch 0입니다.',
      ],
      enter: enter({ a: { status: 'running' }, b: { status: 'running' }, c: { status: 'running', sublabel: 'epoch 1' }, assign: { sublabel: 'epoch 1', items: epoch1 } }),
      events: [
        ev('1', 'a', 'coord', 'request', 'heartbeat', 'Member A가 heartbeat를 보낸다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'a', 'response', 'P3 내려놓기', 'Member A가 응답으로 P3를 내려놓아야 한다는 것을 전달받는다', { a: { status: 'running', items: parts(['P1', 'P2', 'P3'], { P3: 'warn' }) } }),
        ev('3', 'coord', 'b', 'response', 'P6 내려놓기', 'Member B도 응답으로 P6를 내려놓아야 한다는 것을 전달받는다', { b: { status: 'running', items: parts(['P4', 'P5', 'P6'], { P6: 'warn' }) } }),
      ],
    },
    {
      id: 's6',
      title: '내려놓은 파티션부터 새 주인에게 넘어간다',
      detail: [
        'Member A가 P3를 내려놓은 뒤 epoch 1이 되고, 그 뒤에야 Member C가 P3를 받습니다. 그룹 전체가 한꺼번에 멈추는 구간 없이 멤버마다 자기 할당을 점진적으로 맞춰 갑니다.',
      ],
      enter: enter({
        a: { status: 'running', items: parts(['P1', 'P2', 'P3'], { P3: 'warn' }) }, b: { status: 'running', items: parts(['P4', 'P5', 'P6'], { P6: 'warn' }) },
        c: { status: 'running', sublabel: 'epoch 1' }, assign: { sublabel: 'epoch 1', items: epoch1 },
      }),
      events: [
        ev('1', 'a', 'coord', 'request', 'heartbeat', 'Member A가 P3를 내려놓고 heartbeat를 보낸다', { a: { status: 'running', sublabel: 'epoch 1', items: parts(['P1', 'P2']) } }),
        ev('2', 'c', 'coord', 'request', 'heartbeat', 'Member C가 heartbeat를 보낸다', { coord: { status: 'active' } }),
        ev('3', 'coord', 'c', 'response', 'P3', 'Member C가 응답으로 P3를 받는다', { c: { status: 'running', sublabel: 'epoch 1', items: parts(['P3'], { P3: 'new' }) } }),
      ],
      note: 'epoch 1 할당대로라면 P6도 Member B가 내려놓은 뒤 같은 방식으로 Member C에게 넘어갑니다.',
    },
    {
      id: 's7',
      title: 'coordinator는 group.consumer.assignors의 첫 번째 assignor를 쓴다',
      detail: [
        'AsyncKafkaConsumer에서는 Group Coordinator가 할당을 정합니다. `group.remote.assignor`를 지정하지 않으면 `group.consumer.assignors`에서 설정된 첫 번째 assignor를 선택하므로, 기본값으로는 uniform이 선택됩니다.',
      ],
      enter: enter({ a: { status: 'running', sublabel: 'epoch 1', items: parts(['P1', 'P2']) }, b: { status: 'running', sublabel: 'epoch 1', items: parts(['P4', 'P5']) }, c: { status: 'running', sublabel: 'epoch 1', items: parts(['P3', 'P6']) }, assign: { sublabel: 'epoch 1', items: epoch1 } }, ['coord-assign']),
      events: [
        ev('1', 'coord', 'coord', 'control', 'group.remote.assignor', 'Group Coordinator가 group.remote.assignor가 지정되지 않은 것을 확인한다', { coord: { status: 'active', items: [chip('r', 'group.remote.assignor: null')] } }),
        ev('2', 'coord', 'coord', 'control', '[uniform, range]', 'Group Coordinator가 group.consumer.assignors의 첫 번째를 고른다', { coord: { status: 'active', items: [chip('r', 'group.remote.assignor: null'), chip('u', 'uniform', 'new')] } }),
        ev('3', 'coord', 'assign', 'control', 'uniform', 'Group Coordinator가 uniform assignor로 할당을 정한다', { assign: { status: 'active', sublabel: 'uniform', items: epoch1 } }),
      ],
      note: 'ClassicKafkaConsumer에서는 Leader Consumer가 할당을 정하고, partition.assignment.strategy로 할당 전략을 지정합니다.',
    },
  ],
  summary: {
    points: [
      'Eager는 모든 파티션을 revoke하고 JoinGroup·SyncGroup 동안 모든 멤버의 처리가 멈춥니다.',
      'Cooperative는 옮길 파티션만 revoke하지만 JoinGroup/SyncGroup을 두 번 주고받습니다.',
      'AsyncKafkaConsumer는 ConsumerGroupHeartbeat로 일원화되어, Group Coordinator가 정한 할당을 heartbeat 응답으로 전달합니다.',
      '멤버마다 내려놓은 파티션부터 새 주인에게 넘어가므로 그룹 전체가 멈추는 구간이 없습니다.',
      '할당 주체가 Group Coordinator로 옮겨 가면서 heartbeat 주기, session timeout, assignor 설정도 브로커 쪽 설정으로 대체되었습니다.',
    ],
  },
}

export default lesson
