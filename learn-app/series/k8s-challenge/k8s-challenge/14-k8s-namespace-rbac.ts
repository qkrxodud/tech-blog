// 14편 네임스페이스와 RBAC — 사실은 content/k8s-namespace-rbac/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'nsDef', label: 'ns default', kind: 'group', x: 265, y: 450, w: 470, h: 250 },
  { id: 'nsDev', label: 'ns development', kind: 'group', x: 760, y: 450, w: 440, h: 250 },
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 100, y: 90, sublabel: 'jane' },
  { id: 'authn', label: '인증', kind: 'apiserver', x: 330, y: 90, w: 180, sublabel: '사용자 이름 · 그룹' },
  { id: 'rbac', label: 'RBAC 인가', kind: 'controller', x: 590, y: 90, w: 200, sublabel: 'kube-apiserver 안' },
  { id: 'etcd', label: 'etcd', kind: 'etcd', x: 860, y: 120, w: 230, h: 150, sublabel: 'Role · Binding' },
  { id: 'podsDef', label: 'pods', kind: 'pod', x: 160, y: 400, w: 160, sublabel: 'default' },
  { id: 'secDef', label: 'secrets', kind: 'config', x: 370, y: 400, w: 160, sublabel: 'default' },
  { id: 'svcDef', label: 'Service web', kind: 'service', x: 265, y: 520, w: 190, sublabel: '예시' },
  { id: 'secDev', label: 'secrets', kind: 'config', x: 660, y: 400, w: 160, sublabel: 'development' },
  { id: 'svcDev', label: 'Service web', kind: 'service', x: 860, y: 520, w: 190, sublabel: '예시' },
]
type Id = 'nsDef' | 'nsDev' | 'kubectl' | 'authn' | 'rbac' | 'etcd' | 'podsDef' | 'secDef' | 'svcDef' | 'secDev' | 'svcDev'
const EDGES = ['kubectl-authn', 'authn-rbac', 'rbac-etcd', 'rbac-podsDef', 'rbac-secDef', 'rbac-secDev', 'podsDef-svcDef', 'podsDef-svcDev']
const AUTH = ['kubectl-authn', 'authn-rbac', 'rbac-etcd']

const bindings = [chip('rp', 'RoleBinding read-pods'), chip('pr', 'Role pod-reader')]
const base: Partial<Record<Id, NodePatch>> = { etcd: { items: bindings } }
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = AUTH) => ({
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

const lesson: Lesson = {
  id: 'k8s-namespace-rbac',
  category: 'k8s-challenge',
  order: 14,
  title: '네임스페이스와 RBAC',
  subtitle: '네임스페이스로 이름의 범위를 나누고, 요청이 인증을 거쳐 RoleBinding과 ClusterRoleBinding으로 인가되는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-authn', from: 'kubectl', to: 'authn' },
    { id: 'authn-rbac', from: 'authn', to: 'rbac' },
    { id: 'rbac-etcd', from: 'rbac', to: 'etcd', dashed: true },
    { id: 'rbac-podsDef', from: 'rbac', to: 'podsDef', dashed: true, hidden: true },
    { id: 'rbac-secDef', from: 'rbac', to: 'secDef', dashed: true, hidden: true },
    { id: 'rbac-secDev', from: 'rbac', to: 'secDev', dashed: true, hidden: true },
    { id: 'podsDef-svcDef', from: 'podsDef', to: 'svcDef', hidden: true },
    { id: 'podsDef-svcDev', from: 'podsDef', to: 'svcDev', dashed: true, hidden: true },
  ],
  intro: {
    problem: '여러 팀이 한 클러스터를 쓰면 리소스 이름이 겹치고, 누가 어떤 리소스에 무엇을 할 수 있는지 정해 두지 않으면 모든 요청을 같은 기준으로 받게 됩니다.',
    why: [
      '네임스페이스는 리소스 이름의 범위를 나눠 네임스페이스마다 같은 이름을 쓸 수 있게 합니다. RBAC는 인증으로 정해진 사용자와 그룹을 Role과 ClusterRole의 규칙에 묶어 요청을 인가하고, 허용하는 규칙이 없으면 접근은 기본적으로 거부됩니다.',
    ],
    goals: [
      '네임스페이스마다 따로 있는 같은 이름의 Service',
      '짧은 이름과 FQDN으로 풀리는 Service DNS',
      '인증 다음에 일어나는 RBAC 인가',
      'RoleBinding과 ClusterRoleBinding이 권한을 주는 범위',
      '`kubectl auth can-i`로 권한 확인',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '네임스페이스가 이름의 범위를 나눈다',
      detail: [
        '리소스 이름은 한 네임스페이스 안에서만 겹치지 않으면 됩니다. 그래서 두 네임스페이스에 같은 이름의 Service를 하나씩 둘 수 있습니다. Node, PersistentVolume, StorageClass 같은 클러스터 범위 오브젝트에는 이 범위가 적용되지 않습니다.',
      ],
      enter: enter({}, []),
      events: [
        ev('1', 'nsDef', 'nsDef', 'control', 'ns default', '네임스페이스 하나가 리소스 이름의 범위를 만든다', { nsDef: { status: 'active' } }),
        ev('2', 'svcDef', 'svcDef', 'control', 'Service web', 'default 네임스페이스에 Service web이 있다', { svcDef: { status: 'active' } }),
        ev('3', 'svcDev', 'svcDev', 'control', '같은 이름', '다른 네임스페이스에 같은 이름의 Service web이 부딪히지 않고 있다', { nsDev: { status: 'active' }, svcDev: { status: 'active' } }),
      ],
      note: '네임스페이스는 중첩할 수 없고, 리소스 하나는 한 네임스페이스에만 속합니다. 같은 소프트웨어의 버전 구분은 레이블로 합니다.',
    },
    {
      id: 's2',
      title: '짧은 이름은 같은 네임스페이스로, FQDN은 다른 네임스페이스로',
      detail: [
        'Service를 만들면 `<service-name>.<namespace-name>.svc.cluster.local` 형식의 DNS 항목이 생깁니다. 컨테이너가 Service 이름만 쓰면 같은 네임스페이스의 Service로 풀리고, 다른 네임스페이스의 Service에 닿으려면 FQDN을 씁니다.',
      ],
      enter: enter({ podsDef: { label: '파드', sublabel: 'default · 예시' } }, ['podsDef-svcDef', 'podsDef-svcDev']),
      events: [
        ev('1', 'podsDef', 'svcDef', 'request', 'web', '파드가 짧은 이름 web으로 같은 네임스페이스의 Service를 부른다', { svcDef: { status: 'active' } }),
        ev('2', 'podsDef', 'svcDev', 'request', 'FQDN', '파드가 FQDN으로 다른 네임스페이스의 Service에 닿는다', { svcDev: { status: 'active' } }),
        ev('3', 'svcDev', 'svcDev', 'control', '막히지 않음', '네임스페이스를 넘는 요청도 응답이 돌아온다'),
      ],
      note: '네임스페이스 이름은 DNS 이름에 들어가므로 유효한 RFC 1123 DNS 레이블이어야 합니다.',
    },
    {
      id: 's3',
      title: '요청은 먼저 인증을 거친다',
      detail: [
        '인가는 인증 다음에 일어납니다. 인증 모듈이 요청을 보낸 사용자의 이름과 그 사용자가 속한 그룹 목록을 만들고, 인가는 이 사용자와 그룹, 동사, 리소스, 네임스페이스 같은 요청 속성을 정책과 대조합니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'kubectl', 'authn', 'request', 'GET pods', 'jane이 default 네임스페이스의 파드를 조회하는 요청을 보낸다', { authn: { status: 'active' } }),
        ev('2', 'authn', 'authn', 'control', 'user: jane', '인증 모듈이 요청의 사용자를 jane으로 정한다', { authn: { status: 'active', items: [chip('u', 'user: jane', 'new')] } }),
        ev('3', 'authn', 'rbac', 'data', 'user · group', '인증 결과가 요청 속성과 함께 인가 단계로 넘어간다', { rbac: { status: 'active' } }),
      ],
      note: '인가가 허용한 요청만 어드미션 컨트롤러로 이어집니다.',
    },
    {
      id: 's4',
      title: 'RoleBinding이 Role의 권한을 jane에게 준다',
      detail: [
        'RBAC 인가가 jane을 주체로 가진 바인딩을 찾습니다. default의 RoleBinding read-pods가 jane을 Role pod-reader에 묶고 있고, pod-reader의 규칙에 `pods`에 대한 get, watch, list가 있으므로 요청이 허용됩니다.',
      ],
      enter: enter({ authn: { items: [chip('u', 'user: jane')] } }, [...AUTH, 'rbac-podsDef']),
      events: [
        ev('1', 'rbac', 'etcd', 'request', '바인딩 조회', 'RBAC 인가가 jane이 주체인 바인딩을 찾는다', { etcd: { status: 'active', items: [chip('rp', 'RoleBinding read-pods', 'new'), chip('pr', 'Role pod-reader')] } }),
        ev('2', 'etcd', 'rbac', 'data', 'pod-reader', 'read-pods의 roleRef가 Role pod-reader를 가리킨다', { etcd: { items: [chip('rp', 'RoleBinding read-pods', 'committed'), chip('pr', 'Role pod-reader', 'committed')] } }),
        ev('3', 'rbac', 'podsDef', 'response', '허용', '규칙에 pods의 get이 있어 default의 파드 조회가 허용된다', { podsDef: { status: 'running' } }),
      ],
      note: '권한은 더해지기만 하고 거부 규칙은 없습니다. Role은 언제나 한 네임스페이스 안의 권한을 정합니다.',
    },
    {
      id: 's5',
      title: '허용하는 규칙이 없으면 403으로 거부된다',
      detail: [
        '같은 jane이 default의 Secret을 조회하면, jane에게 Secret 권한을 준 규칙이 없습니다. 모든 인가 모듈이 의견 없음이면 요청은 거부되고 API 서버는 HTTP 403(Forbidden)으로 응답합니다. 접근은 기본적으로 거부됩니다.',
      ],
      enter: enter({ authn: { items: [chip('u', 'user: jane')] } }, [...AUTH, 'rbac-secDef']),
      events: [
        ev('1', 'kubectl', 'authn', 'request', 'GET secrets', 'jane이 default의 Secret을 조회하는 요청을 보낸다', { authn: { status: 'active' } }),
        ev('2', 'authn', 'rbac', 'data', 'user: jane', '인증을 거친 요청이 RBAC 인가로 넘어간다', { rbac: { status: 'active' } }),
        ev('3', 'rbac', 'etcd', 'request', '규칙 확인', 'RBAC 인가가 jane의 바인딩에서 secrets 규칙을 찾지 못한다', { etcd: { status: 'active' } }),
        ev('4', 'rbac', 'kubectl', 'error', '403', '허용하는 규칙이 없어 요청이 HTTP 403으로 거부된다', { secDef: { status: 'error' } }),
      ],
    },
    {
      id: 's6',
      title: 'ClusterRole을 RoleBinding으로 묶으면 그 네임스페이스에만',
      detail: [
        'RoleBinding은 ClusterRole을 참조해 그 ClusterRole을 RoleBinding의 네임스페이스에 묶을 수 있습니다. read-secrets는 ClusterRole secret-reader를 참조하지만 네임스페이스가 development이므로, dave는 development의 Secret만 읽을 수 있습니다.',
      ],
      enter: enter({ kubectl: { sublabel: 'dave' }, etcd: { items: [chip('rs', 'RoleBinding read-secrets'), chip('sr', 'ClusterRole secret-reader')] } }, [...AUTH, 'rbac-secDev', 'rbac-secDef']),
      events: [
        ev('1', 'kubectl', 'authn', 'request', 'GET secrets', 'dave가 Secret 조회 요청을 보낸다', { authn: { status: 'active', items: [chip('u', 'user: dave', 'new')] } }),
        ev('2', 'rbac', 'etcd', 'request', 'read-secrets', 'RBAC 인가가 development의 RoleBinding read-secrets를 찾는다', { rbac: { status: 'active' }, etcd: { status: 'active' } }),
        ev('3', 'rbac', 'secDev', 'response', '허용', 'development의 Secret 조회가 허용된다', { secDev: { status: 'running' }, nsDev: { status: 'active' } }),
        ev('4', 'rbac', 'secDef', 'error', '403', 'default의 Secret은 바인딩 범위 밖이라 거부된다', { secDef: { status: 'error' } }),
      ],
      note: '이 방식으로 공통 롤을 클러스터에 한 번 정의해 두고 여러 네임스페이스에서 재사용할 수 있습니다.',
    },
    {
      id: 's7',
      title: 'ClusterRoleBinding은 모든 네임스페이스에 권한을 준다',
      detail: [
        'ClusterRoleBinding read-secrets-global은 manager 그룹을 ClusterRole secret-reader에 묶습니다. manager 그룹에 속한 사용자는 어느 네임스페이스의 Secret이든 읽을 수 있습니다. 바인딩을 만든 뒤에는 `roleRef`를 바꿀 수 없고, 바꾸려면 지우고 새로 만듭니다.',
      ],
      enter: enter({ kubectl: { sublabel: 'manager 그룹' }, etcd: { items: [chip('rg', 'ClusterRoleBinding read-secrets-global'), chip('sr', 'ClusterRole secret-reader')] } }, [...AUTH, 'rbac-secDev', 'rbac-secDef']),
      events: [
        ev('1', 'kubectl', 'authn', 'request', 'GET secrets', 'manager 그룹의 사용자가 Secret 조회 요청을 보낸다', { authn: { status: 'active', items: [chip('g', 'group: manager', 'new')] } }),
        ev('2', 'rbac', 'etcd', 'request', 'read-secrets-global', 'RBAC 인가가 manager 그룹이 주체인 ClusterRoleBinding을 찾는다', { rbac: { status: 'active' }, etcd: { status: 'active' } }),
        ev('3', 'rbac', 'secDef', 'response', '허용', 'default의 Secret 조회가 허용된다', { secDef: { status: 'running' } }),
        ev('4', 'rbac', 'secDev', 'response', '허용', 'development의 Secret 조회도 허용된다', { secDev: { status: 'running' } }),
      ],
    },
    {
      id: 's8',
      title: 'kubectl auth can-i로 권한을 확인한다',
      detail: [
        '`kubectl auth can-i`는 `SelfSubjectAccessReview` API로 현재 사용자가 그 동작을 할 수 있는지 인가 계층에 묻고 yes나 no를 돌려받습니다. 관리자는 `--as`로 다른 사용자나 ServiceAccount를 가장해 물을 수 있습니다.',
      ],
      enter: enter({ kubectl: { sublabel: 'auth can-i' } }),
      events: [
        ev('1', 'kubectl', 'authn', 'request', 'can-i', 'kubectl이 동작을 나타낸 SelfSubjectAccessReview를 보낸다', { authn: { status: 'active' } }),
        ev('2', 'authn', 'rbac', 'data', '인가 질의', '인가 계층이 요청한 동작이 허용되는지 판단한다', { rbac: { status: 'active' } }),
        ev('3', 'rbac', 'kubectl', 'response', 'yes', 'dev 네임스페이스에 deployments를 만들 수 있으면 yes가 돌아온다', { kubectl: { status: 'active', sublabel: 'yes' } }),
        ev('4', 'rbac', 'kubectl', 'error', 'no', 'prod 네임스페이스처럼 권한이 없으면 no가 돌아온다', { kubectl: { sublabel: 'no' } }),
      ],
      note: 'view, edit, admin은 기본 바인딩 없이 준비된 사용자용 ClusterRole이라 필요한 네임스페이스에 RoleBinding으로 묶어 씁니다.',
    },
  ],
  summary: {
    points: [
      '네임스페이스는 리소스 이름의 범위를 나누고, Node나 PersistentVolume 같은 리소스는 어느 네임스페이스에도 속하지 않습니다.',
      'Service는 짧은 이름이면 같은 네임스페이스로, FQDN이면 다른 네임스페이스로 풀립니다.',
      '요청은 인증으로 사용자와 그룹이 정해진 뒤 인가되고, 허용하는 규칙이 없으면 HTTP 403으로 거부됩니다.',
      'Role과 ClusterRole은 할 수 있는 일을, RoleBinding과 ClusterRoleBinding은 누구에게 어디까지 줄지를 정합니다.',
      '`kubectl auth can-i`로 권한이 의도대로 들어갔는지 확인합니다.',
    ],
    commands: ['kubectl get namespace', 'kubectl api-resources --namespaced=false', 'kubectl auth can-i list secrets --namespace dev --as dave'],
  },
}

export default lesson
