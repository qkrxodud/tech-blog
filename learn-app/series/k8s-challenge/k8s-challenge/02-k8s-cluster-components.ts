// 2편 클러스터 구성 요소: 컨트롤 플레인과 노드 — 사실은 content/k8s-cluster-components/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'cm', label: 'kube-controller-manager', kind: 'controller', x: 170, y: 80, w: 250, sublabel: '컨트롤러 실행' },
  { id: 'sched', label: 'kube-scheduler', kind: 'scheduler', x: 170, y: 230, w: 210, sublabel: '파드에 노드 배정' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 500, y: 160, w: 200, sublabel: '컨트롤 플레인의 앞단' },
  { id: 'etcd', label: 'etcd', kind: 'etcd', x: 820, y: 150, w: 230, h: 110, sublabel: '모든 클러스터 데이터' },
  { id: 'ccm', label: 'cloud-controller-manager', kind: 'controller', x: 820, y: 320, w: 260, sublabel: '선택 사항 · 클라우드 연동' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 170, y: 430, w: 190, sublabel: '노드 (예시)' },
  { id: 'runtime', label: '컨테이너 런타임', kind: 'daemon', x: 440, y: 430, w: 180, sublabel: 'containerd, CRI-O 등' },
  { id: 'pod', label: '새 파드', kind: 'pod', x: 700, y: 430, w: 180, sublabel: '노드 (예시)' },
  { id: 'proxy', label: 'kube-proxy', kind: 'proxy', x: 440, y: 545, w: 180, sublabel: '선택 사항 · 네트워크 규칙' },
  { id: 'dns', label: 'DNS 애드온', kind: 'pod', x: 880, y: 545, w: 180, sublabel: 'kube-system' },
]
type Id = 'cm' | 'sched' | 'api' | 'etcd' | 'ccm' | 'kubelet' | 'runtime' | 'pod' | 'proxy' | 'dns'
const EDGES = ['cm-api', 'sched-api', 'api-etcd', 'kubelet-api', 'kubelet-runtime', 'runtime-pod', 'proxy-pod', 'ccm-api', 'dns-pod']
const CORE = ['cm-api', 'sched-api', 'api-etcd', 'kubelet-api', 'kubelet-runtime', 'runtime-pod']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  etcd: { items: [chip('dep', 'Deployment')] },
  pod: { status: 'hidden' },
  ccm: { status: 'hidden' },
  dns: { status: 'hidden' },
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

const podNoNode = [chip('dep', 'Deployment'), chip('pod', 'Pod · 노드 없음', 'warn')]
const podBound = [chip('dep', 'Deployment'), chip('pod', 'Pod · 노드 배정', 'committed')]

const lesson: Lesson = {
  id: 'k8s-cluster-components',
  category: 'k8s-challenge',
  order: 2,
  title: '클러스터 구성 요소: 컨트롤 플레인과 노드',
  subtitle: 'replicas가 모자랄 때 새 파드가 뜨기까지 컨트롤러, API 서버, etcd, 스케줄러, kubelet이 맡는 일을 따라가며 클러스터 구성 요소를 정리합니다.',
  nodes,
  edges: [
    { id: 'cm-api', from: 'cm', to: 'api' },
    { id: 'sched-api', from: 'sched', to: 'api', label: 'watch', dashed: true },
    { id: 'api-etcd', from: 'api', to: 'etcd' },
    { id: 'kubelet-api', from: 'kubelet', to: 'api', dashed: true },
    { id: 'kubelet-runtime', from: 'kubelet', to: 'runtime' },
    { id: 'runtime-pod', from: 'runtime', to: 'pod' },
    { id: 'proxy-pod', from: 'proxy', to: 'pod', label: '네트워크 규칙', dashed: true, hidden: true },
    { id: 'ccm-api', from: 'ccm', to: 'api', dashed: true, hidden: true },
    { id: 'dns-pod', from: 'dns', to: 'pod', label: 'DNS 검색', dashed: true, hidden: true },
  ],
  intro: {
    problem: '쿠버네티스 클러스터에는 kube-apiserver, etcd, kube-scheduler, kube-controller-manager, kubelet, kube-proxy 같은 컴포넌트가 여럿 있어서, 이름만 외우면 서로 어떻게 이어지는지 보이지 않습니다.',
    why: [
      '컨트롤 플레인은 클러스터 전체의 상태를 관리하고, 노드는 파드를 실행합니다. 컨트롤러, 스케줄러, kubelet은 모두 컨트롤 플레인의 앞단인 API 서버와 이어져 있고, 클러스터의 데이터는 그 뒤의 etcd에 저장됩니다.',
    ],
    goals: [
      '컨트롤 플레인과 워커 노드로 이루어진 클러스터',
      'API 서버를 거쳐 etcd에 저장되는 새 파드',
      '노드 없는 파드를 watch해 노드를 고르는 kube-scheduler',
      'PodSpec대로 컨테이너를 띄우는 kubelet과 컨테이너 런타임',
      'kube-proxy, cloud-controller-manager, 애드온의 자리',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '클러스터는 컨트롤 플레인과 노드로 이루어진다',
      detail: [
        '쿠버네티스 클러스터는 컨트롤 플레인과 워커 노드들로 구성됩니다. 워커 노드는 애플리케이션 워크로드를 이루는 파드를 호스팅하고, 컨트롤 플레인은 워커 노드와 파드를 관리합니다. 모든 클러스터에는 최소 하나의 워커 노드가 필요합니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'api', 'api', 'control', '컨트롤 플레인', '컨트롤 플레인이 클러스터 전체의 상태를 관리한다', { api: { status: 'active' }, cm: { status: 'active' }, sched: { status: 'active' }, etcd: { status: 'active' } }),
        ev('2', 'kubelet', 'kubelet', 'control', '워커 노드', '워커 노드가 애플리케이션 워크로드를 이루는 파드를 호스팅한다', { kubelet: { status: 'active' }, runtime: { status: 'active' } }),
        ev('3', 'kubelet', 'api', 'control', '연결', '노드의 kubelet이 컨트롤 플레인의 API 서버와 이어진다'),
      ],
      note: '프로덕션 환경에서는 컨트롤 플레인을 여러 대의 컴퓨터에 걸쳐 실행하고 노드도 여러 대를 두어 장애 허용성과 고가용성을 확보합니다.',
    },
    {
      id: 's2',
      title: 'API 서버가 앞단이고, 데이터는 etcd에 있다',
      detail: [
        'kube-apiserver는 쿠버네티스 HTTP API를 노출하는 컨트롤 플레인의 앞단입니다. etcd는 일관성과 고가용성을 갖춘 키-값 저장소로, API 서버의 모든 데이터를 담습니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'api', 'api', 'control', 'HTTP API', 'kube-apiserver가 쿠버네티스 HTTP API를 노출한다', { api: { status: 'active' } }),
        ev('2', 'api', 'etcd', 'data', '저장', 'API 서버가 받은 데이터를 etcd에 저장한다', { etcd: { status: 'active' } }),
        ev('3', 'etcd', 'etcd', 'control', '백업 계획', 'etcd를 저장소로 쓰는 클러스터가 데이터 백업 계획을 세워 둔다'),
      ],
      note: 'kube-apiserver는 인스턴스를 더 배포하는 방식으로 수평 확장하고, 여러 인스턴스 사이에 트래픽을 나눠 보낼 수 있습니다.',
    },
    {
      id: 's3',
      title: 'replicas가 모자라면 컨트롤 플레인이 새 파드를 시작한다',
      detail: [
        '컨트롤 플레인은 클러스터 이벤트를 감지해 대응합니다. 예를 들어 Deployment의 `replicas` 필드가 충족되지 않으면 새 파드를 시작합니다. 컨트롤러는 kube-controller-manager 안에서 돌고, 데이터는 API 서버를 거쳐 etcd에 저장됩니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'cm', 'cm', 'control', 'replicas 미충족', '컨트롤 플레인이 Deployment의 replicas가 충족되지 않은 것을 감지한다', { cm: { status: 'active' } }),
        ev('2', 'cm', 'api', 'request', '새 파드', '컨트롤러가 새 파드가 필요하다고 API 서버에 기록한다', { api: { status: 'active' } }),
        ev('3', 'api', 'etcd', 'data', 'Pod 저장', 'API 서버가 아직 노드가 없는 파드를 etcd에 저장한다', { etcd: { status: 'active', items: podNoNode } }),
      ],
      note: 'kube-controller-manager는 Node, Job, EndpointSlice, ServiceAccount 같은 여러 컨트롤러를 하나의 바이너리, 하나의 프로세스로 실행합니다.',
    },
    {
      id: 's4',
      title: '스케줄러가 노드 없는 파드에 노드를 고른다',
      detail: [
        'kube-scheduler는 새로 만들어졌지만 노드가 배정되지 않은 파드를 watch하고, 리소스 요구사항, 정책 제약, affinity, 데이터 지역성 같은 요소를 따져 그 파드를 실행할 노드를 고릅니다.',
      ],
      enter: enter({ etcd: { items: podNoNode } }),
      events: [
        ev('1', 'api', 'sched', 'data', '노드 없는 파드', 'kube-scheduler가 watch하던 API 서버에서 노드 없는 파드를 본다', { sched: { status: 'active' } }),
        ev('2', 'sched', 'sched', 'control', '노드 선택', 'kube-scheduler가 스케줄링 요소를 따져 노드 하나를 고른다'),
        ev('3', 'sched', 'api', 'request', '노드 배정', 'kube-scheduler가 고른 노드를 파드에 배정한다', { api: { status: 'active' } }),
        ev('4', 'api', 'etcd', 'data', '저장', 'API 서버가 노드가 배정된 파드를 etcd에 저장한다', { etcd: { status: 'active', items: podBound } }),
      ],
    },
    {
      id: 's5',
      title: 'kubelet이 컨테이너 런타임으로 파드를 띄운다',
      detail: [
        'kubelet은 각 노드에서 도는 에이전트로, 전달받은 PodSpec에 적힌 컨테이너가 실행 중이고 정상인지 확인합니다. 컨테이너의 실행과 생명주기는 컨테이너 런타임이 관리합니다.',
      ],
      enter: enter({ etcd: { items: podBound } }),
      events: [
        ev('1', 'api', 'kubelet', 'data', 'PodSpec', '배정된 노드의 kubelet이 API 서버에서 파드의 PodSpec을 받는다', { kubelet: { status: 'active' } }),
        ev('2', 'kubelet', 'runtime', 'request', '컨테이너 실행', 'kubelet이 컨테이너 런타임에 파드의 컨테이너 실행을 맡긴다', { runtime: { status: 'active' } }),
        ev('3', 'runtime', 'pod', 'data', '실행', '컨테이너 런타임이 파드의 컨테이너를 실행한다', { pod: { status: 'running', sublabel: '실행 중' } }),
        ev('4', 'kubelet', 'kubelet', 'control', '정상 확인', 'kubelet이 컨테이너가 실행 중이고 정상인지 확인한다'),
      ],
      note: 'kubelet은 쿠버네티스가 만들지 않은 컨테이너는 관리하지 않습니다.',
    },
    {
      id: 's6',
      title: 'kube-proxy가 Service용 네트워크 규칙을 유지한다',
      detail: [
        'kube-proxy는 각 노드에서 도는 네트워크 프록시로 Service 개념의 일부를 구현합니다. 노드에 네트워크 규칙을 유지해 클러스터 안팎에서 파드로 통신할 수 있게 하고, 운영체제의 패킷 필터링 계층이 없으면 트래픽을 직접 전달합니다.',
      ],
      enter: enter({ etcd: { items: podBound }, pod: { status: 'running', sublabel: '실행 중' } }, [...CORE, 'proxy-pod']),
      events: [
        ev('1', 'proxy', 'proxy', 'control', '규칙 유지', 'kube-proxy가 노드에 네트워크 규칙을 유지한다', { proxy: { status: 'active' } }),
        ev('2', 'proxy', 'pod', 'data', '트래픽', '클러스터 안팎의 트래픽이 네트워크 규칙을 따라 파드에 닿는다', { pod: { status: 'active' } }),
      ],
      note: 'Service 패킷 전달을 스스로 구현하는 네트워크 플러그인을 쓰면 kube-proxy를 실행하지 않아도 됩니다.',
    },
    {
      id: 's7',
      title: '클라우드 연동은 cloud-controller-manager가 맡는다',
      detail: [
        'cloud-controller-manager는 클러스터를 클라우드 공급자의 API에 연결하고, 클라우드 공급자에 특화된 컨트롤러만 실행합니다. 온프레미스나 개인 PC의 학습 환경에서 실행하는 클러스터에는 이 컴포넌트가 없습니다.',
      ],
      enter: enter({ etcd: { items: podBound }, pod: { status: 'running', sublabel: '실행 중' }, ccm: { status: 'idle' } }, [...CORE, 'ccm-api']),
      events: [
        ev('1', 'ccm', 'ccm', 'control', '클라우드 API', 'cloud-controller-manager가 클러스터를 클라우드 공급자 API에 연결한다', { ccm: { status: 'active', items: [chip('n', 'Node controller'), chip('r', 'Route controller'), chip('s', 'Service controller')] } }),
        ev('2', 'ccm', 'api', 'control', '분리', '클라우드와 상호작용하는 컨트롤러가 클러스터와만 상호작용하는 컴포넌트에서 떨어져 나온다'),
        ev('3', 'ccm', 'ccm', 'error', '없음', '온프레미스나 개인 PC 클러스터에서는 cloud-controller-manager가 없다', { ccm: { status: 'removed', sublabel: '온프레미스 · 개인 PC에는 없음' } }),
      ],
      note: '클라우드 연동 로직을 떼어 낸 덕분에 클라우드 공급자는 쿠버네티스 프로젝트와 다른 속도로 기능을 출시할 수 있습니다.',
    },
    {
      id: 's8',
      title: '애드온은 kube-system 네임스페이스에 모인다',
      detail: [
        '애드온은 DaemonSet, Deployment 같은 쿠버네티스 리소스로 클러스터 기능을 구현하고, 네임스페이스 리소스는 `kube-system`에 속합니다. 다른 애드온은 꼭 필요하지 않지만 클러스터 DNS는 모든 클러스터에 있어야 합니다.',
      ],
      enter: enter({ etcd: { items: podBound }, pod: { status: 'running', sublabel: '실행 중' }, dns: { status: 'idle' } }, [...CORE, 'dns-pod']),
      events: [
        ev('1', 'dns', 'dns', 'control', 'DNS 레코드', '클러스터 DNS가 쿠버네티스 Service에 대한 DNS 레코드를 제공한다', { dns: { status: 'active' } }),
        ev('2', 'dns', 'pod', 'data', 'DNS 검색', '쿠버네티스가 시작한 컨테이너가 이 DNS 서버를 DNS 검색에 자동으로 포함한다', { pod: { status: 'active' } }),
        ev('3', 'api', 'api', 'control', '정적 파드', 'kubeadm 같은 도구가 컨트롤 플레인 컴포넌트를 kubelet이 관리하는 정적 파드로 띄운다', { api: { status: 'active', sublabel: '정적 파드 · kube-system' } }),
      ],
      note: '`kubectl get pods -n kube-system`으로 보면 etcd, kube-apiserver, kube-controller-manager, kube-scheduler 정적 파드와 coredns, kube-proxy 파드를 볼 수 있습니다.',
    },
  ],
  summary: {
    points: [
      '클러스터는 파드를 관리하는 컨트롤 플레인과 파드를 실행하는 워커 노드로 이루어집니다.',
      'kube-apiserver는 컨트롤 플레인의 앞단이고, 클러스터의 모든 데이터는 etcd에 저장됩니다.',
      'replicas가 모자라면 컨트롤 플레인이 새 파드를 시작합니다. kube-scheduler는 노드 없는 파드에 노드를 고르고, kubelet은 컨테이너 런타임으로 컨테이너를 실행합니다.',
      'kube-proxy는 Service용 네트워크 규칙을 유지하고, cloud-controller-manager는 클라우드에서만 있으며, 애드온은 kube-system에 모입니다.',
      '컨트롤 플레인은 전통적인 배포, 정적 파드, 셀프 호스팅, 매니지드 서비스 등 여러 방식으로 배포할 수 있습니다.',
    ],
    commands: ['kubectl get nodes -o wide', 'kubectl get pods -n kube-system'],
  },
}

export default lesson
