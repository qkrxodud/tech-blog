// 13편 오토스케일링: HPA와 metrics-server — 사실은 content/k8s-hpa/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'lg', label: 'load-generator', kind: 'client', x: 110, y: 90, w: 190, sublabel: 'busybox:1.28' },
  { id: 'svc', label: 'Service', kind: 'service', x: 340, y: 90, w: 180, sublabel: 'php-apache' },
  { id: 'hpa', label: 'HPA 컨트롤러', kind: 'controller', x: 590, y: 90, w: 230, sublabel: 'kube-controller-manager' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 870, y: 90, w: 200, sublabel: '집계 계층' },
  { id: 'deploy', label: 'Deployment', kind: 'workload', x: 340, y: 280, w: 220, sublabel: 'php-apache · replicas 1' },
  { id: 'ms', label: 'metrics-server', kind: 'monitor', x: 870, y: 280, w: 200, sublabel: 'metrics.k8s.io' },
  { id: 'rs', label: 'ReplicaSet', kind: 'workload', x: 340, y: 450, w: 200, sublabel: '.spec에 따라 파드 증감' },
  { id: 'pods', label: 'php-apache 파드', kind: 'pod', x: 620, y: 450, w: 230, sublabel: '1개 · request 200m' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 870, y: 450, w: 180, sublabel: '노드 (예시)' },
]
type Id = 'lg' | 'svc' | 'hpa' | 'api' | 'deploy' | 'ms' | 'rs' | 'pods' | 'kubelet'
const EDGES = ['lg-svc', 'svc-pods', 'hpa-api', 'api-ms', 'ms-kubelet', 'kubelet-pods', 'hpa-deploy', 'deploy-rs', 'rs-pods']
const CORE = ['hpa-api', 'api-ms', 'ms-kubelet', 'kubelet-pods', 'hpa-deploy', 'deploy-rs', 'rs-pods']

const hpaItems = (target: string, tone: NodeItem['tone'] = 'default') => [chip('t', `TARGET ${target}`, tone), chip('r', 'min 1 · max 10')]
const base: Partial<Record<Id, NodePatch>> = {
  hpa: { items: hpaItems('0% / 50%') },
  pods: { items: [chip('c', 'CPU 0%')] },
  lg: { status: 'hidden' },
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

const LOAD = ['lg-svc', 'svc-pods', ...CORE]
const busy = { lg: { status: 'running' as const }, pods: { items: [chip('c', 'CPU 305%', 'warn')] } }
const seven = { deploy: { sublabel: 'php-apache · replicas 7' }, pods: { status: 'running' as const, sublabel: '7개 · request 200m', items: [chip('c', 'CPU 305%', 'warn')] } }

const lesson: Lesson = {
  id: 'k8s-hpa',
  category: 'k8s-challenge',
  order: 13,
  title: '오토스케일링: HPA와 metrics-server',
  subtitle: 'php-apache 부하 실험을 따라 metrics-server가 모은 CPU 사용률로 HPA가 레플리카 수를 계산하고, 늘리고, 안정화 창을 거쳐 다시 줄이는 흐름을 봅니다.',
  nodes,
  edges: [
    { id: 'lg-svc', from: 'lg', to: 'svc', hidden: true },
    { id: 'svc-pods', from: 'svc', to: 'pods', hidden: true },
    { id: 'hpa-api', from: 'hpa', to: 'api' },
    { id: 'api-ms', from: 'api', to: 'ms', label: 'APIService', dashed: true },
    { id: 'ms-kubelet', from: 'ms', to: 'kubelet', dashed: true },
    { id: 'kubelet-pods', from: 'kubelet', to: 'pods' },
    { id: 'hpa-deploy', from: 'hpa', to: 'deploy', label: 'scale' },
    { id: 'deploy-rs', from: 'deploy', to: 'rs' },
    { id: 'rs-pods', from: 'rs', to: 'pods' },
  ],
  intro: {
    problem: '부하에 맞춰 파드 수를 바꾸려면 누군가 메트릭을 보고 레플리카 수를 계산해 Deployment에 적어야 하고, 메트릭이 출렁일 때마다 파드가 늘었다 줄었다 해서는 안 됩니다.',
    why: [
      'HorizontalPodAutoscaler는 kube-controller-manager에서 주기적으로 도는 제어 루프로, metrics API에서 읽은 현재 메트릭과 목표 메트릭의 비율로 원하는 레플리카 수를 계산해 scale 서브리소스에 적습니다. 축소에는 안정화 창을 두어 출렁임을 줄입니다.',
    ],
    goals: [
      'kubelet에서 리소스 메트릭을 모아 APIService로 노출하는 metrics-server',
      '기본 15초마다 대상과 파드를 찾고 메트릭을 읽는 HPA 제어 루프',
      'ceil(현재 레플리카 × 현재 값 ÷ 목표값) 계산식과 허용 오차',
      'scale 서브리소스에서 Deployment, ReplicaSet, 파드로 이어지는 확장',
      '축소 안정화 창과 기본 behavior',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'php-apache에 HPA를 만든다',
      detail: [
        '`kubectl autoscale deployment php-apache --cpu=50% --min=1 --max=10`은 파드를 1개에서 10개 사이로 유지하면서 평균 CPU 사용률 50%를 목표로 하는 HPA를 만듭니다. 파드마다 200 밀리코어를 요청하므로 평균 100 밀리코어가 목표입니다.',
      ],
      enter: enter({ hpa: { items: [] } }),
      events: [
        ev('0s', 'hpa', 'hpa', 'control', 'HPA 생성', 'kubectl autoscale이 php-apache Deployment를 대상으로 HPA를 만든다', { hpa: { status: 'active', items: hpaItems('0% / 50%') } }),
        ev('0s', 'hpa', 'deploy', 'control', 'scaleTargetRef', 'HPA가 scaleTargetRef로 php-apache Deployment를 가리킨다', { deploy: { status: 'active' } }),
        ev('18s', 'pods', 'pods', 'data', 'CPU 0%', '요청을 보내는 클라이언트가 없어 파드의 CPU 사용률이 0%다', { pods: { status: 'running' } }),
      ],
      note: 'HPA는 Deployment, StatefulSet처럼 스케일할 수 있는 리소스에만 적용되고 DaemonSet에는 적용되지 않습니다.',
    },
    {
      id: 's2',
      title: 'metrics-server가 kubelet에서 메트릭을 모은다',
      detail: [
        'metrics-server는 따로 띄우는 애드온으로, kubelet들에서 리소스 메트릭을 모으고 APIService로 `metrics.k8s.io` API를 등록해 쿠버네티스 API로 노출합니다. API 집계 계층이 켜져 있어야 합니다.',
      ],
      enter: enter({}),
      events: [
        ev('0s', 'kubelet', 'pods', 'data', '사용량', 'kubelet이 노드에서 도는 파드의 리소스 사용량을 가진다', { kubelet: { status: 'active' } }),
        ev('0s', 'ms', 'kubelet', 'request', '수집', 'metrics-server가 kubelet에서 리소스 메트릭을 모은다', { ms: { status: 'active' } }),
        ev('0s', 'api', 'ms', 'control', 'APIService', 'kube-apiserver가 APIService를 보고 metrics.k8s.io 요청을 metrics-server로 넘긴다', { api: { status: 'active' } }),
      ],
      note: 'HPA는 리소스 메트릭으로 `metrics.k8s.io/v1beta1`을 지원합니다. 커스텀·외부 메트릭은 어댑터 API 서버가 제공합니다.',
    },
    {
      id: 's3',
      title: '제어 루프가 대상과 파드를 찾고 메트릭을 읽는다',
      detail: [
        'HPA 컨트롤러는 `--horizontal-pod-autoscaler-sync-period`(기본 15초)마다 한 번 돕니다. `scaleTargetRef`로 대상을 찾고, 대상의 `.spec.selector` 레이블로 파드를 고른 뒤, resource metrics API에서 파드별 CPU를 읽어 request 대비 사용률의 평균을 냅니다.',
      ],
      enter: enter({}),
      events: [
        ev('15s', 'hpa', 'hpa', 'control', '주기 시작', 'HPA 컨트롤러가 기본 15초 주기로 루프를 시작한다', { hpa: { status: 'active' } }),
        ev('15s', 'hpa', 'deploy', 'request', '.spec.selector', 'HPA 컨트롤러가 대상 Deployment의 selector 레이블로 파드를 고른다', { deploy: { status: 'active' } }),
        ev('15s', 'hpa', 'api', 'request', 'metrics.k8s.io', 'HPA 컨트롤러가 API 서버에 고른 파드의 CPU 메트릭을 요청한다', { api: { status: 'active' } }),
        ev('15s', 'ms', 'hpa', 'response', '평균 0%', 'metrics-server의 값으로 request 대비 평균 사용률을 구한다', { ms: { status: 'active' } }),
      ],
      note: 'request가 빠진 컨테이너가 있으면 그 파드의 사용률이 정의되지 않아 HPA는 그 메트릭으로 조치하지 않습니다.',
    },
    {
      id: 's4',
      title: '부하를 걸면 CPU가 305%까지 오른다',
      detail: [
        '다른 터미널에서 load-generator 파드가 무한 루프로 php-apache 서비스에 요청을 보냅니다. 1분쯤 지나면 HPA의 TARGET이 305% / 50%로 오르고, 아직 REPLICAS는 1입니다.',
      ],
      enter: enter({ lg: { status: 'idle' } }, LOAD),
      events: [
        ev('0s', 'lg', 'svc', 'request', 'wget', 'load-generator가 php-apache 서비스로 요청을 계속 보낸다', { lg: { status: 'running' }, svc: { status: 'active' } }),
        ev('0s', 'svc', 'pods', 'request', '요청', 'Service가 요청을 php-apache 파드로 보낸다', { pods: { status: 'active' } }),
        ev('1m', 'pods', 'pods', 'data', 'CPU 305%', '파드의 CPU 사용량이 request의 305%까지 오른다', busy),
        ev('1m', 'ms', 'hpa', 'response', 'TARGET 305%', 'HPA가 다음 주기에 평균 305%를 읽는다', { hpa: { status: 'active', items: hpaItems('305% / 50%', 'warn') } }),
      ],
    },
    {
      id: 's5',
      title: '비율로 원하는 레플리카 수를 계산한다',
      detail: [
        '원하는 레플리카 수는 ceil(현재 레플리카 × 현재 값 ÷ 목표값)입니다. 워크스루 값을 넣으면 ceil(1 × 305 ÷ 50) = ceil(6.1) = 7입니다. 비율이 허용 오차(기본 0.1) 안이면 스케일을 건너뜁니다.',
      ],
      enter: enter({ ...busy, hpa: { items: hpaItems('305% / 50%', 'warn') } }, LOAD),
      events: [
        ev('1m', 'hpa', 'hpa', 'control', '비율 6.1', 'HPA 컨트롤러가 현재 305%를 목표 50%로 나눠 비율 6.1을 얻는다', { hpa: { status: 'active' } }),
        ev('1m', 'hpa', 'hpa', 'control', '허용 오차 밖', '비율이 1.0에서 허용 오차 0.1보다 멀어 스케일을 진행한다'),
        ev('1m', 'hpa', 'hpa', 'control', 'ceil → 7', 'HPA 컨트롤러가 1 × 6.1을 올림해 원하는 레플리카 7을 정한다', { hpa: { items: [...hpaItems('305% / 50%', 'warn'), chip('d', 'desired 7', 'new')] } }),
      ],
      note: '메트릭을 여러 개 지정하면 메트릭마다 계산해 가장 큰 레플리카 수를 고르고, maxReplicas를 넘지 않게 합니다.',
    },
    {
      id: 's6',
      title: 'scale 서브리소스를 바꾸면 파드가 늘어난다',
      detail: [
        'HPA는 Deployment의 `scale` 서브리소스로 레플리카 수만 바꿉니다. Deployment가 ReplicaSet을 갱신하고, ReplicaSet이 바뀐 `.spec`에 따라 파드를 더합니다. 이렇게 Deployment가 레플리카 7개로 늘어납니다.',
      ],
      enter: enter({ ...busy, hpa: { items: hpaItems('305% / 50%', 'warn') } }, LOAD),
      events: [
        ev('1m', 'hpa', 'deploy', 'request', 'replicas 7', 'HPA 컨트롤러가 scale 서브리소스로 Deployment의 레플리카를 7로 바꾼다', { deploy: { status: 'active', sublabel: 'php-apache · replicas 7' } }),
        ev('1m', 'deploy', 'rs', 'control', 'ReplicaSet 갱신', 'Deployment가 ReplicaSet의 레플리카 수를 갱신한다', { rs: { status: 'active' } }),
        ev('1m', 'rs', 'pods', 'control', '파드 추가', 'ReplicaSet이 파드를 더해 7개를 맞춘다', { pods: { status: 'running', sublabel: '7개 · request 200m' } }),
        ev('3m', 'pods', 'pods', 'data', '7/7', 'kubectl get deployment php-apache가 READY 7/7을 보여 준다'),
      ],
      note: '아직 준비되지 않은 새 파드는 CPU 계산에서 따로 두고, 확장일 때는 목표의 0%를 쓴다고 보수적으로 가정합니다.',
    },
    {
      id: 's7',
      title: '부하를 멈춰도 안정화 창 동안은 바로 줄지 않는다',
      detail: [
        '`<Ctrl> + C`로 부하를 멈추면 CPU 사용률이 0%로 떨어집니다. 축소에는 안정화 창이 있어서 HPA는 지난 5분 동안 기록한 권고값 중 가장 큰 값을 따르고, 그래서 축소는 천천히 일어납니다.',
      ],
      enter: enter({ ...seven, hpa: { items: hpaItems('305% / 50%', 'warn') } }, CORE),
      events: [
        ev('0s', 'pods', 'pods', 'data', 'CPU 0%', '부하가 멈춰 파드의 CPU 사용률이 0%로 떨어진다', { pods: { items: [chip('c', 'CPU 0%')] } }),
        ev('15s', 'ms', 'hpa', 'response', 'TARGET 0%', 'HPA가 평균 사용률 0%를 읽는다', { hpa: { status: 'active', items: hpaItems('0% / 50%') } }),
        ev('15s', 'hpa', 'hpa', 'control', '창 안 최댓값', 'HPA 컨트롤러가 지난 300초 권고값 중 가장 큰 값을 따라 레플리카를 유지한다', { hpa: { items: [...hpaItems('0% / 50%'), chip('w', 'window 300s', 'warn')] } }),
      ],
      note: '창 길이는 `--horizontal-pod-autoscaler-downscale-stabilization`(기본 5분) 또는 behavior의 `stabilizationWindowSeconds`로 정합니다.',
    },
    {
      id: 's8',
      title: '창이 지나면 레플리카가 다시 1개로 줄어든다',
      detail: [
        '기본 behavior에서 축소는 300초 안정화 창을 거친 뒤 15초마다 현재 레플리카의 100%까지 줄일 수 있어 최소 레플리카 수까지 내려갑니다. 워크스루에서는 HPA가 레플리카 수를 다시 1개로 줄였습니다.',
      ],
      enter: enter({ ...seven, pods: { status: 'running', sublabel: '7개 · request 200m', items: [chip('c', 'CPU 0%')] } }, CORE),
      events: [
        ev('5m', 'hpa', 'deploy', 'request', 'replicas 1', 'HPA 컨트롤러가 scale 서브리소스로 레플리카를 최솟값 1로 바꾼다', { hpa: { status: 'active' }, deploy: { status: 'active', sublabel: 'php-apache · replicas 1' } }),
        ev('5m', 'deploy', 'rs', 'control', 'ReplicaSet 갱신', 'Deployment가 ReplicaSet의 레플리카 수를 1로 갱신한다', { rs: { status: 'active' } }),
        ev('5m', 'rs', 'pods', 'control', '파드 정리', 'ReplicaSet이 파드를 줄여 1개만 남긴다', { pods: { sublabel: '1개 · request 200m' } }),
      ],
      note: 'behavior의 정책으로 축소 속도를 제한하거나 `selectPolicy: Disabled`로 축소를 끌 수 있습니다.',
    },
  ],
  summary: {
    points: [
      'HPA는 kube-controller-manager에서 기본 15초마다 도는 제어 루프로, Deployment의 scale 서브리소스로 레플리카 수만 바꿉니다.',
      'metrics-server는 kubelet에서 리소스 메트릭을 모아 APIService로 metrics.k8s.io API를 노출합니다.',
      '원하는 레플리카 수는 ceil(현재 레플리카 × 현재 값 ÷ 목표값)이고, 비율이 허용 오차 0.1 안이면 건너뜁니다.',
      '준비 안 된 파드와 빠진 메트릭은 보수적인 값으로 다시 계산해 스케일 폭을 줄입니다.',
      '축소는 기본 300초 안정화 창을 거치고, 확장은 안정화 창 없이 바로 일어납니다.',
    ],
    commands: ['kubectl autoscale deployment php-apache --cpu=50% --min=1 --max=10', 'kubectl get hpa php-apache --watch', 'kubectl get apiservice v1beta1.metrics.k8s.io'],
  },
}

export default lesson
