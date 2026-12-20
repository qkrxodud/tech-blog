// 6편 롤링 업데이트와 롤백 — 사실은 content/k8s-rolling-update/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
// ReplicaSet 안의 파드 칩. 이미지 이름을 붙인다.
const pods = (img: string, count: number, tone: NodeItem['tone'] = 'default') => Array.from({ length: count }, (_, i) => chip(`p${i}`, `Pod · ${img}`, tone))

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 110, y: 80, w: 170, sublabel: '사용자 명령' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 390, y: 80, w: 200 },
  { id: 'ctrl', label: 'Deployment 컨트롤러', kind: 'controller', x: 720, y: 80, w: 240, sublabel: 'kube-controller-manager' },
  { id: 'dep', label: 'Deployment', kind: 'workload', x: 150, y: 330, w: 240, h: 110, sublabel: 'nginx-deployment' },
  { id: 'old', label: '옛 ReplicaSet', kind: 'workload', x: 520, y: 250, w: 290, h: 130, sublabel: 'nginx:1.14.2' },
  { id: 'new', label: '새 ReplicaSet', kind: 'workload', x: 520, y: 470, w: 290, h: 130, sublabel: 'nginx:1.16.1' },
  { id: 'hist', label: '리비전 기록', kind: 'file', x: 860, y: 360, w: 220, h: 150, sublabel: 'ReplicaSet에 저장' },
]
type Id = 'kubectl' | 'api' | 'ctrl' | 'dep' | 'old' | 'new' | 'hist'
const EDGES = ['kubectl-api', 'ctrl-api', 'api-dep', 'dep-old', 'dep-new', 'old-hist', 'new-hist']
const CORE = ['kubectl-api', 'ctrl-api', 'api-dep', 'dep-old', 'dep-new']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  dep: { items: [chip('tpl', 'template · nginx:1.14.2')] },
  old: { items: pods('1.14.2', 3) },
  new: { status: 'hidden' },
  hist: { status: 'hidden' },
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

const tplNew = [chip('tpl', 'template · nginx:1.16.1', 'new')]
const tplBad = [chip('tpl', 'template · nginx:1.161', 'warn')]
const done = { dep: { items: tplNew }, old: { items: [] as NodeItem[], sublabel: 'nginx:1.14.2 · 0개' }, new: { status: 'idle' as const, items: pods('1.16.1', 3, 'committed') } }
const revs = (n3?: boolean) => [chip('r1', 'REVISION 1 · nginx:1.14.2'), chip('r2', 'REVISION 2 · nginx:1.16.1', 'committed'), ...(n3 ? [chip('r3', 'REVISION 3 · nginx:1.161', 'warn')] : [])]

const lesson: Lesson = {
  id: 'k8s-rolling-update',
  category: 'k8s-challenge',
  order: 6,
  title: '롤링 업데이트와 롤백',
  subtitle: '파드 템플릿을 바꾸면 Deployment가 새 ReplicaSet을 늘리고 옛 ReplicaSet을 줄이는 흐름과, 멈춘 롤아웃을 이전 리비전으로 되돌리는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-api', from: 'kubectl', to: 'api' },
    { id: 'ctrl-api', from: 'ctrl', to: 'api', label: 'watch', dashed: true },
    { id: 'api-dep', from: 'api', to: 'dep' },
    { id: 'dep-old', from: 'dep', to: 'old' },
    { id: 'dep-new', from: 'dep', to: 'new' },
    { id: 'old-hist', from: 'old', to: 'hist', dashed: true, hidden: true },
    { id: 'new-hist', from: 'new', to: 'hist', dashed: true, hidden: true },
  ],
  intro: {
    problem: 'Deployment의 이미지를 바꾸면 파드가 어떤 순서로 바뀌는지, 잘못된 이미지로 바꿨을 때 어떻게 되돌리는지가 명령만 봐서는 보이지 않습니다.',
    why: [
      'Deployment는 파드 템플릿이 바뀔 때만 롤아웃을 시작하고, 새 ReplicaSet을 만들어 옛 ReplicaSet과 개수를 주고받으며 파드를 바꿉니다. 리비전마다 파드 템플릿이 ReplicaSet에 남아 있어서 이전 리비전으로 롤백할 수 있습니다.',
    ],
    goals: [
      '파드 템플릿 변경으로 시작되는 롤아웃',
      '25% max unavailable, 25% max surge 안에서 진행되는 롤링 업데이트',
      '롤아웃 도중 다시 업데이트하는 롤오버',
      '잘못된 이미지로 멈춘 롤아웃과 rollout undo',
      '일시 중지와 재개, Recreate와 RollingUpdate 전략',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '파드 템플릿이 바뀌면 롤아웃이 시작된다',
      detail: [
        '`kubectl set image`로 `nginx-deployment`의 이미지를 `nginx:1.14.2`에서 `nginx:1.16.1`로 바꿉니다. 롤아웃은 파드 템플릿(`.spec.template`)이 바뀔 때만 시작되고, Deployment 컨트롤러는 새 템플릿에 맞는 새 ReplicaSet을 만듭니다.',
      ],
      enter: enter({}),
      events: [
        ev('0s', 'kubectl', 'api', 'command', 'set image', 'kubectl이 컨테이너 nginx의 이미지를 nginx:1.16.1로 바꾼다', { api: { status: 'active' } }),
        ev('0s', 'api', 'dep', 'data', '템플릿 변경', 'API 서버가 Deployment의 파드 템플릿을 새 이미지로 저장한다', { dep: { status: 'active', items: tplNew } }),
        ev('0s', 'api', 'ctrl', 'data', 'watch', 'Deployment 컨트롤러가 바뀐 파드 템플릿을 본다', { ctrl: { status: 'active' } }),
        ev('1s', 'dep', 'new', 'control', '새 ReplicaSet', 'Deployment 컨트롤러가 새 ReplicaSet을 만든다', { new: { status: 'idle', items: [] } }),
      ],
      note: '스케일처럼 replicas만 바꾸는 변경은 파드 템플릿이 그대로라서 롤아웃도 리비전도 만들지 않습니다.',
    },
    {
      id: 's2',
      title: '새 ReplicaSet은 늘리고 옛 ReplicaSet은 줄인다',
      detail: [
        '새 ReplicaSet을 1개로 늘려 그 파드가 뜨기를 기다린 뒤, 옛 ReplicaSet을 2개로 줄이고 새 ReplicaSet을 2개로 늘리는 식으로 번갈아 옮깁니다. 기본값(25% max unavailable, 25% max surge)에서 레플리카가 3개면 사용 가능한 파드는 3개 이상, 전체는 4개 이하입니다.',
      ],
      enter: enter({ dep: { items: tplNew }, new: { status: 'idle', items: [] } }),
      events: [
        ev('0s', 'dep', 'new', 'control', '새 → 1', '새 ReplicaSet을 1개로 늘려 전체 파드가 4개가 된다', { new: { status: 'active', items: pods('1.16.1', 1, 'new') } }),
        ev('2s', 'dep', 'old', 'control', '옛 → 2', '새 파드가 뜨자 옛 ReplicaSet을 2개로 줄인다', { old: { items: pods('1.14.2', 2) } }),
        ev('2s', 'dep', 'new', 'control', '새 → 2', '새 ReplicaSet을 2개로 늘린다', { new: { items: pods('1.16.1', 2, 'new') } }),
        ev('5s', 'dep', 'old', 'control', '반복', '같은 방식으로 새 ReplicaSet이 3개, 옛 ReplicaSet이 0개가 된다', { ...done, new: { status: 'active', items: pods('1.16.1', 3, 'committed') } }),
      ],
      note: '새 파드가 충분히 뜨기 전에는 옛 파드를 지우지 않고, 옛 파드가 충분히 지워지기 전에는 새 파드를 만들지 않습니다.',
    },
    {
      id: 's3',
      title: '롤아웃 도중 다시 바꾸면 롤오버가 일어난다',
      detail: [
        '`nginx:1.14.2` 레플리카 5개를 만드는 중 3개만 만들어진 시점에 `nginx:1.16.1`로 바꾸면, Deployment는 나머지 2개를 기다리지 않습니다. 직전까지 늘리던 ReplicaSet을 옛 ReplicaSet 목록에 넣고 줄이면서 새 ReplicaSet을 늘립니다.',
      ],
      enter: enter({ dep: { items: [chip('tpl', 'template · nginx:1.14.2 × 5')] }, old: { label: '늘리던 ReplicaSet', items: pods('1.14.2', 3, 'new') } }),
      events: [
        ev('0s', 'kubectl', 'api', 'command', '다시 업데이트', 'kubectl이 진행 중인 Deployment를 nginx:1.16.1 레플리카 5개로 바꾼다', { dep: { status: 'active', items: [chip('tpl', 'template · nginx:1.16.1 × 5', 'new')] } }),
        ev('0s', 'dep', 'old', 'error', '옛 목록으로', 'Deployment 컨트롤러가 늘리던 ReplicaSet을 옛 ReplicaSet 목록에 넣는다', { old: { label: '옛 ReplicaSet', items: pods('1.14.2', 3, 'expired') } }),
        ev('1s', 'dep', 'new', 'control', '새로 늘리기', '1.14.2 파드 3개를 지우며 1.16.1 파드를 만들기 시작한다', { old: { items: [] }, new: { status: 'active', items: pods('1.16.1', 2, 'new') } }),
      ],
    },
    {
      id: 's4',
      title: '잘못된 이미지로 롤아웃이 멈춘다',
      detail: [
        '이미지를 `nginx:1.161`로 잘못 적으면 새 ReplicaSet의 파드 하나가 `ImagePullBackOff`에 머뭅니다. Deployment 컨트롤러는 `maxUnavailable`에 따라 새 ReplicaSet을 더 늘리지 않고, 옛 파드 3개는 계속 실행됩니다.',
      ],
      enter: enter({ dep: { items: tplNew }, old: { label: '안정적인 ReplicaSet', sublabel: 'nginx:1.16.1', items: pods('1.16.1', 3, 'committed') } }),
      events: [
        ev('0s', 'kubectl', 'api', 'command', 'set image', 'kubectl이 이미지를 nginx:1.161로 잘못 바꾼다', { dep: { status: 'active', items: tplBad } }),
        ev('1s', 'dep', 'new', 'control', '새 → 1', 'Deployment 컨트롤러가 nginx:1.161 ReplicaSet을 1개로 늘린다', { new: { status: 'active', label: '새 ReplicaSet', sublabel: 'nginx:1.161', items: [chip('p0', 'Pod · ImagePullBackOff', 'warn')] } }),
        ev('6s', 'new', 'new', 'error', '멈춤', '새 파드가 이미지 풀 루프에 빠져 준비되지 않는다', { new: { status: 'error' } }),
        ev('6s', 'ctrl', 'dep', 'control', '더 늘리지 않음', 'Deployment 컨트롤러가 잘못된 롤아웃을 멈추고 새 ReplicaSet을 더 늘리지 않는다', { ctrl: { status: 'active' }, old: { status: 'active' } }),
      ],
      note: '이때 `kubectl rollout status`는 1 out of 3 new replicas have been updated에서 멈춰 있습니다.',
    },
    {
      id: 's5',
      title: '리비전마다 파드 템플릿이 ReplicaSet에 남는다',
      detail: [
        '`kubectl rollout history`로 리비전을 봅니다. 리비전은 롤아웃이 시작될 때만 만들어지고, 각 리비전의 설정은 그 ReplicaSet에 저장됩니다. `.spec.revisionHistoryLimit`(기본값 10)만큼 옛 ReplicaSet을 보관하고, 0이면 롤백할 수 없습니다.',
      ],
      enter: enter({ dep: { items: tplBad }, old: { label: '안정적인 ReplicaSet', sublabel: 'nginx:1.16.1', items: pods('1.16.1', 3, 'committed') }, new: { status: 'error', sublabel: 'nginx:1.161', items: [chip('p0', 'Pod · ImagePullBackOff', 'warn')] } }, [...CORE, 'old-hist', 'new-hist']),
      events: [
        ev('0s', 'kubectl', 'api', 'request', 'rollout history', 'kubectl이 Deployment의 리비전 목록을 조회한다', { api: { status: 'active' } }),
        ev('0s', 'old', 'hist', 'data', 'REVISION 2', '안정적인 ReplicaSet이 리비전 2의 파드 템플릿을 들고 있다', { hist: { status: 'idle', items: revs() } }),
        ev('0s', 'new', 'hist', 'data', 'REVISION 3', '잘못된 ReplicaSet이 리비전 3의 파드 템플릿을 들고 있다', { hist: { status: 'active', items: revs(true) } }),
      ],
      note: 'CHANGE-CAUSE는 Deployment의 kubernetes.io/change-cause 어노테이션에서 복사됩니다.',
    },
    {
      id: 's6',
      title: 'rollout undo로 리비전 2로 되돌린다',
      detail: [
        '`kubectl rollout undo`는 Deployment의 파드 템플릿을 이전 리비전으로 되돌립니다. 특정 리비전은 `--to-revision`으로 고릅니다. Deployment 컨트롤러가 `DeploymentRollback` 이벤트를 남기고, 잘못된 ReplicaSet을 0으로 줄입니다.',
      ],
      enter: enter({ dep: { items: tplBad }, old: { label: '안정적인 ReplicaSet', sublabel: 'nginx:1.16.1', items: pods('1.16.1', 3, 'committed') }, new: { status: 'error', sublabel: 'nginx:1.161', items: [chip('p0', 'Pod · ImagePullBackOff', 'warn')] }, hist: { status: 'idle', items: revs(true) } }, [...CORE, 'old-hist', 'new-hist']),
      events: [
        ev('0s', 'kubectl', 'api', 'command', 'rollout undo', 'kubectl이 현재 롤아웃을 취소하고 이전 리비전으로 되돌린다', { api: { status: 'active' } }),
        ev('0s', 'api', 'dep', 'data', '템플릿 복원', '파드 템플릿이 리비전 2의 nginx:1.16.1로 돌아간다', { dep: { status: 'active', items: [chip('tpl', 'template · nginx:1.16.1', 'committed'), chip('rev', 'revision=4', 'new')] } }),
        ev('0s', 'ctrl', 'dep', 'control', 'DeploymentRollback', 'Deployment 컨트롤러가 리비전 2로 롤백한 이벤트를 남긴다', { ctrl: { status: 'active' } }),
        ev('1s', 'dep', 'new', 'control', '0으로', '잘못된 ReplicaSet을 0으로 줄이고 안정적인 파드 3개는 그대로 둔다', { new: { status: 'removed', items: [], sublabel: 'nginx:1.161 · 0개' }, old: { status: 'active' } }),
      ],
      note: '롤백할 때는 파드 템플릿 부분만 되돌아가고, replicas 같은 다른 값은 그대로입니다.',
    },
    {
      id: 's7',
      title: '일시 중지한 동안 변경을 모았다가 한 번에 적용한다',
      detail: [
        '`kubectl rollout pause` 뒤에는 이미지와 리소스를 바꿔도 롤아웃이 일어나지 않고 기존 ReplicaSet도 그대로입니다. `kubectl rollout resume`을 하면 모든 변경을 담은 새 ReplicaSet이 올라옵니다.',
      ],
      enter: enter({ dep: { sublabel: 'nginx-deployment' }, old: { label: 'nginx-2142116321', sublabel: '기존 ReplicaSet' }, new: { status: 'hidden' } }),
      events: [
        ev('0s', 'kubectl', 'dep', 'command', 'pause', 'kubectl이 Deployment의 롤아웃을 일시 중지한다', { dep: { status: 'stopped', sublabel: 'paused' } }),
        ev('10s', 'kubectl', 'dep', 'command', 'set image', '이미지를 nginx:1.16.1로 바꿔도 새 롤아웃은 시작되지 않는다', { dep: { items: [chip('tpl', 'template · nginx:1.16.1', 'warn')] } }),
        ev('20s', 'kubectl', 'dep', 'command', 'set resources', '리소스 limits를 cpu=200m, memory=512Mi로 바꾼다', { dep: { items: [chip('tpl', 'template · nginx:1.16.1', 'warn'), chip('res', 'limits · cpu·memory', 'warn')] } }),
        ev('30s', 'kubectl', 'dep', 'command', 'resume', '롤아웃을 재개하자 모든 변경을 담은 새 ReplicaSet이 올라온다', { dep: { status: 'active', sublabel: 'resumed', items: [chip('tpl', 'template · nginx:1.16.1', 'new'), chip('res', 'limits · cpu·memory', 'new')] }, new: { status: 'active', label: 'nginx-3926361531', sublabel: '새 ReplicaSet', items: pods('1.16.1', 3, 'new') }, old: { items: [], sublabel: '0개' } }),
      ],
      note: '일시 중지된 Deployment는 재개하기 전까지 롤백할 수 없고, 그동안 진행 기한도 검사하지 않습니다.',
    },
    {
      id: 's8',
      title: 'Recreate는 다 지우고, RollingUpdate는 조금씩 바꾼다',
      detail: [
        '`.spec.strategy.type`은 `Recreate`나 `RollingUpdate`이고 기본값은 `RollingUpdate`입니다. Recreate는 옛 리비전의 파드를 모두 종료하고 제거가 끝난 뒤 새 파드를 만듭니다. RollingUpdate는 `maxUnavailable`(내림)과 `maxSurge`(올림)로 속도를 조절하고, 두 값은 동시에 0일 수 없습니다.',
      ],
      enter: enter({}),
      events: [
        ev('0s', 'dep', 'old', 'error', 'Recreate', 'Recreate 전략이 옛 리비전의 파드를 모두 바로 종료한다', { old: { status: 'removed', items: [] } }),
        ev('5s', 'dep', 'new', 'control', '제거 후 생성', '제거가 끝나기를 기다린 뒤 새 리비전의 파드를 만든다', { new: { status: 'active', items: pods('1.16.1', 3, 'new') } }),
        ev('10s', 'dep', 'dep', 'control', 'RollingUpdate', '기본 전략 RollingUpdate는 maxUnavailable과 maxSurge 안에서 두 ReplicaSet을 조금씩 옮긴다', { dep: { status: 'active', sublabel: 'maxUnavailable 30% · maxSurge 30%' } }),
      ],
      note: '두 값을 30%로 두면 업데이트 내내 사용 가능한 파드는 70% 이상, 전체 파드는 130% 이하입니다.',
    },
  ],
  summary: {
    points: [
      'Deployment의 롤아웃과 리비전은 파드 템플릿이 바뀔 때만 생기고, 스케일은 롤아웃을 일으키지 않습니다.',
      '롤링 업데이트는 새 ReplicaSet을 늘리고 옛 ReplicaSet을 줄이며, 기본값으로 원하는 파드 수의 75% 이상, 125% 이하를 지킵니다.',
      '롤아웃 도중 다시 업데이트하면 직전 ReplicaSet을 옛 목록에 넣고 바로 방향을 바꿉니다.',
      '리비전의 파드 템플릿은 ReplicaSet에 남아 있어서 rollout undo로 되돌릴 수 있고, revisionHistoryLimit만큼 보관됩니다.',
      'progressDeadlineSeconds(기본값 600)를 넘기면 Progressing condition이 False, ProgressDeadlineExceeded가 됩니다.',
    ],
    commands: [
      'kubectl set image deployment/nginx-deployment nginx=nginx:1.16.1',
      'kubectl rollout status deployment/nginx-deployment',
      'kubectl rollout history deployment/nginx-deployment',
      'kubectl rollout undo deployment/nginx-deployment --to-revision=2',
      'kubectl rollout pause deployment/nginx-deployment',
      'kubectl rollout resume deployment/nginx-deployment',
    ],
  },
}

export default lesson
