// 16편 컨슈머의 멱등성 — 사실은 content/kafka-consumer-idempotency/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 110, y: 130, sublabel: '이벤트 ID 부여' },
  { id: 'topic', label: 'order-events', kind: 'topic', x: 120, y: 340, w: 190, sublabel: 'topic-partition' },
  { id: 'consumer', label: '컨슈머 A', kind: 'consumer', x: 360, y: 250, w: 200, sublabel: '@KafkaListener' },
  { id: 'c2', label: '컨슈머 B', kind: 'consumer', x: 360, y: 470, w: 170, sublabel: '같은 그룹' },
  { id: 'service', label: 'CouponIssuingService', kind: 'app', x: 610, y: 340, w: 240, sublabel: '@Transactional process()' },
  { id: 'ext', label: '3rd party API', kind: 'host', x: 610, y: 110, w: 200, sublabel: '멱등키를 받지 않는 API' },
  { id: 'dedup', label: 'processed_events', kind: 'db', x: 870, y: 230, w: 210, sublabel: 'event_id' },
  { id: 'coupon', label: '쿠폰 레코드', kind: 'db', x: 870, y: 470, w: 190, sublabel: 'issueCoupon' },
]
type Id = 'producer' | 'topic' | 'consumer' | 'c2' | 'service' | 'ext' | 'dedup' | 'coupon'
const EDGES = ['producer-topic', 'topic-consumer', 'topic-c2', 'consumer-service', 'c2-service', 'service-dedup', 'service-coupon', 'service-ext']

const offsets = (marks: Record<number, NodeItem['tone']> = {}) =>
  [0, 1, 2, 3, 4, 5].map((i) => chip(`o${i}`, String(i), marks[i] ?? 'default'))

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

const lesson: Lesson = {
  id: 'kafka-consumer-idempotency',
  category: 'kafka-challenge',
  order: 16,
  title: '컨슈머의 멱등성',
  subtitle: '중복 컨슘이 생기는 경우를 보고, 이벤트 ID로 쿠폰 발급 컨슈머와 3rd party API 호출 로직이 중복을 거르는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-topic', from: 'producer', to: 'topic' },
    { id: 'topic-consumer', from: 'topic', to: 'consumer' },
    { id: 'topic-c2', from: 'topic', to: 'c2' },
    { id: 'consumer-service', from: 'consumer', to: 'service' },
    { id: 'c2-service', from: 'c2', to: 'service' },
    { id: 'service-dedup', from: 'service', to: 'dedup' },
    { id: 'service-coupon', from: 'service', to: 'coupon', label: 'issueCoupon()' },
    { id: 'service-ext', from: 'service', to: 'ext', dashed: true },
  ],
  intro: {
    problem: 'Idempotent producer를 쓰더라도 코너 케이스에서는 레코드가 중복으로 기록될 수 있고, 컨슈머도 리밸런싱 후 이미 처리한 레코드를 다시 컨슘할 수 있습니다.',
    why: [
      '대부분의 카프카 컨슈머는 기본적으로 at-least-once로 동작하기 때문에, 결제나 쿠폰 발급처럼 반드시 한 번만 처리되어야 하는 로직은 컨슈머가 멱등적으로 동작하게 구현해야 합니다.',
    ],
    goals: [
      '커밋 전에 리밸런싱이 일어나 같은 레코드가 다시 컨슘되는 경우',
      '이벤트마다 고유한 이벤트 ID를 부여해 레코드에 함께 적재하기',
      'insertDedup으로 이벤트 ID를 먼저 넣고 쿠폰을 발급하는 순서',
      '중복 키 예외에서 롤백만 하고 정상 종료하기',
      '멱등성 기능이 없는 3rd party API는 READY, SENT, FAILED 상태로 중복을 최소화하기',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '커밋 전에 리밸런싱이 일어나면 같은 레코드를 다시 읽는다',
      detail: [
        '컨슈머 A가 offset 2와 3을 처리했지만 커밋하기 전에 리밸런싱이 일어나면, 파티션을 넘겨받은 컨슈머 B는 커밋된 offset 2부터 다시 읽습니다. 그래서 중복 컨슘 자체는 완벽히 피할 수 없습니다.',
      ],
      enter: enter({ topic: { items: offsets({ 0: 'committed', 1: 'committed' }) } }, ['topic-consumer', 'topic-c2']),
      events: [
        ev('1', 'topic', 'consumer', 'message', 'offset 2, 3', '컨슈머 A가 offset 2와 3을 읽어 처리한다', { consumer: { status: 'active', items: [chip('p', 'offset 2, 3 처리', 'new')] }, topic: { items: offsets({ 0: 'committed', 1: 'committed', 2: 'warn', 3: 'warn' }) } }),
        ev('2', 'consumer', 'c2', 'control', '리밸런싱', '커밋하기 전에 리밸런싱이 일어나 파티션이 컨슈머 B로 넘어간다', { consumer: { status: 'stopped', items: [chip('p', '2, 3 처리 · 커밋 전', 'warn')] }, c2: { status: 'active' } }),
        ev('3', 'topic', 'c2', 'message', 'offset 2부터', '컨슈머 B가 커밋된 offset 2부터 다시 읽는다', { c2: { status: 'error', items: [chip('d', 'offset 2, 3 다시 처리', 'warn')] } }),
      ],
      note: '어디까지 커밋되었는지와 offset 번호는 예시입니다.',
    },
    {
      id: 's2',
      title: '이벤트마다 고유한 이벤트 ID를 붙여 적재한다',
      detail: [
        '결제 요청이나 쿠폰 발급 이벤트가 발생하면 고유한 이벤트 ID를 부여하고, producer는 카프카에 적재할 때 이 이벤트 ID도 레코드에 포함합니다. consumer는 이 ID로 로직을 멱등하게 만듭니다.',
      ],
      enter: enter({}, ['producer-topic']),
      events: [
        ev('1', 'producer', 'producer', 'control', '이벤트 발생', 'Producer 쪽에서 쿠폰 발급 이벤트가 발생한다', { producer: { status: 'active' } }),
        ev('2', 'producer', 'producer', 'data', '이벤트 ID', 'Producer가 이벤트에 고유한 이벤트 ID를 부여한다', { producer: { status: 'active', items: [chip('id', 'eventId', 'new')] } }),
        ev('3', 'producer', 'topic', 'message', 'OrderEvent', 'Producer가 이벤트 ID를 포함한 레코드를 order-events에 적재한다', { topic: { status: 'active', items: [chip('r', 'OrderEvent + eventId', 'new')] } }),
      ],
      note: '사용자 액션이 만드는 이벤트는 프론트에서, 배치 작업 결과나 백엔드 로그처럼 백엔드 자체 이벤트는 백엔드에서 이벤트 ID를 생성합니다.',
    },
    {
      id: 's3',
      title: 'process()가 이벤트 ID를 먼저 processed_events에 넣는다',
      detail: [
        '리스너가 컨슘한 이벤트를 `CouponIssuingService`에 넘기면, 하나의 트랜잭션 안에서 eventId가 비었는지 확인하고 `insertDedup(eventId)`로 processed_events 테이블에 이벤트 ID를 넣습니다.',
      ],
      enter: enter({ topic: { items: [chip('r', 'OrderEvent + eventId')] } }, ['topic-consumer', 'consumer-service', 'service-dedup']),
      events: [
        ev('1', 'topic', 'consumer', 'message', 'OrderEvent', '컨슈머 A가 order-events에서 이벤트를 컨슘한다', { consumer: { status: 'active' } }),
        ev('2', 'consumer', 'service', 'request', 'process()', '리스너가 이벤트를 CouponIssuingService에 넘긴다', { service: { status: 'running', items: [chip('tx', '트랜잭션 시작', 'new')] } }),
        ev('3', 'service', 'service', 'control', 'eventId 확인', 'CouponIssuingService가 eventId가 비어 있지 않은지 확인한다'),
        ev('4', 'service', 'dedup', 'data', 'insertDedup()', 'CouponIssuingService가 이벤트 ID를 processed_events에 넣는다', { dedup: { status: 'active', items: [chip('e1', 'eventId', 'new')] } }),
      ],
      note: 'eventId가 비어 있으면 IllegalArgumentException을 던집니다.',
    },
    {
      id: 's4',
      title: '처음 온 이벤트는 같은 트랜잭션에서 쿠폰을 발급하고 커밋한다',
      detail: [
        '`insertDedup(eventId)`가 성공하면 `issueCoupon(event)`가 같은 트랜잭션에서 쿠폰 레코드를 만들고, 트랜잭션이 커밋됩니다. 이벤트 ID와 쿠폰이 함께 남습니다.',
      ],
      enter: enter({ service: { status: 'running', items: [chip('tx', '트랜잭션')] }, dedup: { items: [chip('e1', 'eventId')] } }, ['service-dedup', 'service-coupon']),
      events: [
        ev('1', 'service', 'coupon', 'data', 'issueCoupon()', 'CouponIssuingService가 같은 트랜잭션에서 쿠폰 레코드를 만든다', { coupon: { status: 'active', items: [chip('c1', '쿠폰', 'new')] } }),
        ev('2', 'service', 'service', 'control', '커밋', 'CouponIssuingService의 트랜잭션이 커밋된다', { service: { status: 'idle', items: [] }, dedup: { items: [chip('e1', 'eventId', 'committed')] }, coupon: { items: [chip('c1', '쿠폰', 'committed')] } }),
      ],
    },
    {
      id: 's5',
      title: '다시 온 이벤트는 중복 키에 걸려 롤백만 하고 정상 종료한다',
      detail: [
        '같은 이벤트가 다시 컨슘되면 insertDedup에서 DataIntegrityViolationException이 납니다. 중복 키라면 `setRollbackOnly()`로 롤백만 표시하고 return해, 리스너는 다음 레코드로 넘어갑니다.',
      ],
      enter: enter({ dedup: { items: [chip('e1', 'eventId', 'committed')] }, coupon: { items: [chip('c1', '쿠폰', 'committed')] } }, ['topic-c2', 'c2-service', 'service-dedup', 'service-coupon']),
      events: [
        ev('1', 'topic', 'c2', 'message', '같은 이벤트', '컨슈머 B가 이미 처리된 이벤트를 다시 컨슘한다', { c2: { status: 'active' } }),
        ev('2', 'c2', 'service', 'request', 'process()', '리스너가 같은 이벤트를 CouponIssuingService에 넘긴다', { service: { status: 'running' } }),
        ev('3', 'service', 'dedup', 'error', '중복 키', 'processed_events가 같은 event_id라 INSERT를 거부한다', { dedup: { status: 'error', items: [chip('e1', 'eventId', 'committed')] } }),
        ev('4', 'service', 'service', 'control', 'setRollbackOnly()', 'CouponIssuingService가 롤백만 표시하고 정상 종료한다', { service: { status: 'idle', items: [chip('r', '롤백, 쿠폰 발급 안 함', 'warn')] }, dedup: { status: 'idle' } }),
      ],
      note: '중복 키가 아닌 무결성 오류는 그대로 다시 던집니다.',
    },
    {
      id: 's6',
      title: '멱등키가 없는 3rd party API는 READY로 먼저 저장한다',
      detail: [
        '3rd party API가 멱등키를 받지 않으면 100% 멱등성은 불가능합니다. 컨슈머는 processed_events에 READY로 먼저 저장해 중복 컨슘을 거르고, API 결과에 따라 SENT나 FAILED로 바꿉니다.',
      ],
      enter: enter({}, ['consumer-service', 'service-dedup', 'service-ext']),
      events: [
        ev('1', 'service', 'dedup', 'data', 'READY', '컨슈머가 processed_events에 이벤트 ID를 READY로 저장한다', { dedup: { status: 'active', items: [chip('e2', 'eventId: READY', 'new')] } }),
        ev('2', 'service', 'ext', 'request', 'API 호출', '컨슈머가 3rd party API를 호출한다', { ext: { status: 'active' } }),
        ev('3', 'ext', 'service', 'response', '성공', '3rd party API가 성공을 응답한다', { ext: { status: 'idle' } }),
        ev('4', 'service', 'dedup', 'data', 'SENT', '컨슈머가 READY인 이벤트의 state를 SENT로 바꾼다', { dedup: { status: 'idle', items: [chip('e2', 'eventId: SENT', 'committed')] } }),
      ],
      note: 'UPDATE는 WHERE 절에 state = READY 조건을 함께 걸어, 이미 바뀐 이벤트는 다시 바꾸지 않습니다. 실패면 FAILED로 바꿉니다.',
    },
    {
      id: 's7',
      title: '응답을 못 받아 READY에 머문 이벤트는 재시도 로직이 처리한다',
      detail: [
        'timeout 등으로 상태가 바뀌지 않아 READY에 오래 머문 이벤트는 재시도 로직으로 처리합니다. 3rd party에 조회 API가 있다면 발송되지 않은 이벤트만 처리하도록 보완할 수 있습니다.',
      ],
      enter: enter({}, ['service-dedup', 'service-ext']),
      events: [
        ev('1', 'service', 'dedup', 'data', 'READY', '컨슈머가 다른 이벤트를 READY로 저장한다', { dedup: { status: 'active', items: [chip('e3', 'eventId: READY', 'new')] } }),
        ev('2', 'service', 'ext', 'request', 'API 호출', '컨슈머가 3rd party API를 호출하지만 timeout이 발생한다', { ext: { status: 'error' }, service: { status: 'error' } }),
        ev('3', 'dedup', 'dedup', 'control', 'READY 유지', '상태가 바뀌지 않아 이벤트가 READY에 남는다', { dedup: { status: 'idle', items: [chip('e3', 'eventId: READY', 'warn')] }, ext: { status: 'idle' }, service: { status: 'idle' } }),
        ev('4', 'service', 'ext', 'request', '재시도', '재시도 로직이 READY에 머문 이벤트를 다시 처리한다', { service: { status: 'running' }, ext: { status: 'active' } }),
      ],
      note: '호출은 나갔는데 응답만 받지 못한 경우에는 재시도에서 한 번 더 호출될 수 있어서 100% 멱등성은 보장할 수 없습니다.',
    },
  ],
  summary: {
    points: [
      'offset commit 상황에 따라 리밸런싱 후 이미 처리한 레코드가 다시 컨슘될 수 있어, 중복 컨슘은 완벽히 피할 수 없습니다.',
      '캐시 삭제나 경향성만 보는 통계처럼 로직 자체가 멱등적이거나 정확성이 필요 없으면 멱등성을 따로 구현하지 않아도 되고, 결제·포인트·쿠폰·메시지 발송은 필수입니다.',
      '이벤트마다 고유한 이벤트 ID를 부여해 레코드에 함께 적재하고, 컨슈머는 DB unique constraint, Redis lua script, 3rd party 멱등키로 중복을 거릅니다.',
      '쿠폰 발급 컨슈머는 한 트랜잭션에서 insertDedup으로 이벤트 ID를 먼저 넣고, 중복 키면 롤백만 하고 정상 종료합니다.',
      '멱등성 기능이 없는 3rd party API는 READY로 먼저 저장하고 SENT·FAILED로 바꾸며, READY에 머문 이벤트는 재시도 로직이 처리합니다.',
    ],
  },
}

export default lesson
