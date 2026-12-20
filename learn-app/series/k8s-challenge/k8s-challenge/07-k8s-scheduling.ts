// 7편 스케줄링: requests·limits, 어피니티, 테인트 — 사실은 content/k8s-scheduling/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'pod', label: '새 파드', kind: 'pod', x: 140, y: 110, w: 220, sublabel: '노드 배정 없음' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 140, y: 330, w: 220, sublabel: '바인딩을 받는다' },
  { id: 'sched', label: 'kube-scheduler', kind: 'scheduler', x: 480, y: 120, w: 260, h: 130, sublabel: '필터링 → 점수 매기기' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 480, y: 470, w: 240, sublabel: '컨테이너 런타임 · cgroups' },
  { id: 'cp', label: 'lab-control-plane', kind: 'node', x: 840, y: 110, w: 270, sublabel: 'NoSchedule 테인트' },
  { id: 'w1', label: 'lab-worker', kind: 'node', x: 840, y: 290, w: 270, sublabel: '워커 (예시)' },
  { id: 'w2', label: 'lab-worker2', kind: 'node', x: 840, y: 470, w: 270, sublabel: '워커 (예시)' },
]
type Id = 'pod' | 'api' | 'sched' | 'kubelet' | 'cp' | 'w1' | 'w2'
const EDGES = ['pod-api', 'sched-api', 'sched-cp', 'sched-w1', 'sched-w2', 'api-kubelet', 'kubelet-w1']
const CORE = ['pod-api', 'sched-api']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  pod: { items: [chip('req', 'requests cpu 250m · memory 64Mi')] },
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

const FILTER = [...CORE, 'sched-cp', 'sched-w1', 'sched-w2']
const filtered: Partial<Record<Id, NodePatch>> = {
  cp: { status: 'removed', sublabel: '테인트로 제외' },
  w2: { status: 'removed', sublabel: 'requests 합이 용량 초과 (예시)' },
  w1: { sublabel: '실행 가능한 노드' },
}
const bound: Partial<Record<Id, NodePatch>> = {
  ...filtered,
  pod: { sublabel: 'lab-worker에 바인딩' },
  w1: { status: 'running', sublabel: '파드 실행 중', items: [chip('p', '새 파드', 'committed')] },
}

const lesson: Lesson = {
  id: 'k8s-scheduling',
  category: 'k8s-challenge',
  order: 7,
  title: '스케줄링: requests·limits, 어피니티, 테인트',
  subtitle: 'kube-scheduler가 노드 없는 파드를 필터링과 점수 매기기로 노드에 바인딩하고, requests·어피니티·테인트가 그 과정에 끼어드는 자리를 따라갑니다.',
  nodes,
  edges: [
    { id: 'pod-api', from: 'pod', to: 'api' },
    { id: 'sched-api', from: 'sched', to: 'api', label: 'watch', dashed: true },
    { id: 'sched-cp', from: 'sched', to: 'cp', dashed: true, hidden: true },
    { id: 'sched-w1', from: 'sched', to: 'w1', dashed: true, hidden: true },
    { id: 'sched-w2', from: 'sched', to: 'w2', dashed: true, hidden: true },
    { id: 'api-kubelet', from: 'api', to: 'kubelet', hidden: true },
    { id: 'kubelet-w1', from: 'kubelet', to: 'w1', hidden: true },
  ],
  intro: {
    problem: '파드를 만들면 어느 노드에서 실행될지는 kube-scheduler가 정합니다. requests, nodeSelector, 어피니티, 테인트처럼 설정 이름이 많아서, 각각이 스케줄링의 어느 단계에 영향을 주는지 섞이기 쉽습니다.',
    why: [
      'kube-scheduler는 필터링으로 실행 가능한 노드를 남기고, 점수 매기기로 그중 가장 높은 노드를 고른 뒤 API 서버에 바인딩을 알립니다. required 규칙과 NoSchedule은 맞지 않는 노드를 거르고, preferred 규칙과 PreferNoSchedule은 되도록 고르거나 피하게 합니다.',
    ],
    goals: [
      '노드 없는 파드를 watch하는 kube-scheduler',
      'requests 합으로 노드를 거르는 필터링',
      'NoSchedule 테인트와 톨러레이션',
      'required는 거르고 preferred는 weight를 더하는 노드 어피니티',
      'kubelet이 cgroups로 거는 limits와 NoExecute 축출',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '스케줄러는 노드 없는 파드를 watch한다',
      detail: [
        '스케줄링은 kubelet이 파드를 실행할 수 있도록 파드를 노드에 맞춰 주는 일입니다. kube-scheduler는 노드가 배정되지 않은 새 파드를 watch하고, 발견한 파드마다 실행될 가장 좋은 노드를 찾습니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'pod', 'api', 'request', '파드 생성', '사용자가 requests를 적은 파드를 API 서버에 만든다', { api: { status: 'active' } }),
        ev('2', 'api', 'sched', 'data', '노드 없는 파드', 'kube-scheduler가 watch하던 API 서버에서 노드 없는 파드를 발견한다', { sched: { status: 'active' }, pod: { status: 'active' } }),
        ev('3', 'sched', 'sched', 'control', 'feasible 노드', 'kube-scheduler가 스케줄링 요구사항을 만족하는 노드를 찾기 시작한다'),
      ],
      note: '맞는 노드가 하나도 없으면 파드는 배치될 수 있을 때까지 스케줄되지 않은 상태로 남습니다.',
    },
    {
      id: 's2',
      title: '필터링: requests 합이 용량을 넘는 노드는 빠진다',
      detail: [
        '스케줄러는 스케줄된 파드들의 요청 합이 노드 용량보다 작도록 보장합니다. 실제 사용량이 아주 낮아도 새 파드의 요청을 더해 용량을 넘으면 그 노드에는 두지 않습니다.',
      ],
      enter: enter({ sched: { status: 'active' } }, FILTER),
      events: [
        ev('1', 'sched', 'w1', 'control', 'requests 합', 'kube-scheduler가 lab-worker의 요청 합에 새 파드 요청을 더해 용량과 비교한다', { w1: { status: 'active', sublabel: '용량 안 · 통과' } }),
        ev('2', 'sched', 'w2', 'control', 'requests 합', 'kube-scheduler가 lab-worker2에서도 같은 비교를 한다', { w2: { status: 'active' } }),
        ev('3', 'w2', 'sched', 'error', '용량 초과', '요청 합이 용량을 넘는 노드가 필터링에서 빠진다', { w2: { status: 'removed', sublabel: 'requests 합이 용량 초과 (예시)' }, w1: { status: 'idle', sublabel: '실행 가능한 노드' } }),
      ],
      note: '실제 사용량을 보지 않는 것은 하루 중 요청이 몰리는 시간처럼 나중에 사용량이 늘 때 리소스가 모자라는 일을 막기 위해서입니다.',
    },
    {
      id: 's3',
      title: '필터링: 용인하지 않는 NoSchedule 테인트가 있으면 빠진다',
      detail: [
        '테인트는 노드가 파드를 밀어내게 합니다. kind 클러스터의 control-plane 노드에는 NoSchedule 테인트가 있어서, 맞는 톨러레이션이 없는 일반 파드는 필터링에서 이 노드가 빠지고 워커에만 배치됩니다.',
      ],
      enter: enter({ sched: { status: 'active' }, w2: filtered.w2, w1: filtered.w1 }, FILTER),
      events: [
        ev('1', 'sched', 'cp', 'control', '테인트 확인', 'kube-scheduler가 lab-control-plane의 NoSchedule 테인트를 확인한다', { cp: { status: 'active', items: [chip('t', 'control-plane:NoSchedule', 'warn')] } }),
        ev('2', 'cp', 'sched', 'error', '톨러레이션 없음', '맞는 톨러레이션이 없는 파드라 이 노드가 필터링에서 빠진다', { cp: { status: 'removed', sublabel: '테인트로 제외', items: [chip('t', 'control-plane:NoSchedule', 'warn')] } }),
        ev('3', 'pod', 'pod', 'control', '톨러레이션', '키·효과가 같고 Exists이거나 값이 같은 톨러레이션이 있으면 들어갈 수 있다'),
      ],
      note: '톨러레이션은 스케줄을 허용할 뿐 보장하지는 않습니다. 스케줄러는 다른 조건도 함께 따집니다.',
    },
    {
      id: 's4',
      title: 'nodeSelector와 노드 어피니티',
      detail: [
        'nodeSelector는 적은 레이블을 모두 가진 노드에만 스케줄합니다. 노드 어피니티의 required 규칙도 만족하지 않는 노드를 필터링에서 거르고, preferred 규칙은 노드가 만족하는 규칙의 weight 합을 그 노드의 점수에 더합니다.',
      ],
      enter: enter({ sched: { status: 'active' }, ...filtered }, FILTER),
      events: [
        ev('1', 'sched', 'sched', 'control', 'required', 'kube-scheduler가 required 규칙과 nodeSelector를 만족하지 않는 노드를 거른다', { sched: { status: 'active', items: [chip('r', 'required · nodeSelector')] } }),
        ev('2', 'sched', 'w1', 'control', 'preferred', 'kube-scheduler가 preferred 규칙을 만족하는 노드에 weight를 더한다', { w1: { status: 'active', items: [chip('w', '+ weight')] }, sched: { items: [chip('r', 'required · nodeSelector'), chip('p', 'preferred · weight', 'new')] } }),
        ev('3', 'w1', 'w1', 'control', 'IgnoredDuringExecution', '스케줄된 뒤 노드 레이블이 바뀌어도 파드는 계속 실행된다', { w1: { status: 'idle', items: [chip('w', '+ weight')] } }),
      ],
      note: '파드 간 어피니티는 노드에서 이미 실행 중인 파드의 레이블로 노드를 제한하고, 수백 노드가 넘는 클러스터에서는 권장하지 않습니다.',
    },
    {
      id: 's5',
      title: '점수가 가장 높은 노드에 바인딩한다',
      detail: [
        '필터링을 통과한 노드마다 점수를 매겨 가장 높은 노드를 고르고, 같은 점수가 여럿이면 무작위로 고릅니다. 고른 노드를 API 서버에 알리는 과정을 바인딩이라고 부릅니다.',
      ],
      enter: enter({ sched: { status: 'active' }, ...filtered, w1: { sublabel: '실행 가능한 노드', items: [chip('w', '+ weight')] } }, FILTER),
      events: [
        ev('1', 'sched', 'sched', 'control', '점수 매기기', 'kube-scheduler가 남은 노드에 점수를 매겨 가장 높은 lab-worker를 고른다', { sched: { status: 'active', items: [chip('s', '최고점 · lab-worker', 'committed')] } }),
        ev('2', 'sched', 'api', 'request', '바인딩', 'kube-scheduler가 고른 노드를 API 서버에 알린다', { api: { status: 'active' } }),
        ev('3', 'api', 'pod', 'data', '노드 배정', '파드에 lab-worker가 배정된다', { pod: { status: 'active', sublabel: 'lab-worker에 바인딩' } }),
      ],
      note: '파드에 nodeName을 직접 적으면 스케줄러는 그 파드를 무시하고, 지정한 노드의 kubelet이 파드를 두려고 합니다.',
    },
    {
      id: 's6',
      title: 'kubelet이 requests와 limits를 cgroups로 건다',
      detail: [
        'kubelet은 컨테이너를 시작할 때 요청과 제한을 컨테이너 런타임에 넘기고, 리눅스에서는 런타임이 커널 cgroups를 설정합니다. CPU limit은 스로틀링으로, 메모리 limit은 메모리 압박 시 OOM kill로 강제됩니다.',
      ],
      enter: enter({ ...filtered, pod: { sublabel: 'lab-worker에 바인딩' } }, [...CORE, 'api-kubelet', 'kubelet-w1']),
      events: [
        ev('1', 'api', 'kubelet', 'data', 'PodSpec', 'lab-worker의 kubelet이 배정된 파드의 PodSpec을 받는다', { kubelet: { status: 'active' } }),
        ev('2', 'kubelet', 'w1', 'request', 'cgroups 설정', 'kubelet이 런타임을 거쳐 요청과 제한을 cgroups 값으로 건다', bound),
        ev('3', 'w1', 'w1', 'control', 'cpu limit', '컨테이너가 CPU limit에 닿으면 커널이 스로틀링한다', { w1: { status: 'active', sublabel: 'cpu limit 초과 → 스로틀링', items: [chip('p', '새 파드', 'committed')] } }),
        ev('4', 'w1', 'w1', 'error', 'memory limit', '메모리 limit을 넘게 할당하면 OOM이 프로세스를 멈추고, PID 1이면 쿠버네티스가 컨테이너를 재시작한다', { w1: { status: 'running', sublabel: 'memory limit 초과 → OOM kill', items: [chip('p', '새 파드 · 재시작', 'warn')] } }),
      ],
      note: '노드에 여유가 있으면 컨테이너가 request보다 더 쓰는 것은 허용됩니다. 다만 메모리 request를 넘게 쓰는 중에 노드 메모리가 모자라면 축출될 가능성이 큽니다.',
    },
    {
      id: 's7',
      title: '들어갈 노드가 없으면 Pending에 머문다',
      detail: [
        'CPU를 100코어 요청하는 파드 big은 어느 노드에도 들어가지 않습니다. 파드는 노드 없이 Pending에 머물고, 이벤트에 FailedScheduling이 남습니다. 워커는 CPU가 모자라서, control-plane은 테인트 때문에 빠집니다.',
      ],
      enter: enter({ pod: { label: '파드 big', sublabel: 'Pending', items: [chip('req', 'requests cpu 100', 'warn')] } }, FILTER),
      events: [
        ev('1', 'sched', 'w1', 'error', 'insufficient cpu', 'lab-worker에 CPU가 모자라 필터링에서 빠진다', { w1: { status: 'removed', sublabel: 'CPU 부족' } }),
        ev('2', 'sched', 'w2', 'error', 'insufficient cpu', 'lab-worker2도 CPU가 모자라 빠진다', { w2: { status: 'removed', sublabel: 'CPU 부족' } }),
        ev('3', 'sched', 'cp', 'error', '테인트', 'lab-control-plane은 테인트 때문에 빠진다', { cp: { status: 'removed', sublabel: '테인트로 제외' } }),
        ev('4', 'sched', 'api', 'error', 'FailedScheduling', '맞는 노드가 없어 파드가 Pending에 머물고 FailedScheduling 이벤트가 남는다', { pod: { status: 'error', label: '파드 big', sublabel: 'Pending · FailedScheduling', items: [chip('req', 'requests cpu 100', 'warn')] } }),
      ],
      note: 'kubectl describe nodes로 Capacity와 Allocatable, 이미 배정된 requests 합을 볼 수 있습니다. 모든 노드보다 큰 파드는 절대 스케줄되지 않습니다.',
    },
    {
      id: 's8',
      title: 'NoExecute 테인트는 실행 중인 파드도 축출한다',
      detail: [
        '노드 컨트롤러는 노드에 도달할 수 없으면 unreachable 테인트를 NoExecute로 붙입니다. 파드에는 tolerationSeconds=300 톨러레이션이 자동으로 들어가 5분 동안 남았다가 축출됩니다. 스케줄러는 노드 조건이 아니라 테인트를 확인합니다.',
      ],
      enter: enter({ ...bound, w1: { status: 'running', sublabel: '파드 실행 중', items: [chip('p', '새 파드', 'committed')] } }, [...CORE, 'kubelet-w1']),
      events: [
        ev('1', 'w1', 'w1', 'control', 'unreachable', '노드 컨트롤러가 lab-worker에 unreachable 테인트를 NoExecute로 붙인다', { w1: { status: 'error', sublabel: 'unreachable:NoExecute', items: [chip('p', '새 파드', 'committed')] } }),
        ev('2', 'w1', 'w1', 'control', 'tolerationSeconds', '자동으로 들어간 톨러레이션 덕분에 파드가 300초 동안 노드에 남는다', { w1: { status: 'error', sublabel: 'unreachable:NoExecute', items: [chip('p', '새 파드 · 300초 대기', 'warn')] } }),
        ev('3', 'w1', 'w1', 'error', '축출', '시간이 지나면 파드가 노드에서 축출된다', { w1: { status: 'error', sublabel: 'unreachable:NoExecute', items: [chip('p', '새 파드 · 축출', 'expired')] } }),
        ev('4', 'sched', 'w1', 'control', '테인트 확인', 'kube-scheduler가 이 노드의 테인트를 보고 새 파드를 두지 않는다', { sched: { status: 'active' } }),
      ],
      note: 'DaemonSet 파드는 unreachable과 not-ready에 대해 tolerationSeconds 없는 톨러레이션을 받아 축출되지 않습니다.',
    },
  ],
  summary: {
    points: [
      'kube-scheduler는 노드 없는 파드를 watch하고, 필터링으로 실행 가능한 노드를 남긴 뒤 점수가 가장 높은 노드를 바인딩합니다.',
      '스케줄러는 실제 사용량이 아니라 requests 합이 노드 용량보다 작은지를 봅니다. limits는 kubelet과 커널이 cgroups로 강제합니다.',
      'nodeSelector와 required 어피니티는 노드를 거르고, preferred 어피니티는 weight를 점수에 더합니다.',
      '테인트는 노드가 파드를 밀어내고, 맞는 톨러레이션이 있는 파드만 들어갈 수 있습니다. NoExecute는 실행 중인 파드도 축출합니다.',
      '들어갈 노드가 없으면 파드는 Pending에 머물고 FailedScheduling 이벤트가 남습니다.',
    ],
    commands: [
      'kubectl describe nodes',
      'kubectl taint nodes node1 key1=value1:NoSchedule',
      'kubectl describe node lab-control-plane | grep Taints',
    ],
  },
}

export default lesson
