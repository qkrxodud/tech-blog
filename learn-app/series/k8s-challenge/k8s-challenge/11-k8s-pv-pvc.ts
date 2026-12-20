// 11편 퍼시스턴트 볼륨: PV, PVC, 스토리지클래스 — 사실은 content/k8s-pv-pvc/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'user', label: '사용자', kind: 'client', x: 110, y: 80, sublabel: 'PVC를 만든다' },
  { id: 'pvc', label: 'PVC', kind: 'storage', x: 340, y: 80, w: 200, sublabel: '크기 · 접근 모드 요청' },
  { id: 'loop', label: '컨트롤 루프', kind: 'controller', x: 600, y: 80, w: 200, sublabel: '새 PVC를 watch' },
  { id: 'sched', label: '스케줄러', kind: 'scheduler', x: 860, y: 80, w: 180, sublabel: '파드의 노드를 고른다' },
  { id: 'pod', label: '파드 mypod', kind: 'pod', x: 340, y: 300, w: 200, sublabel: 'PVC와 같은 네임스페이스' },
  { id: 'pv', label: 'PV', kind: 'storage', x: 600, y: 300, w: 220, sublabel: '클러스터의 스토리지 한 조각' },
  { id: 'sc', label: '스토리지클래스', kind: 'storage', x: 860, y: 300, w: 200, sublabel: 'provisioner · reclaimPolicy' },
  { id: 'admin', label: '관리자', kind: 'client', x: 110, y: 470, sublabel: 'PV를 미리 만든다' },
  { id: 'disk', label: '스토리지 자산', kind: 'volume', x: 600, y: 500, w: 220, sublabel: 'NFS · iSCSI · 클라우드' },
  { id: 'prov', label: '프로비저너', kind: 'controller', x: 860, y: 500, w: 200, sublabel: 'PV를 동적으로 만든다' },
]
type Id = 'user' | 'pvc' | 'loop' | 'sched' | 'pod' | 'pv' | 'sc' | 'admin' | 'disk' | 'prov'
const EDGES = ['user-pvc', 'pvc-loop', 'loop-pv', 'pv-disk', 'pvc-pv', 'pod-pvc', 'admin-pv', 'sc-prov', 'prov-pv', 'sched-pod']
const CORE = ['user-pvc', 'pvc-loop', 'loop-pv', 'pv-disk']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const base: Partial<Record<Id, NodePatch>> = {
  pod: { status: 'hidden' },
  sched: { status: 'hidden' },
  sc: { status: 'hidden' },
  prov: { status: 'hidden' },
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

const pending = [chip('st', 'Pending', 'warn')]
const bound = [chip('st', 'Bound', 'committed')]
const pvBound = (size: string) => [chip('sz', size), chip('st', 'Bound', 'committed')]
const boundView = { pvc: { items: bound }, pv: { items: pvBound('100Gi') } }

const lesson: Lesson = {
  id: 'k8s-pv-pvc',
  category: 'k8s-challenge',
  order: 11,
  title: '퍼시스턴트 볼륨: PV, PVC, 스토리지클래스',
  subtitle: 'PVC 요청이 PV와 묶이고, 파드가 마운트하고, PVC를 지우면 반환 정책대로 처리되는 생명주기를 스토리지클래스와 volumeBindingMode까지 따라갑니다.',
  nodes,
  edges: [
    { id: 'user-pvc', from: 'user', to: 'pvc' },
    { id: 'pvc-loop', from: 'pvc', to: 'loop', label: 'watch', dashed: true },
    { id: 'loop-pv', from: 'loop', to: 'pv', dashed: true },
    { id: 'pv-disk', from: 'pv', to: 'disk' },
    { id: 'pvc-pv', from: 'pvc', to: 'pv', label: 'ClaimRef', hidden: true },
    { id: 'pod-pvc', from: 'pod', to: 'pvc', label: 'claimName', dashed: true, hidden: true },
    { id: 'admin-pv', from: 'admin', to: 'pv', label: '정적', hidden: true },
    { id: 'sc-prov', from: 'sc', to: 'prov', hidden: true },
    { id: 'prov-pv', from: 'prov', to: 'pv', label: '동적', hidden: true },
    { id: 'sched-pod', from: 'sched', to: 'pod', dashed: true, hidden: true },
  ],
  intro: {
    problem: '스토리지를 관리하는 일은 컴퓨트 인스턴스를 관리하는 일과 다른 문제이고, 파드를 쓰는 사람이 스토리지가 어떻게 구현되었는지까지 알아야 한다면 매니페스트가 그 구현에 묶입니다.',
    why: [
      'PersistentVolume 서브시스템은 스토리지를 제공하는 방식과 사용하는 방식을 나눕니다. 사용자는 PVC로 크기와 접근 모드를 요청하고, PV는 파드와 상관없는 독립된 생명주기를 가진 클러스터의 리소스입니다.',
    ],
    goals: [
      '정적·동적 프로비저닝으로 준비되는 PV',
      '컨트롤 루프가 PVC와 PV를 일대일로 묶는 바인딩',
      '파드가 PVC를 볼륨으로 쓰는 방법과 사용 중 보호',
      'Retain, Delete, Recycle 반환 정책과 PV의 단계',
      '스토리지클래스와 volumeBindingMode',
    ],
  },
  steps: [
    {
      id: 's1',
      title: 'PVC는 요청이고, PV는 클러스터의 리소스다',
      detail: [
        '파드가 노드 리소스를 소비하듯 PVC는 PV 리소스를 소비합니다. 사용자는 PVC로 특정 크기와 접근 모드를 요청하고, PV는 NFS, iSCSI, 클라우드 스토리지 같은 구현 세부를 담은 클러스터의 스토리지 한 조각입니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'user', 'pvc', 'request', 'PVC', '사용자가 크기와 접근 모드를 적은 PVC를 만든다', { pvc: { status: 'active', items: pending } }),
        ev('2', 'pv', 'pv', 'control', '클러스터 리소스', 'PV가 노드처럼 클러스터의 리소스로 존재한다', { pv: { status: 'active' } }),
        ev('3', 'pv', 'disk', 'data', '구현 세부', 'PV가 실제 스토리지 자산의 구현 세부를 담는다', { disk: { status: 'active' } }),
      ],
      note: 'PV는 그것을 쓰는 개별 파드와 상관없는 독립된 생명주기를 가집니다.',
    },
    {
      id: 's2',
      title: '정적 프로비저닝: 관리자가 PV를 미리 만든다',
      detail: [
        '정적 프로비저닝에서는 클러스터 관리자가 실제 스토리지의 세부 정보를 담은 PV를 여러 개 만들어 둡니다. 이 PV들은 쿠버네티스 API에 존재하고, 클러스터 사용자가 소비할 수 있습니다.',
      ],
      enter: enter({ pvc: { items: pending } }, [...CORE, 'admin-pv']),
      events: [
        ev('1', 'admin', 'pv', 'request', 'PV 생성', '관리자가 실제 스토리지를 가리키는 PV를 미리 만든다', { pv: { status: 'active', items: [chip('sz', '50Gi'), chip('st', 'Available')] } }),
        ev('2', 'pv', 'pv', 'control', 'Available', 'PV가 아직 PVC에 묶이지 않은 Available 상태로 기다린다'),
      ],
    },
    {
      id: 's3',
      title: '동적 프로비저닝: 스토리지클래스로 PV를 만든다',
      detail: [
        '정적 PV 중 PVC에 맞는 것이 없으면 클러스터는 그 PVC만을 위한 볼륨을 동적으로 프로비저닝할 수 있습니다. PVC가 스토리지클래스를 요청하고, 관리자가 그 클래스를 만들어 두어야 합니다. 클래스를 `""`로 요청하면 동적 프로비저닝이 꺼집니다.',
      ],
      enter: enter({ pvc: { items: pending }, sc: { status: 'idle' }, prov: { status: 'idle' } }, [...CORE, 'sc-prov', 'prov-pv']),
      events: [
        ev('1', 'pvc', 'sc', 'request', 'storageClassName', 'PVC가 storageClassName으로 스토리지클래스를 요청한다', { sc: { status: 'active' } }),
        ev('2', 'sc', 'prov', 'control', 'provisioner', '스토리지클래스의 provisioner가 쓸 볼륨 플러그인을 정한다', { prov: { status: 'active' } }),
        ev('3', 'prov', 'pv', 'data', '새 PV', '프로비저너가 이 PVC만을 위한 PV를 만든다', { pv: { status: 'active', items: [chip('st', 'Available', 'new')] } }),
      ],
      note: '스토리지클래스 기반 동적 프로비저닝을 쓰려면 API 서버에서 DefaultStorageClass 어드미션 컨트롤러를 켜야 합니다.',
    },
    {
      id: 's4',
      title: '바인딩: 컨트롤 루프가 PVC와 PV를 일대일로 묶는다',
      detail: [
        '컨트롤 루프는 새 PVC를 watch하다가 맞는 PV를 찾으면 둘을 묶습니다. 바인딩은 ClaimRef로 표현되는 일대일 관계입니다. 맞는 볼륨이 없으면 PVC는 무기한 묶이지 않은 채로 남는데, 50Gi PV만 있으면 100Gi PVC는 기다리다가 100Gi PV가 추가되어야 묶입니다.',
      ],
      enter: enter({ pvc: { items: pending } }, [...CORE, 'admin-pv']),
      events: [
        ev('1', 'pvc', 'loop', 'data', '100Gi PVC', '컨트롤 루프가 watch하던 새 PVC를 본다', { loop: { status: 'active' }, pvc: { sublabel: '100Gi 요청' }, pv: { items: [chip('sz', '50Gi'), chip('st', 'Available')] } }),
        ev('2', 'loop', 'pv', 'error', '맞지 않음', '컨트롤 루프가 50Gi PV는 100Gi 요청과 맞지 않다고 판단한다', { pvc: { items: pending } }),
        ev('3', 'admin', 'pv', 'request', '100Gi PV', '관리자가 클러스터에 100Gi PV를 추가한다', { pv: { status: 'active', items: [chip('sz', '100Gi', 'new'), chip('st', 'Available')] } }),
        ev('4', 'loop', 'pv', 'control', 'ClaimRef', '컨트롤 루프가 PVC와 100Gi PV를 일대일로 묶는다', boundView, { 'pvc-pv': { hidden: false } }),
      ],
      note: '동적으로 프로비저닝된 PV라면 컨트롤 루프는 항상 그 PV를 그 PVC에 묶습니다. 정적 PV는 요청보다 클 수 있습니다.',
    },
    {
      id: 's5',
      title: '사용: 파드가 PVC를 볼륨으로 마운트한다',
      detail: [
        '파드는 `volumes` 블록에 `persistentVolumeClaim` 항목을 넣어 PVC를 볼륨처럼 씁니다. 클러스터는 파드의 네임스페이스에서 PVC를 찾아 묶인 PV를 가져오고, 볼륨을 호스트에 마운트한 뒤 파드 안으로 마운트합니다.',
      ],
      enter: enter({ ...boundView, pod: { status: 'idle' } }, [...CORE, 'pvc-pv', 'pod-pvc']),
      events: [
        ev('1', 'pod', 'pvc', 'request', 'claimName', '파드가 같은 네임스페이스의 PVC myclaim을 찾는다', { pod: { status: 'active' }, pvc: { status: 'active' } }),
        ev('2', 'pvc', 'pv', 'data', '묶인 PV', 'PVC가 묶인 PV를 가리킨다', { pv: { status: 'active' } }),
        ev('3', 'pv', 'pod', 'data', '마운트', '볼륨이 호스트에 마운트된 뒤 파드의 /var/www/html로 마운트된다', { pod: { status: 'running', sublabel: '볼륨 마운트됨' } }),
      ],
      note: '묶인 PV는 사용자가 필요로 하는 동안 그 사용자의 것입니다.',
    },
    {
      id: 's6',
      title: '사용 중인 PVC는 바로 지워지지 않는다',
      detail: [
        '파드가 사용 중인 PVC를 지우면 상태가 `Terminating`이 되고 파이널라이저 `kubernetes.io/pvc-protection`이 붙은 채 남습니다. 어떤 파드도 그 PVC를 쓰지 않게 된 뒤에야 지워집니다. PVC에 묶인 PV도 같은 방식으로 보호됩니다.',
      ],
      enter: enter({ ...boundView, pod: { status: 'running', sublabel: '볼륨 마운트됨' } }, [...CORE, 'pvc-pv', 'pod-pvc']),
      events: [
        ev('1', 'user', 'pvc', 'command', 'delete', '사용자가 파드가 쓰는 PVC를 지운다', { pvc: { status: 'active', items: [chip('st', 'Terminating', 'warn')] } }),
        ev('2', 'pvc', 'pvc', 'control', 'pvc-protection', '파이널라이저가 PVC 삭제를 미룬다'),
        ev('3', 'pod', 'pod', 'command', '파드 삭제', '파드가 지워져 더는 PVC를 쓰지 않는다', { pod: { status: 'removed' } }, { 'pod-pvc': { hidden: true } }),
        ev('4', 'pvc', 'pvc', 'control', '삭제', '사용하는 파드가 없어진 PVC가 지워진다', { pvc: { status: 'removed', items: [] } }),
      ],
    },
    {
      id: 's7',
      title: '반환: PV의 반환 정책대로 처리한다',
      detail: [
        'PVC를 지우면 PV의 반환 정책이 볼륨을 어떻게 처리할지 정합니다. `Retain`은 PV가 Released로 남아 관리자가 수동으로 정리하고, `Delete`는 PV와 외부 스토리지 자산을 함께 지웁니다. 동적 PV는 스토리지클래스의 정책을 물려받고 기본값은 `Delete`입니다.',
      ],
      enter: enter({ pvc: { status: 'removed' }, pv: { items: pvBound('100Gi') } }, [...CORE]),
      events: [
        ev('1', 'pv', 'pv', 'control', 'Released', 'PVC가 지워져 PV가 Released가 된다', { pv: { status: 'active', items: [chip('st', 'Released', 'warn')] } }),
        ev('2', 'pv', 'disk', 'control', 'Retain', 'Retain이면 PV와 스토리지 자산이 남고 관리자가 수동으로 정리한다', { disk: { status: 'active', sublabel: '데이터 그대로' } }),
        ev('3', 'pv', 'disk', 'error', 'Delete', 'Delete면 PV 오브젝트와 외부 스토리지 자산이 함께 지워진다', { pv: { status: 'removed', items: [] }, disk: { status: 'removed', sublabel: '삭제됨' } }),
      ],
      note: 'Recycle은 deprecated되었고 대신 동적 프로비저닝이 권장됩니다. 자동 반환에 실패한 PV는 Failed 단계가 됩니다.',
    },
    {
      id: 's8',
      title: 'WaitForFirstConsumer는 파드의 노드가 정해진 뒤 PV를 만든다',
      detail: [
        '`volumeBindingMode`가 `Immediate`면 PVC를 만들자마자 파드의 스케줄링 요구사항을 모른 채 PV가 묶이거나 만들어집니다. `WaitForFirstConsumer`는 PVC를 쓰는 파드가 만들어질 때까지 미루고, 파드의 스케줄링 제약이 정한 토폴로지에 맞게 PV를 고르거나 만듭니다.',
      ],
      enter: enter({ pvc: { items: pending, sublabel: 'WaitForFirstConsumer' }, pv: { status: 'hidden' }, sc: { status: 'idle' }, prov: { status: 'idle' }, sched: { status: 'idle' }, pod: { status: 'idle' } }, [...CORE, 'sc-prov', 'prov-pv', 'pod-pvc', 'sched-pod']),
      events: [
        ev('1', 'pvc', 'pvc', 'control', 'Pending', 'PVC가 첫 소비자를 기다리며 Pending으로 남는다', { pvc: { status: 'active' } }),
        ev('2', 'pod', 'pvc', 'request', '첫 소비자', 'PVC를 마운트하는 파드가 만들어진다', { pod: { status: 'active' } }),
        ev('3', 'sched', 'pod', 'control', '노드 선택', '스케줄러가 파드의 스케줄링 제약으로 노드를 고른다', { sched: { status: 'active' } }),
        ev('4', 'prov', 'pv', 'data', 'PV 생성', '프로비저너가 그 노드의 토폴로지에 맞게 PV를 만든다', { prov: { status: 'active' }, pv: { status: 'active', items: [chip('st', 'Bound', 'committed')] }, pvc: { items: bound } }, { 'pvc-pv': { hidden: false } }),
      ],
      note: '`WaitForFirstConsumer`에서 파드 spec에 `nodeName`을 쓰면 스케줄러를 건너뛰어 PVC가 pending에 머뭅니다.',
    },
  ],
  summary: {
    points: [
      'PVC는 사용자의 스토리지 요청이고, PV는 파드와 별개의 생명주기를 가진 클러스터의 리소스입니다.',
      'PV는 관리자가 미리 만들거나(정적) 스토리지클래스로 만들어집니다(동적).',
      '컨트롤 루프가 PVC와 PV를 일대일로 묶고, 맞는 PV가 없으면 PVC는 묶이지 않은 채로 남습니다.',
      '파드가 사용 중인 PVC는 바로 지워지지 않고, PVC를 지우면 PV는 Retain이나 Delete 정책대로 처리됩니다.',
      '접근 모드는 RWO, ROX, RWX, RWOP이고, WaitForFirstConsumer는 파드의 노드가 정해진 뒤 PV를 고르거나 만듭니다.',
    ],
    commands: ['kubectl get storageclass', 'kubectl get pvc data', 'kubectl describe pvc data', 'kubectl get pv'],
  },
}

export default lesson
