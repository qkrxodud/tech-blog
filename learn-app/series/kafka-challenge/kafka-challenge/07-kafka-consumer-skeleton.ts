// 7편 카프카 컨슈머 뼈대 잡기 — 사실은 content/kafka-consumer-skeleton/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

// 글의 그림처럼 logs 토픽은 파티션 2개, logs-0 리더는 Broker0, logs-1 리더는 Broker1이다.
// group coordinator를 Broker2에 둔 것은 배치상 정한 예시다(글은 '그룹을 담당하는 브로커'라고만 한다).
const nodes: DiagramNode[] = [
  { id: 'c1', label: 'Consumer 1', kind: 'consumer', x: 150, y: 130, w: 190, sublabel: 'analyzer-group' },
  { id: 'c2', label: 'Consumer 2', kind: 'consumer', x: 150, y: 300, w: 190, sublabel: 'analyzer-group' },
  { id: 'c3', label: 'Consumer 3', kind: 'consumer', x: 150, y: 470, w: 190, sublabel: 'analyzer-group' },
  { id: 'b0', label: 'Broker0', kind: 'broker', x: 520, y: 130, w: 220, sublabel: 'logs-0 리더' },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 520, y: 300, w: 220, sublabel: 'logs-1 리더' },
  { id: 'b2', label: 'Broker2', kind: 'broker', x: 520, y: 470, w: 220, sublabel: '팔로워만 있음' },
  { id: 'offs', label: '__consumer_offsets', kind: 'topic', x: 850, y: 470, w: 230, sublabel: '카프카 내부 토픽' },
]
type Id = 'c1' | 'c2' | 'c3' | 'b0' | 'b1' | 'b2' | 'offs'
const EDGES = ['b0-c1', 'b1-c2', 'b1-c1', 'c1-b2', 'b2-offs']

const base: Partial<Record<Id, NodePatch>> = {
  b0: { items: [chip('l0', 'logs-0 (L)', 'committed'), chip('f1', 'logs-1 (F)')] },
  b1: { items: [chip('f0', 'logs-0 (F)'), chip('l1', 'logs-1 (L)', 'committed')] },
  b2: { items: [chip('f0', 'logs-0 (F)'), chip('f1', 'logs-1 (F)')] },
}
// 2단계부터는 샘플 코드의 컨슈머 하나만 본다.
const solo: Partial<Record<Id, NodePatch>> = { c1: { label: 'Consumer' }, c2: { status: 'hidden' }, c3: { status: 'hidden' } }
const coordView: Partial<Record<Id, NodePatch>> = { ...solo, b2: { sublabel: 'group coordinator (예시)' } }

const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = []) => ({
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
  id: 'kafka-consumer-skeleton',
  category: 'kafka-challenge',
  order: 7,
  title: '카프카 컨슈머 뼈대 잡기',
  subtitle: '샘플 코드를 따라 컨슈머가 브로커에 접속하고, 토픽을 구독하고, poll()로 레코드를 가져와 처리하고, commit하는 흐름을 따라갑니다.',
  nodes,
  edges: [
    { id: 'b0-c1', from: 'b0', to: 'c1' },
    { id: 'b1-c2', from: 'b1', to: 'c2' },
    { id: 'b1-c1', from: 'b1', to: 'c1', hidden: true },
    { id: 'c1-b2', from: 'c1', to: 'b2', dashed: true, label: 'commit', hidden: true },
    { id: 'b2-offs', from: 'b2', to: 'offs', hidden: true },
  ],
  intro: {
    problem: '컨슈머 코드는 설정 몇 줄과 반복문 하나로 끝나지만, 그 안에서 브로커 접속, 구독, 레코드 가져오기, commit이 어디서 일어나는지는 코드에 다 보이지 않습니다.',
    why: [
      '샘플 코드를 한 줄씩 따라가면 각 줄이 브로커와 무엇을 주고받는지 보입니다. 특히 commit은 설정과 구현에 따라 일어나는 자리가 달라서, 흐름으로 보면 차이가 잘 드러납니다.',
    ],
    goals: [
      '같은 그룹의 컨슈머가 파티션을 나눠 맡는 모습',
      '한 브로커에 접속해 전체 브로커 목록과 파티션 정보를 받는 bootstrap',
      'subscribe()로 구독을 등록하고 poll()로 레코드를 가져오는 반복',
      'group coordinator가 __consumer_offsets에 offset을 기록하는 commit',
      'auto commit일 때와 commitSync()를 직접 부를 때의 차이',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '같은 그룹의 컨슈머는 파티션을 나눠 맡는다',
      detail: [
        '같은 consumer group에 속한 consumer들은 토픽의 partition들을 나눠서 구독합니다. 같은 그룹 안에서는 두 개 이상의 consumer가 하나의 partition을 consume할 수 없어서, 파티션이 두 개인 `logs` 토픽에 컨슈머가 셋이면 하나는 맡을 파티션이 없습니다.',
      ],
      enter: enter({}, ['b0-c1', 'b1-c2']),
      events: [
        ev('1', 'b0', 'c1', 'message', 'logs-0', 'Consumer 1이 Broker0에 있는 logs-0 리더를 맡아 읽는다', { c1: { status: 'running', items: [chip('p', 'logs-0')] } }),
        ev('2', 'b1', 'c2', 'message', 'logs-1', 'Consumer 2가 Broker1에 있는 logs-1 리더를 맡아 읽는다', { c2: { status: 'running', items: [chip('p', 'logs-1')] } }),
        ev('3', 'c3', 'c3', 'control', '할당 없음', 'Consumer 3은 남은 파티션이 없어 맡을 파티션이 없다', { c3: { status: 'stopped', items: [chip('p', '할당 없음', 'warn')] } }),
      ],
      note: '서로 다른 consumer group은 같은 토픽을 독립적으로 consume하고, 어느 offset까지 처리됐는지도 그룹마다 따로 관리합니다.',
    },
    {
      id: 's2',
      title: '한 브로커에만 접속해도 전체 목록을 받는다',
      detail: [
        'bootstrap servers에 모든 브로커를 나열할 필요는 없습니다. 나열된 브로커 중 하나에만 접속이 성공하면, 그 브로커를 통해 모든 브로커 목록과 필요한 파티션 정보를 알 수 있기 때문입니다.',
      ],
      code: '"broker0:9092,broker1:9092,broker2:9092"',
      enter: enter(solo, ['b0-c1']),
      events: [
        ev('1', 'c1', 'b0', 'request', '접속', 'Consumer가 목록 중 broker0에 접속한다', { c1: { status: 'active' }, b0: { status: 'active' } }),
        ev('2', 'b0', 'c1', 'response', '메타데이터', 'Broker0이 전체 브로커 목록과 파티션 정보를 돌려준다', { c1: { status: 'active', items: [chip('a', 'Broker0·1·2'), chip('b', 'logs-0 → Broker0', 'new'), chip('c', 'logs-1 → Broker1', 'new')] } }),
      ],
      note: '한 개만 적어도 정상 동작하지만, 실무에서는 안전을 위해 최소 2~3개 이상의 브로커를 나열합니다.',
    },
    {
      id: 's3',
      title: '설정으로 KafkaConsumer를 만든다',
      detail: [
        'deserializer는 클러스터에 저장된 바이트 배열을 자바 객체로 바꾸고, group ID는 이 컨슈머가 속한 그룹을 정합니다. 만들어진 KafkaConsumer는 `group.protocol`에 따라 ClassicKafkaConsumer 혹은 AsyncKafkaConsumer로 동작합니다.',
      ],
      enter: enter(solo),
      events: [
        ev('1', 'c1', 'c1', 'control', 'deserializer', 'Consumer가 Key와 Value 모두 `StringDeserializer`로 받도록 정한다', { c1: { status: 'active', items: [chip('d', 'StringDeserializer')] } }),
        ev('2', 'c1', 'c1', 'control', 'group ID', 'Consumer가 `analyzer-group` 소속으로 정해진다', { c1: { status: 'active', items: [chip('d', 'StringDeserializer'), chip('g', 'analyzer-group', 'new')] } }),
        ev('3', 'c1', 'c1', 'control', 'group.protocol', 'KafkaConsumer가 CLASSIC이면 Classic, CONSUMER면 Async로 동작한다', { c1: { status: 'running', items: [chip('d', 'StringDeserializer'), chip('g', 'analyzer-group'), chip('p', 'Classic / Async', 'new')] } }),
      ],
      note: 'Classic은 poll()을 호출한 스레드가 네트워크 통신까지 처리하고, Async는 API를 호출하는 스레드와 네트워크 통신 스레드가 나뉩니다.',
    },
    {
      id: 's4',
      title: 'subscribe()는 구독할 토픽만 등록한다',
      detail: [
        'subscribe()는 Consumer 내부의 SubscriptionState를 갱신해, 구독할 토픽의 파티션 할당 상태와 파티션별 마지막 포지션을 관리할 준비를 합니다. 브로커와 네트워크 통신은 하지 않습니다.',
      ],
      code: 'consumer.subscribe(List.of("logs"));',
      enter: enter({ ...solo, c1: { label: 'Consumer', status: 'running' } }),
      events: [
        ev('1', 'c1', 'c1', 'control', 'subscribe', 'Consumer가 SubscriptionState에 `logs` 토픽을 등록한다', { c1: { status: 'active', items: [chip('s', '구독: logs', 'new')] } }),
        ev('2', 'c1', 'c1', 'control', '통신 없음', 'Consumer가 브로커에 아무 요청도 보내지 않는다'),
      ],
      note: 'subscribe()는 마지막 호출 기준으로 토픽을 관리합니다(누적 아님). 파티션을 직접 고르는 assign()과는 동시에 사용할 수 없습니다.',
    },
    {
      id: 's5',
      title: 'poll()로 가져와 처리하고 다시 poll()한다',
      detail: [
        'KafkaConsumer는 push가 아니라 poll 방식으로 동작합니다. `poll()`은 브로커로부터 받아 온 레코드들을 돌려주고, 샘플 코드는 레코드마다 로그를 남긴 뒤 다시 `poll()`을 호출합니다.',
      ],
      code: 'ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));',
      enter: enter({ ...solo, c1: { label: 'Consumer', status: 'running', items: [chip('s', '구독: logs')] } }, ['b0-c1', 'b1-c1']),
      events: [
        ev('1', 'c1', 'b0', 'request', 'poll', 'Consumer가 logs-0 리더가 있는 Broker0에서 레코드를 가져온다', { b0: { status: 'active' } }),
        ev('2', 'c1', 'b1', 'request', 'poll', 'Consumer가 logs-1 리더가 있는 Broker1에서도 가져온다', { b1: { status: 'active' } }),
        ev('3', 'b1', 'c1', 'message', 'ConsumerRecords', 'poll()이 받아 온 레코드들을 반환한다', { c1: { status: 'active', items: [chip('r', 'ConsumerRecords', 'new')] } }),
        ev('4', 'c1', 'c1', 'data', 'log.info', 'Consumer가 레코드마다 topic, partition, offset을 로그로 남기고 다시 poll()한다', { c1: { status: 'running', items: [chip('r', '처리 완료', 'committed')] } }),
      ],
      note: '컨슈머 하나가 두 파티션을 모두 맡은 경우로 그렸습니다(예시). CLASSIC은 이 과정이 동기로, CONSUMER는 브로커 통신 대부분이 백그라운드 스레드에서 비동기로 진행됩니다.',
    },
    {
      id: 's6',
      title: 'commit은 group coordinator가 기록한다',
      detail: [
        '`enable.auto.commit=true`라 KafkaConsumer가 알아서 commit합니다. 컨슈머는 그룹을 담당하는 group coordinator로 commit 요청을 보내고, coordinator는 `__consumer_offsets`에 어느 offset부터 이어서 consume하면 되는지를 저장합니다.',
      ],
      enter: enter({ ...coordView, c1: { label: 'Consumer', status: 'running', items: [chip('r', '처리 완료', 'committed')] } }, ['c1-b2', 'b2-offs']),
      events: [
        ev('1', 'c1', 'b2', 'request', 'commit', 'Consumer가 `analyzer-group`을 담당하는 group coordinator로 commit 요청을 보낸다', { b2: { status: 'active' } }),
        ev('2', 'b2', 'b2', 'control', 'hashing', 'coordinator가 groupId만으로 hashing해 목적지 파티션을 정한다'),
        ev('3', 'b2', 'offs', 'data', '기록', 'coordinator가 key [analyzer-group, logs, 0]인 레코드를 남긴다', { offs: { status: 'active', items: [chip('k', '[analyzer-group, logs, 0]', 'new'), chip('v', '[offset, ..]', 'new')] } }),
      ],
      note: 'CLASSIC은 poll()을 호출할 때 동기적으로, CONSUMER는 백그라운드 스레드에서 비동기적으로 커밋합니다.',
    },
    {
      id: 's7',
      title: 'close()는 남은 레코드를 커밋하고 정리한다',
      detail: [
        '`finally`의 `close()`는 컨슈머가 정리될 때까지 최대 30초간 기다립니다. auto commit이 켜져 있으면 close 단계에서 아직 커밋되지 않은 레코드들을 커밋합니다.',
      ],
      code: '} finally {\n   consumer.close();\n}',
      enter: enter({ ...coordView, c1: { label: 'Consumer', status: 'running', items: [chip('r', '미커밋 레코드', 'warn')] } }, ['c1-b2', 'b2-offs']),
      events: [
        ev('1', 'c1', 'c1', 'control', 'close()', 'Consumer가 반복을 빠져나와 close()를 호출한다', { c1: { status: 'active' } }),
        ev('2', 'c1', 'b2', 'request', 'commit', 'Consumer가 아직 커밋되지 않은 레코드를 커밋한다', { b2: { status: 'active' } }),
        ev('3', 'b2', 'offs', 'data', '기록', 'coordinator가 마지막 offset을 기록한다', { offs: { status: 'active', items: [chip('k', '[analyzer-group, logs, 0]', 'committed')] } }),
        ev('4', 'c1', 'c1', 'control', '정리', 'Consumer가 정리를 마치고 멈춘다', { c1: { status: 'stopped', items: [] } }),
      ],
    },
    {
      id: 's8',
      title: 'auto commit을 끄면 commitSync()를 직접 부른다',
      detail: [
        '`enable.auto.commit=false`이면 KafkaConsumer가 알아서 commit하지 않습니다. for문으로 레코드를 처리한 뒤 `consumer.commitSync()`를 명시적으로 호출해야 하고, commit이 일어나는 자리는 그 한 곳입니다.',
      ],
      code: 'for (ConsumerRecord<String, String> r : rs) {\n    log.info("...", r.topic(), r.partition(), r.offset(), r.key(), r.value());\n}\nconsumer.commitSync();',
      enter: enter({ ...coordView, c1: { label: 'Consumer', sublabel: 'enable.auto.commit=false', status: 'running' } }, ['b0-c1', 'c1-b2', 'b2-offs']),
      events: [
        ev('1', 'b0', 'c1', 'message', 'poll', 'poll()이 레코드들을 반환한다', { c1: { status: 'active', items: [chip('r', 'ConsumerRecords', 'new')] } }),
        ev('2', 'c1', 'c1', 'data', 'log.info', 'Consumer가 for문으로 레코드를 처리한다', { c1: { status: 'active', items: [chip('r', '처리 완료')] } }),
        ev('3', 'c1', 'b2', 'request', 'commitSync()', 'Consumer가 commitSync()로 직접 commit 요청을 보낸다', { b2: { status: 'active' } }),
        ev('4', 'b2', 'offs', 'data', '기록', 'coordinator가 `__consumer_offsets`에 offset을 기록한다', { offs: { status: 'active', items: [chip('k', '[analyzer-group, logs, 0]', 'new')] } }),
      ],
    },
  ],
  summary: {
    points: [
      '같은 그룹의 컨슈머는 파티션을 나눠 맡고, 서로 다른 그룹은 같은 토픽을 독립적으로 읽으며 offset도 따로 관리합니다.',
      'bootstrap servers는 하나만 접속돼도 전체 브로커 목록과 파티션 정보를 받지만, 실무에서는 2~3개 이상 나열합니다.',
      'subscribe()는 브로커와 통신 없이 구독할 토픽만 등록하고, poll()이 리더 파티션에서 레코드를 가져와 반환합니다.',
      'commit은 group coordinator가 groupId로 고른 __consumer_offsets 파티션에 [groupId, topic, partition] 키로 기록합니다.',
      'auto commit이면 poll() 안(CLASSIC)이나 백그라운드 스레드(CONSUMER)와 close() 단계에서, 끄면 직접 부른 commitSync()에서 commit합니다.',
    ],
  },
}

export default lesson
