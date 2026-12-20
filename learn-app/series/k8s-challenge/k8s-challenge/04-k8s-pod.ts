// 4편 파드: 가장 작은 실행 단위와 생명주기 — 사실은 content/k8s-pod/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 110, y: 90, w: 170, sublabel: '사용자' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 400, y: 90, w: 210, sublabel: '파드 오브젝트 · status' },
  { id: 'sched', label: 'kube-scheduler', kind: 'scheduler', x: 730, y: 90, w: 210, sublabel: '노드 선택 · 바인딩' },
  { id: 'ctl', label: '컨트롤러', kind: 'controller', x: 110, y: 300, w: 190, sublabel: '파드 템플릿으로 파드 생성' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 400, y: 300, w: 200, sublabel: '노드 A (예시)' },
  { id: 'runtime', label: '컨테이너 런타임', kind: 'daemon', x: 730, y: 300, w: 200, sublabel: '샌드박스 · 컨테이너' },
  { id: 'pod', label: '파드 web', kind: 'pod', x: 400, y: 495, w: 280, h: 130, sublabel: 'phase: Pending' },
  { id: 'pod2', label: '대체 파드 web', kind: 'pod', x: 800, y: 495, w: 260, h: 130, sublabel: '노드 B (예시)' },
]
type Id = 'kubectl' | 'api' | 'sched' | 'ctl' | 'kubelet' | 'runtime' | 'pod' | 'pod2'
const EDGES = ['kubectl-api', 'ctl-api', 'sched-api', 'kubelet-api', 'kubelet-runtime', 'runtime-pod', 'runtime-pod2']
const CORE = ['kubectl-api', 'ctl-api', 'sched-api', 'kubelet-api', 'kubelet-runtime', 'runtime-pod']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  pod2: { status: 'hidden' },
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

const ctrs = (tone: NodeItem['tone'] = 'default', label = 'web') => [chip('c1', `${label} 컨테이너`, tone), chip('vol', '공유 볼륨 · 파드 IP')]
const conds = (...c: string[]) => c.map((x) => chip(x, `${x} = True`, 'committed'))

const lesson: Lesson = {
  id: 'k8s-pod',
  category: 'k8s-challenge',
  order: 4,
  title: '파드: 가장 작은 실행 단위와 생명주기',
  subtitle: '파드 하나가 만들어지고, 노드에 묶이고, 컨테이너가 실행되고, 죽으면 재시작되다가 결국 종료되거나 새 파드로 대체되는 생명주기를 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-api', from: 'kubectl', to: 'api' },
    { id: 'ctl-api', from: 'ctl', to: 'api', label: 'watch', dashed: true },
    { id: 'sched-api', from: 'sched', to: 'api', label: 'watch', dashed: true },
    { id: 'kubelet-api', from: 'kubelet', to: 'api', label: 'watch', dashed: true },
    { id: 'kubelet-runtime', from: 'kubelet', to: 'runtime', label: 'CRI' },
    { id: 'runtime-pod', from: 'runtime', to: 'pod' },
    { id: 'runtime-pod2', from: 'runtime', to: 'pod2', dashed: true, hidden: true },
  ],
  intro: {
    problem: '파드는 쿠버네티스에서 만들고 관리하는 가장 작은 단위지만, 파드가 언제 노드에 묶이고, 컨테이너가 죽으면 무엇이 재시작되고, 노드가 죽으면 파드가 어떻게 되는지는 한눈에 보이지 않습니다.',
    why: [
      '파드는 하나 이상의 컨테이너와 그들이 함께 쓰는 저장소·네트워크를 묶은 것이고, 수명 동안 한 번만 스케줄링됩니다. 컨테이너는 kubelet이 같은 파드 안에서 재시작하지만, 파드 자체는 다른 노드로 옮겨지지 않고 새 파드로 대체됩니다.',
    ],
    goals: [
      '컨테이너와 공유 네트워크·저장소를 묶은 파드',
      '워크로드 리소스의 컨트롤러가 파드 템플릿으로 만드는 파드',
      'phase, 컨테이너 상태, condition이 바뀌는 순서',
      '재시작 정책과 CrashLoopBackOff의 백오프',
      '노드 장애 때의 대체 파드와 정상 종료',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '파드는 컨테이너와 공유 자원을 묶은 가장 작은 단위다',
      detail: [
        '파드는 하나 이상의 컨테이너와 그들이 함께 쓰는 저장소·네트워크 자원, 실행 명세를 묶은 가장 작은 배포 단위입니다. 파드 안의 컨테이너는 같은 IP와 포트 공간을 써서 `localhost`로 통신하고, 다른 파드와는 IP 네트워킹으로 통신합니다.',
      ],
      enter: enter({ pod: { items: ctrs() } }),
      events: [
        ev('1', 'pod', 'pod', 'control', '공유 컨텍스트', '파드가 컨테이너들에게 네트워크와 저장소를 공유 자원으로 제공한다', { pod: { status: 'active', items: ctrs() } }),
        ev('2', 'pod', 'pod', 'data', 'localhost', '같은 파드 안의 컨테이너가 localhost로 서로 통신한다'),
        ev('3', 'pod', 'pod', 'control', '래퍼', '쿠버네티스가 컨테이너를 직접 관리하지 않고 파드를 관리한다'),
      ],
      note: '가장 흔한 것은 컨테이너 하나짜리 파드입니다. 여러 컨테이너는 정말 강하게 결합된 경우에만 한 파드에 넣습니다.',
    },
    {
      id: 's2',
      title: '컨트롤러가 파드 템플릿으로 파드를 만든다',
      detail: [
        '파드는 보통 직접 만들지 않고 Deployment, Job 같은 워크로드 리소스로 만듭니다. 컨트롤러는 워크로드 리소스 안의 파드 템플릿으로 파드를 만들고, 템플릿이 바뀌면 기존 파드를 고치지 않고 대체 파드를 만듭니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'kubectl', 'api', 'command', '워크로드 리소스', '사용자가 파드 템플릿이 든 워크로드 리소스를 API 서버에 만든다', { api: { status: 'active' } }),
        ev('2', 'api', 'ctl', 'data', '파드 템플릿', '컨트롤러가 watch하던 워크로드 리소스에서 파드 템플릿을 읽는다', { ctl: { status: 'active' } }),
        ev('3', 'ctl', 'api', 'request', '파드 생성', '컨트롤러가 파드 템플릿대로 파드를 만든다', { pod: { status: 'idle', items: ctrs('new'), sublabel: 'phase: Pending' } }),
      ],
      note: '노드의 kubelet은 파드 템플릿과 그 업데이트를 직접 관찰하거나 관리하지 않습니다.',
    },
    {
      id: 's3',
      title: '스케줄러가 파드를 노드에 한 번만 바인딩한다',
      detail: [
        '파드는 수명 동안 한 번만 스케줄링됩니다. 어느 노드를 쓸지 고르는 것이 스케줄링, 파드를 그 노드에 할당하는 것이 바인딩입니다. 이 단계까지 파드의 phase는 `Pending`이고, 스케줄링되면 `PodScheduled`가 True가 됩니다.',
      ],
      enter: enter({ pod: { items: ctrs() } }),
      events: [
        ev('1', 'api', 'sched', 'data', '노드 없는 파드', 'kube-scheduler가 아직 노드가 없는 파드를 본다', { sched: { status: 'active' } }),
        ev('2', 'sched', 'api', 'request', '바인딩', 'kube-scheduler가 파드를 노드 A에 바인딩한다', { api: { status: 'active', items: conds('PodScheduled') } }),
        ev('3', 'api', 'kubelet', 'data', '내 노드의 파드', '노드 A의 kubelet이 자기 노드에 묶인 파드를 받는다', { kubelet: { status: 'active' } }),
      ],
      note: '선택된 노드에서 파드를 시작하지 못하면(예: 시작 전에 노드가 죽으면) 그 파드는 끝내 시작되지 않습니다.',
    },
    {
      id: 's4',
      title: '샌드박스가 준비되고 컨테이너가 Waiting에서 Running이 된다',
      detail: [
        'kubelet은 볼륨을 마운트하고 CRI로 컨테이너 런타임과 샌드박스·네트워크를 준비합니다. 그러면 `PodReadyToStartContainers`가 True가 되고, 이미지를 받는 동안 컨테이너는 `Waiting`, 실행되면 `Running`입니다.',
      ],
      enter: enter({ pod: { items: ctrs() }, api: { items: conds('PodScheduled') } }),
      events: [
        ev('1', 'kubelet', 'runtime', 'request', '샌드박스', 'kubelet이 CRI로 컨테이너 런타임에 샌드박스와 네트워크 설정을 맡긴다', { runtime: { status: 'active' } }),
        ev('2', 'kubelet', 'api', 'response', 'condition', 'kubelet이 PodReadyToStartContainers를 True로 보고한다', { api: { items: conds('PodScheduled', 'PodReadyToStartContainers', 'Initialized') } }),
        ev('3', 'runtime', 'pod', 'data', 'Waiting', '컨테이너 런타임이 이미지를 받는 동안 컨테이너가 Waiting에 머문다', { pod: { status: 'active', items: [chip('c1', 'web 컨테이너 · Waiting', 'warn'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
        ev('4', 'runtime', 'pod', 'data', 'Running', '컨테이너 런타임이 컨테이너를 실행해 Running이 된다', { pod: { status: 'running', sublabel: 'phase: Running', items: [chip('c1', 'web 컨테이너 · Running', 'committed'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
      ],
      note: 'init 컨테이너가 있으면 init 컨테이너가 모두 성공한 뒤 `Initialized`가 True가 되고, 없으면 샌드박스 생성 전에 True가 됩니다.',
    },
    {
      id: 's5',
      title: '컨테이너가 모두 준비되면 파드가 Ready가 된다',
      detail: [
        '컨테이너가 모두 준비되면 `ContainersReady`, 파드가 요청을 처리할 수 있으면 `Ready`가 True가 되고, 파드는 매칭되는 Service의 로드 밸런싱 풀에 더해집니다. phase는 주 컨테이너 하나 이상이 시작된 `Running`입니다.',
      ],
      enter: enter({ pod: { status: 'running', sublabel: 'phase: Running', items: [chip('c1', 'web 컨테이너 · Running', 'committed'), chip('vol', '공유 볼륨 · 파드 IP')] }, api: { items: conds('PodScheduled', 'PodReadyToStartContainers', 'Initialized') } }),
      events: [
        ev('1', 'kubelet', 'pod', 'control', '준비 확인', 'kubelet이 파드의 모든 컨테이너가 준비되었는지 확인한다', { kubelet: { status: 'active' } }),
        ev('2', 'kubelet', 'api', 'response', 'Ready', 'kubelet이 ContainersReady와 Ready를 True로 보고한다', { api: { status: 'active', items: conds('PodScheduled', 'PodReadyToStartContainers', 'Initialized', 'ContainersReady', 'Ready') } }),
      ],
      note: '컨테이너가 준비되었는지는 kubelet이 주기적으로 실행하는 프로브로도 판단합니다. 프로브는 12편에서 정리합니다.',
    },
    {
      id: 's6',
      title: '컨테이너가 죽으면 같은 파드 안에서 재시작한다',
      detail: [
        '`restartPolicy`의 기본값은 Always입니다. 컨테이너가 처음 죽으면 kubelet이 바로 재시작하고, 반복해서 죽으면 10초, 20초, 40초처럼 늘어나는 지연을 두며 300초에서 멈춥니다. 이 상태가 `CrashLoopBackOff`입니다.',
      ],
      enter: enter({ pod: { status: 'running', sublabel: 'phase: Running', items: [chip('c1', 'web 컨테이너 · Running', 'committed'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
      events: [
        ev('1', 'pod', 'pod', 'error', 'Terminated', '컨테이너가 0이 아닌 종료 코드로 끝나 Terminated가 된다', { pod: { status: 'error', items: [chip('c1', 'web 컨테이너 · Terminated', 'expired'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
        ev('2', 'kubelet', 'runtime', 'request', '바로 재시작', 'kubelet이 restartPolicy에 따라 컨테이너를 바로 재시작한다', { kubelet: { status: 'active' }, pod: { status: 'running', items: [chip('c1', 'web 컨테이너 · Running', 'committed'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
        ev('3', 'pod', 'pod', 'error', '반복', '컨테이너가 반복해서 죽고 kubelet이 지연을 두 배씩 늘린다', { pod: { status: 'error', items: [chip('c1', 'web 컨테이너 · 재시작 대기', 'warn'), chip('vol', '공유 볼륨 · 파드 IP')] } }),
        ev('4', 'kubectl', 'api', 'command', 'Status', '사용자가 kubectl의 Status 열에서 CrashLoopBackOff를 본다', { api: { status: 'active' } }),
      ],
      note: '컨테이너가 10분 동안 문제없이 실행되면 kubelet이 백오프 타이머를 초기화합니다. `CrashLoopBackOff`는 phase가 아니라 kubectl의 표시 필드입니다.',
    },
    {
      id: 's7',
      title: '노드가 죽으면 파드는 옮겨지지 않고 새 파드로 대체된다',
      detail: [
        '파드는 다른 노드로 다시 스케줄링되지 않습니다. 노드가 장애를 일으키면 그 노드의 파드는 결국 삭제되고, 컨트롤러가 대체 파드를 만들어 스케줄러가 정상 노드에 배치합니다. 이름은 같을 수 있지만 `.metadata.uid`는 다릅니다.',
      ],
      enter: enter({ pod: { status: 'running', sublabel: 'phase: Running', items: [chip('c1', 'uid: A (예시)')] }, pod2: { status: 'hidden' } }, [...CORE, 'runtime-pod2']),
      events: [
        ev('1', 'kubelet', 'kubelet', 'error', '노드 장애', '노드 A가 장애를 일으켜 파드가 비정상으로 취급된다', { kubelet: { status: 'error' }, pod: { status: 'removed', sublabel: '결국 삭제' } }),
        ev('2', 'api', 'ctl', 'data', '파드 멈춤', '컨트롤러가 노드 A의 파드가 멈춘 것을 알아차린다', { ctl: { status: 'active' } }),
        ev('3', 'ctl', 'api', 'request', '대체 파드', '컨트롤러가 같은 템플릿으로 대체 파드를 만든다', { api: { status: 'active' } }),
        ev('4', 'sched', 'pod2', 'request', '정상 노드', 'kube-scheduler가 대체 파드를 정상 노드 B에 배치한다', { sched: { status: 'active' }, pod2: { status: 'running', items: [chip('c1', 'uid: B · 대체 파드', 'new')] } }),
      ],
      note: '대체 파드가 옛 파드와 같은 노드에 놓인다는 보장은 없습니다. 파드와 수명이 같은 볼륨도 함께 지워지고 새로 만들어집니다.',
    },
    {
      id: 's8',
      title: '삭제하면 TERM, 유예 기간, KILL 순으로 종료된다',
      detail: [
        '삭제를 요청하면 클러스터가 유예 기간을 기록하고, kubelet이 컨테이너 런타임을 통해 각 컨테이너의 메인 프로세스에 TERM을 보냅니다. 기본 30초의 유예 기간이 지나면 남은 프로세스에 KILL을 보내고 파드를 API 서버에서 삭제합니다.',
      ],
      enter: enter({ pod: { status: 'running', sublabel: 'phase: Running', items: ctrs('committed') } }),
      events: [
        ev('1', 'kubectl', 'api', 'command', '삭제 요청', '사용자가 파드 삭제를 요청하고 클러스터가 유예 기간을 기록한다', { api: { status: 'active' } }),
        ev('2', 'api', 'kubelet', 'data', '삭제 표시', 'kubelet이 삭제가 요청된 파드를 본다', { kubelet: { status: 'active' } }),
        ev('3', 'kubelet', 'runtime', 'request', 'TERM', 'kubelet이 컨테이너 런타임을 통해 메인 프로세스에 TERM을 보낸다', { runtime: { status: 'active' }, pod: { status: 'stopped', sublabel: '정상 종료 중' } }),
        ev('4', 'runtime', 'pod', 'error', 'KILL', '유예 기간이 지나면 남은 프로세스에 KILL이 간다', { pod: { status: 'removed', sublabel: 'API 서버에서 삭제' } }),
      ],
      note: '직접 만든 파드는 지우면 다시 생기지 않습니다. kubelet을 재시작해도 파드는 계속 실행되고, 노드의 파드를 멈추려면 `kubectl drain`을 씁니다.',
    },
  ],
  summary: {
    points: [
      '파드는 하나 이상의 컨테이너와 공유 저장소·네트워크를 묶은 가장 작은 배포 단위이고, 보통 워크로드 리소스의 컨트롤러가 파드 템플릿으로 만듭니다.',
      '파드는 수명 동안 한 번만 스케줄링되고, 노드가 죽으면 옮겨지지 않고 uid가 다른 대체 파드로 바뀝니다.',
      'phase는 Pending, Running, Succeeded, Failed, Unknown이고, 컨테이너 상태는 Waiting, Running, Terminated입니다.',
      '컨테이너는 restartPolicy에 따라 같은 파드 안에서 재시작되고, 반복해서 죽으면 백오프가 걸린 CrashLoopBackOff가 됩니다.',
      '삭제하면 TERM을 보내고 유예 기간 뒤 KILL을 보낸 다음 파드를 API 서버에서 지웁니다.',
    ],
    commands: ['kubectl apply -f pod.yaml', 'kubectl get pods -o wide', 'kubectl describe pod web', 'kubectl delete pod web'],
  },
}

export default lesson
