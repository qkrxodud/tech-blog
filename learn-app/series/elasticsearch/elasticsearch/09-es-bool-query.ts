// 9편 여러 조건을 함께 만족시키기 — bool 쿼리. 사실은 content/es-bool-query/index.md와 그 글의 그림에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'docs', 'should', 'bool', 'mustNot', 'must', 'filter', 'score', 'result'] as const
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

const post1 = (tone: NodeItem['tone'] = 'default') => [chip('p1', '게시글 1 · 자유 게시판', tone)]
const exampleQuery = {
  bool: { status: 'running' as const, items: [chip('q', 'GET /boards/_search')] },
  must: { items: [chip('m1', 'match title "검색엔진"')] },
  filter: { items: [chip('f1', 'term category "자유 게시판"'), chip('f2', 'term is_notice false')] },
  docs: { status: 'running' as const, items: post1() },
}

const lesson: Lesson = {
  id: 'es-bool-query',
  category: 'elasticsearch',
  order: 9,
  title: '여러 조건을 함께 만족시키기 — bool 쿼리',
  subtitle: 'bool 쿼리의 4가지 기능과, 같은 조건을 must와 filter에 넣었을 때 score 계산이 어떻게 갈리는지 예제 쿼리로 따라갑니다.',
  nodes: [
    { id: 'client', label: '검색 요청', kind: 'client', x: 140, y: 300, sublabel: 'GET /boards/_search' },
    { id: 'docs', label: 'boards 인덱스', kind: 'index', x: 140, y: 500, w: 190, sublabel: '검색 대상 문서' },
    { id: 'should', label: 'should', kind: 'code', x: 380, y: 110, sublabel: '만족하면 좋고' },
    { id: 'bool', label: 'bool 쿼리', kind: 'app', x: 380, y: 300, w: 180, sublabel: '여러 쿼리를 조합' },
    { id: 'mustNot', label: 'must_not', kind: 'code', x: 380, y: 500, sublabel: 'SQL의 NOT' },
    { id: 'must', label: 'must', kind: 'code', x: 630, y: 110, w: 200, sublabel: 'SQL의 AND' },
    { id: 'filter', label: 'filter', kind: 'code', x: 630, y: 300, w: 230, sublabel: 'SQL의 AND' },
    { id: 'score', label: 'score', kind: 'monitor', x: 880, y: 110, sublabel: '관련도 수치' },
    { id: 'result', label: '결과', kind: 'index', x: 880, y: 300, w: 180, sublabel: '조회된 문서' },
  ],
  edges: [
    { id: 'client-bool', from: 'client', to: 'bool' },
    { id: 'client-docs', from: 'client', to: 'docs' },
    { id: 'docs-bool', from: 'docs', to: 'bool', dashed: true, label: '검색 대상' },
    { id: 'bool-should', from: 'bool', to: 'should' },
    { id: 'bool-mustNot', from: 'bool', to: 'mustNot' },
    { id: 'bool-must', from: 'bool', to: 'must' },
    { id: 'bool-filter', from: 'bool', to: 'filter' },
    { id: 'must-score', from: 'must', to: 'score' },
    { id: 'score-result', from: 'score', to: 'result' },
    { id: 'filter-result', from: 'filter', to: 'result' },
  ],
  intro: {
    problem: '1가지 조건으로 조회하는 쿼리만으로는 2가지 이상의 조건을 동시에 만족하는 데이터를 찾을 수 없습니다.',
    why: [
      '2가지 이상의 조건을 만족시키는 쿼리를 작성하려면 **bool 쿼리**를 활용해야 합니다. bool 쿼리는 여러 쿼리를 조합하기 위해서 사용하는 쿼리이며, must·filter·must_not·should 4가지 기능이 있습니다.',
      'must와 filter는 둘 다 `AND` 역할을 하지만, `filter`는 score(점수)에 영향을 주지 않고 `must`는 score(점수)에 영향을 줍니다.',
    ],
    goals: [
      'bool 쿼리 안의 must·filter·must_not·should가 맡는 역할',
      'must가 조건에 맞는 문서의 score를 계산해 결과에 반영하는 흐름',
      'filter가 조건 검사만 하고 score는 계산하지 않는 흐름',
      '예제 쿼리에서 title은 must, category·is_notice는 filter로 나눠 1번 게시글을 조회하는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '2가지 이상의 조건은 bool 쿼리로 조합한다',
      detail: [
        '1가지 조건이 아닌 2가지 이상의 조건을 만족시키는 쿼리를 작성하려면 **bool 쿼리**를 활용해야 합니다.',
        'bool 쿼리는 여러 쿼리를 조합하기 위해서 사용하는 쿼리이며, 크게 4가지 기능이 있습니다.',
      ],
      enter: enter({ client: { status: 'active' } }),
      events: [
        ev('1', 'client', 'bool', 'request', '"bool": { }', '검색 요청이 여러 조건을 bool 쿼리에 담아 보낸다', { bool: { status: 'active', items: [chip('c', '여러 쿼리 조합', 'new')] } }),
      ],
    },
    {
      id: 's2',
      title: 'must와 filter는 SQL의 AND 역할을 한다',
      detail: [
        'must는 SQL문에서의 `AND` 역할을 합니다. filter도 SQL문에서의 `AND` 역할을 합니다.',
        '2가지 조건을 전부 만족시키는 데이터를 조회하기 위해 이 글에서는 `must`와 `filter`를 다룹니다.',
      ],
      enter: enter({ bool: { status: 'running', items: [chip('c', '여러 쿼리 조합')] } }),
      events: [
        ev('1', 'bool', 'must', 'control', 'AND', 'bool 쿼리가 반드시 만족할 조건을 must에 둔다', { must: { status: 'active', items: [chip('a', 'AND · score에 영향', 'new')] } }),
        ev('2', 'bool', 'filter', 'control', 'AND', 'bool 쿼리가 반드시 만족할 조건을 filter에 둔다', { filter: { status: 'active', items: [chip('a', 'AND · score에 영향 없음', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: 'must_not은 NOT, should는 만족하면 좋은 조건',
      detail: [
        'must_not은 SQL문에서의 `NOT` 역할을 하고, should는 조건을 만족하면 좋고, 아니면 말고입니다.',
        'must_not은 특정 조건을 제외하고 조회하기 글에서 따로 정리하였습니다.',
      ],
      enter: enter({ bool: { status: 'running', items: [chip('c', '여러 쿼리 조합')] }, must: { items: [chip('a', 'AND · score에 영향')] }, filter: { items: [chip('a', 'AND · score에 영향 없음')] } }),
      events: [
        ev('1', 'bool', 'mustNot', 'control', 'NOT', 'bool 쿼리가 해당하는 문서를 제외할 조건을 must_not에 둔다', { mustNot: { status: 'active', items: [chip('n', '해당하면 제외', 'new')] } }),
        ev('2', 'bool', 'should', 'control', '필수 아님', 'bool 쿼리가 반드시 만족하지 않아도 되는 조건을 should에 둔다', { should: { status: 'active', items: [chip('s', '아니면 말고', 'new')] } }),
      ],
    },
    {
      id: 's4',
      title: 'must는 조건에 맞는 문서의 score를 계산한다',
      detail: [
        '여기서 말하는 **score**(점수)는 검색을 할 때 관련도가 얼마나 높은지를 나타내는 수치입니다.',
        'must에 조건을 넣으면 조건에 맞지 않는 문서는 결과에서 제외하고, 조건에 맞는 문서는 score를 계산해서 결과에 반영합니다.',
      ],
      enter: enter({ docs: { status: 'running', items: [chip('d', '문서')] } }),
      events: [
        ev('1', 'docs', 'bool', 'data', '검색 대상', '검색 대상 문서가 bool 쿼리로 들어간다', { bool: { status: 'active' } }),
        ev('2', 'bool', 'must', 'request', '조건 검사', 'must가 조건을 검사하고 불일치 문서는 제외한다', { must: { status: 'active', items: [chip('chk', '불일치는 제외', 'warn')] } }),
        ev('3', 'must', 'score', 'data', '관련도 계산', 'must가 조건에 맞는 문서의 score를 계산한다', { score: { status: 'active', items: [chip('sc', '관련도를 계산', 'new')] } }),
        ev('4', 'score', 'result', 'response', 'score에 반영', '계산한 score가 결과에 반영된다', { result: { status: 'active', items: [chip('r', 'score에 반영', 'committed')] } }),
      ],
    },
    {
      id: 's5',
      title: 'filter는 조건 검사만 하고 score는 계산하지 않는다',
      detail: [
        '`filter`와 `must`의 가장 큰 차이는 `filter`는 score(점수)에 영향을 주지 않는다는 점입니다.',
        '두 기능 모두 조건에 맞지 않는 문서는 결과에서 제외합니다. 차이는 조건에 맞는 문서의 score를 계산해서 결과에 반영하는지 여부입니다.',
      ],
      enter: enter({ docs: { status: 'running', items: [chip('d', '문서')] } }),
      events: [
        ev('1', 'docs', 'bool', 'data', '검색 대상', '검색 대상 문서가 bool 쿼리로 들어간다', { bool: { status: 'active' } }),
        ev('2', 'bool', 'filter', 'request', '조건 검사', 'filter가 조건을 검사하고 불일치 문서는 제외한다', { filter: { status: 'active', items: [chip('chk', '불일치는 제외', 'warn')] } }),
        ev('3', 'filter', 'result', 'response', 'score 영향 없음', 'filter가 score를 계산하지 않고 조건에 맞는 문서를 결과로 넘긴다', { score: { status: 'removed', items: [chip('no', '계산하지 않음', 'expired')] }, result: { status: 'active', items: [chip('r', 'score 영향 없음', 'committed')] } }),
      ],
    },
    {
      id: 's6',
      title: '예제 인덱스를 필드 성격에 맞춰 만든다',
      detail: [
        'boards 인덱스를 새로 만듭니다. title은 유연한 검색이 필요해서 text 타입(nori 애널라이저)으로, category는 keyword, is_notice는 boolean으로 선언합니다.',
      ],
      code: '// 기존 인덱스 삭제\nDELETE /boards\n\n// 인덱스 생성\nPUT /boards\n{\n  "mappings": {\n    "properties": {\n      "board_id": {\n        "type": "long"\n      },\n      "title": {\n        "type": "text", // 유연한 검색이 필요하므로 text 타입으로 선언\n        "analyzer": "nori" // 한글 데이터를 토큰으로 정확하게 나누기 위해\n      },\n      "category": {\n        "type": "keyword" // 유연한 검색이 필요없으므로 keyword 타입으로 선언\n      },\n      "is_notice": { // (공지글 여부)\n        "type": "boolean"\n      },\n      "created_at": {\n        "type": "date"\n      }\n    }\n  }\n}',
      enter: enter({ client: { status: 'active', sublabel: 'DELETE · PUT /boards' } }),
      events: [
        ev('1', 'client', 'docs', 'command', 'DELETE /boards', '검색 요청이 기존 boards 인덱스를 삭제한다', { docs: { status: 'removed' } }),
        ev('2', 'client', 'docs', 'command', 'PUT /boards', '검색 요청이 필드 타입을 정한 boards 인덱스를 새로 만든다', { docs: { status: 'active', items: [chip('t', 'title: text (nori)', 'new'), chip('c', 'category: keyword', 'new'), chip('n', 'is_notice: boolean', 'new')] } }),
      ],
    },
    {
      id: 's7',
      title: '게시글 1건을 넣는다',
      detail: [
        '`엘라스틱서치는 정말 강력한 검색엔진이에요`라는 title을 가진 자유 게시판의 일반 글(공지 아님)을 1건 넣습니다.',
      ],
      code: '// 데이터 삽입\nPOST /boards/_doc\n{\n  "board_id": 1,\n  "title": "엘라스틱서치는 정말 강력한 검색엔진이에요",\n  "category": "자유 게시판",\n  "is_notice": false,\n  "created_at": "2025-05-01T12:00:00"\n}',
      enter: enter({ client: { status: 'active', sublabel: 'POST /boards/_doc' }, docs: { status: 'running' } }),
      events: [
        ev('1', 'client', 'docs', 'data', '게시글 1', '검색 요청이 게시글 1건을 boards 인덱스에 넣는다', { docs: { status: 'active', items: post1('new') } }),
      ],
    },
    {
      id: 's8',
      title: 'title은 must에, category와 is_notice는 filter에 둔다',
      detail: [
        'title에 `검색엔진`이 들어 있으면서 category가 `자유 게시판`이고 공지 글이 아닌 게시글을 조회합니다.',
        'title은 유연한 검색이 필요해서 `match` 쿼리를 `must`에 두었습니다. category(keyword)와 is_notice(boolean)는 값이 정확하게 일치해야 하므로 `term` 쿼리를 `filter`에 두었습니다.',
      ],
      code: 'GET /boards/_search\n{\n  "query": {\n    "bool": {\n      "must": [\n        { "match": { "title": "검색엔진" } } // 유연한 검색이 필요 (must)\n      ],\n      "filter": [\n        { "term": { "category": "자유 게시판" } }, // 정확한 검색이 필요 (filter)\n        { "term": { "is_notice": false } } // 정확한 검색이 필요 (filter)\n      ]\n    }\n  }\n}',
      enter: enter({ client: { status: 'active' }, docs: { status: 'running', items: post1() } }),
      events: [
        ev('1', 'client', 'bool', 'request', 'GET /boards/_search', '검색 요청이 세 조건을 담은 bool 쿼리를 보낸다', { bool: { status: 'active', items: [chip('q', 'GET /boards/_search')] } }),
        ev('2', 'bool', 'must', 'control', 'match title', 'bool 쿼리가 유연한 검색이 필요한 title 조건을 must에 둔다', { must: { status: 'active', items: [chip('m1', 'match title "검색엔진"', 'new')] } }),
        ev('3', 'bool', 'filter', 'control', 'term × 2', 'bool 쿼리가 정확히 일치해야 하는 category·is_notice 조건을 filter에 둔다', { filter: { status: 'active', items: [chip('f1', 'term category "자유 게시판"', 'new'), chip('f2', 'term is_notice false', 'new')] } }),
      ],
    },
    {
      id: 's9',
      title: 'must의 title 조건이 일치하고 score를 계산한다',
      detail: [
        '1번 게시글의 title `엘라스틱서치는 정말 강력한 검색엔진이에요`는 `검색엔진` 조건과 일치합니다.',
        'must에 둔 조건이므로 이 일치는 score에 반영됩니다.',
      ],
      enter: enter(exampleQuery),
      events: [
        ev('1', 'docs', 'bool', 'data', '게시글 1', '1번 게시글이 bool 쿼리의 검색 대상으로 들어간다', { bool: { status: 'active', items: [chip('q', 'GET /boards/_search')] } }),
        ev('2', 'bool', 'must', 'request', 'title 검사', 'must가 1번 게시글의 title에서 검색엔진을 찾는다', { must: { status: 'active', items: [chip('m1', 'match title "검색엔진"', 'committed'), chip('ok', '일치', 'committed')] } }),
        ev('3', 'must', 'score', 'data', 'score에 반영', 'must가 title 조건으로 score를 계산한다', { score: { status: 'active', items: [chip('sc', 'title 조건으로 계산', 'new')] } }),
      ],
    },
    {
      id: 's10',
      title: 'filter의 두 조건은 일치하지만 score에 영향이 없다',
      detail: [
        '1번 게시글의 category는 `자유 게시판`, is_notice는 false라 filter의 두 조건도 모두 일치합니다.',
        'filter에 둔 category와 is_notice 조건은 score에 영향을 주지 않습니다.',
      ],
      enter: enter({ ...exampleQuery, must: { status: 'running', items: [chip('m1', 'match title "검색엔진"', 'committed'), chip('ok', '일치', 'committed')] }, score: { status: 'running', items: [chip('sc', 'title 조건으로 계산')] } }),
      events: [
        ev('1', 'bool', 'filter', 'request', 'category · is_notice', 'filter가 1번 게시글의 category와 is_notice를 검사한다', { filter: { status: 'active', items: [chip('f1', 'term category "자유 게시판"', 'committed'), chip('f2', 'term is_notice false', 'committed'), chip('ok', '일치 · score 영향 없음', 'committed')] } }),
      ],
    },
    {
      id: 's11',
      title: '세 조건을 모두 만족한 1번 게시글이 조회된다',
      detail: [
        '1번 게시글은 세 조건을 모두 만족합니다. 이때 score는 must에 둔 title 조건으로만 계산되고, filter에 둔 category와 is_notice 조건은 score에 영향을 주지 않습니다.',
        '유연한 검색이 필요한 조건은 must에, 정확하게 일치해야 하는 조건은 filter에 나눠 두면 관련도가 필요한 조건으로만 score를 계산할 수 있습니다.',
      ],
      enter: enter({
        ...exampleQuery,
        must: { status: 'running', items: [chip('m1', 'match title "검색엔진"', 'committed')] },
        filter: { status: 'running', items: [chip('f1', 'term category "자유 게시판"', 'committed'), chip('f2', 'term is_notice false', 'committed')] },
        score: { status: 'running', items: [chip('sc', 'title 조건으로 계산')] },
      }),
      events: [
        ev('1', 'filter', 'result', 'response', '조건 통과', 'filter가 두 조건을 통과한 1번 게시글을 결과로 넘긴다', { result: { status: 'active', items: post1('committed') } }),
        ev('2', 'score', 'result', 'response', 'must 조건으로만', 'title 조건으로만 계산한 score가 1번 게시글에 반영된다', { result: { status: 'active', items: [...post1('committed'), chip('s', 'score: must 조건만', 'cached')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '2가지 이상의 조건을 만족시키는 데이터는 여러 쿼리를 조합하는 bool 쿼리로 조회합니다.',
      'must와 filter는 SQL의 `AND`, must_not은 `NOT`, should는 만족하면 좋고 아니면 마는 조건입니다.',
      'must와 filter 모두 조건에 맞지 않는 문서를 제외하지만, score(관련도 수치)는 must만 계산해 결과에 반영합니다.',
      '예제에서는 title의 `match`를 must에, category와 is_notice의 `term`을 filter에 두어 score가 title 조건으로만 계산됩니다.',
    ],
  },
}

export default lesson
