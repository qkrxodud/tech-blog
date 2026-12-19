// 3편 애그리거트 — 사실은 content/ddd-aggregate/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['ext', 'si', 'order', 'lines', 'svc', 'member', 'orderRepo', 'memberRepo', 'db'] as const
type Id = (typeof IDS)[number]
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>> = {}, edges: Record<string, EdgePatch> = {}) => ({
  nodes: Object.fromEntries(IDS.map((id) => [id, { status: 'idle', items: [], ...p[id] }])) as Record<string, NodePatch>,
  edges: { 'order-member': { hidden: false, dashed: false }, ...edges },
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'ddd-aggregate',
  category: 'ddd-start',
  order: 3,
  title: '[도메인 주도 개발 시작하기] 애그리거트',
  subtitle: '애그리거트 루트를 거쳐서만 상태를 바꾸는 이유와, 한 트랜잭션에서 한 애그리거트만 수정하는 구조, 리포지터리 단위와 ID 참조를 따라갑니다.',
  nodes: [
    { id: 'ext', label: '외부 코드', kind: 'client', x: 110, y: 300, sublabel: '애그리거트 밖' },
    { id: 'si', label: 'ShippingInfo', kind: 'entity', x: 380, y: 110, sublabel: '배송지 밸류' },
    { id: 'order', label: 'Order', kind: 'entity', x: 380, y: 300, w: 200, sublabel: '주문 애그리거트 루트' },
    { id: 'lines', label: 'OrderLines', kind: 'entity', x: 380, y: 490, w: 215, sublabel: 'OrderLine 목록' },
    { id: 'svc', label: 'changeOrderService', kind: 'app', x: 700, y: 110, w: 225, sublabel: '응용 서비스' },
    { id: 'member', label: 'Member', kind: 'entity', x: 700, y: 300, sublabel: '회원 애그리거트' },
    { id: 'orderRepo', label: 'OrderRepository', kind: 'bean', x: 890, y: 200, w: 190 },
    { id: 'memberRepo', label: 'MemberRepository', kind: 'bean', x: 880, y: 400, w: 210 },
    { id: 'db', label: 'DB', kind: 'db', x: 640, y: 520, sublabel: '애그리거트 테이블' },
  ],
  edges: [
    { id: 'ext-order', from: 'ext', to: 'order' },
    { id: 'ext-si', from: 'ext', to: 'si', dashed: true },
    { id: 'ext-lines', from: 'ext', to: 'lines', dashed: true },
    { id: 'order-si', from: 'order', to: 'si' },
    { id: 'order-lines', from: 'order', to: 'lines' },
    { id: 'svc-order', from: 'svc', to: 'order' },
    { id: 'order-member', from: 'order', to: 'member' },
    { id: 'svc-member', from: 'svc', to: 'member' },
    { id: 'svc-orderRepo', from: 'svc', to: 'orderRepo' },
    { id: 'svc-memberRepo', from: 'svc', to: 'memberRepo' },
    { id: 'orderRepo-db', from: 'orderRepo', to: 'db' },
    { id: 'memberRepo-db', from: 'memberRepo', to: 'db' },
  ],
  intro: {
    problem: '구매할 상품의 개수를 바꾸면 OrderLine의 quantity와 함께 Order의 totalAmounts도 바뀌어야 합니다. 애그리거트 밖에서 내부 객체를 직접 고치면 이런 도메인 규칙을 건너뛰어 데이터 일관성이 깨집니다.',
    why: [
      '애그리거트는 연관된 객체를 하나로 묶고, 그 전체를 관리하는 주체로 루트 엔티티를 둡니다. 주문 애그리거트에서는 Order가 루트이고, 밖에서는 Order가 제공하는 기능을 통해서만 내부 객체를 바꿉니다.',
      '한 트랜잭션에서는 한 개의 애그리거트만 수정하고, 두 애그리거트를 함께 바꿔야 하면 응용 서비스가 각각 바꿉니다. 다른 애그리거트는 필드 대신 ID로 참조하고, 필요할 때 리포지터리로 조회합니다.',
    ],
    goals: [
      '외부 코드가 밸류를 꺼내 직접 바꿀 때와 루트의 메서드를 거칠 때의 차이',
      'getOrderLines()로 꺼낸 목록을 바꿔 총액이 어긋나는 장면',
      'Order가 Member까지 바꾸는 구조와 응용 서비스가 각각 바꾸는 구조',
      '리포지터리가 애그리거트 단위로 저장·조회하는 모습',
      'Member를 MemberId로 참조하고 리포지터리로 구하는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '밸류를 꺼내 직접 바꾸면 루트의 규칙을 건너뛴다',
      detail: [
        '애그리거트 외부에서 애그리거트에 속한 객체를 직접 변경하면 안 됩니다. 아래 코드는 애그리거트 루트인 Order에서 ShippingInfo를 가져와 직접 정보를 변경합니다.',
        '주문 상태와 상관없이 배송지 주소를 변경하므로, 업무 규칙을 무시하고 DB 테이블의 데이터를 직접 수정하는 것과 같은 결과가 됩니다. 즉 논리적인 데이터 일관성이 깨지게 됩니다.',
      ],
      code: 'ShippingInfo si = order.getShippingInfo();\nsi.setAddress(newAddress);',
      enter: enter({ ext: { status: 'active' }, order: { items: [chip('o-st', '출고 여부 확인 필요')] } }),
      events: [
        ev('1', 'ext', 'order', 'request', 'getShippingInfo()', '외부 코드가 Order에서 ShippingInfo를 꺼낸다'),
        ev('2', 'order', 'ext', 'response', 'ShippingInfo', 'Order가 내부의 ShippingInfo를 그대로 돌려준다'),
        ev('3', 'ext', 'si', 'error', 'setAddress(newAddress)', '외부 코드가 ShippingInfo의 주소를 직접 바꾼다', {
          si: { status: 'error', items: [chip('si-a', '주소 바뀜', 'warn')] },
        }),
        ev('4', 'order', 'order', 'error', '주문 상태 확인 없음', 'Order는 출고 여부를 확인하지 못한 채 배송지가 바뀐다', {
          order: { status: 'error', items: [chip('o-st', '일관성 깨짐', 'expired')] },
        }),
      ],
    },
    {
      id: 's2',
      title: '루트의 메서드를 거치면 규칙 검사가 먼저 실행된다',
      detail: [
        '애그리거트 루트는 도메인 규칙을 구현한 기능을 제공합니다. changeShippingInfo()는 배송지를 바꾸기 전에 `verifyNotYetShipped()`로 아직 출고 전인지 확인합니다.',
        '외부 코드는 새로운 밸류 객체를 만들어 루트의 메서드에 전달하고, set 메서드는 private이라 Order 안에서만 새 객체를 할당합니다. 루트의 메서드를 거치면서 `verifyNotYetShipped()`가 반드시 실행됩니다.',
      ],
      code: 'public void changeShippingInfo(ShippingInfo newShippingInfo) {\n    verifyNotYetShipped();\n    setShippingInfo(newShippingInfo);\n}',
      enter: enter({ ext: { status: 'active' } }),
      events: [
        ev('1', 'ext', 'order', 'request', 'changeShippingInfo()', '외부 코드가 새 ShippingInfo를 만들어 Order의 changeShippingInfo()에 전달한다', {
          order: { status: 'active', items: [chip('o-new', '새 ShippingInfo', 'new')] },
        }),
        ev('2', 'order', 'order', 'control', 'verifyNotYetShipped()', 'Order가 출고 전인지 먼저 확인한다', {
          order: { status: 'active', items: [chip('o-new', '새 ShippingInfo', 'new'), chip('o-v', '출고 전 확인', 'committed')] },
        }),
        ev('3', 'order', 'si', 'data', 'setShippingInfo()', 'Order가 private set 메서드로 새 ShippingInfo 객체를 할당한다', {
          si: { status: 'active', items: [chip('si-n', '새 객체로 교체', 'committed')] },
        }),
      ],
    },
    {
      id: 's3',
      title: '밸류가 불변이면 밖에서 바꾸는 코드는 컴파일되지 않는다',
      detail: [
        '루트를 통해서만 도메인 로직을 구현하려면 공개(public) set 메서드를 만들지 않고, 밸류 타입은 불변으로 구현하는 습관이 필요합니다. 공개 set 메서드는 도메인의 의미나 의도를 표현하지 못하고, 도메인 로직을 응용 영역이나 표현 영역으로 분산시킵니다.',
        '밸류를 불변 타입으로 구현하면 애그리거트 루트에서 밸류 객체를 구하더라도 애그리거트 외부에서 그 상태를 바꿀 수 없습니다. 루트가 제공하는 메서드에 새로운 밸류 객체를 전달하는 방법밖에 남지 않습니다.',
      ],
      code: 'ShippingInfo si = order.getShippingInfo();\nsi.setAddress(newAddress); // ShippingInfo가 불변이면, 이 코드는 컴파일 에러!.',
      enter: enter({ ext: { status: 'active' }, si: { items: [chip('si-i', '불변', 'cached')] } }),
      events: [
        ev('1', 'ext', 'order', 'request', 'getShippingInfo()', '외부 코드가 Order에서 ShippingInfo를 구한다'),
        ev('2', 'ext', 'si', 'error', '컴파일 에러', '외부 코드가 setAddress()를 부르지만 불변 밸류라 컴파일되지 않는다', {
          si: { status: 'idle', items: [chip('si-i', '불변', 'cached'), chip('si-x', '변경 메서드 없음', 'default')] },
        }),
        ev('3', 'ext', 'order', 'request', 'changeShippingInfo()', '외부 코드는 루트의 메서드에 새 밸류를 넘기는 길만 남는다', {
          order: { status: 'active', items: [chip('o-v', '출고 전 확인', 'committed')] },
        }),
      ],
    },
    {
      id: 's4',
      title: 'getOrderLines()로 꺼낸 목록을 바꾸면 총액이 어긋난다',
      detail: [
        '애그리거트 루트는 기능 실행을 내부 객체에 위임하기도 합니다. OrderLine 목록을 OrderLines라는 별도 클래스로 분리했다면, OrderLines는 `changeOrderLines()`와 `getTotalAmounts()` 같은 기능을 제공합니다.',
        '그런데 Order가 `getOrderLines()`처럼 OrderLines를 구할 수 있는 메서드를 제공하면 애그리거트 외부에서 OrderLines의 기능을 실행할 수 있게 됩니다. 주문의 OrderLine 목록은 바뀌는데 총합은 다시 계산하지 않는 버그가 생깁니다.',
      ],
      code: 'OrderLines lines  = order.getOrderLines();\nlines.changeOrderLines(newOrderLines);',
      enter: enter({
        ext: { status: 'active' },
        order: { items: [chip('o-t', 'totalAmounts', 'committed')] },
        lines: { items: [chip('l-1', '기존 목록', 'committed')] },
      }),
      events: [
        ev('1', 'ext', 'order', 'request', 'getOrderLines()', '외부 코드가 Order에서 OrderLines를 꺼낸다'),
        ev('2', 'order', 'ext', 'response', 'OrderLines', 'Order가 내부의 OrderLines를 돌려준다'),
        ev('3', 'ext', 'lines', 'error', 'changeOrderLines()', '외부 코드가 OrderLines의 목록을 직접 바꾼다', {
          lines: { status: 'active', items: [chip('l-1', '새 목록', 'new')] },
        }),
        ev('4', 'order', 'order', 'error', '총합 재계산 없음', 'Order의 totalAmounts는 다시 계산되지 않아 목록과 값이 어긋난다', {
          order: { status: 'error', items: [chip('o-t', 'totalAmounts 그대로', 'expired')] },
        }),
      ],
    },
    {
      id: 's5',
      title: '불변으로 두거나 변경 기능의 범위를 좁힌다',
      detail: [
        '이러한 버그가 생기지 않도록 OrderLines를 미리 불변으로 구현하면 됩니다.',
        '보통 한 애그리거트에 속하는 모델은 한 패키지에 속하기 때문에, 변경 기능을 패키지 범위나 protected 범위로 한정하면 애그리거트 외부에서 상태 변경 기능을 실행하는 것을 막을 수 있습니다.',
      ],
      enter: enter({
        ext: { status: 'active' },
        order: { items: [chip('o-t', 'totalAmounts', 'committed')] },
        lines: { items: [chip('l-p', '변경 기능: 패키지·protected', 'cached')] },
      }),
      events: [
        ev('1', 'ext', 'lines', 'error', '범위 밖이라 막힘', '외부 코드가 OrderLines의 변경 기능을 부르려 하지만 패키지 범위라 실행할 수 없다', {
          lines: { status: 'idle', items: [chip('l-p', '변경 기능: 패키지·protected', 'cached')] },
        }),
        ev('2', 'order', 'lines', 'data', '루트가 위임', 'Order는 같은 패키지에 있어 OrderLines에 기능 실행을 위임할 수 있다', {
          order: { status: 'active', items: [chip('o-t', 'totalAmounts', 'committed')] },
          lines: { status: 'active', items: [chip('l-p', '변경 기능: 패키지·protected', 'cached')] },
        }),
      ],
    },
    {
      id: 's6',
      title: 'Order가 Member의 주소까지 바꾸면 두 애그리거트를 수정한다',
      detail: [
        '트랜잭션 범위는 작을수록 좋습니다. 한 개 테이블을 수정하면 잠그는 대상이 한 개 테이블의 한 행으로 한정되지만, 여러 테이블을 수정하면 잠금 대상이 더 많아집니다. 같은 이유로 **한 트랜잭션에서는 한 개의 애그리거트만 수정해야 합니다.**',
        '아래 shipTo()는 Order 애그리거트가 자신의 책임 범위를 넘어 Member 애그리거트의 상태까지 관리하는 구조입니다. 한 애그리거트가 다른 애그리거트의 기능에 의존하기 시작하면 결합도가 높아지고, 수정 비용이 늘어 유지보수가 어려워집니다.',
      ],
      code: 'verifyNotYetShipped();\nif (useNewShippingAddrAsMemberAddr) {\n    // 다른 애그리거트의 상태를 변경하면 안 됨!.\n    orderer.getMember().changeAddress(newShippingInfo.getAddress());\n}',
      enter: enter({ svc: { status: 'active' } }),
      events: [
        ev('1', 'svc', 'order', 'request', 'shipTo()', '응용 서비스가 Order의 shipTo()를 호출한다', { order: { status: 'active' } }),
        ev('2', 'order', 'order', 'control', 'verifyNotYetShipped()', 'Order가 출고 전인지 확인한다', {
          order: { status: 'active', items: [chip('o-v', '배송지 변경', 'committed')] },
        }),
        ev('3', 'order', 'member', 'error', 'changeAddress()', 'Order가 orderer.getMember()로 Member에 접근해 회원 주소까지 바꾼다', {
          member: { status: 'error', items: [chip('m-a', '회원 주소 변경', 'warn')] },
        }),
        ev('4', 'order', 'order', 'error', '애그리거트 둘 수정', '한 트랜잭션에서 두 애그리거트를 수정해 충돌 가능성과 결합도가 커진다', {
          order: { status: 'error', items: [chip('o-v', '배송지 변경', 'committed'), chip('o-x', '책임 범위를 넘음', 'expired')] },
        }),
      ],
    },
    {
      id: 's7',
      title: '응용 서비스가 한 트랜잭션 안에서 각각 바꾼다',
      detail: [
        '부득이하게 한 트랜잭션으로 두 개 이상의 애그리거트를 수정해야 한다면, 애그리거트에서 다른 애그리거트를 직접 수정하지 말고 응용 서비스에서 두 애그리거트를 수정하도록 합니다.',
        'Order와 Member는 각자 자기 상태만 변경하고, 두 애그리거트를 함께 바꾸는 판단은 응용 서비스가 맡습니다.',
      ],
      code: '@Transactional\npublic void changeShippingInfo(OrderId id, ShippingInfo newShippingInfo,\n     boolean useNewShippingAddrAsMemberAddr) {\n    Order order = orderRepository.findById(id);\n    if (order == null) throw new OrderNotFoundException();\n    order.shipTo(newShippingInfo);\n    if (useNewShippingAddrAsMemberAddr) {\n        Member member = findMember(order.getOrderer());\n        member.changeAddress(newShippingInfo.getAddress());\n    }\n}',
      enter: enter({ svc: { status: 'active', items: [chip('svc-tx', '@Transactional', 'cached')] } }),
      events: [
        ev('1', 'svc', 'orderRepo', 'request', 'findById(id)', '응용 서비스가 OrderRepository에서 Order를 구한다', { orderRepo: { status: 'active' } }),
        ev('2', 'orderRepo', 'svc', 'response', 'Order', 'OrderRepository가 Order를 돌려준다'),
        ev('3', 'svc', 'order', 'request', 'shipTo(newShippingInfo)', '응용 서비스가 Order의 배송지를 바꾼다', {
          order: { status: 'active', items: [chip('o-v', '배송지 변경', 'committed')] },
        }),
        ev('4', 'svc', 'svc', 'control', 'findMember()', '응용 서비스가 findMember(order.getOrderer())로 Member를 구한다'),
        ev('5', 'svc', 'member', 'request', 'changeAddress()', '응용 서비스가 Member의 주소를 바꾼다', {
          member: { status: 'active', items: [chip('m-a', '회원 주소 변경', 'committed')] },
        }),
      ],
    },
    {
      id: 's8',
      title: '리포지터리는 애그리거트 전체를 저장한다',
      detail: [
        '애그리거트는 개념상 완전한 한 개의 도메인 모델을 표현하므로, 객체의 영속성을 처리하는 리포지터리는 애그리거트 단위로 존재합니다.',
        'Order 애그리거트와 관련된 테이블이 세 개라면, 저장할 때 애그리거트 루트와 매핑되는 테이블뿐만 아니라 애그리거트에 속한 모든 구성요소에 매핑된 테이블에도 데이터를 저장해야 합니다.',
      ],
      code: '// 리포지터리에 애그리거트를 저장하면 애그리거트 전체를 영속화해야 한다.\norderRepository.save(order);',
      enter: enter({ svc: { status: 'active' }, order: { items: [chip('o-r', '루트', 'default'), chip('o-c', '구성요소', 'default')] } }),
      events: [
        ev('1', 'svc', 'orderRepo', 'request', 'save(order)', '응용 서비스가 Order 애그리거트를 리포지터리에 저장한다', {
          orderRepo: { status: 'active', items: [chip('r-a', 'Order 애그리거트', 'new')] },
        }),
        ev('2', 'orderRepo', 'db', 'data', '애그리거트 전체', 'OrderRepository가 루트와 모든 구성요소의 테이블에 데이터를 저장한다', {
          db: { status: 'active', items: [chip('db-r', '루트 테이블', 'committed'), chip('db-c', '구성요소 테이블', 'committed')] },
        }),
      ],
    },
    {
      id: 's9',
      title: '조회할 때도 완전한 애그리거트를 돌려준다',
      detail: [
        '조회할 때도 마찬가지로 리포지터리는 완전한 애그리거트를 제공해야 합니다.',
        'order가 온전한 애그리거트가 아니면 `order.cancel()` 같은 기능을 실행하는 도중 NullPointException과 같은 문제가 발생합니다.',
      ],
      code: 'Order order = orderRepository.findById(orderId);\norder.cancel();',
      enter: enter({
        svc: { status: 'active' },
        db: { items: [chip('db-r', '루트 테이블', 'committed'), chip('db-c', '구성요소 테이블', 'committed')] },
      }),
      events: [
        ev('1', 'svc', 'orderRepo', 'request', 'findById(orderId)', '응용 서비스가 리포지터리에 Order를 요청한다', { orderRepo: { status: 'active' } }),
        ev('2', 'orderRepo', 'db', 'request', '애그리거트 조회', 'OrderRepository가 애그리거트에 속한 테이블을 읽는다', { db: { status: 'active' } }),
        ev('3', 'db', 'orderRepo', 'data', '루트·구성요소', 'DB가 루트와 구성요소의 데이터를 돌려준다'),
        ev('4', 'orderRepo', 'svc', 'response', '완전한 Order', 'OrderRepository가 완전한 Order 애그리거트를 돌려준다', {
          order: { items: [chip('o-r', '루트', 'committed'), chip('o-c', '구성요소', 'committed')] },
        }),
        ev('5', 'svc', 'order', 'request', 'cancel()', '응용 서비스가 완전한 Order에서 cancel()을 실행한다', {
          order: { status: 'active', items: [chip('o-r', '루트', 'committed'), chip('o-c', '구성요소', 'committed'), chip('o-x', '주문 취소', 'new')] },
        }),
      ],
    },
    {
      id: 's10',
      title: '필드로 Member를 직접 참조하면 탐색은 쉽다',
      detail: [
        'Order 애그리거트의 Orderer가 필드로 Member를 직접 참조하면 `order.getOrderer().getMember().getId()`처럼 쉽게 탐색할 수 있어 구현이 편리합니다.',
        '하지만 필드를 이용한 애그리거트 참조는 편한 탐색 오용, 성능에 대한 고민, 확장 어려움 같은 문제를 일으킬 수 있습니다. 다른 애그리거트 객체에 접근할 수 있으면 구현이 편하다는 이유로 다른 애그리거트를 수정하고 싶어지기 쉽고, JPA에서는 지연 로딩과 즉시 로딩 중 무엇을 쓸지 고민해야 하며, 도메인별로 시스템을 나눠 서로 다른 DBMS를 쓰면 JPA 같은 단일 기술로 참조할 수 없습니다.',
      ],
      code: 'order.getOrderer().getMember().getId();',
      enter: enter({ order: { items: [chip('o-m', 'Orderer → Member 필드', 'warn')] } }),
      events: [
        ev('1', 'order', 'member', 'data', 'getMember()', 'Order가 Orderer의 Member 필드로 Member 애그리거트를 바로 탐색한다', {
          member: { status: 'active', items: [chip('m-id', 'getId()', 'default')] },
        }),
        ev('2', 'order', 'member', 'error', '편한 탐색 오용', 'Order가 직접 참조를 따라가 Member의 상태까지 바꾸고 싶어진다', {
          member: { status: 'error', items: [chip('m-id', 'getId()', 'default'), chip('m-w', '다른 애그리거트 수정 유혹', 'warn')] },
        }),
      ],
    },
    {
      id: 's11',
      title: 'Orderer가 MemberId만 갖게 한다',
      detail: [
        '위 세 가지 문제를 완화할 때 사용할 수 있는 것이 **ID를 이용해서 다른 애그리거트를 참조**하는 방식입니다. Orderer가 Member 객체 대신 MemberId만 갖도록 바꿉니다.',
        'ID 참조를 사용하면 모든 객체가 참조로 연결되지 않고, 한 애그리거트에 속한 객체들만 참조로 연결됩니다.',
      ],
      enter: enter({ order: { items: [chip('o-m', 'Orderer → Member 필드', 'warn')] } }),
      events: [
        ev('1', 'order', 'order', 'control', 'MemberId 값만', 'Order의 Orderer가 Member 객체 대신 MemberId 값만 갖는다', {
          order: { status: 'active', items: [chip('o-m', 'Orderer: MemberId', 'committed')] },
        }),
        {
          id: 'e-cut',
          time: '2',
          from: 'order',
          to: 'member',
          kind: 'control',
          label: '참조 끊김',
          description: 'Order와 Member 사이의 객체 참조가 사라지고 ID로만 이어진다',
          apply: { edges: { 'order-member': { dashed: true } }, nodes: { member: { status: 'idle', items: [] } } },
        },
      ],
    },
    {
      id: 's12',
      title: '다른 애그리거트는 응용 서비스가 ID로 조회한다',
      detail: [
        '다른 애그리거트가 필요하면 응용 서비스에서 ID로 리포지터리를 조회합니다. Order에서 MemberId를 꺼내 MemberRepository로 Member를 구한 뒤 주소를 바꿉니다.',
        'ID를 이용한 참조 방식을 사용하면 복잡도가 낮아지고, 한 애그리거트에서 다른 애그리거트를 수정하는 문제를 근원적으로 방지할 수 있습니다. 애그리거트별로 다른 구현 기술을 쓰는 것도 가능해져, Order 애그리거트는 JPA로 오라클에, Product 애그리거트는 Mongo 구현으로 몽고 DB에 저장할 수도 있습니다.',
      ],
      code: 'Order order = orderRepository.findById(id);\nif (order == null) throw new OrderNotFoundException();\norder.shipTo(newShippingInfo);\nif (useNewShippingAddrAsMemberAddr) {\n    // ID를 이용해서 참조로하는 애그리거트를 구한다.\n    Member member = memberRepository.findById(order.getOrderer().getMemberId());\n    member.changeAddress(newShippingInfo.getAddress());\n}',
      enter: enter(
        { svc: { status: 'active', items: [chip('svc-tx', '@Transactional', 'cached')] }, order: { items: [chip('o-m', 'Orderer: MemberId', 'committed')] } },
        { 'order-member': { dashed: true } },
      ),
      events: [
        ev('1', 'svc', 'orderRepo', 'request', 'findById(id)', '응용 서비스가 OrderRepository에서 Order를 구한다', { orderRepo: { status: 'active' } }),
        ev('2', 'orderRepo', 'svc', 'response', 'Order', 'OrderRepository가 Order를 돌려준다'),
        ev('3', 'svc', 'order', 'request', 'shipTo(newShippingInfo)', '응용 서비스가 Order의 배송지를 바꾼다', {
          order: { status: 'active', items: [chip('o-m', 'Orderer: MemberId', 'committed'), chip('o-v', '배송지 변경', 'committed')] },
        }),
        ev('4', 'order', 'svc', 'data', 'getMemberId()', 'Order가 Orderer의 MemberId를 응용 서비스에 건넨다'),
        ev('5', 'svc', 'memberRepo', 'request', 'findById(memberId)', '응용 서비스가 MemberId로 MemberRepository에서 Member를 조회한다', { memberRepo: { status: 'active' } }),
        ev('6', 'memberRepo', 'svc', 'response', 'Member', 'MemberRepository가 Member를 돌려준다'),
        ev('7', 'svc', 'member', 'request', 'changeAddress()', '응용 서비스가 Member의 주소를 바꾼다', {
          member: { status: 'active', items: [chip('m-a', '회원 주소 변경', 'committed')] },
        }),
      ],
    },
  ],
  summary: {
    points: [
      '애그리거트는 연관된 엔티티와 밸류를 하나로 묶고, 루트 엔티티가 애그리거트 전체의 일관성을 관리합니다.',
      '외부에서 내부 객체를 직접 바꾸지 못하도록 공개 set 메서드를 두지 않고 밸류는 불변으로 구현합니다. 변경은 루트가 제공하는 메서드에 새 밸류를 넘겨서 합니다.',
      '내부 객체를 꺼내 주는 메서드는 총액 같은 값을 어긋나게 할 수 있으므로, 불변으로 두거나 변경 기능을 패키지·protected 범위로 한정합니다.',
      '한 트랜잭션에서는 한 개의 애그리거트만 수정하고, 두 개 이상을 바꿔야 하면 응용 서비스가 각각 바꿉니다.',
      '리포지터리는 애그리거트 단위로 저장·조회하고, 다른 애그리거트는 ID로 참조해 응용 서비스에서 리포지터리로 구합니다.',
    ],
  },
}

export default lesson
