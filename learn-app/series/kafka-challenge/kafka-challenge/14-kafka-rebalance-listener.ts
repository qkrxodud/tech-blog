// 14편 ConsumerRebalanceListener — 사실은 content/kafka-rebalance-listener/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

const nodes: DiagramNode[] = [
  { id: 'co', label: 'Broker1', kind: 'broker', x: 500, y: 90, w: 260, sublabel: 'group coordinator' },
  { id: 'lis', label: 'ConsumerRebalanceListener', kind: 'code', x: 200, y: 265, w: 300, sublabel: 'C1의 콜백' },
  { id: 'c1', label: 'C1', kind: 'consumer', x: 200, y: 470, w: 240, sublabel: 'analyzer-group' },
  { id: 'c2', label: 'C2', kind: 'consumer', x: 520, y: 470, w: 200, sublabel: 'analyzer-group' },
  { id: 'c3', label: 'C3', kind: 'consumer', x: 820, y: 470, w: 220, sublabel: '새로 합류' },
]
type Id = 'co' | 'lis' | 'c1' | 'c2' | 'c3'
const EDGES = ['c1-lis', 'lis-co', 'c2-co', 'c3-co']

// 앞 편들과 같은 예시: C1 logs-0·logs-2, C2 logs-1. C3가 합류하면 logs-2가 C3로 옮겨 간다.
const before: Partial<Record<Id, NodePatch>> = {
  c1: { items: [chip('p0', 'logs-0'), chip('p2', 'logs-2')] },
  c2: { items: [chip('p1', 'logs-1')] },
  c3: { items: [] },
}
const cbs = [chip('r', 'onPartitionsRevoked'), chip('a', 'onPartitionsAssigned'), chip('l', 'onPartitionsLost')]

// 단계마다 모든 노드·선을 기본으로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = EDGES) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...before[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'kafka-rebalance-listener',
  category: 'kafka-challenge',
  order: 14,
  title: 'ConsumerRebalanceListener',
  subtitle: '컨슈머에게 할당된 파티션이 바뀔 때 세 콜백이 언제 어떤 파티션을 받아 호출되는지 Eager, Cooperative, 정상 탈퇴, 비정상 상태로 나눠 따라갑니다.',
  nodes,
  edges: [
    { id: 'c1-lis', from: 'c1', to: 'lis', label: '콜백 호출' },
    { id: 'lis-co', from: 'lis', to: 'co', label: 'OffsetCommit', dashed: true },
    { id: 'c2-co', from: 'c2', to: 'co' },
    { id: 'c3-co', from: 'c3', to: 'co' },
  ],
  intro: {
    problem: 'manual commit으로 동작하는 컨슈머는 리밸런싱으로 파티션이 다른 컨슈머에게 넘어가는 순간 어디서 커밋해야 하는지가 남습니다.',
    why: [
      'ConsumerRebalanceListener는 할당된 파티션에 변화가 생겼을 때 원하는 액션을 실행하는 콜백 인터페이스입니다. 세 콜백이 불리는 시점과 전달되는 파티션이 리밸런싱 방식과 상황마다 달라서, 이를 알아야 커밋과 상태 정리를 맞는 자리에 둘 수 있습니다.',
    ],
    goals: [
      '소유권을 잃기 직전에 불리는 onPartitionsRevoked와 그 안의 offset commit',
      'Eager와 Cooperative에서 onPartitionsRevoked가 받는 파티션의 차이',
      '리밸런싱이 끝날 때 항상 한 번 불리는 onPartitionsAssigned',
      '정상 탈퇴와 비정상 상태에서 불리는 콜백',
      'onPartitionsLost의 디폴트 동작이 commit 코드를 실행하는 함정',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '예시 상황과 세 가지 콜백',
      detail: [
        'C1이 logs-0과 logs-2를, C2가 logs-1을 맡고 있고 group coordinator는 Broker1입니다. ConsumerRebalanceListener에는 onPartitionsRevoked, onPartitionsAssigned, onPartitionsLost 세 메서드가 있고, onPartitionsLost만 default 메서드입니다.',
      ],
      enter: enter({ c3: { status: 'removed' } }, ['c1-lis']),
      events: [
        ev('1', 'c1', 'lis', 'control', 'subscribe()', 'C1이 subscribe에 logs 토픽과 리스너를 넘긴다', { lis: { status: 'active', items: cbs } }),
        ev('2', 'lis', 'lis', 'control', 'Revoked', 'onPartitionsRevoked는 소유권을 잃기 직전에 불리는 콜백이다', { lis: { status: 'active', items: [chip('r', 'onPartitionsRevoked', 'new'), cbs[1], cbs[2]] } }),
        ev('3', 'lis', 'lis', 'control', 'Assigned', 'onPartitionsAssigned는 새로 할당된 후 fetch 전에 불리는 콜백이다', { lis: { status: 'active', items: [cbs[0], chip('a', 'onPartitionsAssigned', 'new'), cbs[2]] } }),
        ev('4', 'lis', 'lis', 'control', 'Lost', 'onPartitionsLost는 파티션이 이미 넘어간 예외적인 경우에 불리는 콜백이다', { lis: { status: 'active', items: [cbs[0], cbs[1], chip('l', 'onPartitionsLost', 'warn')] } }),
      ],
    },
    {
      id: 's2',
      title: 'Eager 리밸런싱: 모든 컨슈머가 onPartitionsRevoked를 받는다',
      detail: [
        'C3가 합류해 리밸런싱이 일어나면, ClassicKafkaConsumer의 Eager에서는 기존에 할당된 모든 파티션이 전달됩니다. 할당된 파티션이 없던 C3도 empty list로 호출되므로 항상 호출됩니다.',
      ],
      enter: enter({ c3: { status: 'running' } }),
      events: [
        ev('1', 'c3', 'co', 'control', '합류', 'C3가 그룹에 합류해 리밸런싱이 시작된다', { co: { status: 'active' } }),
        ev('2', 'c1', 'lis', 'control', 'Revoked', 'C1의 onPartitionsRevoked가 logs-0과 logs-2를 받는다', { c1: { status: 'active', items: [chip('p0', 'logs-0', 'expired'), chip('p2', 'logs-2', 'expired')] }, lis: { status: 'active', items: [chip('r', 'Revoked: logs-0, logs-2', 'warn')] } }),
        ev('3', 'c2', 'c2', 'control', 'Revoked', 'C2의 onPartitionsRevoked가 logs-1을 받는다', { c2: { status: 'active', items: [chip('p1', 'logs-1', 'expired')] } }),
        ev('4', 'c3', 'c3', 'control', 'empty list', 'C3의 onPartitionsRevoked가 empty list로 호출된다', { c3: { status: 'active', items: [chip('e', 'Revoked: empty list', 'warn')] } }),
      ],
      note: '이 예시의 배치는 앞 편 컨슈머 리밸런싱 심화와 같습니다. 리밸런싱 후에는 C1이 logs-0, C2가 logs-1, C3가 logs-2를 맡습니다.',
    },
    {
      id: 's3',
      title: 'manual commit이면 onPartitionsRevoked에서 커밋한다',
      detail: [
        '`enable.auto.commit=false`로 동작하면 이 콜백에서 offset commit을 수행해야 합니다. C1의 position은 logs-0이 1402, logs-2가 597이고, 커밋된 offset은 1000과 0입니다.',
      ],
      enter: enter({ c1: { status: 'active', items: [chip('p0', 'logs-0 position 1402'), chip('p2', 'logs-2 position 597')] }, co: { items: [chip('o0', 'logs-0: 1000'), chip('o2', 'logs-2: 0')] } }, ['c1-lis', 'lis-co']),
      events: [
        ev('1', 'c1', 'lis', 'control', 'Revoked', 'C1이 poll 안에서 리밸런싱을 알고 onPartitionsRevoked를 부른다', { lis: { status: 'active', items: [chip('r', 'Revoked: logs-0, logs-2', 'warn')] } }),
        ev('2', 'lis', 'co', 'request', 'OffsetCommit', '콜백이 logs-0은 1402, logs-2는 597로 커밋한다', { co: { status: 'active', items: [chip('o0', 'logs-0: 1402', 'committed'), chip('o2', 'logs-2: 597', 'committed')] } }),
        ev('3', 'c1', 'c1', 'control', '내려놓음', 'C1이 커밋을 마친 뒤 파티션을 내려놓는다', { c1: { status: 'running', items: [] } }),
      ],
      note: '새 소유자는 OffsetFetch로 커밋된 offset을 받아 그 위치부터 읽습니다. 커밋하지 않고 내려놓으면 logs-0은 1000부터 다시 읽게 됩니다.',
    },
    {
      id: 's4',
      title: 'Cooperative 리밸런싱: 빠진 파티션만 받는다',
      detail: [
        'ClassicKafkaConsumer의 Cooperative와 AsyncKafkaConsumer에서는 더 이상 나에게 할당되지 않은 파티션들만 전달되고, 그런 파티션이 없으면 호출되지 않습니다.',
      ],
      enter: enter({ c3: { status: 'running' } }),
      events: [
        ev('1', 'c3', 'co', 'control', '합류', 'C3가 그룹에 합류해 리밸런싱이 시작된다', { co: { status: 'active' } }),
        ev('2', 'c1', 'lis', 'control', 'Revoked', 'C1의 onPartitionsRevoked가 logs-2 하나만 받는다', { c1: { status: 'active', items: [chip('p0', 'logs-0'), chip('p2', 'logs-2', 'expired')] }, lis: { status: 'active', items: [chip('r', 'Revoked: logs-2', 'warn')] } }),
        ev('3', 'c2', 'c2', 'control', '호출 안 됨', 'C2는 빠진 파티션이 없어 onPartitionsRevoked가 불리지 않는다', { c2: { status: 'running' } }),
        ev('4', 'c3', 'c3', 'control', '호출 안 됨', 'C3도 내려놓을 파티션이 없어 불리지 않는다'),
      ],
      note: 'Cooperative는 C1이 logs-2를 내려놓는 리밸런싱 기준으로 그렸습니다.',
    },
    {
      id: 's5',
      title: '리밸런싱이 끝나면 onPartitionsAssigned가 항상 한 번 불린다',
      detail: [
        'onPartitionsAssigned는 리밸런싱이 완료될 때 할당된 파티션이 없어도 정확히 한 번 호출됩니다. Eager에서는 할당된 모든 파티션이, Cooperative와 AsyncKafkaConsumer에서는 추가로 할당된 파티션만 전달됩니다.',
      ],
      enter: enter({ c1: { items: [chip('p0', 'logs-0')] }, c3: { status: 'running' } }),
      events: [
        ev('1', 'co', 'c3', 'control', '할당', 'C3가 logs-2를 할당받는다', { c3: { status: 'active', items: [chip('p2', 'logs-2', 'new')] } }),
        ev('2', 'c3', 'c3', 'control', 'Assigned', 'C3의 onPartitionsAssigned가 두 방식 모두 logs-2를 받는다'),
        ev('3', 'c1', 'lis', 'control', 'Assigned', 'Eager에서 C1은 logs-0을 다시 받고 Cooperative에서는 empty list를 받는다', { lis: { status: 'active', items: [chip('ae', 'Eager: logs-0', 'new'), chip('ac', 'Cooperative: empty list', 'warn')] } }),
        ev('4', 'c2', 'c2', 'control', 'Assigned', 'C2도 Eager에서는 logs-1을, Cooperative에서는 empty list를 받는다', { c2: { status: 'active' } }),
      ],
      note: '리밸런싱 이벤트가 발생할 때마다 무언가를 하고 싶다면 이 콜백을 활용합니다. 사용 예는 상태 초기화나 seek()으로 시작 위치를 조정하는 것입니다.',
    },
    {
      id: 's6',
      title: '정상 탈퇴: 할당된 모든 파티션을 받거나 호출되지 않는다',
      detail: [
        '`Consumer.close()`처럼 정상적으로 그룹에서 탈퇴할 때는 ClassicKafkaConsumer와 AsyncKafkaConsumer가 같습니다. 할당된 모든 파티션이 전달되고, 하나도 없었다면 호출되지 않습니다.',
      ],
      enter: enter({ c3: { status: 'idle', items: [] } }, ['c1-lis', 'c2-co', 'c3-co']),
      events: [
        ev('1', 'c1', 'c1', 'command', 'close()', 'C1이 finally에서 close를 호출한다', { c1: { status: 'active' } }),
        ev('2', 'c1', 'lis', 'control', 'Revoked', 'C1의 onPartitionsRevoked가 logs-0과 logs-2를 모두 받는다', { lis: { status: 'active', items: [chip('r', 'Revoked: logs-0, logs-2', 'warn')] }, c1: { status: 'stopped', items: [] } }),
        ev('3', 'c3', 'c3', 'command', 'close()', '할당된 파티션이 없는 컨슈머가 close를 호출하면 콜백이 불리지 않는다', { c3: { status: 'stopped' } }),
      ],
      note: 'Eager 리밸런싱과 달리 할당이 없으면 empty list로도 호출되지 않습니다.',
    },
    {
      id: 's7',
      title: '비정상 상태: onPartitionsLost가 불리고 커밋하면 안 된다',
      detail: [
        '세션 타임아웃 후 poll()을 호출한 컨슈머는 뒤늦게 소유자가 아님을 알고 onPartitionsLost를 받습니다. 파티션은 이미 다른 컨슈머에게 할당된 상태라 여기서 offset commit을 실행하면 안 됩니다.',
      ],
      enter: enter({}, ['c1-lis', 'lis-co']),
      events: [
        ev('1', 'co', 'co', 'control', '세션 타임아웃', 'group coordinator가 C1을 그룹에서 제외한다', { co: { status: 'active' }, c1: { status: 'error' } }),
        ev('2', 'c1', 'lis', 'control', 'Lost', 'C1이 poll을 호출하고 onPartitionsLost가 logs-0과 logs-2를 받는다', { lis: { status: 'active', items: [chip('l', 'Lost: logs-0, logs-2', 'warn')] } }),
        ev('3', 'lis', 'lis', 'control', 'default', 'override하지 않았다면 디폴트 메서드가 onPartitionsRevoked를 호출한다', { lis: { status: 'error', items: [chip('l', 'Lost → Revoked', 'warn')] } }),
        ev('4', 'lis', 'co', 'error', 'commit', 'Revoked에 넣은 commit 코드가 이미 넘어간 파티션의 offset을 커밋하려 한다'),
      ],
      note: '`enable.auto.commit=false`라서 onPartitionsRevoked에 commit 코드를 구현했다면 onPartitionsLost를 따로 override해야 합니다.',
    },
    {
      id: 's8',
      title: '사용법: subscribe()에 리스너를 넘긴다',
      detail: [
        '라이브러리를 직접 호출할 때는 `subscribe()`의 두 번째 인자로 리스너를 넘기고, 콜백은 코드에서 직접 부르지 않습니다. Spring-Kafka에서는 ConsumerAwareRebalanceListener를 구현해 컨테이너 팩토리에 등록합니다.',
      ],
      enter: enter({ c3: { status: 'removed' } }, ['c1-lis']),
      events: [
        ev('1', 'c1', 'lis', 'control', 'subscribe()', 'C1이 logs 토픽과 리스너를 subscribe에 넘긴다', { lis: { status: 'active', items: cbs } }),
        ev('2', 'c1', 'c1', 'data', 'poll()', 'C1이 poll 루프에서 컨슈머 로직을 수행한다', { c1: { status: 'running' } }),
        ev('3', 'c1', 'lis', 'control', '콜백', '리밸런싱이 일어나면 poll 안에서 콜백이 호출된다'),
        ev('4', 'c1', 'lis', 'command', 'close()', '루프를 빠져나와 close를 호출하면 onPartitionsRevoked가 불린다', { c1: { status: 'stopped' } }),
      ],
      note: 'ConsumerAwareRebalanceListener는 메서드마다 Consumer를 함께 받고, revoke 콜백이 커밋 전과 커밋 후 두 개로 나뉘어 있습니다.',
    },
  ],
  summary: {
    points: [
      'onPartitionsRevoked는 소유권을 잃기 직전에 불리고, manual commit이면 여기서 offset commit을 합니다.',
      'Eager 리밸런싱에서는 기존 모든 파티션을 받아 항상 호출되고, Cooperative와 AsyncKafkaConsumer에서는 빠진 파티션만 받으며 없으면 호출되지 않습니다.',
      'onPartitionsAssigned는 리밸런싱이 끝날 때 empty list로라도 항상 한 번 호출됩니다.',
      '정상 탈퇴에서는 할당된 모든 파티션을 받고, 할당이 없으면 호출되지 않습니다.',
      'onPartitionsLost는 비정상 상태였던 경우에 불리며, 디폴트가 onPartitionsRevoked로 위임하므로 commit 코드가 있으면 따로 override합니다.',
    ],
  },
}

export default lesson
