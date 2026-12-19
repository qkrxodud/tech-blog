// 9편 이벤트 — 사실은 content/ddd-event/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['svc', 'order', 'events', 'pub', 'db', 'mail', 'refund', 'handler', 'store', 'fwd', 'ext', 'broker'] as const
type Id = (typeof IDS)[number]
const BASE: Record<Id, NodePatch> = {
  svc: { label: 'CancelOrderService', sublabel: '응용 서비스' },
  order: { label: 'Order', sublabel: '이벤트 생성 주체' },
  events: { label: 'Events', sublabel: 'raise()' },
  pub: { label: 'ApplicationEventPublisher', sublabel: '이벤트 디스패처' },
  db: { label: 'DB', sublabel: '주문 데이터' },
  mail: { label: '이메일 발송 핸들러', sublabel: '취소 내용 발송' },
  refund: { label: 'RefundService', sublabel: '외부 결제 시스템' },
  handler: { label: 'OrderCanceledEventHandler', sublabel: '@EventListener' },
  store: { label: '이벤트 저장소', sublabel: 'evententry 테이블' },
  fwd: { label: 'EventForwarder', sublabel: '@Scheduled' },
  ext: { label: '외부 이벤트 핸들러', sublabel: '이벤트를 받아 처리' },
  broker: { label: '메시징 시스템', sublabel: '카프카·래빗MQ' },
}
const EDGE_IDS = ['order-refund', 'pub-mail', 'events-broker', 'broker-handler', 'handler-store', 'store-fwd', 'fwd-ext'] as const
type EdgeId = (typeof EDGE_IDS)[number]
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
// 단계에 쓰지 않는 노드는 흐리게(removed), 쓰지 않는 선택 선은 숨긴다.
const enter = (use: Id[], show: EdgeId[], p: Partial<Record<Id, NodePatch>> = {}) => ({
  nodes: Object.fromEntries(
    IDS.map((id) => [id, { status: use.includes(id) ? 'idle' : 'removed', items: [], ...BASE[id], ...p[id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGE_IDS.map((id) => [id, { hidden: !show.includes(id) }])) as Record<string, EdgePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})
const CHAIN: Id[] = ['svc', 'order', 'events', 'pub', 'handler', 'refund']

const lesson: Lesson = {
  id: 'ddd-event',
  category: 'ddd-start',
  order: 9,
  title: '[도메인 주도 개발 시작하기] 이벤트',
  subtitle: '주문 취소에 환불 로직이 섞이는 강결합을 이벤트로 끊고, 동기·비동기 이벤트 처리와 이벤트 저장소·포워더, 트랜잭션이 성공할 때만 핸들러를 실행하는 흐름을 따라갑니다.',
  nodes: [
    { id: 'svc', label: 'CancelOrderService', kind: 'app', x: 120, y: 80, w: 220, sublabel: '응용 서비스' },
    { id: 'order', label: 'Order', kind: 'entity', x: 350, y: 80, w: 175, sublabel: '이벤트 생성 주체' },
    { id: 'events', label: 'Events', kind: 'bean', x: 560, y: 80, sublabel: 'raise()' },
    { id: 'pub', label: 'ApplicationEventPublisher', kind: 'bean', x: 840, y: 80, w: 270, sublabel: '이벤트 디스패처' },
    { id: 'db', label: 'DB', kind: 'db', x: 120, y: 300, sublabel: '주문 데이터' },
    { id: 'mail', label: '이메일 발송 핸들러', kind: 'bean', x: 300, y: 300, w: 180, sublabel: '취소 내용 발송' },
    { id: 'refund', label: 'RefundService', kind: 'app', x: 840, y: 520, w: 175, sublabel: '외부 결제 시스템' },
    { id: 'handler', label: 'OrderCanceledEventHandler', kind: 'bean', x: 575, y: 300, w: 290, sublabel: '@EventListener' },
    { id: 'ext', label: '외부 이벤트 핸들러', kind: 'app', x: 120, y: 520, w: 180, sublabel: '이벤트를 받아 처리' },
    { id: 'fwd', label: 'EventForwarder', kind: 'app', x: 350, y: 520, w: 200, sublabel: '@Scheduled' },
    { id: 'store', label: '이벤트 저장소', kind: 'db', x: 580, y: 520, sublabel: 'evententry 테이블' },
    { id: 'broker', label: '메시징 시스템', kind: 'broker', x: 860, y: 300, w: 185, sublabel: '카프카·래빗MQ' },
  ],
  edges: [
    { id: 'svc-order', from: 'svc', to: 'order' },
    { id: 'order-events', from: 'order', to: 'events' },
    { id: 'events-pub', from: 'events', to: 'pub' },
    { id: 'pub-handler', from: 'pub', to: 'handler' },
    { id: 'handler-refund', from: 'handler', to: 'refund' },
    { id: 'svc-db', from: 'svc', to: 'db' },
    { id: 'order-refund', from: 'order', to: 'refund', label: '직접 호출', dashed: true, hidden: true },
    { id: 'pub-mail', from: 'pub', to: 'mail', hidden: true },
    { id: 'events-broker', from: 'events', to: 'broker', hidden: true },
    { id: 'broker-handler', from: 'broker', to: 'handler', hidden: true },
    { id: 'handler-store', from: 'handler', to: 'store', hidden: true },
    { id: 'store-fwd', from: 'store', to: 'fwd', hidden: true },
    { id: 'fwd-ext', from: 'fwd', to: 'ext', hidden: true },
  ],
  intro: {
    problem: '주문을 취소하면서 환불까지 처리하면 Order에 결제 도메인의 환불 로직이 섞입니다. 외부 결제 시스템이 실패하면 트랜잭션 처리가 애매해지고, 응답이 느려지면 주문 취소도 함께 느려지며, 통지 기능까지 더하면 로직이 더 섞입니다.',
    why: [
      '이벤트는 과거에 벌어진 어떤 것을 의미합니다. Order는 주문 취소 이벤트만 발생시키고, 디스패처가 이벤트를 핸들러에 전달하면 핸들러가 환불을 처리합니다. 핸들러가 늘어나도 Order의 코드는 바뀌지 않습니다.',
      '이벤트를 동기로 처리하면 외부 서비스에 영향을 받는 문제는 남습니다. 이벤트를 비동기로 처리하거나(로컬 핸들러 비동기 실행, 메시징 시스템, 이벤트 저장소와 포워더·API), 이벤트와 트랜잭션을 연계해 이 문제를 해소합니다.',
    ],
    goals: [
      'Order가 외부 서비스를 직접 부를 때의 강결합',
      'Events.raise()부터 @EventListener 실행까지의 순서',
      '@Async, 메시징 시스템, 이벤트 저장소·포워더로 비동기 처리하는 모습',
      '동기·비동기 처리에서 DB와 외부 결제 상태가 어긋나는 순간',
      'AFTER_COMMIT으로 커밋에 성공할 때만 핸들러를 실행하는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'Order가 환불 서비스를 직접 부르면 도메인 로직이 섞인다',
      detail: [
        '주문을 취소하면서 환불까지 처리하려고 도메인 객체가 환불 서비스를 파라미터로 받는 방식입니다. 보통 결제 시스템은 외부에 존재하므로 `RefundService`는 외부에 있는 결제 시스템이 제공합니다.',
        '외부 서비스가 정상이 아닐 경우 트랜잭션 처리를 어떻게 할지 애매해지고, 외부 시스템의 응답 시간이 길어지면 그만큼 대기 시간도 길어집니다. Order에 결제 도메인의 환불 로직이 섞여 환불 기능이 바뀌면 Order도 영향을 받습니다.',
      ],
      code: 'public void cancel(RefundService refundService) {\n    verifyNotYetShipped();\n    this.state = OrderState.CANCELED;\n    this.refundStatus = State.REFUND_STARTED;\n    try {\n        refundService.refund(getPaymentId());\n        this.refundStatus = State.REFUND_COMPLETED;\n    } catch (Exception ex) {\n        ???\n    }\n}',
      enter: enter(['svc', 'order', 'refund'], ['order-refund'], { handler: { status: 'hidden' } }),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel(refundService)', '응용 서비스가 환불 서비스를 넘기며 주문 취소를 실행한다', { order: { status: 'active', items: [chip('st', 'CANCELED', 'new')] } }),
        ev('2', 'order', 'refund', 'request', 'refund(paymentId)', 'Order가 외부 결제 시스템의 환불을 직접 호출한다', { order: { items: [chip('st', 'CANCELED', 'new'), chip('rf', 'REFUND_STARTED')] }, refund: { status: 'active' } }),
        ev('3', 'refund', 'refund', 'error', '느림·실패', '외부 결제 시스템이 느리거나 실패하면 Order가 그만큼 기다린다', { refund: { status: 'error' } }),
        ev('4', 'refund', 'order', 'error', '예외 처리는 ???', '실패했을 때 주문 취소 트랜잭션을 어떻게 할지 애매해진다', { order: { status: 'error', items: [chip('st', 'CANCELED', 'new'), chip('rf', '트랜잭션 처리 애매', 'warn')] } }),
      ],
    },
    {
      id: 's2',
      title: '이벤트를 쓰면 Order는 이벤트만 발생시킨다',
      detail: [
        '이벤트를 사용하려면 이벤트 생성 주체, 이벤트 디스패처, 이벤트 핸들러가 필요합니다. 디스패처는 생성 주체와 핸들러를 연결해 주고, 구현 방식에 따라 이벤트 생성과 처리를 동기나 비동기로 실행합니다.',
        '이벤트를 후처리의 트리거로 쓰면, Order는 주문 취소 이벤트만 발생시키고 환불은 이벤트를 받은 핸들러가 RefundService를 통해 처리합니다. 구매 취소 코드에 더 이상 환불 로직이 없습니다.',
      ],
      code: 'public void cancel() {\n    verifyNotYetShipped();\n    this.state = OrderState.CANCELED;\n    Events.raise(new OrderCanceledEvent(number.getNumber()));\n}',
      enter: enter(['order', 'events', 'pub', 'handler', 'refund'], []),
      events: [
        ev('1', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 주문 취소 이벤트를 발생시킨다', { order: { status: 'active', items: [chip('st', 'CANCELED', 'new')] } }),
        ev('2', 'events', 'pub', 'message', 'OrderCanceledEvent', '이벤트가 디스패처로 전달된다', { pub: { status: 'active' } }),
        ev('3', 'pub', 'handler', 'message', 'OrderCanceledEvent', '디스패처가 이벤트를 핸들러에 전달한다', { handler: { status: 'active' } }),
        ev('4', 'handler', 'refund', 'request', 'refund(orderNumber)', '핸들러가 RefundService로 환불을 처리한다', { refund: { status: 'active' } }),
      ],
    },
    {
      id: 's3',
      title: '핸들러를 늘려도 Order의 코드는 바뀌지 않는다',
      detail: [
        '이벤트 핸들러를 사용하면 기능 확장도 쉬워집니다. 구매 취소 시 환불과 함께 이메일로 취소 내용을 보내고 싶다면, 이메일 발송을 처리하는 핸들러를 구현하면 됩니다.',
        '하나의 주문 취소 이벤트를 환불 핸들러와 이메일 발송 핸들러가 각각 받아 처리하고, 이벤트를 발생시키는 Order의 코드는 그대로입니다.',
      ],
      enter: enter(['order', 'events', 'pub', 'handler', 'refund', 'mail'], ['pub-mail'], { handler: { sublabel: '환불 핸들러' } }),
      events: [
        ev('1', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 주문 취소 이벤트를 발생시킨다', { order: { status: 'active' } }),
        ev('2', 'events', 'pub', 'message', 'OrderCanceledEvent', '이벤트가 디스패처로 전달된다', { pub: { status: 'active' } }),
        ev('3', 'pub', 'handler', 'message', 'OrderCanceledEvent', '디스패처가 환불 핸들러에 이벤트를 전달한다', { handler: { status: 'active' } }),
        ev('3', 'pub', 'mail', 'message', 'OrderCanceledEvent', '디스패처가 이메일 발송 핸들러에도 이벤트를 전달한다', { mail: { status: 'active', items: [chip('m', '취소 메일 발송', 'new')] } }),
        ev('4', 'handler', 'refund', 'request', '환불', '환불 핸들러가 환불을 처리한다', { refund: { status: 'active' } }),
      ],
    },
    {
      id: 's4',
      title: 'Events.raise()에서 @EventListener 메서드까지',
      detail: [
        '디스패처는 스프링이 제공하는 `ApplicationEventPublisher`를 이용합니다. 도메인 기능은 `Events.raise()`로 이벤트를 발생시키고, `Events.raise()`는 ApplicationEventPublisher로 이벤트를 발행합니다.',
        'ApplicationEventPublisher는 `@EventListener` 애너테이션이 붙은 메서드를 찾아 실행합니다. 핸들러 실행이 끝나야 도메인 기능과 응용 서비스도 끝납니다.',
      ],
      code: '@EventListener(OrderCanceledEvent.class)\npublic void handle(OrderCanceledEvent event) {\n    refundService.refund(event.getOrderNumber());\n}',
      enter: enter(CHAIN, []),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 도메인 기능을 실행한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('2', 'order', 'events', 'request', 'Events.raise()', '도메인 기능이 Events.raise()로 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('3', 'events', 'pub', 'request', 'publishEvent()', 'Events가 ApplicationEventPublisher로 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('4', 'pub', 'handler', 'request', '@EventListener', 'ApplicationEventPublisher가 @EventListener 메서드를 찾아 실행한다', { handler: { status: 'active' } }),
        ev('5', 'handler', 'refund', 'request', 'refund()', '핸들러가 환불을 처리한다', { refund: { status: 'active' } }),
        ev('6', 'handler', 'svc', 'response', '핸들러 종료 뒤 리턴', '핸들러 실행이 끝나야 도메인 기능과 응용 서비스도 끝난다', { svc: { items: [chip('w', '핸들러까지 기다림', 'warn')] } }),
      ],
    },
    {
      id: 's5',
      title: '동기로 처리하면 외부 서비스에 그대로 영향을 받는다',
      detail: [
        '이벤트를 사용해서 강결합 문제는 해소했지만, 외부 서비스에 영향을 받는 문제는 아직 해소하지 못했습니다. `refund()`가 느려지면 `cancel()` 메서드도 함께 느려집니다.',
        '`refundService.refund()`에서 익셉션이 발생하면 `cancel()`을 롤백해야 하는지 판단해야 합니다. 외부 환불 서비스가 실패했다고 해서 반드시 롤백해야 하는 것은 아니고, 구매 취소는 처리하고 환불만 재처리하거나 수동으로 처리할 수도 있습니다.',
      ],
      enter: enter(CHAIN, []),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 트랜잭션 안에서 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('2', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('2', 'events', 'pub', 'message', 'OrderCanceledEvent', '퍼블리셔가 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('3', 'pub', 'handler', 'request', 'handle()', '퍼블리셔가 같은 흐름에서 핸들러를 실행한다', { handler: { status: 'active' } }),
        ev('4', 'handler', 'refund', 'error', 'refund() 느려짐', '외부 환불이 느려져 cancel()도 함께 느려진다', { refund: { status: 'error' }, svc: { status: 'active', items: [chip('w', '응답 지연', 'warn')] } }),
        ev('5', 'refund', 'handler', 'error', '익셉션', '환불 서비스의 익셉션이 핸들러로 올라온다', { handler: { status: 'error' } }),
        ev('5', 'handler', 'svc', 'error', '익셉션', '환불에서 익셉션이 나면 응용 서비스가 롤백 여부를 판단해야 한다', { svc: { status: 'error', items: [chip('w', '롤백해야 하나?', 'warn')] } }),
      ],
    },
    {
      id: 's6',
      title: '@Async로 로컬 핸들러를 별도 스레드에서 실행한다',
      detail: [
        '`@EnableAsync` 애너테이션으로 비동기 기능을 활성화하고, 이벤트 핸들러 메서드에 `@Async` 애너테이션을 붙이면 핸들러가 별도 스레드로 실행됩니다.',
        '요청 스레드는 핸들러의 처리 결과를 기다리지 않고 끝나므로, 외부 환불 서비스가 느려져도 주문 취소 응답에는 영향이 없습니다. 다만 로컬 핸들러를 비동기로 실행하면 이벤트 처리에 실패했을 때 이벤트가 유실됩니다.',
      ],
      code: '@Async\n@EventListener(OrderCanceledEvent.class)\npublic void handle(OrderCanceledEvent event) {\n    refundService.refund(event.getOrderNumber());\n}',
      enter: enter(CHAIN, [], { handler: { sublabel: '@Async · 별도 스레드' } }),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel()', '요청 스레드가 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('2', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('2', 'events', 'pub', 'message', 'OrderCanceledEvent', '퍼블리셔가 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('3', 'pub', 'handler', 'message', '비동기 실행', '퍼블리셔가 핸들러를 별도 스레드에 넘긴다', { handler: { status: 'running' } }),
        ev('3', 'svc', 'svc', 'response', '바로 응답', '요청 스레드가 핸들러를 기다리지 않고 응답한다', { svc: { status: 'idle', items: [chip('r', '취소 응답 완료', 'committed')] } }),
        ev('4', 'handler', 'refund', 'request', 'refund()', '별도 스레드의 핸들러가 환불을 처리한다', { refund: { status: 'active' } }),
        ev('5', 'handler', 'handler', 'error', '처리 실패 시 유실', '핸들러가 이벤트 처리에 실패하면 이벤트가 유실된다', { handler: { status: 'error', items: [chip('l', '이벤트 유실', 'expired')] } }),
      ],
    },
    {
      id: 's7',
      title: '메시징 시스템에 이벤트를 보내고 다른 트랜잭션에서 처리한다',
      detail: [
        '카프카나 래빗MQ와 같은 메시징 시스템을 사용할 수도 있습니다. Order와 Events가 한 트랜잭션 범위에서 메시징 시스템에 이벤트를 보내고, 메시징 시스템이 다른 트랜잭션 범위에서 핸들러를 실행합니다.',
        '이벤트를 발생시키는 도메인 기능과 메시지 큐에 이벤트를 저장하는 절차를 한 트랜잭션으로 묶으려면 글로벌 트랜잭션이 필요합니다. 안전하게 이벤트를 전달할 수 있지만 전체 성능이 떨어집니다.',
      ],
      enter: enter(['svc', 'order', 'events', 'broker', 'handler', 'refund'], ['events-broker', 'broker-handler']),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('2', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('3', 'events', 'broker', 'message', '메시지 큐에 저장', 'Events가 같은 트랜잭션 범위에서 메시징 시스템에 이벤트를 보낸다', { broker: { status: 'active', items: [chip('m', 'OrderCanceledEvent', 'new')] }, svc: { status: 'idle' } }),
        ev('4', 'broker', 'handler', 'message', 'OrderCanceledEvent', '메시징 시스템이 다른 트랜잭션 범위에서 핸들러에 이벤트를 전달한다', { handler: { status: 'active' }, broker: { items: [chip('m', 'OrderCanceledEvent', 'committed')] } }),
        ev('5', 'handler', 'refund', 'request', 'refund()', '핸들러가 환불을 처리한다', { refund: { status: 'active' } }),
      ],
    },
    {
      id: 's8',
      title: '이벤트 저장소: 핸들러가 이벤트를 DB에 저장한다',
      detail: [
        '이벤트를 DB에 저장한 뒤에 별도 프로그램을 이용해서 이벤트 핸들러에 전달하는 방법입니다. `EventStoreHandler`의 `handle()` 메서드는 `eventStore.save()`로 이벤트 객체를 저장합니다.',
        'EventStore는 이벤트 객체를 JSON으로 직렬화해 payload에 저장합니다. 이벤트 발생과 이벤트 저장을 한 트랜잭션으로 처리하기 때문에, 트랜잭션에 성공하면 이벤트가 저장소에 보관된다는 것을 보장할 수 있습니다.',
      ],
      code: '@EventListener(Event.class)\npublic void handle(Event event) {\n    eventStore.save(event);\n}',
      enter: enter(['svc', 'order', 'events', 'pub', 'handler', 'store'], ['handler-store'], { handler: { label: 'EventStoreHandler', sublabel: '@EventListener(Event.class)' }, store: { items: [chip('r1', '저장된 이벤트')] } }),
      events: [
        ev('1', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('2', 'order', 'events', 'message', 'OrderCanceledEvent', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('3', 'events', 'pub', 'message', 'publishEvent()', 'Events가 퍼블리셔로 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('4', 'pub', 'handler', 'message', 'handle(event)', '퍼블리셔가 EventStoreHandler를 실행한다', { handler: { status: 'active' } }),
        ev('5', 'handler', 'store', 'data', 'eventStore.save()', 'EventStoreHandler가 직렬화한 이벤트를 evententry 테이블에 저장한다', { store: { status: 'active', items: [chip('r1', '저장된 이벤트'), chip('r2', '새 이벤트 · application/json', 'new')] } }),
      ],
    },
    {
      id: 's9',
      title: '포워더가 주기적으로 이벤트를 읽어 전송한다',
      detail: [
        '포워더는 EventForwarder, OffsetStore, EventSender로 구현합니다. `@Scheduled`로 `getAndSend()` 메서드를 주기적으로 실행하고, 포워더는 별도 스레드를 사용하므로 이벤트가 비동기로 처리됩니다.',
        '`getNextOffset()`으로 다음 offset을 구하고, `eventStore.get(nextOffset, limitSize)`로 이벤트를 읽어 `sendEvent(events)`로 전송합니다. 처리한 이벤트 개수가 0보다 크면 `saveNextOffset(nextOffset + processedCount)`로 다음 offset을 저장합니다.',
      ],
      code: '@Scheduled(initialDelay = 1000L, fixedDelay = 1000L)\npublic void getAndSend() {\n    long nextOffset = getNextOffset();\n    List<EventEntry> events = eventStore.get(nextOffset, limitSize);\n    if (!events.isEmpty()) {\n        int processedCount = sendEvent(events);\n        if (processedCount > 0) {\n            saveNextOffset(nextOffset + processedCount);\n        }\n    }\n}',
      enter: enter(['store', 'fwd', 'ext'], ['store-fwd', 'fwd-ext'], { store: { items: [chip('r1', '저장된 이벤트들')] }, fwd: { items: [chip('off', 'OffsetStore: nextOffset', 'cached')] } }),
      events: [
        ev('1', 'fwd', 'fwd', 'control', 'getNextOffset()', 'EventForwarder가 OffsetStore에서 다음 offset을 구한다', { fwd: { status: 'active' } }),
        ev('2', 'fwd', 'store', 'request', 'eventStore.get(nextOffset, limitSize)', 'EventForwarder가 offset부터 limitSize만큼 이벤트를 요청한다'),
        ev('3', 'store', 'fwd', 'data', '이벤트 목록', '이벤트 저장소가 이벤트 목록을 돌려준다', { fwd: { status: 'active', items: [chip('off', 'OffsetStore: nextOffset', 'cached'), chip('ev', '읽은 이벤트', 'new')] } }),
        ev('4', 'fwd', 'ext', 'message', 'eventSender.send(entry)', 'EventSender가 이벤트를 하나씩 전송한다', { ext: { status: 'active' } }),
        ev('5', 'fwd', 'fwd', 'control', 'saveNextOffset()', '처리한 개수만큼 다음 offset을 저장한다', { fwd: { status: 'idle', items: [chip('off', 'nextOffset + processedCount', 'committed')] }, ext: { status: 'idle' } }),
      ],
    },
    {
      id: 's10',
      title: '전송에 실패하면 실패한 이벤트부터 다시 읽는다',
      detail: [
        '`sendEvent(events)`는 처리한 이벤트 개수를 리턴합니다. 전송 중 예외가 발생하면 그때까지 전송한 개수만큼만 offset이 늘어나므로, 다음 주기에는 실패한 이벤트부터 다시 읽어 전송합니다.',
        '계속 실패하면 그 뒤의 이벤트도 전송되지 않는 문제가 생기므로, 포워더를 구현할 때는 실패한 이벤트의 재전송 횟수에 제한을 두어야 합니다.',
      ],
      enter: enter(['store', 'fwd', 'ext'], ['store-fwd', 'fwd-ext'], { store: { items: [chip('r1', '이벤트 1'), chip('r2', '이벤트 2'), chip('r3', '이벤트 3')] }, fwd: { items: [chip('off', 'nextOffset', 'cached')] } }),
      events: [
        ev('1', 'fwd', 'store', 'request', 'eventStore.get()', 'EventForwarder가 이벤트를 읽는다', { fwd: { status: 'active' } }),
        ev('2', 'fwd', 'ext', 'message', '이벤트 1 전송', 'EventForwarder가 첫 이벤트를 전송한다', { store: { items: [chip('r1', '이벤트 1', 'committed'), chip('r2', '이벤트 2'), chip('r3', '이벤트 3')] } }),
        ev('3', 'fwd', 'ext', 'error', '이벤트 2 전송 실패', '다음 이벤트 전송 중 예외가 발생한다', { store: { items: [chip('r1', '이벤트 1', 'committed'), chip('r2', '이벤트 2', 'warn'), chip('r3', '이벤트 3')] }, ext: { status: 'error' } }),
        ev('4', 'fwd', 'fwd', 'control', 'processedCount만큼 저장', 'EventForwarder가 전송한 개수만큼만 offset을 늘린다', { fwd: { status: 'idle', items: [chip('off', 'nextOffset → 이벤트 2', 'committed')] }, ext: { status: 'idle' } }),
        ev('다음 주기', 'fwd', 'store', 'request', '실패한 이벤트부터', '다음 주기에 EventForwarder가 실패한 이벤트부터 다시 읽는다', { fwd: { status: 'active' } }),
      ],
    },
    {
      id: 's11',
      title: 'API로 이벤트를 제공하면 클라이언트가 offset으로 읽어 간다',
      detail: [
        '포워더 대신 API로 이벤트를 외부에 제공할 수도 있습니다. 저장소에 이벤트를 저장하는 과정은 같고, 외부 핸들러가 `/api/events`로 이벤트를 읽어 가서 처리합니다.',
        'API를 사용하는 클라이언트는 일정 간격으로 마지막에 처리한 lastOffset을 구하고(없으면 0), 그 값을 offset으로 API를 실행해 받은 데이터를 처리한 뒤 offset + 데이터 개수를 lastOffset으로 저장합니다.',
      ],
      enter: enter(['store', 'fwd', 'ext'], ['store-fwd', 'fwd-ext'], { fwd: { label: 'EventApi', sublabel: '@RestController' }, ext: { label: 'API 클라이언트', sublabel: '외부 핸들러', items: [chip('lo', 'lastOffset', 'cached')] }, store: { items: [chip('r1', '이벤트 1'), chip('r2', '이벤트 2')] } }),
      events: [
        ev('1', 'ext', 'ext', 'control', 'lastOffset 구함', '클라이언트가 마지막에 처리한 lastOffset을 구한다', { ext: { status: 'active' } }),
        ev('2', 'ext', 'fwd', 'request', 'GET /api/events', '클라이언트가 lastOffset을 offset으로 API를 실행한다', { fwd: { status: 'active' } }),
        ev('3', 'fwd', 'store', 'request', 'eventStore.get(offset, limit)', 'EventApi가 이벤트 저장소에서 이벤트를 조회한다'),
        ev('4', 'fwd', 'ext', 'response', 'List<EventEntry>', 'EventApi가 이벤트 목록을 응답한다', { fwd: { status: 'idle' } }),
        ev('5', 'ext', 'ext', 'control', 'offset + 데이터 개수', '클라이언트가 데이터를 처리하고 offset + 데이터 개수를 lastOffset으로 저장한다', { ext: { status: 'idle', items: [chip('lo', 'lastOffset 갱신', 'committed')] } }),
      ],
    },
    {
      id: 's12',
      title: '동기 처리에서 DB 업데이트가 실패하면 결제만 취소된다',
      detail: [
        '주문 취소 이벤트 핸들러는 환불 서비스에 환불 처리를 요청하고, 환불 서비스는 외부 API를 호출해서 결제를 취소합니다. 이벤트를 동기로 처리하면 cancel부터 결제 취소 API까지 한 흐름으로 실행됩니다.',
        '12번 과정까지 모두 성공하고 13번 과정에서 DB 업데이트에 실패하면, 결제는 취소됐는데 DB에는 주문이 취소되지 않은 상태로 남게 됩니다.',
      ],
      enter: enter([...CHAIN, 'db'], []),
      events: [
        ev('1~2', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('3', 'order', 'events', 'request', 'raise()', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('4', 'events', 'pub', 'request', 'publishEvent()', 'Events가 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('5', 'pub', 'handler', 'request', 'handle()', '퍼블리셔가 핸들러를 실행한다', { handler: { status: 'active' } }),
        ev('6~7', 'handler', 'refund', 'request', 'refund() · 결제 취소 API', '핸들러가 환불을 요청하고 환불 서비스가 결제 취소 API를 호출한다', { refund: { status: 'active', items: [chip('p', '결제 취소됨', 'committed')] } }),
        ev('8~12', 'handler', 'svc', 'response', '차례로 리턴', '결제 취소부터 응용 서비스까지 차례로 리턴한다'),
        ev('13', 'svc', 'db', 'error', 'DB 업데이트 실패', '응용 서비스의 DB 업데이트가 실패한다', { db: { status: 'error', items: [chip('o', '주문 취소 안 됨', 'warn')] }, svc: { status: 'error' } }),
      ],
    },
    {
      id: 's13',
      title: '비동기 처리에서 결제 취소 API가 실패하면 주문만 취소된다',
      detail: [
        '이벤트를 비동기로 처리하면 이벤트 핸들러를 호출하는 5번 과정이 비동기로 실행되어, 응용 서비스의 DB 업데이트가 먼저 끝납니다.',
        '이때 12번 과정에서 외부 API 호출에 실패하면, DB에는 주문이 취소된 상태로 데이터가 바뀌었는데 결제는 취소되지 않은 상태로 남게 됩니다.',
      ],
      enter: enter([...CHAIN, 'db'], []),
      events: [
        ev('1~2', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 주문을 취소한다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('3', 'order', 'events', 'request', 'raise()', 'Order가 이벤트를 발생시킨다', { events: { status: 'active' } }),
        ev('4', 'events', 'pub', 'request', 'publishEvent()', 'Events가 이벤트를 발행한다', { pub: { status: 'active' } }),
        ev('5', 'pub', 'handler', 'message', 'handle() 비동기', '퍼블리셔가 핸들러를 비동기로 실행한다', { handler: { status: 'running' } }),
        ev('9', 'svc', 'db', 'data', 'DB 업데이트', '응용 서비스의 DB 업데이트가 먼저 끝난다', { db: { items: [chip('o', '주문 취소됨', 'committed')] }, svc: { status: 'idle' } }),
        ev('11', 'handler', 'refund', 'request', 'refund()', '핸들러가 환불을 요청한다', { refund: { status: 'active' } }),
        ev('12', 'refund', 'refund', 'error', '결제 취소 API 실패', '환불 서비스의 결제 취소 API 호출이 실패한다', { refund: { status: 'error', items: [chip('p', '결제 취소 안 됨', 'warn')] }, handler: { status: 'error' } }),
      ],
    },
    {
      id: 's14',
      title: 'AFTER_COMMIT: 트랜잭션이 성공할 때만 핸들러를 실행한다',
      detail: [
        '이벤트 처리 실패와 트랜잭션 실패를 모두 고려하면 복잡해지므로, 트랜잭션이 성공할 때만 이벤트 핸들러를 실행해 경우의 수를 줄입니다. `@TransactionalEventListener` 애너테이션은 스프링 트랜잭션 상태에 따라 이벤트 핸들러를 실행할 수 있게 합니다.',
        '`TransactionPhase.AFTER_COMMIT`은 커밋에 성공한 뒤에 핸들러 메서드를 실행합니다. 트랜잭션이 롤백되면 핸들러가 실행되지 않으므로, DB에는 주문이 취소되지 않았는데 결제만 취소되는 경우는 생기지 않습니다.',
      ],
      code: '@TransactionalEventListener(\n    classes = OrderCanceledEvent.class,\n    phase = TransactionPhase.AFTER_COMMIT\n)\npublic void handle(OrderCanceledEvent event) {\n    refundService.refund(event.getOrderNumber());\n}',
      enter: enter([...CHAIN, 'db'], [], { handler: { sublabel: 'AFTER_COMMIT' } }),
      events: [
        ev('커밋 성공', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 주문을 취소하고 Order가 이벤트를 발생시킨다', { svc: { status: 'active' }, order: { status: 'active' } }),
        ev('커밋 성공', 'svc', 'db', 'data', '커밋', '응용 서비스의 트랜잭션이 커밋에 성공한다', { db: { items: [chip('o', '주문 취소됨', 'committed')] } }),
        ev('커밋 성공', 'pub', 'handler', 'message', '커밋 뒤 handle()', '커밋에 성공한 뒤에 핸들러가 실행된다', { handler: { status: 'active' } }),
        ev('커밋 성공', 'handler', 'refund', 'request', 'refund()', '핸들러가 환불을 처리한다', { refund: { status: 'active', items: [chip('p', '결제 취소됨', 'committed')] }, svc: { status: 'idle' } }),
        ev('롤백', 'svc', 'db', 'error', '롤백', '다른 요청에서는 트랜잭션이 롤백된다', { db: { status: 'error', items: [chip('o', '롤백 · 주문 그대로', 'warn')] }, handler: { status: 'idle' }, refund: { status: 'idle', items: [] } }),
        ev('롤백', 'handler', 'handler', 'control', '실행 안 됨', '롤백되면 핸들러가 실행되지 않아 결제도 취소되지 않는다', { handler: { status: 'stopped', items: [chip('x', '실행 안 됨', 'expired')] } }),
      ],
    },
  ],
  summary: {
    points: [
      'Order가 외부 서비스를 직접 부르면 주문 로직과 결제 로직이 섞이고, 외부 서비스의 실패·지연이 주문 취소에 그대로 전해집니다.',
      '이벤트 생성 주체가 `Events.raise()`로 이벤트를 발생시키면 `ApplicationEventPublisher`가 `@EventListener` 메서드를 실행합니다. 핸들러가 늘어나도 Order의 코드는 바뀌지 않습니다.',
      '동기로 처리하면 핸들러가 끝나야 응용 서비스도 끝납니다. `@Async`, 메시징 시스템, 이벤트 저장소와 포워더·API로 이벤트를 비동기로 처리할 수 있습니다.',
      '이벤트 저장소 방식은 이벤트 발생과 저장을 한 트랜잭션으로 처리해 이벤트를 잃지 않고, 포워더는 처리한 개수만큼만 offset을 늘려 실패한 이벤트부터 다시 보냅니다.',
      '동기·비동기 어느 쪽이든 이벤트 처리 실패와 트랜잭션 실패를 함께 고려해야 하고, `TransactionPhase.AFTER_COMMIT`으로 커밋에 성공할 때만 핸들러를 실행하면 경우의 수가 줄어듭니다.',
    ],
    commands: [
      'Events.raise(new OrderCanceledEvent(number.getNumber()));',
      '@EventListener(OrderCanceledEvent.class)',
      '@EnableAsync',
      '@Async',
      '@Scheduled(initialDelay = 1000L, fixedDelay = 1000L)',
      '@TransactionalEventListener(classes = OrderCanceledEvent.class, phase = TransactionPhase.AFTER_COMMIT)',
    ],
  },
}

export default lesson
