// 5편 색인이 만들어지는 순서와 구조 — 사실은 content/es-indexing-structure/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['client', 'analyzer', 'buffer', 'pagecache', 'disk', 'translog', 'search'] as const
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

const docA = chip('a', '문서 A')
const segA = chip('seg', 'Segment_0: [문서 A]')
const tlA = chip('tl', '[문서 A 색인 작업]')

const lesson: Lesson = {
  id: 'es-indexing-structure',
  category: 'elasticsearch',
  order: 5,
  title: '색인이 만들어지는 순서와 구조',
  subtitle: '색인 요청이 JVM 힙, 페이지 캐시, 디스크를 거쳐 저장되는 순서와 refresh·translog·flush가 맡는 역할을 따라갑니다.',
  nodes: [
    { id: 'client', label: '클라이언트', kind: 'client', x: 140, y: 300, sublabel: '색인 요청' },
    { id: 'analyzer', label: '분석기', kind: 'code', x: 360, y: 110, sublabel: '역색인 생성' },
    { id: 'buffer', label: '인메모리 버퍼', kind: 'memory', x: 360, y: 300, w: 180, sublabel: 'JVM Heap' },
    { id: 'pagecache', label: 'OS Page Cache', kind: 'os', x: 720, y: 300, w: 250, sublabel: '커널 메모리' },
    { id: 'disk', label: 'Disk', kind: 'storage', x: 720, y: 490, w: 180, sublabel: '전원이 나가도 남는 영역' },
    { id: 'translog', label: 'translog', kind: 'storage', x: 140, y: 490, w: 180, sublabel: '디스크' },
    { id: 'search', label: '_search', kind: 'client', x: 720, y: 110, w: 220, sublabel: '검색 요청' },
  ],
  edges: [
    { id: 'client-analyzer', from: 'client', to: 'analyzer' },
    { id: 'analyzer-buffer', from: 'analyzer', to: 'buffer' },
    { id: 'buffer-pagecache', from: 'buffer', to: 'pagecache', label: 'write()' },
    { id: 'pagecache-disk', from: 'pagecache', to: 'disk', label: 'fsync()' },
    { id: 'client-translog', from: 'client', to: 'translog' },
    { id: 'translog-buffer', from: 'translog', to: 'buffer', dashed: true },
    { id: 'search-pagecache', from: 'search', to: 'pagecache' },
  ],
  intro: {
    problem: '색인 요청에 성공 응답을 받아도 문서가 바로 검색되지 않고, 세그먼트는 전원이 나가면 사라지는 페이지 캐시에만 있습니다. 데이터가 어디에 언제 내려가는지 모르면 refresh와 flush를 구분하기 어렵습니다.',
    why: [
      '색인 요청으로 들어온 데이터는 JVM Heap, OS Page Cache, Disk 세 단계를 거쳐 저장되고, 각 단계 사이는 `write()`와 `fsync()` 시스템 콜이 이어 줍니다.',
      'Elasticsearch의 refresh는 버퍼를 세그먼트로 만들어 페이지 캐시에 올려 검색 가능하게 하고, translog는 그 사이의 데이터를 유실되지 않게 지키며, flush는 세그먼트를 디스크에 확정하고 translog를 비웁니다.',
    ],
    goals: [
      '`write()`는 페이지 캐시까지, `fsync()`는 디스크까지 내려가는 3단계 구조',
      'Lucene flush(= Elasticsearch refresh)로 세그먼트가 생겨야 검색되는 near real-time',
      'translog를 fsync한 뒤에야 200 OK를 응답하는 순서와 복구 시 재생',
      'Lucene commit(= Elasticsearch flush)으로 디스크에 확정하고 translog를 비우는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'write()는 페이지 캐시까지, fsync()는 디스크까지',
      detail: [
        '색인 요청으로 들어온 데이터는 JVM Heap, OS Page Cache, Disk 세 단계를 거쳐 저장됩니다. 각 단계 사이는 `write()`와 `fsync()` 시스템 콜이 이어 줍니다.',
        '`write()`를 호출해도 데이터는 바로 디스크에 기록되지 않습니다. 커널 메모리(페이지 캐시)에 복사될 뿐이고, 실제 디스크 기록은 OS가 나중에 처리합니다. 확실히 디스크에 내리려면 `fsync()`를 명시적으로 호출해야 합니다.',
        '따라서 "파일로 저장됐다"는 것과 "디스크에 안전하게 저장됐다"는 것은 다른 의미입니다.',
      ],
      enter: enter({ buffer: { status: 'active', items: [chip('d', '데이터')] } }),
      events: [
        ev('1', 'buffer', 'pagecache', 'data', 'write()', 'JVM Heap의 데이터가 write()로 페이지 캐시에 복사된다', { pagecache: { status: 'active', items: [chip('d', '데이터', 'new')] } }),
        ev('2', 'pagecache', 'pagecache', 'control', '아직 디스크에 없음', '페이지 캐시에만 있는 데이터는 전원이 나가면 사라진다', { pagecache: { status: 'active', items: [chip('d', '데이터', 'warn')] } }),
        ev('3', 'pagecache', 'disk', 'data', 'fsync()', 'fsync()를 명시적으로 호출해야 데이터가 디스크에 내려간다', { pagecache: { status: 'idle', items: [chip('d', '데이터')] }, disk: { status: 'active', items: [chip('d', '데이터', 'committed')] } }),
      ],
    },
    {
      id: 's2',
      title: '세그먼트가 페이지 캐시에 있으면 메모리에서 읽는다',
      detail: [
        '페이지 캐시는 검색 성능에도 영향을 줍니다. 검색 대상인 세그먼트 파일이 페이지 캐시에 올라가 있으면 검색할 때 디스크 I/O가 발생하지 않고 메모리에서 읽습니다.',
        '페이지 캐시는 커널이 LRU로 관리하므로, 자주 검색되는 인덱스의 세그먼트는 메모리에 남고 사용하지 않는 것부터 밀려납니다. 별도 설정 없이 동작합니다.',
      ],
      enter: enter({ pagecache: { items: [chip('seg', '세그먼트'), chip('lru', 'LRU', 'cached')] }, disk: { items: [chip('seg', '세그먼트')] } }),
      events: [
        ev('1', 'search', 'pagecache', 'request', '검색', '검색 요청이 페이지 캐시의 세그먼트를 찾는다', { pagecache: { status: 'active', items: [chip('seg', '세그먼트', 'cached'), chip('lru', 'LRU', 'cached')] } }),
        ev('2', 'pagecache', 'search', 'response', '디스크 I/O 없음', '페이지 캐시가 디스크 I/O 없이 메모리에서 읽은 결과를 돌려준다', { search: { status: 'active', items: [chip('ok', '메모리에서 읽음', 'committed')] } }),
      ],
    },
    {
      id: 's3',
      title: 'JVM 힙은 물리 메모리의 절반 이하로',
      detail: [
        '이 때문에 **JVM 힙을 물리 메모리의 절반 이하로 설정**하도록 권장합니다. 물리 메모리 64GB인 데이터 노드를 예로 들면, 힙을 제외한 나머지 절반은 노는 메모리가 아니라 세그먼트가 캐싱되는 검색 대상 영역입니다.',
        '힙을 60GB로 잡으면 페이지 캐시가 4GB밖에 남지 않아 매 검색마다 디스크를 읽게 되고, 힙을 키운 것이 오히려 검색을 느리게 만듭니다.',
      ],
      note: 'JVM의 compressed oops는 힙이 32GB 이상이면 비활성화되어 포인터가 커집니다. 그래서 힙은 32GB 미만으로, 여유를 두어 보통 30~31GB로 잡습니다.',
      enter: enter({ buffer: { sublabel: 'JVM Heap 31GB', items: [chip('h', '힙 ≤ 물리 메모리의 절반', 'committed')] }, pagecache: { sublabel: '나머지 절반', items: [chip('seg', '세그먼트 캐싱', 'cached')] } }),
      events: [
        ev('1', 'buffer', 'buffer', 'control', '힙 60GB', '힙을 60GB로 키운다', { buffer: { status: 'active', sublabel: 'JVM Heap 60GB', items: [chip('h', '힙 60GB', 'warn')] } }),
        ev('2', 'pagecache', 'pagecache', 'error', '4GB만 남음', '페이지 캐시가 4GB밖에 남지 않는다', { pagecache: { status: 'error', sublabel: '4GB', items: [chip('seg', '세그먼트가 밀려남', 'warn')] } }),
        ev('3', 'search', 'pagecache', 'request', '검색', '검색 요청이 페이지 캐시에서 세그먼트를 찾지 못한다'),
        ev('4', 'pagecache', 'disk', 'error', '매 검색마다 디스크', '검색할 때마다 디스크를 읽어 오히려 느려진다', { disk: { status: 'active', items: [chip('io', '디스크 I/O', 'warn')] } }),
      ],
    },
    {
      id: 's4',
      title: '분석기를 거친 역색인이 버퍼에 쌓인다',
      detail: [
        '문서 색인 요청이 들어오면 Lucene은 먼저 문서를 분석기에 통과시켜 역색인을 생성하고, 생성된 역색인을 인메모리 버퍼에 쌓습니다.',
        '세그먼트는 Lucene이 검색을 수행하는 단위입니다. 검색 요청이 오면 Lucene은 현재 존재하는 모든 세그먼트를 순회하며 결과를 모읍니다. 따라서 세그먼트로 만들어지기 전, 버퍼에만 있는 문서는 **검색되지 않습니다.**',
      ],
      enter: enter({ client: { status: 'active', sublabel: '문서 A, B, C' } }),
      events: [
        ev('1', 'client', 'analyzer', 'request', '문서 A, B, C', '클라이언트가 문서 A, B, C를 색인 요청한다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'buffer', 'data', '역색인', '분석기가 만든 역색인이 인메모리 버퍼에 쌓인다', { buffer: { status: 'active', items: [chip('a', '문서 A', 'new'), chip('b', '문서 B', 'new'), chip('c', '문서 C', 'new')] } }),
        ev('3', 'search', 'pagecache', 'request', '세그먼트 순회', '검색 요청이 세그먼트를 순회하지만 아직 세그먼트가 없다', { pagecache: { items: [chip('none', '(없음)')] }, search: { status: 'error', items: [chip('x', '검색 안 됨', 'warn')] } }),
      ],
    },
    {
      id: 's5',
      title: 'Lucene flush가 버퍼를 세그먼트로 만든다',
      detail: [
        'flush는 버퍼의 내용을 세그먼트(segment)라는 파일로 만들어 `write()`하는 단계입니다.',
        '세그먼트 파일은 만들어졌지만, 데이터는 아직 메모리(페이지 캐시)에만 있습니다.',
      ],
      enter: enter({ buffer: { items: [chip('a', '문서 A'), chip('b', '문서 B'), chip('c', '문서 C')] } }),
      events: [
        ev('1', 'buffer', 'buffer', 'control', 'Lucene flush', 'Lucene이 버퍼의 내용으로 세그먼트를 만든다', { buffer: { status: 'active', items: [chip('a', '문서 A'), chip('b', '문서 B'), chip('c', '문서 C')] } }),
        ev('2', 'buffer', 'pagecache', 'data', 'write()', '세그먼트 파일이 write()로 페이지 캐시에 올라간다', { buffer: { status: 'idle', items: [] }, pagecache: { status: 'active', items: [chip('seg', 'Segment_0: [문서 A, B, C]', 'new')] } }),
        ev('3', 'pagecache', 'pagecache', 'control', '아직 메모리에만', '세그먼트 파일은 만들어졌지만 데이터는 아직 메모리에만 있다', { disk: { items: [chip('none', '(없음)')] } }),
      ],
    },
    {
      id: 's6',
      title: '색인 요청 직후에는 검색되지 않는다',
      detail: [
        'Elasticsearch의 refresh는 Lucene flush를 트리거해서, 색인된 문서를 검색 가능한 상태로 만드는 작업입니다.',
        '문서 A를 색인한 직후에는 문서 A가 버퍼와 translog에만 있습니다. 페이지 캐시에 세그먼트(데이터)가 없기 때문에 검색되지 않습니다.',
      ],
      enter: enter({ client: { status: 'active', sublabel: '문서 A' } }),
      events: [
        ev('1', 'client', 'analyzer', 'request', '문서 A', '클라이언트가 문서 A를 색인 요청한다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'buffer', 'data', '문서 A', '문서 A가 버퍼에 들어간다', { buffer: { status: 'active', items: [chip('a', '문서 A', 'new')] } }),
        ev('3', 'client', 'translog', 'data', '색인 작업', '같은 작업이 translog에 기록된다', { translog: { status: 'active', items: [chip('tl', '[문서 A 색인 작업]', 'new')] } }),
        ev('4', 'search', 'pagecache', 'request', '_search', '검색 요청이 페이지 캐시를 보지만 세그먼트가 없다', { pagecache: { items: [chip('none', '(없음)')] }, search: { status: 'error', items: [chip('x', '검색되지 않음', 'warn')] } }),
      ],
    },
    {
      id: 's7',
      title: 'refresh가 일어나면 그 순간부터 검색된다',
      detail: [
        'refresh가 발생하면 버퍼가 비워지고, 세그먼트(`Segment_0`)가 만들어져 페이지 캐시에 올라갑니다. 이 순간부터 검색이 가능하며, 디스크에 도달하는 것은 기다리지 않습니다. translog는 그대로 남아 있습니다.',
        '이것이 Elasticsearch가 실시간(real-time)이 아니라 **near real-time**으로 동작하는 이유입니다.',
      ],
      note: 'ID로 조회하는 GET은 실시간입니다. `GET /products/_doc/1`은 세그먼트에 없으면 translog에서 찾기 때문에 refresh와 관계없이 항상 최신 값을 돌려줍니다. 검색(`_search`)만 near real-time입니다.',
      enter: enter({ buffer: { items: [docA] }, translog: { items: [tlA] } }),
      events: [
        ev('1', 'buffer', 'buffer', 'control', 'refresh', 'Elasticsearch refresh가 Lucene flush를 트리거한다', { buffer: { status: 'active', items: [docA] } }),
        ev('2', 'buffer', 'pagecache', 'data', 'Segment_0', '버퍼가 비워지고 Segment_0이 페이지 캐시에 올라간다', { buffer: { status: 'idle', items: [chip('e', '(비워짐)')] }, pagecache: { status: 'active', items: [chip('seg', 'Segment_0: [문서 A]', 'new')] } }),
        ev('3', 'search', 'pagecache', 'request', '_search', '검색 요청이 페이지 캐시의 세그먼트를 찾는다'),
        ev('4', 'pagecache', 'search', 'response', '문서 A', '디스크 기록을 기다리지 않고 문서 A가 검색된다', { search: { status: 'active', items: [chip('ok', '검색 가능 (near real-time)', 'committed')] }, translog: { status: 'running', items: [chip('tl', '[문서 A 색인 작업]', 'cached')] } }),
      ],
    },
    {
      id: 's8',
      title: '검색이 없던 샤드는 refresh를 건너뛴다',
      detail: [
        '기본 refresh 주기는 1초이며 `index.refresh_interval`로 조정합니다. 다만 refresh는 세그먼트 파일 생성과 searcher 갱신을 동반하는 비용이 있는 작업이라, 일정 시간(`index.search.idle.after`, 기본 30초) 동안 검색 요청이 없었던 샤드는 주기적인 refresh를 건너뜁니다.',
        'search idle 상태의 샤드에 검색이 들어오면, 그 검색은 다음 refresh가 완료될 때까지 대기합니다. 트래픽이 적은 인덱스의 첫 검색이 수백 ms~1초씩 걸리는 현상의 원인이 이것입니다.',
        '이 최적화는 `refresh_interval`을 명시적으로 설정하지 않은 인덱스에만 적용됩니다. 안정적인 응답 시간이 필요하다면 `refresh_interval`을 명시하는 편이 낫습니다.',
      ],
      enter: enter({ buffer: { items: [docA] } }),
      events: [
        ev('30초', 'pagecache', 'pagecache', 'control', 'search idle', '30초 동안 검색이 없던 샤드가 주기적인 refresh를 건너뛴다', { pagecache: { status: 'stopped', items: [chip('idle', 'search idle', 'expired')] } }),
        ev('1', 'search', 'pagecache', 'request', '첫 검색', '검색 요청이 search idle 상태의 샤드에 들어온다', { search: { status: 'active', items: [chip('w', '대기', 'warn')] } }),
        ev('2', 'buffer', 'pagecache', 'data', 'refresh', '다음 refresh가 버퍼를 세그먼트로 만들어 올린다', { buffer: { items: [] }, pagecache: { status: 'active', items: [chip('seg', '세그먼트', 'new')] } }),
        ev('3', 'pagecache', 'search', 'response', '결과', 'refresh가 끝난 뒤에야 검색 결과가 돌아간다', { search: { status: 'active', items: [chip('w', '수백 ms~1초', 'warn')] } }),
      ],
    },
    {
      id: 's9',
      title: '색인 직후 바로 검색해야 할 때는 refresh 파라미터',
      detail: [
        '테스트 코드나 "저장하고 바로 목록 조회" 같은 흐름에서는 `refresh` 파라미터를 사용합니다.',
        '`wait_for`는 추가 세그먼트를 만들지 않고 다음 주기를 기다리기만 하므로 부작용이 적습니다. 반면 `true`는 매번 세그먼트를 만들어 내므로 운영 코드에서는 피해야 합니다.',
      ],
      code: 'POST /products/_doc?refresh=wait_for   ← 다음 refresh까지 기다렸다 응답 (권장)\nPOST /products/_doc?refresh=true       ← 즉시 refresh 강제 (남용하면 세그먼트 폭증)',
      enter: enter({ client: { status: 'active', sublabel: 'refresh=wait_for' } }),
      events: [
        ev('1', 'client', 'analyzer', 'request', 'refresh=wait_for', '클라이언트가 wait_for를 붙여 색인 요청한다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'buffer', 'data', '문서', '문서가 버퍼에 들어간다', { buffer: { status: 'active', items: [chip('d', '문서', 'new')] } }),
        ev('3', 'buffer', 'pagecache', 'data', '다음 주기 refresh', '추가 세그먼트 없이 다음 주기의 refresh를 기다린다', { buffer: { items: [] }, pagecache: { status: 'active', items: [chip('seg', '세그먼트', 'new')] } }),
        ev('4', 'translog', 'client', 'response', '응답', 'refresh가 끝난 뒤 클라이언트가 응답을 받는다', { client: { status: 'active', sublabel: '바로 조회 가능', items: [chip('t', 'true는 세그먼트 폭증', 'warn')] } }),
      ],
    },
    {
      id: 's10',
      title: '세그먼트는 휘발성 메모리에만 있다',
      detail: [
        '여기까지의 구조에는 문제가 하나 있습니다. 세그먼트는 페이지 캐시에만 있고, 페이지 캐시는 전원이 나가면 사라지는 휘발성 메모리입니다. 색인 성공 응답을 이미 보냈는데 노드가 죽으면 데이터가 사라집니다.',
        'Elasticsearch는 이 문제를 translog(transaction log)로 해결합니다. RDBMS의 WAL(Write-Ahead Logging)과 같은 패턴이며, MySQL InnoDB의 redo log에 대응한다고 보면 됩니다.',
      ],
      enter: enter({ pagecache: { items: [segA] } }),
      events: [
        ev('1', 'pagecache', 'pagecache', 'error', '전원 꺼짐', '노드가 죽으면 페이지 캐시의 세그먼트가 사라진다', { pagecache: { status: 'error', items: [chip('seg', 'Segment_0 사라짐', 'warn')] } }),
        ev('2', 'disk', 'disk', 'error', '디스크에 없음', '세그먼트는 아직 디스크에 내려가지 않았다', { disk: { status: 'error', items: [chip('none', '(없음)', 'warn')] } }),
        ev('3', 'translog', 'translog', 'control', 'WAL', 'translog가 WAL과 같은 패턴으로 이 문제를 푼다', { translog: { status: 'active', items: [chip('wal', 'WAL · redo log', 'cached')] } }),
      ],
    },
    {
      id: 's11',
      title: 'translog를 fsync한 뒤에야 200 OK',
      detail: [
        '동작 순서는 문서를 Lucene 인메모리 버퍼에 색인 → 같은 작업을 translog에 기록 → translog를 fsync → 클라이언트에게 200 OK 응답입니다.',
        '기본 설정인 `index.translog.durability: request`는 translog가 **프라이머리와 할당된 모든 레플리카에서 fsync되어 커밋된 뒤에야** 클라이언트에게 성공을 응답한다는 의미입니다.',
        '응답을 받은 시점에는 페이지 캐시에 세그먼트가 적재되지 않았기 때문에 검색되지 않지만, translog에 데이터가 적재되었기 때문에 유실되지 않습니다.',
      ],
      enter: enter({ client: { status: 'active', sublabel: '문서 A' } }),
      events: [
        ev('1', 'client', 'buffer', 'request', '색인', '문서 A를 Lucene 인메모리 버퍼에 색인한다', { buffer: { status: 'active', items: [chip('a', '문서 A', 'new')] } }),
        ev('2', 'client', 'translog', 'data', '기록', '같은 작업을 translog에 기록한다', { translog: { status: 'active', items: [chip('tl', '[문서 A 색인 작업]', 'new')] } }),
        ev('3', 'translog', 'translog', 'control', 'fsync()', '프라이머리와 모든 레플리카에서 translog를 fsync한다', { translog: { status: 'active', items: [chip('tl', '[문서 A 색인 작업]', 'committed'), chip('r', '레플리카까지', 'committed')] } }),
        ev('4', 'translog', 'client', 'response', '200 OK', '클라이언트가 200 OK 성공 응답을 받는다', { client: { status: 'active', items: [chip('ok', '200 OK', 'committed')] }, pagecache: { items: [chip('none', '(없음) — 검색 안 됨', 'warn')] } }),
      ],
    },
    {
      id: 's12',
      title: '노드가 살아나면 translog를 재생한다',
      detail: [
        '노드가 죽었다 살아나면 샤드 복구 과정에서 translog를 재생(replay)해서, Lucene commit에 포함되지 않았던 작업들을 되살립니다.',
      ],
      enter: enter({ translog: { items: [tlA] }, pagecache: { status: 'error', items: [chip('none', '(사라짐)', 'warn')] } }),
      events: [
        ev('1', 'translog', 'translog', 'control', '샤드 복구', '노드가 살아나 샤드 복구를 시작한다', { translog: { status: 'active', items: [tlA] } }),
        ev('2', 'translog', 'buffer', 'data', 'replay', 'translog를 재생해 Lucene commit에 없던 작업을 되살린다', { buffer: { status: 'active', items: [chip('a', '문서 A', 'new')] } }),
      ],
    },
    {
      id: 's13',
      title: 'Elasticsearch flush가 디스크에 확정하고 translog를 비운다',
      detail: [
        'translog가 계속 쌓이기만 하면 디스크 공간을 계속 차지하고, 복구 시 재생할 양이 많아져 샤드 복구가 오래 걸립니다.',
        'Lucene의 commit은 `fsync()` 시스템 콜로 페이지 캐시의 세그먼트를 디스크와 동기화하고, 커밋 포인트(commit point)를 기록해 여기까지는 안전하다고 표시합니다. Elasticsearch의 flush는 이 Lucene commit을 트리거하고, 추가로 필요 없어진 translog를 비웁니다.',
        '이때 페이지 캐시의 세그먼트는 **지워지지 않으며**, 검색은 계속 메모리에서 이루어집니다. flush는 디스크 I/O를 유발하므로 refresh보다 훨씬 무겁습니다.',
      ],
      enter: enter({ buffer: { items: [chip('e', '(비워짐)')] }, pagecache: { items: [segA] }, translog: { items: [tlA] }, disk: { items: [chip('none', '세그먼트 없음')] } }),
      events: [
        ev('1', 'pagecache', 'disk', 'data', 'fsync()', 'Lucene commit이 fsync()로 세그먼트를 디스크와 동기화한다', { disk: { status: 'active', items: [chip('seg', 'Segment_0: [문서 A]', 'committed')] } }),
        ev('2', 'disk', 'disk', 'control', '커밋 포인트', '디스크에 커밋 포인트를 기록한다', { disk: { status: 'active', items: [chip('seg', 'Segment_0: [문서 A]', 'committed'), chip('cp', '커밋 포인트', 'committed')] } }),
        ev('3', 'translog', 'translog', 'control', 'translog 비움', 'Elasticsearch flush가 필요 없어진 translog를 비운다', { translog: { status: 'active', items: [chip('e', '(비워짐)', 'expired')] } }),
        ev('4', 'search', 'pagecache', 'request', '_search', '검색은 지워지지 않은 페이지 캐시의 세그먼트에서 계속된다', { pagecache: { status: 'active', items: [chip('seg', 'Segment_0: [문서 A]', 'cached')] } }),
      ],
    },
    {
      id: 's14',
      title: 'refresh는 Lucene flush, flush는 Lucene commit',
      detail: [
        '`flush`라는 단어는 Lucene과 Elasticsearch에서 서로 다른 뜻으로 쓰입니다. Lucene flush와 Elasticsearch refresh는 페이지 캐시(메모리)까지 가서 검색 가능해지고, Lucene commit과 Elasticsearch flush는 디스크까지 가서 영속성을 확보합니다.',
        'Lucene의 flush와 Elasticsearch의 flush는 이름만 같을 뿐 도착지가 다른 작업입니다.',
      ],
      code: 'Elasticsearch refresh  =  Lucene flush     (메모리까지, 검색 가능)\nElasticsearch flush    =  Lucene commit    (디스크까지, 영속)',
      enter: enter({ buffer: { items: [docA] } }),
      events: [
        ev('1', 'buffer', 'pagecache', 'data', 'refresh = Lucene flush', 'refresh가 버퍼를 세그먼트로 만들어 메모리까지 올린다', { buffer: { items: [] }, pagecache: { status: 'active', items: [chip('seg', '검색 가능', 'new')] } }),
        ev('2', 'pagecache', 'disk', 'data', 'flush = Lucene commit', 'flush가 세그먼트를 디스크까지 내린다', { disk: { status: 'active', items: [chip('seg', '영속성 확보', 'committed')] } }),
      ],
    },
    {
      id: 's15',
      title: '색인 요청부터 merge까지 전체 흐름',
      detail: [
        '색인 요청은 Lucene 인메모리 버퍼에 역색인으로 저장되고 translog 기록과 fsync를 거쳐 200 OK로 응답됩니다. 기본 1초마다 refresh가 세그먼트를 페이지 캐시에 올려 검색 가능하게 하고, flush가 세그먼트를 디스크에 영속화하며 translog를 비웁니다.',
        '백그라운드에서는 merge가 작은 세그먼트들을 큰 세그먼트로 병합하면서, 삭제된 문서를 실제로 제거합니다.',
      ],
      enter: enter({ client: { status: 'active' } }),
      events: [
        ev('1', 'client', 'analyzer', 'request', '색인 요청', '클라이언트가 색인 요청을 보낸다', { analyzer: { status: 'active' } }),
        ev('2', 'analyzer', 'buffer', 'data', '역색인', '역색인이 Lucene 인메모리 버퍼에 저장된다', { buffer: { status: 'active', items: [chip('d', '역색인', 'new')] } }),
        ev('3', 'client', 'translog', 'data', '기록 + fsync', 'translog에 기록하고 fsync한다', { translog: { status: 'active', items: [chip('tl', '색인 작업', 'committed')] } }),
        ev('4', 'translog', 'client', 'response', '200 OK', '클라이언트가 200 OK 응답을 받는다', { client: { status: 'active', items: [chip('ok', '200 OK', 'committed')] } }),
        ev('1초', 'buffer', 'pagecache', 'data', 'refresh', 'refresh가 세그먼트를 페이지 캐시에 올려 검색 가능해진다', { buffer: { items: [] }, pagecache: { status: 'active', items: [chip('s1', '세그먼트', 'new'), chip('s2', '세그먼트', 'new')] } }),
        ev('5', 'pagecache', 'disk', 'data', 'flush', 'flush가 fsync()로 세그먼트를 디스크에 영속화한다', { disk: { status: 'active', items: [chip('seg', '세그먼트', 'committed')] }, translog: { status: 'idle', items: [chip('e', '(비워짐)', 'expired')] } }),
        ev('6', 'pagecache', 'pagecache', 'control', 'merge', 'merge가 작은 세그먼트들을 큰 세그먼트로 병합하고 삭제 문서를 제거한다', { pagecache: { status: 'running', items: [chip('big', '큰 세그먼트', 'committed')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '`write()`는 데이터를 페이지 캐시에 복사할 뿐이고, 디스크에 확실히 내리려면 `fsync()`를 호출해야 합니다.',
      '세그먼트가 페이지 캐시에 있으면 디스크 I/O 없이 검색하므로, JVM 힙은 물리 메모리의 절반 이하로 잡습니다.',
      'Elasticsearch refresh(= Lucene flush)가 세그먼트를 페이지 캐시에 올려야 검색되므로 near real-time입니다.',
      'translog를 프라이머리와 모든 레플리카에서 fsync한 뒤에야 200 OK를 응답하고, 복구 때 translog를 재생합니다.',
      'Elasticsearch flush(= Lucene commit)는 세그먼트를 디스크에 확정하고 translog를 비우며, merge는 백그라운드에서 세그먼트를 병합합니다.',
    ],
  },
}

export default lesson
