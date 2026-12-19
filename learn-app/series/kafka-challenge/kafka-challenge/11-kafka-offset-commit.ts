// 11편 카프카 Offset Commit — 사실은 content/kafka-offset-commit/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

// 글의 예제 클러스터: logs-0·logs-2 리더는 Broker0, logs-1 리더는 Broker1.
// __consumer_offsets-1의 리더도 Broker1이라 Broker1이 analyzer-group의 group coordinator다(예제 4).
const nodes: DiagramNode[] = [
  { id: 'c1', label: 'C1', kind: 'consumer', x: 140, y: 140, w: 230, sublabel: 'logs-0 · logs-2' },
  { id: 'c2', label: 'C2', kind: 'consumer', x: 140, y: 440, w: 230, sublabel: 'logs-1' },
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 500, y: 110, w: 210, sublabel: 'logs-0 · logs-2 리더' },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 500, y: 300, w: 210, sublabel: 'logs-1 리더 · group coordinator' },
  { id: 'b2', label: 'Broker2', kind: 'broker', x: 500, y: 490, w: 210, sublabel: '팔로워' },
  { id: 'offs', label: '__consumer_offsets-1', kind: 'topic', x: 840, y: 300, w: 250, sublabel: 'analyzer-group의 커밋' },
]
type Id = 'c1' | 'c2' | 'b0' | 'b1' | 'b2' | 'offs'
const EDGES = ['c1-b0', 'c1-b1', 'c2-b1', 'b1-offs', 'b1-b0', 'b1-b2']

const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = []) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-offset-commit',
  category: 'kafka-challenge',
  order: 11,
  title: '카프카 Offset Commit',
  subtitle: '컨슈머가 Fetch로 받은 레코드를 poll()로 꺼내고, committed offset을 group coordinator에 커밋하고, 리밸런싱 뒤 그 값으로 다시 읽기 시작하는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'c1-b0', from: 'c1', to: 'b0', label: 'Fetch' },
    { id: 'c1-b1', from: 'c1', to: 'b1', label: 'offset fetch' },
    { id: 'c2-b1', from: 'c2', to: 'b1', label: 'offset commit' },
    { id: 'b1-offs', from: 'b1', to: 'offs' },
    { id: 'b1-b0', from: 'b1', to: 'b0', dashed: true },
    { id: 'b1-b2', from: 'b1', to: 'b2', dashed: true },
  ],
  intro: {
    problem: '컨슈머는 커밋하지 않아도 position으로 계속 읽어 나갈 수 있지만, 리밸런싱이 일어나면 파티션을 새로 맡은 컨슈머는 committed offset부터 다시 읽습니다.',
    why: [
      'committed offset이 무엇이고 어디에, 누가, 어떤 형태로 저장하는지, 값이 없을 때 어떻게 동작하는지를 알아야 중복 처리와 consumer lag를 이해할 수 있습니다.',
    ],
    goals: [
      'Fetch와 FetchBuffer, max.poll.records',
      'committed offset과 position의 차이',
      '__consumer_offsets 파티션과 group coordinator',
      '리밸런싱 뒤 다시 읽는 위치와 Offset Fetch',
      'auto.offset.reset과 consumer lag',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'Fetch 한 번에 여러 파티션의 레코드를 받아 버퍼에 쌓는다',
      detail: [
        'consumer는 네트워크 I/O와 처리 효율을 높이기 위해 여러 레코드를 한 번에 Fetch해서 FetchBuffer에 저장합니다. 한 Fetch 응답에는 여러 파티션의 레코드가 담겨 있습니다.',
      ],
      enter: enter({ b0: { items: [chip('l0', 'logs-0 (L)'), chip('l2', 'logs-2 (L)')] } }, ['c1-b0']),
      events: [
        ev('1', 'c1', 'b0', 'request', 'Fetch', 'C1이 리더가 있는 Broker0에 Fetch 요청을 보낸다', { b0: { status: 'active', items: [chip('l0', 'logs-0 (L)'), chip('l2', 'logs-2 (L)')] } }),
        ev('2', 'b0', 'c1', 'response', 'logs-0 + logs-2', 'Broker0이 두 파티션의 레코드를 한 응답에 담아 돌려준다', { b0: { status: 'idle', items: [chip('l0', 'logs-0 (L)'), chip('l2', 'logs-2 (L)')] } }),
        ev('3', 'c1', 'c1', 'data', 'FetchBuffer', 'C1이 받은 레코드를 FetchBuffer에 쌓는다', { c1: { status: 'active', items: [chip('f0', 'FetchBuffer: logs-0', 'new'), chip('f2', 'FetchBuffer: logs-2', 'new')] } }),
      ],
      note: 'ClassicKafkaConsumer는 poll()을 호출한 애플리케이션 스레드가, AsyncKafkaConsumer는 백그라운드 스레드가 비동기로 fetch 요청을 보냅니다.',
    },
    {
      id: 's2',
      title: 'poll()은 버퍼에서 max.poll.records만큼만 꺼낸다',
      detail: [
        'poll()은 FetchBuffer의 레코드를 항상 한 번에 다 반환하지 않고 `max.poll.records` (500)까지만 반환합니다. 너무 많이 반환하면 `max.poll.interval.ms` 안에 처리하지 못해 문제가 생겼다고 오판할 수 있기 때문입니다.',
      ],
      enter: enter({ c1: { status: 'active', items: [chip('f0', 'FetchBuffer: logs-0'), chip('f2', 'FetchBuffer: logs-2')] } }),
      events: [
        ev('1', 'c1', 'c1', 'data', 'poll()', 'C1의 poll()이 버퍼에서 최대 max.poll.records개를 꺼낸다', { c1: { status: 'active', items: [chip('r', 'poll() 반환분', 'new'), chip('rest', '버퍼에 남은 레코드')] } }),
        ev('2', 'c1', 'c1', 'control', '처리', 'C1이 반환된 레코드를 max.poll.interval.ms 안에 처리한다', { c1: { status: 'running', items: [chip('r', '처리 중'), chip('rest', '버퍼에 남은 레코드')] } }),
        ev('3', 'c1', 'c1', 'data', '다음 poll()', '다음 poll()이 버퍼에 남은 레코드를 반환한다', { c1: { status: 'active', items: [chip('rest', '남은 레코드 반환', 'new')] } }),
      ],
      note: '처리 시간이 max.poll.interval.ms보다 길면 실무에서는 max.poll.records를 먼저 조정하길 권장합니다.',
    },
    {
      id: 's3',
      title: 'position은 poll()에서, committed offset은 commit에서 바뀐다',
      detail: [
        'position은 컨슈머 메모리의 값으로 poll() 때 반환된 가장 큰 offset + 1로 갱신됩니다. committed offset은 같은 값을 commit해야 카프카에 기록됩니다. 예제 2의 C2와 logs-1을 따라갑니다.',
      ],
      enter: enter({ c2: { items: [chip('p', 'position 0')] }, offs: { items: [chip('o', 'logs-1: -')] } }, ['c2-b1', 'b1-offs']),
      events: [
        ev('1', 'c2', 'c2', 'data', 'poll() [0, 1]', 'C2가 offset 0~1을 받아 position을 2로 바꾼다', { c2: { status: 'active', items: [chip('p', 'position 2', 'new')] } }),
        ev('2', 'c2', 'offs', 'request', 'commit 2', 'C2가 처리를 마치고 2를 커밋한다', { offs: { status: 'active', items: [chip('o', 'logs-1: 2', 'committed')] } }),
        ev('3', 'c2', 'c2', 'data', 'poll() [2, 2]', 'C2가 offset 2를 받아 position을 3으로 바꾼다', { c2: { status: 'active', items: [chip('p', 'position 3', 'new')] }, offs: { status: 'idle', items: [chip('o', 'logs-1: 2', 'committed')] } }),
        ev('4', 'c2', 'offs', 'request', 'commit 3', 'C2가 처리를 마치고 3을 커밋한다', { offs: { status: 'active', items: [chip('o', 'logs-1: 3', 'committed')] } }),
      ],
      note: 'ClassicKafkaConsumer 기준입니다. commit 요청이 실제로 거치는 길은 다음 단계에서 봅니다.',
    },
    {
      id: 's4',
      title: '그룹의 커밋은 __consumer_offsets-1에, coordinator는 Broker1',
      detail: [
        '`Math.abs(groupId.hashCode()) % offsets.topic.num.partitions`로 파티션을 정합니다. analyzer-group의 hashCode가 201이면 201 % 50 = 1이라 `__consumer_offsets-1`에 저장되고, 그 리더가 있는 Broker1이 group coordinator가 됩니다.',
      ],
      enter: enter({}, ['b1-offs']),
      events: [
        ev('1', 'b1', 'b1', 'control', '201 % 50 = 1', '파티션 계산 결과 analyzer-group의 커밋은 1번 파티션으로 간다', { offs: { status: 'active', items: [chip('o', 'analyzer-group', 'new')] } }),
        ev('2', 'b1', 'offs', 'control', '리더', 'Broker1이 __consumer_offsets-1의 리더를 맡는다', { b1: { status: 'leader' } }),
        ev('3', 'b1', 'b1', 'control', 'group coordinator', 'Broker1이 analyzer-group의 group coordinator가 된다', { b1: { status: 'leader', items: [chip('gc', 'group coordinator', 'new')] } }),
      ],
      note: '같은 컨슈머 그룹의 committed offset은 모두 같은 파티션에 기록되고, 컨슈머 그룹마다 담당 group coordinator가 있습니다.',
    },
    {
      id: 's5',
      title: 'coordinator가 기록하고 모든 ISR에 복제된 뒤 응답한다',
      detail: [
        'consumer가 group coordinator에게 offset commit 요청을 보내면, coordinator는 `__consumer_offsets`의 해당 파티션에 기록하고 모든 ISR에 복제된 뒤에 응답을 내려줍니다.',
      ],
      enter: enter({ b1: { status: 'leader', items: [chip('gc', 'group coordinator')] } }, ['c2-b1', 'b1-offs', 'b1-b0', 'b1-b2']),
      events: [
        ev('1', 'c2', 'b1', 'request', 'offset commit', 'C2가 group coordinator인 Broker1에 커밋 요청을 보낸다', { b1: { status: 'active', items: [chip('gc', 'group coordinator')] } }),
        ev('2', 'b1', 'offs', 'data', '기록', 'Broker1이 __consumer_offsets-1 리더에 레코드를 기록한다', { offs: { status: 'active', items: [chip('o', 'logs-1: 3', 'new')] } }),
        ev('3', 'b1', 'b0', 'replicate', '복제', 'Broker0의 팔로워로 복제된다', { b0: { status: 'follower' } }),
        ev('4', 'b1', 'b2', 'replicate', '복제', 'Broker2의 팔로워로 복제된다', { b2: { status: 'follower' } }),
        ev('5', 'b1', 'c2', 'ack', '응답', 'Broker1이 모든 ISR에 복제된 뒤 C2에게 응답한다', { offs: { status: 'idle', items: [chip('o', 'logs-1: 3', 'committed')] } }),
      ],
      note: '레코드 key는 group·topic·partition, value에는 offset·leaderEpoch·metadata·commitTimestamp가 들어갑니다. 로그 컴팩션으로 같은 key는 마지막 커밋 1개만 남습니다.',
    },
    {
      id: 's6',
      title: '리밸런싱 뒤 새 컨슈머는 committed offset부터 다시 읽는다',
      detail: [
        'logs-1의 committed offset이 100일 때 C2가 100~150을 처리하고 151을 처리하던 중 장애를 맞습니다. 리밸런싱으로 logs-1이 C1에게 가면 C1은 100부터 다시 컨슘합니다(예제 3).',
      ],
      enter: enter({ c2: { status: 'running', items: [chip('p', '100~150 처리')] }, offs: { items: [chip('o', 'logs-1: 100', 'committed')] } }, ['b1-offs']),
      events: [
        ev('1', 'c2', 'c2', 'error', '151에서 장애', 'C2가 151을 처리하던 중 장애를 맞고 메모리의 position도 사라진다', { c2: { status: 'error', items: [] } }),
        ev('2', 'b1', 'b1', 'control', '리밸런싱', '리밸런싱으로 logs-1이 C1에게 할당된다', { c1: { status: 'active', sublabel: 'logs-0 · logs-2 · logs-1', items: [chip('n', 'logs-1 새로 할당', 'new')] } }),
        ev('3', 'offs', 'c1', 'message', '100', 'C1이 알 수 있는 것은 카프카에 기록된 committed offset 100뿐이다', { c1: { status: 'active', sublabel: 'logs-0 · logs-2 · logs-1', items: [chip('n', 'logs-1: 100부터', 'warn')] } }),
      ],
      note: '이미 처리된 100~150의 레코드도 C1이 다시 컨슘하게 됩니다. C1이 100을 받아 오는 길은 다음 단계의 Offset Fetch입니다.',
    },
    {
      id: 's7',
      title: '새로 할당받은 뒤 한 번만 offset fetch를 보낸다',
      detail: [
        'consumer는 파티션을 새로 할당받은 뒤 처음 컨슘할 때만 group coordinator로 offset fetch를 보내고, 응답의 offset을 position에 저장합니다. 이후에는 position으로 레코드를 Fetch합니다.',
      ],
      enter: enter({ c1: { status: 'active', sublabel: 'logs-0 · logs-2 · logs-1' }, c2: { status: 'removed' }, b1: { items: [chip('gc', 'group coordinator'), chip('l1', 'logs-1 (L)')] }, offs: { items: [chip('o', 'logs-1: 100', 'committed')] } }, ['c1-b1', 'b1-offs']),
      events: [
        ev('1', 'c1', 'b1', 'request', 'offset fetch', 'C1이 group coordinator인 Broker1에 offset fetch를 보낸다', { b1: { status: 'active', items: [chip('gc', 'group coordinator'), chip('l1', 'logs-1 (L)')] } }),
        ev('2', 'b1', 'c1', 'response', '100', 'Broker1이 logs-1의 committed offset 100을 돌려준다', { c1: { status: 'active', sublabel: 'logs-0 · logs-2 · logs-1', items: [chip('p', 'position 100', 'new')] } }),
        ev('3', 'c1', 'b1', 'request', 'Fetch(100)', 'C1이 position 100으로 logs-1 리더에 Fetch를 보낸다', { b1: { status: 'idle', items: [chip('gc', 'group coordinator'), chip('l1', 'logs-1 (L)')] } }),
        ev('4', 'b1', 'c1', 'response', '레코드', 'Broker1이 100부터 레코드를 돌려주고 이후 Fetch에는 offset fetch가 없다', { c1: { status: 'running', sublabel: 'logs-0 · logs-2 · logs-1', items: [chip('p', 'poll()마다 position 갱신')] } }),
      ],
      note: '예제 클러스터에서는 coordinator와 logs-1의 리더가 모두 Broker1이지만, 두 요청은 각각 coordinator와 파티션 리더에게 가는 것입니다.',
    },
    {
      id: 's8',
      title: 'committed offset이 없거나 레코드가 지워졌으면 auto.offset.reset',
      detail: [
        '그룹이 처음 시작했거나 오프셋 보관 기간이 지나 committed offset이 없을 때, 또는 그룹이 멈춘 사이 레코드가 지워져 가리키는 레코드가 없을 때는 `auto.offset.reset` (latest)에 따라 동작합니다.',
      ],
      enter: enter({ c1: { status: 'idle' }, c2: { status: 'hidden' }, offs: { items: [chip('o', 'committed offset 없음', 'expired')] } }, ['b1-offs']),
      events: [
        ev('1', 'offs', 'offs', 'control', '없음', '__consumer_offsets-1에 committed offset이 없다'),
        ev('2', 'c1', 'c1', 'control', 'latest', '기본값 latest면 C1이 가장 최근 오프셋 + 1부터 읽는다', { c1: { status: 'active', items: [chip('r', 'latest: 최근 + 1', 'new')] } }),
        ev('3', 'c1', 'c1', 'control', 'earliest', 'earliest라면 C1이 남아 있는 가장 오래된 오프셋부터 읽는다', { c1: { status: 'active', items: [chip('r', 'earliest: 가장 오래된', 'new')] } }),
        ev('4', 'c1', 'c1', 'error', 'none', 'none이라면 NoOffsetForPartitionException으로 C1이 실패한다', { c1: { status: 'error', items: [chip('r', 'none: 예외', 'warn')] } }),
      ],
      note: 'by_duration은 현재 시각 기준 지정한 시간 이전의 오프셋으로 리셋합니다(KIP-1106, v4.0.0부터). 오프셋 보관 기간은 offsets.retention.minutes (7days)입니다.',
    },
    {
      id: 's9',
      title: 'consumer lag는 LEO에서 committed offset을 뺀 값',
      detail: [
        'Lag는 컨슈머가 아직 따라가지 못하고 밀려 있는 메시지 수로, LEO − committed offset입니다. 강의 슬라이드의 logs-0 예시는 committed offset 3, current position 8, LEO 14라 lag는 11입니다.',
      ],
      enter: enter({ c1: { items: [chip('p', 'current position 8')] }, b0: { items: [chip('l0', 'logs-0 (L): LEO 14')] }, c2: { status: 'hidden' } }, ['c1-b0']),
      events: [
        ev('1', 'b0', 'b0', 'control', 'LEO 14', 'Broker0의 logs-0 리더 끝 오프셋이 14다', { b0: { status: 'active', items: [chip('l0', 'logs-0 (L): LEO 14')] } }),
        ev('2', 'offs', 'offs', 'control', 'committed 3', '카프카 측에 기록된 logs-0의 committed offset은 3이다', { offs: { status: 'active', items: [chip('o', 'logs-0: 3', 'committed')] } }),
        ev('3', 'b0', 'c1', 'control', 'lag 11', 'C1의 logs-0 lag는 14 − 3 = 11이다', { c1: { status: 'active', items: [chip('p', 'current position 8'), chip('lag', 'lag 11', 'warn')] } }),
      ],
      note: 'lag가 계속 증가하면 컨슈머 수나 파티션 수를 늘리거나, 처리 로직·리밸런싱·네트워크를 점검합니다. current position은 컨슈머 메모리에만 있어 lag 계산에는 카프카 측 값을 씁니다.',
    },
  ],
  summary: {
    points: [
      '컨슈머는 여러 파티션의 레코드를 한 번에 Fetch해 FetchBuffer에 쌓고, poll()은 max.poll.records까지만 꺼냅니다.',
      'position은 컨슈머 메모리에서 poll() 때, committed offset은 commit 때 카프카에 기록됩니다. 둘 다 가장 큰 offset + 1입니다.',
      'committed offset은 groupId hashing으로 정한 __consumer_offsets 파티션에 저장되고, 그 리더가 있는 브로커가 group coordinator입니다.',
      'coordinator는 기록 뒤 모든 ISR에 복제된 다음 응답합니다.',
      '리밸런싱 뒤 새 컨슈머는 offset fetch로 committed offset을 받아 그 위치부터 읽고, 값이 없거나 레코드가 지워졌으면 auto.offset.reset을 따릅니다.',
      'consumer lag는 LEO − committed offset입니다.',
    ],
  },
}

export default lesson
