// 3편 프로듀서와 레코드 — 사실은 content/kafka-producer-record/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 100, y: 300, sublabel: '애플리케이션' },
  { id: 'ser', label: 'Serializer', kind: 'code', x: 290, y: 110, w: 160, sublabel: 'serialization' },
  { id: 'part', label: 'partitioning', kind: 'code', x: 520, y: 110, w: 170, sublabel: '어느 partition으로?' },
  { id: 'acc', label: 'Accumulator', kind: 'memory', x: 440, y: 310, w: 300, sublabel: '토픽·파티션별 deque' },
  { id: 'sender', label: 'Sender thread', kind: 'thread', x: 400, y: 505, w: 220, sublabel: '백그라운드 비동기' },
  { id: 'net', label: 'NetworkClient', kind: 'app', x: 680, y: 505, w: 190, sublabel: 'InFlightRequests' },
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 885, y: 140, w: 200 },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 885, y: 300, w: 200 },
  { id: 'b2', label: 'Broker2', kind: 'broker', x: 885, y: 440, w: 200 },
]
type Id = 'producer' | 'ser' | 'part' | 'acc' | 'sender' | 'net' | 'b0' | 'b1' | 'b2'
const EDGES = ['producer-ser', 'ser-part', 'part-acc', 'acc-sender', 'sender-net', 'net-b0', 'net-b1', 'net-b2']

// 예제 클러스터: 브로커마다 Leader를 맡은 파티션
const leaders: Partial<Record<Id, NodePatch>> = {
  b0: { items: [chip('l1', 'user_updates-0 (L)'), chip('l2', 'error_logs-1 (L)')] },
  b1: { items: [chip('l1', 'user_updates-1 (L)')] },
  b2: { items: [chip('l1', 'error_logs-0 (L)')] },
}
const batches = (extra: NodeItem[] = []) => [chip('u0', 'user_updates-0 배치'), chip('e1', 'error_logs-1 배치'), ...extra]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = EDGES) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...leaders[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-producer-record',
  category: 'kafka-challenge',
  order: 3,
  title: '프로듀서와 레코드',
  subtitle: '이벤트를 Record로 만들어 send()를 부른 뒤 직렬화, 파티셔닝, Accumulator 적재, Sender thread 전송을 거쳐 브로커에 도착하는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-ser', from: 'producer', to: 'ser', label: 'send(record)' },
    { id: 'ser-part', from: 'ser', to: 'part' },
    { id: 'part-acc', from: 'part', to: 'acc', label: 'append()' },
    { id: 'acc-sender', from: 'acc', to: 'sender', label: 'drain()' },
    { id: 'sender-net', from: 'sender', to: 'net' },
    { id: 'net-b0', from: 'net', to: 'b0', dashed: true },
    { id: 'net-b1', from: 'net', to: 'b1', dashed: true },
    { id: 'net-b2', from: 'net', to: 'b2', dashed: true },
  ],
  intro: {
    problem: 'producer.send(record)를 호출하면 레코드가 바로 브로커로 날아가는 것처럼 보이지만, 실제로는 프로듀서 안에서 여러 단계를 거친 뒤에 전송됩니다.',
    why: [
      '레코드는 직렬화되고, 파티션이 정해지고, Accumulator에 배치로 쌓였다가, 백그라운드의 Sender thread가 브로커 단위로 묶어 보냅니다. 이 흐름을 알아 두면 이후 프로듀서 설정을 이해하기 쉬워집니다.',
    ],
    goals: [
      'Record의 필드(Topic, Partition, Key, Value, Timestamp, Header)',
      'key와 value만 byte[]로 바꾸는 serialization',
      '파티션 번호, custom partitioner, key 순서로 정하는 partitioning',
      '토픽·파티션별 배치에 쌓는 Accumulator',
      'Sender thread가 브로커 단위로 묶어 보내는 ProduceRequest',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '예제 클러스터: 파티션마다 Leader가 다른 브로커에 있다',
      detail: [
        '브로커 3개에 user_updates와 error_logs 토픽이 partition 2개, replication-factor 3으로 놓여 있습니다. Leader는 user_updates-0과 error_logs-1이 Broker0, user_updates-1이 Broker1, error_logs-0이 Broker2입니다.',
      ],
      enter: enter({}, []),
      events: [
        ev('1', 'b0', 'b0', 'control', 'Leader 2개', 'Broker0이 user_updates-0과 error_logs-1의 Leader를 맡는다', { b0: { status: 'leader' } }),
        ev('2', 'b1', 'b1', 'control', 'Leader', 'Broker1이 user_updates-1의 Leader를 맡는다', { b1: { status: 'leader' } }),
        ev('3', 'b2', 'b2', 'control', 'Leader', 'Broker2가 error_logs-0의 Leader를 맡는다', { b2: { status: 'leader' } }),
      ],
      note: '이후 Sender thread가 요청을 브로커 단위로 묶을 때 이 배치가 다시 쓰입니다.',
    },
    {
      id: 's2',
      title: '이벤트를 Record로 만들어 send()를 부른다',
      detail: [
        '애플리케이션에서 발생한 이벤트를 카프카에 보내려면 Record로 변환해야 합니다. Topic과 Value에 더해 Partition, Key, Timestamp, Header는 optional이고, 채운 Record를 `producer.send(record)`로 넘깁니다.',
      ],
      enter: enter({}, ['producer-ser']),
      events: [
        ev('1', 'producer', 'producer', 'control', '이벤트 발생', 'Producer에서 이벤트가 발생한다', { producer: { status: 'active' } }),
        ev('2', 'producer', 'producer', 'data', 'Record', 'Producer가 이벤트를 Topic, Key, Value 등을 채운 Record로 만든다', { producer: { status: 'active', items: [chip('t', 'Topic'), chip('k', 'Key'), chip('v', 'Value')] } }),
        ev('3', 'producer', 'ser', 'message', 'send(record)', 'Producer가 send를 호출해 레코드를 프로듀서 내부로 넘긴다', { ser: { status: 'active' } }),
      ],
    },
    {
      id: 's3',
      title: 'Serializer가 key와 value를 byte[]로 바꾼다',
      detail: [
        '카프카는 바이트 배열만 저장하고 전송하므로 Serializer가 key와 value를 `byte[]`로 직렬화합니다. Topic과 Partition #은 그대로 남고, Consumer에서는 다시 역직렬화합니다.',
      ],
      enter: enter({ producer: { status: 'running' } }, ['producer-ser', 'ser-part']),
      events: [
        ev('1', 'ser', 'ser', 'data', 'Key → byte[]', 'Serializer가 Key를 Serialized Key로 바꾼다', { ser: { status: 'active', items: [chip('k', 'Serialized Key', 'new')] } }),
        ev('2', 'ser', 'ser', 'data', 'Value → byte[]', 'Serializer가 Value를 Serialized Value로 바꾼다', { ser: { status: 'active', items: [chip('k', 'Serialized Key', 'new'), chip('v', 'Serialized Value', 'new')] } }),
        ev('3', 'ser', 'part', 'message', '직렬화된 레코드', '직렬화된 레코드가 partitioning 단계로 넘어간다', { part: { status: 'active' } }),
      ],
      note: '기본 타입은 `org.apache.kafka.common.serialization` 패키지의 Serializer를, 사용자 정의 객체는 Avro·JSON·Protobuf·Thrift 같은 범용 라이브러리를 씁니다. Header는 Serializer가 필요 없습니다.',
    },
    {
      id: 's4',
      title: '파티션 번호, custom partitioner, key 순서로 파티션을 정한다',
      detail: [
        'partition number를 직접 명시했으면 그 번호를, custom partitioner가 있으면 그 결과를, key가 있고 무시하지 않으면 hashing(key) 결과를 씁니다. 모두 아니면 step 4에서 정합니다.',
      ],
      enter: enter({ part: { status: 'active' } }, ['ser-part']),
      events: [
        ev('1', 'part', 'part', 'control', 'partition # 없음', 'partitioning이 직접 명시한 파티션 번호가 없는지 확인한다'),
        ev('2', 'part', 'part', 'control', 'custom partitioner 없음', 'partitioning이 custom partitioner가 없는지 확인한다'),
        ev('3', 'part', 'part', 'control', 'hashing(key)', 'partitioning이 key를 hashing해 user_updates-0으로 정한다', { part: { status: 'active', items: [chip('p', 'user_updates-0', 'new')] } }),
      ],
      note: 'key도 없으면 accumulation 단계에서 정하고, 디폴트는 Sticky partitioning입니다(v2.4, 2019년부터. 그 전에는 Round Robin).',
    },
    {
      id: 's5',
      title: '같은 key는 같은 파티션에 차례로 쌓인다',
      detail: [
        '같은 key는 hashing 값이 같아 같은 partition에 저장됩니다. 같은 파티션 안에서는 순서대로 consume되므로, 순서를 보장하고 싶다면 key 설계가 중요합니다.',
      ],
      enter: enter({ part: { status: 'active' } }, ['ser-part', 'part-acc']),
      events: [
        ev('1', 'part', 'acc', 'message', 'key A', 'key A인 레코드가 hashing 결과에 따른 파티션으로 간다', { acc: { status: 'active', items: [chip('a1', 'partition 0: key A')] } }),
        ev('2', 'part', 'acc', 'message', 'key B', 'key B인 레코드는 다른 파티션으로 갈 수 있다', { acc: { status: 'active', items: [chip('a1', 'partition 0: key A'), chip('b1', 'partition 1: key B')] } }),
        ev('3', 'part', 'acc', 'message', 'key A', '다시 온 key A는 처음과 같은 파티션 뒤에 붙는다', { acc: { status: 'active', items: [chip('a1', 'partition 0: key A, key A', 'new'), chip('b1', 'partition 1: key B')] } }),
      ],
      note: 'key A가 partition 0, key B가 partition 1로 가는 것은 예시입니다.',
    },
    {
      id: 's6',
      title: 'Accumulator가 토픽·파티션별 배치에 쌓는다',
      detail: [
        'Accumulator는 Topic별, partition별로 record를 deque에 배치 단위로 저장합니다. 기존 배치에 여유가 있으면 바로 저장하고, 없거나 부족하면 새 배치를 만듭니다. 압축 설정이 있으면 append될 때 압축합니다.',
      ],
      enter: enter({ acc: { status: 'active', items: batches() } }, ['part-acc']),
      events: [
        ev('1', 'part', 'acc', 'data', 'append()', '레코드가 user_updates-0의 여유 있는 배치에 바로 저장된다', { acc: { status: 'active', items: [chip('u0', 'user_updates-0 배치 +1', 'new'), chip('e1', 'error_logs-1 배치 (가득 참)', 'warn')] } }),
        ev('2', 'part', 'acc', 'data', 'append()', 'error_logs-1로 가는 레코드는 배치가 가득 차 있어 새 배치가 필요하다'),
        ev('3', 'acc', 'acc', 'control', '새 배치', 'Accumulator가 BufferPool에서 새 배치를 만들어 저장한다', { acc: { status: 'active', items: [chip('u0', 'user_updates-0 배치 +1'), chip('e1', 'error_logs-1 배치 (가득 참)'), chip('e2', 'error_logs-1 새 배치', 'new')] } }),
      ],
      note: '같은 타이밍에 producing된 레코드를 배치로 묶어 보내는 것이 더 효율적입니다(higher throughput). 배치 개수와 채움은 예시입니다.',
    },
    {
      id: 's7',
      title: 'Sender thread가 배치를 꺼내 브로커 단위로 묶는다',
      detail: [
        '백그라운드에서 비동기로 동작하는 Sender thread가 전송 가능한 배치들을 `drain()`으로 꺼내 broker 단위로 그룹핑해 ProduceRequest를 만듭니다. user_updates-0과 error_logs-1은 Leader가 모두 Broker0이라 한 요청이 됩니다.',
      ],
      enter: enter({ acc: { status: 'active', items: batches() } }, ['acc-sender']),
      events: [
        ev('1', 'acc', 'sender', 'data', 'drain()', 'Sender thread가 Accumulator에서 전송 가능한 배치를 꺼낸다', { sender: { status: 'running' }, acc: { status: 'idle', items: [] } }),
        ev('2', 'sender', 'sender', 'control', 'group by broker', 'Sender thread가 배치를 Leader가 있는 브로커 단위로 묶는다', { sender: { status: 'running', items: [chip('r0', 'ProduceRequest → Broker0', 'new')] } }),
        ev('3', 'sender', 'sender', 'data', 'ProduceRequest', 'Broker0용 요청에 user_updates-0과 error_logs-1 배치가 함께 담긴다', { sender: { status: 'running', items: [chip('r0', 'Broker0 요청: 배치 2개', 'new')] } }),
      ],
    },
    {
      id: 's8',
      title: 'NetworkClient가 브로커별로 요청을 보낸다',
      detail: [
        'ProduceRequest는 NetworkClient를 통해 브로커로 전송됩니다(`send()`). NetworkClient 내부의 InFlightRequests는 브로커 단위로 deque를 두고 요청을 관리하며, I/O multiplexing으로 각 브로커에 보냅니다.',
      ],
      enter: enter({ sender: { status: 'running', items: [chip('r0', 'Broker0 요청: 배치 2개')] } }, ['sender-net', 'net-b0', 'net-b1', 'net-b2']),
      events: [
        ev('1', 'sender', 'net', 'request', 'send()', 'Sender thread가 ProduceRequest를 NetworkClient로 넘긴다', { net: { status: 'active', items: [chip('q0', 'broker0 deque', 'new')] }, sender: { status: 'running', items: [] } }),
        ev('2', 'net', 'net', 'control', 'InFlightRequests', 'NetworkClient가 요청을 InFlightRequests의 broker0 deque에 둔다'),
        ev('3', 'net', 'b0', 'request', 'ProduceRequest', 'NetworkClient가 I/O multiplexing으로 Broker0에 요청을 보낸다', { b0: { status: 'active' } }),
      ],
      note: '어떤 배치가 전송 가능한지와 요청 개수는 예시입니다. Broker1, Broker2로 가는 요청도 같은 방식으로 각자의 deque를 거칩니다.',
    },
  ],
  summary: {
    points: [
      '이벤트는 Record(Topic, Partition, Key, Value, Timestamp, Header)로 만들어 producer.send(record)로 넘깁니다.',
      'Serializer가 key와 value만 byte[]로 바꾸고, Header는 Serializer가 필요 없습니다.',
      '파티션은 파티션 번호, custom partitioner, hashing(key) 순서로 정하고, 모두 없으면 accumulation 단계에서 Sticky partitioning으로 정합니다.',
      'Accumulator는 토픽·파티션별 deque에 배치로 쌓고, 여유가 없으면 새 배치를 만듭니다.',
      'Sender thread가 배치를 꺼내 브로커 단위로 ProduceRequest를 만들고, NetworkClient가 InFlightRequests를 거쳐 브로커로 보냅니다.',
    ],
  },
}

export default lesson
