// 3편 단어 검색은 어떻게 동작할까 — 역인덱스 — 사실은 content/es-inverted-index/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'mysql', 'docs', 'inv', 'buffer', 'analyzer', 'seg0', 'seg1'] as const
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

const DOCS = [chip('d1', '1: Apple 2025 맥북 에어 …'), chip('d2', '2: Apple 2024 에어팟 4세대'), chip('d3', '3: Apple 2024 아이패드 …')]
const INV = [chip('apple', 'Apple → [1, 2, 3]'), chip('y24', '2024 → [2, 3]'), chip('y25', '2025 → [1]'), chip('ipad', '아이패드 → [3]'), chip('etc', '맥북 · 에어팟 · mini …')]

const lesson: Lesson = {
  id: 'es-inverted-index',
  category: 'elasticsearch',
  order: 3,
  title: '단어 검색은 어떻게 동작할까 — 역인덱스',
  subtitle: '도큐먼트를 단어로 잘라 역인덱스에 모으고 Score 순으로 찾는 흐름과, 그 대가로 치르는 쓰기·갱신·스키마 변경 비용을 따라갑니다.',
  nodes: [
    { id: 'client', label: '검색 요청', kind: 'client', x: 140, y: 110, w: 190 },
    { id: 'mysql', label: 'MySQL', kind: 'db', x: 400, y: 110, sublabel: 'B-Tree 인덱스' },
    { id: 'docs', label: '도큐먼트', kind: 'file', x: 140, y: 300, w: 260, sublabel: 'products' },
    { id: 'inv', label: '역인덱스', kind: 'index', x: 520, y: 300, w: 240, sublabel: 'name 필드 · 토큰 → 도큐먼트' },
    { id: 'buffer', label: '메모리 버퍼', kind: 'memory', x: 860, y: 300, w: 180 },
    { id: 'analyzer', label: '분석기', kind: 'code', x: 300, y: 490, w: 360, sublabel: '단어 단위로 자르기' },
    { id: 'seg0', label: '세그먼트 _0', kind: 'storage', x: 620, y: 490, sublabel: '기존 문서' },
    { id: 'seg1', label: '세그먼트 _1', kind: 'storage', x: 860, y: 490, w: 250, sublabel: '새로 만드는 쪽' },
  ],
  edges: [
    { id: 'client-mysql', from: 'client', to: 'mysql' },
    { id: 'client-inv', from: 'client', to: 'inv' },
    { id: 'client-docs', from: 'client', to: 'docs' },
    { id: 'docs-analyzer', from: 'docs', to: 'analyzer' },
    { id: 'analyzer-inv', from: 'analyzer', to: 'inv' },
    { id: 'inv-buffer', from: 'inv', to: 'buffer' },
    { id: 'buffer-seg1', from: 'buffer', to: 'seg1' },
    { id: 'inv-seg1', from: 'inv', to: 'seg1' },
    { id: 'inv-seg0', from: 'inv', to: 'seg0', dashed: true },
  ],
  intro: {
    problem: '저희는 물건을 검색할 때 단어의 순서를 정확하게 기억하지 않습니다. MySQL에서 정확히 일치하는 단어가 없으면 `맥북 14 에어`처럼 순서가 다른 검색은 실패하게 됩니다.',
    why: [
      '역인덱스는 필드 값을 단어마다 쪼개 찾기 쉽게 미리 정리해 놓은 목록입니다. 검색할 때는 문서를 하나씩 읽지 않고 이 목록에서 토큰을 찾기만 하면 되고, 일치하는 단어가 많은 도큐먼트를 우선적으로 조회합니다.',
      '대신 MySQL의 B-Tree 인덱스와 비교하면 쓰기 증폭, UPDATE/DELETE 비용, 스키마 변경의 어려움이라는 비용을 감수합니다.',
    ],
    goals: [
      '도큐먼트를 단어 단위로 잘라 역인덱스로 저장하는 순서',
      '검색어의 토큰마다 도큐먼트를 모아 Score 순으로 조회하는 흐름',
      'INSERT 1건이 term 200개의 posting list 갱신으로 이어지는 쓰기 증폭과 1초 배치',
      '필드 하나 수정이 새 세그먼트 재색인과 삭제 비트로 이어지는 흐름',
      '분석기가 색인 시점에 굳어 스키마 변경에 전체 reindex가 필요한 이유',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'MySQL은 정확히 일치하는 단어가 없으면 실패한다',
      detail: [
        '맥북을 검색할 때도 `맥북 14 에어`, `맥북 에어 14`, `맥북 에어 14 M4`처럼 다양한 형태로 검색을 진행합니다.',
        '이를 MySQL에서 아래와 같이 검색한다면, 정확히 일치하는 단어가 없을 때 검색에 실패하게 됩니다.',
      ],
      code: 'SELECT * FROM products WHERE name = "%맥북 14 에어%";',
      enter: enter({ client: { status: 'active', items: [chip('q', '맥북 14 에어')] } }),
      events: [
        ev('1', 'client', 'mysql', 'request', '맥북 14 에어', '검색 요청이 MySQL에 맥북 14 에어로 검색한다', { mysql: { status: 'active' } }),
        ev('2', 'mysql', 'mysql', 'error', '일치하는 단어 없음', 'MySQL이 정확히 일치하는 단어가 없어 검색에 실패한다', { mysql: { status: 'error', items: [chip('f', '검색 실패', 'warn')] } }),
      ],
    },
    {
      id: 's2',
      title: '도큐먼트 3개를 저장한다',
      detail: [
        '역인덱스는 필드 값을 단어마다 쪼개 찾기 쉽게 미리 정리해 놓은 목록입니다.',
        '아래와 같은 3개의 도큐먼트를 Elasticsearch에 저장한다고 가정합니다.',
      ],
      code: 'POST /products/_create/1\n{\n  "name": "Apple 2025 맥북 에어 13 M4 10코어"\n}\n\nPOST /products/_create/2\n{\n  "name": "Apple 2024 에어팟 4세대"\n}\n\nPOST /products/_create/3\n{\n  "name": "Apple 2024 아이패드 mini A17 Pro"\n}',
      enter: enter(),
      events: [
        ev('1', 'client', 'docs', 'command', 'POST /products/_create', '요청이 products에 도큐먼트 3개를 저장한다', { docs: { status: 'active', items: DOCS.map((c) => ({ ...c, tone: 'new' as const })) } }),
      ],
    },
    {
      id: 's3',
      title: '단어 단위로 자른다',
      detail: [
        '내부적으로는 먼저 name 값을 단어 단위로 자릅니다.',
      ],
      code: '"name": "Apple 2025 맥북 에어 13 M4 10코어"\n→ [Apple, 2025, 맥북, 에어, 13, M4, 10코어]\n\n"name": "Apple 2024 에어팟 4세대"\n→ [Apple, 2024, 에어팟, 4세대]\n\n"name": "Apple 2024 아이패드 mini A17 Pro"\n→ [Apple, 2024, 아이패드, mini, A17, Pro]',
      enter: enter({ docs: { items: DOCS } }),
      events: [
        ev('1', 'docs', 'analyzer', 'data', 'name 값 3개', '도큐먼트의 name 값이 단어 단위로 잘리러 간다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'analyzer', 'control', '단어 단위로 자르기', '분석기가 name 값을 토큰 목록으로 자른다', { analyzer: { status: 'active', items: [chip('t1', '[Apple, 2025, 맥북, 에어, 13, M4, 10코어]', 'new'), chip('t2', '[Apple, 2024, 에어팟, 4세대]', 'new'), chip('t3', '[Apple, 2024, 아이패드, mini, A17, Pro]', 'new')] } }),
      ],
    },
    {
      id: 's4',
      title: '토큰마다 도큐먼트 번호를 모아 역인덱스로 저장한다',
      detail: [
        '자른 토큰을 기준으로 도큐먼트 번호를 모은 것이 products의 name 필드에 대한 역인덱스입니다.',
        '`Apple`과 `2024`처럼 여러 도큐먼트에 함께 나온 단어는 하나의 토큰 아래에 도큐먼트 번호가 모입니다.',
      ],
      code: '| 토큰 | 도큐먼트 |\n| Apple | [1, 2, 3] |\n| 2025 | [1] |\n| 맥북 | [1] |\n| 2024 | [2, 3] |\n| 에어팟 | [2] |\n| 아이패드 | [3] |\n| ... |',
      enter: enter({ docs: { items: DOCS } }),
      events: [
        ev('1', 'analyzer', 'inv', 'data', '토큰 목록', '분석기가 자른 토큰을 역인덱스로 보낸다', { inv: { status: 'active' } }),
        ev('2', 'inv', 'inv', 'control', '토큰별로 모으기', '역인덱스가 토큰마다 그 토큰을 가진 도큐먼트 번호를 모은다', { inv: { status: 'active', items: INV.map((c) => ({ ...c, tone: 'new' as const })) } }),
      ],
    },
    {
      id: 's5',
      title: '검색어의 토큰마다 역인덱스에서 도큐먼트를 찾는다',
      detail: [
        '`Apple 2024 아이패드`라고 검색하면 역인덱스를 활용해 일치하는 단어가 많은 도큐먼트를 우선적으로 조회합니다. 즉, Score가 높은 순으로 조회합니다.',
        'id가 3인 도큐먼트는 단어 3개, id가 2인 도큐먼트는 단어 2개, id가 1인 도큐먼트는 단어 1개가 일치합니다. 세 단어가 모두 일치한 3번 도큐먼트가 가장 먼저 조회되고, 2번과 1번 도큐먼트가 그 뒤를 잇습니다.',
      ],
      enter: enter({ client: { status: 'active', items: [chip('q', 'Apple 2024 아이패드')] }, inv: { items: INV } }),
      events: [
        ev('1', 'client', 'inv', 'request', 'Apple · 2024 · 아이패드', '검색 요청이 토큰마다 역인덱스에서 도큐먼트를 찾는다', { inv: { status: 'active', items: [chip('apple', 'Apple → [1, 2, 3]', 'new'), chip('y24', '2024 → [2, 3]', 'new'), INV[2], chip('ipad', '아이패드 → [3]', 'new'), INV[4]] } }),
        ev('2', 'inv', 'inv', 'control', '일치 개수 세기', '역인덱스에서 모은 도큐먼트마다 일치한 단어 수를 센다'),
        ev('3', 'inv', 'client', 'response', 'Score 높은 순', '역인덱스가 일치한 단어가 많은 순으로 도큐먼트를 돌려준다', { client: { status: 'active', items: [chip('r3', 'doc 3 · 3개 일치', 'committed'), chip('r2', 'doc 2 · 2개 일치'), chip('r1', 'doc 1 · 1개 일치')] } }),
      ],
    },
    {
      id: 's6',
      title: 'Score는 TF·IDF·필드 길이로 계산한다',
      detail: [
        '**Term Frequency (TF)** 는 문서 내에서 검색어가 얼마나 자주 등장하는지를 봅니다. 많이 등장할수록 점수가 높아집니다. **Inverse Document Frequency (IDF)** 는 검색어가 전체 문서 중 얼마나 희귀한지를 봅니다. 희귀할수록 점수가 높아지고, 흔한 단어일수록 점수가 낮아집니다.',
        '**Field Length Normalization** 은 문서(필드)가 짧을수록 점수를 높입니다. 검색어가 짧은 문서에서 등장하면 더 관련성이 높다고 판단하기 때문입니다.',
      ],
      note: '이러한 동작 구조는 데이터 타입이 `Text`일 경우에만 적용됩니다.',
      enter: enter({ inv: { items: INV }, client: { items: [chip('r3', 'doc 3'), chip('r2', 'doc 2'), chip('r1', 'doc 1')] } }),
      events: [
        ev('1', 'client', 'client', 'control', 'TF', '검색 결과의 점수가 문서 안 검색어 등장 횟수만큼 높아진다', { client: { status: 'active', items: [chip('r3', 'doc 3'), chip('r2', 'doc 2'), chip('r1', 'doc 1'), chip('tf', 'TF', 'new')] } }),
        ev('2', 'client', 'client', 'control', 'IDF', '검색 결과의 점수가 희귀한 검색어일수록 높아진다', { client: { status: 'active', items: [chip('r3', 'doc 3'), chip('r2', 'doc 2'), chip('r1', 'doc 1'), chip('tf', 'TF'), chip('idf', 'IDF', 'new')] } }),
        ev('3', 'client', 'client', 'control', 'Field Length', '검색 결과의 점수가 짧은 필드일수록 높아진다', { client: { status: 'active', items: [chip('r3', 'doc 3'), chip('r2', 'doc 2'), chip('r1', 'doc 1'), chip('tf', 'TF'), chip('idf', 'IDF'), chip('fl', 'Field Length', 'new')] } }),
      ],
    },
    {
      id: 's7',
      title: 'B-Tree는 INSERT 1건에 인덱스 개수만큼만 갱신한다',
      detail: [
        '역인덱스는 검색을 빠르게 해 주는 대신 MySQL의 B-Tree 인덱스와 비교했을 때 비용을 감수합니다. 첫 번째는 쓰기 증폭입니다.',
        'B-Tree는 문서 하나를 INSERT할 때 인덱스가 걸린 컬럼 개수만큼만 갱신합니다. 인덱스가 3개라면 트리 3개에 각각 1건씩 반영됩니다.',
      ],
      enter: enter(),
      events: [
        ev('1', 'client', 'mysql', 'command', 'INSERT 1건', '요청이 MySQL에 문서 1건을 INSERT한다', { mysql: { status: 'active' } }),
        ev('2', 'mysql', 'mysql', 'data', '인덱스 3개 갱신', 'MySQL이 B-Tree 3개에 각각 1건씩 반영한다', { mysql: { status: 'active', items: [chip('i1', '인덱스 1 · 1건', 'committed'), chip('i2', '인덱스 2 · 1건', 'committed'), chip('i3', '인덱스 3 · 1건', 'committed')] } }),
      ],
    },
    {
      id: 's8',
      title: '역인덱스는 INSERT 1건에 토큰 개수만큼 갱신한다',
      detail: [
        '역인덱스는 문서 하나에 **토큰 개수만큼** posting list를 갱신합니다. 500단어짜리 문서에서 중복을 제거한 뒤 200개의 고유 term이 나오면, 200개의 posting list에 doc id를 추가해야 합니다.',
        '여기에 색인 시점의 분석 비용(형태소 분석, 특히 nori 같은 분석기는 무겁습니다)까지 더해집니다. 읽기를 빠르게 하기 위해 쓰기 비용을 앞당겨 지불하는 구조입니다.',
      ],
      code: 'MySQL:  INSERT 1건 → 인덱스 3개 갱신\nES:     INSERT 1건 → term 200개 × (posting list + term frequency + position) 갱신',
      enter: enter({ mysql: { items: [chip('i', '인덱스 3개 갱신')] } }),
      events: [
        ev('1', 'client', 'docs', 'command', 'INSERT 1건', '요청이 500단어짜리 문서 1건을 INSERT한다', { docs: { status: 'active', items: [chip('w', '500단어 문서', 'new')] } }),
        ev('2', 'docs', 'analyzer', 'data', '형태소 분석', '문서가 분석기에서 형태소 분석을 거친다', { analyzer: { status: 'active', items: [chip('t', 'term 200개 (중복 제거 후)', 'new')] } }),
        ev('3', 'analyzer', 'inv', 'data', 'term 200개', '분석기가 term 200개의 posting list에 doc id를 추가한다', { inv: { status: 'active', items: [chip('p', 'posting list 200개', 'warn'), chip('tfp', '+ term frequency + position', 'warn')] } }),
      ],
    },
    {
      id: 's9',
      title: '메모리 버퍼에 모았다가 1초에 한 번 세그먼트로 만든다',
      detail: [
        '그래서 ES는 이 비용을 배치로 상쇄합니다. 메모리 버퍼에 모았다가 1초에 한 번 세그먼트로 만듭니다.',
        '대신 그 1초가 near real-time이라는 또 다른 대가가 됩니다.',
      ],
      enter: enter({ inv: { items: [chip('p', 'posting list 200개')] } }),
      events: [
        ev('1', 'inv', 'buffer', 'data', '색인할 문서', '색인할 문서가 메모리 버퍼에 모인다', { buffer: { status: 'active', items: [chip('b', '색인할 문서를 모아 둠', 'new')] } }),
        ev('2', 'buffer', 'seg1', 'data', '1초에 한 번', '메모리 버퍼가 1초에 한 번 세그먼트를 만든다', { seg1: { status: 'active', label: '세그먼트', sublabel: '1초에 한 번 만듦', items: [chip('s', '새 세그먼트', 'committed')] } }),
        ev('3', 'seg1', 'seg1', 'control', 'near real-time', '그 1초가 near real-time이라는 대가가 된다', { seg1: { status: 'active', label: '세그먼트', sublabel: '1초에 한 번 만듦', items: [chip('s', '새 세그먼트', 'committed'), chip('nrt', '1초 = near real-time', 'warn')] } }),
      ],
    },
    {
      id: 's10',
      title: '필드 하나만 바꿔도 문서 전체가 다시 색인된다',
      detail: [
        '두 번째 비용은 UPDATE/DELETE입니다. 역인덱스에서는 **필드 하나만 바꿔도 문서 전체가 다시 색인됩니다.** 200개의 term을 전부 다시 쓰게 되며, MySQL이 해당 컬럼의 인덱스 페이지만 갱신하는 것과 대비됩니다.',
        '여기서 term은 문서를 분석기에 통과시켜 분리된 단어를 말합니다. 카카오프렌즈 라이언 쿠션 문서 1건은 `[부드럽다, 극세사, 소재, 제작, 대형, 쿠션, 거실, 소파, 침대, 사용, 커버, 분리, 세탁, 가능, ...]`으로 분리되어 저장됩니다.',
      ],
      code: '{\n  "name": "카카오프렌즈 라이언 쿠션",\n  "description": "부드러운 극세사 소재로 제작된 대형 쿠션입니다. 거실 소파나 ... (200자)",\n  "stock": 100\n}',
      enter: enter({ seg0: { items: [chip('d0', 'doc 0')] } }),
      events: [
        ev('1', 'client', 'docs', 'command', 'UPDATE', '요청이 문서의 필드 하나를 바꾼다', { docs: { status: 'active', items: [chip('f', '필드 1개 변경', 'new')] } }),
        ev('2', 'docs', 'analyzer', 'data', '문서 전체', '문서 전체가 다시 분석기를 통과한다', { analyzer: { status: 'active', items: [chip('t', 'term 200개', 'warn')] } }),
        ev('3', 'analyzer', 'inv', 'data', 'term 200개', '분석기가 term 200개를 전부 다시 쓰러 보낸다', { inv: { status: 'active', items: [chip('rw', 'term 200개 다시 쓰기', 'warn')] } }),
      ],
    },
    {
      id: 's11',
      title: '새 세그먼트 _1에 쓰고 _0에는 삭제 비트만 세운다',
      detail: [
        '재색인할 때는 새 세그먼트 _1을 만들면서 term마다 posting list에 새 doc id를 추가하고, 각 term마다 term frequency, position 정보도 함께 기록합니다.',
        '기존 세그먼트 _0에서는 문서를 지우지 않고 .del 파일에 "doc 0번 죽음" 비트만 세웁니다. 실제 쓰기는 새 세그먼트 _1에서 term 200개만큼 일어납니다.',
      ],
      code: '새 세그먼트 _1 을 만들면서\n  ├─ "부드럽다" → posting list에 [새 doc id] 추가\n  ├─ "극세사"   → posting list에 [새 doc id] 추가\n  ├─ "소재"     → posting list에 [새 doc id] 추가\n  ├─ ... (이 문서의 term 200개)\n  └─ 각 term마다 term frequency, position 정보도 함께 기록\n\n기존 세그먼트 _0 은\n  └─ .del 파일에 "doc 0번 죽음" 비트만 세움  ← 여기가 전부',
      enter: enter({ inv: { items: [chip('rw', 'term 200개 다시 쓰기')] }, seg0: { items: [chip('d0', 'doc 0')] } }),
      events: [
        ev('1', 'inv', 'seg1', 'data', 'term 200개', '역인덱스가 새 세그먼트 _1에 term 200개의 posting list를 기록한다', { seg1: { status: 'active', items: [chip('nd', '새 doc id', 'new'), chip('tp', 'term 200개 × (tf + position)', 'warn')] } }),
        ev('2', 'inv', 'seg0', 'control', '.del 비트', '기존 세그먼트 _0의 .del 파일에 doc 0번 삭제 비트만 세운다', { seg0: { status: 'active', items: [chip('d0', 'doc 0', 'expired'), chip('del', '.del: doc 0번 죽음', 'warn')] } }),
      ],
    },
    {
      id: 's12',
      title: '분석기가 굳어 있어 스키마 변경에 전체 reindex가 필요하다',
      detail: [
        '세 번째 비용은 스키마 변경입니다. B-Tree 인덱스는 `ALTER TABLE ... ADD INDEX`로 나중에 자유롭게 추가·삭제할 수 있습니다. 반면 역인덱스는 **분석기가 색인 시점에 이미 적용되어 굳어 버립니다.**',
        '동의어 사전을 고치거나, tokenizer를 standard에서 nori로 바꾸거나, 필드 타입을 `text`에서 `keyword`로 바꾸는 순간 전체 reindex가 필요합니다. 수억 건이라면 몇 시간이 걸리는 작업이고, 무중단으로 진행하려면 alias 스위칭 전략이 필요합니다.',
      ],
      enter: enter({ inv: { items: INV } }),
      events: [
        ev('1', 'client', 'mysql', 'command', 'ADD INDEX', '요청이 MySQL에 인덱스를 나중에 추가한다', { mysql: { status: 'active', items: [chip('a', '자유롭게 추가·삭제', 'committed')] } }),
        ev('2', 'analyzer', 'analyzer', 'error', 'standard → nori', '분석기의 tokenizer를 바꾸지만 기존 역인덱스에는 색인 시점의 분석 결과가 굳어 있다', { analyzer: { status: 'error', items: [chip('c', 'tokenizer standard → nori', 'warn')] } }),
        ev('3', 'docs', 'analyzer', 'data', '전체 문서', '전체 도큐먼트가 다시 분석기를 통과한다', { docs: { status: 'active', items: [chip('all', '수억 건', 'warn')] } }),
        ev('4', 'analyzer', 'inv', 'data', '전체 reindex', '분석기가 역인덱스를 처음부터 다시 만든다', { inv: { status: 'active', items: [chip('re', '전체 reindex · 몇 시간', 'warn')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '역인덱스는 필드 값을 단어 단위로 자른 뒤 토큰마다 그 토큰을 가진 도큐먼트 번호를 모아 둔 목록입니다.',
      '검색어의 토큰마다 역인덱스에서 도큐먼트를 모으고, 일치하는 단어가 많은 순(Score 순)으로 조회합니다. Score는 TF·IDF·Field Length Normalization으로 계산합니다.',
      'INSERT 1건이 term 200개의 posting list 갱신으로 이어지는 쓰기 증폭을, 메모리 버퍼와 1초 주기 세그먼트로 상쇄하는 대신 near real-time이 됩니다.',
      '필드 하나만 바꿔도 새 세그먼트에 문서 전체를 다시 색인하고, 기존 세그먼트에는 삭제 비트만 세웁니다.',
      '분석기가 색인 시점에 굳기 때문에 동의어 사전·tokenizer·필드 타입을 바꾸면 전체 reindex가 필요합니다.',
    ],
  },
}

export default lesson
