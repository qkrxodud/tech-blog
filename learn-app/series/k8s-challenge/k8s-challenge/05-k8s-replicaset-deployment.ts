// 5편 레플리카셋과 디플로이먼트: 자가 치유 — 사실은 content/k8s-replicaset-deployment/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 130, y: 90, w: 180, sublabel: '사용자 명령' },
  { id: 'deploy', label: 'Deployment', kind: 'workload', x: 470, y: 90, w: 280, sublabel: 'nginx-deployment · replicas 3' },
  { id: 'rs', label: 'ReplicaSet', kind: 'workload', x: 470, y: 270, w: 300, h: 110, sublabel: 'frontend · replicas 3' },
  { id: 'extra', label: 'pod1, pod2', kind: 'pod', x: 850, y: 270, w: 200, sublabel: '소유자 없는 파드' },
  { id: 'pod1', label: '파드 1', kind: 'pod', x: 220, y: 490, w: 200, sublabel: 'Running' },
  { id: 'pod2', label: '파드 2', kind: 'pod', x: 470, y: 490, w: 200, sublabel: 'Running' },
  { id: 'pod3', label: '파드 3', kind: 'pod', x: 720, y: 490, w: 200, sublabel: 'Running' },
]
type Id = 'kubectl' | 'deploy' | 'rs' | 'extra' | 'pod1' | 'pod2' | 'pod3'
const EDGES = ['k-d', 'k-rs', 'd-rs', 'rs-p1', 'rs-p2', 'rs-p3', 'rs-x']
const PODS = ['rs-p1', 'rs-p2', 'rs-p3']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  deploy: { status: 'hidden' },
  extra: { status: 'hidden' },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = PODS) => ({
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

const rsFields = [chip('sel', 'selector tier=frontend'), chip('rep', 'replicas 3'), chip('tpl', 'template')]
const frontend = (a: string, b: string, c: string) => ({
  pod1: { label: `frontend-${a}` },
  pod2: { label: `frontend-${b}` },
  pod3: { label: `frontend-${c}` },
})
const nginx = {
  deploy: { status: 'idle' as const },
  rs: { label: 'ReplicaSet', sublabel: 'nginx-deployment-75675f5897', items: [chip('h', 'pod-template-hash=75675f5897')] },
  pod1: { label: '…-7ci7o', sublabel: 'app=nginx' },
  pod2: { label: '…-kzszj', sublabel: 'app=nginx' },
  pod3: { label: '…-qqcnn', sublabel: 'app=nginx' },
}
const web = {
  deploy: { status: 'idle' as const, sublabel: 'web · replicas 3' },
  rs: { label: 'ReplicaSet', sublabel: 'web-5d8f7c9b6d', items: [chip('c', 'app=web 3/3')] },
  pod1: { label: '…-m4q9z', sublabel: 'Running' },
  pod2: { label: '…-t2v8w', sublabel: 'Running' },
  pod3: { label: '…-x7k2p', sublabel: 'Running' },
}

const lesson: Lesson = {
  id: 'k8s-replicaset-deployment',
  category: 'k8s-challenge',
  order: 5,
  title: '레플리카셋과 디플로이먼트: 자가 치유',
  subtitle: 'ReplicaSet이 셀렉터로 파드를 세어 replicas에 맞추는 방식과, Deployment가 ReplicaSet을 만들고 스케일하며 지워진 파드를 다시 채우는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'k-d', from: 'kubectl', to: 'deploy', hidden: true },
    { id: 'k-rs', from: 'kubectl', to: 'rs', hidden: true },
    { id: 'd-rs', from: 'deploy', to: 'rs', label: '소유', hidden: true },
    { id: 'rs-p1', from: 'rs', to: 'pod1' },
    { id: 'rs-p2', from: 'rs', to: 'pod2' },
    { id: 'rs-p3', from: 'rs', to: 'pod3' },
    { id: 'rs-x', from: 'rs', to: 'extra', dashed: true, hidden: true },
  ],
  intro: {
    problem: '파드를 직접 만들면 그 파드가 사라졌을 때 다시 채워 줄 주체가 없습니다. 정해진 수의 파드를 언제든 유지하려면 그 수를 지켜보는 오브젝트가 필요합니다.',
    why: [
      'ReplicaSet은 셀렉터, 레플리카 수, 파드 템플릿으로 정의하고, 원하는 수에 도달하도록 파드를 만들고 지웁니다. Deployment는 이 ReplicaSet을 소유하고 관리하므로, 문서는 ReplicaSet을 직접 쓰기보다 Deployment를 권장합니다.',
    ],
    goals: [
      '셀렉터로 파드를 세어 replicas와 맞추는 ReplicaSet',
      'ownerReferences와 템플릿 밖 파드를 거두는 동작',
      '레이블을 바꿔 파드를 떼어 내면 생기는 대체 파드',
      'Deployment가 만든 ReplicaSet과 pod-template-hash',
      'scale, apply, 그리고 지운 파드를 다시 채우는 자가 치유',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'ReplicaSet은 세고, 비교하고, 템플릿으로 만든다',
      detail: [
        'ReplicaSet은 셀렉터로 거둘 파드를 알아보고, 레플리카 수로 몇 개를 유지할지 정하고, 모자라면 파드 템플릿으로 새 파드를 만듭니다. 많으면 반대로 지웁니다. 그림의 시작 상태(파드 2개)는 예시입니다.',
      ],
      enter: enter({ rs: { items: rsFields }, ...frontend('gbgfx', 'rwz57', 'wkl7w'), pod3: { status: 'hidden' } }, ['rs-p1', 'rs-p2']),
      events: [
        ev('1', 'rs', 'pod1', 'control', '세기', 'ReplicaSet이 셀렉터 tier=frontend에 맞는 파드를 센다', { rs: { status: 'active' } }),
        ev('2', 'rs', 'rs', 'control', '2 < 3', 'ReplicaSet이 센 수 2를 replicas 3과 비교해 하나 모자란 것을 안다', { rs: { items: [...rsFields.slice(0, 2), chip('tpl', 'template'), chip('c', '2/3', 'warn')] } }),
        ev('3', 'rs', 'pod3', 'request', '템플릿', 'ReplicaSet이 파드 템플릿으로 새 파드를 만든다', { pod3: { status: 'running', label: 'frontend-wkl7w', sublabel: '새로 만듦' }, rs: { status: 'idle', items: [...rsFields, chip('c', '3/3', 'committed')] } }, { 'rs-p3': { hidden: false } }),
      ],
      note: '`.spec.replicas`를 지정하지 않으면 1입니다.',
    },
    {
      id: 's2',
      title: '파드는 ownerReferences로 소유자를 가리킨다',
      detail: [
        'ReplicaSet이 거둔 파드는 `metadata.ownerReferences`에 소유자 ReplicaSet의 정보를 갖고, ReplicaSet은 이 연결로 자기 파드의 상태를 압니다. 공식 문서 예제를 apply하면 replicaset-controller가 파드 세 개를 만듭니다.',
      ],
      enter: enter({ rs: { items: rsFields }, ...frontend('gbgfx', 'rwz57', 'wkl7w') }, []),
      events: [
        ev('1', 'kubectl', 'rs', 'command', 'apply', 'kubectl이 frontend.yaml로 ReplicaSet frontend를 만든다', { rs: { status: 'active' } }, { 'k-rs': { hidden: false } }),
        ev('2', 'rs', 'pod2', 'request', '파드 3개', 'replicaset-controller가 frontend-gbgfx, frontend-rwz57, frontend-wkl7w를 만든다', { pod1: { status: 'running' }, pod2: { status: 'running' }, pod3: { status: 'running' } }, { 'rs-p1': { hidden: false }, 'rs-p2': { hidden: false }, 'rs-p3': { hidden: false } }),
        ev('3', 'pod1', 'rs', 'data', 'ownerReferences', '파드가 kind ReplicaSet, name frontend, controller true로 소유자를 가리킨다', { rs: { status: 'idle', items: [...rsFields, chip('c', '3/3', 'committed')] } }),
      ],
      note: 'OwnerReference가 없거나 컨트롤러가 아닌 파드가 셀렉터와 맞으면 ReplicaSet이 곧바로 거둡니다.',
    },
    {
      id: 's3',
      title: '셀렉터에 맞는 템플릿 밖 파드도 거둔다',
      detail: [
        'ReplicaSet이 파드 세 개를 채운 뒤 `tier: frontend` 레이블의 pod1, pod2를 만들면, ReplicaSet이 두 파드를 거두고 원하는 수를 넘기 때문에 곧바로 종료합니다. 파드를 먼저 만들면 거두고 모자란 하나만 만듭니다.',
      ],
      enter: enter({ rs: { items: [...rsFields, chip('c', '3/3', 'committed')] }, ...frontend('b2zdv', 'vcmts', 'wtsmm') }),
      events: [
        ev('1', 'kubectl', 'extra', 'command', 'pod-rs.yaml', 'kubectl이 소유자 없는 pod1, pod2를 만든다', { extra: { status: 'running', sublabel: 'tier: frontend' } }),
        ev('2', 'rs', 'extra', 'control', '거둠', 'ReplicaSet이 셀렉터에 맞는 pod1, pod2를 거둔다', { rs: { status: 'active', items: [...rsFields, chip('c', '5/3', 'warn')] } }, { 'rs-x': { hidden: false } }),
        ev('3', 'rs', 'extra', 'error', 'Terminating', 'ReplicaSet이 원하는 수를 넘은 pod1, pod2를 종료한다', { extra: { status: 'stopped', sublabel: 'Terminating' }, rs: { status: 'idle', items: [...rsFields, chip('c', '3/3', 'committed')] } }),
      ],
      note: '그래서 베어 파드에는 ReplicaSet의 셀렉터와 맞는 레이블을 붙이지 않도록 주의해야 합니다.',
    },
    {
      id: 's4',
      title: '레이블을 바꾸면 파드가 떨어져 나가고 대체된다',
      detail: [
        '파드의 레이블을 바꾸면 그 파드를 ReplicaSet에서 떼어 낼 수 있습니다. 디버깅이나 데이터 복구로 파드를 서비스에서 뺄 때 쓰며, 레플리카 수를 함께 바꾸지 않았다면 떼어 낸 파드는 자동으로 대체됩니다.',
      ],
      enter: enter({ rs: { items: [...rsFields, chip('c', '3/3', 'committed')] }, ...frontend('b2zdv', 'vcmts', 'wtsmm') }),
      events: [
        ev('1', 'kubectl', 'pod3', 'command', '레이블 변경', '사용자가 파드 하나의 레이블을 바꾼다', { pod3: { status: 'removed', sublabel: '셀렉터 밖' } }, { 'rs-p3': { hidden: true } }),
        ev('2', 'rs', 'rs', 'control', '2/3', 'ReplicaSet이 셀렉터에 맞는 파드가 2개뿐인 것을 본다', { rs: { status: 'active', items: [...rsFields, chip('c', '2/3', 'warn')] } }),
        ev('3', 'rs', 'extra', 'request', '새 파드', 'ReplicaSet이 템플릿으로 대체 파드를 만든다', { extra: { status: 'running', label: '새 파드', sublabel: '템플릿으로 대체' }, rs: { status: 'idle', items: [...rsFields, chip('c', '3/3', 'committed')] } }, { 'rs-x': { hidden: false, dashed: false, label: '' } }),
      ],
      note: '스케일 다운할 때는 Pending 파드, 낮은 pod-deletion-cost, 레플리카가 많은 노드의 파드, 최근에 만든 파드 순으로 먼저 지웁니다.',
    },
    {
      id: 's5',
      title: 'Deployment가 ReplicaSet을, ReplicaSet이 파드를 만든다',
      detail: [
        'Deployment에 원하는 상태를 적으면 Deployment 컨트롤러가 실제 상태를 원하는 상태로 바꿉니다. nginx-deployment를 apply하면 ReplicaSet이 만들어지고, 그 ReplicaSet이 `app: nginx` 파드 세 개를 만듭니다.',
      ],
      enter: enter({ deploy: { status: 'idle', items: [chip('r', 'READY 0/3', 'warn')] }, rs: { status: 'hidden' }, pod1: { status: 'hidden' }, pod2: { status: 'hidden' }, pod3: { status: 'hidden' } }, ['k-d']),
      events: [
        ev('1', 'kubectl', 'deploy', 'command', 'apply', 'kubectl이 nginx-deployment.yaml로 Deployment를 만든다', { deploy: { status: 'active' } }),
        ev('2', 'deploy', 'rs', 'request', 'ReplicaSet', 'Deployment가 ReplicaSet nginx-deployment-75675f5897을 만든다', { rs: { ...nginx.rs, status: 'active', items: [chip('d', 'DESIRED 3')] } }, { 'd-rs': { hidden: false } }),
        ev('3', 'rs', 'pod2', 'request', '파드 3개', 'ReplicaSet이 app=nginx 파드 세 개를 만든다', { ...nginx, rs: { ...nginx.rs, status: 'idle', items: [chip('d', 'DESIRED 3')] }, pod1: { ...nginx.pod1, status: 'running' }, pod2: { ...nginx.pod2, status: 'running' }, pod3: { ...nginx.pod3, status: 'running' } }, { 'rs-p1': { hidden: false }, 'rs-p2': { hidden: false }, 'rs-p3': { hidden: false } }),
        ev('4', 'deploy', 'deploy', 'response', 'READY 3/3', 'Deployment의 세 레플리카가 모두 최신이고 가용 상태가 된다', { deploy: { status: 'idle', items: [chip('r', 'READY 3/3', 'committed')] } }),
      ],
      note: 'Deployment가 소유한 ReplicaSet은 직접 관리하지 않아야 합니다. 업데이트와 롤백은 다음 편에서 다룹니다.',
    },
    {
      id: 's6',
      title: 'pod-template-hash가 이름과 레이블에 붙는다',
      detail: [
        'ReplicaSet 이름은 항상 [DEPLOYMENT-NAME]-[HASH] 꼴입니다. Deployment 컨트롤러는 파드 템플릿을 해시한 값을 `pod-template-hash` 레이블로 ReplicaSet 셀렉터, 파드 템플릿 레이블, 기존 파드에 붙여 자식 ReplicaSet끼리 겹치지 않게 합니다.',
      ],
      enter: enter({ ...nginx, deploy: { status: 'idle', items: [chip('r', 'READY 3/3', 'committed')] } }, [...PODS, 'd-rs']),
      events: [
        ev('1', 'deploy', 'rs', 'control', '해시', 'Deployment 컨트롤러가 파드 템플릿의 해시 75675f5897을 ReplicaSet에 붙인다', { rs: { status: 'active' } }),
        ev('2', 'rs', 'pod1', 'data', '레이블', '파드마다 app=nginx,pod-template-hash=75675f5897 레이블이 붙는다', { pod1: { status: 'active', sublabel: 'pod-template-hash=75675f5897' } }),
        ev('3', 'pod1', 'pod1', 'control', '이름', '파드 이름이 nginx-deployment-75675f5897-7ci7o처럼 ReplicaSet 이름에서 이어진다', { rs: { status: 'idle' }, pod1: { status: 'idle' } }),
      ],
      note: '이 레이블은 바꾸지 않아야 합니다.',
    },
    {
      id: 's7',
      title: '직접 스케일한 replicas는 다음 apply에서 덮어써진다',
      detail: [
        '`kubectl scale`로 replicas를 10으로 바꾸면 파드가 늘어납니다. 그 뒤 매니페스트로 `kubectl apply`하면 매니페스트의 값이 앞서 직접 스케일한 값을 덮어씁니다. HPA가 스케일을 관리한다면 `.spec.replicas`를 설정하지 않습니다.',
      ],
      enter: enter({ ...nginx, deploy: { status: 'idle', items: [chip('r', 'replicas: 3')] } }, [...PODS, 'd-rs', 'k-d']),
      events: [
        ev('1', 'kubectl', 'deploy', 'command', 'scale', 'kubectl scale이 nginx-deployment의 replicas를 10으로 바꾼다', { deploy: { status: 'active', items: [chip('r', 'replicas: 10', 'new')] } }),
        ev('2', 'deploy', 'rs', 'control', '10', 'Deployment를 따라 ReplicaSet의 원하는 수가 10이 되어 파드가 늘어난다', { deploy: { status: 'idle' }, rs: { status: 'active', items: [chip('d', 'DESIRED 10', 'new')] } }),
        ev('3', 'kubectl', 'deploy', 'command', 'apply', 'kubectl apply가 매니페스트의 replicas 3으로 Deployment를 덮어쓴다', { deploy: { status: 'active', items: [chip('r', 'replicas: 3', 'warn')] }, rs: { status: 'idle' } }),
        ev('4', 'deploy', 'rs', 'control', '3', 'ReplicaSet의 원하는 수가 다시 3이 된다', { deploy: { status: 'idle' }, rs: { items: [chip('d', 'DESIRED 3')] } }),
      ],
      note: '롤아웃 중에 스케일할 때의 비례 스케일링은 다음 편에서 다룹니다.',
    },
    {
      id: 's8',
      title: '지운 파드 자리를 ReplicaSet이 다시 채운다',
      detail: [
        'Docker Desktop에서 web Deployment의 파드 하나를 지우면, 지운 파드가 Terminating으로 가는 사이 ReplicaSet이 모자란 하나를 템플릿으로 다시 만듭니다. 새 파드는 다른 이름을 받지만 같은 ReplicaSet이 만든 파드입니다.',
      ],
      enter: enter(web, [...PODS, 'd-rs']),
      events: [
        ev('1', 'kubectl', 'pod3', 'command', 'delete pod', 'kubectl이 파드 web-5d8f7c9b6d-x7k2p를 지운다', { pod3: { status: 'stopped', sublabel: 'Terminating' } }),
        ev('2', 'rs', 'rs', 'control', '2/3', 'ReplicaSet이 app=web 파드가 2개뿐인 것을 본다', { rs: { status: 'active', items: [chip('c', 'app=web 2/3', 'warn')] } }),
        ev('3', 'rs', 'pod3', 'request', '새 파드', 'ReplicaSet이 템플릿으로 web-5d8f7c9b6d-h5n6r을 만든다', { pod3: { status: 'active', label: '…-h5n6r', sublabel: 'Pending → ContainerCreating' } }),
        ev('4', 'pod3', 'pod3', 'response', 'Running', '새 파드가 Running이 되어 다시 세 개가 된다', { pod3: { status: 'running', sublabel: 'Running' }, rs: { status: 'idle', items: [chip('c', 'app=web 3/3', 'committed')] } }),
      ],
      note: '파드 수는 ReplicaSet이 맡고, 파드 안 컨테이너 재시작은 노드의 kubelet이 맡습니다. 노드 장애나 유지 보수로 파드가 사라져도 같은 흐름으로 채웁니다.',
    },
  ],
  summary: {
    points: [
      'ReplicaSet은 셀렉터, 레플리카 수, 파드 템플릿으로 정의하고 원하는 수에 맞게 파드를 만들고 지웁니다.',
      '파드는 ownerReferences로 소유자 ReplicaSet을 가리키고, ReplicaSet은 셀렉터에 맞는 소유자 없는 파드도 거둡니다.',
      'Deployment는 ReplicaSet을 소유하고 관리하며, pod-template-hash 레이블로 자식 ReplicaSet을 구분합니다.',
      'kubectl scale로 바꾼 replicas는 매니페스트를 다시 apply하면 덮어써집니다.',
      '파드가 어떤 이유로 사라져도 ReplicaSet이 템플릿으로 새 파드를 만들어 원하는 수를 채웁니다.',
    ],
    commands: [
      'kubectl apply -f https://k8s.io/examples/controllers/nginx-deployment.yaml',
      'kubectl get rs',
      'kubectl get pods --show-labels',
      'kubectl scale deployment/nginx-deployment --replicas=10',
      'kubectl delete pod web-5d8f7c9b6d-x7k2p',
    ],
  },
}

export default lesson
