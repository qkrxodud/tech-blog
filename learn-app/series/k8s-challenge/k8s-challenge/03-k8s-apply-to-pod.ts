// 3편 kubectl apply에서 파드가 뜨기까지: 선언형과 조정 루프 — 사실은 content/k8s-apply-to-pod/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 110, y: 100, w: 170, sublabel: '매니페스트를 API 요청으로' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 420, y: 100, w: 200, sublabel: '쿠버네티스 API' },
  { id: 'etcd', label: '오브젝트', kind: 'etcd', x: 780, y: 110, w: 260, h: 130, sublabel: '의도의 기록' },
  { id: 'ctrl', label: '컨트롤러', kind: 'controller', x: 130, y: 300, w: 200, sublabel: 'kube-controller-manager' },
  { id: 'sched', label: 'kube-scheduler', kind: 'scheduler', x: 460, y: 300, w: 200, sublabel: '파드에 노드 배정' },
  { id: 'ext', label: '외부 시스템', kind: 'host', x: 820, y: 430, w: 190, sublabel: '클러스터 밖 · 새 노드' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 150, y: 510, w: 190, sublabel: '노드 docker-desktop' },
  { id: 'pod', label: '파드', kind: 'pod', x: 520, y: 510, w: 220, sublabel: '실행 전' },
]
type Id = 'kubectl' | 'api' | 'etcd' | 'ctrl' | 'sched' | 'ext' | 'kubelet' | 'pod'
const EDGES = ['kubectl-api', 'api-etcd', 'ctrl-api', 'sched-api', 'kubelet-api', 'kubelet-pod', 'ctrl-ext']
const CORE = ['kubectl-api', 'api-etcd', 'ctrl-api', 'sched-api', 'kubelet-api', 'kubelet-pod']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  ext: { status: 'hidden' },
  pod: { status: 'hidden' },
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

const dep = chip('dep', 'Deployment · spec 복제본 3개')
const job = chip('job', 'Job · 의도: 완료')

const lesson: Lesson = {
  id: 'k8s-apply-to-pod',
  category: 'k8s-challenge',
  order: 3,
  title: 'kubectl apply에서 파드가 뜨기까지: 선언형과 조정 루프',
  subtitle: 'kubectl apply로 보낸 매니페스트가 의도의 기록인 오브젝트가 되고, 컨트롤러가 컨트롤 루프로 현재 상태를 의도한 상태에 맞춰 파드가 실행되기까지를 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-api', from: 'kubectl', to: 'api', label: 'HTTP · JSON' },
    { id: 'api-etcd', from: 'api', to: 'etcd' },
    { id: 'ctrl-api', from: 'ctrl', to: 'api', label: 'watch', dashed: true },
    { id: 'sched-api', from: 'sched', to: 'api', dashed: true },
    { id: 'kubelet-api', from: 'kubelet', to: 'api', dashed: true },
    { id: 'kubelet-pod', from: 'kubelet', to: 'pod' },
    { id: 'ctrl-ext', from: 'ctrl', to: 'ext', label: '직접 통신', dashed: true, hidden: true },
  ],
  intro: {
    problem: '`kubectl apply`를 실행하면 파드가 뜨지만, 그 사이에 무엇이 기록되고 누가 움직이는지 모르면 파드가 기대대로 뜨지 않을 때 어느 단계를 봐야 할지 알기 어렵습니다.',
    why: [
      '쿠버네티스 오브젝트는 의도의 기록입니다. 오브젝트의 spec에 의도한 상태를 적어 두면, 컨트롤러가 현재 상태를 보고 의도한 상태와의 차이를 줄이는 변경을 API 서버에 요청하는 컨트롤 루프를 끝없이 돕니다.',
    ],
    goals: [
      '매니페스트가 JSON 요청이 되어 오브젝트로 기록되는 과정',
      'spec과 status, 서버 측 필드 검증',
      '명령형 커맨드, 명령형 오브젝트 구성, 선언형 오브젝트 구성',
      'API 서버를 통한 제어와 직접 제어',
      'kubectl apply부터 파드 Running까지의 Events',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '오브젝트는 의도의 기록이다',
      detail: [
        '쿠버네티스 오브젝트는 클러스터의 상태를 나타내는 영속적인 엔티티입니다. 오브젝트를 만들면 쿠버네티스는 그 오브젝트가 존재하도록 계속 일하고, 이것이 클러스터의 의도한 상태입니다. kubectl이나 클라이언트 라이브러리는 모두 쿠버네티스 API로 오브젝트를 다룹니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'API 호출', 'kubectl이 필요한 쿠버네티스 API 호출을 대신 보낸다', { api: { status: 'active' } }),
        ev('2', 'api', 'etcd', 'data', '오브젝트', 'API 서버가 오브젝트를 의도의 기록으로 남긴다', { etcd: { status: 'active', items: [chip('o', '실행할 앱 · 리소스 · 정책', 'new')] } }),
        ev('3', 'etcd', 'etcd', 'control', '의도한 상태', '쿠버네티스가 그 오브젝트가 존재하도록 계속 일한다'),
      ],
      note: '거의 모든 오브젝트에는 의도한 상태를 적는 `spec`과, 시스템이 채우는 현재 상태 `status`가 있습니다.',
    },
    {
      id: 's2',
      title: '매니페스트가 JSON 요청이 된다',
      detail: [
        '보통 YAML 매니페스트로 kubectl에 오브젝트 정보를 줍니다. kubectl은 HTTP로 API 요청을 보낼 때 매니페스트를 JSON으로 바꾸고, 매니페스트에는 `apiVersion`, `kind`, `metadata`, `spec`을 채워야 합니다.',
      ],
      code: 'kubectl apply -f https://k8s.io/examples/application/deployment.yaml',
      enter: enter({}),
      events: [
        ev('1', 'kubectl', 'kubectl', 'command', 'YAML → JSON', 'kubectl이 매니페스트의 정보를 JSON으로 바꾼다', { kubectl: { status: 'active' } }),
        ev('2', 'kubectl', 'api', 'request', 'HTTP 요청', 'kubectl이 JSON을 요청 본문에 담아 API 서버로 보낸다', { api: { status: 'active' } }),
        ev('3', 'api', 'etcd', 'data', 'nginx-deployment', 'API 서버가 Deployment 오브젝트를 만든다', { etcd: { status: 'active', items: [chip('d', 'Deployment nginx-deployment', 'new')] } }),
        ev('4', 'api', 'kubectl', 'response', 'created', 'API 서버가 deployment.apps/nginx-deployment created를 돌려준다'),
      ],
    },
    {
      id: 's3',
      title: '서버 측 필드 검증',
      detail: [
        'API 서버는 오브젝트에서 알 수 없는 필드나 중복된 필드를 찾아냅니다. `--validate` 수준이 `strict`면 요청이 실패하고, `warn`이면 오류를 경고로 보여 주며, `ignore`면 서버 측 필드 검증을 하지 않습니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'kubectl', 'api', 'request', '알 수 없는 필드', 'kubectl이 알 수 없는 필드가 든 요청을 보낸다', { api: { status: 'active' } }),
        ev('2', 'api', 'api', 'control', '필드 검증', 'API 서버가 알 수 없는 필드와 중복 필드를 찾는다'),
        ev('3', 'api', 'kubectl', 'error', 'Strict', '기본값 --validate=true(strict)에서 API 서버가 요청을 실패시킨다', { api: { status: 'error' } }),
      ],
      note: 'kubectl이 필드 검증을 지원하는 API 서버에 연결할 수 없으면 클라이언트 측 검증으로 돌아갑니다.',
    },
    {
      id: 's4',
      title: '세 가지 관리 방법과 patch',
      detail: [
        '명령형 커맨드는 동작을 인자와 플래그로 넘기고, 명령형 오브젝트 구성은 동작과 파일을 넘깁니다. 선언형 오브젝트 구성은 파일만 넘기고 동작은 kubectl이 오브젝트마다 알아냅니다. `replace`는 파일에 없는 변경을 버리지만, 선언형은 관찰된 차이만 `patch`로 씁니다.',
      ],
      enter: enter({ etcd: { items: [chip('s', 'Service · externalIPs', 'warn')] } }),
      events: [
        ev('1', 'kubectl', 'api', 'command', 'create', '명령형 커맨드가 라이브 오브젝트를 직접 만든다', { api: { status: 'active' } }),
        ev('2', 'kubectl', 'api', 'command', 'replace', '명령형 replace가 spec을 파일 내용으로 통째로 바꾼다', { etcd: { status: 'error', items: [chip('s', 'Service · externalIPs 사라짐', 'expired')] } }),
        ev('3', 'kubectl', 'api', 'command', 'apply', '선언형 apply가 관찰된 차이만 patch로 쓴다', { etcd: { status: 'active', items: [chip('s', 'Service · externalIPs 유지', 'committed')] } }),
      ],
      note: '한 오브젝트는 한 가지 방법으로만 관리해야 합니다. 섞어 쓰면 동작이 정의되지 않습니다.',
    },
    {
      id: 's5',
      title: '컨트롤 루프가 spec과 status의 차이를 줄인다',
      detail: [
        '컨트롤러는 클러스터의 상태를 지켜보다가 필요한 곳에 변경을 만들거나 요청하는 컨트롤 루프입니다. Deployment의 spec에 복제본 세 개를 적었는데 인스턴스 하나가 실패하면, 쿠버네티스는 spec과 status의 차이에 대응해 대체 인스턴스를 시작합니다.',
      ],
      enter: enter({ etcd: { items: [dep, chip('st', 'status 실행 중 3개', 'committed')] } }),
      events: [
        ev('1', 'etcd', 'etcd', 'error', '인스턴스 실패', '인스턴스 하나가 실패해 status가 바뀐다', { etcd: { items: [dep, chip('st', 'status 실행 중 2개', 'warn')] } }),
        ev('2', 'api', 'ctrl', 'data', '현재 상태', '컨트롤러가 API 서버를 통해 바뀐 현재 상태를 본다', { ctrl: { status: 'active' } }),
        ev('3', 'ctrl', 'ctrl', 'control', '비교', '컨트롤러가 의도한 상태와 현재 상태를 비교한다'),
        ev('4', 'ctrl', 'api', 'request', '대체 인스턴스', '컨트롤러가 API 서버에 대체 인스턴스를 요청한다', { etcd: { status: 'active', items: [dep, chip('st', 'status 실행 중 3개', 'committed')] } }),
      ],
      note: '클러스터는 안정된 상태에 끝내 도달하지 않을 수도 있지만, 컨트롤러가 유용한 변경을 만들 수 있는 한 상관없습니다.',
    },
    {
      id: 's6',
      title: 'Job 컨트롤러는 API 서버를 통해 제어한다',
      detail: [
        'Job 컨트롤러는 파드나 컨테이너를 직접 실행하지 않고, API 서버에 파드를 만들라고 알립니다. 스케줄된 파드는 kubelet의 의도한 상태가 되고, 작업이 끝나면 Job 컨트롤러가 Job을 `Finished`로 표시합니다.',
      ],
      enter: enter({ ctrl: { label: 'Job 컨트롤러' }, etcd: { items: [job] }, pod: { status: 'idle', label: '작업 파드' } }),
      events: [
        ev('1', 'api', 'ctrl', 'data', '새 Job', 'Job 컨트롤러가 새 작업을 본다', { ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'api', 'request', '파드 생성', 'Job 컨트롤러가 API 서버에 파드를 만들라고 알린다', { etcd: { items: [job, chip('p', 'Pod · 새 파드', 'warn')] } }),
        ev('3', 'sched', 'api', 'request', '노드 배정', 'kube-scheduler가 새 파드에 노드를 배정한다', { sched: { status: 'active' } }),
        ev('4', 'kubelet', 'pod', 'data', '실행', 'kubelet이 배정된 파드를 실행해 작업을 끝낸다', { kubelet: { status: 'active' }, pod: { status: 'running', sublabel: '작업 완료' } }),
        ev('5', 'ctrl', 'api', 'control', 'Finished', 'Job 컨트롤러가 Job 오브젝트를 Finished로 표시한다', { etcd: { status: 'active', items: [chip('job', 'Job · Finished', 'committed'), chip('p', 'Pod · 작업 완료', 'committed')] } }),
      ],
      note: 'Job 컨트롤러는 Job 오브젝트로 새 작업을 찾고, 파드 오브젝트로 작업을 실행하고 끝났는지 봅니다.',
    },
    {
      id: 's7',
      title: '직접 제어는 클러스터 밖을 바꾸고 보고한다',
      detail: [
        '노드가 충분하도록 하는 컨트롤러처럼 클러스터 밖을 바꿔야 하는 컨트롤러는 API 서버에서 의도한 상태를 찾고, 외부 시스템과 직접 통신합니다. 변경을 만든 뒤에는 현재 상태를 API 서버에 다시 보고하고, 다른 컨트롤 루프가 그 데이터를 관찰합니다.',
      ],
      enter: enter({ ctrl: { label: '컨트롤 루프 (예시)' }, ext: { status: 'idle' } }, [...CORE, 'ctrl-ext']),
      events: [
        ev('1', 'api', 'ctrl', 'data', '의도한 상태', '컨트롤러가 API 서버에서 의도한 상태를 읽는다', { ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'ext', 'request', '새 노드', '컨트롤러가 외부 시스템과 직접 통신해 새 노드를 준비한다', { ext: { status: 'active' } }),
        ev('3', 'ctrl', 'api', 'response', '현재 상태 보고', '컨트롤러가 현재 상태를 API 서버에 보고한다', { etcd: { status: 'active', items: [chip('n', '현재 상태 · 보고됨', 'committed')] } }),
        ev('4', 'api', 'api', 'control', '관찰', '다른 컨트롤 루프가 보고된 데이터를 관찰한다'),
      ],
      note: '내장 컨트롤러는 kube-controller-manager 안에서 실행되고, 하나가 실패해도 컨트롤 플레인의 다른 부분이 일을 이어받습니다.',
    },
    {
      id: 's8',
      title: 'kubectl apply부터 파드 Running까지',
      detail: [
        'pod.yaml을 apply하면 API 서버가 파드 오브젝트를 받아 `pod/web created`가 돌아옵니다. Events에는 default-scheduler의 Scheduled, kubelet의 Pulling, Pulled, Created, Started가 차례로 남습니다. 레이블을 고쳐 다시 apply하면 `configured`가 나옵니다.',
      ],
      code: 'kubectl apply -f pod.yaml',
      enter: enter({ pod: { status: 'idle', label: '파드 web' } }),
      events: [
        ev('1', 'kubectl', 'api', 'command', 'apply', 'kubectl이 pod.yaml을 API 서버에 보낸다', { api: { status: 'active' } }),
        ev('2', 'api', 'etcd', 'data', 'pod/web created', 'API 서버가 파드 오브젝트를 기록하고 created를 돌려준다', { etcd: { status: 'active', items: [chip('w', 'Pod web', 'new')] } }),
        ev('3', 'sched', 'api', 'request', 'Scheduled', 'default-scheduler가 파드를 docker-desktop 노드에 배정한다', { sched: { status: 'active' } }),
        ev('4', 'kubelet', 'pod', 'data', 'Pulling → Started', 'kubelet이 이미지를 받고 컨테이너를 만들어 시작한다', { kubelet: { status: 'active' }, pod: { status: 'running', sublabel: 'Running · READY 1/1' } }),
        ev('5', 'kubectl', 'api', 'command', 'configured', '레이블을 고친 pod.yaml을 다시 apply하면 configured가 나온다', { etcd: { items: [chip('w', 'Pod web · tier: front', 'committed')] } }),
      ],
      note: '같은 apply 명령이 처음에는 만들기로, 두 번째에는 업데이트로 동작합니다.',
    },
  ],
  summary: {
    points: [
      '쿠버네티스 오브젝트는 의도의 기록이고, spec에는 의도한 상태, status에는 현재 상태가 담깁니다.',
      'kubectl은 YAML 매니페스트를 JSON으로 바꿔 API 서버에 보내고, 매니페스트에는 apiVersion, kind, metadata, spec이 필요합니다.',
      '선언형 오브젝트 구성은 관찰된 차이만 patch로 써서, 파일에 없는 다른 작성자의 변경을 유지합니다.',
      '컨트롤러는 현재 상태를 의도한 상태에 가깝게 만드는 컨트롤 루프이고, 보통 API 서버를 통해 제어합니다.',
      'kubectl apply 뒤에는 API 서버 기록, 스케줄러의 노드 배정, kubelet의 이미지 받기와 컨테이너 시작이 차례로 일어납니다.',
    ],
    commands: ['kubectl apply -f pod.yaml', 'kubectl describe pod web', 'kubectl diff -f pod.yaml'],
  },
}

export default lesson
