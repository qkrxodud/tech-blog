// 2편 카프카의 주요 개념들 — 사실은 content/kafka-core-concepts/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
const offsets = (count: number, tone: NodeItem['tone'] = 'default') => Array.from({ length: count }, (_, i) => chip(`o${i}`, String(i), tone))

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 110, y: 300, sublabel: '애플리케이션' },
  { id: 'partitioner', label: 'partitioner', kind: 'code', x: 290, y: 300, w: 150, sublabel: '어느 partition에?' },
  { id: 'p0', label: 'partition0', kind: 'partition', x: 530, y: 130, w: 260, sublabel: 'Broker1' },
  { id: 'p1', label: 'partition1', kind: 'partition', x: 530, y: 300, w: 260, sublabel: 'Broker2' },
  { id: 'p2', label: 'partition2', kind: 'partition', x: 530, y: 470, w: 260, sublabel: 'Broker3' },
  { id: 'ctrl', label: 'Zookeeper cluster', kind: 'controller', x: 290, y: 520, w: 170, sublabel: 'cluster 바깥' },
  { id: 'c1', label: 'Consumer 1', kind: 'consumer', x: 870, y: 110, w: 170, sublabel: 'Group A' },
  { id: 'c2', label: 'Consumer 2', kind: 'consumer', x: 870, y: 230, w: 170, sublabel: 'Group A' },
  { id: 'c3', label: 'Consumer 3', kind: 'consumer', x: 870, y: 350, w: 170, sublabel: 'Group A' },
  { id: 'gB', label: 'Consumer Group B', kind: 'group', x: 870, y: 510, w: 190, sublabel: '같은 topic을 따로' },
]
type Id = 'producer' | 'partitioner' | 'p0' | 'p1' | 'p2' | 'ctrl' | 'c1' | 'c2' | 'c3' | 'gB'
const EDGES = ['producer-partitioner', 'partitioner-p0', 'partitioner-p1', 'partitioner-p2', 'p0-c1', 'p1-c2', 'p2-c3', 'p2-gB', 'p0-p1', 'p1-p2', 'ctrl-p2']
const FLOW = ['producer-partitioner', 'partitioner-p0', 'partitioner-p1', 'partitioner-p2', 'p0-c1', 'p1-c2', 'p2-c3', 'p2-gB']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
// 파티션 칩은 오프셋이다. 글의 그림처럼 partition0은 8까지, partition1·2는 7까지 차 있다.
const base: Partial<Record<Id, NodePatch>> = {
  p0: { items: offsets(9) },
  p1: { items: offsets(8) },
  p2: { items: offsets(8) },
  ctrl: { status: 'hidden' },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = FLOW) => ({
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

const segs = (tone?: NodeItem['tone']) => [chip('s0', 'segment (가장 오래됨)', tone), chip('s1', 'segment'), chip('s2', 'active segment', 'new')]
const replicaView = {
  p0: { label: 'Broker1 · partition0', sublabel: 'Leader', status: 'leader', items: offsets(6) },
  p1: { label: 'Broker2 · partition0', sublabel: 'Follower', status: 'follower', items: offsets(6) },
  p2: { label: 'Broker3 · partition0', sublabel: 'Follower', status: 'follower', items: offsets(6) },
} as const

const lesson: Lesson = {
  id: 'kafka-core-concepts',
  category: 'kafka-challenge',
  order: 2,
  title: '카프카의 주요 개념들',
  subtitle: '파티셔너가 파티션을 골라 append하고, 컨슈머 그룹이 파티션을 나눠 읽고, 리더를 팔로워가 복제하는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-partitioner', from: 'producer', to: 'partitioner' },
    { id: 'partitioner-p0', from: 'partitioner', to: 'p0' },
    { id: 'partitioner-p1', from: 'partitioner', to: 'p1' },
    { id: 'partitioner-p2', from: 'partitioner', to: 'p2' },
    { id: 'p0-c1', from: 'p0', to: 'c1' },
    { id: 'p1-c2', from: 'p1', to: 'c2' },
    { id: 'p2-c3', from: 'p2', to: 'c3' },
    { id: 'p2-gB', from: 'p2', to: 'gB', dashed: true },
    { id: 'p0-p1', from: 'p0', to: 'p1', label: '복제', hidden: true },
    { id: 'p1-p2', from: 'p1', to: 'p2', label: '복제', hidden: true },
    { id: 'ctrl-p2', from: 'ctrl', to: 'p2', dashed: true, label: '메타데이터', hidden: true },
  ],
  intro: {
    problem: '카프카를 공부하다 보면 브로커, 파티션, 오프셋, 컨슈머 그룹, ISR 같은 용어를 계속 만나는데, 따로 외우면 서로 어떻게 이어지는지 보이지 않습니다.',
    why: [
      '용어 대부분은 파티션을 중심으로 이어져 있습니다. 토픽은 파티션 단위로 여러 브로커에 나뉘고, 메시지는 파티션 하나의 끝에 붙고, 컨슈머 그룹은 파티션을 나눠 읽고, 복제도 파티션 단위로 일어납니다.',
    ],
    goals: [
      '파티션 단위로 여러 브로커에 나뉜 토픽',
      'partitioner가 고른 파티션 끝에 append되는 메시지',
      '컨슈머 그룹 안에서 파티션을 나눠 맡고, 그룹끼리는 따로 읽는 모습',
      '리더를 팔로워가 복제하고 ISR에서 새 리더를 뽑는 흐름',
      'Zookeeper에서 KRaft로 옮겨 간 메타데이터 관리',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '토픽은 파티션으로 나뉘어 여러 브로커에 놓인다',
      detail: [
        'Kafka cluster는 브로커(카프카 프로세스)의 집합입니다. 토픽은 병렬 처리를 위해 여러 Partition으로 나뉘고, partition 단위로 여러 브로커에 분산 저장됩니다. 그래서 broker나 partition을 추가하기가 쉽습니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'p0', 'p0', 'control', 'Broker1', 'Broker1이 `user_info_change`의 partition0을 저장한다', { p0: { status: 'active' } }),
        ev('2', 'p1', 'p1', 'control', 'Broker2', 'Broker2가 partition1을 저장한다', { p1: { status: 'active' } }),
        ev('3', 'p2', 'p2', 'control', 'Broker3', 'Broker3이 partition2를 저장한다', { p2: { status: 'active' } }),
      ],
    },
    {
      id: 's2',
      title: 'partitioner가 고른 파티션 끝에 append한다',
      detail: [
        'Producer는 이벤트를 topic에 저장하고, 어느 partition에 저장할지는 partitioner가 결정합니다. 메시지는 그 파티션의 끝에 immutable로 append되고, 하나의 메시지는 반드시 하나의 partition에만 저장됩니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'producer', 'partitioner', 'message', '이벤트', 'Producer가 애플리케이션에서 일어난 이벤트를 보낸다', { producer: { status: 'active' }, partitioner: { status: 'active' } }),
        ev('2', 'partitioner', 'partitioner', 'control', 'partition0', 'partitioner가 저장될 파티션으로 partition0을 고른다'),
        ev('3', 'partitioner', 'p0', 'data', '끝에 append', '메시지가 partition0의 맨 끝에 붙는다', { p0: { status: 'active', items: [...offsets(9), chip('new', '새 메시지', 'new')] } }),
      ],
      note: 'Offset은 파티션마다 0부터 따로 증가하는 순서입니다. 내용이 같아도 서로 다른 메시지라면 별개로 저장됩니다.',
    },
    {
      id: 's3',
      title: '그룹 안에서는 파티션을 하나씩 나눠 맡는다',
      detail: [
        '같은 group에 속한 consumer들은 partition들을 나눠 맡아 메시지를 처리합니다. 어디까지 읽었는지는 offset으로 추적하고, consumer group 단위로 관리됩니다.',
      ],
      enter: enter({ c1: { status: 'active' }, c2: { status: 'active' }, c3: { status: 'active' } }),
      events: [
        ev('1', 'p0', 'c1', 'message', 'partition0', 'Consumer 1이 partition0을 맡아 읽는다', { c1: { status: 'running', items: [chip('off', 'offset 8까지')] } }),
        ev('2', 'p1', 'c2', 'message', 'partition1', 'Consumer 2가 partition1을 맡아 읽는다', { c2: { status: 'running', items: [chip('off', 'offset 7까지')] } }),
        ev('3', 'p2', 'c3', 'message', 'partition2', 'Consumer 3이 partition2를 맡아 읽는다', { c3: { status: 'running', items: [chip('off', 'offset 7까지')] } }),
      ],
      note: 'partition 수보다 consumer가 더 많으면 맡을 파티션이 없는 consumer가 생깁니다.',
    },
    {
      id: 's4',
      title: '컨슈머가 죽어도 같은 그룹이 이어서 처리한다',
      detail: [
        'offset이 consumer group 단위로 관리되기 때문에, 특정 consumer가 죽어도 같은 그룹의 다른 consumer가 이어서 처리할 수 있습니다.',
      ],
      enter: enter({ c1: { status: 'running' }, c2: { status: 'running' }, c3: { status: 'running' } }, [...FLOW.filter((e) => e !== 'p1-c2')]),
      events: [
        ev('1', 'c2', 'c2', 'error', '장애', 'Consumer 2가 죽는다', { c2: { status: 'error' } }),
        ev('2', 'p1', 'p1', 'control', 'Group A offset', 'partition1을 어디까지 읽었는지는 Group A의 offset으로 남아 있다', { p1: { status: 'active' } }),
        ev('3', 'p1', 'c1', 'message', 'partition1 이어서', 'Consumer 1이 그 offset부터 partition1을 이어서 처리한다', { c1: { status: 'active', items: [chip('a', 'partition0'), chip('b', 'partition1', 'new')] } }),
      ],
    },
    {
      id: 's5',
      title: '다른 그룹은 같은 토픽을 따로 읽는다',
      detail: [
        '서로 다른 consumer group은 같은 topic도 독립적으로 consume합니다. 그룹마다 오프셋을 따로 관리하기 때문에, 한 그룹이 읽었다고 다른 그룹이 그 메시지를 못 읽는 일은 없습니다.',
      ],
      enter: enter({ c1: { status: 'running' }, c2: { status: 'running' }, c3: { status: 'running' } }),
      events: [
        ev('1', 'p0', 'gB', 'message', 'partition0', 'Group B가 Group A와 별개로 partition0을 읽는다', { gB: { status: 'active' } }),
        ev('2', 'p1', 'gB', 'message', 'partition1', 'Group B가 partition1도 읽는다'),
        ev('3', 'p2', 'gB', 'message', 'partition2', 'Group B가 partition2까지 자기 offset으로 읽는다', { gB: { status: 'running', items: [chip('off', 'Group B offset', 'committed')] } }),
      ],
    },
    {
      id: 's6',
      title: '쓰기는 active segment에만, 삭제는 오래된 segment부터',
      detail: [
        'Log는 파티션에 append되는 메시지 흐름이고, Segment는 이를 저장하려고 나눈 파일 단위입니다. 현재 쓰고 있는 active segment에만 append할 수 있고, 삭제는 가장 오래된 segment부터 이뤄집니다.',
      ],
      code: 'user_info_change-0 > ls \n00000000000000000000.log\n00000000000000000000.index\n00000000000000000000.timeindex',
      enter: enter({ p0: { label: 'user_info_change-0', sublabel: 'Log', items: segs() } }, ['producer-partitioner', 'partitioner-p0']),
      events: [
        ev('1', 'partitioner', 'p0', 'data', 'append', '새 메시지가 active segment에만 붙는다', { p0: { status: 'active' } }),
        ev('2', 'p0', 'p0', 'control', '새 segment', '일정 크기나 시간을 넘으면 새 segment가 만들어진다', { p0: { status: 'active', items: [...segs(), chip('s3', '새 active segment', 'new')].map((c) => (c.id === 's2' ? { ...c, label: 'segment', tone: 'default' as const } : c)) } }),
        ev('3', 'p0', 'p0', 'control', '오래된 segment 삭제', '가장 오래된 segment가 파일 단위로 삭제된다', { p0: { status: 'active', items: [chip('s0', 'segment (가장 오래됨)', 'expired'), chip('s1', 'segment'), chip('s2', 'segment'), chip('s3', 'active segment', 'new')] } }),
      ],
      note: '`.log`, `.index`, `.timeindex` 세 파일이 하나의 segment를 이룹니다. 기본 1GB 또는 7일 단위로 새 segment를 만듭니다.',
    },
    {
      id: 's7',
      title: '리더가 요청을 받고 팔로워가 복제한다',
      detail: [
        'replication-factor 3, 파티션 1개이면 Broker1이 partition0의 Leader이고 Broker2와 Broker3이 Follower입니다. Leader가 produce/consume 요청을 처리하고, Follower는 Leader로부터 partition을 복제해 저장합니다.',
      ],
      enter: enter(replicaView, ['p0-p1']),
      events: [
        ev('1', 'producer', 'p0', 'request', 'produce', 'Producer의 요청을 Leader인 Broker1이 받는다', { p0: { status: 'leader', items: [...offsets(6), chip('n', '새 메시지', 'new')] } }),
        ev('2', 'p0', 'p1', 'replicate', '복제', 'Broker2가 Leader로부터 같은 데이터를 복제해 간다', { p1: { status: 'follower', items: [...offsets(6), chip('n', '새 메시지', 'committed')] } }),
        ev('3', 'p0', 'p2', 'replicate', '복제', 'Broker3도 Leader로부터 같은 데이터를 복제해 간다', { p2: { status: 'follower', items: [...offsets(6), chip('n', '새 메시지', 'committed')] } }),
        ev('4', 'p1', 'p1', 'control', 'ISR', 'Leader와 동기화된 replica들이 ISR이 된다', { p1: { sublabel: 'Follower · ISR' }, p2: { sublabel: 'Follower · ISR' } }),
      ],
    },
    {
      id: 's8',
      title: '리더에 장애가 나면 ISR에서 새 리더를 뽑는다',
      detail: [
        'ISR은 복제가 잘 되어 Leader와 동기화된 replica들입니다. Leader에 장애가 나면 ISR 중에서 새로운 Leader를 선출하므로, 일부 브로커에 문제가 생겨도 메시지 유실 없이 동작합니다.',
      ],
      enter: enter({ ...replicaView, p1: { ...replicaView.p1, sublabel: 'Follower · ISR' }, p2: { ...replicaView.p2, sublabel: 'Follower · ISR' } }, ['p0-p1']),
      events: [
        ev('1', 'p0', 'p0', 'error', '장애', 'Leader인 Broker1에 장애가 난다', { p0: { status: 'error', sublabel: '장애' } }),
        ev('2', 'p1', 'p1', 'control', '새 Leader', 'ISR에 있던 Broker2가 새로운 Leader로 선출된다', { p1: { status: 'leader', sublabel: 'Leader' } }, { 'p0-p1': { hidden: true }, 'p1-p2': { hidden: false } }),
        ev('3', 'p1', 'p2', 'replicate', '복제', 'Broker3이 새 Leader로부터 복제를 이어 간다', { p2: { status: 'follower' } }),
      ],
      note: 'replication-factor는 보통 3을 추천하며, broker 수보다 클 수는 없습니다.',
    },
    {
      id: 's9',
      title: '메타데이터 관리가 Zookeeper에서 KRaft로',
      detail: [
        'Zookeeper는 카프카에 필요한 메타데이터를 관리하던 별도 클러스터였지만, 운영 복잡성 등으로 은퇴하였습니다. KRaft는 Kafka cluster 내부의 일부 노드가 그 역할을 맡습니다.',
      ],
      enter: enter(
        { p0: { label: 'Broker1', sublabel: 'Kafka cluster', items: [] }, p1: { label: 'Broker2', sublabel: 'Kafka cluster', items: [] }, p2: { label: 'Broker3', sublabel: 'Kafka cluster', items: [] }, ctrl: { status: 'active' } },
        ['ctrl-p2'],
      ),
      events: [
        ev('1', 'ctrl', 'p2', 'control', '메타데이터', 'Kafka cluster 바깥의 Zookeeper cluster가 메타데이터를 관리한다'),
        ev('2', 'ctrl', 'ctrl', 'error', '은퇴', 'Zookeeper가 운영 복잡성, 스케일링 등 이슈로 은퇴한다', { ctrl: { status: 'removed', sublabel: '은퇴' } }),
        ev('3', 'p2', 'p2', 'control', 'KRaft', 'Kafka cluster 안의 일부 노드가 메타데이터 관리를 맡는다', { ctrl: { status: 'hidden' }, p2: { status: 'active', sublabel: 'KRaft · 메타데이터 관리', items: [chip('k', '메타데이터 관리', 'new')] } }, { 'ctrl-p2': { hidden: true } }),
      ],
      note: 'KRaft에서는 Zookeeper cluster를 따로 구축하고 관리할 필요가 없습니다.',
    },
  ],
  summary: {
    points: [
      'Kafka cluster는 브로커의 집합이고, 토픽은 partition 단위로 여러 브로커에 분산 저장됩니다.',
      'partitioner가 고른 파티션 하나의 끝에 메시지가 immutable로 append되고, offset은 파티션마다 0부터 증가합니다.',
      '같은 그룹의 consumer들은 파티션을 나눠 맡고, offset은 그룹 단위로 관리되어 다른 그룹은 같은 topic을 독립적으로 읽습니다.',
      'Log는 segment 파일로 나뉘어 active segment에만 쓰이고, 가장 오래된 segment부터 삭제됩니다.',
      'Leader가 요청을 받고 Follower가 복제하며, Leader 장애 시 ISR에서 새 Leader를 뽑습니다. 메타데이터 관리는 Zookeeper에서 KRaft로 옮겨 갔습니다.',
    ],
  },
}

export default lesson
