// 6편 Leader Epoch와 리더 교체 후의 데이터 정합성 — 사실은 content/kafka-leader-epoch/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
// 로그 칩: 'offset 0: R'처럼 offset과 레코드를 함께 적는다.
const log = (...recs: [string, NodeItem['tone']?][]) => recs.map(([r, t], i) => chip(`o${i}`, `${i}: ${r}`, t ?? 'default'))

const nodes: DiagramNode[] = [
  { id: 'producer', label: 'Producer', kind: 'producer', x: 120, y: 100, sublabel: 'acks=all' },
  { id: 'consumer', label: 'Consumer', kind: 'consumer', x: 880, y: 100, sublabel: '컨슈머' },
  { id: 'b1', label: 'Broker1 · logs-0', kind: 'partition', x: 500, y: 250, w: 260, sublabel: 'Leader' },
  { id: 'b0', label: 'Broker0 · logs-0', kind: 'partition', x: 230, y: 460, w: 260, sublabel: 'Follower' },
  { id: 'b2', label: 'Broker2 · logs-0', kind: 'partition', x: 770, y: 460, w: 260, sublabel: 'Follower' },
]
type Id = 'producer' | 'consumer' | 'b0' | 'b1' | 'b2'
const EDGES = ['producer-b1', 'producer-b2', 'producer-b0', 'b0-b1', 'b1-b2', 'b0-b2', 'b2-consumer']

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[]) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const L = (sub = 'Leader') => ({ status: 'leader' as const, sublabel: sub })
const F = (sub = 'Follower') => ({ status: 'follower' as const, sublabel: sub })
const DOWN = { status: 'error' as const, sublabel: '다운' }

const lesson: Lesson = {
  id: 'kafka-leader-epoch',
  category: 'kafka-challenge',
  order: 6,
  title: 'Leader Epoch와 리더 교체 후의 데이터 정합성',
  subtitle: '리더가 다운된 뒤 레플리카마다 다른 레코드가 남는 문제를, HW 기준으로 지우던 방식과 Leader Epoch로 해결하는 방식으로 따라갑니다.',
  nodes,
  edges: [
    { id: 'producer-b1', from: 'producer', to: 'b1' },
    { id: 'producer-b2', from: 'producer', to: 'b2' },
    { id: 'producer-b0', from: 'producer', to: 'b0' },
    { id: 'b0-b1', from: 'b0', to: 'b1', label: 'fetch' },
    { id: 'b1-b2', from: 'b1', to: 'b2', label: 'fetch' },
    { id: 'b0-b2', from: 'b0', to: 'b2', label: 'fetch' },
    { id: 'b2-consumer', from: 'b2', to: 'consumer', label: 'consume' },
  ],
  intro: {
    problem: '리더가 R을 받아 팔로워 하나에만 복제한 채 다운되고, R을 갖지 않은 팔로워가 새 리더가 되면 같은 offset 0에 레플리카마다 다른 레코드가 남습니다.',
    why: [
      'KIP-101 이전(v0.11.0 이전)에는 레플리카가 재시작·복구되었거나 리더가 바뀌면 자기 HW부터 이후 레코드를 지워 이 문제를 해결했습니다. 하지만 HW는 fetch 응답으로 늦게 전해지기 때문에, 이미 처리된 레코드가 사라지거나 offset 1에서 레코드가 어긋나는 일이 생깁니다.',
    ],
    goals: [
      '리더 다운 뒤 같은 offset에 다른 레코드가 남는 과정',
      'HW부터 이후 레코드를 지우는 KIP-101 이전 규칙',
      'HW 기준 삭제로 이미 처리된 H가 사라지고 offset 1이 어긋나는 과정',
      '리더가 바뀔 때마다 늘어나는 Leader Epoch와 OffsetsForLeaderEpoch',
      'Leader Epoch로 H가 유지되고 정합성이 지켜지는 과정',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '리더가 R을 받아 Broker0에만 복제한 채 다운된다',
      detail: [
        '리더 Broker1의 offset 0에 R이 쓰이고, Broker0이 fetch로 R을 복제합니다. 응답의 hw가 0이라 HW는 모두 0이고, Broker2는 아직 R을 가져가지 못했습니다. 이때 리더가 다운되고 프로듀서는 Exception을 받습니다.',
      ],
      enter: enter({ b1: L(), b0: F(), b2: F() }, ['producer-b1', 'b0-b1']),
      events: [
        ev('1', 'producer', 'b1', 'request', 'produce [R]', '프로듀서가 리더 Broker1에 R을 produce한다', { b1: { ...L(), items: log(['R', 'new']) } }),
        ev('2', 'b1', 'b0', 'replicate', 'records=[R]', 'Broker0이 fetch로 R을 받아 가고 HW는 0에 머문다', { b0: { ...F('Follower · HW 0'), items: log(['R']) } }),
        ev('3', 'b1', 'b1', 'error', 'Leader Down!', '리더 Broker1이 다운된다', { b1: { ...DOWN, items: log(['R']) } }),
        ev('4', 'b1', 'producer', 'error', 'Exception', '프로듀서가 응답 대신 Exception을 받는다'),
      ],
    },
    {
      id: 's2',
      title: '새 리더 Broker2 — offset 0에 서로 다른 레코드',
      detail: [
        'ISR에 있으면 팔로워 누구나 리더가 될 수 있습니다. R이 없는 Broker2가 새 리더가 되어 offset 0에 M을 받습니다. Broker0과 복구된 Broker1은 offset 1부터 fetch해 받을 레코드 없이 HW만 1로 올리므로, offset 0이 R과 M으로 갈립니다.',
      ],
      enter: enter({ b1: { ...DOWN, items: log(['R']) }, b0: { ...F(), items: log(['R']) }, b2: F() }, ['producer-b2', 'b0-b2', 'b1-b2']),
      events: [
        ev('1', 'b2', 'b2', 'control', 'New Leader', 'ISR에 있던 Broker2가 새 리더가 된다', { b2: L() }),
        ev('2', 'producer', 'b2', 'request', 'produce [M]', '프로듀서가 새 리더에 M을 produce한다', { b2: { ...L(), items: log(['M', 'new']) } }),
        ev('3', 'b2', 'b0', 'replicate', 'hw=1, records=[]', 'Broker0이 offset 1부터 fetch해 빈 응답과 hw=1을 받는다', { b0: { ...F('Follower · HW 1'), items: log(['R', 'warn']) } }),
        ev('4', 'b2', 'b1', 'replicate', 'hw=1, records=[]', '복구된 Broker1도 빈 응답을 받고 ISR로 복귀한다', { b1: { ...F('Follower · ISR 복귀'), items: log(['R', 'warn']) } }),
      ],
      note: '모든 레플리카가 ISR 안에 있는데도 offset 0이 Broker0·Broker1은 R, Broker2는 M입니다.',
    },
    {
      id: 's3',
      title: 'KIP-101 이전 — HW부터 이후 레코드를 지운다',
      detail: [
        '레플리카가 재시작·복구되었거나 팔로워의 리더가 바뀌면 자기 HW부터 이후 레코드를 모두 지우고 리더에게서 다시 받습니다. Broker0과 Broker1의 HW가 0이라 R이 지워지고 M을 받아 데이터 차이가 해결됩니다.',
      ],
      enter: enter({ b1: { ...DOWN, items: log(['R']) }, b0: { ...F(), items: log(['R']) }, b2: { ...L(), items: log(['M']) } }, ['b0-b2', 'b1-b2']),
      events: [
        ev('1', 'b0', 'b0', 'control', 'HW부터 삭제', '리더가 바뀐 Broker0이 HW 0부터 지워 R을 버린다', { b0: { ...F(), items: log(['R', 'expired']) } }),
        ev('2', 'b2', 'b0', 'replicate', 'records=[M]', 'Broker0이 offset 0부터 fetch해 M을 받는다', { b0: { ...F('Follower · HW 1'), items: log(['M', 'committed']) } }),
        ev('3', 'b1', 'b1', 'control', 'HW부터 삭제', '복구된 Broker1도 HW 0부터 지워 R을 버린다', { b1: { ...F(), items: log(['R', 'expired']) } }),
        ev('4', 'b2', 'b1', 'replicate', 'records=[M]', 'Broker1이 M을 받아 세 브로커의 offset 0이 같아진다', { b1: { ...F('Follower · HW 1'), items: log(['M', 'committed']) } }),
      ],
    },
    {
      id: 's4',
      title: 'H가 commit되지만 Broker0의 HW는 1에 머문다',
      detail: [
        '리더 Broker2의 offset 1에 H가 쓰이고 두 팔로워가 복제합니다. Broker1의 fetch로 리더 HW가 2가 되고 컨슈머는 [M, H]를 처리합니다. Broker0은 hw=1 응답까지만 받아 HW가 1입니다.',
      ],
      enter: enter({ b1: { ...F(), items: log(['M']) }, b0: { ...F(), items: log(['M']) }, b2: { ...L(), items: log(['M']) } }, ['producer-b2', 'b0-b2', 'b1-b2', 'b2-consumer']),
      events: [
        ev('1', 'producer', 'b2', 'request', 'produce [H]', '프로듀서가 리더 Broker2에 H를 produce한다', { b2: { ...L(), items: log(['M'], ['H', 'new']) } }),
        ev('2', 'b2', 'b0', 'replicate', 'hw=1, records=[H]', 'Broker0이 H를 받지만 이후 응답도 hw=1이라 HW가 1이다', { b0: { ...F('Follower · HW 1'), items: log(['M'], ['H']) } }),
        ev('3', 'b2', 'b1', 'replicate', 'hw=2', 'Broker1의 fetch로 리더 HW가 2가 되고 Broker1이 hw=2를 받는다', { b1: { ...F('Follower · HW 2'), items: log(['M'], ['H', 'committed']) }, b2: { ...L('Leader · HW 2'), items: log(['M'], ['H', 'committed']) } }),
        ev('4', 'b2', 'consumer', 'message', '[M, H]', '컨슈머가 HW까지의 M과 H를 consume해서 처리한다', { consumer: { status: 'active', items: [chip('p', 'process [M, H]', 'committed')] } }),
      ],
    },
    {
      id: 's5',
      title: '빠른 재시작과 리더 다운 — 처리된 H가 사라진다',
      detail: [
        'Broker0이 빠르게 재시작하며 HW 1부터 지워 H를 버리고, 리더 Broker2가 다운되어 Broker0이 새 리더가 됩니다. Broker1은 OFFSET_OUT_OF_RANGE를 받고 ListOffsets로 리더의 LEO 1을 받아 offset 1부터 지웁니다.',
      ],
      enter: enter(
        { b0: { ...F('Follower · HW 1'), items: log(['M'], ['H']) }, b2: { ...L('Leader · HW 2'), items: log(['M'], ['H']) }, b1: { ...F('Follower · HW 2'), items: log(['M'], ['H']) }, consumer: { items: [chip('p', 'process [M, H]', 'committed')] } },
        ['b0-b1'],
      ),
      events: [
        ev('1', 'b0', 'b0', 'control', '빠른 재시작', 'Broker0이 재시작하며 HW 1부터 지워 H를 버린다', { b0: { ...F(), items: log(['M'], ['H', 'expired']) } }),
        ev('2', 'b2', 'b2', 'error', 'Leader Down!', '리더 Broker2가 다운되고 Broker0이 새 리더가 된다', { b2: { ...DOWN, items: log(['M'], ['H']) }, b0: { ...L('Leader · LEO 1'), items: log(['M']) } }),
        ev('3', 'b1', 'b0', 'request', 'offset=2', 'Broker1이 offset 2를 fetch하다 OFFSET_OUT_OF_RANGE를 받는다'),
        ev('4', 'b0', 'b1', 'response', 'offset=1', 'Broker1이 ListOffsets로 리더의 LEO 1을 받고 offset 1부터 지운다', { b1: { ...F('Follower · HW 1'), items: log(['M'], ['H', 'expired']) } }),
      ],
      note: 'H는 브로커에서 완전히 사라졌는데 컨슈머는 이미 H를 처리했습니다.',
    },
    {
      id: 's6',
      title: '복구된 Broker2와 offset 1의 레코드가 어긋난다',
      detail: [
        '새 리더 Broker0에 새 H가 offset 1로 쓰이고 Broker1이 복제합니다. 복구된 Broker2는 HW가 2라 offset 1의 옛 H를 지우지 않고, fetch로 받을 레코드도 없어 offset 1이 서로 다릅니다.',
      ],
      enter: enter({ b0: { ...L(), items: log(['M']) }, b1: { ...F(), items: log(['M']) }, b2: { ...DOWN, items: log(['M'], ['H']) } }, ['producer-b0', 'b0-b1', 'b0-b2']),
      events: [
        ev('1', 'producer', 'b0', 'request', 'produce [H]', '프로듀서가 새 리더 Broker0에 새 H를 produce한다', { b0: { ...L(), items: log(['M'], ['새 H', 'new']) } }),
        ev('2', 'b0', 'b1', 'replicate', '새 H', 'Broker1이 새 H를 복제해 간다', { b1: { ...F(), items: log(['M'], ['새 H']) } }),
        ev('3', 'b2', 'b2', 'control', '복구', 'Broker2가 복구되지만 HW가 2라 옛 H를 지우지 않는다', { b2: { ...F('Follower · HW 2'), items: log(['M'], ['옛 H', 'warn']) } }),
        ev('4', 'b0', 'b2', 'replicate', 'hw=2, records=[]', 'Broker2가 offset 2부터 fetch해 빈 응답을 받는다'),
      ],
      note: 'LEO와 HW는 같은데 offset 1의 레코드가 Broker0·Broker1은 새 H, Broker2는 옛 H입니다.',
    },
    {
      id: 's7',
      title: 'Leader Epoch — 지울 위치를 리더에게 묻는다',
      detail: [
        '새 리더는 리더 에포크를 1 올리고 그때의 LEO를 startOffset으로 기록합니다. 팔로워는 OffsetsForLeaderEpochRequest로 이전 에포크의 end offset을 묻고, 리더가 알려 준 위치부터 지웁니다.',
      ],
      enter: enter({ b1: { ...DOWN, items: log(['R']) }, b0: { ...F('Follower · (0, 0)'), items: log(['R']) }, b2: F('Follower · (0, 0)') }, ['producer-b2', 'b0-b2']),
      events: [
        ev('1', 'b2', 'b2', 'control', '에포크 1', 'Broker2가 새 리더가 되어 에포크 (1, 0)을 기록한다', { b2: L('Leader · (1, 0)') }),
        ev('2', 'b0', 'b2', 'request', 'leader_epoch=0', 'Broker0이 리더에게 epoch-0의 end offset을 묻는다'),
        ev('3', 'b2', 'b0', 'response', 'end_offset=0', '리더가 end offset 0을 알려 주고 Broker0이 R을 지운다', { b0: { ...F(), items: log(['R', 'expired']) } }),
        ev('4', 'b2', 'b0', 'replicate', 'records=[M]', 'Broker0이 M과 함께 에포크 (1, 0)을 받는다', { b2: { ...L('Leader · (1, 0)'), items: log(['M']) }, b0: { ...F('Follower · (1, 0)'), items: log(['M', 'committed']) } }),
      ],
      code: 'OffsetsForLeaderEpochRequest (leader_epoch=0, ...)\nOffsetsForLeaderEpochResponse (end_offset=0, ...)',
    },
    {
      id: 's8',
      title: 'Leader Epoch로 H가 유지되고 정합성이 지켜진다',
      detail: [
        'Broker0은 빠르게 재시작해도 H를 지우지 않고, 새 리더가 되어 (2, 2)를 기록합니다. Broker1과 복구된 Broker2는 epoch-1의 end offset 2를 받아 지울 레코드가 없고, 새 H를 받아 세 브로커의 로그가 같아집니다.',
      ],
      enter: enter(
        { b0: { ...F('Follower · HW 1'), items: log(['M'], ['H']) }, b2: { ...L(), items: log(['M'], ['H']) }, b1: { ...F(), items: log(['M'], ['H']) } },
        ['producer-b0', 'b0-b1', 'b0-b2'],
      ),
      events: [
        ev('1', 'b0', 'b0', 'control', '빠른 재시작', 'Broker0이 재시작해도 HW부터 지우지 않아 H가 남는다', { b0: { ...F(), items: log(['M'], ['H', 'committed']) } }),
        ev('2', 'b2', 'b2', 'error', 'Leader Down!', '리더 Broker2가 다운되고 Broker0이 새 리더로 (2, 2)를 기록한다', { b2: { ...DOWN, items: log(['M'], ['H']) }, b0: { ...L('Leader · (2, 2)'), items: log(['M'], ['H']) } }),
        ev('3', 'b0', 'b1', 'response', 'end_offset=2', 'Broker1이 epoch-1의 end offset 2를 받아 지울 레코드 없이 H를 유지한다', { b1: { ...F(), items: log(['M'], ['H', 'committed']) } }),
        ev('4', 'producer', 'b0', 'request', 'produce [H]', '새 H가 offset 2에 쓰이고 Broker1이 복제하며 (2, 2)를 알게 된다', { b0: { ...L('Leader · (2, 2)'), items: log(['M'], ['H'], ['새 H', 'new']) }, b1: { ...F('Follower · (2, 2)'), items: log(['M'], ['H'], ['새 H']) } }),
        ev('5', 'b0', 'b2', 'replicate', 'hw=3, records=[H]', '복구된 Broker2도 end offset 2를 받은 뒤 새 H를 받아 ISR로 복귀한다', { b2: { ...F('Follower · (2, 2)'), items: log(['M'], ['H'], ['새 H', 'committed']) } }),
      ],
      note: '세 브로커의 로그와 에포크 목록이 같아져 정합성이 유지됩니다.',
    },
  ],
  summary: {
    points: [
      '리더가 다운된 뒤 R이 없는 팔로워가 새 리더가 되면, 같은 offset 0에 레플리카마다 다른 레코드가 남을 수 있습니다.',
      'KIP-101 이전에는 재시작·복구되었거나 리더가 바뀐 레플리카가 자기 HW부터 이후 레코드를 지웠습니다.',
      'HW는 fetch 응답으로 늦게 전해지기 때문에, 이 방식에서는 이미 처리된 H가 사라지거나 offset 1의 레코드가 어긋날 수 있습니다.',
      'Leader Epoch는 리더가 바뀔 때마다 1씩 늘고, 팔로워는 OffsetsForLeaderEpoch로 리더에게 이전 에포크의 end offset을 물어 그 위치부터 지웁니다.',
      'leader-epoch-checkpoint 파일에는 포맷 버전, epoch 수, epoch별 start offset이 담기고, 마지막 엔트리의 epoch가 현재 리더 에포크입니다.',
    ],
  },
}

export default lesson
