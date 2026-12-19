// 12편 카프카 Auto Commit — 사실은 content/kafka-auto-commit/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

// 글의 예제 그대로: logs-0·logs-2 Leader는 Broker0, analyzer-group의 coordinator는 Broker1.
// C1이 logs-0·logs-2, C2가 logs-1을 맡는다.
const nodes: DiagramNode[] = [
  { id: 'c1', label: 'C1', kind: 'consumer', x: 150, y: 290, w: 230, sublabel: 'logs-0 · logs-2' },
  { id: 'c2', label: 'C2', kind: 'consumer', x: 150, y: 500, w: 230, sublabel: 'logs-1' },
  { id: 'buf', label: 'FetchBuffer', kind: 'memory', x: 500, y: 120, w: 260, sublabel: 'C1 내부' },
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 850, y: 120, w: 230, sublabel: 'logs-0 · logs-2 Leader' },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 850, y: 470, w: 230, sublabel: 'group coordinator' },
]
type Id = 'c1' | 'c2' | 'buf' | 'b0' | 'b1'
const EDGES = ['c1-b0', 'b0-buf', 'buf-c1', 'c1-b1', 'c1-c2', 'c2-b1']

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

const pos = (a: string, b: string) => [chip('p0', `position logs-0: ${a}`), chip('p2', `position logs-2: ${b}`)]
const committed = (tone: NodeItem['tone'] = 'committed') => [chip('k0', 'logs-0: 1000', tone), chip('k2', 'logs-2: 0', tone)]

const lesson: Lesson = {
  id: 'kafka-auto-commit',
  category: 'kafka-challenge',
  order: 12,
  title: '카프카 Auto Commit',
  subtitle: 'enable.auto.commit=true일 때 poll() 안에서 AutoCommit이 언제 어떤 position을 커밋하는지 네 번의 poll()로 따라가고, C1이 죽었을 때 생기는 중복과 at-least-once가 깨지는 경우를 봅니다.',
  nodes,
  edges: [
    { id: 'c1-b0', from: 'c1', to: 'b0', dashed: true, label: 'Fetch' },
    { id: 'b0-buf', from: 'b0', to: 'buf' },
    { id: 'buf-c1', from: 'buf', to: 'c1' },
    { id: 'c1-b1', from: 'c1', to: 'b1', dashed: true },
    { id: 'c1-c2', from: 'c1', to: 'c2', dashed: true, label: '리밸런싱' },
    { id: 'c2-b1', from: 'c2', to: 'b1', dashed: true, label: 'OffsetFetch' },
  ],
  intro: {
    problem: '자동 커밋을 켜면 코드에 commit이 보이지 않습니다. 개발자가 챙기지 않아도 poll() 호출과 연동되어 내부적으로 자동으로 커밋하기 때문입니다.',
    why: [
      'poll() 안에서 AutoCommit이 position 갱신보다 먼저 일어나기 때문에, 커밋되는 값은 직전 poll까지 반환된 position이 됩니다. 이 순서를 알아야 중복이나 유실이 생기는 자리가 보입니다.',
    ],
    goals: [
      'poll() 내부 흐름: Group join/rebalance, AutoCommit, position 확인, Fetch',
      'committed offset이 없을 때 OffsetFetch와 ListOffsets로 position을 정하는 과정',
      'auto.commit.interval.ms가 지났을 때만 일어나는 AutoCommit',
      '컨슈머가 죽었을 때 committed offset부터 다시 컨슘해 생기는 중복(at-least-once)',
      '비동기 처리와 close()에서 at-least-once가 깨지는 경우',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '예제: C1이 logs-0과 logs-2를 맡는다',
      detail: [
        '`analyzer-group`의 C1은 `logs-0`과 `logs-2`를, C2는 `logs-1`을 할당받습니다. 두 파티션의 Leader는 Broker0, group coordinator는 Broker1입니다. `max.poll.records`는 500, `auto.commit.interval.ms`는 5초이고 라운드마다 로직은 3초가 걸립니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'c1', 'c1', 'control', '할당', 'C1이 logs-0과 logs-2를 할당받는다', { c1: { status: 'active', items: [chip('a', 'logs-0'), chip('b', 'logs-2')] } }),
        ev('2', 'c2', 'c2', 'control', '할당', 'C2가 logs-1을 할당받는다', { c2: { status: 'active', items: [chip('a', 'logs-1')] } }),
        ev('3', 'b1', 'b1', 'control', 'coordinator', 'Broker1이 analyzer-group의 offset fetch와 offset commit 요청을 처리한다', { b1: { status: 'leader' } }),
      ],
    },
    {
      id: 's2',
      title: '첫 번째 poll(): committed offset이 없어 오프셋을 리셋한다',
      detail: [
        '최초라 AutoCommit은 생략하고, position 자체가 없어 3.1 OffsetFetch로 coordinator에 committed offset을 요청합니다. No committed offset 응답을 받으면 3.2 ListOffsets로 오프셋을 리셋해 `logs-0 : 0`, `logs-2 : 0`을 position에 저장합니다.',
      ],
      enter: enter({ c1: { status: 'running' } }, ['c1-b1', 'c1-b0']),
      events: [
        ev('1', 'c1', 'b1', 'request', 'OffsetFetch', 'C1이 coordinator에 committed offset을 요청한다', { b1: { status: 'active' } }),
        ev('2', 'b1', 'c1', 'response', 'No committed offset', 'coordinator가 아직 커밋된 값이 없다고 답한다', { b1: { status: 'idle' } }),
        ev('3', 'c1', 'b0', 'request', 'ListOffsets', 'C1이 Broker0에 오프셋을 요청해 리셋한다', { b0: { status: 'active' } }),
        ev('4', 'b0', 'c1', 'response', 'logs-0 : 0, logs-2 : 0', 'C1이 받은 오프셋을 position에 저장한다', { b0: { status: 'idle' }, c1: { status: 'running', items: pos('0', '0') } }),
      ],
    },
    {
      id: 's3',
      title: '첫 번째 poll(): Fetch 응답을 담고 500개를 꺼낸다',
      detail: [
        'FetchBuffer가 비어 있어 `fetch(0)`, `fetch(0)`을 보내고, `logs-0`은 [0, 999], `logs-2`는 [0, 498]이 FetchBuffer에 저장됩니다. `max.poll.records`(500)만큼 `logs-0`의 0~499를 꺼내 position을 500으로 갱신하고 반환합니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('0', '0') } }, ['c1-b0', 'b0-buf', 'buf-c1']),
      events: [
        ev('1', 'c1', 'b0', 'request', 'fetch(0) × 2', 'C1이 position을 기준으로 두 파티션의 레코드를 요청한다', { b0: { status: 'active' } }),
        ev('2', 'b0', 'buf', 'data', '[0, 999] · [0, 498]', 'Fetch 응답이 FetchBuffer에 저장된다', { b0: { status: 'idle' }, buf: { status: 'active', items: [chip('a', 'logs-0 0~499'), chip('b', 'logs-0 500~999'), chip('c', 'logs-2 0~498')] } }),
        ev('3', 'buf', 'c1', 'data', 'logs-0 0~499', 'C1이 500개를 꺼내고 logs-0 position을 500으로 갱신한다', { buf: { status: 'idle', items: [chip('b', 'logs-0 500~999'), chip('c', 'logs-2 0~498')] }, c1: { status: 'running', items: pos('500', '0') } }),
      ],
      note: 'C1이 fetch할 브로커는 Broker0뿐인데 Broker0에서 읽어 온 레코드가 아직 버퍼에 있어, 7번의 미리 보내는 Fetch는 하지 않습니다.',
    },
    {
      id: 's4',
      title: '두 번째 poll(): 5초가 지나지 않아 AutoCommit을 건너뛴다',
      detail: [
        '`auto.commit.interval.ms`(5초)를 지나지 않아 AutoCommit은 하지 않습니다. FetchBuffer에 남은 `logs-0`의 500~999를 꺼내 position을 1000으로 갱신하고 반환합니다. coordinator에는 아직 committed offset이 없습니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('500', '0') }, buf: { items: [chip('b', 'logs-0 500~999'), chip('c', 'logs-2 0~498')] } }, ['buf-c1', 'c1-b1']),
      events: [
        ev('1', 'c1', 'c1', 'control', 'AutoCommit 안 함', 'C1이 5초를 지나지 않아 AutoCommit을 건너뛴다'),
        ev('2', 'buf', 'c1', 'data', 'logs-0 500~999', 'C1이 버퍼에서 500개를 꺼내고 logs-0 position을 1000으로 갱신한다', { buf: { status: 'idle', items: [chip('c', 'logs-2 0~498')] }, c1: { status: 'running', items: pos('1000', '0') } }),
      ],
    },
    {
      id: 's5',
      title: '세 번째 poll(): AutoCommit 다음에 position이 바뀐다',
      detail: [
        'AutoCommit이 직전 poll까지 반환된 position인 `logs-0:1000`, `logs-2:0`을 커밋합니다. 그다음 `logs-2`의 0~498을 꺼내 position을 499로 갱신하고, 버퍼가 비어 `fetch(1000)`, `fetch(499)`를 미리 보냅니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('1000', '0') }, buf: { items: [chip('c', 'logs-2 0~498')] } }, ['c1-b1', 'buf-c1', 'c1-b0', 'b0-buf']),
      events: [
        ev('1', 'c1', 'b1', 'request', 'OffsetCommit', 'C1이 logs-0:1000, logs-2:0을 coordinator에 커밋한다', { b1: { status: 'active', items: committed('new') } }),
        ev('2', 'buf', 'c1', 'data', 'logs-2 0~498', 'C1이 남은 499개를 꺼내고 logs-2 position을 499로 갱신한다', { b1: { status: 'leader', items: committed() }, buf: { status: 'idle', items: [] }, c1: { status: 'running', items: pos('1000', '499') } }),
        ev('3', 'c1', 'b0', 'request', 'fetch(1000) · fetch(499)', 'C1이 응답을 기다리지 않고 다음 라운드용 Fetch를 미리 보낸다', { b0: { status: 'active' } }),
        ev('4', 'b0', 'buf', 'data', '[1000, 1401] · [499, 1001]', '로직을 처리하는 동안 Fetch 응답이 비동기로 FetchBuffer에 저장된다', { b0: { status: 'idle' }, buf: { status: 'active', items: [chip('a', 'logs-0 1000~1401', 'new'), chip('b', 'logs-2 499~1001', 'new')] } }),
      ],
      note: 'Heartbeat thread나 background thread에서 fetch 응답을 비동기로 처리할 수 있습니다.',
    },
    {
      id: 's6',
      title: '네 번째 poll(): position과 committed offset이 벌어진다',
      detail: [
        'AutoCommit은 5초를 지나지 않아 건너뜁니다. 버퍼에서 `logs-0`의 1000~1401과 `logs-2`의 499~596을 꺼내 position은 1402, 597이 되지만, committed offset은 여전히 1000과 0입니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('1000', '499') }, b1: { status: 'leader', items: committed() }, buf: { items: [chip('a', 'logs-0 1000~1401'), chip('b', 'logs-2 499~1001')] } }, ['buf-c1', 'c1-b1']),
      events: [
        ev('1', 'c1', 'c1', 'control', 'AutoCommit 안 함', 'C1이 5초를 지나지 않아 AutoCommit을 건너뛴다'),
        ev('2', 'buf', 'c1', 'data', '500개', 'C1이 logs-0 1000~1401과 logs-2 499~596을 꺼낸다', { buf: { status: 'idle', items: [chip('b', 'logs-2 597~1001')] }, c1: { status: 'running', items: pos('1402', '597') } }),
        ev('3', 'b1', 'b1', 'control', '1000 · 0', 'coordinator의 committed offset은 그대로 남아 있다', { b1: { status: 'leader', items: committed('warn') } }),
      ],
      note: '5초를 지났다면 직전 poll까지 반환된 position인 logs-0:1000, logs-2:499가 커밋되었을 것입니다.',
    },
    {
      id: 's7',
      title: 'C1이 죽으면 C2가 committed offset부터 다시 컨슘한다',
      detail: [
        '다음 poll() 순간 C1이 죽어 모든 파티션이 C2에게 리밸런싱되면, C2는 OffsetFetch로 committed offset을 받아 `logs-0`을 1000번부터, `logs-2`를 0번부터 컨슘합니다. C1이 처리한 레코드가 한 번 더 처리됩니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('1402', '597') }, c2: { status: 'running', items: [chip('a', 'logs-1')] }, b1: { status: 'leader', items: committed() } }, ['c1-c2', 'c2-b1']),
      events: [
        ev('1', 'c1', 'c2', 'control', '리밸런싱', 'C1이 죽고 logs-0과 logs-2가 C2에게 넘어간다', { c1: { status: 'error', items: [] }, c2: { status: 'active', items: [chip('a', 'logs-1'), chip('b', 'logs-0'), chip('c', 'logs-2')] } }),
        ev('2', 'c2', 'b1', 'request', 'OffsetFetch', 'C2가 새로 받은 파티션의 committed offset을 요청한다', { b1: { status: 'active', items: committed() } }),
        ev('3', 'b1', 'c2', 'response', '1000 · 0', 'C2가 logs-0은 1000번, logs-2는 0번부터 컨슘한다', { b1: { status: 'leader' }, c2: { status: 'running', items: [chip('a', 'logs-1'), chip('b', 'logs-0 1000~1401 다시', 'warn'), chip('c', 'logs-2 0~596 다시', 'warn')] } }),
      ],
      note: '빠지는 레코드는 없지만 중복 처리가 생깁니다. 이를 at-least-once라고 부릅니다.',
    },
    {
      id: 's8',
      title: 'at-least-once가 깨지는 두 경우',
      detail: [
        '컨슈머 로직을 개별 스레드에서 비동기로 수행하면 처리 중에 다음 poll()의 AutoCommit이 커밋합니다. `close()`는 현재 position을 기준으로 AutoCommit 요청을 보내므로, 다 처리하기 전에 호출되면 처리하지 못한 레코드까지 커밋됩니다.',
      ],
      enter: enter({ c1: { status: 'running', items: pos('1402', '597') }, b1: { status: 'leader', items: committed() } }, ['c1-b1']),
      events: [
        ev('1', 'c1', 'c1', 'control', '처리 중', 'C1이 네 번째 poll()이 반환한 레코드를 아직 처리하고 있다'),
        ev('2', 'c1', 'b1', 'request', 'close()', 'C1이 현재 position 기준으로 logs-0:1402, logs-2:597을 커밋한다', { b1: { status: 'active', items: [chip('k0', 'logs-0: 1402', 'warn'), chip('k2', 'logs-2: 597', 'warn')] } }),
        ev('3', 'c1', 'c1', 'error', '유실', '처리하지 못한 레코드는 다시 컨슘되지 않는다', { c1: { status: 'stopped', items: [] } }),
      ],
      note: 'Spring Kafka에서는 enable.auto.commit=true일 때 spring.kafka.listener.immediate-stop=true이면 같은 문제가 생깁니다. close() 그림의 값은 네 번째 poll() 상태를 예시로 쓴 것입니다.',
    },
  ],
  summary: {
    points: [
      'poll() 호출이 AutoCommit을 트리거하고, AutoCommit 요청을 만든 뒤에 FetchBuffer에서 꺼내며 position을 갱신합니다.',
      '그래서 AutoCommit은 직전 poll까지 반환된 position을 커밋하고, auto.commit.interval.ms를 지났을 때만 일어납니다.',
      '호출 스레드에서 동기로 처리하면 처리되지 않은 레코드가 커밋되지 않지만, 컨슈머가 죽으면 중복 처리될 수 있습니다(at-least-once).',
      '로직을 개별 스레드에서 비동기로 수행하거나, 다 처리하기 전에 close()가 호출되면 at-least-once가 보장되지 않습니다.',
      '실 서비스에서는 auto commit을 권장하지 않으며, Spring Kafka는 v2.3부터 enable.auto.commit=false로 실행합니다.',
    ],
  },
}

export default lesson
