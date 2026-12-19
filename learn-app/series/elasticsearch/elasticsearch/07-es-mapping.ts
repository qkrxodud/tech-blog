// 7편 매핑 설계 — 사실은 content/es-mapping/index.md와 그 글의 그림에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'mysql', 'mapping', 'doc', 'analyzer', 'textF', 'kwF', 'result'] as const
type Id = (typeof IDS)[number]
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>> = {}) => ({
  nodes: Object.fromEntries(IDS.map((id) => [id, { status: 'idle', items: [], ...p[id] }])) as Record<string, NodePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})

const usersMapping = [chip('name', 'name: keyword'), chip('age', 'age: integer'), chip('active', 'is_active: boolean')]
const productTokens = (hit = false) => [chip('t1', 'Apple · 2025'), chip('t2', '맥북', hit ? 'committed' : 'default'), chip('t3', '에어 · 13 · M4 · 10코어')]

const lesson: Lesson = {
  id: 'es-mapping',
  category: 'elasticsearch',
  order: 7,
  title: '매핑 설계',
  subtitle: '도큐먼트의 각 필드에 데이터 타입을 정하는 매핑과, 문자열을 text와 keyword로 나눠 저장했을 때 검색이 어떻게 달라지는지 따라갑니다.',
  nodes: [
    { id: 'client', label: '요청', kind: 'client', x: 140, y: 300, sublabel: '인덱스 생성 · 검색' },
    { id: 'mysql', label: 'MySQL 테이블', kind: 'db', x: 140, y: 110, w: 190, sublabel: 'users 스키마' },
    { id: 'mapping', label: '인덱스 users 매핑', kind: 'index', x: 420, y: 110, w: 200, sublabel: '필드마다 데이터 타입' },
    { id: 'doc', label: '저장할 값', kind: 'file', x: 140, y: 500, w: 240, sublabel: '도큐먼트의 필드 값' },
    { id: 'analyzer', label: 'Analyzer', kind: 'code', x: 420, y: 500, sublabel: '토큰으로 쪼갬' },
    { id: 'textF', label: 'text 필드', kind: 'index', x: 660, y: 500, w: 200, sublabel: '저장된 토큰' },
    { id: 'kwF', label: 'keyword 필드', kind: 'index', x: 660, y: 300, w: 180, sublabel: '문자열 그대로' },
    { id: 'result', label: '검색 결과', kind: 'index', x: 880, y: 300, sublabel: '조회되는 도큐먼트' },
  ],
  edges: [
    { id: 'client-mysql', from: 'client', to: 'mysql' },
    { id: 'client-mapping', from: 'client', to: 'mapping' },
    { id: 'mysql-mapping', from: 'mysql', to: 'mapping', dashed: true, label: '같은 역할' },
    { id: 'mapping-analyzer', from: 'mapping', to: 'analyzer', dashed: true },
    { id: 'doc-analyzer', from: 'doc', to: 'analyzer' },
    { id: 'analyzer-textF', from: 'analyzer', to: 'textF' },
    { id: 'doc-kwF', from: 'doc', to: 'kwF' },
    { id: 'client-kwF', from: 'client', to: 'kwF' },
    { id: 'client-textF', from: 'client', to: 'textF' },
    { id: 'kwF-result', from: 'kwF', to: 'result' },
    { id: 'textF-result', from: 'textF', to: 'result' },
  ],
  intro: {
    problem: '필드 값을 토큰으로 쪼갤지 그대로 둘지는 매핑에서 정하는 데이터 타입에 따라 달라집니다. 타입을 잘못 고르면 원하는 방식으로 검색되지 않습니다.',
    why: [
      'MySQL에서 테이블을 만들 때 스키마를 정의하는 것처럼, Elasticsearch에서는 인덱스를 만들 때 어떤 유형의 데이터를 넣을지 매핑을 정의할 수 있습니다.',
      '문자열은 토큰으로 쪼개서 저장하는 `text`와 문자열 그대로 저장하는 `keyword`로 나뉩니다. text는 유연한 검색, keyword는 정확한 검색에 사용합니다.',
    ],
    goals: [
      '매핑이 도큐먼트 각 필드의 데이터 타입을 정의하는 모습',
      '숫자 타입 `integer`, `long`, `double`을 고르는 기준',
      'text 값이 애널라이저를 거쳐 토큰으로 저장되고 토큰으로 조회되는 흐름',
      'keyword 값이 그대로 저장되어 정확히 일치할 때만 조회되는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '매핑은 각 필드의 데이터 타입을 정의한다',
      detail: [
        '**매핑**(mapping)은 도큐먼트(document)의 각 필드가 어떤 데이터 타입을 가지고 있는지 정의하는 설정입니다.',
        'Elasticsearch에서는 인덱스를 만들 때 어떤 유형의 데이터를 넣을지 매핑을 정의할 수 있습니다. 그림의 `users` 인덱스는 필드마다 타입을 정해 두었습니다.',
      ],
      enter: enter({ client: { status: 'active' } }),
      events: [
        ev('1', 'client', 'mapping', 'request', 'PUT /users/_mappings', '요청이 users 인덱스에 매핑을 정의한다', { mapping: { status: 'active', items: usersMapping.map((c) => ({ ...c, tone: 'new' as const })) } }),
        ev('2', 'mapping', 'mapping', 'control', '필드마다 타입', '매핑이 name·age·is_active 필드에 각각 데이터 타입을 정해 둔다', { mapping: { status: 'running', items: usersMapping } }),
      ],
    },
    {
      id: 's2',
      title: 'MySQL의 스키마와 같은 역할을 한다',
      detail: [
        'MySQL에서 테이블을 만들 때 어떤 유형의 데이터를 넣을지 스키마(schema)를 정의하는 것처럼, Elasticsearch에서는 인덱스를 만들 때 매핑(mapping)을 정의합니다.',
        '`users` 인덱스를 MySQL 테이블과 나란히 놓으면 컬럼 타입이 필드 타입에 대응합니다.',
      ],
      enter: enter({ mapping: { status: 'running', items: usersMapping } }),
      events: [
        ev('1', 'client', 'mysql', 'request', 'users 스키마', '요청이 MySQL에 users 테이블의 스키마를 정의한다', { mysql: { status: 'active', items: [chip('n', 'name: VARCHAR'), chip('a', 'age: INT'), chip('b', 'is_active: BOOLEAN')] } }),
        ev('2', 'mysql', 'mapping', 'control', '같은 역할', 'MySQL의 스키마와 Elasticsearch의 매핑이 같은 역할을 한다', { mapping: { status: 'active', items: usersMapping } }),
      ],
    },
    {
      id: 's3',
      title: '숫자는 범위와 소수점으로 타입을 고른다',
      detail: [
        '10억 이하의 정수만 저장하면 되는 경우 `integer`, 10억이 넘어가는 정수를 저장해야 될 수도 있는 경우 `long`을 사용합니다.',
        '실수(소수점을 가진 숫자 포함)를 저장해야 될 수도 있는 경우에는 `double`을 사용합니다.',
      ],
      enter: enter({ mapping: { status: 'running', items: usersMapping } }),
      events: [
        ev('1', 'client', 'mapping', 'request', '10억 이하 정수', '요청이 10억 이하의 정수 필드를 integer로 정한다', { mapping: { status: 'active', items: [chip('i', 'integer', 'new')] } }),
        ev('2', 'client', 'mapping', 'request', '10억 넘을 수도', '요청이 10억이 넘을 수 있는 정수 필드를 long으로 정한다', { mapping: { status: 'active', items: [chip('i', 'integer'), chip('l', 'long', 'new')] } }),
        ev('3', 'client', 'mapping', 'request', '실수', '요청이 소수점을 가진 숫자 필드를 double로 정한다', { mapping: { status: 'active', items: [chip('i', 'integer'), chip('l', 'long'), chip('d', 'double', 'new')] } }),
      ],
    },
    {
      id: 's4',
      title: 'text는 토큰으로 쪼개서 저장한다',
      detail: [
        '문자열을 토큰으로 쪼개서 저장하고 싶은 경우 `text`를 사용합니다. 그림의 예시 문자열은 애널라이저 글에서 사용한 상품명입니다.',
        '매핑에서 text로 정한 필드는 저장할 때 애널라이저가 값을 토큰으로 쪼개고, 쪼갠 토큰이 저장됩니다.',
      ],
      enter: enter({ mapping: { status: 'running', items: [chip('tx', 'type: text', 'new')] }, doc: { status: 'active', items: [chip('p', 'Apple 2025 맥북 에어 …')] } }),
      events: [
        ev('1', 'doc', 'analyzer', 'data', '상품명', '저장할 상품명이 text 필드라 애널라이저로 들어간다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'analyzer', 'control', '토큰으로 쪼갬', '애널라이저가 상품명을 토큰으로 쪼갠다'),
        ev('3', 'analyzer', 'textF', 'data', '저장된 토큰', '애널라이저가 쪼갠 토큰을 text 필드에 저장한다', { textF: { status: 'active', items: productTokens().map((c) => ({ ...c, tone: 'new' as const })) } }),
      ],
    },
    {
      id: 's5',
      title: 'text는 토큰 하나로도 조회된다',
      detail: [
        'text는 유연한 검색이 필요할 때 사용합니다. 완전히 일치하지 않아도 비슷한 데이터를 조회해 오는 방식입니다.',
        'text로 저장한 상품명은 토큰 중 하나인 `맥북`으로도 조회됩니다.',
      ],
      enter: enter({ textF: { status: 'running', items: productTokens() } }),
      events: [
        ev('1', 'client', 'textF', 'request', '맥북', '요청이 text 필드에서 맥북을 검색한다', { textF: { status: 'active', items: productTokens(true) } }),
        ev('2', 'textF', 'result', 'response', '토큰 맥북과 일치', 'text 필드가 토큰 맥북과 일치한 상품명을 돌려준다', { result: { status: 'active', items: [chip('r', '상품명 조회됨', 'committed')] } }),
      ],
    },
    {
      id: 's6',
      title: 'keyword는 문자열 그대로 저장한다',
      detail: [
        '문자열을 토큰으로 쪼개지 않고, 문자열 그대로 저장하고 싶은 경우 `keyword`를 사용합니다.',
        '휴대폰 번호(`010-1234-5678`)는 쪼개지 않고 하나의 값으로 저장됩니다. 애널라이저를 거치지 않습니다.',
      ],
      enter: enter({ mapping: { status: 'running', items: [chip('kw', 'type: keyword', 'new')] }, doc: { status: 'active', items: [chip('ph', '010-1234-5678')] } }),
      events: [
        ev('1', 'doc', 'kwF', 'data', '010-1234-5678', '저장할 휴대폰 번호가 쪼개지지 않고 keyword 필드로 간다', { kwF: { status: 'active', items: [chip('ph', '010-1234-5678', 'new')] } }),
        ev('2', 'kwF', 'kwF', 'control', '하나의 값', 'keyword 필드가 휴대폰 번호를 하나의 값으로 저장한다', { kwF: { status: 'running', items: [chip('ph', '010-1234-5678', 'committed')] } }),
      ],
    },
    {
      id: 's7',
      title: 'keyword는 값 전체가 같을 때 조회된다',
      detail: [
        'keyword는 정확한 검색이 필요할 때 사용합니다. 정확하게 일치할 때만 데이터를 조회해 오는 방식입니다.',
        'keyword로 저장한 휴대폰 번호는 값 전체가 정확하게 일치할 때만 조회됩니다.',
      ],
      enter: enter({ kwF: { status: 'running', items: [chip('ph', '010-1234-5678')] } }),
      events: [
        ev('1', 'client', 'kwF', 'request', '010-1234-5678', '요청이 keyword 필드에서 휴대폰 번호 전체로 검색한다', { kwF: { status: 'active', items: [chip('ph', '010-1234-5678', 'committed')] } }),
        ev('2', 'kwF', 'result', 'response', '일치 — 조회됨', 'keyword 필드가 값 전체가 일치한 도큐먼트를 돌려준다', { result: { status: 'active', items: [chip('r', '휴대폰 번호 조회됨', 'committed')] } }),
      ],
    },
    {
      id: 's8',
      title: 'keyword는 일부만 같으면 조회되지 않는다',
      detail: [
        '같은 휴대폰 번호를 `1234`로 검색하면 일부만 같기 때문에 조회되지 않습니다.',
        '휴대폰 번호, 이메일(`jscode@gmail.com`), 주문번호(`156293920`)처럼 정확하게 일치할 때만 조회해야 하는 값에 keyword를 사용합니다.',
      ],
      enter: enter({ kwF: { status: 'running', items: [chip('ph', '010-1234-5678')] } }),
      events: [
        ev('1', 'client', 'kwF', 'request', '1234', '요청이 keyword 필드에서 번호 일부인 1234로 검색한다', { kwF: { status: 'active', items: [chip('ph', '010-1234-5678', 'expired')] } }),
        ev('2', 'kwF', 'kwF', 'error', '일부만 같음 — 안 됨', 'keyword 필드가 값 전체와 같지 않아 도큐먼트를 돌려주지 않는다', { kwF: { status: 'error', items: [chip('ph', '010-1234-5678', 'expired'), chip('x', '조회 안 됨', 'warn')] } }),
      ],
    },
    {
      id: 's9',
      title: '계산에 쓰지 않는 숫자는 문자로 저장한다',
      detail: [
        '계산에 쓰는 값이 아니라면 숫자가 아닌 문자로 저장해야 합니다. 예를 들어 휴대폰 번호나 주민등록번호는 숫자를 더하거나 빼지 않습니다.',
        '따라서 휴대폰 번호나 주민등록번호는 숫자가 아닌 문자로 저장해야 합니다.',
      ],
      note: '숫자처럼 보여도 더하거나 빼지 않는 값이면 문자 타입으로 둡니다.',
      enter: enter({ doc: { status: 'active', items: [chip('ph', '휴대폰 번호'), chip('rr', '주민등록번호')] } }),
      events: [
        ev('1', 'doc', 'doc', 'control', '더하거나 빼지 않음', '저장할 값이 계산에 쓰지 않는 숫자임을 확인한다', { doc: { status: 'active', items: [chip('ph', '휴대폰 번호', 'warn'), chip('rr', '주민등록번호', 'warn')] } }),
        ev('2', 'doc', 'kwF', 'data', '문자로 저장', '휴대폰 번호와 주민등록번호가 숫자가 아닌 문자로 저장된다', { kwF: { status: 'active', items: [chip('ph', '휴대폰 번호', 'new'), chip('rr', '주민등록번호', 'new')] } }),
      ],
    },
    {
      id: 's10',
      title: '날짜는 date, true·false는 boolean',
      detail: [
        '날짜 데이터를 저장해야 하는 경우 `date`, true, false를 저장해야 하는 경우 `boolean`을 사용합니다.',
        '숫자는 integer·long·double, 문자는 text·keyword, 기타는 date·boolean으로 모아 두면 값에 맞는 타입을 고를 수 있습니다.',
      ],
      enter: enter({ mapping: { status: 'running', items: [chip('i', 'integer'), chip('l', 'long'), chip('d', 'double'), chip('tx', 'text'), chip('kw', 'keyword')] } }),
      events: [
        ev('1', 'client', 'mapping', 'request', '날짜 데이터', '요청이 날짜 필드를 date로 정한다', { mapping: { status: 'active', items: [chip('i', 'integer'), chip('l', 'long'), chip('d', 'double'), chip('tx', 'text'), chip('kw', 'keyword'), chip('dt', 'date', 'new')] } }),
        ev('2', 'client', 'mapping', 'request', 'true, false', '요청이 true·false 필드를 boolean으로 정한다', { mapping: { status: 'active', items: [chip('i', 'integer'), chip('l', 'long'), chip('d', 'double'), chip('tx', 'text'), chip('kw', 'keyword'), chip('dt', 'date'), chip('bo', 'boolean', 'new')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '매핑은 도큐먼트의 각 필드가 어떤 데이터 타입을 가지는지 정의하며, MySQL의 스키마와 같은 역할을 합니다.',
      '숫자는 10억 이하 정수면 `integer`, 넘을 수도 있으면 `long`, 실수면 `double`을 씁니다.',
      '`text`는 토큰으로 쪼개서 저장해 토큰 하나로도 조회되고, `keyword`는 그대로 저장해 값 전체가 같을 때만 조회됩니다.',
      '휴대폰 번호나 주민등록번호처럼 계산에 쓰지 않는 숫자는 문자로 저장합니다.',
    ],
  },
}

export default lesson
