// 12편 프로브: liveness, readiness, startup — 사실은 content/k8s-probes/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 160, y: 300, w: 200, sublabel: '노드에서 프로브 실행' },
  { id: 'pod', label: '파드 web-1', kind: 'pod', x: 500, y: 300, w: 260, sublabel: '컨테이너 실행 중' },
  { id: 'ctrl', label: 'EndpointSlice 컨트롤러', kind: 'controller', x: 500, y: 90, w: 260, sublabel: 'Ready 조건을 본다' },
  { id: 'eps', label: 'EndpointSlice', kind: 'service', x: 850, y: 90, w: 230, sublabel: '파드 IP 목록' },
  { id: 'svc', label: 'Service', kind: 'service', x: 850, y: 300, w: 200, sublabel: '준비된 파드로만' },
  { id: 'pod2', label: '파드 web-2', kind: 'pod', x: 850, y: 500, w: 220, sublabel: '준비됨 (예시)' },
]
type Id = 'kubelet' | 'pod' | 'ctrl' | 'eps' | 'svc' | 'pod2'
const EDGES = ['kubelet-pod', 'ctrl-pod', 'ctrl-eps', 'svc-pod', 'svc-pod2']

const epsBoth = [chip('a', 'web-1 IP', 'committed'), chip('b', 'web-2 IP', 'committed')]
const epsOne = [chip('a', 'web-1 IP', 'expired'), chip('b', 'web-2 IP', 'committed')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  eps: { items: epsBoth },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = ['kubelet-pod']) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
const ALL = ['kubelet-pod', 'ctrl-pod', 'ctrl-eps', 'svc-pod', 'svc-pod2']
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})

const lesson: Lesson = {
  id: 'k8s-probes',
  category: 'k8s-challenge',
  order: 12,
  title: '프로브: liveness, readiness, startup',
  subtitle: 'kubelet이 스타트업, 라이브니스, 레디니스 프로브로 컨테이너를 진단하고, 실패하면 컨테이너를 재시작하거나 EndpointSlice에서 파드 IP를 빼는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubelet-pod', from: 'kubelet', to: 'pod', label: 'probe', dashed: true },
    { id: 'ctrl-pod', from: 'ctrl', to: 'pod', label: 'Ready 조건', dashed: true, hidden: true },
    { id: 'ctrl-eps', from: 'ctrl', to: 'eps', hidden: true },
    { id: 'svc-pod', from: 'svc', to: 'pod', hidden: true },
    { id: 'svc-pod2', from: 'svc', to: 'pod2', hidden: true },
  ],
  intro: {
    problem: '컨테이너가 실행 중이라고 해서 애플리케이션이 정상이거나 트래픽을 받을 준비가 된 것은 아닙니다. 교착 상태에 빠졌거나 아직 초기화 중인 컨테이너를 쿠버네티스가 알아차릴 방법이 필요합니다.',
    why: [
      '프로브는 kubelet이 컨테이너에 대해 주기적으로 수행하는 진단입니다. 스타트업과 라이브니스 프로브가 실패하면 컨테이너가 다시 시작되고, 레디니스 프로브가 실패하면 컨테이너는 그대로 둔 채 트래픽에서만 빠집니다.',
    ],
    goals: [
      '세 종류의 프로브와 각각 실패했을 때 kubelet이 하는 일',
      '점검 방식 exec, httpGet, tcpSocket, grpc',
      '`initialDelaySeconds`, `periodSeconds`, `failureThreshold` 같은 설정 필드',
      '스타트업 프로브로 느리게 시작하는 컨테이너 보호하기',
      '레디니스 실패로 EndpointSlice에서 파드 IP가 빠지는 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '프로브는 kubelet이 주기적으로 하는 진단',
      detail: [
        '프로브는 kubelet이 컨테이너에 대해 주기적으로 수행하는 진단입니다. 진단할 때 kubelet은 컨테이너 안에서 코드를 실행하거나 네트워크 요청을 보내고, 결과에 따라 정상이 아닌 컨테이너를 재시작하거나 준비되지 않은 컨테이너로 트래픽을 보내지 않습니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'kubelet', 'pod', 'request', 'probe', 'kubelet이 실행 중인 컨테이너에 프로브를 수행한다', { kubelet: { status: 'active' }, pod: { status: 'active' } }),
        ev('2', 'pod', 'kubelet', 'response', '결과', '컨테이너가 진단 결과를 돌려준다', { pod: { status: 'running' } }),
        ev('3', 'kubelet', 'kubelet', 'control', '세 종류', 'kubelet이 스타트업, 라이브니스, 레디니스 프로브를 선택적으로 수행한다', { kubelet: { items: [chip('s', 'startup'), chip('l', 'liveness'), chip('r', 'readiness')] } }),
      ],
      note: '세 프로브는 쓰임새가 다르고, 실패했을 때 kubelet이 하는 일도 다릅니다.',
    },
    {
      id: 's2',
      title: '스타트업 프로브가 성공한 뒤 나머지 둘이 돈다',
      detail: [
        '스타트업 프로브는 애플리케이션이 시작되었는지 확인하고 시작할 때만 실행됩니다. 이 프로브가 성공할 때까지 라이브니스와 레디니스 프로브는 실행되지 않고, 성공하면 두 프로브가 각자 주기적으로 돕니다.',
      ],
      enter: enter({ pod: { status: 'active', sublabel: '시작 중' } }),
      events: [
        ev('1', 'kubelet', 'pod', 'request', 'startup', 'kubelet이 스타트업 프로브로 애플리케이션이 시작되었는지 확인한다', { pod: { items: [chip('s', 'startup 확인 중', 'cached')] } }),
        ev('2', 'pod', 'kubelet', 'response', '성공', '스타트업 프로브가 성공한다', { pod: { status: 'running', sublabel: '컨테이너 실행 중', items: [chip('s', 'started', 'committed')] } }),
        ev('3', 'kubelet', 'pod', 'request', 'liveness', 'kubelet이 라이브니스 프로브를 주기적으로 수행하기 시작한다'),
        ev('4', 'kubelet', 'pod', 'request', 'readiness', 'kubelet이 레디니스 프로브도 따로 주기적으로 수행한다', { pod: { items: [chip('s', 'started', 'committed'), chip('r', 'ready', 'committed')] } }),
      ],
      note: '스타트업 프로브가 실패하면 kubelet은 컨테이너를 종료하고, 컨테이너는 재시작 정책을 따릅니다.',
    },
    {
      id: 's3',
      title: '점검 방식은 네 가지',
      detail: [
        'exec는 컨테이너 안에서 명령을 실행해 0을 반환하면 성공입니다. httpGet은 응답 코드가 200 이상 400 미만이면 성공이고, tcpSocket은 지정한 포트로 연결이 맺어지면 성공입니다. grpc는 gRPC Health Checking Protocol을 쓰고 모든 오류를 실패로 봅니다.',
      ],
      enter: enter({ pod: { status: 'running' } }),
      events: [
        ev('1', 'kubelet', 'pod', 'request', 'exec', 'kubelet이 컨테이너 안에서 명령을 실행하고 종료 코드를 본다'),
        ev('2', 'kubelet', 'pod', 'request', 'httpGet', 'kubelet이 HTTP GET 요청을 보내고 응답 코드를 본다'),
        ev('3', 'kubelet', 'pod', 'request', 'tcpSocket', 'kubelet이 지정한 포트로 TCP 연결을 열어 본다'),
        ev('4', 'kubelet', 'pod', 'request', 'grpc', 'kubelet이 gRPC 헬스 체크 프로토콜로 검사한다'),
      ],
      note: '세 종류의 프로브 모두 이 네 방식 중 하나로 점검합니다. 이름 붙인 포트는 HTTP와 TCP 프로브에만 쓸 수 있습니다.',
    },
    {
      id: 's4',
      title: '라이브니스 실패: 컨테이너를 재시작한다',
      detail: [
        'liveness-exec 예제는 `cat /tmp/healthy`로 검사합니다. 컨테이너가 뜬 뒤 30초가 지나 파일이 지워지면 명령이 실패 코드를 반환하고, 허용 횟수보다 많이 실패하면 kubelet이 컨테이너를 종료하고 재시작합니다.',
      ],
      enter: enter({ pod: { status: 'running', items: [chip('l', 'liveness ✓', 'committed')] } }),
      events: [
        ev('1', 'kubelet', 'pod', 'request', 'cat /tmp/healthy', 'kubelet이 라이브니스 프로브로 파일을 읽는 명령을 실행한다'),
        ev('2', 'pod', 'kubelet', 'error', 'Unhealthy', '파일이 지워진 뒤 명령이 실패 코드를 반환한다', { pod: { status: 'error', items: [chip('l', 'liveness 실패', 'warn')] } }),
        ev('3', 'kubelet', 'pod', 'control', 'Killing', 'kubelet이 컨테이너를 종료하고 다시 시작한다', { pod: { status: 'active', sublabel: '재시작 중' } }),
        ev('4', 'pod', 'pod', 'control', 'RESTARTS 1', '컨테이너가 다시 실행 상태로 돌아오고 RESTARTS가 늘어난다', { pod: { status: 'running', sublabel: 'RESTARTS 1', items: [chip('l', 'liveness ✓', 'committed')] } }),
      ],
      note: '라이브니스 프로브는 레디니스 프로브가 성공하기를 기다리지 않습니다.',
    },
    {
      id: 's5',
      title: '설정 필드로 시점과 허용 횟수를 정한다',
      detail: [
        '`initialDelaySeconds`는 컨테이너가 시작된 뒤 첫 프로브까지 기다리는 초 수이고, `periodSeconds`는 프로브 간격입니다. 프로브가 `failureThreshold`만큼 연속으로 실패하면 쿠버네티스는 검사 전체가 실패했다고 봅니다.',
      ],
      enter: enter({ pod: { status: 'running' } }),
      events: [
        ev('1', 'kubelet', 'kubelet', 'control', 'initialDelaySeconds', 'kubelet이 첫 프로브 전에 정해진 초 수만큼 기다린다', { kubelet: { status: 'active' } }),
        ev('2', 'kubelet', 'pod', 'request', 'periodSeconds', 'kubelet이 정해진 간격마다 프로브를 수행한다'),
        ev('3', 'pod', 'kubelet', 'error', '연속 실패', '프로브가 정해진 시간 안에 끝나지 못하거나 실패한다', { pod: { items: [chip('f', '실패 ×3', 'warn')] } }),
        ev('4', 'kubelet', 'kubelet', 'control', 'failureThreshold', 'kubelet이 연속 실패 횟수를 채우면 검사 전체를 실패로 판정한다'),
      ],
      note: '기본값은 지연 0초, 간격 10초, 타임아웃 1초, 연속 실패 3번입니다. 라이브니스와 스타트업 프로브의 successThreshold는 1이어야 합니다.',
    },
    {
      id: 's6',
      title: '느리게 시작하는 컨테이너는 스타트업 프로브로 보호한다',
      detail: [
        '첫 초기화가 오래 걸리면 스타트업 프로브의 failureThreshold * periodSeconds를 최악의 시작 시간보다 길게 잡습니다. 30 * 10이면 최대 300초를 기다리고, 한 번 성공하면 라이브니스 프로브가 넘겨받습니다.',
      ],
      enter: enter({ pod: { status: 'active', sublabel: '초기화 중' } }),
      events: [
        ev('1', 'kubelet', 'pod', 'request', 'startup', 'kubelet이 스타트업 프로브를 실행하고 라이브니스는 아직 미룬다', { pod: { items: [chip('s', 'startup 대기', 'cached')] } }),
        ev('2', 'pod', 'kubelet', 'error', '실패', '아직 시작 중이라 스타트업 프로브가 실패해도 허용 횟수 안에서 다시 검사한다'),
        ev('3', 'pod', 'kubelet', 'response', '성공', '시작을 마친 뒤 스타트업 프로브가 한 번 성공한다', { pod: { status: 'running', sublabel: '컨테이너 실행 중', items: [chip('s', 'started', 'committed')] } }),
        ev('4', 'kubelet', 'pod', 'request', 'liveness', '라이브니스 프로브가 넘겨받아 교착 상태에 빠르게 대응한다', { pod: { items: [chip('s', 'started', 'committed'), chip('l', 'liveness ✓', 'committed')] } }),
      ],
      note: '스타트업 프로브가 끝내 성공하지 못하면 컨테이너는 300초 뒤 종료되고 restartPolicy를 따릅니다.',
    },
    {
      id: 's7',
      title: '레디니스 실패: EndpointSlice에서 파드 IP가 빠진다',
      detail: [
        '레디니스 프로브가 연속으로 실패하면 kubelet은 컨테이너를 계속 실행하면서 파드의 `Ready` 조건을 `false`로 설정합니다. EndpointSlice 컨트롤러는 매칭되는 모든 Service의 EndpointSlice에서 파드 IP를 제거하고, 트래픽은 준비된 다른 파드로만 갑니다.',
      ],
      enter: enter({ pod: { status: 'running', items: [chip('r', 'ready', 'committed')] }, pod2: { status: 'running' } }, ALL),
      events: [
        ev('1', 'kubelet', 'pod', 'error', 'readiness ✕', 'kubelet의 레디니스 프로브가 연속으로 실패한다', { pod: { items: [chip('r', 'readiness 실패', 'warn')] } }),
        ev('2', 'kubelet', 'pod', 'control', 'Ready=false', 'kubelet이 컨테이너는 그대로 두고 파드의 Ready 조건을 false로 설정한다', { pod: { sublabel: '컨테이너 계속 실행' } }),
        ev('3', 'pod', 'ctrl', 'data', 'Ready 조건', 'EndpointSlice 컨트롤러가 파드의 Ready 조건이 false인 것을 본다', { ctrl: { status: 'active' } }),
        ev('4', 'ctrl', 'eps', 'control', 'IP 제거', 'EndpointSlice 컨트롤러가 EndpointSlice에서 파드 IP를 제거한다', { eps: { status: 'active', items: epsOne } }, { 'svc-pod': { hidden: true } }),
        ev('5', 'svc', 'pod2', 'request', '트래픽', 'Service의 트래픽이 준비된 다른 파드로만 간다', { svc: { status: 'active' }, pod2: { status: 'active' } }),
      ],
      note: 'kubelet은 레디니스 프로브를 계속 돌리고, 다시 성공하면 파드는 Ready로 돌아옵니다.',
    },
    {
      id: 's8',
      title: '실습: 엔드포인트가 ready=false로 바뀐다',
      detail: [
        'kind 클러스터에서 첫째 파드의 ready.html을 지우면 레디니스 프로브가 404를 받습니다. 그 파드는 READY 0/1이 되고 엔드포인트는 `ready=false`로 바뀌지만 `RESTARTS`는 0 그대로입니다.',
      ],
      enter: enter({ pod: { status: 'running', items: [chip('r', 'ready', 'committed')] }, pod2: { status: 'running' } }, ALL),
      events: [
        ev('1', 'pod', 'pod', 'command', 'rm ready.html', '사용자가 kubectl exec로 첫째 파드의 ready.html을 지운다'),
        ev('2', 'kubelet', 'pod', 'error', '404', 'kubelet의 레디니스 프로브가 404를 받아 실패한다', { pod: { sublabel: 'READY 0/1 · 재시작 0', items: [chip('r', 'readiness 실패', 'warn')] } }),
        ev('3', 'ctrl', 'eps', 'data', 'ready=false', 'EndpointSlice의 첫째 파드 엔드포인트가 ready=false로 바뀐다', { eps: { status: 'active', items: epsOne } }, { 'svc-pod': { hidden: true } }),
        ev('4', 'svc', 'pod2', 'request', '트래픽', 'Service의 트래픽이 ready=true인 둘째 파드로 간다', { pod2: { status: 'active' } }),
      ],
      note: 'live.html을 지우면 반대로 라이브니스 프로브가 실패해 컨테이너가 재시작되고, 이벤트에 Unhealthy와 Killing이 남습니다.',
    },
  ],
  summary: {
    points: [
      '프로브는 kubelet이 컨테이너 안에서 코드를 실행하거나 네트워크 요청을 보내 주기적으로 하는 진단입니다.',
      '스타트업과 라이브니스 프로브가 실패하면 컨테이너가 재시작되고, 레디니스 프로브가 실패하면 트래픽에서만 빠집니다.',
      '점검 방식은 exec, httpGet, tcpSocket, grpc이고, httpGet은 200 이상 400 미만을 성공으로 봅니다.',
      '스타트업 프로브는 failureThreshold * periodSeconds만큼 시작을 기다려 느린 컨테이너가 라이브니스 실패로 죽지 않게 합니다.',
      '레디니스가 실패하면 파드의 Ready 조건이 false가 되고 EndpointSlice 컨트롤러가 EndpointSlice에서 파드 IP를 제거합니다.',
    ],
    commands: ['kubectl describe pod liveness-exec', 'kubectl get endpointslices -l kubernetes.io/service-name=web'],
  },
}

export default lesson
