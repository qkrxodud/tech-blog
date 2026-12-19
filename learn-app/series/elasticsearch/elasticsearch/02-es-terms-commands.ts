// 2편 RDBMS와 ElasticSearch 용어 대응시키기 — 사실은 content/es-terms-commands/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'es', 'users', 'mapping', 'doc', 'mysql'] as const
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

const MAPPING = [chip('mn', 'name: keyword'), chip('ma', 'age: integer'), chip('mi', 'is_active: boolean')]
const DOC = [chip('dn', 'name: "Alice"'), chip('da', 'age: 28'), chip('di', 'is_active: true')]

const lesson: Lesson = {
  id: 'es-terms-commands',
  category: 'elasticsearch',
  order: 2,
  title: 'RDBMS와 ElasticSearch 용어 대응시키기',
  subtitle: 'MySQL의 테이블·컬럼·레코드·스키마를 ES의 인덱스·필드·도큐먼트·매핑에 대응시키고, users 인덱스로 기본 명령어를 따라갑니다.',
  nodes: [
    { id: 'client', label: '요청', kind: 'client', x: 140, y: 300, sublabel: 'PUT · GET · DELETE · POST' },
    { id: 'es', label: 'Elasticsearch', kind: 'service', x: 400, y: 300, w: 180 },
    { id: 'users', label: '인덱스 users', kind: 'index', x: 660, y: 110, w: 200, sublabel: 'MySQL의 테이블' },
    { id: 'mapping', label: '매핑', kind: 'file', x: 660, y: 300, w: 200, sublabel: 'MySQL의 스키마' },
    { id: 'doc', label: '도큐먼트', kind: 'index', x: 660, y: 490, w: 200, sublabel: 'MySQL의 레코드' },
    { id: 'mysql', label: 'MySQL 기준', kind: 'db', x: 880, y: 300, w: 190, sublabel: '대응하는 작업' },
  ],
  edges: [
    { id: 'client-es', from: 'client', to: 'es' },
    { id: 'es-users', from: 'es', to: 'users' },
    { id: 'es-mapping', from: 'es', to: 'mapping' },
    { id: 'es-doc', from: 'es', to: 'doc' },
    { id: 'mapping-doc', from: 'mapping', to: 'doc' },
    { id: 'mysql-users', from: 'mysql', to: 'users', dashed: true },
    { id: 'mysql-mapping', from: 'mysql', to: 'mapping', dashed: true },
    { id: 'mysql-doc', from: 'mysql', to: 'doc', dashed: true },
  ],
  intro: {
    problem: 'RDBMS와 ES는 용어가 다르기 때문에, 나중에 용어에서 헷갈리지 않도록 잘 정리해 두어야 합니다. 특히 MySQL에서는 검색할 때 인덱스를 사용하지만, ES에서는 인덱스가 테이블처럼 불립니다.',
    why: [
      '테이블은 인덱스, 컬럼은 필드, 레코드(로우)는 도큐먼트, 스키마는 매핑에 대응합니다. MySQL에서 한 줄의 레코드였던 데이터가 ES에서는 JSON 한 건의 도큐먼트가 됩니다.',
      '용어를 대응시킨 뒤 users 인덱스를 생성·확인하고, 매핑을 정의하고, 도큐먼트를 삽입하는 기본 명령어를 MySQL 기준 작업과 함께 실습합니다.',
    ],
    goals: [
      'MySQL 용어와 ES 용어의 대응',
      '`PUT`으로 인덱스를 만들고 `GET`으로 확인, `DELETE`로 삭제',
      '`_mappings`에 필드마다 타입을 지정하는 매핑 정의',
      '`POST /users/_doc`으로 도큐먼트를 삽입하고 매핑의 필드에 값이 들어가는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '테이블은 ES에서 인덱스다',
      detail: [
        'RDBMS와 ES는 용어가 다르기 때문에, 나중에 용어에서 헷갈리지 않도록 잘 정리해 두어야 합니다.',
        'MySQL의 테이블(table)은 Elasticsearch의 인덱스(index)에 대응합니다. 같은 users 데이터가 MySQL에서는 테이블 users, ES에서는 인덱스 users가 됩니다.',
      ],
      enter: enter({ mysql: { status: 'active', items: [chip('t', '테이블 users')] } }),
      events: [
        ev('1', 'mysql', 'users', 'data', '테이블 → 인덱스', 'MySQL의 테이블이 ES의 인덱스에 대응한다', { users: { status: 'active', items: [chip('u', '인덱스 users', 'new')] } }),
      ],
    },
    {
      id: 's2',
      title: '컬럼·레코드·스키마는 필드·도큐먼트·매핑이다',
      detail: [
        '컬럼(column)은 필드(field), 레코드(record)·로우(row)는 도큐먼트(document), 스키마(schema)는 매핑(mapping)에 대응합니다.',
        'MySQL에서 한 줄의 레코드였던 데이터가 ES에서는 JSON 한 건의 도큐먼트가 됩니다. 컬럼 name, age, is_active는 그대로 필드 name, age, is_active가 됩니다.',
      ],
      code: '| MySQL | Elasticsearch |\n| 테이블(table) | 인덱스(index) |\n| 컬럼(column) | 필드(field) |\n| 레코드(record), 로우(row) | 도큐먼트(document) |\n| 스키마(schema) | 매핑(mapping) |',
      enter: enter({
        users: { items: [chip('u', '인덱스 users')] },
        mysql: { status: 'active', items: [chip('c', '컬럼'), chip('c2', 'name, age, is_active'), chip('r', '레코드: Alice, 28, true'), chip('s', '스키마: 컬럼 구성 정의')] },
      }),
      events: [
        ev('1', 'mysql', 'mapping', 'data', '스키마 → 매핑', 'MySQL의 스키마가 ES의 매핑에 대응한다', { mapping: { status: 'active', items: [chip('m', '필드 구성 정의', 'new')] } }),
        ev('2', 'mysql', 'doc', 'data', '레코드 → 도큐먼트', 'MySQL의 레코드 한 줄이 ES의 JSON 도큐먼트 한 건에 대응한다', { doc: { status: 'active', items: [chip('j', 'JSON 한 건', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: '같은 이름 인덱스가 가리키는 것이 다르다',
      detail: [
        '이론을 들으면서 가장 헷갈렸던 것은 인덱스였습니다. MySQL에서는 검색할 때 인덱스를 사용하지만, 엘라스틱서치에서는 인덱스가 테이블처럼 불리기 때문입니다.',
        '같은 ‘인덱스’라는 이름이 MySQL에서는 검색에 쓰이는 것을, ES에서는 테이블에 해당하는 것을 가리킵니다.',
      ],
      note: 'MySQL 인덱스 — 검색할 때 사용, ES 인덱스 — 테이블에 해당',
      enter: enter({ mysql: { items: [chip('t', '테이블 users')] } }),
      events: [
        ev('1', 'mysql', 'mysql', 'control', 'MySQL 인덱스', 'MySQL이 인덱스를 검색할 때 사용한다', { mysql: { status: 'active', items: [chip('t', '테이블 users'), chip('i', '인덱스 = 검색용', 'warn')] } }),
        ev('2', 'users', 'users', 'control', 'ES 인덱스', 'ES의 인덱스는 테이블에 해당하는 것을 가리킨다', { users: { status: 'active', items: [chip('u', '인덱스 = 테이블', 'warn')] } }),
      ],
    },
    {
      id: 's4',
      title: 'PUT /users로 인덱스를 만든다',
      detail: [
        'MySQL 기준으로는 테이블을 생성하는 작업에 해당합니다. `PUT`으로 인덱스를 만듭니다.',
      ],
      code: '### 인덱스 생성\nPUT /users',
      enter: enter({ users: { status: 'stopped' } }),
      events: [
        ev('1', 'client', 'es', 'command', 'PUT /users', '요청이 Elasticsearch에 users 인덱스 생성을 보낸다', { es: { status: 'active' } }),
        ev('2', 'es', 'users', 'data', '인덱스 생성', 'Elasticsearch가 users 인덱스를 만든다', { users: { status: 'active', items: [chip('u', '인덱스 users', 'new')] } }),
        ev('3', 'mysql', 'mysql', 'control', '테이블 생성', 'MySQL 기준으로는 테이블을 생성하는 작업이다', { mysql: { status: 'active', items: [chip('op', '테이블 생성', 'committed')] } }),
      ],
    },
    {
      id: 's5',
      title: 'GET /users로 인덱스를 확인한다',
      detail: [
        '만든 인덱스는 `GET`으로 확인합니다.',
      ],
      code: '### 인덱스 확인\nGET /users',
      enter: enter({ users: { items: [chip('u', '인덱스 users')] } }),
      events: [
        ev('1', 'client', 'es', 'request', 'GET /users', '요청이 Elasticsearch에 users 인덱스 확인을 보낸다', { es: { status: 'active' } }),
        ev('2', 'es', 'users', 'request', '조회', 'Elasticsearch가 users 인덱스를 찾는다', { users: { status: 'active', items: [chip('u', '인덱스 users', 'committed')] } }),
        ev('3', 'es', 'client', 'response', 'users 정보', 'Elasticsearch가 users 인덱스 정보를 돌려준다', { client: { status: 'active', items: [chip('r', 'users 확인', 'committed')] } }),
      ],
    },
    {
      id: 's6',
      title: 'DELETE로 인덱스를 삭제한다',
      detail: [
        '인덱스 삭제는 `DELETE`를 사용합니다. 글의 예시는 인덱스를 `PUT /users`로 생성한 뒤 `DELETE /boards`로 삭제하는 명령을 보여 줍니다.',
      ],
      code: '### 인덱스 생성\nPUT /users\n\n### 인덱스 삭제\nDELETE /boards',
      note: '삭제 명령은 생성과 같은 형태로, 메서드만 `DELETE`로 바꾸어 인덱스 이름을 적습니다.',
      enter: enter({ users: { items: [chip('u', '인덱스 users')] } }),
      events: [
        ev('1', 'client', 'es', 'command', 'DELETE /boards', '요청이 Elasticsearch에 boards 인덱스 삭제를 보낸다', { es: { status: 'active' } }),
        ev('2', 'es', 'es', 'control', 'boards 삭제', 'Elasticsearch가 boards 인덱스를 삭제한다', { es: { status: 'active', items: [chip('del', 'boards 삭제', 'expired')] } }),
      ],
    },
    {
      id: 's7',
      title: '_mappings에 필드마다 타입을 지정한다',
      detail: [
        'MySQL 기준으로는 테이블 스키마를 정의하는 작업에 해당합니다. `_mappings`에 필드마다 타입을 지정합니다.',
        'name은 keyword, age는 integer, is_active는 boolean으로 정의합니다.',
      ],
      code: '### 맵핑 정의\nPUT /users/_mappings\n{\n  "properties": {\n    "name": { "type": "keyword" },\n    "age": { "type": "integer" },\n    "is_active": { "type": "boolean" }\n  }\n}',
      enter: enter({ users: { items: [chip('u', '인덱스 users')] } }),
      events: [
        ev('1', 'client', 'es', 'command', 'PUT /users/_mappings', '요청이 Elasticsearch에 users의 매핑 정의를 보낸다', { es: { status: 'active' } }),
        ev('2', 'es', 'mapping', 'data', 'properties', 'Elasticsearch가 필드마다 타입을 매핑에 기록한다', { mapping: { status: 'active', items: MAPPING.map((c) => ({ ...c, tone: 'new' as const })) } }),
        ev('3', 'mysql', 'mysql', 'control', '테이블 스키마 정의', 'MySQL 기준으로는 테이블 스키마를 정의하는 작업이다', { mysql: { status: 'active', items: [chip('op', '테이블 스키마 정의', 'committed')] } }),
      ],
    },
    {
      id: 's8',
      title: 'POST /users/_doc로 도큐먼트를 삽입한다',
      detail: [
        'MySQL 기준으로는 레코드를 삽입하는 작업에 해당합니다. 도큐먼트는 JSON 형태로 보냅니다.',
      ],
      code: '# 도큐먼트 삽입\nPOST /users/_doc\n{\n  "name": "Alice",\n  "age": 28,\n  "is_active": true\n}',
      enter: enter({ users: { items: [chip('u', '인덱스 users')] }, mapping: { items: MAPPING } }),
      events: [
        ev('1', 'client', 'es', 'command', 'POST /users/_doc', '요청이 Elasticsearch에 JSON 도큐먼트 한 건을 보낸다', { es: { status: 'active' } }),
        ev('2', 'es', 'doc', 'data', 'Alice 도큐먼트', 'Elasticsearch가 users 인덱스에 도큐먼트를 저장한다', { doc: { status: 'active', items: DOC.map((c) => ({ ...c, tone: 'new' as const })) } }),
        ev('3', 'mysql', 'mysql', 'control', '레코드 삽입', 'MySQL 기준으로는 레코드를 삽입하는 작업이다', { mysql: { status: 'active', items: [chip('op', '레코드 삽입', 'committed')] } }),
      ],
    },
    {
      id: 's9',
      title: '매핑에서 정해 둔 필드마다 값이 들어간다',
      detail: [
        '앞에서 정의한 매핑과 삽입한 도큐먼트를 필드별로 맞춰 보면, name(keyword)에는 Alice, age(integer)에는 28, is_active(boolean)에는 true가 들어갑니다.',
        '매핑에서 정해 둔 필드마다 도큐먼트의 값이 하나씩 들어갑니다. 매핑은 MySQL의 스키마, 도큐먼트는 레코드에 해당합니다.',
      ],
      enter: enter({ users: { items: [chip('u', '인덱스 users')] }, mapping: { status: 'active', items: MAPPING }, doc: { items: DOC } }),
      events: [
        ev('1', 'mapping', 'doc', 'data', 'name: keyword', '매핑의 keyword 필드 name에 Alice가 들어간다', { doc: { status: 'active', items: [chip('dn', 'name: "Alice"', 'committed'), DOC[1], DOC[2]] } }),
        ev('2', 'mapping', 'doc', 'data', 'age: integer', '매핑의 integer 필드 age에 28이 들어간다', { doc: { status: 'active', items: [chip('dn', 'name: "Alice"', 'committed'), chip('da', 'age: 28', 'committed'), DOC[2]] } }),
        ev('3', 'mapping', 'doc', 'data', 'is_active: boolean', '매핑의 boolean 필드 is_active에 true가 들어간다', { doc: { status: 'active', items: DOC.map((c) => ({ ...c, tone: 'committed' as const })) } }),
      ],
    },
    {
      id: 's10',
      title: 'users 인덱스 기준으로 명령어를 순서대로 놓는다',
      detail: [
        '지금까지 실행한 명령어를 users 인덱스 기준으로 순서대로 놓으면 인덱스 생성(`PUT /users`, 테이블 생성) → 인덱스 확인(`GET /users`) → 매핑 정의(`PUT /users/_mappings`, 테이블 스키마 정의) → 도큐먼트 삽입(`POST /users/_doc`, 레코드 삽입)입니다.',
        '간단한 C/R/U/D 작업을 진행하였고, 해당 명령어를 실행할 때 JSON 형태의 데이터로 검색을 진행해야 된다는 것을 알 수 있었습니다.',
      ],
      enter: enter(),
      events: [
        ev('1', 'client', 'es', 'command', 'PUT /users', '요청이 users 인덱스를 생성한다', { es: { status: 'active' } }),
        ev('2', 'es', 'users', 'data', '인덱스 생성', 'Elasticsearch가 users 인덱스를 만든다', { users: { status: 'active', items: [chip('u', '인덱스 users', 'new')] }, mysql: { items: [chip('o1', '테이블 생성')] } }),
        ev('3', 'client', 'es', 'request', 'GET /users', '요청이 users 인덱스를 확인한다'),
        ev('4', 'client', 'es', 'command', 'PUT /users/_mappings', '요청이 users의 매핑을 정의한다'),
        ev('5', 'es', 'mapping', 'data', '매핑 정의', 'Elasticsearch가 필드마다 타입을 기록한다', { mapping: { status: 'active', items: MAPPING }, mysql: { items: [chip('o1', '테이블 생성'), chip('o2', '테이블 스키마 정의')] } }),
        ev('6', 'client', 'es', 'command', 'POST /users/_doc', '요청이 JSON 도큐먼트를 삽입한다'),
        ev('7', 'es', 'doc', 'data', '도큐먼트 삽입', 'Elasticsearch가 도큐먼트를 저장한다', { doc: { status: 'active', items: DOC }, mysql: { status: 'active', items: [chip('o1', '테이블 생성'), chip('o2', '테이블 스키마 정의'), chip('o3', '레코드 삽입')] } }),
      ],
    },
  ],
  summary: {
    points: [
      'MySQL의 테이블·컬럼·레코드(로우)·스키마는 ES의 인덱스·필드·도큐먼트·매핑에 대응합니다.',
      '같은 ‘인덱스’라는 이름이 MySQL에서는 검색에 쓰이는 것을, ES에서는 테이블에 해당하는 것을 가리킵니다.',
      '`PUT /users`로 인덱스를 만들고 `GET /users`로 확인하며, 삭제는 `DELETE`를 사용합니다.',
      '`PUT /users/_mappings`로 필드마다 타입을 정하고, `POST /users/_doc`으로 JSON 도큐먼트를 넣으면 정해 둔 필드마다 값이 들어갑니다.',
    ],
  },
}

export default lesson
