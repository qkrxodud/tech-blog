// 4편 한계점과 개선해야 할 점 — 사실은 content/es-limitations/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['req', 'analyzer', 'segNew', 'segOld', 'web', 'coord', 'shards'] as const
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

const SHARDS = ['샤드1', '샤드2', '샤드3', '샤드4', '샤드5']
const shardChips = (suffix: string, tone: NodeItem['tone'] = 'default') => SHARDS.map((s, i) => chip(`s${i + 1}`, `${s} → ${suffix}`, tone))
const WEB = [chip('tabs', '[검수, 의심, 정상]'), chip('pg', '1~10페이지')]

const lesson: Lesson = {
  id: 'es-limitations',
  category: 'elasticsearch',
  order: 4,
  title: '한계점과 개선해야 할 점',
  subtitle: 'ES를 프로젝트에 적용할 때 마주치는 쓰기 증폭과 딥 페이징 문제, 그리고 페이징 화면을 유지하면서 조회 방식만 바꾼 방법을 따라갑니다.',
  nodes: [
    { id: 'req', label: '수정 요청', kind: 'client', x: 140, y: 110, w: 200, sublabel: 'INSERT · UPDATE' },
    { id: 'analyzer', label: '분석기', kind: 'code', x: 420, y: 110, w: 200, sublabel: '형태소 분석(nori)' },
    { id: 'segNew', label: '새 세그먼트', kind: 'storage', x: 660, y: 110, sublabel: '다시 색인한 문서' },
    { id: 'segOld', label: '기존 세그먼트', kind: 'storage', x: 880, y: 110, sublabel: '원래 문서' },
    { id: 'web', label: '검수 조회 화면', kind: 'browser', x: 140, y: 380, w: 180, sublabel: '페이징 처리' },
    { id: 'coord', label: 'coordinating 노드', kind: 'host', x: 430, y: 380, w: 300, sublabel: '병합·정렬' },
    { id: 'shards', label: '샤드 5개', kind: 'index', x: 760, y: 380, w: 220, sublabel: '데이터가 흩어져 있음' },
  ],
  edges: [
    { id: 'req-analyzer', from: 'req', to: 'analyzer' },
    { id: 'analyzer-segNew', from: 'analyzer', to: 'segNew' },
    { id: 'segNew-segOld', from: 'segNew', to: 'segOld', dashed: true },
    { id: 'web-coord', from: 'web', to: 'coord' },
    { id: 'coord-shards', from: 'coord', to: 'shards' },
  ],
  intro: {
    problem: '저희 프로젝트는 웹페이지에서 조회한 뒤 검수 처리를 진행하고, 검수 처리 유무에 따라 [검수, 의심, 정상]으로 나누어 조회합니다. 조회 페이지는 페이징 처리를 제공하고 있어, 운영 조직에서는 ES 적용으로 기능이 바뀌는 것을 원하지 않을 것으로 예상됩니다.',
    why: [
      '이를 고려했을 때 ES를 적용하면 쓰기 증폭과 Paging 문제가 발생합니다. 역인덱스는 문서 하나에 토큰 개수만큼 갱신하고, 필드 하나만 바꿔도 새 세그먼트에 문서 전체를 다시 색인합니다.',
      '샤드에 흩어진 데이터를 깊은 페이지까지 조회하면 coordinating 노드가 모아서 정렬하는 양이 크게 늘어납니다. 그래서 페이징 화면은 그대로 두고, 내부 조회 방식만 무한 스크롤 방식으로 바꾸는 방법을 택했습니다.',
    ],
    goals: [
      'INSERT 1건이 term 200개 갱신으로 이어지는 쓰기 증폭과 1초 배치',
      'stock 하나를 수정하면 새 세그먼트에 다시 색인하고 기존 문서는 표기했다가 Merge로 정리하는 흐름',
      '1페이지와 10001페이지에서 샤드마다 가져오는 개수와 coordinating 노드의 병합·정렬 양',
      '`index.max_result_window`와 페이징처럼 노출하는 무한 스크롤 방식',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '검수 화면은 상태별로 페이징 조회한다',
      detail: [
        '저희 프로젝트는 웹페이지에서 조회한 뒤 검수 처리를 진행하고, 검수 처리 유무에 따라 [검수, 의심, 정상]으로 나누어 조회합니다.',
        '해당 조회 페이지는 현재 페이징 처리를 제공하고 있어, 운영 조직에서는 ES 적용으로 기능이 바뀌는 것을 원하지 않을 것으로 예상됩니다.',
      ],
      enter: enter(),
      events: [
        ev('1', 'web', 'web', 'control', '[검수, 의심, 정상]', '검수 조회 화면이 검수 처리 유무에 따라 나누어 조회한다', { web: { status: 'active', items: WEB.map((c) => ({ ...c, tone: 'new' as const })) } }),
        ev('2', 'web', 'coord', 'request', '페이지 조회', '검수 조회 화면이 페이지 단위로 조회를 요청한다', { coord: { status: 'active' } }),
      ],
    },
    {
      id: 's2',
      title: 'INSERT 1건이 토큰 개수만큼 갱신된다',
      detail: [
        'B-Tree는 문서 하나를 INSERT할 때 인덱스가 걸린 컬럼 개수만큼만 갱신합니다. 인덱스가 3개라면 트리 3개에 각각 1건씩 반영됩니다.',
        '반면 역인덱스는 문서 하나에 **토큰 개수만큼** posting list를 갱신합니다. 500단어짜리 문서에서 중복을 제거한 뒤 200개의 고유 term이 나오면, 200개의 posting list에 doc id를 추가해야 합니다.',
      ],
      code: 'MySQL:  INSERT 1건 → 인덱스 3개 갱신\nES:     INSERT 1건 → term 200개 × (posting list + term frequency + position) 갱신',
      enter: enter(),
      events: [
        ev('1', 'req', 'analyzer', 'command', 'INSERT 1건', '수정 요청이 500단어짜리 문서 1건을 INSERT한다', { analyzer: { status: 'active', items: [chip('w', '500단어 문서', 'new')] } }),
        ev('2', 'analyzer', 'analyzer', 'control', 'term 200개', '분석기가 중복을 제거한 고유 term 200개를 만든다', { analyzer: { status: 'active', items: [chip('w', '500단어 문서'), chip('t', '고유 term 200개', 'warn')] } }),
        ev('3', 'analyzer', 'segNew', 'data', 'posting list 200개', '분석기가 term 200개의 posting list에 doc id를 추가한다', { segNew: { status: 'active', items: [chip('p', 'posting list 200개', 'warn')] } }),
      ],
    },
    {
      id: 's3',
      title: '분석 비용까지 더해 배치로 상쇄한다',
      detail: [
        '여기에 색인 시점의 분석 비용(형태소 분석, 특히 nori 같은 분석기는 무겁습니다)까지 더해집니다. 읽기를 빠르게 하기 위해 쓰기 비용을 앞당겨 지불하는 구조입니다.',
        '그래서 ES는 이 비용을 배치로 상쇄합니다. 메모리 버퍼에 모았다가 1초에 한 번 세그먼트로 만듭니다. 대신 그 1초가 near real-time이라는 또 다른 대가가 됩니다.',
      ],
      enter: enter(),
      events: [
        ev('1', 'analyzer', 'analyzer', 'control', '형태소 분석', '분석기가 색인 시점에 형태소 분석 비용을 치른다', { analyzer: { status: 'active', items: [chip('cost', '분석 비용 (nori는 무거움)', 'warn'), chip('buf', '메모리 버퍼에 모음', 'new')] } }),
        ev('2', 'analyzer', 'segNew', 'data', '1초에 한 번', '메모리 버퍼에 모은 문서가 1초에 한 번 세그먼트가 된다', { segNew: { status: 'active', items: [chip('seg', '세그먼트', 'committed'), chip('nrt', 'near real-time', 'warn')] } }),
      ],
    },
    {
      id: 's4',
      title: '문서 1건을 분석기에 통과시키면 토큰으로 나뉜다',
      detail: [
        '예를 들어 카카오프렌즈 라이언 쿠션 문서가 있습니다. 이 **문서 1건**을 분석기에 통과시키면 `[부드럽다, 극세사, 소재, 제작, 대형, 쿠션, 거실, 소파, 침대, 사용, 커버, 분리, 세탁, 가능, ...]`처럼 나뉩니다.',
      ],
      code: '{\n  "name": "카카오프렌즈 라이언 쿠션",\n  "description": "부드러운 극세사 소재로 제작된 대형 쿠션입니다. 거실 소파나 ... (200자)",\n  "stock": 100\n}',
      enter: enter({ req: { status: 'active', items: [chip('d', '라이언 쿠션 · stock 100')] } }),
      events: [
        ev('1', 'req', 'analyzer', 'data', '문서 1건', '라이언 쿠션 문서 1건이 분석기를 통과한다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'analyzer', 'control', '토큰 분리', '분석기가 부드럽다·극세사·소재 같은 토큰으로 나눈다', { analyzer: { status: 'active', items: [chip('t1', '부드럽다'), chip('t2', '극세사'), chip('t3', '소재'), chip('t4', '… 토큰 200개', 'warn')] } }),
      ],
    },
    {
      id: 's5',
      title: 'stock만 99로 바꿔도 새 세그먼트에 문서 전체를 다시 색인한다',
      detail: [
        '이렇게 나온 토큰이 200개인 문서에서 stock을 99로 수정한다면, 재색인 시 실제로는 새 세그먼트를 만들어 문서를 다시 색인합니다.',
        '바뀐 값은 stock 하나뿐이지만 새 세그먼트에는 토큰 200개짜리 문서 전체가 다시 쓰입니다.',
      ],
      enter: enter({ segOld: { items: [chip('old', 'stock: 100')] } }),
      events: [
        ev('1', 'req', 'analyzer', 'command', 'stock: 99', '수정 요청이 stock만 99로 바꾼다', { req: { status: 'active', items: [chip('u', 'UPDATE stock: 99', 'new')] }, analyzer: { status: 'active', items: [chip('all', '문서 전체 재색인', 'warn')] } }),
        ev('2', 'analyzer', 'segNew', 'data', '토큰 200개', '분석기가 토큰 200개짜리 문서 전체를 새 세그먼트에 쓴다', { segNew: { status: 'active', items: [chip('new', 'stock: 99 (새)', 'new'), chip('t', '토큰 200개', 'warn')] } }),
      ],
    },
    {
      id: 's6',
      title: '기존 문서는 사용 안 함으로 표기했다가 Merge로 정리한다',
      detail: [
        '기존 세그먼트의 문서는 바로 지우지 않고 사용하지 않는다고 표기해 둡니다. 이후 Merge를 통해 문서를 정리합니다.',
        '관련 상세 내용은 색인이 만들어지는 순서와 구조 편에서 다루었습니다.',
      ],
      enter: enter({ segNew: { items: [chip('new', 'stock: 99 (새)')] }, segOld: { items: [chip('old', 'stock: 100 (옛)')] } }),
      events: [
        ev('1', 'segNew', 'segOld', 'control', '사용 안 함', '기존 세그먼트의 문서에 사용 안 함 표기를 남긴다', { segOld: { status: 'active', items: [chip('old', 'stock: 100 (옛)', 'expired'), chip('mk', '삭제 표기', 'warn')] } }),
        ev('2', 'segOld', 'segOld', 'control', 'Merge', 'Merge가 표기된 기존 문서를 정리한다', { segOld: { status: 'removed', items: [chip('mg', 'Merge로 정리', 'committed')] }, segNew: { status: 'active', items: [chip('new', 'stock: 99', 'committed')] } }),
      ],
    },
    {
      id: 's7',
      title: 'from: 100,000으로 조회하면 어느 샤드에 상위 결과가 있는지 모른다',
      detail: [
        '검색 조건이 `from: 100,000, size: 10`이라면 문제가 발생합니다. 단일 서버라면 정렬된 인덱스를 앞에서부터 읽어 10만 번째부터 10개를 가져오면 됩니다.',
        '하지만 ES에서 데이터가 샤드 5개에 흩어져 있다면, coordinating 노드는 어느 샤드에 상위 결과가 몰려 있는지 알 수 없습니다. 그래서 각 샤드에서 100,000건의 데이터를 가져와야 하고, 가져오는 데이터의 양이 크게 늘어납니다.',
      ],
      enter: enter({ web: { items: WEB }, shards: { items: SHARDS.map((s, i) => chip(`s${i + 1}`, s)) } }),
      events: [
        ev('1', 'web', 'coord', 'request', 'from: 100,000, size: 10', '검수 조회 화면이 깊은 페이지를 조회한다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'coord', 'error', '상위 결과 위치 모름', 'coordinating 노드가 어느 샤드에 상위 결과가 몰려 있는지 알 수 없다', { coord: { status: 'error', items: [chip('q', '어느 샤드?', 'warn')] } }),
      ],
    },
    {
      id: 's8',
      title: '1페이지는 샤드마다 10개씩 50건을 모은다',
      detail: [
        '`from: 0, size: 10` (1페이지)인 경우 샤드마다 로컬 상위 10개를 보내고, coordinating 노드는 50개를 병합·정렬해 상위 10개를 확정합니다.',
      ],
      code: '샤드1 → 로컬 상위 10개\n샤드2 → 로컬 상위 10개\n샤드3 → 로컬 상위 10개\n샤드4 → 로컬 상위 10개\n샤드5 → 로컬 상위 10개\n       ↓\ncoordinating: 50개 병합·정렬 → 상위 10개 확정',
      enter: enter({ web: { items: WEB }, shards: { items: SHARDS.map((s, i) => chip(`s${i + 1}`, s)) } }),
      events: [
        ev('1', 'web', 'coord', 'request', 'from: 0, size: 10', '검수 조회 화면이 1페이지를 조회한다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'shards', 'request', '상위 10개씩', 'coordinating 노드가 샤드마다 로컬 상위 10개를 요청한다', { shards: { status: 'active', items: shardChips('상위 10개') } }),
        ev('3', 'shards', 'coord', 'response', '10개 × 5', '샤드 5개가 10개씩 돌려준다', { coord: { status: 'active', items: [chip('m', '50개 병합·정렬', 'new')] } }),
        ev('4', 'coord', 'web', 'response', '상위 10개', 'coordinating 노드가 상위 10개를 확정해 돌려준다', { web: { status: 'active', items: [...WEB, chip('r', '1페이지 결과 10개', 'committed')] } }),
      ],
    },
    {
      id: 's9',
      title: '10001페이지는 샤드마다 100,010개씩 500,050건을 모은다',
      detail: [
        '`from: 100000, size: 10` (10001페이지)인 경우 샤드마다 from + size인 로컬 상위 100,010개를 보내고, coordinating 노드는 500,050개를 병합·정렬한 뒤 100,001~100,010번째를 잘라냅니다.',
        '화면에 보여 주는 결과는 똑같이 10개여도 coordinating 노드가 모아서 정렬하는 양은 50건에서 500,050건으로 늘어납니다.',
      ],
      code: '샤드1 → 로컬 상위 100,010개   ← from + size\n샤드2 → 로컬 상위 100,010개\n샤드3 → 로컬 상위 100,010개\n샤드4 → 로컬 상위 100,010개\n샤드5 → 로컬 상위 100,010개\n       ↓\ncoordinating: 500,050개 병합·정렬 → 100,001~100,010번째 잘라내기',
      enter: enter({ web: { items: WEB }, shards: { items: SHARDS.map((s, i) => chip(`s${i + 1}`, s)) } }),
      events: [
        ev('1', 'web', 'coord', 'request', 'from: 100000, size: 10', '검수 조회 화면이 10001페이지를 조회한다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'shards', 'request', 'from + size개씩', 'coordinating 노드가 샤드마다 로컬 상위 100,010개를 요청한다', { shards: { status: 'active', items: shardChips('상위 100,010개', 'warn') } }),
        ev('3', 'shards', 'coord', 'response', '100,010개 × 5', '샤드 5개가 100,010개씩 돌려준다', { coord: { status: 'error', items: [chip('m', '500,050개 병합·정렬', 'warn')] } }),
        ev('4', 'coord', 'coord', 'control', '10개만 잘라내기', 'coordinating 노드가 100,001~100,010번째만 잘라내고 나머지는 버린다', { coord: { status: 'error', items: [chip('m', '500,050개 병합·정렬', 'warn'), chip('cut', '100,001~100,010번째', 'committed')] } }),
        ev('5', 'coord', 'web', 'response', '10개', 'coordinating 노드가 10개를 돌려준다', { web: { status: 'active', items: [...WEB, chip('r', '결과는 똑같이 10개', 'committed')] } }),
      ],
    },
    {
      id: 's10',
      title: '메모리·CPU·네트워크 비용이 페이지 번호에 비례한다',
      detail: [
        '**메모리**: coordinating 노드 힙에 50만 건의 `(doc id, sort value)`가 한꺼번에 올라갑니다. 동시 요청 몇 개만 겹쳐도 GC가 폭주하고 OOM으로 이어집니다. 한 노드가 죽으면 클러스터 전체가 흔들립니다.',
        '**CPU**: 샤드마다 10만 건 우선순위 큐 정렬을 하고, 여기에 더해 중앙에서 50만 건을 다시 정렬해야 합니다. **네트워크**: 50만 건의 정렬 키가 노드 간에 오갑니다.',
        '**페이지 번호에 비례하는 비용**: 1페이지는 50건이지만 10001페이지는 50만 건입니다. 뒤로 갈수록 계속 무거워집니다.',
      ],
      enter: enter({ web: { items: WEB } }),
      events: [
        ev('1', 'shards', 'shards', 'control', '10만 건 정렬', '샤드마다 10만 건 우선순위 큐 정렬을 한다', { shards: { status: 'active', items: [chip('cpu', 'CPU: 10만 건 정렬', 'warn')] } }),
        ev('2', 'shards', 'coord', 'data', '50만 건 정렬 키', '50만 건의 정렬 키가 노드 간에 오간다', { coord: { status: 'active', items: [chip('net', '네트워크: 50만 건', 'warn')] } }),
        ev('3', 'coord', 'coord', 'error', '힙에 50만 건', 'coordinating 노드 힙에 50만 건이 올라가 동시 요청이 겹치면 GC 폭주와 OOM으로 이어진다', { coord: { status: 'error', items: [chip('net', '네트워크: 50만 건', 'warn'), chip('mem', '메모리: GC 폭주 · OOM', 'warn'), chip('cpu2', 'CPU: 50만 건 다시 정렬', 'warn')] } }),
      ],
    },
    {
      id: 's11',
      title: 'max_result_window가 10,000보다 깊은 조회를 막는다',
      detail: [
        '이 때문에 ES는 기본값으로 `index.max_result_window`를 10,000으로 두어 이보다 깊은 조회를 아예 막아 둡니다.',
        '따라서 무한 스크롤 방식이 적절하지만, 현업에서는 기존에 페이징 방식을 사용하고 있기 때문에 ES로 변경한다고 하여 해당 기능이 강제로 바뀌는 것을 원하지 않습니다.',
      ],
      enter: enter({ web: { items: WEB } }),
      events: [
        ev('1', 'web', 'coord', 'request', '깊은 페이지', '검수 조회 화면이 깊은 페이지를 조회한다', { coord: { status: 'active' } }),
        ev('2', 'coord', 'coord', 'error', 'max_result_window', 'coordinating 노드가 10,000보다 깊은 조회를 막는다', { coord: { status: 'error', items: [chip('w', 'index.max_result_window: 10,000', 'warn')] } }),
      ],
    },
    {
      id: 's12',
      title: '페이징 화면은 그대로 두고 조회만 무한 스크롤 방식으로 바꾼다',
      detail: [
        '이를 해결하기 위해 무한 스크롤 방식이지만 페이징처럼 노출하는 방식을 택하게 되었습니다. 1~10페이지가 있다면 5페이지를 클릭했을 때 해당하는 인덱스만큼 조회해서 노출하는 방식입니다.',
        '현업이 사용하던 페이징 화면은 그대로 두고, 내부에서 조회하는 방식만 무한 스크롤 방식으로 바꾸는 것입니다.',
      ],
      enter: enter({ web: { items: WEB }, shards: { items: SHARDS.map((s, i) => chip(`s${i + 1}`, s)) } }),
      events: [
        ev('1', 'web', 'web', 'command', '5페이지 클릭', '검수 조회 화면에서 기존 페이징 화면 그대로 5페이지를 클릭한다', { web: { status: 'active', items: [...WEB, chip('p5', '5페이지 클릭', 'new')] } }),
        ev('2', 'web', 'coord', 'request', '해당 인덱스만큼', '검수 조회 화면이 5페이지에 해당하는 인덱스만큼 조회한다', { coord: { status: 'active', items: [chip('sc', '무한 스크롤 방식', 'new')] } }),
        ev('3', 'coord', 'shards', 'request', '조회', 'coordinating 노드가 샤드에서 해당 인덱스만큼 가져온다', { shards: { status: 'active' } }),
        ev('4', 'coord', 'web', 'response', '5페이지 결과', 'coordinating 노드가 결과를 돌려주고 화면은 페이지처럼 노출한다', { web: { status: 'active', items: [...WEB, chip('r5', '5페이지 결과', 'committed')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '역인덱스는 INSERT 1건에 토큰 개수만큼 posting list를 갱신하고, 이 비용을 메모리 버퍼와 1초 주기 세그먼트로 상쇄하는 대신 near real-time이 됩니다.',
      'stock 하나만 바꿔도 새 세그먼트에 토큰 200개짜리 문서 전체를 다시 색인하고, 기존 문서는 표기만 했다가 Merge에서 정리합니다.',
      '샤드마다 from + size개를 가져오기 때문에 1페이지는 50건, 10001페이지는 500,050건을 coordinating 노드가 병합·정렬합니다.',
      '메모리·CPU·네트워크 비용이 페이지 번호에 비례해 늘어나, ES는 `index.max_result_window`를 10,000으로 두어 깊은 조회를 막습니다.',
      '현업의 페이징 화면은 그대로 두고, 내부 조회만 무한 스크롤 방식으로 바꾸어 페이지처럼 노출하는 방식을 택했습니다.',
    ],
  },
}

export default lesson
