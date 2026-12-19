// 4편 카프카 프로듀서의 주요 설정 — 사실은 content/kafka-producer-config/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 110, y: 300, w: 200, sublabel: 'producer.send(record)' },
  { id: 'ser', label: 'serializer · partitioner', kind: 'code', x: 350, y: 120, w: 230, sublabel: 'byte[] · 목적지 partition' },
  { id: 'acc', label: 'Accumulator', kind: 'memory', x: 350, y: 300, w: 230, sublabel: 'partition별 batch' },
  { id: 'pool', label: 'BufferPool', kind: 'memory', x: 350, y: 490, w: 230, sublabel: 'buffer.memory 32MB' },
  { id: 'sender', label: 'Sender thread', kind: 'thread', x: 590, y: 300, w: 170, sublabel: 'NetworkClient' },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 860, y: 130, w: 220, sublabel: 'user_updates-0 (L)' },
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 860, y: 300, w: 220, sublabel: 'user_updates-0 (F)' },
  { id: 'b2', label: 'Broker2', kind: 'broker', x: 860, y: 470, w: 220, sublabel: 'user_updates-0 (F)' },
]
type Id = 'producer' | 'ser' | 'acc' | 'pool' | 'sender' | 'b1' | 'b0' | 'b2'
const EDGES = ['producer-ser', 'ser-acc', 'pool-acc', 'acc-sender', 'sender-b1', 'b1-b0', 'b0-b2', 'producer-b1']
const FLOW = ['producer-ser', 'ser-acc', 'pool-acc', 'acc-sender', 'sender-b1']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  acc: { items: [chip('a0', 'user_updates-0'), chip('a1', 'error_logs-1')] },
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

const lesson: Lesson = {
  id: 'kafka-producer-config',
  category: 'kafka-challenge',
  order: 4,
  title: '카프카 프로듀서의 주요 설정',
  subtitle: '레코드가 직렬화·파티셔닝·배치·전송을 거치는 동안 단계마다 어떤 설정이 무엇을 제한하는지 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-ser', from: 'producer', to: 'ser' },
    { id: 'ser-acc', from: 'ser', to: 'acc' },
    { id: 'pool-acc', from: 'pool', to: 'acc', label: 'allocate()' },
    { id: 'acc-sender', from: 'acc', to: 'sender' },
    { id: 'sender-b1', from: 'sender', to: 'b1' },
    { id: 'b1-b0', from: 'b1', to: 'b0', label: '복제' },
    { id: 'b0-b2', from: 'b0', to: 'b2', label: '복제' },
    { id: 'producer-b1', from: 'producer', to: 'b1', dashed: true, hidden: true },
  ],
  intro: {
    problem: '프로듀서 설정은 이름이 비슷하고 개수가 많아서, 따로 외우면 어떤 값이 어느 시점을 제한하는지 헷갈립니다.',
    why: [
      '레코드는 producer.send()에서 직렬화와 파티셔닝을 거쳐 Accumulator의 배치에 담기고, Sender thread가 브로커별로 묶어 보냅니다. 설정은 이 단계마다 걸려 있어서, 레코드가 어디에 머무는 동안의 값인지로 나누면 정리가 됩니다.',
    ],
    goals: [
      'bootstrap.servers로 전체 브로커 목록을 받아오는 모습',
      'batch.size와 linger.ms 중 먼저 닿는 쪽에서 배치를 보내는 흐름',
      'BufferPool이 가득 차면 send()가 max.block.ms 동안 블락되는 경우',
      'acks=all에서 ISR 복제 뒤에 ACK가 오는 흐름',
      '재시도와 in-flight 요청 때문에 순서가 뒤바뀌는 경우',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'bootstrap.servers 중 하나만 연결되면 전체 목록을 받는다',
      detail: [
        '`bootstrap.servers`에는 브로커 리스트를 host:port 형태로 적습니다. 모든 브로커를 적을 필요는 없고, 하나만 연결되면 전체 브로커 목록을 받아옵니다. 하나만 적으면 그 브로커가 다운됐을 때 문제가 되므로 두 개 이상을 권장합니다.',
      ],
      code: 'put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);\nput(ProducerConfig.CLIENT_ID_CONFIG, clientId);',
      enter: enter({ producer: { status: 'active' } }, ['producer-b1']),
      events: [
        ev('1', 'producer', 'b1', 'request', '연결', 'Producer가 목록에 적힌 브로커 하나와 연결한다', { b1: { status: 'active' } }),
        ev('2', 'b1', 'producer', 'response', '브로커 목록', '연결된 브로커가 전체 브로커 목록을 돌려준다', { producer: { status: 'active', items: [chip('l', 'Broker0 · 1 · 2 목록', 'new')] } }),
        ev('3', 'producer', 'producer', 'control', 'client.id', 'Producer가 `client.id`로 붙인 이름이 브로커 로그와 metrics에 남는다', { producer: { status: 'running', items: [chip('l', 'Broker0 · 1 · 2 목록'), chip('c', 'AD-service-producer')] } }),
      ],
    },
    {
      id: 's2',
      title: 'key와 value를 byte[]로 바꾸고 partition을 정한다',
      detail: [
        '브로커는 key와 value를 byte[]로만 저장하므로 `key.serializer`와 `value.serializer`를 지정합니다. 목적지 partition은 직접 명시한 번호, custom partitioner, `hashing(key)`, Sticky partitioning 순서로 정해집니다.',
      ],
      enter: enter({ producer: { status: 'active' } }),
      events: [
        ev('1', 'producer', 'ser', 'data', 'record', 'Producer가 key만 있는 레코드를 넘긴다', { ser: { status: 'active' } }),
        ev('2', 'ser', 'ser', 'control', 'byte[]', 'Serializer가 key와 value를 byte[]로 직렬화한다', { ser: { status: 'active', items: [chip('k', 'Serialized Key'), chip('v', 'Serialized Value')] } }),
        ev('3', 'ser', 'ser', 'control', 'hashing(key)', 'partition 번호도 custom partitioner도 없어 `hashing(key)`가 partition을 정한다', { ser: { status: 'running', items: [chip('k', 'Serialized Key'), chip('v', 'Serialized Value'), chip('p', 'user_updates-0', 'new')] } }),
      ],
      note: '`partitioner.ignore.keys`가 true이면 key를 쓰지 않습니다. custom partitioner를 지정했다면 이 설정은 의미가 없습니다.',
    },
    {
      id: 's3',
      title: 'batch.size가 차거나 linger.ms가 지나면 배치를 보낸다',
      detail: [
        '같은 partition으로 가는 레코드는 배치에 모읍니다. 배치는 BufferPool에서 `batch.size`(16KB)만큼 할당받고, 다 차지 않아도 `linger.ms`(5ms)가 지나면 처리됩니다. 둘 중 먼저 닿는 쪽에서 보냅니다.',
      ],
      enter: enter({ acc: { status: 'active' } }),
      events: [
        ev('1', 'ser', 'acc', 'data', 'append()', '레코드가 user_updates-0의 배치에 append된다', { acc: { status: 'active', items: [chip('a0', 'user_updates-0 +1', 'new'), chip('a1', 'error_logs-1')] } }),
        ev('2', 'pool', 'acc', 'data', '16KB', 'BufferPool이 `batch.size`만큼 배치 메모리를 내준다', { pool: { status: 'active' } }),
        ev('3', 'acc', 'acc', 'control', 'linger.ms', '배치가 다 차지 않았지만 `linger.ms`가 지나 전송 대상이 된다', { acc: { status: 'running', items: [chip('a0', 'user_updates-0 전송 대상', 'committed'), chip('a1', 'error_logs-1')] } }),
      ],
      note: '단일 레코드가 `batch.size`보다 크면 그 크기만큼 따로 배치를 할당합니다(24KB 레코드면 24KB 배치).',
    },
    {
      id: 's4',
      title: 'BufferPool이 가득 차면 send()가 블락된다',
      detail: [
        '배치에 자리가 없으면 BufferPool에 `allocate(size, maxTimeToBlockMs)`를 요청합니다. deque의 batch, `buffer.memory` 안의 여유 공간 순으로 할당하고, 그래도 없으면 `max.block.ms`(60secs) 동안 기다리다 exception이 발생합니다.',
      ],
      enter: enter({ pool: { status: 'active', items: [chip('f', '여유 공간 없음', 'warn')] } }),
      events: [
        ev('1', 'acc', 'pool', 'request', 'allocate()', 'Accumulator가 새 배치 메모리를 요청한다', { pool: { status: 'active' } }),
        ev('2', 'pool', 'pool', 'control', 'deque · 여유 없음', 'BufferPool이 deque에도 `buffer.memory` 안에도 자리가 없음을 확인한다', { pool: { status: 'error', items: [chip('f', 'BufferPool is full', 'warn')] } }),
        ev('3', 'producer', 'producer', 'control', 'block', 'Producer의 `producer.send()`가 블락되어 여유 공간을 기다린다', { producer: { status: 'stopped', sublabel: 'send() 블락' } }),
        ev('4', 'producer', 'producer', 'error', 'exception', '`max.block.ms`가 지나도 자리가 나지 않아 exception이 발생한다', { producer: { status: 'error', sublabel: 'exception' } }),
      ],
    },
    {
      id: 's5',
      title: 'Sender thread가 브로커별로 묶어 보낸다',
      detail: [
        'Sender thread가 Accumulator에서 batch를 drain해 브로커별로 ProduceRequest에 묶습니다. 하나의 요청에 담긴 batch 크기 합의 상한이 `max.request.size`(1MB)이고, 브로커의 `message.max.bytes`와 같게 맞추는 것이 좋습니다.',
      ],
      enter: enter({ acc: { status: 'active', items: [chip('a0', 'user_updates-0', 'committed'), chip('a1', 'error_logs-1', 'committed')] } }),
      events: [
        ev('1', 'acc', 'sender', 'data', 'drain()', 'Sender thread가 전송할 batch를 drain해 온다', { sender: { status: 'active' } }),
        ev('2', 'sender', 'sender', 'control', 'group by broker', 'Sender thread가 같은 브로커로 갈 batch를 ProduceRequest 하나로 묶는다', { sender: { status: 'running', items: [chip('r', 'ProduceRequest'), chip('s', '≤ max.request.size', 'new')] } }),
        ev('3', 'sender', 'b1', 'request', 'ProduceRequest', 'NetworkClient가 리더인 Broker1로 요청을 보낸다', { b1: { status: 'leader' } }),
      ],
      note: '`send.buffer.bytes`와 `receive.buffer.bytes`는 NetworkClient가 쓰는 소켓 송·수신 버퍼 크기입니다.',
    },
    {
      id: 's6',
      title: 'acks=all이면 ISR 복제 뒤에 ACK가 온다',
      detail: [
        '`acks`는 몇 개의 replica에 복제된 뒤 ACK를 받을지 정합니다. 0은 기다리지 않고, 1은 리더 write 뒤에, all(-1)은 리더를 포함한 모든 ISR에 복제된 뒤에 ACK합니다. ISR 수가 `min.insync.replicas`보다 작으면 예외가 납니다.',
      ],
      enter: enter({ b1: { status: 'leader' }, b0: { status: 'follower' }, b2: { status: 'follower' } }, ['sender-b1', 'b1-b0', 'b0-b2']),
      events: [
        ev('1', 'sender', 'b1', 'request', 'ProduceRequest', 'Producer가 리더 Broker1에 요청을 보낸다', { b1: { status: 'leader', items: [chip('w', '리더 write', 'new')] } }),
        ev('2', 'b1', 'b0', 'replicate', '복제', 'Broker0이 리더의 데이터를 복제한다', { b0: { status: 'follower', items: [chip('w', 'write', 'committed')] } }),
        ev('3', 'b0', 'b2', 'replicate', '복제', 'Broker2도 같은 데이터를 복제한다', { b2: { status: 'follower', items: [chip('w', 'write', 'committed')] } }),
        ev('4', 'b1', 'sender', 'ack', 'ACK', 'ISR 전체에 복제된 뒤 Broker1이 ACK를 돌려준다', { sender: { status: 'running', items: [chip('a', 'ACK', 'committed')] } }),
      ],
      note: '권장 값은 replication factor 3, `min.insync.replicas` 2, `acks=all`입니다.',
    },
    {
      id: 's7',
      title: '응답이 없으면 기다렸다가 다시 보낸다',
      detail: [
        '`request.timeout.ms`(30secs) 안에 응답이 없으면 실패로 봅니다. `acks` ≠ 0이고 `retries`가 남았고 `delivery.timeout.ms`가 만료 전이며 재시도 가능한 실패라면, `retry.backoff.ms`(100ms)만큼 기다렸다가 같은 메시지를 다시 보냅니다.',
      ],
      enter: enter({ b1: { status: 'leader' } }, ['acc-sender', 'sender-b1']),
      events: [
        ev('1', 'sender', 'b1', 'request', 'ClientRequest', 'NetworkClient가 요청을 보낸다', { sender: { status: 'active' } }),
        ev('2', 'sender', 'sender', 'error', 'timeout', '`request.timeout.ms`가 지나도록 응답이 없어 실패로 간주한다', { sender: { status: 'error', items: [chip('t', 'request.timeout.ms 만료', 'warn')] } }),
        ev('3', 'sender', 'sender', 'control', 'retry.backoff.ms', '재시도 조건을 모두 만족해 `retry.backoff.ms`만큼 기다린다', { sender: { status: 'stopped', items: [chip('t', '재시도 대기')] } }),
        ev('4', 'sender', 'b1', 'request', '재전송', 'NetworkClient가 같은 메시지를 다시 보낸다', { sender: { status: 'running', items: [] } }),
      ],
      note: '`retries` 기본값은 2147483647입니다. 이 값과 `retry.backoff.ms`는 수정하지 말고 `delivery.timeout.ms`로 조절하는 것을 권장합니다.',
    },
    {
      id: 's8',
      title: 'in-flight 요청이 재시도되면 순서가 뒤바뀐다',
      detail: [
        '`max.in.flight.requests.per.connection`(5)은 ACK 전에 브로커 연결마다 보낼 수 있는 요청 수입니다. 1보다 크고 `enable.idempotence=false`인데 재시도가 일어나면, A가 실패하고 B가 성공한 뒤 A가 재시도되어 B, A 순서로 저장됩니다.',
      ],
      enter: enter({ b1: { status: 'leader' } }, ['sender-b1']),
      events: [
        ev('1', 'sender', 'b1', 'request', 'A', 'NetworkClient가 A를 먼저 보낸다'),
        ev('2', 'sender', 'b1', 'request', 'B', 'ACK를 기다리지 않고 B를 이어서 보낸다'),
        ev('3', 'b1', 'b1', 'error', 'A 실패', 'Broker1에서 A는 실패하고 B는 저장된다', { b1: { status: 'leader', items: [chip('b', 'B', 'committed')] } }),
        ev('4', 'sender', 'b1', 'request', 'A 재시도', 'A가 재시도되어 B 뒤에 저장된다', { b1: { status: 'leader', items: [chip('b', 'B', 'committed'), chip('a', 'A', 'warn')] } }),
      ],
      note: '재시도를 끄거나 `enable.idempotence=true`이면 순서가 보장됩니다. in-flight를 1로 두는 방법은 throughput이 감소합니다.',
    },
  ],
  summary: {
    points: [
      '`bootstrap.servers`는 하나만 연결되면 전체 브로커 목록을 받아오지만, 두 개 이상 적는 것을 권장합니다.',
      'Serializer가 key와 value를 byte[]로 바꾸고, partition은 명시한 번호, custom partitioner, `hashing(key)`, Sticky partitioning 순서로 정해집니다.',
      '배치는 `batch.size`가 차거나 `linger.ms`가 지나면 보내고, BufferPool이 가득 차면 `producer.send()`가 `max.block.ms`까지 블락됩니다.',
      '`acks=all`은 ISR 전체 복제 뒤에 ACK하고, ISR이 `min.insync.replicas`보다 적으면 예외가 납니다.',
      '응답이 없으면 `retry.backoff.ms` 뒤 다시 보내며, 전체 시간은 `delivery.timeout.ms`로 조절합니다. in-flight 요청이 재시도되면 순서가 바뀔 수 있습니다.',
    ],
  },
}

export default lesson
