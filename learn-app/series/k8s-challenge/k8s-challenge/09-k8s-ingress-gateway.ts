// 9편 인그레스와 Gateway API — 사실은 content/k8s-ingress-gateway/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 100, y: 90, sublabel: 'apply · edit' },
  { id: 'api', label: 'API 서버', kind: 'apiserver', x: 330, y: 90, w: 180, sublabel: 'kube-apiserver' },
  { id: 'ing', label: 'Ingress', kind: 'ingress', x: 590, y: 90, w: 230, sublabel: '라우팅 규칙' },
  { id: 'ctrl', label: '인그레스 컨트롤러', kind: 'controller', x: 860, y: 90, w: 220, sublabel: 'Ingress를 watch' },
  { id: 'client', label: '클라이언트', kind: 'browser', x: 100, y: 330, sublabel: '클러스터 밖' },
  { id: 'lb', label: '로드 밸런서', kind: 'proxy', x: 340, y: 330, w: 200, sublabel: 'Ingress가 관리' },
  { id: 'svc1', label: 'service1', kind: 'service', x: 620, y: 260, w: 180, sublabel: ':4200' },
  { id: 'svc2', label: 'service2', kind: 'service', x: 620, y: 400, w: 180, sublabel: ':8080' },
  { id: 'def', label: '기본 백엔드', kind: 'service', x: 620, y: 530, w: 200, sublabel: 'default-http-backend' },
  { id: 'pod1', label: '파드', kind: 'pod', x: 870, y: 260, w: 150, sublabel: 'service1 뒤' },
  { id: 'pod2', label: '파드', kind: 'pod', x: 870, y: 400, w: 150, sublabel: 'service2 뒤' },
]
type Id = 'kubectl' | 'api' | 'ing' | 'ctrl' | 'client' | 'lb' | 'svc1' | 'svc2' | 'def' | 'pod1' | 'pod2'
const EDGES = ['kubectl-api', 'api-ing', 'ctrl-api', 'ctrl-lb', 'client-lb', 'lb-svc1', 'lb-svc2', 'lb-def', 'svc1-pod1', 'svc2-pod2']
const DATA = ['client-lb', 'lb-svc1', 'lb-svc2', 'svc1-pod1', 'svc2-pod2']
const ALL = ['kubectl-api', 'api-ing', 'ctrl-api', 'ctrl-lb', ...DATA]

const fanout = [chip('h', 'host: foo.bar.com'), chip('f', '/foo → service1'), chip('b', '/bar → service2')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  ing: { items: fanout },
  def: { status: 'hidden' },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = ALL) => ({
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

// Gateway API 단계에서 쓰는 이름
const gw: Partial<Record<Id, NodePatch>> = {
  ing: { label: 'HTTPRoute', sublabel: 'example-httproute', items: [chip('p', 'parentRefs: example-gateway'), chip('l', '/login → example-svc')] },
  ctrl: { label: '게이트웨이 컨트롤러', sublabel: 'GatewayClass example-class' },
  lb: { label: 'Gateway', sublabel: 'example-gateway · 리스너 80' },
  svc1: { label: 'example-svc', sublabel: ':8080' },
  svc2: { status: 'hidden' },
  pod2: { status: 'hidden' },
  pod1: { sublabel: 'example-svc 뒤' },
  client: { sublabel: 'www.example.com' },
}
const GW_EDGES = ['kubectl-api', 'api-ing', 'ctrl-api', 'ctrl-lb', 'client-lb', 'lb-svc1', 'svc1-pod1']

const lesson: Lesson = {
  id: 'k8s-ingress-gateway',
  category: 'k8s-challenge',
  order: 9,
  title: '인그레스와 Gateway API',
  subtitle: 'Ingress 규칙을 인그레스 컨트롤러가 로드 밸런서에 반영하고, 요청이 호스트와 경로에 따라 Service로 나뉘는 흐름과 Gateway API의 역할 분리를 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-api', from: 'kubectl', to: 'api' },
    { id: 'api-ing', from: 'api', to: 'ing' },
    { id: 'ctrl-api', from: 'ctrl', to: 'api', dashed: true },
    { id: 'ctrl-lb', from: 'ctrl', to: 'lb', dashed: true },
    { id: 'client-lb', from: 'client', to: 'lb' },
    { id: 'lb-svc1', from: 'lb', to: 'svc1' },
    { id: 'lb-svc2', from: 'lb', to: 'svc2' },
    { id: 'lb-def', from: 'lb', to: 'def', dashed: true, hidden: true },
    { id: 'svc1-pod1', from: 'svc1', to: 'pod1' },
    { id: 'svc2-pod2', from: 'svc2', to: 'pod2' },
  ],
  intro: {
    problem: '클러스터 밖의 HTTP 요청을 안쪽 여러 Service로 나눠 보내려면 호스트와 경로로 갈 곳을 정할 규칙과, 그 규칙을 실제 트래픽에 적용할 무언가가 필요합니다.',
    why: [
      'Ingress는 클러스터 밖에서 안쪽 Service로 가는 HTTP와 HTTPS 경로를 노출하는 규칙이고, 그 규칙을 실제로 적용하는 것은 인그레스 컨트롤러입니다. 쿠버네티스 프로젝트는 Ingress API를 동결하고 Gateway API를 권장합니다.',
    ],
    goals: [
      'Ingress 리소스만으로는 효과가 없고 컨트롤러가 필요한 이유',
      '호스트와 경로가 모두 맞아야 백엔드로 가는 규칙',
      '맞는 규칙이 없을 때의 기본 백엔드와 Prefix 경로 타입',
      '인그레스 지점에서 끝나는 TLS',
      'GatewayClass, Gateway, HTTPRoute로 나뉜 Gateway API',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'Ingress 리소스만으로는 효과가 없다',
      detail: [
        'Ingress는 클러스터 밖에서 안쪽 Service로 가는 HTTP와 HTTPS 경로를 규칙으로 적은 리소스입니다. 다만 Ingress 리소스만 만들어서는 아무 효과가 없고, 규칙을 적용할 인그레스 컨트롤러가 있어야 합니다.',
      ],
      enter: enter({ ctrl: { status: 'removed', sublabel: '없음' }, ing: { items: [] }, lb: { status: 'hidden' }, svc1: { status: 'hidden' }, svc2: { status: 'hidden' }, pod1: { status: 'hidden' }, pod2: { status: 'hidden' }, client: { status: 'hidden' } }, ['kubectl-api', 'api-ing']),
      events: [
        ev('1', 'kubectl', 'api', 'command', 'apply', 'kubectl이 Ingress를 API 서버에 만든다', { api: { status: 'active' } }),
        ev('2', 'api', 'ing', 'data', '저장', 'API 서버가 Ingress 리소스를 저장한다', { ing: { status: 'active', items: fanout } }),
        ev('3', 'ing', 'ctrl', 'error', '효과 없음', '규칙을 받아 줄 인그레스 컨트롤러가 없어 아무 일도 일어나지 않는다'),
      ],
      note: 'Ingress는 임의의 포트나 프로토콜을 노출하지 않습니다. HTTP와 HTTPS가 아닌 서비스는 보통 NodePort나 LoadBalancer 타입 Service로 노출합니다.',
    },
    {
      id: 's2',
      title: '인그레스 컨트롤러가 로드 밸런서를 설정한다',
      detail: [
        '인그레스 컨트롤러는 API 서버를 watch하다가 Ingress를 받아 보통 로드 밸런서를 설정해 규칙을 적용합니다. 이상적으로는 모든 컨트롤러가 참조 명세에 맞아야 하지만 실제로는 조금씩 다르게 동작하므로 고른 컨트롤러의 문서를 확인해야 합니다.',
      ],
      enter: enter({ client: { status: 'hidden' }, lb: { status: 'idle', sublabel: '규칙 없음' } }, ['kubectl-api', 'api-ing', 'ctrl-api', 'ctrl-lb', 'lb-svc1', 'lb-svc2', 'svc1-pod1', 'svc2-pod2']),
      events: [
        ev('1', 'api', 'ctrl', 'data', 'watch', '인그레스 컨트롤러가 API 서버에서 Ingress를 받는다', { ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'lb', 'control', '규칙 반영', '컨트롤러가 Ingress 규칙대로 로드 밸런서를 설정한다', { lb: { status: 'active', sublabel: 'IP 하나 · 규칙 반영' } }),
        ev('3', 'lb', 'lb', 'control', 'Address', '컨트롤러가 할당한 로드 밸런서 주소가 Ingress의 Address에 보인다'),
      ],
      note: '어떤 컨트롤러가 Ingress를 맡을지는 `ingressClassName`이 가리키는 IngressClass가 정합니다. 기본 IngressClass는 하나 이하로 둡니다.',
    },
    {
      id: 's3',
      title: '호스트와 경로가 모두 맞으면 그 Service로',
      detail: [
        '단순 팬아웃 예에서는 같은 IP로 들어온 foo.bar.com 요청을 경로에 따라 나눕니다. /foo는 service1의 4200 포트로, /bar는 service2의 8080 포트로 갑니다. 호스트와 경로가 모두 요청과 맞아야 그 백엔드로 갑니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'client', 'lb', 'request', 'GET /foo', '클라이언트가 Host foo.bar.com으로 /foo를 요청한다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'svc1', 'request', '/foo', '로드 밸런서가 호스트와 경로가 맞는 규칙을 따라 service1으로 보낸다', { svc1: { status: 'active' }, ing: { items: [fanout[0], { ...fanout[1], tone: 'committed' }, fanout[2]] } }),
        ev('3', 'svc1', 'pod1', 'request', ':4200', 'service1이 요청을 뒤의 파드로 보낸다', { pod1: { status: 'running' } }),
        ev('4', 'client', 'lb', 'request', 'GET /bar', '같은 IP로 온 /bar 요청은 다른 규칙과 맞는다'),
        ev('5', 'lb', 'svc2', 'request', '/bar', '로드 밸런서가 /bar를 service2의 8080 포트로 보낸다', { svc2: { status: 'active' }, pod2: { status: 'running' } }),
      ],
      note: 'Ingress를 쓰면 하나의 IP로 여러 Service를 받아 로드 밸런서 수를 최소로 유지할 수 있습니다.',
    },
    {
      id: 's4',
      title: '맞는 규칙이 없으면 기본 백엔드로',
      detail: [
        '어느 Ingress의 호스트·경로와도 맞지 않는 요청은 기본 백엔드로 갑니다. 기본 백엔드는 관례적으로 인그레스 컨트롤러의 설정 옵션이고, 없으면 처리 방식은 컨트롤러가 정합니다. 규칙이 없는 Ingress는 모든 트래픽을 `.spec.defaultBackend`로 보냅니다.',
      ],
      enter: enter({ def: { status: 'idle' } }, [...ALL, 'lb-def']),
      events: [
        ev('1', 'client', 'lb', 'request', 'GET /ccc', '클라이언트가 어느 규칙과도 맞지 않는 경로를 요청한다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'lb', 'control', '규칙 없음', '로드 밸런서가 호스트·경로가 맞는 규칙을 찾지 못한다'),
        ev('3', 'lb', 'def', 'request', 'default', '맞지 않는 요청이 기본 백엔드로 간다', { def: { status: 'active' } }),
      ],
      note: '`Resource` 백엔드로 같은 네임스페이스의 다른 리소스를 가리킬 수도 있지만, Service와 함께 지정하면 검증에 실패합니다.',
    },
    {
      id: 's5',
      title: 'Prefix는 경로를 조각 단위로 비교한다',
      detail: [
        '경로마다 `pathType`이 있어야 합니다. `Exact`는 경로 전체가 같아야 맞고, `Prefix`는 `/`로 나눈 조각 단위로 비교합니다. 여러 경로가 맞으면 가장 긴 경로가 먼저이고, 길이가 같으면 `Exact`가 우선합니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'client', 'lb', 'request', '/foo/abc', 'kind 실습에서 클라이언트가 /foo의 하위 경로를 요청한다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'svc1', 'request', 'Prefix 맞음', '조각 foo가 같아 /foo 규칙의 Service로 간다', { svc1: { status: 'active' } }),
        ev('3', 'client', 'lb', 'request', '/foobar', '클라이언트가 /foobar를 요청한다'),
        ev('4', 'lb', 'client', 'error', '404', '조각 foobar가 foo와 달라 맞는 규칙이 없고 404가 돌아온다'),
      ],
      note: '호스트 와일드카드 `*.foo.com`의 `*`는 DNS 레이블 하나만 대신하므로 bar.foo.com과는 맞고 foo.com과는 맞지 않습니다.',
    },
    {
      id: 's6',
      title: 'TLS는 인그레스 지점에서 끝난다',
      detail: [
        'Ingress에 TLS Secret을 지정하면 클라이언트에서 로드 밸런서까지가 TLS로 보호됩니다. Ingress는 TLS 포트로 443 하나만 지원하고 TLS 종료를 인그레스 지점에서 한다고 가정하므로, Service와 파드까지는 평문입니다.',
      ],
      enter: enter({ lb: { label: 'TLS 종료', sublabel: 'testsecret-tls', items: [chip('c', 'tls.crt'), chip('k', 'tls.key')] }, client: { sublabel: 'https-example.foo.com' } }),
      events: [
        ev('1', 'client', 'lb', 'request', '443 TLS', '클라이언트가 443 포트로 TLS 요청을 보낸다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'lb', 'control', 'TLS 종료', '인그레스 지점이 Secret의 인증서로 TLS를 종료한다'),
        ev('3', 'lb', 'svc1', 'request', '평문', '종료된 요청이 평문으로 service1에 간다', { svc1: { status: 'active' } }),
        ev('4', 'svc1', 'pod1', 'request', '평문', 'service1이 평문 요청을 파드로 보낸다', { pod1: { status: 'running' } }),
      ],
      note: '`tls` 절의 `hosts`는 `rules` 절의 `host`와 명시적으로 맞아야 하고, 기본 규칙에는 TLS가 동작하지 않습니다.',
    },
    {
      id: 's7',
      title: 'Gateway API는 역할에 맞춰 리소스를 나눈다',
      detail: [
        'Gateway API는 GatewayClass, Gateway, HTTPRoute 같은 종류로 나뉩니다. Gateway는 정확히 하나의 GatewayClass와 연결되고, HTTPRoute는 `parentRefs`로 Gateway에 붙습니다. 기본적으로 Gateway는 같은 네임스페이스의 라우트만 받습니다.',
      ],
      enter: enter(gw, GW_EDGES),
      events: [
        ev('1', 'ctrl', 'ctrl', 'control', 'GatewayClass', 'GatewayClass가 Gateway를 관리할 게이트웨이 컨트롤러를 나타낸다', { ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'lb', 'control', 'Gateway', '컨트롤러가 80번 포트에서 HTTP를 받는 Gateway에 주소를 할당한다', { lb: { status: 'active' } }),
        ev('3', 'kubectl', 'api', 'command', 'HTTPRoute', '애플리케이션 개발자가 HTTPRoute를 만든다', { api: { status: 'active' } }),
        ev('4', 'api', 'ing', 'data', 'parentRefs', 'HTTPRoute가 Gateway example-gateway에 붙는다', { ing: { status: 'active' } }),
      ],
      note: '공식 문서는 인프라 공급자, 클러스터 운영자, 애플리케이션 개발자라는 역할을 본떠 종류를 나눴다고 설명하지만, 역할과 리소스를 하나씩 짝짓지는 않습니다.',
    },
    {
      id: 's8',
      title: 'Gateway가 Host 헤더와 경로로 백엔드를 고른다',
      detail: [
        '리버스 프록시로 구현된 Gateway에서는 클라이언트가 DNS로 Gateway IP를 알아내 요청을 보내고, 리버스 프록시가 Host 헤더로 Gateway와 HTTPRoute에서 만든 설정을 찾습니다. 선택적으로 매칭과 필터를 거친 뒤 백엔드로 전달합니다.',
      ],
      enter: enter(gw, GW_EDGES),
      events: [
        ev('1', 'client', 'lb', 'request', 'GET /login', '클라이언트가 Host www.example.com으로 Gateway IP에 요청한다', { lb: { status: 'active' } }),
        ev('2', 'lb', 'lb', 'control', 'Host 매칭', '리버스 프록시가 Host 헤더로 HTTPRoute 설정을 찾고 경로를 맞춘다'),
        ev('3', 'lb', 'svc1', 'request', ':8080', '리버스 프록시가 요청을 example-svc의 8080 포트로 전달한다', { svc1: { status: 'active' } }),
        ev('4', 'svc1', 'pod1', 'request', '전달', 'example-svc가 요청을 파드로 보낸다', { pod1: { status: 'running' } }),
      ],
      note: 'Gateway API는 Ingress 종류를 포함하지 않으므로 기존 Ingress는 한 번 변환해야 하고, CRD를 설치하거나 고른 구현의 설치 안내를 따라야 합니다.',
    },
  ],
  summary: {
    points: [
      'Ingress는 클러스터 밖에서 Service로 가는 HTTP·HTTPS 규칙이고, 인그레스 컨트롤러가 있어야 효과가 있습니다.',
      '호스트와 경로가 모두 맞아야 백엔드로 가고, 맞는 규칙이 없으면 기본 백엔드로 갑니다.',
      'Prefix는 조각 단위로 비교하고, 여러 경로가 맞으면 가장 긴 경로, 같으면 Exact가 우선합니다.',
      'TLS는 443 포트 하나로 인그레스 지점에서 종료되고, 안쪽은 평문입니다.',
      'Ingress API는 동결되었고, Gateway API는 GatewayClass, Gateway, HTTPRoute로 나뉜 후속 API입니다.',
    ],
    commands: ['kubectl get ingressclass', 'kubectl describe ingress simple-fanout-example', 'kubectl edit ingress test'],
  },
}

export default lesson
