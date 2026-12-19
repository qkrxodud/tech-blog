// 5편 카프카의 commit과 High Watermark — 사실은 content/kafka-commit-high-watermark/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
// 로그 칩: hw 앞은 커밋됨(committed), hw부터 filled 전까지는 쓰였지만 아직 커밋 안 됨(new)
const log = (filled: number, hw: number) => Array.from({ length: filled }, (_, i) => chip(`o${i}`, String(i), i < hw ? 'committed' : 'new'))

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 860, y: 100, w: 170, sublabel: 'acks=all' },
  { id: 'b0', label: 'Broker0 · logs-0', kind: 'partition', x: 170, y: 300, w: 250, sublabel: 'Follower · HW 0' },
  { id: 'b1', label: 'Broker1 · logs-0', kind: 'partition', x: 500, y: 300, w: 250, sublabel: 'Leader · HW 0' },
  { id: 'b2', label: 'Broker2 · logs-0', kind: 'partition', x: 830, y: 300, w: 250, sublabel: 'Follower · HW 0' },
  { id: 'consumer', label: 'Consumer', kind: 'consumer', x: 500, y: 510, w: 170, sublabel: 'Consumer Group' },
  { id: 'coord', label: 'Group Coordinator', kind: 'group', x: 170, y: 510, w: 190, sublabel: 'offset 커밋' },
]
type Id = 'producer' | 'b0' | 'b1' | 'b2' | 'consumer' | 'coord'
const EDGES = ['producer-b1', 'b0-b1', 'b1-b2', 'b1-consumer', 'consumer-coord']
const REPL = ['producer-b1', 'b0-b1', 'b1-b2']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = REPL) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: n.id === 'b1' ? 'leader' : n.id === 'b0' || n.id === 'b2' ? 'follower' : 'idle', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})
const st = (filled: number, hw: number, role: 'Leader' | 'Follower', status: NodePatch['status'] = role === 'Leader' ? 'leader' : 'follower'): NodePatch => ({ items: log(filled, hw), sublabel: `${role} · HW ${hw}`, status })
const acks1 = { label: 'Producer', sublabel: 'acks=1' }

const lesson: Lesson = {
  id: 'kafka-commit-high-watermark',
  category: 'kafka-challenge',
  order: 5,
  title: '카프카의 commit과 High Watermark',
  subtitle: '컨슈머가 다음 offset을 커밋하는 흐름과, 팔로워의 FetchRequest로 리더의 High Watermark가 전진하는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-b1', from: 'producer', to: 'b1', label: 'produce' },
    { id: 'b0-b1', from: 'b0', to: 'b1', label: 'Fetch' },
    { id: 'b1-b2', from: 'b1', to: 'b2', label: 'Fetch' },
    { id: 'b1-consumer', from: 'b1', to: 'consumer', label: 'consume', hidden: true },
    { id: 'consumer-coord', from: 'consumer', to: 'coord', label: 'commit', hidden: true },
  ],
  intro: {
    problem: '카프카에서 commit은 컨슈머가 처리한 위치를 남기는 것과, 리더가 복제 완료를 표시하는 것 두 가지를 가리킵니다. 둘을 섞어 생각하면 컨슈머가 어디까지 읽을 수 있는지 헷갈립니다.',
    why: [
      'Broker-side commit은 High Watermark를 전진시키는 것이고, consumer는 HW 이전의 레코드들만 읽어 갑니다. 리더의 HW는 팔로워가 보내는 FetchRequest의 offset으로 오르고, 팔로워의 HW는 FetchResponse의 hw로 따라 오릅니다.',
    ],
    goals: [
      '처리한 마지막 offset의 다음 offset을 커밋하는 Consumer commit',
      '다음 offset이 모두 같아지면 HW를 올리는 리더',
      '리더보다 늦게 오르는 팔로워의 HW',
      'acks=1에서 벌어지는 리더 관점의 LEO와 실제 LEO',
      'ISR에서 빠진 팔로워를 기다리지 않는 커밋',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '처리한 마지막 offset의 다음 offset을 커밋한다',
      detail: [
        'Consumer commit은 consume해서 처리한 records의 마지막 offset에 1을 더한 값, 즉 다음 차례의 offset을 커밋하는 것입니다. 커밋된 offset의 직전까지는 consumer에서 처리가 완료됐다는 의미입니다.',
      ],
      enter: enter({ b0: { items: log(5, 5) }, b1: { items: log(5, 5) }, b2: { items: log(5, 5) }, consumer: { status: 'active' } }, ['b1-consumer', 'consumer-coord']),
      events: [
        ev('1', 'b1', 'consumer', 'message', 'offset 0~4', 'Consumer가 offset 4까지의 레코드들을 consume한다', { consumer: { status: 'running' } }),
        ev('2', 'consumer', 'consumer', 'control', '처리', 'Consumer가 consume한 레코드들을 모두 처리한다', { consumer: { status: 'running', items: [chip('done', 'offset 4까지 처리')] } }),
        ev('3', 'consumer', 'coord', 'ack', 'offset 5', 'Consumer가 다음 offset인 5를 Group Coordinator에 commit한다', { coord: { status: 'active', items: [chip('c', 'offset 5', 'committed')] } }),
      ],
      note: '커밋된 offset 5는 다음에 읽을 자리이고, 그 직전인 offset 4까지 처리가 끝났다는 뜻입니다.',
    },
    {
      id: 's2',
      title: '리더에 쓰인 R0를 팔로워가 가져간다',
      detail: [
        '`acks=all`, `min.insync.replicas=2`인 상태에서 R0가 리더의 offset 0에 쓰입니다. 팔로워는 FetchRequest로 레코드를 가져가고, 리더는 FetchResponse에 레코드와 hw를 담아 돌려줍니다. 이 시점에 HW는 아직 0입니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'producer', 'b1', 'request', 'produce [R0]', 'Producer가 R0를 produce해 리더의 offset 0에 쓴다', { b1: st(1, 0, 'Leader') }),
        ev('2', 'b0', 'b1', 'request', 'offset=0', 'Broker0이 리더에게 FetchRequest(offset=0)를 보낸다'),
        ev('3', 'b1', 'b0', 'replicate', 'records=[R0]', '리더가 hw=0과 R0를 돌려주고 Broker0이 R0를 저장한다', { b0: st(1, 0, 'Follower') }),
        ev('4', 'b1', 'b2', 'replicate', 'records=[R0]', 'Broker2도 같은 응답을 받아 R0를 저장한다', { b2: st(1, 0, 'Follower') }),
      ],
      note: '리더는 팔로워들이 다음 FetchRequest를 보내기 전까지 R0가 복제됐다는 것을 알지 못합니다.',
    },
    {
      id: 's3',
      title: '다음 offset이 모두 1이 되면 HW가 1로 오른다',
      detail: [
        '팔로워들이 FetchRequest(offset=1)을 보내 다음 offset이 모두 1이 되면, 리더는 offset 1 직전까지 모두 복제됐다고 보고 HW를 1로 전진시킵니다. 팔로워의 HW는 그다음 FetchResponse의 hw=1을 받아야 오릅니다.',
      ],
      enter: enter({ b0: st(1, 0, 'Follower'), b1: st(1, 0, 'Leader'), b2: st(1, 0, 'Follower') }),
      events: [
        ev('1', 'b0', 'b1', 'request', 'offset=1', 'Broker0이 먼저 FetchRequest(offset=1)을 보내 hw=0 응답을 받는다'),
        ev('2', 'b2', 'b1', 'request', 'offset=1', 'Broker2의 요청으로 다음 offset이 모두 1이 되어 리더가 HW를 1로 올린다', { b1: st(1, 1, 'Leader', 'active') }),
        ev('3', 'b1', 'b2', 'response', 'hw=1', '리더가 Broker2에 hw=1을 보내고 Broker2도 HW를 1로 올린다', { b2: st(1, 1, 'Follower') }),
        ev('4', 'b1', 'producer', 'ack', 'OK', '리더가 Producer에게 OK를 응답한다', { b1: st(1, 1, 'Leader') }),
        ev('5', 'b1', 'b0', 'response', 'hw=1', 'Broker0은 다음 FetchResponse에서 hw=1을 받아 HW를 올린다', { b0: st(1, 1, 'Follower') }),
      ],
      note: 'Leader와 Follower의 HW가 증가하는 데는 약간의 시간 차가 존재합니다.',
    },
    {
      id: 's4',
      title: 'acks=1이면 리더에 쓰이자마자 OK를 받는다',
      detail: [
        '`acks=1`에서는 리더가 R1을 쓰고 바로 OK를 응답합니다. Broker0이 R1을 가져가 LEO가 2가 되어도, 리더가 아는 Broker0의 LEO는 다음 FetchRequest(offset=2)까지 1에 머뭅니다. Broker2의 LEO가 1이라 HW는 1 그대로입니다.',
      ],
      enter: enter({ producer: acks1, b0: st(1, 1, 'Follower'), b1: st(1, 1, 'Leader'), b2: st(1, 1, 'Follower') }),
      events: [
        ev('1', 'producer', 'b1', 'request', 'produce [R1]', 'Producer가 R1을 produce해 리더의 LEO가 2가 된다', { b1: st(2, 1, 'Leader') }),
        ev('2', 'b1', 'producer', 'ack', 'OK', '리더가 팔로워를 기다리지 않고 바로 OK를 응답한다'),
        ev('3', 'b1', 'b0', 'replicate', 'records=[R1]', 'Broker0이 R1을 저장해 LEO가 2가 되지만 리더 표에는 아직 1이다', { b0: { ...st(2, 1, 'Follower'), sublabel: 'Follower · HW 1 · LEO 2' } }),
        ev('4', 'b0', 'b1', 'request', 'offset=2', 'Broker0의 FetchRequest(offset=2)로 리더가 Broker0의 LEO를 2로 맞춘다'),
      ],
      note: '각 replica는 LEO >= HW인 특징을 보입니다. 리더 관점의 LEO와 실제 LEO 사이에는 차이가 생길 수 있습니다.',
    },
    {
      id: 's5',
      title: 'Broker2가 따라잡자 LEO 최소값 2까지 HW가 오른다',
      detail: [
        'R2, R3이 리더에 쓰여 리더의 LEO가 4가 됩니다. Broker2가 R1, R2, R3을 한 번에 가져가고 FetchRequest(offset=4)를 보내면 리더의 표는 F0 2, L1 4, F2 4가 되고, LEO들의 최소값 2까지 HW가 전진합니다.',
      ],
      enter: enter({ producer: acks1, b0: st(2, 1, 'Follower'), b1: st(2, 1, 'Leader'), b2: st(1, 1, 'Follower') }),
      events: [
        ev('1', 'producer', 'b1', 'request', 'produce [R2, R3]', 'Producer가 R2, R3을 produce하고 리더가 바로 OK를 응답한다', { b1: st(4, 1, 'Leader') }),
        ev('2', 'b1', 'b2', 'replicate', 'records=[R1, R2, R3]', 'Broker2가 FetchRequest(offset=1)로 밀린 레코드를 한 번에 가져간다', { b2: st(4, 1, 'Follower') }),
        ev('3', 'b2', 'b1', 'request', 'offset=4', 'Broker2의 FetchRequest(offset=4)로 LEO 최소값이 2가 되어 리더가 HW를 2로 올린다', { b1: st(4, 2, 'Leader', 'active') }),
        ev('4', 'b1', 'b2', 'response', 'hw=2', 'Broker2가 hw=2를 받아 HW를 2로 올린다', { b1: st(4, 2, 'Leader'), b2: st(4, 2, 'Follower') }),
      ],
    },
    {
      id: 's6',
      title: 'consumer는 HW 이전인 offset 1까지 읽는다',
      detail: [
        '리더에는 offset 3까지 쓰여 있지만 HW가 2입니다. HW는 커밋된 레코드들의 offset 상한 경계(exclusive offset)이고 consumer는 HW 이전의 레코드들만 읽어 가기 때문에, offset 1까지 consume할 수 있습니다.',
      ],
      enter: enter({ producer: acks1, b0: st(2, 1, 'Follower'), b1: st(4, 2, 'Leader'), b2: st(4, 2, 'Follower') }, [...REPL, 'b1-consumer']),
      events: [
        ev('1', 'b1', 'b1', 'control', 'HW 2', '리더의 HW가 2이므로 offset 0과 1만 커밋된 상태다', { b1: st(4, 2, 'Leader', 'active') }),
        ev('2', 'b1', 'consumer', 'message', 'offset 0~1', 'Consumer가 HW 이전인 offset 1까지만 읽어 간다', { consumer: { status: 'running', items: [chip('r0', '0', 'committed'), chip('r1', '1', 'committed')] } }),
      ],
      note: 'Broker0이 아직 offset 1까지만 가지고 있기 때문에 리더는 R2, R3을 커밋하지 않았습니다.',
    },
    {
      id: 's7',
      title: 'Broker0까지 따라잡으면 HW가 4로 오른다',
      detail: [
        'Broker0이 R2, R3을 가져가고 FetchRequest(offset=4)를 보내면 리더의 표가 4, 4, 4로 맞춰져 HW가 4로 전진합니다. 리더의 HW는 FetchRequest의 offset으로, 팔로워의 HW는 FetchResponse의 hw로 오릅니다.',
      ],
      enter: enter({ producer: acks1, b0: st(2, 1, 'Follower'), b1: st(4, 2, 'Leader'), b2: st(4, 2, 'Follower') }),
      events: [
        ev('1', 'b1', 'b0', 'replicate', 'records=[R2, R3]', 'Broker0이 FetchRequest(offset=2)로 R2, R3을 가져가며 HW를 2로 올린다', { b0: st(4, 2, 'Follower') }),
        ev('2', 'b0', 'b1', 'request', 'offset=4', 'Broker0의 FetchRequest(offset=4)로 LEO 최소값이 4가 되어 리더가 HW를 4로 올린다', { b1: st(4, 4, 'Leader', 'active') }),
        ev('3', 'b1', 'b0', 'response', 'hw=4', 'Broker0이 hw=4를 받아 HW를 4로 올린다', { b0: st(4, 4, 'Follower') }),
        ev('4', 'b1', 'b2', 'response', 'hw=4', 'Broker2도 다음 FetchResponse에서 hw=4를 받아 HW를 올린다', { b1: st(4, 4, 'Leader'), b2: st(4, 4, 'Follower') }),
      ],
    },
    {
      id: 's8',
      title: 'ISR에서 빠진 팔로워는 기다리지 않는다',
      detail: [
        '브로커 다운 같은 이유로 Broker2가 ISR에서 제외된 상태에서 `acks=all`로 R4를 보냅니다. Broker0이 R4를 가져가 리더의 표가 F0 5, L1 5가 되면, ISR 밖의 Broker2를 기다리지 않고 HW가 5로 전진합니다.',
      ],
      enter: enter({ b0: st(4, 4, 'Follower'), b1: st(4, 4, 'Leader'), b2: { ...st(4, 4, 'Follower', 'removed'), sublabel: 'ISR에서 제외' } }, ['producer-b1', 'b0-b1']),
      events: [
        ev('1', 'producer', 'b1', 'request', 'produce [R4]', 'Producer가 R4를 produce해 리더의 LEO가 5가 된다', { b1: st(5, 4, 'Leader') }),
        ev('2', 'b1', 'b0', 'replicate', 'records=[R4]', 'Broker0이 FetchRequest(offset=4)로 R4를 가져간다', { b0: st(5, 4, 'Follower') }),
        ev('3', 'b0', 'b1', 'request', 'offset=5', 'Broker0의 FetchRequest(offset=5)로 ISR의 LEO가 모두 5가 되어 리더가 HW를 5로 올린다', { b1: st(5, 5, 'Leader', 'active') }),
        ev('4', 'b1', 'b0', 'response', 'hw=5', 'Broker0이 hw=5를 받아 HW를 5로 올린다', { b0: st(5, 5, 'Follower') }),
        ev('5', 'b1', 'producer', 'ack', 'OK', '리더가 Producer에게 OK를 응답한다', { b1: st(5, 5, 'Leader') }),
      ],
      note: '`replica.lag.time.max.ms` 동안 FetchRequest를 보내지 않거나 리더의 LEO를 따라잡지 못하면 ISR에서 제외됩니다. leader가 다운되면 ISR 중에 하나의 replica가 leader가 됩니다.',
    },
  ],
  summary: {
    points: [
      'Consumer commit은 처리한 마지막 offset에 1을 더한 다음 offset을 Group Coordinator에 커밋하는 것입니다.',
      'Broker-side commit은 ISR의 모든 replica에 복제되면 리더가 HW를 그 레코드의 오프셋 다음까지 전진시키는 것이고, consumer는 HW 이전의 레코드들만 읽어 갑니다.',
      '리더는 팔로워가 보낸 FetchRequest의 offset으로 각 replica의 LEO를 알고, 그 최소값까지 HW를 올립니다. 팔로워의 HW는 다음 FetchResponse의 hw로 따라 올라 시간 차가 생깁니다.',
      'acks=1에서는 리더에 쓰이자마자 OK를 응답하고, ISR에서 제외된 팔로워는 HW 계산에서 빠집니다.',
    ],
  },
}

export default lesson
