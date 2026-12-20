// 1편 쿠버네티스는 무엇인가 — 사실은 content/k8s-what-is/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const nodes: DiagramNode[] = [
  { id: 'desired', label: '원하는 상태', kind: 'file', x: 120, y: 110, w: 170, sublabel: '새 버전' },
  { id: 'client', label: '컨테이너', kind: 'container', x: 120, y: 300, w: 170, sublabel: '클러스터 안' },
  { id: 'host', label: '물리 서버', kind: 'host', x: 500, y: 300, w: 300, sublabel: '전통적인 배포' },
  { id: 'ctrl', label: '쿠버네티스', kind: 'controller', x: 380, y: 110, w: 170, sublabel: '제어 프로세스' },
  { id: 'svc', label: '서비스 web', kind: 'service', x: 380, y: 300, w: 170, sublabel: '셀렉터 app=web' },
  { id: 'pod1', label: '파드 1', kind: 'pod', x: 640, y: 110, w: 170, sublabel: 'app=web' },
  { id: 'pod2', label: '파드 2', kind: 'pod', x: 870, y: 110, w: 170, sublabel: 'app=web · 머신 A' },
  { id: 'vol', label: '로컬 볼륨', kind: 'storage', x: 640, y: 300, w: 170, sublabel: '같은 머신' },
  { id: 'fs', label: '클러스터 파일 시스템', kind: 'db', x: 870, y: 300, w: 190, sublabel: '파드 바깥' },
  { id: 'pod3', label: '파드 3', kind: 'pod', x: 640, y: 490, w: 170, sublabel: 'app=db' },
  { id: 'pod2b', label: '파드 2', kind: 'pod', x: 870, y: 490, w: 170, sublabel: 'app=web · 머신 B' },
]
type Id = 'desired' | 'client' | 'host' | 'ctrl' | 'svc' | 'pod1' | 'pod2' | 'vol' | 'fs' | 'pod3' | 'pod2b'
const EDGES = ['d-c', 'c-p1', 'c-p3', 'cl-s', 's-p1', 's-p2', 's-p2b', 'p2-p2b', 'p1-v', 'p1-fs']

// 단계마다 모든 노드를 숨긴 상태로 돌린 뒤 보일 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[]) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: p[n.id as Id] ? 'idle' : 'hidden', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>, edges?: Record<string, EdgePatch>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch || edges ? { apply: { ...(patch ? { nodes: patch as Record<string, NodePatch> } : {}), ...(edges ? { edges } : {}) } } : {}),
})
const apps = (tone: NodeItem['tone'] = 'default') => [chip('a', '앱 A', tone), chip('b', '앱 B'), chip('c', '앱 C')]
const svcView = { client: {}, svc: {}, pod1: {}, pod3: {} }

const lesson: Lesson = {
  id: 'k8s-what-is',
  category: 'k8s-challenge',
  order: 1,
  title: '쿠버네티스는 무엇인가: 탄생 배경과 하는 일, 하지 않는 일',
  subtitle: '물리 서버에서 컨테이너로 바뀐 배포 방식과 Borg에서 이어받은 파드·서비스, 그리고 현재 상태를 원하는 상태로 맞추는 제어 프로세스를 따라갑니다.',
  nodes,
  edges: [
    { id: 'd-c', from: 'desired', to: 'ctrl' },
    { id: 'c-p1', from: 'ctrl', to: 'pod1' },
    { id: 'c-p3', from: 'ctrl', to: 'pod3' },
    { id: 'cl-s', from: 'client', to: 'svc' },
    { id: 's-p1', from: 'svc', to: 'pod1' },
    { id: 's-p2', from: 'svc', to: 'pod2' },
    { id: 's-p2b', from: 'svc', to: 'pod2b' },
    { id: 'p2-p2b', from: 'pod2', to: 'pod2b', dashed: true },
    { id: 'p1-v', from: 'pod1', to: 'vol' },
    { id: 'p1-fs', from: 'pod1', to: 'fs', dashed: true },
  ],
  intro: {
    problem: '프로덕션 환경에서는 컨테이너를 관리하고 가동 중지 시간이 없도록 해야 합니다. 컨테이너 하나가 죽으면 다른 컨테이너가 시작되어야 하고, 이런 동작을 시스템이 맡아 준다면 더 쉬울 것입니다.',
    why: [
      '쿠버네티스는 구글이 Borg로 컨테이너 워크로드를 운영해 온 경험에서 나왔고, 구글은 2014년에 프로젝트를 오픈 소스로 공개하였습니다.',
      '쿠버네티스는 정해진 순서를 실행하는 대신, 독립적인 제어 프로세스들이 현재 상태를 원하는 상태 쪽으로 계속 이끌어 갑니다.',
    ],
    goals: [
      '물리 서버에서 VM, 컨테이너로 바뀐 배포 방식',
      'Borg에서 이어받은 파드와 서비스',
      '컨테이너가 죽었을 때의 자가 치유와 롤아웃',
      '현재 상태를 원하는 상태로 맞추는 제어 프로세스',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '물리 서버 하나에서 앱들이 리소스를 다퉜다',
      detail: [
        '초기에는 애플리케이션을 물리 서버에서 실행했고, 애플리케이션마다 리소스 경계를 정할 방법이 없었습니다. 한 애플리케이션이 리소스 대부분을 차지하면 다른 애플리케이션의 성능이 떨어졌고, 서버를 나누면 리소스가 놀고 비용이 커졌습니다.',
      ],
      enter: enter({ host: {} }, []),
      events: [
        ev('1', 'host', 'host', 'control', '앱 실행', '조직이 물리 서버 하나에서 여러 앱을 실행한다', { host: { status: 'active', items: apps() } }),
        ev('2', 'host', 'host', 'error', '리소스 독차지', '앱 A가 리소스 대부분을 차지해 다른 앱의 성능이 떨어진다', { host: { status: 'error', items: apps('warn') } }),
        ev('3', 'host', 'host', 'error', '서버 나누기', '앱마다 서버를 따로 두면 리소스가 놀고 유지 비용이 커진다', { host: { sublabel: '앱마다 서버 하나', items: [chip('a', '앱 A'), chip('idle', '남는 리소스', 'expired')] } }),
      ],
    },
    {
      id: 's2',
      title: '가상화를 거쳐 컨테이너로',
      detail: [
        '가상화는 서버 하나의 CPU에서 여러 VM을 실행하고, VM 사이에서 애플리케이션을 격리합니다. VM은 자체 OS를 포함한 완전한 머신이고, 컨테이너는 VM과 비슷하지만 애플리케이션끼리 OS를 공유해 가볍습니다.',
      ],
      enter: enter({ host: { sublabel: '가상화된 배포' } }, []),
      events: [
        ev('1', 'host', 'host', 'control', 'VM', '가상화가 서버 하나의 CPU에서 VM 여러 개를 실행한다', { host: { status: 'active', items: [chip('v1', 'VM · OS'), chip('v2', 'VM · OS'), chip('v3', 'VM · OS')] } }),
        ev('2', 'host', 'host', 'control', '격리', 'VM이 앱을 격리해 다른 앱의 정보에 마음대로 접근하지 못하게 한다', { host: { status: 'running' } }),
        ev('3', 'host', 'host', 'control', '컨테이너', '컨테이너가 OS를 공유해 VM보다 가볍게 앱을 실행한다', { host: { status: 'active', sublabel: '컨테이너 배포 · OS 공유', items: [chip('c1', '컨테이너', 'new'), chip('c2', '컨테이너', 'new'), chip('c3', '컨테이너', 'new')] } }),
      ],
    },
    {
      id: 's3',
      title: '파드 안의 컨테이너는 로컬 볼륨을 함께 쓴다',
      detail: [
        '파드는 쿠버네티스의 스케줄링 단위이고, 같은 파드의 컨테이너는 같은 머신에 함께 놓이며 로컬 볼륨으로 상태를 공유합니다. Borg alloc의 대표 쓰임처럼 웹 서버 옆에서 로그 수집 프로세스를 함께 실행할 수 있습니다.',
      ],
      enter: enter({ pod1: { label: '파드', sublabel: '같은 머신', items: [chip('web', '웹 서버'), chip('col', '로그 수집')] }, vol: {}, fs: {} }, ['p1-v', 'p1-fs']),
      events: [
        ev('1', 'pod1', 'vol', 'data', '로그 쓰기', '웹 서버가 로컬 볼륨에 로그를 쓴다', { pod1: { status: 'active' }, vol: { status: 'active', items: [chip('log', '로그', 'new')] } }),
        ev('2', 'vol', 'pod1', 'data', '로그 읽기', '로그 수집 프로세스가 같은 볼륨에서 로그를 읽는다', { vol: { status: 'idle' } }),
        ev('3', 'pod1', 'fs', 'data', '로그 전송', '로그 수집 프로세스가 로그를 클러스터 파일 시스템으로 보낸다', { fs: { status: 'active', items: [chip('log', '로그', 'committed')] } }),
      ],
    },
    {
      id: 's4',
      title: '서비스 이름으로 접속하면 맞는 파드로 간다',
      detail: [
        '서비스는 이름을 가지고, 레이블 셀렉터로 정해지는 파드들의 동적인 집합에 연결됩니다. 클러스터 안의 컨테이너는 서비스 이름으로 접속하고, 쿠버네티스가 셀렉터에 맞는 파드들에 연결을 나누어 보냅니다. 이름과 레이블 값은 예시입니다.',
      ],
      enter: enter({ ...svcView, pod2: {} }, ['cl-s', 's-p1', 's-p2']),
      events: [
        ev('1', 'client', 'svc', 'request', '서비스 이름', '컨테이너가 서비스 이름으로 서비스에 접속한다', { client: { status: 'active' }, svc: { status: 'active' } }),
        ev('2', 'svc', 'pod1', 'request', '레이블 셀렉터', '서비스가 셀렉터에 맞는 파드 1로 연결을 보낸다', { pod1: { status: 'active' } }),
        ev('3', 'svc', 'pod2', 'request', '나눠 보냄', '서비스가 다음 연결을 같은 레이블의 파드 2로 보낸다', { pod2: { status: 'active' } }),
        ev('4', 'svc', 'svc', 'control', '셀렉터 밖', '레이블이 맞지 않는 파드 3으로는 보내지 않는다', { pod3: { status: 'stopped' } }),
      ],
    },
    {
      id: 's5',
      title: '파드가 다시 스케줄링되어도 서비스가 따라간다',
      detail: [
        '장애 때문에 파드가 다른 머신에 다시 스케줄링되어도, 쿠버네티스는 파드가 어디서 실행 중인지 계속 따라갑니다. 접속하는 쪽은 아무것도 바꾸지 않고 같은 서비스 이름으로 접속합니다.',
      ],
      enter: enter({ ...svcView, pod2: {}, pod2b: { status: 'hidden' } }, ['cl-s', 's-p1', 's-p2']),
      events: [
        ev('1', 'pod2', 'pod2', 'error', '장애', '머신 A의 파드 2가 장애로 멈춘다', { pod2: { status: 'error' } }, { 's-p2': { hidden: true } }),
        ev('2', 'pod2', 'pod2b', 'control', '다시 스케줄링', '쿠버네티스가 파드 2를 머신 B에 다시 배치한다', { pod2: { status: 'removed' }, pod2b: { status: 'running' } }, { 'p2-p2b': { hidden: false } }),
        ev('3', 'client', 'svc', 'request', '같은 이름', '컨테이너가 같은 서비스 이름으로 다시 접속한다', { client: { status: 'active' }, svc: { status: 'active' } }, { 's-p2b': { hidden: false } }),
        ev('4', 'svc', 'pod2b', 'request', '따라감', '서비스가 옮겨 간 파드 2로 연결을 보낸다', { pod2b: { status: 'active' } }),
      ],
    },
    {
      id: 's6',
      title: '자가 치유는 네 가지 동작으로 컨테이너를 돌본다',
      detail: [
        '자가 치유는 실패한 컨테이너를 다시 시작하거나 교체하고, 사용자 정의 헬스 체크에 응답하지 않는 컨테이너를 종료하며, 서비스할 준비가 될 때까지는 컨테이너를 클라이언트에 알리지 않습니다. 네 동작은 차례로 이어지는 단계가 아니라 각자 맡는 경우가 다릅니다.',
      ],
      enter: enter({ ctrl: {}, svc: {}, pod1: { items: [chip('c', '컨테이너')] } }, ['c-p1', 's-p1']),
      events: [
        ev('1', 'pod1', 'pod1', 'error', '컨테이너 다운', '파드 1의 컨테이너가 죽는다', { pod1: { status: 'error', items: [chip('c', '실패한 컨테이너', 'warn')] } }, { 's-p1': { dashed: true } }),
        ev('2', 'ctrl', 'pod1', 'control', '다시 시작·교체', '쿠버네티스가 실패한 컨테이너를 다시 시작하거나 교체한다', { ctrl: { status: 'active' }, pod1: { status: 'running', items: [chip('c', '새 컨테이너', 'new')] } }),
        ev('3', 'ctrl', 'pod1', 'request', '헬스 체크', '쿠버네티스가 헬스 체크에 응답하지 않는 컨테이너는 종료한다', { pod1: { status: 'active' } }),
        ev('4', 'pod1', 'svc', 'response', '준비됨', '쿠버네티스가 서비스할 준비가 된 컨테이너만 클라이언트에 알린다', { svc: { status: 'active' } }, { 's-p1': { dashed: false } }),
      ],
    },
    {
      id: 's7',
      title: '원하는 상태에 맞춰 제어된 속도로 바꾸는 롤아웃',
      detail: [
        '배포된 컨테이너의 원하는 상태를 서술하면, 쿠버네티스가 실제 상태를 제어된 속도로 원하는 상태에 맞춥니다. 새 컨테이너를 만들고 기존 컨테이너를 제거하며, 기존 컨테이너의 리소스를 새 컨테이너로 넘깁니다.',
      ],
      enter: enter({
        desired: {},
        ctrl: {},
        pod1: { label: '파드 1', sublabel: '실제 상태', items: [chip('c', '이전 컨테이너', 'expired')] },
        pod3: { label: '파드 3', sublabel: '실제 상태', items: [chip('c', '이전 컨테이너', 'expired')] },
      }, ['d-c', 'c-p1', 'c-p3']),
      events: [
        ev('1', 'desired', 'ctrl', 'command', '원하는 상태', '사용자가 새 버전이라는 원하는 상태를 서술한다', { desired: { status: 'active' }, ctrl: { status: 'active' } }),
        ev('2', 'ctrl', 'pod1', 'control', '교체', '쿠버네티스가 첫 번째 이전 컨테이너를 새 컨테이너로 바꾼다', { pod1: { status: 'active', items: [chip('c', '새 컨테이너', 'new')] } }),
        ev('3', 'ctrl', 'pod3', 'control', '다음 교체', '쿠버네티스가 제어된 속도로 다음 컨테이너를 바꾼다', { pod1: { status: 'running' }, pod3: { status: 'active', items: [chip('c', '새 컨테이너', 'new')] } }),
      ],
    },
    {
      id: 's8',
      title: '제어 프로세스가 현재 상태를 원하는 상태로 계속 맞춘다',
      detail: [
        '쿠버네티스는 정해진 워크플로를 실행하는 오케스트레이션 시스템이 아닙니다. 독립적이고 조합할 수 있는 제어 프로세스들이 현재 상태를 주어진 원하는 상태 쪽으로 계속 이끌어 가고, 중앙 제어도 필요하지 않습니다.',
      ],
      enter: enter({ desired: { sublabel: '주어진 목표' }, ctrl: {}, pod1: { sublabel: '현재 상태', items: [chip('c', '컨테이너')] } }, ['d-c', 'c-p1']),
      events: [
        ev('1', 'ctrl', 'pod1', 'request', '현재 상태 확인', '제어 프로세스가 현재 상태를 확인한다', { ctrl: { status: 'active' }, pod1: { status: 'active' } }),
        ev('2', 'ctrl', 'desired', 'request', '비교', '제어 프로세스가 현재 상태를 원하는 상태와 비교한다', { desired: { status: 'active' } }),
        ev('3', 'ctrl', 'pod1', 'control', '차이 줄이기', '제어 프로세스가 차이를 줄이는 동작을 한다', { pod1: { items: [chip('c', '컨테이너', 'committed')] } }),
        ev('4', 'ctrl', 'ctrl', 'control', '되풀이', '제어 프로세스가 이 루프를 멈추지 않고 되풀이한다', { desired: { status: 'idle' }, pod1: { status: 'running' } }),
      ],
      note: 'A, B, C를 정해진 순서로 실행하는 오케스트레이션과 달리, A에서 C로 어떻게 가는지는 중요하지 않습니다.',
    },
  ],
  summary: {
    points: [
      '쿠버네티스는 컨테이너화된 워크로드와 서비스를 관리하는 이식 가능하고 확장 가능한 오픈 소스 플랫폼이며, 선언적 구성과 자동화를 함께 지원합니다.',
      '배포 방식은 물리 서버에서 VM을 거쳐, OS를 공유해 가벼운 컨테이너로 바뀌어 왔습니다.',
      '쿠버네티스는 구글 Borg에서 이어져 나왔고 파드, 서비스, 레이블, 파드마다 IP라는 네 가지 기능이 Borg 경험에서 나왔습니다.',
      '쿠버네티스는 올인원 PaaS나 단순한 오케스트레이션 시스템이 아니라, 현재 상태를 원하는 상태로 계속 맞추는 제어 프로세스들의 모음입니다.',
    ],
  },
}

export default lesson
