// 8편 서비스: ClusterIP, EndpointSlice, kube-proxy — 사실은 content/k8s-service/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'dns', label: '클러스터 DNS', kind: 'pod', x: 140, y: 90, w: 200, sublabel: 'CoreDNS 등 · 애드온' },
  { id: 'client', label: '클라이언트 파드', kind: 'pod', x: 140, y: 300, w: 200, sublabel: 'my-ns 네임스페이스' },
  { id: 'lb', label: '외부 로드 밸런서', kind: 'host', x: 140, y: 500, w: 200, sublabel: 'LoadBalancer 타입' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 480, y: 90, w: 200, sublabel: 'Service 저장' },
  { id: 'svc', label: 'my-service', kind: 'service', x: 480, y: 280, w: 220, sublabel: 'ClusterIP' },
  { id: 'proxy', label: 'kube-proxy 규칙', kind: 'proxy', x: 480, y: 480, w: 220, sublabel: '노드마다' },
  { id: 'ctrl', label: '엔드포인트 슬라이스 컨트롤러', kind: 'controller', x: 830, y: 90, w: 290, sublabel: 'kube-controller-manager' },
  { id: 'eps', label: 'EndpointSlice', kind: 'config', x: 830, y: 260, w: 260, sublabel: 'kubernetes.io/service-name' },
  { id: 'pods', label: '백엔드 파드', kind: 'workload', x: 830, y: 460, w: 280, h: 150, sublabel: 'MyApp 레이블' },
]
type Id = 'dns' | 'client' | 'lb' | 'api' | 'svc' | 'proxy' | 'ctrl' | 'eps' | 'pods'
const EDGES = ['api-svc', 'api-ctrl', 'ctrl-eps', 'eps-proxy', 'client-dns', 'client-svc', 'svc-proxy', 'proxy-pods', 'lb-proxy']
const CORE = ['api-svc', 'api-ctrl', 'ctrl-eps', 'eps-proxy', 'svc-proxy', 'proxy-pods']

const three = [chip('a', '파드 A :9376'), chip('b', '파드 B :9376'), chip('c', '파드 C :9376')]
const epThree = [chip('ea', '파드 A · ready'), chip('eb', '파드 B · ready'), chip('ec', '파드 C · ready')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  pods: { items: three },
  svc: { status: 'hidden' },
  lb: { status: 'hidden' },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = CORE) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})

const ready = { svc: { status: 'idle' as const }, eps: { items: epThree } }
const CALL = [...CORE, 'client-dns', 'client-svc']

const lesson: Lesson = {
  id: 'k8s-service',
  category: 'k8s-challenge',
  order: 8,
  title: '서비스: ClusterIP, EndpointSlice, kube-proxy',
  subtitle: 'Service를 정의하면 cluster IP가 생기고, EndpointSlice가 파드 목록을 담고, kube-proxy 규칙이 연결을 파드로 보내는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'api-svc', from: 'api', to: 'svc' },
    { id: 'api-ctrl', from: 'api', to: 'ctrl', label: 'watch', dashed: true },
    { id: 'ctrl-eps', from: 'ctrl', to: 'eps' },
    { id: 'eps-proxy', from: 'eps', to: 'proxy', label: 'watch', dashed: true },
    { id: 'client-dns', from: 'client', to: 'dns', label: '이름 조회', dashed: true, hidden: true },
    { id: 'client-svc', from: 'client', to: 'svc', hidden: true },
    { id: 'svc-proxy', from: 'svc', to: 'proxy', dashed: true },
    { id: 'proxy-pods', from: 'proxy', to: 'pods' },
    { id: 'lb-proxy', from: 'lb', to: 'proxy', label: '노드 포트', hidden: true },
  ],
  intro: {
    problem: '파드는 생겼다가 사라지는 일시적인 리소스라서 한 Deployment가 돌리는 파드 집합과 IP가 계속 바뀝니다. 프런트엔드가 어느 IP로 연결해야 하는지 알아내고 따라가기 어렵습니다.',
    why: [
      'Service는 셀렉터로 파드 집합을 고르고 바뀌지 않는 cluster IP를 줍니다. 컨트롤 플레인은 셀렉터에 맞는 파드를 EndpointSlice에 담고, 각 노드의 kube-proxy가 cluster IP로 온 연결을 엔드포인트 중 하나로 보내는 규칙을 유지합니다.',
    ],
    goals: [
      '셀렉터와 `port`, `targetPort`로 정의하는 Service',
      '셀렉터에 맞는 파드를 담는 EndpointSlice',
      'kube-proxy가 노드에 설치하는 가상 IP 규칙',
      'DNS로 Service 이름을 cluster IP로 풀기',
      'NodePort와 LoadBalancer로 밖에서 들어오기',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '파드 IP는 계속 바뀐다',
      detail: [
        'Deployment는 파드를 동적으로 만들고 없앱니다. 파드마다 자기 IP를 받지만 파드 집합은 조금 뒤에 다른 집합이 되어 있을 수 있어서, 프런트엔드가 백엔드 파드의 IP를 직접 기억하면 따라가기 어렵습니다.',
      ],
      enter: enter({}, ['proxy-pods']),
      events: [
        ev('1', 'pods', 'pods', 'data', '파드 집합', '백엔드 파드 세 개가 각자 IP를 받아 돈다', { pods: { status: 'active' } }),
        ev('2', 'pods', 'pods', 'error', '파드 교체', '파드 하나가 사라지고 새 IP의 파드가 생긴다', { pods: { items: [chip('a', '파드 A :9376'), chip('b', '파드 B · 사라짐', 'expired'), chip('c', '파드 C :9376'), chip('d', '새 파드 :9376', 'new')] } }),
        ev('3', 'client', 'client', 'error', '어느 IP로?', '프런트엔드가 바뀐 IP를 알아내야 하는 문제가 생긴다', { client: { status: 'error' } }),
      ],
      note: 'Service는 엔드포인트의 논리적인 집합과 그 파드들에 접근하는 정책을 정의해, 프런트엔드가 백엔드 집합의 변화를 몰라도 되게 합니다.',
    },
    {
      id: 's2',
      title: 'Service를 정의하면 cluster IP가 할당된다',
      detail: [
        '`my-service`는 `app.kubernetes.io/name: MyApp` 레이블이 붙은 파드의 TCP 9376 포트를 대상으로 삼고, `port` 80으로 요청을 받습니다. 타입을 적지 않으면 기본값인 ClusterIP가 되고, 쿠버네티스가 cluster IP를 하나 할당합니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'api', 'api', 'command', 'Service 생성', 'kubectl이 my-service 매니페스트를 API 서버에 적용한다', { api: { status: 'active' } }),
        ev('2', 'api', 'svc', 'data', 'cluster IP', 'API 서버가 service-cluster-ip-range 안에서 cluster IP를 할당한다', { svc: { status: 'active', items: [chip('p', 'port 80 → targetPort 9376'), chip('s', '셀렉터 MyApp')] } }),
      ],
      note: '`targetPort`를 적지 않으면 `port`와 같은 값이 됩니다. 셀렉터 없는 Service는 EndpointSlice를 직접 만들어 클러스터 밖의 백엔드도 가리킬 수 있습니다.',
    },
    {
      id: 's3',
      title: '컨트롤러가 셀렉터에 맞는 파드를 EndpointSlice에 담는다',
      detail: [
        '엔드포인트 슬라이스 컨트롤러는 셀렉터가 있는 Service마다 EndpointSlice를 만들고 셀렉터에 맞는 모든 파드를 담습니다. EndpointSlice 하나에는 기본으로 엔드포인트를 100개까지 담고, 최대 1000까지 늘릴 수 있습니다.',
      ],
      enter: enter({ svc: { status: 'idle' } }),
      events: [
        ev('1', 'api', 'ctrl', 'data', '새 Service', '엔드포인트 슬라이스 컨트롤러가 watch로 새 Service를 본다', { ctrl: { status: 'active' } }),
        ev('2', 'pods', 'ctrl', 'data', '셀렉터 매칭', '컨트롤러가 MyApp 레이블이 붙은 파드를 찾는다', { pods: { status: 'active' } }),
        ev('3', 'ctrl', 'eps', 'data', 'EndpointSlice', '컨트롤러가 파드 세 개의 주소와 상태를 EndpointSlice에 쓴다', { eps: { status: 'active', items: epThree } }),
      ],
      note: 'EndpointSlice는 kubernetes.io/service-name 레이블과 소유자 참조로 Service에 이어지고, 엔드포인트마다 serving, terminating, ready 상태를 저장합니다.',
    },
    {
      id: 's4',
      title: 'kube-proxy가 노드에 가상 IP 규칙을 설치한다',
      detail: [
        '각 노드의 kube-proxy는 Service와 EndpointSlice를 watch하고, 노드가 `clusterIP`와 `port`로 가는 트래픽을 가로채 엔드포인트 중 하나로 보내도록 설정합니다. Service IP에는 응답하는 호스트가 없고, 이 규칙이 가상 IP를 만듭니다.',
      ],
      enter: enter(ready),
      events: [
        ev('1', 'svc', 'proxy', 'data', 'Service', 'kube-proxy가 새 Service와 cluster IP를 본다', { proxy: { status: 'active' } }),
        ev('2', 'eps', 'proxy', 'data', '엔드포인트', 'kube-proxy가 EndpointSlice에서 엔드포인트 목록을 받는다'),
        ev('3', 'proxy', 'proxy', 'control', '규칙 설치', 'kube-proxy가 가상 IP 규칙, Service별 규칙, 엔드포인트별 규칙을 설치한다', { proxy: { status: 'active', items: [chip('r1', '가상 IP 규칙'), chip('r2', 'Service별 규칙'), chip('r3', '엔드포인트별 규칙 · DNAT')] } }),
      ],
      note: '리눅스에서는 iptables, ipvs, nftables 모드가 있습니다. 지금 기본값은 iptables이고 앞으로 nftables로 바뀔 예정이며, ipvs는 폐기 예정입니다.',
    },
    {
      id: 's5',
      title: '클라이언트가 DNS로 이름을 cluster IP로 푼다',
      detail: [
        '클러스터 DNS는 API에서 새 Service를 watch하고 Service마다 레코드를 만듭니다. 같은 네임스페이스의 파드는 `my-service`로, 다른 네임스페이스의 파드는 `my-service.my-ns`로 조회하고, 이 이름은 cluster IP로 풀립니다.',
      ],
      enter: enter({ ...ready, proxy: { items: [chip('r3', '엔드포인트별 규칙 · DNAT')] } }, CALL),
      events: [
        ev('1', 'api', 'dns', 'data', 'watch', '클러스터 DNS가 새 Service를 보고 DNS 레코드를 만든다', { dns: { status: 'active' } }),
        ev('2', 'client', 'dns', 'request', 'my-service?', '클라이언트 파드가 my-service 이름을 조회한다', { client: { status: 'active' } }),
        ev('3', 'dns', 'client', 'response', 'cluster IP', '클러스터 DNS가 Service의 cluster IP를 돌려준다'),
      ],
      note: '환경 변수 방식은 Service를 클라이언트 파드보다 먼저 만들어야 하지만, DNS만 쓰면 이 순서를 신경 쓰지 않아도 됩니다.',
    },
    {
      id: 's6',
      title: 'cluster IP로 온 연결이 DNAT로 파드 하나에 닿는다',
      detail: [
        '클라이언트가 cluster IP로 연결하면 노드의 규칙이 동작합니다. iptables 모드는 세션 어피니티에 따라, 또는 무작위로 백엔드 하나를 고르고, 클라이언트 IP는 바꾸지 않은 채 목적지 NAT로 패킷을 백엔드에 보냅니다.',
      ],
      enter: enter({ ...ready, proxy: { items: [chip('r3', '엔드포인트별 규칙 · DNAT')] } }, CALL),
      events: [
        ev('1', 'client', 'svc', 'request', 'cluster IP:80', '클라이언트 파드가 cluster IP의 80 포트로 연결한다', { client: { status: 'active' }, svc: { status: 'active' } }),
        ev('2', 'svc', 'proxy', 'request', '가로챔', '노드의 규칙이 가상 IP로 가는 연결을 가로챈다', { proxy: { status: 'active' } }),
        ev('3', 'proxy', 'pods', 'request', 'DNAT', '엔드포인트별 규칙이 파드 B의 9376 포트로 목적지를 바꾼다', { pods: { status: 'active', items: [chip('a', '파드 A :9376'), chip('b', '파드 B :9376', 'new'), chip('c', '파드 C :9376')] } }),
        ev('4', 'pods', 'client', 'response', '응답', '파드 B가 응답하고 다음 연결은 다른 파드로 갈 수 있다'),
      ],
      note: '특정 클라이언트를 매번 같은 파드로 보내려면 `.spec.sessionAffinity`를 `ClientIP`로 정합니다.',
    },
    {
      id: 's7',
      title: '파드가 바뀌면 EndpointSlice와 규칙만 바뀐다',
      detail: [
        '파드가 삭제되기 시작하면 엔드포인트가 `terminating`이 되고, 서비스 프록시는 보통 이를 무시합니다. 새 파드가 준비되면 컨트롤러가 EndpointSlice에 더하고, 모든 노드의 kube-proxy가 규칙을 고칩니다. Service 주소는 그대로입니다.',
      ],
      enter: enter(ready, CALL),
      events: [
        ev('1', 'pods', 'ctrl', 'data', '삭제 시작', '파드 B가 삭제 타임스탬프를 받는다', { pods: { items: [chip('a', '파드 A :9376'), chip('b', '파드 B · 종료 중', 'expired'), chip('c', '파드 C :9376'), chip('d', '새 파드 :9376', 'new')] }, ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'eps', 'data', '상태 갱신', '컨트롤러가 파드 B를 terminating으로 바꾸고 새 파드를 더한다', { eps: { status: 'active', items: [chip('ea', '파드 A · ready'), chip('eb', '파드 B · terminating', 'warn'), chip('ec', '파드 C · ready'), chip('ed', '새 파드 · ready', 'new')] } }),
        ev('3', 'eps', 'proxy', 'data', '변경 전달', '모든 노드의 kube-proxy가 변경을 받아 규칙을 고친다', { proxy: { status: 'active' } }),
        ev('4', 'svc', 'svc', 'control', '주소 그대로', 'Service의 cluster IP와 DNS 이름은 바뀌지 않는다', { svc: { status: 'active' } }),
      ],
      note: 'EndpointSlice 변경은 모든 노드로 전달되기 때문에, 컨트롤러는 꽉 찬 분배보다 EndpointSlice 갱신 횟수를 줄이는 쪽을 택합니다.',
    },
    {
      id: 's8',
      title: '밖에서는 NodePort와 LoadBalancer로 들어온다',
      detail: [
        'NodePort 타입은 기본 30000-32767 범위에서 포트를 할당해 모든 노드의 같은 포트를 Service로 프록시합니다. LoadBalancer 타입은 NodePort와 같은 변경부터 하고, cloud-controller-manager가 외부 로드 밸런서를 그 노드 포트로 보내도록 설정합니다.',
      ],
      enter: enter({ ...ready, svc: { status: 'idle', sublabel: 'LoadBalancer' }, lb: { status: 'idle' } }, [...CORE, 'lb-proxy']),
      events: [
        ev('1', 'lb', 'lb', 'control', '프로비저닝', '클라우드 공급자가 Service용 외부 로드 밸런서를 비동기로 만든다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'proxy', 'request', '노드 포트', '외부 로드 밸런서가 트래픽을 노드의 할당된 노드 포트로 보낸다', { proxy: { status: 'active' } }),
        ev('3', 'proxy', 'pods', 'request', 'DNAT', 'kube-proxy 규칙이 백엔드 파드 하나로 보낸다', { pods: { status: 'active' } }),
      ],
      note: 'ExternalName 타입은 프록시 없이 클러스터 DNS가 CNAME 레코드를 돌려주고, 헤드리스 Service는 cluster IP 없이 DNS가 파드 IP를 직접 돌려줍니다.',
    },
  ],
  summary: {
    points: [
      'Service는 셀렉터로 파드 집합을 고르고 바뀌지 않는 cluster IP를 줍니다.',
      '엔드포인트 슬라이스 컨트롤러가 셀렉터에 맞는 파드를 EndpointSlice에 담고, kube-proxy는 이를 내부 트래픽의 기준으로 삼습니다.',
      'kube-proxy는 노드에 규칙을 설치해 cluster IP로 온 연결을 DNAT로 엔드포인트 하나에 보냅니다.',
      '클러스터 DNS는 Service 이름을 cluster IP로 풀어 주고, 파드가 바뀌어도 Service 주소는 그대로입니다.',
      'ClusterIP 위에 NodePort가, NodePort 위에 LoadBalancer가 쌓이고, ExternalName은 DNS CNAME만 씁니다.',
    ],
    commands: ['kubectl get service', 'kubectl get endpointslices -l kubernetes.io/service-name=whoami'],
  },
}

export default lesson
