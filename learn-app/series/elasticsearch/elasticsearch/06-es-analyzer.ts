// 6편 애널라이저: 토크나이저와 필터 — 사실은 content/es-analyzer/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['doc', 'query', 'charfilter', 'tokenizer', 'tokenfilter', 'index', 'result'] as const
type Id = (typeof IDS)[number]
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>> = {}) => ({
  nodes: Object.fromEntries(IDS.map((id) => [id, { status: 'idle', items: [], ...p[id] }])) as Record<string, NodePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
const chips = (words: string[], tone: NodeItem['tone'] = 'default', mark: Record<string, NodeItem['tone']> = {}) =>
  words.map((w, i) => chip(`t${i}`, w, mark[w] ?? tone))
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})

const FOX = ['The', 'Brown', 'Foxes', 'jumped', 'over', 'the', 'roof']
const FOX_LOWER = ['the', 'brown', 'foxes', 'jumped', 'over', 'the', 'roof']
const FOX_STOP = ['brown', 'foxes', 'jumped', 'roof']
const FOX_STEM = ['brown', 'fox', 'jump', 'roof']

// 기본 상태의 세 단계 sublabel (standard 애널라이저 기준은 단계에서 덮어쓴다)
const std = (filter: string) => ({
  charfilter: { sublabel: '적용 안 함' },
  tokenizer: { sublabel: 'standard' },
  tokenfilter: { sublabel: filter },
})

const lesson: Lesson = {
  id: 'es-analyzer',
  category: 'elasticsearch',
  order: 6,
  title: '애널라이저: 토크나이저와 필터',
  subtitle: '문자열이 캐릭터 필터·토크나이저·토큰 필터를 거쳐 토큰이 되는 과정과, 색인과 검색에 같은 애널라이저가 쓰이는 흐름을 따라갑니다.',
  nodes: [
    { id: 'doc', label: '도큐먼트', kind: 'file', x: 140, y: 110, w: 240, sublabel: '문자열 (text)' },
    { id: 'query', label: '검색어', kind: 'client', x: 140, y: 420, sublabel: '_search' },
    { id: 'charfilter', label: '캐릭터 필터', kind: 'code', x: 380, y: 110, w: 180, sublabel: 'char_filter' },
    { id: 'tokenizer', label: '토크나이저', kind: 'code', x: 620, y: 110, w: 200, sublabel: 'tokenizer' },
    { id: 'tokenfilter', label: '토큰 필터', kind: 'code', x: 860, y: 110, w: 200, sublabel: 'filter' },
    { id: 'index', label: '역인덱스', kind: 'index', x: 860, y: 420, w: 200, sublabel: '토큰 → 도큐먼트 id' },
    { id: 'result', label: '검색 결과', kind: 'index', x: 580, y: 420, w: 180, sublabel: '조회된 도큐먼트' },
  ],
  edges: [
    { id: 'doc-charfilter', from: 'doc', to: 'charfilter' },
    { id: 'query-charfilter', from: 'query', to: 'charfilter' },
    { id: 'charfilter-tokenizer', from: 'charfilter', to: 'tokenizer' },
    { id: 'tokenizer-tokenfilter', from: 'tokenizer', to: 'tokenfilter' },
    { id: 'tokenfilter-index', from: 'tokenfilter', to: 'index' },
    { id: 'index-result', from: 'index', to: 'result' },
  ],
  intro: {
    problem: '역인덱스는 문자열을 토큰 단위로 나눠 저장하는데, 문자열을 단순히 단어 단위로 자르기만 하면 `Apple`과 `apple`, `jumped`와 `jump`가 서로 다른 토큰이 되어 검색되지 않습니다.',
    why: [
      '애널라이저는 문자열을 토큰으로 변환해 주는 장치이며, 캐릭터 필터 → 토크나이저 → 토큰 필터 순서로 여러 단계의 작업을 거쳐 토큰을 만듭니다.',
      '도큐먼트를 생성할 때 애널라이저가 문자열을 토큰으로 분리해 역인덱스를 만들고, 검색할 때도 같은 애널라이저가 검색어를 토큰으로 분리해 검색합니다. 그래서 색인과 검색을 함께 고려해서 설정해야 합니다.',
    ],
    goals: [
      '도큐먼트 문자열이 토큰으로 나뉘고 토큰마다 도큐먼트 id가 저장되는 흐름',
      '`html_strip` → standard 토크나이저 → lowercase·stop·stemmer 필터를 차례로 거치는 과정',
      '색인과 검색에 같은 애널라이저가 적용되어 `Apple`, `jumped`로도 조회되는 이유',
      '한글 검색을 위한 Nori 설정과 한글·영어가 섞인 글의 필터 구성',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '문자열이 토큰으로 나뉘어 역인덱스에 저장된다',
      detail: [
        '애널라이저는 문자열을 토큰으로 변환해 주는 장치입니다. 도큐먼트 세 개를 넣으면 넣은 문자열은 토큰으로 나뉘고, 토큰마다 해당 토큰을 가진 도큐먼트 id가 저장됩니다.',
        '`Apple`은 세 도큐먼트에 모두 있으므로 [1, 2, 3]이, `2024`는 [2, 3]이, `맥북`은 [1]이 저장됩니다.',
      ],
      code: 'POST /products/_create/1\n{\n  "name": "Apple 2025 맥북 에어 13 M4 10코어"\n}\n\nPOST /products/_create/2\n{\n  "name": "Apple 2024 에어팟 4세대"\n}\n\nPOST /products/_create/3\n{\n  "name": "Apple 2024 아이패드 mini A17 Pro"\n}',
      enter: enter({ doc: { status: 'active', items: [chip('d1', '1: Apple 2025 맥북 에어 …'), chip('d2', '2: Apple 2024 에어팟 4세대'), chip('d3', '3: Apple 2024 아이패드 …')] } }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '도큐먼트 1, 2, 3', '도큐먼트 세 개의 문자열이 애널라이저에 들어간다', { charfilter: { status: 'active' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', '문자열', '캐릭터 필터를 지난 문자열이 토크나이저로 넘어간다', { tokenizer: { status: 'active', items: chips(['Apple', '2025', '맥북', '에어', '13', 'M4', '10코어'], 'new') } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', '토큰', '토크나이저가 자른 토큰이 토큰 필터로 넘어간다', { tokenfilter: { status: 'active' } }),
        ev('4', 'tokenfilter', 'index', 'data', '토큰 → id', '토큰마다 그 토큰을 가진 도큐먼트 id가 역인덱스에 저장된다', { index: { status: 'active', items: [chip('a', 'Apple → [1, 2, 3]', 'new'), chip('b', '2024 → [2, 3]', 'new'), chip('c', '맥북 → [1]', 'new'), chip('d', '에어팟 → [2]', 'new'), chip('e', '아이패드 → [3]', 'new')] } }),
      ],
    },
    {
      id: 's2',
      title: '캐릭터 필터는 자르기 전에 문자열을 다듬는다',
      detail: [
        '애널라이저는 문자열을 단순히 단어 단위로 자르지 않고 캐릭터 필터 → 토크나이저 → 토큰 필터 순서로 토큰을 만듭니다. 첫 단계인 캐릭터 필터는 문자열을 토큰으로 자르기 전에 문자열을 다듬는 역할을 합니다.',
        '`html_strip`은 HTML 태그를 제거합니다. `<h1>아이폰 15 사용 후기</h1>`는 `아이폰 15 사용 후기`가 됩니다.',
      ],
      enter: enter({ doc: { status: 'active', items: [chip('h1', '<h1>아이폰 15'), chip('h2', '사용 후기</h1>')] }, charfilter: { sublabel: 'html_strip' } }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '<h1>…</h1>', 'HTML 태그가 든 문자열이 캐릭터 필터에 들어간다', { charfilter: { status: 'active', sublabel: 'html_strip', items: [chip('h1', '<h1>아이폰 15', 'warn'), chip('h2', '사용 후기</h1>', 'warn')] } }),
        ev('2', 'charfilter', 'charfilter', 'control', '태그 제거', 'html_strip이 HTML 태그를 제거한다', { charfilter: { status: 'active', sublabel: 'html_strip', items: [chip('h', '아이폰 15 사용 후기', 'committed')] } }),
        ev('3', 'charfilter', 'tokenizer', 'data', '다듬은 문자열', '태그가 빠진 문자열이 토크나이저로 넘어간다', { tokenizer: { status: 'active', items: [chip('s', '아이폰 15 사용 후기', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: 'standard 토크나이저는 공백과 문장 부호로 자른다',
      detail: [
        '토크나이저는 문자열을 토큰으로 자르는 역할을 합니다. standard 토크나이저는 공백 또는 `,`, `.`, `!`, `?`와 같은 문장 부호를 기준으로 자릅니다.',
        '`The Brown-Foxes jumped over the roof.`는 [`The`, `Brown`, `Foxes`, `jumped`, `over`, `the`, `roof`]로 잘립니다.',
      ],
      enter: enter({ doc: { status: 'active', items: [chip('s1', 'The Brown-Foxes'), chip('s2', 'jumped over the roof.')] }, tokenizer: { sublabel: 'standard' } }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '문자열', '문자열이 애널라이저에 들어간다', { charfilter: { status: 'active' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'The Brown-Foxes …', '문자열이 standard 토크나이저로 넘어간다', { tokenizer: { status: 'active', sublabel: 'standard', items: [chip('s1', 'The Brown-Foxes'), chip('s2', 'jumped over the roof.')] } }),
        ev('3', 'tokenizer', 'tokenizer', 'control', '공백·문장 부호로 자름', 'standard 토크나이저가 공백과 문장 부호를 기준으로 자른다', { tokenizer: { status: 'active', sublabel: 'standard', items: chips(FOX, 'new') } }),
      ],
    },
    {
      id: 's4',
      title: 'lowercase 필터가 소문자로 바꾼다',
      detail: [
        '토큰 필터(token filter)는 **잘린 토큰을 최종적으로 다듬는 역할**을 합니다. 필터는 `filter` 배열에 적은 순서대로 적용됩니다.',
        '먼저 lowercase 필터가 [`The`, `Brown`, `Foxes`, `jumped`, `over`, `the`, `roof`]를 [`the`, `brown`, `foxes`, `jumped`, `over`, `the`, `roof`]로 바꿉니다.',
      ],
      code: '"filter": ["lowercase", "stop", "stemmer"]',
      enter: enter({ tokenizer: { sublabel: 'standard', items: chips(FOX) }, tokenfilter: { sublabel: 'lowercase → stop → stemmer' } }),
      events: [
        ev('1', 'tokenizer', 'tokenfilter', 'data', '토큰 7개', '토크나이저가 자른 토큰이 토큰 필터로 넘어간다', { tokenfilter: { status: 'active', sublabel: 'lowercase → stop → stemmer', items: chips(FOX) } }),
        ev('2', 'tokenfilter', 'tokenfilter', 'control', 'lowercase', 'lowercase 필터가 대문자를 소문자로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'lowercase', items: chips(FOX_LOWER, 'default', { the: 'new', brown: 'new', foxes: 'new' }) } }),
      ],
    },
    {
      id: 's5',
      title: 'stop 필터가 불용어를 뺀다',
      detail: [
        'stop 필터는 `a`, `the`, `is`와 같이 특별한 의미를 가지지 않는 단어를 제거합니다.',
        '[`the`, `brown`, `foxes`, `jumped`, `over`, `the`, `roof`]에서 `the`, `over`가 빠져 [`brown`, `foxes`, `jumped`, `roof`]가 됩니다.',
      ],
      enter: enter({ tokenizer: { sublabel: 'standard' }, tokenfilter: { status: 'active', sublabel: 'lowercase', items: chips(FOX_LOWER) } }),
      events: [
        ev('1', 'tokenfilter', 'tokenfilter', 'control', 'stop', 'stop 필터가 the와 over를 표시한다', { tokenfilter: { status: 'active', sublabel: 'stop', items: chips(FOX_LOWER, 'default', { the: 'expired', over: 'expired' }) } }),
        ev('2', 'tokenfilter', 'tokenfilter', 'control', '불용어 제거', 'stop 필터가 불용어를 제거한다', { tokenfilter: { status: 'active', sublabel: 'stop', items: chips(FOX_STOP) } }),
      ],
    },
    {
      id: 's6',
      title: 'stemmer 필터가 원래 형태로 바꾼다',
      detail: [
        'stemmer 필터는 단어를 원래 형태로 변환합니다. [`brown`, `foxes`, `jumped`, `roof`]에서 `foxes`, `jumped`가 `fox`, `jump`로 바뀌어 [`brown`, `fox`, `jump`, `roof`]가 됩니다.',
        '세 필터를 차례로 거친 결과가 최종 토큰이 되어 역인덱스에 저장됩니다.',
      ],
      enter: enter({ tokenizer: { sublabel: 'standard' }, tokenfilter: { status: 'active', sublabel: 'stop', items: chips(FOX_STOP) } }),
      events: [
        ev('1', 'tokenfilter', 'tokenfilter', 'control', 'stemmer', 'stemmer 필터가 foxes와 jumped를 원래 형태로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'stemmer', items: chips(FOX_STEM, 'default', { fox: 'new', jump: 'new' }) } }),
        ev('2', 'tokenfilter', 'index', 'data', 'brown · fox · jump · roof', '최종 토큰이 역인덱스에 저장된다', { index: { status: 'active', items: chips(FOX_STEM, 'committed') } }),
      ],
    },
    {
      id: 's7',
      title: '_analyze로 토큰이 어떻게 나뉘는지 확인한다',
      detail: [
        '애널라이저가 토큰을 어떻게 나누는지는 `GET /_analyze` 명령어로 확인할 수 있습니다. 애널라이저 이름만 적어도 되고, standard 애널라이저의 구성을 직접 명시해도 됩니다.',
        '방법 2를 보면 standard 애널라이저는 캐릭터 필터 없이 `standard` 토크나이저와 `lowercase` 필터로 이루어져 있습니다.',
      ],
      code: '// 방법 1 \nGET /_analyze\n{\n  "text": "_________",\n  "analyzer": "standard"\n}\n\n// 방법 2 (standard analyer의 구성을 직접 명시)\nGET /_analyze \n{\n  "text": "_________",\n  "char_filter": [],\n  "tokenizer": "standard",\n  "filter": ["lowercase"]\n}',
      enter: enter({ doc: { status: 'active', label: 'GET /_analyze', sublabel: 'text' } }),
      events: [
        ev('1', 'doc', 'charfilter', 'request', 'char_filter: []', '_analyze 요청의 text가 캐릭터 필터 없이 지나간다', { charfilter: { status: 'active', sublabel: '[]' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'standard', 'standard 토크나이저가 text를 토큰으로 자른다', { tokenizer: { status: 'active', sublabel: 'standard' } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'lowercase', 'lowercase 필터가 토큰을 소문자로 바꿔 결과를 보여 준다', { tokenfilter: { status: 'active', sublabel: '["lowercase"]', items: [chip('r', '토큰 목록 확인', 'committed')] } }),
      ],
    },
    {
      id: 's8',
      title: '필터 없는 Custom Analyzer는 대문자를 그대로 저장한다',
      detail: [
        'Custom Analyzer는 인덱스를 만들 때 `settings`의 `analysis`에 정의하고, `mappings`에서 `name` 필드에 연결합니다. 예제의 `products_name_analyzer`는 `"filter": []`로 토큰 필터를 하나도 적용하지 않습니다.',
        '그래서 `Apple 2025 맥북 에어 13 M4 10코어`를 넣으면 `Apple`이 대문자 그대로 토큰이 됩니다.',
      ],
      code: 'PUT /products\n{\n  "settings": {\n    "analysis": {\n      "analyzer": {\n        "products_name_analyzer": {\n          "char_filter": [],\n          "tokenizer": "standard",\n          "filter": []\n        }\n      }\n    }\n  },\n  "mappings": {\n    "properties": {\n      "name": {\n        "type": "text",\n        "analyzer": "products_name_analyzer"\n      }\n    }\n  }\n}',
      enter: enter({ doc: { status: 'active', items: [chip('d1', 'Apple 2025 맥북 에어'), chip('d2', '13 M4 10코어')] }, ...std('[]') }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '도큐먼트 1', '도큐먼트 문자열이 products_name_analyzer에 들어간다', { charfilter: { status: 'active', sublabel: '[]' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'standard', 'standard 토크나이저가 문자열을 자른다', { tokenizer: { status: 'active', sublabel: 'standard', items: chips(['Apple', '2025', '맥북', '에어', '13', 'M4', '10코어']) } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'filter: []', '토큰 필터가 없어 토큰이 그대로 지나간다', { tokenfilter: { status: 'active', sublabel: '[]', items: [chip('a', 'Apple', 'warn')] } }),
        ev('4', 'tokenfilter', 'index', 'data', 'Apple', '대문자 Apple이 그대로 역인덱스에 저장된다', { index: { status: 'active', items: [chip('a', 'Apple → [1]', 'warn'), chip('b', '맥북 → [1]')] } }),
      ],
    },
    {
      id: 's9',
      title: '그래서 대문자로만 검색된다',
      detail: [
        '검색어도 같은 애널라이저로 나눕니다. 토큰 필터가 없으니 `apple`은 `apple` 그대로, `Apple`은 `Apple` 그대로 역인덱스에서 찾게 됩니다.',
        '글의 예제 주석처럼 `"filter": []`로 커스텀하게 적용하지 않았기 때문에 대문자로만 검색이 가능합니다.',
      ],
      code: 'GET /products/_search\n{\n  "query": {\n    "match": {\n      "name": "apple"\n    }\n  }\n}',
      enter: enter({ ...std('[]'), index: { items: [chip('a', 'Apple → [1]'), chip('b', '맥북 → [1]')] }, query: { status: 'active', sublabel: 'apple' } }),
      events: [
        ev('1', 'query', 'charfilter', 'request', 'apple', '검색어 apple이 같은 애널라이저에 들어간다', { charfilter: { status: 'active', sublabel: '[]' } }),
        ev('2', 'tokenfilter', 'index', 'request', 'apple', '토큰 apple로 역인덱스를 찾지만 Apple과 다르다', { index: { status: 'error', items: [chip('a', 'Apple → [1]', 'warn'), chip('b', '맥북 → [1]')] } }),
        ev('3', 'query', 'charfilter', 'request', 'Apple', '검색어 Apple이 같은 애널라이저에 들어간다', { query: { status: 'active', sublabel: 'Apple' }, index: { status: 'idle', items: [chip('a', 'Apple → [1]'), chip('b', '맥북 → [1]')] } }),
        ev('4', 'tokenfilter', 'index', 'request', 'Apple', '토큰 Apple이 역인덱스의 Apple과 일치한다', { index: { status: 'active', items: [chip('a', 'Apple → [1]', 'committed'), chip('b', '맥북 → [1]')] } }),
        ev('5', 'index', 'result', 'response', '도큐먼트 1', '대문자로 검색했을 때만 도큐먼트가 조회된다', { result: { status: 'active', items: [chip('d1', '도큐먼트 1', 'committed')] } }),
      ],
    },
    {
      id: 's10',
      title: 'standard 애널라이저는 색인과 검색 모두 소문자로 바꾼다',
      detail: [
        '도큐먼트를 생성할 때 애널라이저가 문자열을 토큰으로 분리해 역인덱스를 만들고, 검색을 할 때도 애널라이저가 검색어로 입력한 문자열을 토큰으로 분리해 검색합니다.',
        'standard 애널라이저는 캐릭터 필터는 적용하지 않고, standard 토크나이저와 lowercase 토큰 필터를 거칩니다. 이 때문에 `Apple`이라고 검색어를 입력하더라도 `lowercase token filter`에 의해 `apple`로 바뀐 채로 검색을 하게 되어 도큐먼트가 조회됩니다.',
      ],
      enter: enter({ doc: { status: 'active', items: [chip('d', 'Apple 2025 맥북 에어 …')] }, ...std('lowercase') }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', 'Apple 2025 …', '도큐먼트 문자열이 애널라이저에 들어간다', { charfilter: { status: 'active', sublabel: '적용 안 함' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'standard', 'standard 토크나이저가 문자열을 자른다', { tokenizer: { status: 'active', sublabel: 'standard', items: chips(['Apple', '2025', '맥북', '에어']) } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'lowercase', 'lowercase 필터가 Apple을 apple로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'lowercase', items: chips(['apple', '2025', '맥북', '에어'], 'default', { apple: 'new' }) } }),
        ev('4', 'tokenfilter', 'index', 'data', 'apple', '토큰 apple이 역인덱스에 저장된다', { index: { status: 'active', items: [chip('a', 'apple', 'committed'), chip('b', '2025'), chip('c', '맥북'), chip('d', '에어')] } }),
        ev('5', 'query', 'charfilter', 'request', 'Apple', '검색어 Apple도 같은 애널라이저에 들어간다', { query: { status: 'active', sublabel: 'Apple' }, tokenizer: { status: 'idle', sublabel: 'standard', items: [] } }),
        ev('6', 'tokenfilter', 'index', 'request', 'apple', 'lowercase 필터를 거친 apple이 역인덱스의 apple과 일치한다', { tokenfilter: { status: 'active', sublabel: 'lowercase', items: [chip('q', 'apple', 'new')] } }),
        ev('7', 'index', 'result', 'response', '도큐먼트', 'Apple로 검색했는데도 도큐먼트가 조회된다', { result: { status: 'active', items: [chip('d', '도큐먼트 조회', 'committed')] } }),
      ],
    },
    {
      id: 's11',
      title: 'html_strip으로 HTML 태그를 지우고 색인한다',
      detail: [
        'HTML 태그가 포함된 데이터를 검색에 사용할 때는 character filter로 `html_strip`을 적용합니다. 예제의 `boards_content_analyzer`는 `html_strip`, `standard` 토크나이저, `lowercase` 필터로 이루어집니다.',
        '`<h1>Running cats, jumping quickly — over the lazy dogs!</h1>`를 넣으면 캐릭터 필터가 태그를 먼저 지우고, 나머지 문자열이 소문자 토큰이 되어 저장됩니다. 예제는 이 데이터를 넣은 뒤 `running`과 `h1`으로 검색해 봅니다.',
      ],
      code: '"boards_content_analyzer": {\n  "char_filter": ["html_strip"],\n  "tokenizer": "standard",\n  "filter": ["lowercase"]\n}',
      enter: enter({
        doc: { status: 'active', items: [chip('h1', '<h1>Running cats,'), chip('h2', 'jumping quickly —'), chip('h3', 'over the lazy dogs!</h1>')] },
        charfilter: { sublabel: 'html_strip' }, tokenizer: { sublabel: 'standard' }, tokenfilter: { sublabel: 'lowercase' },
      }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '<h1>…</h1>', 'HTML 태그가 든 content가 캐릭터 필터에 들어간다', { charfilter: { status: 'active', sublabel: 'html_strip', items: [chip('x', '<h1> </h1> 제거', 'expired')] } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'Running cats, …', '태그가 빠진 문자열을 standard 토크나이저가 자른다', { tokenizer: { status: 'active', sublabel: 'standard', items: [chip('r', 'Running'), chip('c', 'cats'), chip('j', 'jumping'), chip('etc', '…')] } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'lowercase', 'lowercase 필터가 Running을 running으로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'lowercase', items: [chip('r', 'running', 'new'), chip('c', 'cats'), chip('j', 'jumping'), chip('etc', '…')] } }),
        ev('4', 'tokenfilter', 'index', 'data', 'running …', '토큰이 역인덱스에 저장된다', { index: { status: 'active', items: [chip('r', 'running', 'committed'), chip('c', 'cats'), chip('etc', '…')] } }),
        ev('5', 'query', 'charfilter', 'request', 'running', '검색어 running으로 같은 필드를 검색한다', { query: { status: 'active', sublabel: 'running' } }),
      ],
    },
    {
      id: 's12',
      title: 'stop 필터는 검색 대상에 따라 넣거나 뺀다',
      detail: [
        'stop 필터는 의미 없는 불용어를 제거합니다. 불용어(a, the, are, is 등)를 활용해 검색할 일이 없는 데이터라면, 역인덱스의 효율성을 위해 token filter로 `stop`을 활용하는 것이 좋습니다.',
        '반대로 노래 제목(예: 비틀즈의 Let It Be)처럼 불용어를 포함해서 검색하는 것이 중요할 때는 token filter로 `stop`을 적용하지 않아야 합니다.',
      ],
      code: '"filter": ["lowercase", "stop"]',
      enter: enter({ ...std('lowercase, stop'), tokenizer: { sublabel: 'standard', items: chips(FOX) } }),
      events: [
        ev('1', 'tokenizer', 'tokenfilter', 'data', '토큰 7개', 'standard 토크나이저가 자른 토큰이 lowercase와 stop 필터로 넘어간다', { tokenfilter: { status: 'active', sublabel: 'lowercase, stop', items: chips(FOX_LOWER, 'default', { the: 'expired', over: 'expired' }) } }),
        ev('2', 'tokenfilter', 'tokenfilter', 'control', '불용어 제거', 'stop 필터가 the와 over를 제거한다', { tokenfilter: { status: 'active', sublabel: 'lowercase, stop', items: chips(FOX_STOP) } }),
        ev('3', 'tokenfilter', 'index', 'data', 'brown · foxes · jumped · roof', '불용어가 빠진 토큰만 역인덱스에 저장되어 효율적이다', { index: { status: 'active', items: chips(FOX_STOP, 'committed') } }),
        ev('4', 'query', 'query', 'error', 'Let It Be', '불용어를 포함해 검색해야 하는 노래 제목이라면 stop을 적용하지 않는다', { query: { status: 'error', sublabel: 'Let It Be', items: [chip('w', 'stop 적용 안 함', 'warn')] } }),
      ],
    },
    {
      id: 's13',
      title: 'stemmer를 넣으면 단어 형태와 상관없이 검색된다',
      detail: [
        'token filter에 `stemmer`를 추가하면 단어의 형태(-ed, -ing, -s 등)와 상관없이 검색할 수 있습니다. 색인할 때와 검색할 때 모두 `stemmer`를 거칩니다.',
        '이 때문에 `jumped`라고 검색어를 입력하더라도 `stemmer`에 의해 `jump`로 바뀐 채로 검색을 하게 됩니다. 그래서 `jumped`라고 검색했는데도 도큐먼트가 조회됩니다.',
      ],
      code: '"filter": ["lowercase", "stemmer"]',
      enter: enter({ ...std('lowercase, stemmer'), index: { items: [chip('j', 'jump'), chip('f', 'fox')] } }),
      events: [
        ev('1', 'doc', 'charfilter', 'data', '도큐먼트', '도큐먼트의 단어도 stemmer를 거쳐 원래 형태로 저장된다', { index: { status: 'active', items: [chip('j', 'jump', 'committed'), chip('f', 'fox', 'committed')] } }),
        ev('2', 'query', 'charfilter', 'request', 'jumped', '검색어 jumped가 같은 애널라이저에 들어간다', { query: { status: 'active', sublabel: 'jumped' }, charfilter: { status: 'active', sublabel: '적용 안 함' } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'jumped', 'stemmer 필터가 jumped를 jump로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'lowercase, stemmer', items: [chip('q', 'jumped → jump', 'new')] } }),
        ev('4', 'tokenfilter', 'index', 'request', 'jump', '토큰 jump가 역인덱스의 jump와 일치한다', { index: { status: 'active', items: [chip('j', 'jump', 'committed'), chip('f', 'fox')] } }),
        ev('5', 'index', 'result', 'response', '도큐먼트', 'jumped로 검색했는데도 도큐먼트가 조회된다', { result: { status: 'active', items: [chip('d', '도큐먼트 조회', 'committed')] } }),
      ],
    },
    {
      id: 's14',
      title: 'Nori Analyzer로 한글의 조사를 걸러 낸다',
      detail: [
        '한글은 Nori Analyzer를 사용하면 조사 등을 걸러 내고 토큰으로 나눌 수 있습니다. 구성을 직접 명시하면 `nori_tokenizer`와 `nori_part_of_speech`, `nori_readingform`, `lowercase` 필터입니다.',
        '`nori_part_of_speech`는 의미 없는 조사(`을`, `의` 등), 접속사 등을 제거하고, `nori_readingform`은 한자를 한글로 바꿔서 토큰으로 저장합니다.',
      ],
      code: 'GET /_analyze\n{\n  "text": "백화점에서 쇼핑을 하다가 친구를 만났다.",\n  "char_filter": [], \n  "tokenizer": "nori_tokenizer", \n  "filter": ["nori_part_of_speech", "nori_readingform", "lowercase"]\n}',
      enter: enter({ doc: { status: 'active', label: 'GET /_analyze', items: [chip('s1', '백화점에서 쇼핑을'), chip('s2', '하다가 친구를 만났다.')] }, charfilter: { sublabel: '[]' }, tokenizer: { sublabel: 'nori_tokenizer' }, tokenfilter: { sublabel: 'nori 필터 + lowercase' } }),
      events: [
        ev('1', 'doc', 'charfilter', 'request', '한글 문장', '한글 문장이 캐릭터 필터 없이 지나간다', { charfilter: { status: 'active', sublabel: '[]' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'nori_tokenizer', 'nori_tokenizer가 한글 문장을 토큰으로 나눈다', { tokenizer: { status: 'active', sublabel: 'nori_tokenizer' } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'nori_part_of_speech', 'nori_part_of_speech가 의미 없는 조사와 접속사를 제거한다', { tokenfilter: { status: 'active', sublabel: 'nori 필터 + lowercase', items: [chip('pos', '조사(을, 의 등) 제거', 'expired')] } }),
        ev('4', 'tokenfilter', 'tokenfilter', 'control', 'nori_readingform', 'nori_readingform이 한자를 한글로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'nori 필터 + lowercase', items: [chip('pos', '조사(을, 의 등) 제거', 'expired'), chip('rf', '한자 → 한글', 'new')] } }),
      ],
    },
    {
      id: 's15',
      title: '한글·영어가 섞인 글은 Nori 뒤에 stop·stemmer를 붙인다',
      detail: [
        'Nori 필터 뒤에 `stop`과 `stemmer`를 함께 쓰면 불용어가 제거되고 영단어가 기본 형태로 바뀝니다.',
        '필터는 적은 순서대로 적용되므로, 한글 조사를 거른 뒤 소문자로 바꾸고, 영어 불용어를 빼고, 영단어를 원래 형태로 바꿉니다.',
      ],
      code: 'GET /_analyze\n{\n  "text": "오늘 영어 책에서 \'It depends on the results.\'이라는 문구를 봤다.",\n  "char_filter": [], \n  "tokenizer": "nori_tokenizer", \n  "filter": ["nori_part_of_speech", "nori_readingform", "lowercase", "stop", "stemmer"]\n}',
      enter: enter({ doc: { status: 'active', label: 'GET /_analyze', items: [chip('s1', '오늘 영어 책에서'), chip('s2', "'It depends on the results.'"), chip('s3', '이라는 문구를 봤다.')] }, charfilter: { sublabel: '[]' }, tokenizer: { sublabel: 'nori_tokenizer' }, tokenfilter: { sublabel: 'nori → lowercase → stop → stemmer' } }),
      events: [
        ev('1', 'doc', 'charfilter', 'request', '한글 + 영어', '한글과 영어가 섞인 문장이 애널라이저에 들어간다', { charfilter: { status: 'active', sublabel: '[]' } }),
        ev('2', 'charfilter', 'tokenizer', 'data', 'nori_tokenizer', 'nori_tokenizer가 문장을 토큰으로 나눈다', { tokenizer: { status: 'active', sublabel: 'nori_tokenizer' } }),
        ev('3', 'tokenizer', 'tokenfilter', 'data', 'nori 필터', 'Nori 필터가 조사를 거르고 한자를 한글로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'nori → lowercase → stop → stemmer', items: [chip('n', 'nori 필터', 'committed')] } }),
        ev('4', 'tokenfilter', 'tokenfilter', 'control', 'stop · stemmer', 'stop이 불용어를 지우고 stemmer가 영단어를 기본 형태로 바꾼다', { tokenfilter: { status: 'active', sublabel: 'nori → lowercase → stop → stemmer', items: [chip('n', 'nori 필터', 'committed'), chip('st', '불용어 제거', 'expired'), chip('sm', '영단어 기본 형태', 'new')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '애널라이저는 문자열을 토큰으로 변환하는 장치이고, 토큰마다 그 토큰을 가진 도큐먼트 id가 역인덱스에 저장됩니다.',
      '캐릭터 필터(`html_strip`) → 토크나이저(standard) → 토큰 필터(lowercase·stop·stemmer) 순서로 처리되며, 필터는 `filter` 배열에 적은 순서대로 적용됩니다.',
      '색인할 때와 검색할 때 같은 애널라이저를 거치므로 `Apple`은 `apple`로, `jumped`는 `jump`로 바뀌어 조회됩니다.',
      '`stop`은 불용어로 검색할 일이 없을 때만 넣고, 한글은 `nori_tokenizer`와 `nori_part_of_speech`, `nori_readingform` 필터로 조사를 걸러 냅니다.',
    ],
  },
}

export default lesson
