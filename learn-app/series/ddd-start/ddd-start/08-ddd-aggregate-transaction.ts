// 8편 애그리거트 트랜잭션 관리 — 사실은 content/ddd-aggregate-transaction/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['svc', 'lock', 'locks', 't1', 't2', 'agg', 'aggb', 'db'] as const
type Id = (typeof IDS)[number]
const BASE: Record<Id, NodePatch> = {
  svc: { label: '응용 서비스', sublabel: '표현 영역이 예외 처리' },
  lock: { label: 'LockManager', sublabel: 'SpringLockManager' },
  locks: { label: 'locks 테이블', sublabel: 'type·id 주요키' },
  t1: { label: '운영자 스레드', sublabel: '배송 상태 변경' },
  t2: { label: '고객 스레드', sublabel: '배송지 변경' },
  agg: { label: '주문 애그리거트', sublabel: 'Order' },
  aggb: { label: 'B 애그리거트', sublabel: '선점 잠금 대상' },
  db: { label: 'DB', sublabel: 'purchase_order' },
}
const B_EDGES = ['t1-aggb', 't2-aggb'] as const
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
// B 애그리거트는 교착 상태 단계에서만 보인다.
const enter = (p: Partial<Record<Id, NodePatch>> = {}, showB = false) => ({
  nodes: Object.fromEntries(
    IDS.map((id) => [id, { status: id === 'aggb' && !showB ? 'hidden' : 'idle', items: [], ...BASE[id], ...p[id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(B_EDGES.map((id) => [id, { hidden: !showB }])) as Record<string, EdgePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'ddd-aggregate-transaction',
  category: 'ddd-start',
  order: 8,
  title: '[도메인 주도 개발 시작하기] 애그리거트 트랜잭션 관리',
  subtitle: '같은 주문 애그리거트를 동시에 수정할 때 깨지는 일관성을 선점 잠금, 버전을 쓰는 비선점 잠금, 오프라인 선점 잠금으로 막는 흐름을 따라갑니다.',
  nodes: [
    { id: 'svc', label: '응용 서비스', kind: 'app', x: 500, y: 80, w: 190, sublabel: '표현 영역이 예외 처리' },
    { id: 'lock', label: 'LockManager', kind: 'bean', x: 760, y: 80, w: 205, sublabel: 'SpringLockManager' },
    { id: 'locks', label: 'locks 테이블', kind: 'db', x: 760, y: 520, w: 190, sublabel: 'type·id 주요키' },
    { id: 't1', label: '운영자 스레드', kind: 'thread', x: 100, y: 300, sublabel: '배송 상태 변경' },
    { id: 't2', label: '고객 스레드', kind: 'thread', x: 900, y: 300, sublabel: '배송지 변경' },
    { id: 'agg', label: '주문 애그리거트', kind: 'entity', x: 500, y: 250, sublabel: 'Order' },
    { id: 'aggb', label: 'B 애그리거트', kind: 'entity', x: 500, y: 430, sublabel: '선점 잠금 대상', status: 'hidden' },
    { id: 'db', label: 'DB', kind: 'db', x: 220, y: 520, sublabel: 'purchase_order' },
  ],
  edges: [
    { id: 't1-svc', from: 't1', to: 'svc' },
    { id: 't2-svc', from: 't2', to: 'svc' },
    { id: 'svc-agg', from: 'svc', to: 'agg' },
    { id: 'svc-lock', from: 'svc', to: 'lock' },
    { id: 'lock-locks', from: 'lock', to: 'locks' },
    { id: 't1-agg', from: 't1', to: 'agg' },
    { id: 't2-agg', from: 't2', to: 'agg' },
    { id: 't1-aggb', from: 't1', to: 'aggb', hidden: true },
    { id: 't2-aggb', from: 't2', to: 'aggb', hidden: true },
    { id: 'agg-db', from: 'agg', to: 'db' },
  ],
  intro: {
    problem: '운영자는 기존 배송지를 기준으로 배송 상태를 바꾸고, 그사이 고객은 배송지를 바꿉니다. 두 스레드가 같은 주문 애그리거트를 동시에 수정하면 배송 중인 주문의 배송지가 바뀌어 일관성이 깨집니다.',
    why: [
      '먼저 애그리거트를 구한 스레드가 사용을 끝낼 때까지 다른 스레드가 수정하지 못하게 막는 것이 선점(Pessimistic) 잠금입니다. 잠금 순서에 따라 교착 상태가 생길 수 있어 최대 대기 시간을 지정합니다.',
      '조회와 변경이 서로 다른 트랜잭션이면 선점 잠금으로는 막을 수 없습니다. 이때는 버전 값을 조건으로 UPDATE를 실행해 DBMS에 반영하는 시점에 변경 가능 여부를 확인하는 비선점(Optimistic) 잠금을 씁니다.',
      '여러 트랜잭션에 걸쳐 동시 변경 자체를 막아야 하면, 첫 트랜잭션에서 잠금을 선점하고 마지막 트랜잭션에서 해제하는 오프라인 선점 잠금을 씁니다.',
    ],
    goals: [
      '두 스레드의 동시 수정이 일관성을 깨는 순간',
      '선점 잠금의 블로킹과 교착 상태, 최대 대기 시간',
      '버전 조건 UPDATE로 먼저 커밋한 쪽만 성공하는 모습',
      '화면에 받아 둔 버전으로 여러 트랜잭션을 확인하는 흐름',
      'LockManager로 잠금을 선점·확인·해제·연장하는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '두 스레드가 같은 주문을 동시에 수정하면 일관성이 깨진다',
      detail: [
        '운영자는 기존 배송지 정보를 이용해서 배송 상태를 변경하고, 고객은 배송지 정보를 변경합니다. 두 스레드가 각자 주문 애그리거트를 구해 수정하고 커밋합니다.',
        '운영자는 기존 배송지를 기준으로 배송 상태를 변경했는데, 그 뒤에 고객의 변경이 커밋되면서 배송지가 바뀝니다. 이렇게 두 스레드가 같은 애그리거트를 동시에 수정하면 일관성이 깨지는 문제가 발생합니다.',
      ],
      enter: enter({ agg: { items: [chip('ship', '배송지: 기존'), chip('state', '배송 전')] } }),
      events: [
        ev('1', 't1', 'agg', 'request', '애그리거트 구함', '운영자 스레드가 주문 애그리거트를 구한다', { t1: { status: 'active', items: [chip('t1-ship', '기존 배송지 기준')] } }),
        ev('1', 't2', 'agg', 'request', '애그리거트 구함', '고객 스레드도 같은 주문 애그리거트를 구한다', { t2: { status: 'active' } }),
        ev('2', 't1', 'agg', 'control', '배송 상태 변경·커밋', '운영자 스레드가 배송 상태를 바꿔 커밋한다', { agg: { items: [chip('ship', '배송지: 기존'), chip('state', '배송 중', 'committed')] } }),
        ev('3', 't2', 'agg', 'control', '배송지 변경·커밋', '고객 스레드가 배송지를 바꿔 커밋한다', { agg: { status: 'error', items: [chip('ship', '배송지: 새 주소', 'warn'), chip('state', '배송 중', 'committed')] } }),
        ev('4', 'agg', 'agg', 'error', '일관성 깨짐', '배송 중인 주문의 배송지가 바뀌어 일관성이 깨진다', { t2: { status: 'idle' }, t1: { status: 'error' } }),
      ],
    },
    {
      id: 's2',
      title: '선점 잠금: 먼저 구한 스레드가 끝날 때까지 다른 스레드는 블로킹된다',
      detail: [
        '선점 잠금은 먼저 애그리거트를 구한 스레드가 애그리거트 사용이 끝날 때까지 다른 스레드가 해당 애그리거트를 수정하지 못하게 막는 방식입니다.',
        '스레드 2는 스레드 1이 트랜잭션을 커밋해 잠금을 해제할 때까지 블로킹되고, 잠금이 풀린 뒤에야 애그리거트를 구해 수정합니다. 선점 잠금은 흔히 비관적 락이라고 부르며, DB에서는 `SELECT ... FOR UPDATE`로 행을 잠급니다.',
      ],
      enter: enter({ t1: { label: '스레드 1', sublabel: '먼저 구함' }, t2: { label: '스레드 2', sublabel: '나중에 구함' } }),
      events: [
        ev('1', 't1', 'agg', 'request', '선점 잠금 구함', '스레드 1이 애그리거트를 구하며 선점 잠금을 얻는다', { t1: { status: 'active' }, agg: { status: 'active', items: [chip('lk', '잠금: 스레드 1', 'new')] } }),
        ev('2', 't2', 'agg', 'request', '애그리거트 구함 시도', '스레드 2가 같은 애그리거트를 구하려 한다'),
        ev('2', 't2', 't2', 'control', '블로킹', '스레드 2가 잠금이 해제될 때까지 블로킹된다', { t2: { status: 'stopped', items: [chip('wait', '잠금 대기', 'warn')] } }),
        ev('3', 't1', 'agg', 'control', '수정·커밋', '스레드 1이 수정하고 커밋해 잠금을 해제한다', { t1: { status: 'idle' }, agg: { status: 'idle', items: [chip('lk', '잠금 해제', 'expired')] } }),
        ev('4', 't2', 'agg', 'request', '선점 잠금 구함', '스레드 2가 잠금을 얻어 애그리거트를 구하고 수정한다', { t2: { status: 'active', items: [] }, agg: { status: 'active', items: [chip('lk', '잠금: 스레드 2', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: '잠금 순서가 엇갈리면 교착 상태에 빠진다',
      detail: [
        '선점 잠금을 사용할 때는 잠금 순서에 따라 교착 상태가 발생할 수 있습니다. 스레드 1이 A, 스레드 2가 B 애그리거트의 선점 잠금을 구한 뒤, 스레드 1은 B를, 스레드 2는 A를 시도합니다.',
        '두 스레드 모두 자기가 쥔 잠금은 놓지 않은 채 상대의 잠금을 기다리기 때문에 어느 쪽도 진행하지 못합니다. 스레드 1은 B 애그리거트에 대한 선점 잠금을 영원히 구할 수 없고, 스레드 2도 A 애그리거트의 잠금을 구할 수 없습니다.',
      ],
      enter: enter({ t1: { label: '스레드 1', sublabel: 'A 먼저' }, t2: { label: '스레드 2', sublabel: 'B 먼저' }, agg: { label: 'A 애그리거트', sublabel: '선점 잠금 대상' } }, true),
      events: [
        ev('1단계', 't1', 'agg', 'request', 'A 잠금 구함', '스레드 1이 A 애그리거트에 대한 선점 잠금을 구한다', { t1: { status: 'active' }, agg: { status: 'active', items: [chip('lk', '스레드 1 보유', 'new')] } }),
        ev('2단계', 't2', 'aggb', 'request', 'B 잠금 구함', '스레드 2가 B 애그리거트에 대한 선점 잠금을 구한다', { t2: { status: 'active' }, aggb: { status: 'active', items: [chip('lk', '스레드 2 보유', 'new')] } }),
        ev('3단계', 't1', 'aggb', 'error', 'B 잠금 시도', '스레드 1이 B 애그리거트의 잠금을 시도하고 대기한다', { t1: { status: 'stopped', items: [chip('w', 'B 대기', 'warn')] } }),
        ev('4단계', 't2', 'agg', 'error', 'A 잠금 시도', '스레드 2가 A 애그리거트의 잠금을 시도하고 대기한다', { t2: { status: 'stopped', items: [chip('w', 'A 대기', 'warn')] } }),
        ev('교착', 't1', 't1', 'error', '교착 상태', '두 스레드가 서로 상대가 쥔 잠금을 기다려 어느 쪽도 진행하지 못한다', { t1: { status: 'error' }, t2: { status: 'error' } }),
      ],
    },
    {
      id: 's4',
      title: '최대 대기 시간을 지정하면 예외로 대기를 멈춘다',
      detail: [
        '교착 상태를 해결하려면 잠금을 구할 때 최대 대기 시간을 지정합니다. 스프링 데이터 JPA에서는 `@QueryHints`에 `javax.persistence.lock.timeout`을 지정합니다.',
        '최대 대기 시간을 지정하면 그 시간 안에 잠금을 구하지 못했을 때 예외가 발생하므로, 스레드가 무한정 대기하지 않습니다.',
      ],
      code: '@Lock(LockModeType.PESSIMISTIC_WRITE)\n@QueryHints({\n        @QueryHint(name = "javax.persistence.lock.timeout", value = "3000")\n})\n@Query("select m from Member m where m.id = :id")\nOptional<Member> findByIdForUpdate(@Param("id") MemberId memberId);',
      enter: enter(
        {
          t1: { label: '스레드 1', sublabel: 'A 보유', status: 'active' },
          t2: { label: '스레드 2', sublabel: 'B 보유', status: 'active' },
          agg: { label: 'A 애그리거트', sublabel: '선점 잠금 대상', items: [chip('lk', '스레드 1 보유', 'new')] },
          aggb: { items: [chip('lk', '스레드 2 보유', 'new')] },
        },
        true,
      ),
      events: [
        ev('1', 't1', 'aggb', 'request', 'B 잠금 시도', '스레드 1이 B 애그리거트의 잠금을 시도한다', { t1: { status: 'stopped', items: [chip('w', '최대 3000ms 대기', 'warn')] } }),
        ev('2', 't1', 't1', 'error', '예외 발생', '지정한 시간 안에 잠금을 구하지 못해 스레드 1에서 예외가 발생한다', { t1: { status: 'error', items: [chip('w', '잠금 구하기 실패', 'expired')] } }),
        ev('3', 't1', 't1', 'control', '대기 멈춤', '스레드 1이 무한정 대기하지 않고 멈춘다', { t1: { status: 'idle' } }),
      ],
    },
    {
      id: 's5',
      title: '조회와 변경이 다른 트랜잭션이면 선점 잠금으로 막을 수 없다',
      detail: [
        '운영자가 배송을 위해 주문 정보를 조회한 뒤, 고객이 배송지 변경 폼을 받아 새로운 배송지로 변경합니다. 그다음 운영자가 처음 조회한 주문 정보를 기준으로 배송 상태를 변경 요청합니다.',
        '운영자는 다른 배송지로 물건을 발송하게 되고, 고객은 배송지를 변경했음에도 엉뚱한 곳에서 주문한 물건을 받게 됩니다. 1번의 조회와 4번의 변경이 서로 다른 트랜잭션이기 때문에, 조회 트랜잭션에서 잡은 잠금은 4번 전에 이미 풀려 있습니다.',
      ],
      enter: enter({ agg: { items: [chip('ship', '배송지: 기존')] } }),
      events: [
        ev('1', 't1', 'agg', 'request', '주문 정보 조회', '운영자가 배송을 위해 주문 정보를 조회한다', { t1: { items: [chip('v', '조회한 배송지: 기존')] } }),
        ev('2', 't2', 'agg', 'request', '변경 폼 요청', '고객이 배송지 변경을 위해 변경 폼을 받는다', { t2: { status: 'active' } }),
        ev('3', 't2', 'agg', 'control', '배송지 변경', '고객이 새로운 배송지를 입력해 배송지를 변경한다', { t2: { status: 'idle' }, agg: { items: [chip('ship', '배송지: 새 주소', 'committed')] } }),
        ev('4', 't1', 'agg', 'error', '배송 상태 변경', '운영자가 1번에서 조회한 기존 배송지를 기준으로 배송 상태를 변경한다', { t1: { status: 'error' }, agg: { status: 'error', items: [chip('ship', '배송지: 새 주소', 'committed'), chip('state', '기존 배송지로 발송', 'warn')] } }),
      ],
    },
    {
      id: 's6',
      title: '비선점 잠금: 버전을 조건으로 UPDATE해 먼저 커밋한 쪽만 성공한다',
      detail: [
        '비선점 잠금은 동시에 접근하는 것을 막는 대신, 변경한 데이터를 실제 DBMS에 반영하는 시점에 변경 가능 여부를 확인하는 방식입니다. 애그리거트에 버전으로 사용할 숫자 타입 프로퍼티를 추가하고, 수정할 때 현재 버전을 조건으로 UPDATE를 실행합니다.',
        '운영자가 먼저 커밋하면서 버전이 5에서 6으로 바뀌었기 때문에, 고객의 UPDATE는 `version = 5` 조건에 맞는 행을 찾지 못하고 실패합니다.',
      ],
      code: 'UPDATE aggtable SET version = version + 1, colx = ?, coly = ?\nWHERE aggid = ? and version = 현재버전',
      enter: enter({ agg: { items: [chip('ver', 'version 5')] }, db: { items: [chip('row', 'version 5')] } }),
      events: [
        ev('1', 't1', 'agg', 'request', 'version 5 구함', '운영자 스레드가 version 5인 애그리거트를 구한다', { t1: { status: 'active', items: [chip('v', 'version 5')] } }),
        ev('1', 't2', 'agg', 'request', 'version 5 구함', '고객 스레드도 version 5인 애그리거트를 구한다', { t2: { status: 'active', items: [chip('v', 'version 5')] } }),
        ev('2', 'agg', 'db', 'data', 'UPDATE … version = 5', '운영자 스레드가 먼저 커밋해 version 5 조건으로 UPDATE를 실행한다', { t1: { status: 'idle' }, agg: { items: [chip('ver', 'version 6', 'committed')] }, db: { items: [chip('row', 'version 6', 'committed')] } }),
        ev('3', 'agg', 'db', 'error', 'UPDATE … version = 5', '고객 스레드의 UPDATE가 version 5인 행을 찾지 못한다', { db: { items: [chip('row', 'version 6', 'committed'), chip('miss', '수정 행 0개', 'expired')] } }),
        ev('4', 'agg', 't2', 'error', '커밋 실패', '고객 스레드의 커밋이 실패한다', { t2: { status: 'error' } }),
      ],
    },
    {
      id: 's7',
      title: 'JPA @Version이 트랜잭션 종료 시점에 버전을 확인한다',
      detail: [
        'JPA는 엔티티의 버전 필드에 `@Version` 애너테이션을 붙이면, UPDATE 쿼리를 실행할 때 이 필드를 이용해 비선점 잠금 쿼리를 실행합니다. 트랜잭션 종료 시점에 쿼리를 실행하므로 응용 서비스는 버전에 대해 알 필요가 없습니다.',
        '쿼리 실행 결과로 수정된 행의 개수가 0이면 이미 누군가 앞서 데이터를 수정한 것이므로 트랜잭션 충돌이 일어난 것이고, 이때 `OptimisticLockingFailureException`이 발생합니다. 표현 영역에서는 이 예외를 잡아 사용자에게 충돌 사실을 알려 줍니다.',
      ],
      code: '@Version\nprivate long version;',
      enter: enter({ svc: { sublabel: 'ChangeShippingService' }, agg: { items: [chip('ver', '@Version')] }, db: { items: [chip('row', '앞서 수정됨', 'committed')] } }),
      events: [
        ev('1', 't2', 'svc', 'request', 'changeShipping', '고객이 배송지 변경을 요청한다', { svc: { status: 'active' } }),
        ev('2', 'svc', 'agg', 'request', 'changeShippingInfo', '응용 서비스가 주문을 구해 배송지를 바꾼다', { agg: { status: 'active', items: [chip('ver', '@Version'), chip('chg', '배송지 변경됨', 'new')] } }),
        ev('3', 'agg', 'db', 'data', '비선점 잠금 UPDATE', '트랜잭션 종료 시점에 JPA가 버전을 조건으로 UPDATE를 실행한다'),
        ev('4', 'db', 'agg', 'error', '수정 행 0개', 'DB가 수정된 행이 0개라고 돌려준다', { agg: { status: 'error' } }),
        ev('5', 'svc', 't2', 'error', 'OptimisticLockingFailureException', '표현 영역이 예외를 잡아 트랜잭션 충돌 메시지를 보여 준다', { svc: { status: 'error' }, t2: { status: 'error', items: [chip('msg', '충돌 안내', 'warn')] } }),
      ],
    },
    {
      id: 's8',
      title: '여러 트랜잭션으로 확장: 조회할 때 받은 버전을 화면에 둔다',
      detail: [
        '조회와 변경이 서로 다른 트랜잭션에서 일어날 때도 비선점 잠금을 적용할 수 있습니다. 애그리거트 정보를 뷰로 보여 줄 때 버전 값도 함께 전달하고, 뷰는 hidden 필드에 버전을 담아 둡니다.',
        '운영자가 조회 트랜잭션에서 버전 A를 받아 둔 사이, 다른 사용자가 주문을 수정해 버전이 B가 됩니다.',
      ],
      code: '<input type="hidden" name = "version" th:value = "${orderDto.version}"/>',
      enter: enter({ t2: { label: '다른 사용자', sublabel: '주문 수정' }, agg: { items: [chip('ver', '버전 A')] } }),
      events: [
        ev('1', 't1', 'svc', 'request', '조회 요청', '운영자가 조회 트랜잭션에서 주문을 요청한다', { svc: { status: 'active' } }),
        ev('2', 'svc', 'agg', 'request', '로딩', '응용 서비스가 주문 애그리거트를 로딩한다'),
        ev('3', 'svc', 't1', 'response', '버전 A 응답', '응용 서비스가 주문 정보와 버전 A를 응답한다', { svc: { status: 'idle' }, t1: { items: [chip('v', 'hidden 버전 A', 'cached')] } }),
        ev('4', 't2', 'agg', 'control', '주문 수정', '다른 사용자가 주문을 수정해 버전이 A에서 B로 바뀐다', { agg: { items: [chip('ver', '버전 B', 'committed')] } }),
      ],
    },
    {
      id: 's9',
      title: '변경 요청에 버전을 함께 보내 응용 서비스가 비교한다',
      detail: [
        '응용 서비스가 전달받는 `StartShippingRequest`에는 주문번호와 함께 버전이 포함됩니다. 응용 서비스는 전달받은 버전 값이 현재 애그리거트의 버전과 일치하는지 확인합니다.',
        '버전이 다르면 `VersionConflictException`을 던지고, 표현 계층은 이를 사용자에게 알려 줍니다. 버전이 같으면 배송 상태를 변경합니다.',
      ],
      code: 'if (!order.matchVersion(req.getVersion())) {\n    throw new VersionConflictException();\n}\norder.startShipping();',
      enter: enter({ t2: { label: '다른 사용자', sublabel: '주문 수정' }, svc: { sublabel: 'startShipping' }, t1: { items: [chip('v', 'hidden 버전 A', 'cached')] }, agg: { items: [chip('ver', '버전 B', 'committed')] } }),
      events: [
        ev('5', 't1', 'svc', 'request', '변경 요청·버전 A', '운영자가 변경 트랜잭션에서 버전 A를 함께 보낸다', { svc: { status: 'active' } }),
        ev('6', 'svc', 'agg', 'request', 'matchVersion', '응용 서비스가 주문을 로딩해 버전을 비교한다', { agg: { status: 'error', items: [chip('ver', '버전 B', 'committed'), chip('cmp', 'A ≠ B', 'warn')] } }),
        ev('7', 'svc', 't1', 'error', 'VersionConflictException', '버전이 달라 응용 서비스가 충돌 예외를 던지고 운영자는 수정할 수 없다는 안내를 받는다', { svc: { status: 'error' }, t1: { status: 'error' } }),
        ev('8', 'svc', 'svc', 'control', '버전이 같으면', '버전이 같았다면 응용 서비스가 배송 상태를 변경하고 응답한다', { svc: { status: 'idle' } }),
      ],
    },
    {
      id: 's10',
      title: '루트가 아닌 엔티티만 바뀌면 강제로 버전을 올린다',
      detail: [
        '기능 실행 도중 루트가 아닌 다른 엔티티의 값만 변경되면 JPA는 루트 엔티티의 버전 값을 증가시키지 않습니다. 애그리거트 관점에서는 애그리거트 전체가 바뀐 것인데, 버전이 그대로라 비선점 잠금이 충돌을 잡지 못합니다.',
        '`LockModeType.OPTIMISTIC_FORCE_INCREMENT`로 엔티티를 구하면 해당 엔티티의 상태가 변경되었는지와 상관없이 트랜잭션 종료 시점에 버전 값을 증가시킵니다. 스프링 데이터 JPA에서는 `@Lock` 애너테이션에 이 잠금 모드를 지정합니다.',
      ],
      code: 'return entityManager.find(Order.class, id, LockModeType.OPTIMISTIC_FORCE_INCREMENT);',
      enter: enter({ agg: { items: [chip('root', '루트 version 5'), chip('child', '다른 엔티티')] } }),
      events: [
        ev('1', 'svc', 'agg', 'request', 'Order 구함', '응용 서비스가 일반 @Version 방식으로 주문을 구한다', { svc: { status: 'active' } }),
        ev('2', 'svc', 'agg', 'control', '다른 엔티티만 변경', '응용 서비스가 루트가 아닌 엔티티의 값만 바꾼다', { agg: { items: [chip('root', '루트 version 5'), chip('child', '다른 엔티티 변경', 'new')] } }),
        ev('3', 'agg', 'db', 'data', '커밋', '커밋해도 JPA가 루트의 버전을 그대로 둔다', { agg: { status: 'error', items: [chip('root', '그대로 5', 'warn'), chip('child', '다른 엔티티 변경', 'committed')] } }),
        ev('4', 'svc', 'agg', 'request', 'OPTIMISTIC_FORCE_INCREMENT', '응용 서비스가 강제 증가 모드로 주문을 다시 구한다', { agg: { status: 'active', items: [chip('root', '루트 version 5'), chip('child', '다른 엔티티')] } }),
        ev('5', 'svc', 'agg', 'control', '다른 엔티티만 변경', '응용 서비스가 루트가 아닌 엔티티의 값만 바꾼다', { agg: { items: [chip('root', '루트 version 5'), chip('child', '다른 엔티티 변경', 'new')] } }),
        ev('6', 'agg', 'db', 'data', '커밋', '트랜잭션 종료 시점에 JPA가 버전을 5에서 6으로 올린다', { svc: { status: 'idle' }, agg: { status: 'idle', items: [chip('root', '5 → 6', 'committed'), chip('child', '다른 엔티티 변경', 'committed')] } }),
      ],
    },
    {
      id: 's11',
      title: '오프라인 선점 잠금: 수정 폼을 받을 때 잠금을 선점한다',
      detail: [
        '오프라인 선점 잠금은 여러 트랜잭션에 걸쳐 동시 변경을 막는 방식입니다. 첫 번째 트랜잭션을 시작할 때 오프라인 잠금을 선점하고, 마지막 트랜잭션에서 잠금을 해제합니다.',
        '서비스는 `tryLock()`으로 잠금을 시도하고 잠금 ID를 리턴하며, 컨트롤러는 LockId를 모델로 뷰에 전달합니다. 사용자 A가 수정 폼을 받는 시점에 잠금을 구했기 때문에, 그사이 사용자 B의 수정 폼 요청은 잠금 선점에 실패하고 `LockException`이 발생합니다.',
      ],
      code: '// 1. 오프라인 선점 잠금 시도\nLockId lockId = lockManager.tryLock("data", id);\n// 2. 기능 실행\nData data = someDao.select(id);\nreturn new DataAndLockId(data, lockId);',
      enter: enter({ t1: { label: '사용자 A', sublabel: '먼저 수정 폼 요청' }, t2: { label: '사용자 B', sublabel: '나중에 수정 폼 요청' }, svc: { sublabel: 'DataService' } }),
      events: [
        ev('1', 't1', 'svc', 'request', '수정 폼 요청', '사용자 A가 수정 폼을 요청한다', { svc: { status: 'active' } }),
        ev('2', 'svc', 'lock', 'request', 'tryLock("data", id)', '서비스가 LockManager에 오프라인 선점 잠금을 시도한다', { lock: { status: 'active' } }),
        ev('3', 'lock', 'locks', 'data', 'insert into locks', 'LockManager가 이미 잠금이 있는지 확인한 뒤 새 LockId로 잠금을 저장한다', { locks: { items: [chip('row', 'data · A의 lockId', 'new')] } }),
        ev('4', 'svc', 't1', 'response', '수정 폼 + LockId', '서비스가 데이터와 LockId를 돌려주고 사용자 A는 수정 폼을 받는다', { lock: { status: 'idle' }, svc: { status: 'idle' }, t1: { status: 'active', items: [chip('lid', 'hidden lid', 'cached')] } }),
        ev('5', 't2', 'svc', 'request', '수정 폼 요청', '사용자 B가 같은 데이터의 수정 폼을 요청한다'),
        ev('6', 'svc', 'lock', 'request', 'tryLock("data", id)', '서비스가 사용자 B의 잠금을 시도한다', { lock: { status: 'active' } }),
        ev('7', 'lock', 'locks', 'error', '이미 잠금 있음', '이미 사용자 A의 잠금이 있어 잠금 선점에 실패한다', { lock: { status: 'error' } }),
        ev('8', 'svc', 't2', 'error', 'LockException', '사용자 B가 다른 사용자가 수정 중이니 나중에 다시 시도하라는 안내를 받는다', { lock: { status: 'idle' }, t2: { status: 'error' } }),
      ],
    },
    {
      id: 's12',
      title: '수정 요청에서 잠금을 확인하고 해제한다',
      detail: [
        '수정 폼은 hidden 필드로 LockId를 다시 전송합니다. 서비스에서는 `LockManager#checkLock()` 메서드를 가장 먼저 실행해, 주어진 LockId가 유효한지 반드시 확인합니다.',
        '잠금 유효 시간이 지났다면 이미 다른 사용자가 잠금을 선점했을 수 있고, 잠금을 선점하지 않은 사용자가 기능을 실행했다면 기능 실행을 막습니다. 기능을 실행한 뒤에는 `releaseLock()`으로 잠금을 삭제합니다.',
      ],
      code: '// 1. 잠금 선점 확인\nlockManager.checkLock(lockId);\n// 2. 기능 실행\n..\n// 3. 잠금 해제\nlockManager.releaseLock(lockId);',
      enter: enter({ t1: { label: '사용자 A', sublabel: '수정 폼 작성 중', status: 'active', items: [chip('lid', 'hidden lid', 'cached')] }, t2: { label: '사용자 B', sublabel: '대기' }, svc: { sublabel: 'edit' }, locks: { items: [chip('row', 'data · A의 lockId')] } }),
      events: [
        ev('1', 't1', 'svc', 'request', '수정 요청 + lid', '사용자 A가 수정 요청과 함께 LockId를 보낸다', { svc: { status: 'active' } }),
        ev('2', 'svc', 'lock', 'request', 'checkLock(lockId)', '서비스가 가장 먼저 잠금이 유효한지 확인한다', { lock: { status: 'active' } }),
        ev('3', 'lock', 'locks', 'data', 'select … where lockid = ?', 'LockManager가 LockId에 해당하는 잠금을 찾아 유효함을 확인한다', { locks: { items: [chip('row', 'data · A의 lockId', 'committed')] } }),
        ev('4', 'svc', 'svc', 'control', '기능 실행', '서비스가 데이터를 수정한다'),
        ev('5', 'svc', 'lock', 'request', 'releaseLock(lockId)', '서비스가 잠금 해제를 요청한다'),
        ev('6', 'lock', 'locks', 'data', 'delete from locks', 'LockManager가 잠금을 삭제한다', { locks: { items: [] }, lock: { status: 'idle' } }),
        ev('7', 'svc', 't1', 'response', 'editSuccess', '서비스가 수정 완료를 응답한다', { svc: { status: 'idle' }, t1: { status: 'idle', items: [] } }),
      ],
    },
    {
      id: 's13',
      title: '잠금 유효 시간이 지나면 잠금이 풀리고 늦은 수정은 실패한다',
      detail: [
        '사용자 A가 수정 요청을 수행하지 않고 프로그램을 종료하면 잠금이 해제되지 않아 다른 사용자는 영원히 잠금을 구할 수 없습니다. 그래서 잠금 유효 시간을 두고, 유효 시간이 지나면 자동으로 잠금을 해제합니다.',
        '`SpringLockManager`의 `tryLock()`은 만료된 잠금을 삭제하고 새 잠금을 저장합니다. 반대로 사용자 A가 유효 시간이 지나고 1초 뒤에 수정 요청을 보내면, 이미 잠금이 해제되었으므로 `checkLock()`에서 실패합니다.',
      ],
      code: 'private int lockTimeout = 5 * 60 * 1000;',
      enter: enter({ t1: { label: '사용자 A', sublabel: '수정 요청 없음', items: [chip('lid', 'hidden lid', 'cached')] }, t2: { label: '사용자 B', sublabel: '수정 폼 요청' }, locks: { items: [chip('row', 'A의 잠금 · 유효 시간 5분')] } }),
      events: [
        ev('1', 'locks', 'locks', 'control', '유효 시간 만료', '사용자 A의 잠금 유효 시간이 지난다', { locks: { items: [chip('row', 'A의 잠금 · 만료', 'expired')] } }),
        ev('2', 't2', 'svc', 'request', '수정 폼 요청', '사용자 B가 수정 폼을 요청한다', { svc: { status: 'active' } }),
        ev('3', 'svc', 'lock', 'request', 'tryLock()', '서비스가 사용자 B의 잠금을 시도한다', { lock: { status: 'active' } }),
        ev('4', 'lock', 'locks', 'data', '만료된 잠금 삭제', 'LockManager가 만료된 잠금을 삭제하고 사용자 B의 잠금을 저장한다', { locks: { items: [chip('row', 'B의 잠금', 'new')] } }),
        ev('5', 'svc', 't2', 'response', 'B 잠금 구함', '사용자 B가 잠금을 구해 수정 폼을 받는다', { lock: { status: 'idle' }, svc: { status: 'idle' }, t2: { status: 'active' } }),
        ev('6', 't1', 'svc', 'request', '만료 1초 뒤 수정 요청', '사용자 A가 만료 1초 뒤에 수정 요청을 보낸다', { svc: { status: 'active' } }),
        ev('7', 'svc', 'lock', 'error', 'checkLock() 실패', 'A의 LockId에 해당하는 잠금이 없어 checkLock에서 실패한다', { lock: { status: 'error' } }),
        ev('8', 'svc', 't1', 'error', 'NoLockException', '사용자 A의 수정이 실패한다', { lock: { status: 'idle' }, svc: { status: 'idle' }, t1: { status: 'error' } }),
      ],
    },
    {
      id: 's14',
      title: '수정 폼에서 주기적으로 유효 시간을 늘린다',
      detail: [
        '유효 시간 때문에 오래 작성하던 수정이 실패하지 않도록, 일정 주기로 유효 시간을 증가시킵니다. 예를 들어 수정 폼에서 1분 단위로 Ajax 호출을 해서 유효 시간을 1분씩 늘립니다.',
        '`extendLockExpiration()`은 LockId에 해당하는 잠금을 찾아 expiration_time을 늘립니다. 연장 요청이 이어지는 동안에는 잠금이 만료되지 않으므로 수정 요청이 성공합니다.',
      ],
      code: 'void extendLockExpiration(LockId lockId, long inc) throws LockException;',
      enter: enter({ t1: { label: '사용자 A', sublabel: '수정 폼 작성 중', status: 'active', items: [chip('lid', 'hidden lid', 'cached')] }, t2: { label: '사용자 B', sublabel: '대기' }, locks: { items: [chip('row', 'A의 잠금 · 유효 시간 5분')] } }),
      events: [
        ev('1분마다', 't1', 'svc', 'request', 'Ajax 연장 요청', '사용자 A의 수정 폼이 Ajax로 유효 시간 연장을 요청한다', { svc: { status: 'active' } }),
        ev('1분마다', 'svc', 'lock', 'request', 'extendLockExpiration()', '서비스가 LockManager에 유효 시간 연장을 요청한다', { lock: { status: 'active' } }),
        ev('1분마다', 'lock', 'locks', 'data', 'update locks set expiration_time', 'LockManager가 잠금의 유효 시간을 1분 늘린다', { lock: { status: 'idle' }, svc: { status: 'idle' }, locks: { items: [chip('row', 'A의 잠금 · 유효 시간 연장', 'committed')] } }),
        ev('수정 요청', 't1', 'svc', 'request', '수정 요청 + lid', '사용자 A가 수정 요청을 보낸다', { svc: { status: 'active' } }),
        ev('수정 요청', 'svc', 'lock', 'request', 'checkLock·releaseLock', '서비스가 잠금을 확인하고 수정한 뒤 잠금 해제를 요청한다', { lock: { status: 'active' } }),
        ev('완료', 'lock', 'locks', 'data', 'delete from locks', 'LockManager가 잠금을 삭제하고 수정이 완료된다', { lock: { status: 'idle' }, svc: { status: 'idle' }, locks: { items: [] }, t1: { status: 'idle', items: [] } }),
      ],
    },
  ],
  summary: {
    points: [
      '두 스레드가 같은 애그리거트를 동시에 수정하면 일관성이 깨집니다. 대표적인 해결 방식이 선점(Pessimistic) 잠금과 비선점(Optimistic) 잠금입니다.',
      '선점 잠금은 먼저 구한 스레드가 끝날 때까지 다른 스레드를 블로킹합니다. 잠금 순서가 엇갈리면 교착 상태가 생기므로 `javax.persistence.lock.timeout`으로 최대 대기 시간을 지정합니다.',
      '비선점 잠금은 버전을 조건으로 UPDATE를 실행해 먼저 커밋한 쪽만 성공시킵니다. JPA는 `@Version` 필드로 이를 처리하고, 수정된 행이 0개면 `OptimisticLockingFailureException`이 발생합니다.',
      '조회와 변경이 다른 트랜잭션이면 버전 값을 뷰에 담아 변경 요청과 함께 보내고, 응용 서비스가 현재 버전과 비교합니다.',
      '루트가 아닌 엔티티만 바뀔 때는 `OPTIMISTIC_FORCE_INCREMENT`로 버전을 강제로 올립니다.',
      '오프라인 선점 잠금은 첫 트랜잭션에서 잠금을 선점하고 마지막 트랜잭션에서 해제하며, 유효 시간과 주기적인 연장을 함께 둡니다.',
    ],
    commands: [
      '@Lock(LockModeType.PESSIMISTIC_WRITE)',
      '@QueryHint(name = "javax.persistence.lock.timeout", value = "3000")',
      '@Version',
      'LockModeType.OPTIMISTIC_FORCE_INCREMENT',
      'LockManager#checkLock()',
    ],
  },
}

export default lesson
