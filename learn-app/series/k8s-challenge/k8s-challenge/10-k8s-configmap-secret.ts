// 10편 컨피그맵과 시크릿 — 사실은 content/k8s-configmap-secret/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'kubectl', label: 'kubectl', kind: 'client', x: 110, y: 90, sublabel: '사용자' },
  { id: 'api', label: 'kube-apiserver', kind: 'apiserver', x: 400, y: 90, w: 200, sublabel: 'API 서버' },
  { id: 'etcd', label: 'etcd', kind: 'etcd', x: 780, y: 100, w: 260, h: 120, sublabel: '기본: 암호화 없음' },
  { id: 'cm', label: 'ConfigMap', kind: 'config', x: 140, y: 290, w: 210, sublabel: 'app-config · app-files' },
  { id: 'secret', label: 'Secret', kind: 'config', x: 140, y: 470, w: 210, sublabel: 'db-secret' },
  { id: 'kubelet', label: 'kubelet', kind: 'kubelet', x: 460, y: 330, w: 200, sublabel: '로컬 캐시' },
  { id: 'pod', label: '파드 app', kind: 'pod', x: 800, y: 420, w: 280, h: 150, sublabel: '노드 (예시)' },
]
type Id = 'kubectl' | 'api' | 'etcd' | 'cm' | 'secret' | 'kubelet' | 'pod'
const EDGES = ['kubectl-api', 'api-etcd', 'kubelet-api', 'cm-kubelet', 'secret-kubelet', 'kubelet-pod']

const cmEtcd = [chip('c1', 'cm/app-config'), chip('c2', 'cm/app-files')]
const podDev = [chip('env', 'env APP_MODE=dev'), chip('file', 'file greeting=hello')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  etcd: { items: cmEtcd },
  secret: { status: 'hidden' },
  pod: { status: 'running', items: podDev },
}
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[]) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
const CORE = ['kubectl-api', 'api-etcd', 'kubelet-api']
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})

const lesson: Lesson = {
  id: 'k8s-configmap-secret',
  category: 'k8s-challenge',
  order: 10,
  title: '컨피그맵과 시크릿: 설정 주입과 갱신 전파, 시크릿 보안',
  subtitle: 'ConfigMap이 환경 변수와 볼륨 파일로 파드에 들어가고 갱신되는 흐름, 그리고 Secret이 base64로 etcd에 저장되는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'kubectl-api', from: 'kubectl', to: 'api' },
    { id: 'api-etcd', from: 'api', to: 'etcd' },
    { id: 'kubelet-api', from: 'kubelet', to: 'api', label: 'watch', dashed: true },
    { id: 'cm-kubelet', from: 'cm', to: 'kubelet', dashed: true, hidden: true },
    { id: 'secret-kubelet', from: 'secret', to: 'kubelet', dashed: true, hidden: true },
    { id: 'kubelet-pod', from: 'kubelet', to: 'pod', hidden: true },
  ],
  intro: {
    problem: '환경마다 다른 설정을 이미지에 넣으면 같은 코드를 여러 환경에서 그대로 쓰기 어렵고, 비밀번호 같은 기밀 데이터를 파드 명세나 이미지에 넣으면 그대로 드러납니다.',
    why: [
      'ConfigMap은 설정을, Secret은 적은 양의 민감한 데이터를 담는 오브젝트이고, 파드는 이를 환경 변수나 볼륨 파일로 받습니다. 받는 방식에 따라 값이 바뀌는 시점이 다르고, Secret은 기본 설정에서 암호화 없이 etcd에 저장됩니다.',
    ],
    goals: [
      'kubelet이 컨테이너를 시작할 때 ConfigMap 값을 넣는 흐름',
      '볼륨 파일은 바뀌고 환경 변수는 그대로인 갱신 전파',
      '고치기를 거절하고 watch를 닫는 immutable',
      'base64로 저장되는 Secret과 그 위험',
      'Secret을 tmpfs에 두는 노드의 보호와 대응',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '설정을 이미지 밖의 ConfigMap에 둔다',
      detail: [
        'ConfigMap은 다른 오브젝트가 쓸 설정을 저장하는 API 오브젝트로, `spec` 대신 `data`와 `binaryData` 필드에 키-값 쌍을 담습니다. 환경마다 다른 값을 ConfigMap에 두면 같은 이미지를 여러 환경에서 쓸 수 있습니다.',
      ],
      enter: enter({ etcd: { items: [] }, pod: { status: 'hidden' } }, CORE),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'ConfigMap', 'kubectl이 API 서버에 ConfigMap app-config와 app-files를 만든다', { api: { status: 'active' } }),
        ev('2', 'api', 'etcd', 'data', '저장', 'API 서버가 두 ConfigMap을 etcd에 저장한다', { etcd: { status: 'active', items: [chip('c1', 'cm/app-config', 'new'), chip('c2', 'cm/app-files', 'new')] }, cm: { status: 'active', items: [chip('m', 'APP_MODE=dev'), chip('g', 'greeting.txt')] } }),
        ev('3', 'cm', 'cm', 'control', '같은 이미지', '환경마다 다른 값만 ConfigMap에 두고 같은 이미지를 쓴다'),
      ],
      note: 'ConfigMap은 비밀 유지나 암호화를 제공하지 않고, 데이터는 1 MiB를 넘을 수 없습니다.',
    },
    {
      id: 's2',
      title: 'kubelet이 컨테이너를 시작할 때 값을 넣는다',
      detail: [
        'command와 args, 환경 변수, 볼륨 파일 세 방법은 kubelet이 컨테이너를 시작할 때 ConfigMap 데이터를 씁니다. `envFrom`은 모든 키를 환경 변수로 넣고, 볼륨은 키마다 `mountPath` 아래 파일 하나를 만듭니다.',
      ],
      enter: enter({ cm: { items: [chip('m', 'APP_MODE=dev'), chip('g', 'greeting.txt')] }, pod: { status: 'hidden' } }, CORE),
      events: [
        ev('1', 'api', 'kubelet', 'control', '새 파드', '노드의 kubelet이 watch로 ConfigMap을 참조하는 새 파드를 받는다', { kubelet: { status: 'active' } }),
        ev('2', 'cm', 'kubelet', 'data', 'ConfigMap 읽기', 'kubelet이 같은 네임스페이스의 app-config와 app-files를 읽는다', { cm: { status: 'active' } }, { 'cm-kubelet': { hidden: false } }),
        ev('3', 'kubelet', 'pod', 'control', '컨테이너 시작', 'kubelet이 환경 변수 APP_MODE와 파일 greeting.txt를 넣고 컨테이너를 시작한다', { pod: { status: 'running', items: podDev } }, { 'kubelet-pod': { hidden: false } }),
      ],
      note: '네 번째 방법은 앱 코드가 쿠버네티스 API로 ConfigMap을 직접 읽는 것으로, 갱신을 구독하거나 다른 네임스페이스의 ConfigMap에 접근할 수 있습니다.',
    },
    {
      id: 's3',
      title: '볼륨 파일은 kubelet 동기화로 결국 바뀐다',
      detail: [
        'ConfigMap을 고치면 kubelet이 주기적 동기화마다 마운트된 값이 최신인지 로컬 캐시로 확인해 볼륨 파일을 바꿉니다. 지연은 최대 kubelet 동기화 주기에 캐시 전파 지연을 더한 만큼입니다.',
      ],
      enter: enter({ cm: { items: [chip('m', 'APP_MODE=dev'), chip('g', 'greeting.txt')] } }, [...CORE, 'cm-kubelet', 'kubelet-pod']),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'apply', 'kubectl이 APP_MODE=prod와 greeting hi로 두 ConfigMap을 고친다', { api: { status: 'active' }, cm: { status: 'active', items: [chip('m', 'APP_MODE=prod', 'new'), chip('g', 'greeting.txt', 'new')] } }),
        ev('2', 'api', 'kubelet', 'data', 'watch', 'kubelet의 로컬 캐시가 기본 방식인 watch로 바뀐 값을 받는다', { kubelet: { status: 'active', sublabel: '로컬 캐시 · 새 값' } }),
        ev('3', 'kubelet', 'pod', 'data', '동기화', 'kubelet이 주기적 동기화에서 볼륨 파일을 새 값으로 바꾼다', { pod: { items: [chip('env', 'env APP_MODE=dev'), chip('file', 'file greeting=hi', 'new')] } }),
      ],
      note: '캐시 방식은 `configMapAndSecretChangeDetectionStrategy`로 정하고, watch, TTL 기반, API 서버 직접 조회 중 하나입니다.',
    },
    {
      id: 's4',
      title: '환경 변수는 파드를 다시 시작해야 바뀐다',
      detail: [
        '환경 변수로 쓰는 ConfigMap은 자동으로 갱신되지 않습니다. 실습에서도 파일은 hi로 바뀌었지만 환경 변수는 dev였고, `kubectl rollout restart`로 파드를 새로 만든 뒤에야 prod가 보였습니다.',
      ],
      enter: enter({ cm: { items: [chip('m', 'APP_MODE=prod'), chip('g', 'greeting.txt')] }, pod: { items: [chip('env', 'env APP_MODE=dev'), chip('file', 'file greeting=hi')] } }, [...CORE, 'cm-kubelet', 'kubelet-pod']),
      events: [
        ev('1', 'pod', 'pod', 'error', '그대로', '컨테이너의 환경 변수가 시작할 때 정해진 dev로 남는다', { pod: { status: 'active', items: [chip('env', 'env APP_MODE=dev', 'warn'), chip('file', 'file greeting=hi')] } }),
        ev('2', 'kubectl', 'api', 'command', 'rollout restart', 'kubectl이 kubectl rollout restart로 파드를 새로 만들게 한다', { api: { status: 'active' } }),
        ev('3', 'kubelet', 'pod', 'control', '새 파드', 'kubelet이 새 파드를 시작하며 APP_MODE=prod를 넣는다', { pod: { status: 'running', items: [chip('env', 'env APP_MODE=prod', 'committed'), chip('file', 'file greeting=hi')] } }),
      ],
      note: 'subPath 볼륨 마운트로 쓰는 컨테이너도 ConfigMap 갱신을 받지 못합니다.',
    },
    {
      id: 's5',
      title: 'immutable이면 고치기를 거절한다',
      detail: [
        '`immutable: true`로 표시한 ConfigMap은 되돌릴 수 없고 `data`도 바꿀 수 없습니다. 실수 갱신을 막고, watch를 닫아 kube-apiserver의 부하를 줄입니다. 바꾸려면 지우고 다시 만들고 파드도 다시 만듭니다.',
      ],
      enter: enter({ cm: { sublabel: 'app-locked', items: [chip('m', 'APP_MODE=prod'), chip('lock', 'immutable', 'committed')] } }, [...CORE, 'kubelet-pod']),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'APP_MODE=dev', 'kubectl이 잠긴 ConfigMap app-locked의 data를 바꾸려 한다', { api: { status: 'active' } }),
        ev('2', 'api', 'kubectl', 'error', 'Forbidden', 'API 서버가 field is immutable 오류로 거절한다', { kubectl: { status: 'error' } }),
        ev('3', 'kubelet', 'api', 'control', 'watch 닫음', 'kubelet이 immutable ConfigMap에 대한 watch를 유지하지 않는다', { kubelet: { status: 'active', sublabel: 'watch 없음' } }, { 'kubelet-api': { dashed: true, label: 'watch 닫음' } }),
      ],
      note: 'immutable ConfigMap과 Secret은 v1.21부터 안정 기능이고, 고유한 마운트가 적어도 수만 개인 클러스터에서 이점이 큽니다.',
    },
    {
      id: 's6',
      title: 'Secret 값은 base64로 etcd에 저장된다',
      detail: [
        'Secret은 비밀번호, 토큰, 키처럼 적은 양의 민감한 데이터를 담습니다. `data` 값은 base64로 인코딩한 문자열이고, `stringData`에 평문을 적어도 `data`에 합쳐집니다. 기본 설정에서 etcd에는 암호화 없이 저장됩니다.',
      ],
      enter: enter({ secret: { status: 'idle', items: [] } }, CORE),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'Secret', 'kubectl이 DB_PASSWORD를 담은 Secret db-secret을 만든다', { api: { status: 'active' } }),
        ev('2', 'api', 'etcd', 'data', '저장', 'API 서버가 base64 값 czNjcjN0IQ==를 기본 설정에서 암호화 없이 etcd에 저장한다', { etcd: { status: 'active', items: [...cmEtcd, chip('s', 'secret/db-secret', 'warn')] }, secret: { status: 'active', items: [chip('p', 'czNjcjN0IQ==', 'warn')] } }),
        ev('3', 'secret', 'secret', 'control', 'Opaque', '타입을 적지 않은 Secret이 기본 타입 Opaque가 된다'),
      ],
      note: '`kubernetes.io/tls`, `kubernetes.io/basic-auth` 같은 내장 타입은 정해진 키가 있어야 하고, 개별 Secret은 1MiB로 제한됩니다.',
    },
    {
      id: 's7',
      title: 'base64는 읽을 수 있으면 누구나 되돌린다',
      detail: [
        'base64는 값을 알아보기 어렵게 할 뿐 비밀로 만들지 않습니다. API나 etcd에 접근할 수 있는 사람, 네임스페이스에 파드를 만들 수 있는 사람, Secret에 list나 watch 권한이 있는 사람은 Secret을 읽을 수 있습니다.',
      ],
      enter: enter({ etcd: { items: [...cmEtcd, chip('s', 'secret/db-secret', 'warn')] }, secret: { status: 'idle', items: [chip('p', 'czNjcjN0IQ==', 'warn')] } }, CORE),
      events: [
        ev('1', 'kubectl', 'api', 'request', 'get secret', 'kubectl이 db-secret의 DB_PASSWORD 값을 조회한다', { api: { status: 'active' } }),
        ev('2', 'api', 'kubectl', 'response', 'czNjcjN0IQ==', 'API 서버가 base64로 인코딩된 값을 그대로 돌려준다'),
        ev('3', 'kubectl', 'kubectl', 'error', 'base64 -d', 'base64 -d가 바로 평문 s3cr3t!로 되돌린다', { kubectl: { status: 'error', sublabel: 's3cr3t!' } }),
      ],
      note: '`privileged: true`로 실행되는 컨테이너는 그 노드에서 쓰이는 모든 Secret에 접근할 수 있습니다.',
    },
    {
      id: 's8',
      title: 'Secret은 필요한 노드의 tmpfs에만 둔다',
      detail: [
        'Secret은 그 노드의 파드가 필요로 할 때만 노드로 보내지고, kubelet은 `tmpfs`에 복사해 내구성 있는 저장소에 쓰지 않습니다. 파드가 요청한 Secret만 그 컨테이너에 보이고, 파드가 지워지면 복사본도 지웁니다.',
      ],
      enter: enter({ etcd: { items: [...cmEtcd, chip('s', 'secret/db-secret', 'warn')] }, secret: { status: 'idle', items: [chip('p', 'DB_PASSWORD')] } }, [...CORE, 'kubelet-pod']),
      events: [
        ev('1', 'secret', 'kubelet', 'data', 'Secret 읽기', 'kubelet이 이 노드의 파드가 요청한 Secret을 읽는다', { kubelet: { status: 'active', sublabel: 'tmpfs에 복사' } }, { 'secret-kubelet': { hidden: false } }),
        ev('2', 'kubelet', 'pod', 'control', '요청한 컨테이너', 'kubelet이 Secret을 요청한 컨테이너에만 값을 넣는다', { pod: { status: 'active', items: [...podDev, chip('pw', 'DB_PASSWORD', 'warn')] } }),
        ev('3', 'etcd', 'etcd', 'control', '대응', '클러스터 관리자가 저장 시 암호화와 RBAC 최소 권한으로 etcd의 Secret을 보호한다', { etcd: { status: 'active', items: [...cmEtcd, chip('s', 'secret/db-secret', 'committed')] } }),
      ],
      note: '공식 문서의 최소 조치는 저장 시 암호화, RBAC 최소 권한, 특정 컨테이너로 접근 제한, 외부 Secret 저장소 고려입니다.',
    },
  ],
  summary: {
    points: [
      'ConfigMap은 설정을 이미지와 분리하고, kubelet이 컨테이너를 시작할 때 환경 변수, command와 args, 볼륨 파일로 넣습니다.',
      '볼륨 파일은 kubelet 동기화로 결국 갱신되지만, 환경 변수와 subPath 마운트는 갱신되지 않아 파드를 다시 시작해야 합니다.',
      'immutable ConfigMap과 Secret은 고치기를 거절하고 watch를 닫아 실수 갱신과 API 서버 부하를 줄입니다.',
      'Secret의 base64는 암호화가 아니고, 기본 설정에서 etcd에 암호화 없이 저장됩니다.',
      '저장 시 암호화, RBAC 최소 권한, 특정 컨테이너로 접근 제한, 외부 Secret 저장소로 Secret을 보호합니다.',
    ],
    commands: [
      'kubectl create secret generic empty-secret',
      "kubectl get secret db-secret -o jsonpath='{.data.DB_PASSWORD}' | base64 -d",
      'kubectl rollout restart deployment/app',
    ],
  },
}

export default lesson
