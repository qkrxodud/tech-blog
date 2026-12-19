// 15편 Idempotent Producer — 사실은 content/kafka-idempotent-producer/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 150, y: 300, w: 220, sublabel: '내부 재시도' },
  { id: 'broker', label: 'Kafka', kind: 'broker', x: 500, y: 300, w: 200, sublabel: '브로커' },
  { id: 'part', label: 'topicA-partition0', kind: 'partition', x: 830, y: 170, w: 280, sublabel: '기록된 순서' },
  { id: 'cache', label: '브로커 캐시', kind: 'memory', x: 830, y: 440, w: 280, sublabel: 'Producer ID · sequence number' },
]
type Id = 'producer' | 'broker' | 'part' | 'cache'
const EDGES = ['producer-broker', 'broker-part', 'broker-cache']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = EDGES) => ({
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

const pid: Partial<Record<Id, NodePatch>> = { producer: { status: 'running', items: [chip('pid', 'Producer ID 1773')] } }
const log = (...xs: [string, NodeItem['tone']?][]) => ({ status: 'active' as const, items: xs.map(([l, t], i) => chip(`r${i}`, l, t ?? 'committed')) })
const seqs = (...xs: [string, NodeItem['tone']?][]) => ({ status: 'active' as const, items: xs.map(([l, t], i) => chip(`s${i}`, l, t ?? 'cached')) })

const lesson: Lesson = {
  id: 'kafka-idempotent-producer',
  category: 'kafka-challenge',
  order: 15,
  title: 'Idempotent Producer의 중복 방지와 순서 보장',
  subtitle: '프로듀서가 내부적으로 재시도할 때 레코드가 중복으로 기록되는 경우와, Producer ID와 sequence number로 중복을 걸러내고 순서를 지키는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-broker', from: 'producer', to: 'broker' },
    { id: 'broker-part', from: 'broker', to: 'part', label: 'commit' },
    { id: 'broker-cache', from: 'broker', to: 'cache', dashed: true },
  ],
  intro: {
    problem: 'ack가 네트워크 문제로 유실되면 프로듀서는 이미 기록된 레코드를 다시 보내고, 브로커는 같은 레코드가 다시 왔는지 구분하지 못해 중복으로 기록합니다.',
    why: [
      'Idempotent producer는 레코드마다 Producer ID와 sequence number를 함께 보내, 브로커가 중복과 순서를 판단할 수 있게 합니다. Kafka 3.0부터 디폴트 설정입니다.',
    ],
    goals: [
      'ack 유실과 내부 재시도로 생기는 레코드 중복',
      'Producer ID와 파티션 단위로 1씩 늘어나는 sequence number',
      '중복 전송이면 쓰지 않고 캐싱된 정보만 돌려주는 브로커',
      'OutOfOrderSequenceNumber와 재시도로 지키는 순서',
      'enable.idempotence=false일 때 생기는 순서 역전',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'm2의 ack가 유실된다',
      detail: [
        'Producer가 m1을 보내 commit되고 ack를 받습니다. m2도 commit되지만 ack가 네트워크 문제로 Producer에 도착하지 못합니다(network failed).',
      ],
      enter: enter({}),
      events: [
        ev('1', 'producer', 'broker', 'message', 'send(m1)', 'Producer가 m1을 보낸다', { broker: { status: 'active' } }),
        ev('2', 'broker', 'part', 'data', 'commit(m1)', 'Kafka가 m1을 commit한다', { part: log(['m1']) }),
        ev('3', 'producer', 'broker', 'message', 'send(m2)', 'Producer가 m2를 보낸다'),
        ev('4', 'broker', 'part', 'data', 'commit(m2)', 'Kafka가 m2를 commit한다', { part: log(['m1'], ['m2']) }),
        ev('5', 'broker', 'producer', 'error', 'ack 유실', 'm2의 ack가 네트워크 문제로 Producer에 도착하지 못한다', { producer: { status: 'error' } }),
      ],
    },
    {
      id: 's2',
      title: 'timeout 뒤 재시도한 m2가 한 번 더 기록된다',
      detail: [
        'ack를 받지 못한 Producer는 timeout 뒤 m2를 내부적으로 재시도합니다. Kafka는 다시 온 m2가 이미 기록한 레코드인지 구분할 방법이 없어 한 번 더 commit합니다.',
      ],
      enter: enter({ part: log(['m1'], ['m2']) }),
      events: [
        ev('1', 'producer', 'producer', 'control', 'timeout', 'Producer가 ack를 받지 못한 채 timeout이 난다', { producer: { status: 'error' } }),
        ev('2', 'producer', 'broker', 'message', 'm2 retry', 'Producer가 m2를 재시도한다', { producer: { status: 'running' }, broker: { status: 'active' } }),
        ev('3', 'broker', 'part', 'data', 'commit(m2)', 'Kafka가 m2를 한 번 더 commit해 중복이 생긴다', { part: log(['m1'], ['m2'], ['m2 중복', 'warn']) }),
        ev('4', 'broker', 'producer', 'ack', 'ack', 'Kafka가 ack를 보낸다'),
      ],
    },
    {
      id: 's3',
      title: 'Kafka 3.0부터 디폴트인 Idempotent producer 설정',
      detail: [
        'Kafka 3.0부터 enable.idempotence=true, acks=all(-1), retries(MAX_INT), max.in.flight.requests.per.connection(5)가 디폴트입니다. 직접 명시하면 충돌 시 ConfigException, 디폴트로 쓰면 idempotent로 동작하지 않습니다.',
      ],
      enter: enter({}, []),
      events: [
        ev('1', 'producer', 'producer', 'control', 'enable.idempotence=true', 'Producer가 idempotent 방식으로 동작하도록 켜져 있다', { producer: { status: 'active', items: [chip('c1', 'enable.idempotence=true', 'new')] } }),
        ev('2', 'producer', 'producer', 'control', 'acks=all(-1)', 'Producer가 acks=all(-1)로 설정되어 있다', { producer: { status: 'active', items: [chip('c1', 'enable.idempotence=true'), chip('c2', 'acks=all(-1)', 'new')] } }),
        ev('3', 'producer', 'producer', 'control', 'retries', 'retries가 0보다 큰 MAX_INT로 설정되어 있다', { producer: { status: 'active', items: [chip('c1', 'enable.idempotence=true'), chip('c2', 'acks=all(-1)'), chip('c3', 'retries: MAX_INT', 'new')] } }),
        ev('4', 'producer', 'producer', 'control', 'max.in.flight', 'max.in.flight.requests.per.connection이 5 이하인 5로 설정되어 있다', { producer: { status: 'active', items: [chip('c1', 'enable.idempotence=true'), chip('c2', 'acks=all(-1)'), chip('c3', 'retries: MAX_INT'), chip('c4', 'max.in.flight: 5', 'new')] } }),
      ],
      note: '나머지 설정이 필요 설정과 충돌하면, 직접 명시한 경우 ConfigException이 발생하고 디폴트로 쓰는 경우 producer가 idempotent로 동작하지 않습니다.',
    },
    {
      id: 's4',
      title: '브로커가 Producer ID를 발급한다',
      detail: [
        '최초에 브로커가 producer에게 Producer ID를 발급합니다. 이후 producer는 보내는 레코드마다 이 Producer ID와 sequence number를 함께 보냅니다.',
      ],
      enter: enter({}, ['producer-broker']),
      events: [
        ev('1', 'producer', 'broker', 'request', 'get producer ID', 'Producer가 브로커에 Producer ID를 요청한다', { broker: { status: 'active' } }),
        ev('2', 'broker', 'producer', 'response', 'producer ID : 1773', '브로커가 Producer ID 1773을 발급한다', pid),
      ],
      note: '개념적으로 이해하기 쉽게 레코드 단위로 설명합니다. 실제 동작은 Batch 단위로 더 복잡합니다.',
    },
    {
      id: 's5',
      title: '레코드마다 Producer ID와 sequence number를 함께 보낸다',
      detail: [
        'sequence number는 파티션 단위로 1씩 순차적으로 증가합니다. 브로커는 파티션 단위로 producer ID와 sequence number를 캐싱해 어디까지 처리했는지 추적합니다.',
      ],
      enter: enter({ ...pid }),
      events: [
        ev('1', 'producer', 'broker', 'message', 'm1 (1773, 0)', 'Producer가 m1을 1773, 0과 함께 보낸다', { broker: { status: 'active' } }),
        ev('2', 'broker', 'part', 'data', 'commit(m1)', '브로커가 m1을 commit한다', { part: log(['m1']), cache: seqs(['1773: 0, offset', 'new']) }),
        ev('3', 'producer', 'broker', 'message', 'm2 (1773, 1)', 'Producer가 m2를 1773, 1과 함께 보낸다'),
        ev('4', 'broker', 'part', 'data', 'commit(m2)', '브로커가 m2를 commit하고 sequence number 1을 캐싱한다', { part: log(['m1'], ['m2']), cache: seqs(['1773: 0, offset'], ['1773: 1, offset', 'new']) }),
      ],
    },
    {
      id: 's6',
      title: '중복 전송이면 쓰지 않고 캐싱된 정보만 돌려준다',
      detail: [
        'm2의 ack가 유실되어 Producer가 m2를 1773, 1로 재시도합니다. 브로커는 sequence number 1이 이미 있는 것을 확인하고 파티션에 쓰지 않은 채 캐싱된 offset 정보로 ack를 보냅니다.',
      ],
      enter: enter({ ...pid, part: log(['m1'], ['m2']), cache: seqs(['1773: 0, offset'], ['1773: 1, offset']) }),
      events: [
        ev('1', 'broker', 'producer', 'error', 'ack 유실', 'm2의 ack가 Producer에 도착하지 못해 timeout이 난다', { producer: { status: 'error', items: [chip('pid', 'Producer ID 1773')] } }),
        ev('2', 'producer', 'broker', 'message', 'm2 retry (1773, 1)', 'Producer가 m2를 같은 1773, 1로 재시도한다', { producer: { status: 'running', items: [chip('pid', 'Producer ID 1773')] }, broker: { status: 'active' } }),
        ev('3', 'broker', 'cache', 'control', 'Seq 1 중복', '브로커가 캐시에서 sequence number 1이 이미 있음을 확인한다', { cache: seqs(['1773: 0, offset'], ['1773: 1, offset', 'warn']) }),
        ev('4', 'broker', 'producer', 'ack', 'ack(offset, ..)', '브로커가 파티션에 쓰지 않고 캐싱된 offset 정보로 ack를 보낸다'),
      ],
      note: '파티션에는 m2가 한 번만 남습니다.',
    },
    {
      id: 's7',
      title: '번호가 건너뛰면 OutOfOrderSequenceNumber를 돌려준다',
      detail: [
        'm1이 commit된 뒤 m2 요청이 브로커에 도착하지 못하고 m3가 1773, 2로 먼저 도착합니다. 순서가 꼬여서 도착했으므로 브로커는 m3를 기록하지 않고 OutOfOrderSequenceNumber 에러를 반환합니다.',
      ],
      enter: enter({ ...pid, part: log(['m1']), cache: seqs(['1773: 0, offset']) }),
      events: [
        ev('1', 'producer', 'broker', 'error', 'm2 (1773, 1) 유실', 'm2 요청이 브로커에 도착하지 못한다'),
        ev('2', 'producer', 'broker', 'message', 'm3 (1773, 2)', 'Producer가 보낸 m3가 1773, 2로 도착한다', { broker: { status: 'active' } }),
        ev('3', 'broker', 'cache', 'control', 'OutOfOrderSeq', '브로커가 캐시와 비교해 순서가 꼬인 것을 확인한다', { cache: seqs(['1773: 0, offset', 'warn']) }),
        ev('4', 'broker', 'producer', 'error', 'OutOfOrderSequenceNumber', '브로커가 m3를 기록하지 않고 OutOfOrderSequenceNumber를 반환한다', { producer: { status: 'error', items: [chip('pid', 'Producer ID 1773')] } }),
      ],
    },
    {
      id: 's8',
      title: '재시도로 m2, m3가 순서대로 기록된다',
      detail: [
        'm2는 ack를 받지 못해 timeout 뒤, m3는 OutOfOrderSequenceNumber를 받아 다시 재시도됩니다. 재시도한 m2, m3가 차례로 commit되어 최종적으로는 순서가 맞게 브로커에 도착합니다.',
      ],
      enter: enter({ ...pid, part: log(['m1']), cache: seqs(['1773: 0, offset']) }),
      events: [
        ev('1', 'producer', 'broker', 'message', 'm2 retry (1773, 1)', 'Producer가 m2를 재시도한다', { broker: { status: 'active' } }),
        ev('2', 'broker', 'part', 'data', 'commit(m2)', '브로커가 m2를 commit한다', { part: log(['m1'], ['m2', 'new']), cache: seqs(['1773: 0, offset'], ['1773: 1, offset', 'new']) }),
        ev('3', 'producer', 'broker', 'message', 'm3 retry (1773, 2)', 'Producer가 m3를 재시도한다'),
        ev('4', 'broker', 'part', 'data', 'commit(m3)', '브로커가 m3를 commit해 m1, m2, m3 순서로 남는다', { part: log(['m1'], ['m2'], ['m3', 'new']), cache: seqs(['1773: 0, offset'], ['1773: 1, offset'], ['1773: 2, offset', 'new']) }),
        ev('5', 'broker', 'producer', 'ack', 'ack(offset, ..)', '브로커가 m2와 m3의 ack를 보낸다'),
      ],
    },
    {
      id: 's9',
      title: 'enable.idempotence=false면 순서가 뒤바뀔 수 있다',
      detail: [
        'enable.idempotence=false, retries=1, max.in.flight.requests.per.connection=2일 때 m1이 실패해 retriable error를 받는 사이 m2가 commit됩니다. m1이 내부 재시도로 commit되면 m2, m1 순서로 저장됩니다.',
      ],
      enter: enter({}, ['producer-broker', 'broker-part']),
      events: [
        ev('1', 'producer', 'broker', 'message', 'send(m1)', 'Producer가 m1을 보내지만 브로커에서 실패한다', { broker: { status: 'error' } }),
        ev('2', 'producer', 'broker', 'message', 'send(m2)', 'Producer가 응답을 기다리지 않고 m2를 보낸다', { broker: { status: 'active' } }),
        ev('3', 'broker', 'part', 'data', 'commit(m2)', '브로커가 m2를 먼저 commit한다', { part: log(['m2']) }),
        ev('4', 'broker', 'producer', 'error', 'retriable error', '브로커가 m1에 retriable error를 보낸다', { producer: { status: 'error' } }),
        ev('5', 'producer', 'broker', 'message', 'm1 retry', 'Producer가 m1을 내부 재시도해 m2 뒤에 commit된다', { producer: { status: 'running' }, part: log(['m2'], ['m1 순서 역전', 'warn']) }),
      ],
      note: '내부 재시도에서도 producer.send()가 호출된 순서대로 적재되게 하려면 idempotent producer를 사용해야 합니다.',
    },
  ],
  summary: {
    points: [
      'ack가 유실되면 프로듀서의 내부 재시도로 같은 레코드가 중복으로 기록될 수 있습니다.',
      'Idempotent producer는 Producer ID와 파티션 단위로 1씩 늘어나는 sequence number를 레코드와 함께 보내고, Kafka 3.0부터 디폴트입니다.',
      '중복 전송이면 브로커는 파티션에 쓰지 않고 캐싱된 정보만 반환하고, 순서가 꼬이면 OutOfOrderSequenceNumber를 반환해 재시도로 순서를 맞춥니다.',
      '보장 범위는 같은 Producer ID와 epoch 세션 안의 내부 재시도입니다. send()를 다시 호출하거나 producer가 재시작하면 중복으로 판단하지 않습니다.',
      '중복 자체를 완벽히 피할 수는 없으므로 컨슈머가 멱등적으로 동작하게 구현하는 것이 중요합니다.',
    ],
  },
}

export default lesson
