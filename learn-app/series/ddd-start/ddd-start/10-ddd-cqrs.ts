// 10편 CQRS — 사실은 content/ddd-cqrs/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['ui', 'cmd', 'query', 'rdb', 'aggs', 'nosql'] as const
type Id = (typeof IDS)[number]
const BASE: Record<Id, NodePatch> = {
  ui: { label: 'UI', sublabel: '표현 계층' },
  cmd: { label: '명령(Command) 모델', sublabel: '응용 서비스·도메인' },
  query: { label: '조회(Query) 모델', sublabel: 'DTO/DAO' },
  rdb: { label: 'RDBMS', sublabel: 'JPA 리포지터리 구현' },
  aggs: { label: '애그리거트', sublabel: 'Order·Product·Member' },
  nosql: { label: 'NoSQL', sublabel: '조회 전용 저장소' },
}
const EDGE_IDS = ['ui-aggs', 'query-rdb', 'cmd-query', 'query-nosql'] as const
type EdgeId = (typeof EDGE_IDS)[number]
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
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
const AGGS = [chip('o', 'Order · 주문 정보'), chip('p', 'Product · 상품 이름'), chip('m', 'Member · 회원 이름과 ID')]

const lesson: Lesson = {
  id: 'ddd-cqrs',
  category: 'ddd-start',
  order: 10,
  title: '[도메인 주도 개발 시작하기] CQRS',
  subtitle: '여러 애그리거트를 모아야 하는 조회 화면의 한계에서 출발해, 명령 모델과 조회 모델을 나누고 두 모델의 데이터를 동기화하는 흐름을 따라갑니다.',
  nodes: [
    { id: 'ui', label: 'UI', kind: 'browser', x: 120, y: 300, sublabel: '표현 계층' },
    { id: 'cmd', label: '명령(Command) 모델', kind: 'app', x: 430, y: 120, w: 215, sublabel: '응용 서비스·도메인' },
    { id: 'query', label: '조회(Query) 모델', kind: 'app', x: 430, y: 480, w: 190, sublabel: 'DTO/DAO' },
    { id: 'rdb', label: 'RDBMS', kind: 'db', x: 800, y: 120, sublabel: 'JPA 리포지터리 구현' },
    { id: 'aggs', label: '애그리거트', kind: 'entity', x: 820, y: 300, w: 200, sublabel: 'Order·Product·Member' },
    { id: 'nosql', label: 'NoSQL', kind: 'db', x: 800, y: 480, sublabel: '조회 전용 저장소' },
  ],
  edges: [
    { id: 'ui-cmd', from: 'ui', to: 'cmd', label: '변경 요청' },
    { id: 'ui-query', from: 'ui', to: 'query', label: '데이터 출력' },
    { id: 'cmd-rdb', from: 'cmd', to: 'rdb' },
    { id: 'ui-aggs', from: 'ui', to: 'aggs', hidden: true },
    { id: 'query-rdb', from: 'query', to: 'rdb', dashed: true, hidden: true },
    { id: 'cmd-query', from: 'cmd', to: 'query', label: '이벤트', hidden: true },
    { id: 'query-nosql', from: 'query', to: 'nosql', hidden: true },
  ],
  intro: {
    problem: '주문 상세 조회 화면은 Order, Product, Member 세 애그리거트의 데이터가 필요합니다. 식별자로 다른 애그리거트를 참조하면 즉시 로딩 같은 JPA의 쿼리 최적화를 쓸 수 없어, 한 번의 select로 화면에 필요한 데이터를 읽어 오지 못하고 성능 문제가 생길 수 있습니다.',
    why: [
      '문제의 원인은 상태를 변경할 때와 조회할 때 단일 도메인 모델을 사용하는 데 있습니다. ORM 기법은 도메인 상태를 바꾸는 기능에는 적합하지만, 여러 애그리거트를 모아 출력하는 기능은 구현이 복잡해집니다.',
      'CQRS는 상태를 변경하는 명령 모델과 데이터를 조회하는 조회 모델을 분리합니다. 두 모델이 서로 다른 저장소를 쓰면 명령 모델의 변경을 조회 모델에 반영해야 합니다.',
    ],
    goals: [
      '세 애그리거트를 모아야 하는 조회 화면',
      '변경 요청은 명령 모델, 출력은 조회 모델로 나뉘는 모습',
      'RDBMS와 NoSQL을 이벤트로 잇는 구조',
      '바로 반영하는 동기화와 특정 시간 안에 반영하는 동기화',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '주문 상세 조회는 세 애그리거트의 데이터가 필요하다',
      detail: [
        '주문 내역 조회 기능을 구현하려면 Order에서 주문 정보, Product에서 상품 이름, Member에서 회원 이름과 ID를 가져와야 합니다. 조회 화면은 특성상 조회 속도가 빠를수록 좋습니다.',
        '식별자를 이용해서 애그리거트를 참조하면 즉시 로딩 방식과 같은 JPA의 쿼리 관련 최적화 기능을 사용할 수 없습니다. 한 번의 select 쿼리로 조회 화면에 필요한 데이터를 읽어 올 수 없어 성능에 문제가 생길 수 있습니다.',
      ],
      enter: enter(['ui', 'aggs'], ['ui-aggs'], { aggs: { items: AGGS } }),
      events: [
        ev('1', 'ui', 'aggs', 'request', '주문 상세 조회', 'UI가 주문 상세 조회 화면에 필요한 데이터를 요청한다', { ui: { status: 'active' }, aggs: { status: 'active' } }),
        ev('2', 'aggs', 'ui', 'data', 'Order · 주문 정보', 'Order에서 주문 정보를 가져온다', { aggs: { items: [chip('o', 'Order · 주문 정보', 'committed'), AGGS[1], AGGS[2]] } }),
        ev('3', 'aggs', 'ui', 'data', 'Product · 상품 이름', 'Product에서 상품 이름을 따로 가져온다', { aggs: { items: [chip('o', 'Order · 주문 정보', 'committed'), chip('p', 'Product · 상품 이름', 'committed'), AGGS[2]] } }),
        ev('4', 'aggs', 'ui', 'data', 'Member · 회원 이름과 ID', 'Member에서 회원 이름과 ID를 또 따로 가져온다', { aggs: { items: [chip('o', 'Order · 주문 정보', 'committed'), chip('p', 'Product · 상품 이름', 'committed'), chip('m', 'Member · 회원 이름과 ID', 'committed')] } }),
        ev('5', 'ui', 'ui', 'error', '한 번의 select로 못 읽음', '식별자 참조라 한 번의 select로 화면 데이터를 읽지 못해 성능 문제가 생길 수 있다', { ui: { status: 'error', items: [chip('w', '조회 성능 문제', 'warn')] } }),
      ],
    },
    {
      id: 's2',
      title: '단일 모델은 상태 변경에는 맞고 조회에는 복잡하다',
      detail: [
        '이런 문제가 생기는 이유는 시스템 상태를 변경할 때와 조회할 때 단일 도메인 모델을 사용하기 때문입니다. ORM 기법은 `Order#cancel()`이나 `Order#changeShippingInfo()`처럼 도메인 상태를 변경하는 기능을 구현하는 데 적합합니다.',
        '반면 주문 상세 조회 화면처럼 여러 애그리거트에서 데이터를 가져와 출력하는 기능은 고려할 것이 많아 구현이 복잡해집니다.',
      ],
      enter: enter(['ui', 'aggs'], ['ui-aggs'], { aggs: { label: '단일 도메인 모델', items: AGGS } }),
      events: [
        ev('1', 'ui', 'aggs', 'command', 'Order#cancel()', 'UI의 변경 요청을 도메인 모델이 상태 변경으로 처리한다', { aggs: { status: 'active', items: [chip('o', 'Order · 상태 변경', 'committed'), AGGS[1], AGGS[2]] } }),
        ev('2', 'aggs', 'ui', 'response', '변경 완료', '상태 변경은 ORM 기법에 잘 맞아 그대로 끝난다', { aggs: { status: 'idle' } }),
        ev('3', 'ui', 'aggs', 'request', '주문 상세 조회', '같은 모델로 여러 애그리거트를 모아 출력하려 한다', { aggs: { status: 'active', items: AGGS } }),
        ev('4', 'aggs', 'aggs', 'error', '구현 복잡', '고려할 것이 많아 조회 구현이 복잡해진다', { aggs: { status: 'error' } }),
      ],
    },
    {
      id: 's3',
      title: '변경 요청은 명령 모델이 처리해 DB에 반영한다',
      detail: [
        '해결 방법은 상태 변경을 위한 모델과 조회를 위한 모델을 분리하는 것입니다. CQRS(Command Query Responsibility Segregation)는 상태를 변경하는 명령(Command) 모델과 데이터를 조회하는 조회(Query) 모델을 분리하는 패턴입니다.',
        '애플리케이션은 UI의 변경 요청을 명령 모델로 처리하고, 명령 모델이 도메인 상태를 바꿔 DB에 반영합니다.',
      ],
      enter: enter(['ui', 'cmd', 'query', 'rdb'], ['query-rdb'], { rdb: { label: 'DB', sublabel: '' } }),
      events: [
        ev('1', 'ui', 'cmd', 'command', '변경 요청', 'UI가 변경 요청을 명령 모델로 보낸다', { cmd: { status: 'active' } }),
        ev('2', 'cmd', 'cmd', 'control', '도메인 상태 변경', '명령 모델이 도메인 상태를 바꾼다'),
        ev('3', 'cmd', 'rdb', 'data', '변경 저장', '명령 모델이 바뀐 상태를 DB에 반영한다', { cmd: { status: 'idle' }, rdb: { items: [chip('c', '변경 반영', 'committed')] } }),
      ],
    },
    {
      id: 's4',
      title: '조회 모델은 화면에 필요한 데이터만 읽어 출력한다',
      detail: [
        '조회 모델은 DB에서 화면에 필요한 데이터만 읽어 표현 계층에 출력합니다. 명령 모델에는 조회 성능을 위한 코드가 없으므로 도메인 로직을 구현하는 데 집중할 수 있습니다.',
      ],
      enter: enter(['ui', 'cmd', 'query', 'rdb'], ['query-rdb'], { rdb: { label: 'DB', sublabel: '', items: [chip('c', '변경 반영', 'committed')] } }),
      events: [
        ev('1', 'ui', 'query', 'request', '조회 요청', 'UI가 조회 모델에 화면 데이터를 요청한다', { query: { status: 'active' } }),
        ev('2', 'query', 'rdb', 'request', '필요한 데이터만', '조회 모델이 DB에서 화면에 필요한 데이터만 읽는다', { rdb: { status: 'active' } }),
        ev('3', 'rdb', 'query', 'data', '조회 결과', 'DB가 조회 결과를 돌려준다', { rdb: { status: 'idle' } }),
        ev('4', 'query', 'ui', 'response', '데이터 출력', '조회 모델이 표현 계층에 데이터를 출력한다', { query: { status: 'idle' }, ui: { items: [chip('v', '주문 상세 화면', 'new')] } }),
      ],
    },
    {
      id: 's5',
      title: '두 모델이 서로 다른 기술을 쓰고 이벤트로 변경을 전달한다',
      detail: [
        '도메인이 복잡할수록 명령 기능과 조회 기능이 다루는 데이터 범위에 차이가 나서, 두 모델이 서로 다른 구현 기술을 사용할 수도 있습니다. 명령 모델은 응용 서비스, 도메인, JPA 리포지터리 구현과 RDBMS를 쓰고, 조회 모델은 DTO/DAO와 NoSQL을 씁니다.',
        '명령 모델에서 변경한 데이터는 이벤트로 조회 모델에 전달합니다. NoSQL의 경우 메모리 기반이라 조회 성능이 좋습니다.',
      ],
      enter: enter(['ui', 'cmd', 'query', 'rdb', 'nosql'], ['cmd-query', 'query-nosql']),
      events: [
        ev('1', 'ui', 'cmd', 'command', '변경 요청', 'UI가 변경 요청을 명령 모델로 보낸다', { cmd: { status: 'active' } }),
        ev('2', 'cmd', 'rdb', 'data', 'JPA 리포지터리', '명령 모델이 JPA 리포지터리로 RDBMS에 저장한다', { rdb: { items: [chip('c', '변경 저장', 'committed')] } }),
        ev('3', 'cmd', 'query', 'message', '이벤트', '명령 모델이 변경 내용을 이벤트로 조회 모델에 전달한다', { cmd: { status: 'idle' }, query: { status: 'active' } }),
        ev('4', 'query', 'nosql', 'data', 'DAO 구현', '조회 모델이 NoSQL에 변경 내용을 반영한다', { query: { status: 'idle' }, nosql: { items: [chip('q', '조회용 데이터', 'committed')] } }),
      ],
    },
    {
      id: 's6',
      title: '방식 1: 동기 이벤트와 글로벌 트랜잭션으로 바로 반영한다',
      detail: [
        '명령 모델에서 데이터가 변경되면 바로 조회 모델에 반영하는 방식입니다. 동기 이벤트와 글로벌 트랜잭션을 사용해 같은 트랜잭션 안에서 반영합니다.',
        '변경이 곧바로 조회 모델에 보이지만, 전반적인 성능이 떨어진다는 단점이 있습니다.',
      ],
      enter: enter(['cmd', 'query', 'rdb', 'nosql'], ['cmd-query', 'query-nosql'], { cmd: { sublabel: '같은 트랜잭션' }, query: { sublabel: '같은 트랜잭션' } }),
      events: [
        ev('1', 'cmd', 'cmd', 'control', '데이터 변경', '명령 모델이 데이터를 변경한다', { cmd: { status: 'active' } }),
        ev('2', 'cmd', 'rdb', 'data', '변경 저장', '명령 모델이 RDBMS에 변경을 저장한다', { rdb: { items: [chip('c', '변경 저장', 'committed')] } }),
        ev('2', 'cmd', 'query', 'message', '동기 이벤트', '같은 트랜잭션에서 동기 이벤트로 조회 모델에 전달한다', { query: { status: 'active' } }),
        ev('3', 'query', 'nosql', 'data', '바로 반영', '조회 모델이 NoSQL에 바로 반영한다', { nosql: { items: [chip('q', '바로 반영', 'committed')] } }),
        ev('4', 'cmd', 'cmd', 'error', '글로벌 트랜잭션', '글로벌 트랜잭션 때문에 전반적인 성능이 떨어진다', { cmd: { status: 'error', items: [chip('w', '전반적인 성능 저하', 'warn')] }, query: { status: 'idle' } }),
      ],
    },
    {
      id: 's7',
      title: '방식 2: 비동기로 특정 시간 안에 반영한다',
      detail: [
        '서로 다른 저장소의 데이터를 특정 시간 안에만 동기화하는 방식입니다. 통계 데이터처럼 비동기로 데이터를 전송합니다.',
        '명령 모델은 변경을 저장하고 끝나며, 조회 모델에는 일정 시간 뒤에 반영됩니다.',
      ],
      enter: enter(['cmd', 'query', 'rdb', 'nosql'], ['cmd-query', 'query-nosql'], { query: { sublabel: '다른 저장소' } }),
      events: [
        ev('1', 'cmd', 'cmd', 'control', '데이터 변경', '명령 모델이 데이터를 변경한다', { cmd: { status: 'active' } }),
        ev('2', 'cmd', 'rdb', 'data', '변경 저장', '명령 모델이 RDBMS에 변경을 저장하고 끝난다', { cmd: { status: 'idle' }, rdb: { items: [chip('c', '변경 저장', 'committed')] }, nosql: { items: [chip('q', '아직 이전 데이터', 'expired')] } }),
        ev('일정 시간 뒤', 'cmd', 'query', 'message', '비동기 전송', '일정 시간 뒤 변경 내용이 비동기로 조회 모델에 전달된다', { query: { status: 'active' } }),
        ev('일정 시간 뒤', 'query', 'nosql', 'data', '반영', '조회 모델이 NoSQL에 반영한다', { query: { status: 'idle' }, nosql: { items: [chip('q', '반영 · 예) 통계 데이터', 'committed')] } }),
      ],
    },
    {
      id: 's8',
      title: '조회는 조회 전용 저장소에서 바로 읽는다',
      detail: [
        '조회 전용 모델을 사용하면 조회 단위로 캐시 기술을 적용하고 조회에 특화된 쿼리를 마음대로 사용할 수 있습니다. 조회 전용 저장소를 사용하면 조회 처리량을 대폭 늘릴 수 있습니다.',
        '조회 성능을 높이기 위한 코드가 명령 모델에 영향을 주지 않습니다. 다만 구현할 코드가 많아지고, 데이터 동기화를 위해 메시징 시스템을 도입해야 할 수도 있습니다.',
      ],
      enter: enter(['ui', 'cmd', 'query', 'rdb', 'nosql'], ['cmd-query', 'query-nosql'], { nosql: { items: [chip('q', '조회용 데이터', 'committed')] } }),
      events: [
        ev('1', 'ui', 'query', 'request', '주문 상세 조회', 'UI가 조회 모델에 주문 상세 화면을 요청한다', { query: { status: 'active' } }),
        ev('2', 'query', 'nosql', 'request', '조회 특화 쿼리', '조회 모델이 조회 전용 저장소에서 데이터를 읽는다', { nosql: { status: 'active' } }),
        ev('3', 'nosql', 'query', 'data', '화면 데이터', 'NoSQL이 화면에 필요한 데이터를 돌려준다', { nosql: { status: 'idle' } }),
        ev('4', 'query', 'ui', 'response', '데이터 출력', '조회 모델이 화면에 데이터를 출력하고 명령 모델은 관여하지 않는다', { query: { status: 'idle' }, ui: { items: [chip('v', '주문 상세 화면', 'new')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '여러 애그리거트를 모아야 하는 조회 화면은 식별자 참조 때문에 한 번의 select로 읽기 어려워 성능 문제가 생길 수 있습니다.',
      '원인은 상태 변경과 조회에 단일 도메인 모델을 쓰는 데 있고, CQRS는 명령 모델과 조회 모델을 분리해 해결합니다.',
      '두 모델은 RDBMS와 NoSQL처럼 서로 다른 기술을 쓸 수 있고, 명령 모델의 변경은 이벤트로 조회 모델에 전달합니다.',
      '동기화는 동기 이벤트와 글로벌 트랜잭션으로 바로 반영하거나(성능 저하), 비동기로 특정 시간 안에 반영합니다.',
      '도메인에 집중하고 조회 성능을 높이기 쉬운 대신, 구현할 코드와 필요한 기술이 늘어납니다.',
    ],
  },
}

export default lesson
