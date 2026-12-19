// 1편 카프카는 무엇인가 — 사실은 content/kafka-what-is/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const nodes: DiagramNode[] = [
  { id: 'app', label: '데이터 소스', kind: 'app', x: 130, y: 300, sublabel: '애플리케이션' },
  { id: 'stream', label: 'Stream processing', kind: 'app', x: 480, y: 80, w: 200, sublabel: '표준화' },
  { id: 'b1', label: 'Broker 1', kind: 'broker', x: 480, y: 220, sublabel: '카프카' },
  { id: 'b2', label: 'Broker 2', kind: 'broker', x: 480, y: 340, sublabel: '카프카' },
  { id: 'b3', label: 'Broker 3', kind: 'broker', x: 480, y: 460, sublabel: '카프카' },
  { id: 'search', label: '검색 인덱스', kind: 'index', x: 860, y: 130, w: 180, sublabel: '소셜 그래프' },
  { id: 'reco', label: '추천 시스템', kind: 'app', x: 860, y: 300, w: 180, sublabel: 'Job matching' },
  { id: 'hadoop', label: 'Hadoop', kind: 'db', x: 860, y: 470, w: 180, sublabel: 'warehouse' },
]
type Id = 'app' | 'stream' | 'b1' | 'b2' | 'b3' | 'search' | 'reco' | 'hadoop'
const HUB = ['app-b2', 'b1-search', 'b2-reco', 'b3-hadoop', 'stream-b1']
const ADHOC = ['app-search', 'app-reco', 'app-hadoop', 'search-reco', 'reco-hadoop']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[]) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries([...HUB, ...ADHOC].map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
const off = { status: 'hidden' } as const
const noKafka = { stream: off, b1: off, b2: off, b3: off }
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-what-is',
  category: 'kafka-challenge',
  order: 1,
  title: '카프카는 무엇인가: 탄생 배경과 쓰기 좋은 경우',
  subtitle: '시스템끼리 직접 잇던 파이프라인이 꼬이던 LinkedIn에서, 카프카가 가운데 허브가 되어 이벤트를 흘려보내기까지를 따라갑니다.',
  nodes,
  edges: [
    { id: 'app-b2', from: 'app', to: 'b2' },
    { id: 'b1-search', from: 'b1', to: 'search' },
    { id: 'b2-reco', from: 'b2', to: 'reco' },
    { id: 'b3-hadoop', from: 'b3', to: 'hadoop' },
    { id: 'stream-b1', from: 'stream', to: 'b1' },
    { id: 'app-search', from: 'app', to: 'search', dashed: true, hidden: true },
    { id: 'app-reco', from: 'app', to: 'reco', dashed: true, hidden: true },
    { id: 'app-hadoop', from: 'app', to: 'hadoop', dashed: true, hidden: true },
    { id: 'search-reco', from: 'search', to: 'reco', dashed: true, hidden: true },
    { id: 'reco-hadoop', from: 'reco', to: 'hadoop', dashed: true, hidden: true },
  ],
  intro: {
    problem: 'LinkedIn은 서비스가 커지면서 애플리케이션과 데이터 시스템 사이에 그때그때 파이프라인을 만들었고, 연결할수록 구조는 복잡해지고 데이터는 믿기 어려워졌습니다.',
    why: [
      'LinkedIn은 2010년에 데이터 스트림 모델링에 중점을 둔 시스템을 구축하기로 결정하였고, 이것이 Apache Kafka의 시작입니다.',
      '모든 시스템이 카프카 하나와만 연결되어, 새 시스템을 더해도 카프카와 잇는 선 하나만 생깁니다.',
    ],
    goals: [
      '이벤트가 데이터 소스에서 카프카를 거쳐 목적지로 흐르는 모습',
      '시스템끼리 직접 이은 파이프라인과 그 한계',
      '카프카가 가운데 허브가 된 구조',
      '프로필 수정 이벤트가 표준화를 거쳐 여러 시스템으로 가는 길',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '이벤트는 소스에서 카프카를 거쳐 목적지로 흐른다',
      detail: [
        '여러 대의 브로커가 네트워크로 연결되어 하나의 거대한 시스템처럼 동작합니다. 이벤트는 시스템에서 발생한 사실을 나타내는 불변의 데이터이고, 소스에서 목적지까지 끊임없이 실시간으로 흐릅니다.',
      ],
      enter: enter(
        { search: { label: '목적지', sublabel: '' }, reco: { label: '목적지', sublabel: '' }, hadoop: { label: '목적지', sublabel: '' }, stream: off },
        ['app-b2', 'b1-search', 'b2-reco', 'b3-hadoop'],
      ),
      events: [
        ev('1', 'app', 'app', 'control', '이벤트 발생', '데이터 소스에서 바뀌지 않는 사실인 이벤트가 생긴다', { app: { status: 'active', items: [chip('evt', '이벤트', 'new')] } }),
        ev('2', 'app', 'b2', 'message', '이벤트', '데이터 소스가 이벤트를 카프카로 보낸다', { b1: { status: 'running' }, b2: { status: 'active' }, b3: { status: 'running' } }),
        ev('3', 'b2', 'reco', 'message', 'Stream', '카프카가 이벤트를 목적지로 계속 흘려보낸다', { reco: { status: 'active', items: [chip('evt', '이벤트', 'committed')] } }),
      ],
    },
    {
      id: 's2',
      title: '처음에는 시스템끼리 그때그때 파이프라인을 이었다',
      detail: [
        'LinkedIn은 처음에 애플리케이션과 시스템 사이에 그때그때 파이프라인을 구축하였습니다. 서로 직접 이어져 있어서, 시스템 하나를 더할 때마다 이미 있는 시스템들과 잇는 선이 새로 생깁니다.',
      ],
      enter: enter({ ...noKafka, app: { label: '애플리케이션', sublabel: 'Ad-hoc' }, reco: { label: '메시징 시스템', sublabel: '' } }, ['app-search']),
      events: [
        ev('1', 'app', 'search', 'data', '파이프라인', '애플리케이션이 검색 시스템과 파이프라인을 직접 잇는다', { search: { status: 'active' } }),
        ev('2', 'app', 'hadoop', 'data', '파이프라인 추가', '애플리케이션이 Hadoop과 잇는 파이프라인을 하나 더 만든다', { hadoop: { status: 'active' } }),
        ev('3', 'reco', 'hadoop', 'data', '또 하나', '시스템끼리도 서로 직접 잇는 선이 생긴다', { reco: { status: 'active' } }),
      ],
    },
    {
      id: 's3',
      title: '파이프라인마다 한계가 달랐다',
      detail: [
        '모든 조건을 갖춘 파이프라인은 하나도 없었습니다. 빠르면 확장이 어렵고, 확장이 되면 데이터를 잃거나 느렸습니다. 분산 시스템 엔지니어가 배관공 역할을 하게 되었습니다.',
      ],
      enter: enter({ ...noKafka, app: { label: '애플리케이션', sublabel: 'Ad-hoc' }, search: { label: '검색 시스템', sublabel: 'search system' }, reco: { label: '메시징 시스템', sublabel: 'messaging systems' } }, ADHOC),
      events: [
        ev('1', 'app', 'search', 'error', 'not scalable', 'search system 파이프라인은 low latency이지만 확장되지 않고 DB에 묶인다', { search: { status: 'error', items: [chip('l', 'tied directly to DB', 'warn')] } }),
        ev('2', 'app', 'hadoop', 'error', 'periodic CSV dumps', 'Hadoop용 오라클 파이프라인은 high throughput이지만 배치로 돈다', { hadoop: { status: 'error', items: [chip('l', 'batch', 'warn')] } }),
        ev('3', 'app', 'reco', 'error', 'unreliable', 'messaging systems는 low latency이지만 믿을 수 없고 확장되지 않는다', { reco: { status: 'error', items: [chip('l', 'unscalable', 'warn')] } }),
      ],
    },
    {
      id: 's4',
      title: '세 번째 시스템도 어느 쪽과도 맞지 않았다',
      detail: [
        '비슷한 데이터를 가진 두 시스템에서 불일치가 발견되었고, 세 번째 시스템을 보니 어느 쪽과도 일치하지 않았습니다. 신뢰할 수 없는 데이터에서 나온 리포트 또한 신뢰할 수 없었습니다.',
      ],
      enter: enter(
        { ...noKafka, app: { label: '애플리케이션', sublabel: 'Ad-hoc' }, search: { label: '시스템 A', sublabel: '비슷한 데이터' }, reco: { label: '시스템 B', sublabel: '비슷한 데이터' }, hadoop: { label: '세 번째 시스템', sublabel: '비슷한 데이터' } },
        ADHOC,
      ),
      events: [
        ev('1', 'search', 'reco', 'error', '불일치', '두 시스템의 값을 견주니 서로 맞지 않는다', { search: { status: 'error' }, reco: { status: 'error' } }),
        ev('2', 'reco', 'hadoop', 'request', '어느 쪽이 맞나', '어느 쪽이 정확한지 세 번째 시스템을 확인한다'),
        ev('3', 'hadoop', 'hadoop', 'error', '어느 쪽과도 불일치', '세 번째 시스템이 두 시스템 어느 쪽과도 일치하지 않는다', { hadoop: { status: 'error', items: [chip('x', '리포트 신뢰 불가', 'warn')] } }),
      ],
    },
    {
      id: 's5',
      title: '배치로는 실시간 처리를 할 수 없었다',
      detail: [
        'Hadoop은 배치 처리에서는 나름 성공적이었지만, low-latency processing을 위한 플랫폼은 없었습니다. 모아 두었다가 한 번에 넣고 꺼내면 이벤트가 생긴 시점과 결과가 나오는 시점이 벌어집니다.',
      ],
      enter: enter({ ...noKafka, app: { label: '애플리케이션', sublabel: '사용자·고객 대상' } }, ['app-hadoop']),
      events: [
        ev('1', 'app', 'app', 'control', '모아 두기', '애플리케이션이 이벤트를 모아 둔다', { app: { status: 'active', items: [chip('a', '이벤트'), chip('b', '이벤트'), chip('c', '이벤트')] } }),
        ev('2', 'app', 'hadoop', 'data', '한 번에 In', '모아 둔 큰 데이터를 Hadoop에 한 번에 넣는다', { app: { status: 'idle', items: [] }, hadoop: { status: 'active', items: [chip('batch', 'batch', 'cached')] } }),
        ev('3', 'hadoop', 'hadoop', 'error', '결과가 늦다', 'Hadoop이 배치로 처리해 결과가 늦게 나온다', { hadoop: { status: 'error', items: [chip('batch', 'batch', 'warn')] } }),
      ],
    },
    {
      id: 's6',
      title: '카프카가 가운데 허브가 된다',
      detail: [
        '카프카는 LinkedIn에서 중앙에서 범용적인 데이터 파이프라인 역할을 하게 되었습니다. 시스템끼리 직접 잇던 선이 사라지고, 모든 시스템이 카프카 하나와만 연결됩니다.',
      ],
      enter: enter({ app: { label: '애플리케이션' }, stream: off }, ['app-b2', 'b1-search', 'b2-reco', 'b3-hadoop']),
      events: [
        ev('1', 'app', 'b2', 'message', '이벤트', '애플리케이션이 카프카에만 이벤트를 보낸다', { b2: { status: 'active' } }),
        ev('2', 'b1', 'search', 'message', '같은 이벤트', '검색 인덱스가 카프카에서 이벤트를 받아 간다', { search: { status: 'active' } }),
        ev('3', 'b3', 'hadoop', 'message', '같은 이벤트', 'Hadoop도 카프카에서 같은 이벤트를 받아 간다', { hadoop: { status: 'active' } }),
      ],
      note: '새 시스템을 더해도 카프카와 잇는 선 하나만 생깁니다.',
    },
    {
      id: 's7',
      title: '프로필 수정 이벤트는 먼저 표준화된다',
      detail: [
        '사용자가 프로필 정보를 수정하면, Stream processing layer에서 회사 정보, 지리 정보 등을 표준화합니다. 표준화는 한 번만 일어나고, 표준화된 이벤트는 다시 카프카로 돌아갑니다.',
      ],
      enter: enter({ app: { label: '사용자 프로필 수정', sublabel: '' } }, HUB),
      events: [
        ev('1', 'app', 'b2', 'message', '원본 이벤트', '프로필 수정 이벤트가 카프카에 들어간다', { app: { status: 'active' }, b2: { status: 'active' } }),
        ev('2', 'b1', 'stream', 'message', '원본 이벤트', 'Stream processing이 카프카에서 원본 이벤트를 받는다', { stream: { status: 'active' } }),
        ev('3', 'stream', 'b1', 'message', '표준화된 이벤트', 'Stream processing이 회사 정보·지리 정보를 표준화해 카프카로 보낸다', { b1: { status: 'active', items: [chip('std', '표준화됨', 'new')] } }),
      ],
    },
    {
      id: 's8',
      title: '표준화된 이벤트를 시스템마다 받아 간다',
      detail: [
        '표준화된 정보는 검색 인덱스나 소셜 그래프, Job matching을 위한 추천 시스템, warehouse에 데이터를 제공하는 Hadoop으로 흘러갑니다. 세 시스템은 서로를 알 필요가 없고, 이 과정은 밀리초 단위로 처리됩니다.',
      ],
      enter: enter({ app: { label: '사용자 프로필 수정', sublabel: '' }, b1: { items: [chip('std', '표준화됨', 'committed')] } }, HUB),
      events: [
        ev('1', 'b1', 'search', 'message', '표준화된 이벤트', '검색 인덱스와 소셜 그래프가 표준화된 이벤트를 받는다', { search: { status: 'active' } }),
        ev('2', 'b2', 'reco', 'message', '표준화된 이벤트', '추천 시스템이 같은 이벤트로 Job matching을 한다', { reco: { status: 'active' } }),
        ev('3', 'b3', 'hadoop', 'message', '표준화된 이벤트', 'Hadoop이 같은 이벤트를 받아 warehouse에 제공한다', { hadoop: { status: 'active' } }),
      ],
    },
  ],
  summary: {
    points: [
      '카프카는 여러 브로커가 하나의 시스템처럼 동작하며, 불변의 이벤트를 데이터 소스에서 목적지까지 실시간으로 흘려보내는 중앙 허브입니다.',
      'LinkedIn은 그때그때 만든 파이프라인이 복잡해지고 데이터를 믿기 어려워지자, 2010년에 데이터 스트림 중심의 시스템을 만들기로 하였습니다.',
      '장점은 High Throughput, Low Latency, High Scalability, Permanent Storage, High Availability 다섯 가지입니다.',
      '비동기 애플리케이션과 파이프라인이 계속 늘거나 실시간 처리가 필요할 때 쓰면 좋고, 트랜잭션·복잡한 쿼리·소규모 트래픽에는 맞지 않습니다.',
    ],
  },
}

export default lesson
