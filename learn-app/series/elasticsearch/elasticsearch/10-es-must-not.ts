// 10편 특정 조건을 제외하고 조회하기 — must_not. 사실은 content/es-must-not/index.md와 그 글의 그림에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'docs', 'bool', 'must', 'filter', 'mustNot', 'result'] as const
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

type P = 'p1' | 'p2' | 'p3'
const posts = (tones: Partial<Record<P, NodeItem['tone']>> = {}): NodeItem[] => [
  chip('p1', '게시글 1 · 자유 · 공지 아님', tones.p1 ?? 'default'),
  chip('p2', '게시글 2 · 광고 · 공지 아님', tones.p2 ?? 'default'),
  chip('p3', '게시글 3 · 익명 · 공지', tones.p3 ?? 'default'),
]
const m1 = (tone: NodeItem['tone'] = 'default') => chip('m', 'match title "검색엔진"', tone)
const fNotice = (tone: NodeItem['tone'] = 'default') => chip('f', 'term is_notice false', tone)
const nAd = (tone: NodeItem['tone'] = 'default') => chip('na', 'term category "광고 게시판"', tone)
const nNotice = (tone: NodeItem['tone'] = 'default') => chip('nn', 'term is_notice true', tone)
const way1 = {
  client: { sublabel: '방법 1' },
  docs: { status: 'running' as const, items: posts() },
  bool: { status: 'running' as const, items: [chip('w', '방법 1')] },
  must: { items: [m1()] },
  filter: { items: [fNotice()] },
  mustNot: { items: [nAd()] },
}

const lesson: Lesson = {
  id: 'es-must-not',
  category: 'elasticsearch',
  order: 10,
  title: '특정 조건을 제외하고 조회하기 — must_not',
  subtitle: 'must_not으로 조건에 해당하는 게시글을 결과에서 빼는 흐름과, 공지 글 조건을 filter에 두는 방법과 must_not에 두는 방법을 게시글 3건으로 따라갑니다.',
  nodes: [
    { id: 'client', label: '검색 요청', kind: 'client', x: 140, y: 300, sublabel: 'GET /boards/_search' },
    { id: 'docs', label: 'boards 인덱스', kind: 'index', x: 140, y: 500, w: 220, sublabel: '게시글 3건' },
    { id: 'bool', label: 'bool 쿼리', kind: 'app', x: 400, y: 300, sublabel: '조건 조합' },
    { id: 'must', label: 'must', kind: 'code', x: 640, y: 110, w: 200, sublabel: 'SQL의 AND' },
    { id: 'filter', label: 'filter', kind: 'code', x: 640, y: 300, w: 200, sublabel: 'SQL의 AND' },
    { id: 'mustNot', label: 'must_not', kind: 'code', x: 640, y: 500, w: 220, sublabel: 'SQL의 NOT' },
    { id: 'result', label: '결과', kind: 'index', x: 880, y: 300, sublabel: '조회된 게시글' },
  ],
  edges: [
    { id: 'client-bool', from: 'client', to: 'bool' },
    { id: 'client-docs', from: 'client', to: 'docs' },
    { id: 'docs-bool', from: 'docs', to: 'bool', dashed: true, label: '검색 대상' },
    { id: 'bool-must', from: 'bool', to: 'must' },
    { id: 'bool-filter', from: 'bool', to: 'filter' },
    { id: 'bool-mustNot', from: 'bool', to: 'mustNot' },
    { id: 'must-result', from: 'must', to: 'result' },
    { id: 'filter-result', from: 'filter', to: 'result' },
    { id: 'mustNot-result', from: 'mustNot', to: 'result' },
  ],
  intro: {
    problem: '광고 게시판의 글이나 공지 글처럼 특정 조건에 해당하는 데이터를 결과에서 빼고 조회해야 할 때가 있습니다.',
    why: [
      'must_not은 bool 쿼리 안에서 SQL문의 `NOT` 역할을 하며, 조건에 해당하는 도큐먼트를 결과에서 제외할 때 사용합니다.',
      '같은 조건이라도 filter로 포함할 값을 지정할 수도 있고, must_not으로 제외할 값을 지정할 수도 있습니다.',
    ],
    goals: [
      'must_not 조건 하나가 해당하는 게시글만 빼는 흐름',
      '게시글 3건에 must·filter·must_not 세 조건을 하나씩 적용하는 흐름',
      '공지 글 조건을 filter에 두는 방법 1과 must_not에 두는 방법 2의 차이',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'boards 인덱스를 다시 만든다',
      detail: [
        '예제로 boards 인덱스를 다시 만듭니다. title은 text(nori 애널라이저), category는 keyword, is_notice는 boolean입니다.',
      ],
      code: '// 기존 인덱스 삭제\nDELETE /boards\n\n// 인덱스 생성\nPUT /boards\n{\n  "mappings": {\n    "properties": {\n      "board_id": {\n        "type": "long"\n      },\n      "title": {\n        "type": "text", // 유연한 검색이 필요하므로 text 타입으로 선언\n        "analyzer": "nori" // 한글 데이터를 토큰으로 정확하게 나누기 위해\n      },\n      "category": {\n        "type": "keyword" // 유연한 검색이 필요없으므로 keyword 타입으로 선언\n      },\n      "is_notice": { // (공지글 여부)\n        "type": "boolean"\n      },\n      "created_at": {\n        "type": "date"\n      }\n    }\n  }\n}',
      enter: enter({ client: { status: 'active', sublabel: 'DELETE · PUT /boards' } }),
      events: [
        ev('1', 'client', 'docs', 'command', 'DELETE /boards', '검색 요청이 기존 boards 인덱스를 삭제한다', { docs: { status: 'removed' } }),
        ev('2', 'client', 'docs', 'command', 'PUT /boards', '검색 요청이 boards 인덱스를 새로 만든다', { docs: { status: 'active', items: [chip('t', 'title: text (nori)', 'new'), chip('c', 'category: keyword', 'new'), chip('n', 'is_notice: boolean', 'new')] } }),
      ],
    },
    {
      id: 's2',
      title: '카테고리와 공지 여부가 다른 게시글 3건을 넣는다',
      detail: [
        '게시글 1은 자유 게시판의 일반 글, 게시글 2는 광고 게시판의 일반 글, 게시글 3은 익명 게시판의 공지 글입니다.',
        'title은 각각 `엘라스틱서치는 정말 강력한 검색엔진이에요`, `이벤트 참여 방법 안내드립니다`, `익명으로 질문하고 답변 받을 수 있어요`입니다.',
      ],
      code: '// 데이터 삽입\nPOST /boards/_doc\n{\n  "board_id": 1,\n  "title": "엘라스틱서치는 정말 강력한 검색엔진이에요",\n  "category": "자유 게시판",\n  "is_notice": false,\n  "created_at": "2025-05-01T12:00:00"\n}\n\nPOST /boards/_doc\n{\n  "board_id": 2,\n  "title": "이벤트 참여 방법 안내드립니다",\n  "category": "광고 게시판",\n  "is_notice": false,\n  "created_at": "2025-05-02T10:30:00"\n}\n\nPOST /boards/_doc\n{\n  "board_id": 3,\n  "title": "익명으로 질문하고 답변 받을 수 있어요",\n  "category": "익명 게시판",\n  "is_notice": true,\n  "created_at": "2025-05-03T08:20:00"\n}',
      enter: enter({ client: { status: 'active', sublabel: 'POST /boards/_doc' }, docs: { status: 'running' } }),
      events: [
        ev('1', 'client', 'docs', 'data', '게시글 1', '검색 요청이 자유 게시판의 일반 글을 넣는다', { docs: { status: 'active', items: [posts({ p1: 'new' })[0]] } }),
        ev('2', 'client', 'docs', 'data', '게시글 2', '검색 요청이 광고 게시판의 일반 글을 넣는다', { docs: { status: 'active', items: posts({ p2: 'new' }).slice(0, 2) } }),
        ev('3', 'client', 'docs', 'data', '게시글 3', '검색 요청이 익명 게시판의 공지 글을 넣는다', { docs: { status: 'active', items: posts({ p3: 'new' }) } }),
      ],
    },
    {
      id: 's3',
      title: 'must_not 조건 하나를 적용한다',
      detail: [
        'must_not은 bool 쿼리 안에서 조건에 해당하는 도큐먼트를 결과에서 제외할 때 사용합니다.',
        '3건에 must_not 조건 하나(category가 `광고 게시판`)만 적용해 봅니다.',
      ],
      enter: enter({ client: { status: 'active' }, docs: { status: 'running', items: posts() } }),
      events: [
        ev('1', 'client', 'bool', 'request', 'must_not 하나', '검색 요청이 must_not 조건 하나만 담은 bool 쿼리를 보낸다', { bool: { status: 'active' } }),
        ev('2', 'bool', 'mustNot', 'control', '광고 게시판', 'bool 쿼리가 category가 광고 게시판이면 제외하는 조건을 must_not에 둔다', { mustNot: { status: 'active', items: [nAd('new')] } }),
        ev('3', 'docs', 'bool', 'data', '게시글 3건', '게시글 3건이 검색 대상으로 들어간다', { docs: { status: 'active', items: posts() } }),
      ],
    },
    {
      id: 's4',
      title: '조건에 해당하는 게시글 2만 빠진다',
      detail: [
        '조건에 해당하는 게시글 2만 결과에서 빠지고, 해당하지 않는 게시글 1과 3은 남습니다.',
      ],
      enter: enter({ docs: { status: 'running', items: posts() }, bool: { status: 'running' }, mustNot: { status: 'running', items: [nAd()] } }),
      events: [
        ev('1', 'mustNot', 'mustNot', 'control', '게시글 2 해당', 'must_not이 광고 게시판인 게시글 2를 찾는다', { mustNot: { status: 'active', items: [nAd(), chip('hit', '게시글 2 해당 → 제외', 'warn')] } }),
        ev('2', 'mustNot', 'result', 'response', '1 · 3 남음', 'must_not이 해당하지 않는 게시글 1과 3을 결과로 남긴다', { result: { status: 'active', items: [chip('r1', '게시글 1', 'committed'), chip('r3', '게시글 3', 'committed'), chip('r2', '게시글 2 제외', 'expired')] } }),
      ],
    },
    {
      id: 's5',
      title: '방법 1: 공지 글이 아닌 조건을 filter에 둔다',
      detail: [
        '`광고 게시판`의 글이 아니면서, `공지 글`이 아니면서, `검색엔진`이라는 키워드와 관련된 게시글을 조회합니다.',
        '방법 1은 title을 must에, 공지 글이 아닌 조건(`is_notice: false`)을 filter에, 광고 게시판 조건을 must_not에 둡니다.',
      ],
      code: '// 방법 1\nGET /boards/_search\n{\n  "query": {\n    "bool": {\n      "must": [\n        { "match": { "title": "검색엔진" } } // 유연한 검색이 필요 (must)\n      ],\n      "filter": [\n        { "term": { "is_notice": false } } // 정확한 검색이 필요 (filter)\n      ],\n      "must_not": [\n        { "term": { "category": "광고 게시판" } }\n      ]\n    }\n  }\n}',
      enter: enter({ client: { status: 'active', sublabel: '방법 1' }, docs: { status: 'running', items: posts() } }),
      events: [
        ev('1', 'client', 'bool', 'request', '방법 1', '검색 요청이 방법 1의 bool 쿼리를 보낸다', { bool: { status: 'active', items: [chip('w', '방법 1', 'new')] } }),
        ev('2', 'bool', 'must', 'control', 'match title', 'bool 쿼리가 title 검색엔진 조건을 must에 둔다', { must: { status: 'active', items: [m1('new')] } }),
        ev('3', 'bool', 'filter', 'control', 'is_notice false', 'bool 쿼리가 공지 글이 아닌 조건을 filter에 둔다', { filter: { status: 'active', items: [fNotice('new')] } }),
        ev('4', 'bool', 'mustNot', 'control', '광고 게시판', 'bool 쿼리가 광고 게시판 조건을 must_not에 둔다', { mustNot: { status: 'active', items: [nAd('new')] } }),
      ],
    },
    {
      id: 's6',
      title: 'must: title에 검색엔진이 있는 건 게시글 1뿐이다',
      detail: [
        '게시글 1의 title에는 `검색엔진`이 들어 있지만, 게시글 2와 3은 title에 `검색엔진`이 들어 있지 않아 must 조건을 만족하지 않습니다.',
      ],
      enter: enter(way1),
      events: [
        ev('1', 'docs', 'bool', 'data', '게시글 3건', '게시글 3건이 검색 대상으로 들어간다', { bool: { status: 'active', items: [chip('w', '방법 1')] } }),
        ev('2', 'bool', 'must', 'request', 'title 검사', 'must가 세 게시글의 title에서 검색엔진을 찾는다', { must: { status: 'active', items: [m1(), chip('ok', '게시글 1 일치', 'committed'), chip('ng', '게시글 2 · 3 불일치', 'warn')] } }),
      ],
    },
    {
      id: 's7',
      title: 'filter: 공지 글인 게시글 3이 걸러진다',
      detail: [
        '방법 1의 filter는 `is_notice: false`인 게시글만 남깁니다. 게시글 3은 공지 글이라 제외됩니다.',
      ],
      enter: enter({ ...way1, must: { status: 'running', items: [m1(), chip('ok', '게시글 1 일치', 'committed'), chip('ng', '게시글 2 · 3 불일치', 'warn')] } }),
      events: [
        ev('1', 'bool', 'filter', 'request', 'is_notice 검사', 'filter가 세 게시글의 is_notice가 false인지 확인한다', { filter: { status: 'active', items: [fNotice(), chip('ok', '게시글 1 · 2 통과', 'committed'), chip('ng', '게시글 3 공지 → 제외', 'warn')] } }),
      ],
    },
    {
      id: 's8',
      title: 'must_not: 광고 게시판인 게시글 2가 빠진다',
      detail: [
        '게시글 2는 `광고 게시판`이라 must_not에 해당해 제외됩니다.',
      ],
      enter: enter({
        ...way1,
        must: { status: 'running', items: [m1(), chip('ok', '게시글 1 일치', 'committed'), chip('ng', '게시글 2 · 3 불일치', 'warn')] },
        filter: { status: 'running', items: [fNotice(), chip('ok', '게시글 1 · 2 통과', 'committed'), chip('ng', '게시글 3 공지 → 제외', 'warn')] },
      }),
      events: [
        ev('1', 'bool', 'mustNot', 'request', 'category 검사', 'must_not이 세 게시글의 category가 광고 게시판인지 확인한다', { mustNot: { status: 'active', items: [nAd(), chip('hit', '게시글 2 해당 → 제외', 'warn')] } }),
      ],
    },
    {
      id: 's9',
      title: '세 조건을 모두 통과한 게시글 1만 조회된다',
      detail: [
        '결과적으로 세 조건을 모두 통과하는 게시글 1만 조회됩니다.',
      ],
      enter: enter({
        ...way1,
        must: { status: 'running', items: [m1('committed')] },
        filter: { status: 'running', items: [fNotice('committed')] },
        mustNot: { status: 'running', items: [nAd('committed')] },
      }),
      events: [
        ev('1', 'must', 'result', 'response', '게시글 1 일치', 'must를 만족한 게시글 1이 결과로 넘어간다', { result: { status: 'active', items: [chip('r1', '게시글 1', 'new')] } }),
        ev('2', 'filter', 'result', 'response', '공지 아님', 'filter도 게시글 1을 통과시킨다'),
        ev('3', 'mustNot', 'result', 'response', '해당 없음', 'must_not에 해당하지 않는 게시글 1이 결과에 남는다', { result: { status: 'active', items: [chip('r1', '게시글 1 조회', 'committed')] } }),
      ],
    },
    {
      id: 's10',
      title: '방법 2: 공지 글인 조건을 must_not에 둔다',
      detail: [
        '방법 2는 filter를 쓰지 않고, 공지 글인 조건(`is_notice: true`)을 광고 게시판 조건과 함께 must_not에 두었습니다.',
        'must_not에 두 조건이 있으므로 광고 게시판인 게시글 2와 공지 글인 게시글 3이 제외되고, must 조건도 게시글 1만 만족합니다.',
      ],
      code: '// 방법 2\nGET /boards/_search\n{\n  "query": {\n    "bool": {\n      "must": [\n        { "match": { "title": "검색엔진" } } // 유연한 검색이 필요 (must)\n      ],\n      "must_not": [\n        { "term": { "category": "광고 게시판" } },\n        { "term": { "is_notice": true } }\n      ]\n    }\n  }\n}',
      enter: enter({ client: { status: 'active', sublabel: '방법 2' }, docs: { status: 'running', items: posts() } }),
      events: [
        ev('1', 'client', 'bool', 'request', '방법 2', '검색 요청이 방법 2의 bool 쿼리를 보낸다', { bool: { status: 'active', items: [chip('w', '방법 2', 'new')] } }),
        ev('2', 'bool', 'must', 'control', 'match title', 'bool 쿼리가 title 검색엔진 조건을 must에 둔다', { must: { status: 'active', items: [m1('new')] } }),
        ev('3', 'bool', 'mustNot', 'control', '광고 · 공지', 'bool 쿼리가 광고 게시판 조건과 공지 글 조건을 must_not에 둔다', { mustNot: { status: 'active', items: [nAd('new'), nNotice('new')] } }),
        ev('4', 'mustNot', 'mustNot', 'control', '게시글 2 · 3 해당', 'must_not이 광고 게시판인 게시글 2와 공지 글인 게시글 3을 제외한다', { mustNot: { status: 'active', items: [nAd(), nNotice(), chip('hit', '게시글 2 · 3 → 제외', 'warn')] } }),
        ev('5', 'mustNot', 'result', 'response', '게시글 1', 'must_not에 해당하지 않고 must를 만족한 게시글 1이 조회된다', { result: { status: 'active', items: [chip('r1', '게시글 1 조회', 'committed')] } }),
      ],
    },
    {
      id: 's11',
      title: '포함할 값을 지정할지, 제외할 값을 지정할지',
      detail: [
        '방법 1과 방법 2는 공지 글을 제외하는 조건을 어디에 두었는지가 다릅니다. 방법 1은 `is_notice: false`를 filter에, 방법 2는 `is_notice: true`를 must_not에 두었습니다.',
        '예제 데이터에서는 두 방법 모두 게시글 1만 조회됩니다. 같은 조건이라도 filter로 포함할 값을 지정할 수도 있고, must_not으로 제외할 값을 지정할 수도 있어서 상황에 맞게 골라 쓰면 됩니다.',
      ],
      enter: enter({
        docs: { status: 'running', items: posts() },
        bool: { status: 'running', items: [chip('w1', '방법 1'), chip('w2', '방법 2')] },
        must: { status: 'running', items: [m1()] },
        filter: { status: 'running', items: [chip('f', '방법 1: is_notice false', 'cached')] },
        mustNot: { status: 'running', items: [nAd(), chip('nn', '방법 2: is_notice true', 'cached')] },
      }),
      events: [
        ev('1', 'filter', 'result', 'response', '방법 1', '방법 1이 filter로 공지 아닌 글만 포함해 게시글 1을 조회한다', { result: { status: 'active', items: [chip('r1', '방법 1 → 게시글 1', 'committed')] } }),
        ev('2', 'mustNot', 'result', 'response', '방법 2', '방법 2가 must_not으로 공지 글을 제외해 같은 게시글 1을 조회한다', { result: { status: 'active', items: [chip('r1', '방법 1 → 게시글 1', 'committed'), chip('r2', '방법 2 → 게시글 1', 'committed')] } }),
      ],
    },
  ],
  summary: {
    points: [
      'must_not은 bool 쿼리 안에서 SQL의 `NOT` 역할을 하며, 조건에 해당하는 도큐먼트를 결과에서 제외합니다.',
      '조건 하나(category가 `광고 게시판`)만 적용하면 게시글 2만 빠지고 게시글 1과 3은 남습니다.',
      '세 조건을 함께 적용하면 게시글 2는 광고 게시판이라, 게시글 3은 공지 글이라 제외되어 게시글 1만 조회됩니다.',
      '공지 글 조건은 방법 1처럼 filter에 `is_notice: false`로 둘 수도, 방법 2처럼 must_not에 `is_notice: true`로 둘 수도 있습니다.',
    ],
  },
}

export default lesson
