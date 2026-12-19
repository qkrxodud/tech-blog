// 1편 ElasticSearch를 도입하게 된 이유 — 사실은 content/es-intro/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['user', 'mysql', 'source', 'analyzer', 'dict', 'fst', 'posting', 'docs'] as const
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

const lesson: Lesson = {
  id: 'es-intro',
  category: 'elasticsearch',
  order: 1,
  title: 'ElasticSearch를 도입하게 된 이유',
  subtitle: 'MySQL의 LIKE 검색이 풀스캔이 되는 이유와, 역인덱스·색인 시점 분석·FST로 ElasticSearch 검색이 빠른 이유를 따라갑니다.',
  nodes: [
    { id: 'user', label: '검색 요청', kind: 'client', x: 140, y: 300, sublabel: 'kafka & spring' },
    { id: 'mysql', label: 'MySQL', kind: 'db', x: 420, y: 110, w: 200, sublabel: 'content 열 · B-tree index' },
    { id: 'source', label: '원문 문장', kind: 'file', x: 140, y: 500, w: 240, sublabel: '저장할 데이터' },
    { id: 'analyzer', label: 'Analyzer', kind: 'code', x: 420, y: 500, w: 200, sublabel: '색인 시점 분석' },
    { id: 'dict', label: 'Term Dictionary', kind: 'index', x: 620, y: 300, w: 190, sublabel: '사전순 정렬' },
    { id: 'fst', label: 'FST', kind: 'memory', x: 860, y: 500, sublabel: '힙에 올린 색인 페이지' },
    { id: 'posting', label: 'Posting List', kind: 'index', x: 860, y: 300, w: 190, sublabel: '단어를 가진 문서 번호' },
    { id: 'docs', label: '문서', kind: 'index', x: 860, y: 110, sublabel: '검색 결과' },
  ],
  edges: [
    { id: 'user-mysql', from: 'user', to: 'mysql' },
    { id: 'user-dict', from: 'user', to: 'dict' },
    { id: 'source-analyzer', from: 'source', to: 'analyzer' },
    { id: 'analyzer-dict', from: 'analyzer', to: 'dict' },
    { id: 'dict-posting', from: 'dict', to: 'posting' },
    { id: 'posting-docs', from: 'posting', to: 'docs' },
    { id: 'fst-dict', from: 'fst', to: 'dict', dashed: true },
  ],
  intro: {
    problem: '대량 거래 데이터에서 여러 조건을 조합해 이상 건을 찾아내야 하는데, 데이터 조건이 너무 많고 다양해 RDBMS의 Index로는 한계가 있었습니다.',
    why: [
      'RDB는 문서 → 내용 방향으로 데이터를 찾지만, 역인덱스는 단어 → 그 단어를 가진 문서 방향으로 조회합니다. 여러 단어를 검색하면 각 단어의 Posting List에 함께 들어 있는 문서만 고르면 됩니다.',
      '문장을 단어 목록으로 바꾸는 분석은 검색할 때가 아니라 저장할 때 미리 해 둡니다. 사전순으로 정렬된 term은 FST로 접두사를 공유해 메모리에 올릴 수 있어, 디스크 seek 없이 오프셋을 얻습니다.',
    ],
    goals: [
      '`LIKE` 검색이 모든 행을 확인하는 풀스캔',
      '단어 → 문서 방향의 역인덱스 조회와 Posting List 교집합',
      'character filter → tokenizer → token filter로 이어지는 색인 시점 분석',
      '사전순 정렬과 FST 덕분에 힙에서 오프셋을 얻는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'MySQL의 LIKE 검색은 모든 행을 확인한다',
      detail: [
        'MySQL 기준으로 kafka가 들어간 데이터를 찾으면 `WHERE content LIKE \'%kafka%\'`와 같은 형태가 됩니다. 이 경우 B-tree index를 사용하지 못하여 풀스캔이 발생합니다.',
        'MySQL은 kafka가 어느 행에 있는지 미리 알 수 없어 모든 행의 content를 확인해야 합니다.',
      ],
      code: "SELECT * FROM ... WHERE content LIKE '%kafka%'",
      enter: enter({ user: { status: 'active', sublabel: 'kafka 검색' } }),
      events: [
        ev('1', 'user', 'mysql', 'request', "LIKE '%kafka%'", '검색 요청이 MySQL에 LIKE 조건으로 kafka를 찾는다'),
        ev('2', 'mysql', 'mysql', 'error', 'B-tree index 못 씀', 'MySQL이 앞에 %가 붙은 조건이라 B-tree index를 쓰지 못한다', { mysql: { status: 'error', items: [chip('scan', '풀스캔', 'warn')] } }),
        ev('3', 'mysql', 'mysql', 'control', '모든 행의 content 확인', 'MySQL이 모든 행의 content를 순서대로 확인한다', { mysql: { status: 'error', items: [chip('scan', '풀스캔', 'warn'), chip('rows', '모든 행 확인', 'warn')] } }),
      ],
    },
    {
      id: 's2',
      title: '역인덱스는 단어에서 문서로 찾는다',
      detail: [
        'RDB는 문서 → 내용 방향으로 데이터를 찾지만, 역인덱스는 단어 → 그 단어를 가진 문서 방향으로 조회합니다.',
        '단어(Term Dictionary)마다 그 단어를 가진 문서 번호 목록(Posting List)이 연결되어 있습니다.',
      ],
      code: 'Term Dictionary        Posting List\n"kafka"        →  [1, 5, 8, 13, 21, ...]\n"spring"       →  [3, 5, 8, 40, ...]\n"redis"        →  [2, 8, 19, ...]',
      enter: enter({
        dict: { items: [chip('k', 'kafka'), chip('s', 'spring'), chip('r', 'redis')] },
      }),
      events: [
        ev('1', 'user', 'dict', 'request', 'kafka', '검색 요청이 Term Dictionary에서 kafka를 찾는다', { dict: { status: 'active', items: [chip('k', 'kafka', 'new'), chip('s', 'spring'), chip('r', 'redis')] } }),
        ev('2', 'dict', 'posting', 'data', 'kafka의 목록', 'Term Dictionary가 kafka에 연결된 Posting List를 가리킨다', { posting: { status: 'active', items: [chip('pk', 'kafka → 1, 5, 8, 13, 21', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: 'kafka & spring은 두 목록에 함께 있는 문서만 고른다',
      detail: [
        'kafka & spring을 검색하면 두 단어의 Posting List에 모두 들어 있는 5번 같은 문서를 바로 노출해 주기 때문에 매우 빠르고, 속도 또한 O(1)에 가깝습니다.',
        '역인덱스는 kafka와 spring의 Posting List를 바로 꺼내, 두 목록에 함께 들어 있는 문서만 고르면 됩니다.',
      ],
      enter: enter({
        user: { status: 'active', sublabel: 'kafka & spring' },
        dict: { items: [chip('k', 'kafka'), chip('s', 'spring'), chip('r', 'redis')] },
      }),
      events: [
        ev('1', 'user', 'dict', 'request', 'kafka & spring', '검색 요청이 kafka와 spring 두 단어를 찾는다', { dict: { status: 'active', items: [chip('k', 'kafka', 'new'), chip('s', 'spring', 'new'), chip('r', 'redis')] } }),
        ev('2', 'dict', 'posting', 'data', '두 Posting List', 'Term Dictionary가 두 단어의 Posting List를 꺼낸다', { posting: { status: 'active', items: [chip('pk', 'kafka → 1, 5, 8, 13, 21'), chip('ps', 'spring → 3, 5, 8, 40')] } }),
        ev('3', 'posting', 'docs', 'response', '함께 있는 문서', 'Posting List가 두 목록에 함께 들어 있는 5번 같은 문서를 고른다', { docs: { status: 'active', items: [chip('d5', '문서 5', 'committed'), chip('d8', '문서 8', 'committed')] } }),
      ],
    },
    {
      id: 's4',
      title: '분석은 저장할 때 미리 해 둔다',
      detail: [
        '분석은 검색할 때가 아니라 데이터를 저장할 때 "미리 해두는 것"입니다. 문장 하나는 character filter, tokenizer, token filter 순서를 거쳐 단어 목록으로 바뀝니다.',
        '첫 단계인 character filter는 HTML 제거 등을 맡습니다.',
      ],
      enter: enter({ source: { status: 'active', items: [chip('src1', 'Kafka를 사용한'), chip('src2', 'Spring Boot 애플리케이션')] } }),
      events: [
        ev('1', 'source', 'analyzer', 'data', '원문 저장', '원문 문장이 저장되며 Analyzer로 들어간다', { analyzer: { status: 'active', items: [chip('cf', 'character filter', 'new')] } }),
        ev('2', 'analyzer', 'analyzer', 'control', 'character filter', 'character filter가 HTML 제거 등을 한다'),
      ],
    },
    {
      id: 's5',
      title: 'tokenizer와 token filter를 거쳐 term이 된다',
      detail: [
        'tokenizer는 형태소 분석 / standard / nori 등으로 문장을 나누고, token filter는 소문자화, 불용어 제거, 어간 추출, 동의어를 처리합니다.',
        '그 결과 문장은 `[kafka, 사용, spring, boot, 애플리케이션]` 같은 단어 목록이 되어 저장됩니다.',
      ],
      code: '"Kafka를 사용한 Spring Boot 애플리케이션"\n  → character filter (HTML 제거 등)\n  → tokenizer (형태소 분석 / standard / nori 등)\n  → token filter (소문자화, 불용어 제거, 어간 추출, 동의어)\n  → [kafka, 사용, spring, boot, 애플리케이션]',
      enter: enter({ analyzer: { status: 'active', items: [chip('cf', 'character filter', 'committed')] } }),
      events: [
        ev('1', 'analyzer', 'analyzer', 'control', 'tokenizer', 'tokenizer가 문장을 단어로 나눈다', { analyzer: { status: 'active', items: [chip('cf', 'character filter', 'committed'), chip('tk', 'tokenizer', 'new')] } }),
        ev('2', 'analyzer', 'analyzer', 'control', 'token filter', 'token filter가 소문자화·불용어 제거·어간 추출·동의어를 처리한다', { analyzer: { status: 'active', items: [chip('cf', 'character filter', 'committed'), chip('tk', 'tokenizer', 'committed'), chip('tf', 'token filter', 'new')] } }),
        ev('3', 'analyzer', 'dict', 'data', 'term 목록', 'Analyzer가 만든 term 목록이 Term Dictionary에 저장된다', { dict: { status: 'active', items: [chip('t1', 'kafka', 'new'), chip('t2', '사용', 'new'), chip('t3', 'spring', 'new'), chip('t4', 'boot', 'new'), chip('t5', '애플리케이션', 'new')] } }),
      ],
    },
    {
      id: 's6',
      title: '대소문자·어미·동의어는 색인 시점에 끝난다',
      detail: [
        '대소문자 무시, 어미 변형("running" → "run"), 동의어("노트북" = "랩탑") 처리를 검색 시점이 아닌 **색인 시점에 모두 완료합니다.**',
      ],
      enter: enter({ dict: { items: [chip('t1', 'kafka'), chip('t3', 'spring'), chip('t4', 'boot')] } }),
      events: [
        ev('1', 'source', 'analyzer', 'data', 'running · 노트북', '원문의 running과 노트북이 Analyzer로 들어간다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'dict', 'data', 'run · 랩탑', 'Analyzer가 어미를 바꾸고 동의어를 묶은 term을 저장한다', { dict: { status: 'active', items: [chip('t1', 'kafka'), chip('t3', 'spring'), chip('t4', 'boot'), chip('run', 'run', 'new'), chip('nb', '노트북 = 랩탑', 'new')] } }),
      ],
    },
    {
      id: 's7',
      title: '사전순 정렬이라 중간부터 보고 건너뛴다',
      detail: [
        'Term dictionary 탐색은 O(log n) 이하입니다. term들이 사전순으로 정렬되어 있고, Lucene은 여기에 FST(Finite State Transducer)를 사용합니다.',
        '"고양이"를 찾을 때 처음부터 하나씩 확인하지 않고, 중간을 먼저 확인해 "나"로 시작하는 단어가 나오면 뒤쪽은 확인하지 않고 앞쪽만 찾습니다. 정렬되어 있지 않으면 이런 판단을 할 수 없어 모든 단어를 확인해야 합니다.',
      ],
      enter: enter({ dict: { items: [chip('a', '가'), chip('b', '강아지'), chip('c', '고양이'), chip('d', '나무')] } }),
      events: [
        ev('1', 'user', 'dict', 'request', '고양이', '검색 요청이 Term Dictionary에서 고양이를 찾는다'),
        ev('2', 'dict', 'dict', 'control', '중간의 나무 확인', 'Term Dictionary가 중간의 나무를 보고 뒤쪽을 건너뛴다', { dict: { status: 'active', items: [chip('a', '가'), chip('b', '강아지'), chip('c', '고양이'), chip('d', '나무', 'expired')] } }),
        ev('3', 'dict', 'dict', 'control', '앞쪽에서 찾음', 'Term Dictionary가 앞쪽에서 고양이를 찾는다', { dict: { status: 'active', items: [chip('a', '가'), chip('b', '강아지'), chip('c', '고양이', 'committed'), chip('d', '나무', 'expired')] } }),
      ],
    },
    {
      id: 's8',
      title: 'FST는 공통 접두사를 한 번만 저장한다',
      detail: [
        'FST는 공통 접두사를 공유하는 상태 기계입니다. 사전으로 치면 두꺼운 본문과 별도로 맨 뒤에 붙은 얇은 색인 페이지를 만드는 것과 같고, 단순한 목록이 아니라 압축되어 있습니다.',
        '`강아지`, `강물`, `강당` 세 단어를 저장할 때 `강`을 세 번 쓰지 않고, 한 번만 저장한 뒤 세 단어가 함께 사용합니다.',
      ],
      enter: enter({ dict: { items: [chip('w1', '강아지'), chip('w2', '강물'), chip('w3', '강당')] } }),
      events: [
        ev('1', 'dict', 'fst', 'data', '강아지 · 강물 · 강당', 'Term Dictionary의 세 단어를 FST로 저장한다', { fst: { status: 'active', items: [chip('p', '강 (한 번)', 'new')] } }),
        ev('2', 'fst', 'fst', 'control', '접두사 공유', 'FST가 강을 한 번만 두고 아지·물·당만 갈라 둔다', { fst: { status: 'active', items: [chip('p', '강 (한 번)', 'committed'), chip('s1', '아지'), chip('s2', '물'), chip('s3', '당')] } }),
      ],
    },
    {
      id: 's9',
      title: '힙에 올린 FST로 디스크 seek 없이 오프셋을 얻는다',
      detail: [
        '압축 덕분에 색인 페이지가 아주 얇아졌으므로 메모리 사용량이 작아 힙에 올려 둘 수 있습니다.',
        'term들이 사전순 정렬 → FST로 접두사 공유 → **메모리에 올릴 수 있음** → 디스크 seek 없이 오프셋 획득으로 이어집니다.',
      ],
      enter: enter({ fst: { status: 'running', items: [chip('heap', '힙에 있음', 'cached')] } }),
      events: [
        ev('1', 'user', 'dict', 'request', 'kafka', '검색 요청이 Term Dictionary에서 kafka를 찾는다', { dict: { status: 'active' } }),
        ev('2', 'dict', 'fst', 'request', '오프셋 묻기', 'Term Dictionary가 힙에 있는 FST에서 term의 오프셋을 찾는다', { fst: { status: 'active', items: [chip('heap', '힙에 있음', 'cached'), chip('off', '오프셋', 'new')] } }),
        ev('3', 'fst', 'posting', 'response', '디스크 seek 없음', 'FST가 디스크 seek 없이 얻은 오프셋으로 Posting List를 가리킨다', { posting: { status: 'active', items: [chip('pk', 'kafka의 목록', 'new')] } }),
        ev('4', 'posting', 'docs', 'response', '문서 번호', 'Posting List가 kafka를 가진 문서를 돌려준다', { docs: { status: 'active', items: [chip('d', '문서 1, 5, 8', 'committed')] } }),
      ],
    },
  ],
  summary: {
    points: [
      'MySQL의 `LIKE \'%kafka%\'`는 B-tree index를 쓰지 못해 풀스캔이 됩니다.',
      '역인덱스는 단어 → 문서 방향으로 조회하고, 여러 단어는 Posting List에 함께 들어 있는 문서만 고릅니다.',
      '분석(character filter → tokenizer → token filter)은 검색 시점이 아니라 색인 시점에 끝납니다.',
      'term은 사전순으로 정렬되고 FST로 접두사를 공유해 힙에 올라가므로, 디스크 seek 없이 오프셋을 얻습니다.',
    ],
  },
}

export default lesson
