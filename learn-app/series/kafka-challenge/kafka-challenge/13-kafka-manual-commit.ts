// 13편 카프카 Manual Commit — 사실은 content/kafka-manual-commit/index.md에서만 가져온다.
import type { Lesson, NodePatch, EdgePatch, FlowEvent, EventKind, NodeItem, DiagramNode } from '../../../src/lessons/types'

const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })

// 글의 예제 상황: C1이 logs-0·logs-2를 맡고, analyzer-group의 group coordinator는 __consumer_offsets-1 리더가 있는 Broker1이다.
const nodes: DiagramNode[] = [
  { id: 'c1', label: 'C1', kind: 'consumer', x: 180, y: 150, w: 250, sublabel: 'analyzer-group' },
  { id: 'recs', label: 'poll()이 반환한 레코드', kind: 'partition', x: 180, y: 420, w: 260, sublabel: 'logs-2' },
  { id: 'b1', label: 'Broker1', kind: 'broker', x: 560, y: 150, w: 230, sublabel: 'group coordinator' },
  { id: 'offs', label: '__consumer_offsets-1', kind: 'topic', x: 860, y: 150, w: 240, sublabel: 'committed offset' },
  { id: 'spring', label: 'Spring-kafka 컨테이너', kind: 'group', x: 600, y: 420, w: 280, sublabel: 'v4.1 · 내부 루프' },
]
type Id = 'c1' | 'recs' | 'b1' | 'offs' | 'spring'
const EDGES = ['recs-c1', 'c1-b1', 'b1-offs', 'spring-b1']

const committed = [chip('k0', 'logs-0: 1000', 'committed'), chip('k2', 'logs-2: 0', 'committed')]
const base: Partial<Record<Id, NodePatch>> = {
  c1: { items: [chip('p0', 'logs-0 · position 1402'), chip('p2', 'logs-2 · position 597')] },
  offs: { items: committed },
  spring: { status: 'hidden' },
}
const records = (a: NodeItem['tone'], b: NodeItem['tone'], c: NodeItem['tone'], labels = ['처리 완료', 'exception', '처리 못 함']) => [
  chip('r1', labels[0], a),
  chip('r2', labels[1], b),
  chip('r3', labels[2], c),
]

const enter = (p: Partial<Record<Id, NodePatch>>, shown: string[] = ['c1-b1', 'b1-offs']) => ({
  nodes: Object.fromEntries(
    nodes.map((n) => [n.id, { label: n.label, sublabel: n.sublabel, status: 'idle', items: [], ...base[n.id as Id], ...p[n.id as Id] }]),
  ) as Record<string, NodePatch>,
  edges: Object.fromEntries(EDGES.map((id) => [id, { hidden: !shown.includes(id) }])) as Record<string, EdgePatch>,
})
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, patch?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description,
  ...(patch ? { apply: { nodes: patch as Record<string, NodePatch> } } : {}),
})

const manual = { sublabel: 'enable.auto.commit=false' }

const lesson: Lesson = {
  id: 'kafka-manual-commit',
  category: 'kafka-challenge',
  order: 13,
  title: '카프카 Manual Commit',
  subtitle: 'auto commit을 끄고 commitSync()와 commitAsync()로 직접 커밋할 때, 커밋 위치와 커밋 값에 따라 유실·중복이 어떻게 갈리는지 따라갑니다.',
  nodes,
  edges: [
    { id: 'recs-c1', from: 'recs', to: 'c1', hidden: true },
    { id: 'c1-b1', from: 'c1', to: 'b1', label: 'OffsetCommit' },
    { id: 'b1-offs', from: 'b1', to: 'offs' },
    { id: 'spring-b1', from: 'spring', to: 'b1', dashed: true, hidden: true },
  ],
  intro: {
    problem: '`enable.auto.commit=false`로 바꾸면 poll()도 close()도 커밋해 주지 않습니다. 커밋을 어디서, 어떤 값으로 하느냐에 따라 같은 코드라도 레코드가 유실되거나 중복으로 처리됩니다.',
    why: [
      'commitSync()는 기다리고 commitAsync()는 기다리지 않으며, 둘 다 offsets 파라미터가 없으면 position을 커밋합니다. 흐름으로 보면 커밋 위치와 커밋 값이 결과를 어떻게 바꾸는지 잘 보입니다.',
    ],
    goals: [
      'auto commit이 사라진 자리와 commitSync()의 blocking 동작',
      'finally에서 position을 커밋하면 생기는 유실과 commitSync(offsets)',
      '커밋 위치에 따른 at-least-once와 at-most-once',
      '재시도하지 않는 commitAsync()',
      'Spring-kafka의 syncCommits와 AckMode',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '예제 상황: C1이 logs-0과 logs-2를 맡는다',
      detail: [
        'C1의 position은 `logs-0`이 1402, `logs-2`가 597이고, committed offset은 1000과 0입니다. analyzer-group의 group coordinator는 `__consumer_offsets-1`의 Leader가 있는 Broker1입니다.',
      ],
      enter: enter({}),
      events: [
        ev('1', 'c1', 'c1', 'control', 'position', 'C1이 logs-0은 1402, logs-2는 597까지 반환했다', { c1: { status: 'running' } }),
        ev('2', 'b1', 'offs', 'data', 'committed', 'Broker1이 관리하는 committed offset은 logs-0이 1000, logs-2가 0이다', { offs: { status: 'active' } }),
      ],
      note: 'C2는 logs-1을 맡고 있습니다.',
    },
    {
      id: 's2',
      title: 'auto commit을 끄면 알아서 커밋하는 곳이 없다',
      detail: [
        '`ENABLE_AUTO_COMMIT_CONFIG`를 `false`로 두면 poll()에서도, close()에서도, revoke할 때도 auto commit이 없습니다. Kafka Consumer API를 직접 쓸 때는 개발자가 commit을 다 챙겨 줘야 합니다.',
      ],
      code: 'ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...',
      enter: enter({ c1: manual }, ['recs-c1', 'c1-b1', 'b1-offs']),
      events: [
        ev('1', 'recs', 'c1', 'message', 'poll()', 'poll()이 레코드를 반환하고 position을 갱신한다', { c1: { status: 'active' }, recs: { status: 'active', items: records('default', 'default', 'default', ['레코드', '레코드', '레코드']) } }),
        ev('2', 'c1', 'c1', 'control', 'auto commit 없음', 'C1이 poll() 안에서 커밋하지 않는다', { c1: { status: 'running', items: [chip('p0', 'logs-0 · position 1402'), chip('p2', 'logs-2 · position 597'), chip('x', 'auto commit 없음', 'warn')] } }),
        ev('3', 'c1', 'c1', 'control', 'close()', 'C1이 close()에서도 커밋하지 않는다'),
      ],
    },
    {
      id: 's3',
      title: 'commitSync()는 position을 커밋하고 응답을 기다린다',
      detail: [
        'for문으로 레코드를 처리한 뒤 `consumer.commitSync()`를 호출합니다. offsets 파라미터가 없으면 position에 기록된 값을 커밋하고, blocking 방식이라 응답이 올 때까지 호출 스레드는 블락됩니다.',
      ],
      code: 'for (ConsumerRecord<String, String> r : rs) {\n    ... // 컨슈머 로직 동기적으로 수행\n}\nconsumer.commitSync();',
      enter: enter({ c1: manual }, ['recs-c1', 'c1-b1', 'b1-offs']),
      events: [
        ev('1', 'recs', 'c1', 'data', '처리', 'C1이 반환된 레코드를 모두 처리한다', { recs: { items: records('committed', 'committed', 'committed', ['처리 완료', '처리 완료', '처리 완료']) } }),
        ev('2', 'c1', 'b1', 'request', 'commitSync()', 'C1이 position 값으로 OffsetCommit 요청을 보낸다', { c1: { status: 'active', sublabel: '호출 스레드 블락' }, b1: { status: 'active' } }),
        ev('3', 'b1', 'offs', 'data', '기록', 'Broker1이 logs-0은 1402, logs-2는 597로 기록한다', { offs: { status: 'active', items: [chip('k0', 'logs-0: 1402', 'new'), chip('k2', 'logs-2: 597', 'new')] } }),
        ev('4', 'b1', 'c1', 'response', '성공', 'Broker1이 응답하고 C1이 다음 poll()로 넘어간다', { c1: { status: 'running', sublabel: 'enable.auto.commit=false' } }),
      ],
    },
    {
      id: 's4',
      title: 'commitSync()가 블락에서 풀리는 경우',
      detail: [
        '커밋 성공, unrecoverable error(e.g. topic이 없음), `default.api.timeout.ms`(1min) 대기 후 타임아웃 중 하나가 될 때까지 블락됩니다. 뒤의 두 경우는 exception을 던지고, 재시도 가능한 에러는 재시도합니다.',
      ],
      enter: enter({ c1: { ...manual, status: 'active' } }),
      events: [
        ev('1', 'c1', 'b1', 'request', '요청', 'C1이 커밋 요청을 보내고 `request.timeout.ms`(30sec)만큼 응답을 기다린다', { b1: { status: 'active' } }),
        ev('2', 'b1', 'c1', 'error', '재시도 가능', '재시도 가능한 에러가 나면 C1이 `retry.backoff.ms`(100ms) 뒤 다시 요청한다', { c1: { status: 'active', items: [chip('r', '재시도', 'warn')] } }),
        ev('3', 'c1', 'c1', 'error', 'throw exception', 'unrecoverable error나 타임아웃이면 C1이 exception을 던진다', { c1: { status: 'error', items: [chip('x', 'throw exception', 'warn')] } }),
      ],
      note: '`commitSync(Duration timeout)`처럼 파라미터에 timeout이 있으면 그 값이 `default.api.timeout.ms`를 대체합니다.',
    },
    {
      id: 's5',
      title: 'finally에서 commitSync()를 부르면 유실이 생길 수 있다',
      detail: [
        'position은 poll()이 레코드를 반환할 때 이미 갱신되어 있습니다. 처리 도중 exception이 나서 `finally`의 `commitSync()`가 불리면, 아직 처리하지 못한 레코드까지 처리한 것으로 커밋됩니다.',
      ],
      code: '} finally {\n   consumer.commitSync();\n   consumer.close();\n}',
      enter: enter({ c1: manual }, ['recs-c1', 'c1-b1', 'b1-offs']),
      events: [
        ev('1', 'recs', 'c1', 'error', 'exception', 'C1이 레코드를 처리하다 중간에 exception이 난다', { recs: { status: 'error', items: records('committed', 'warn', 'default') } }),
        ev('2', 'c1', 'b1', 'request', 'commitSync()', 'C1이 finally에서 position 값을 커밋한다', { b1: { status: 'active' } }),
        ev('3', 'b1', 'offs', 'data', '유실', 'Broker1이 처리하지 못한 레코드 뒤의 offset을 기록한다', { offs: { status: 'error', items: [chip('k2', 'logs-2: position', 'warn')] }, recs: { items: records('committed', 'expired', 'expired', ['처리 완료', '유실', '유실']) } }),
      ],
    },
    {
      id: 's6',
      title: 'commitSync(offsets)로 처리한 만큼만 커밋한다',
      detail: [
        '레코드를 처리할 때마다 `offsets`에 파티션과 `r.offset() + 1`을 넣어 두고, `finally`에서는 `commitSync(offsets)`로 처리한 부분까지만 커밋합니다. 각 파티션별로 처리된 만큼만 커밋할 수 있습니다.',
      ],
      code: 'offsets.put(new TopicPartition(r.topic(), r.partition()),\n            new OffsetAndMetadata(r.offset() + 1));',
      enter: enter({ c1: manual }, ['recs-c1', 'c1-b1', 'b1-offs']),
      events: [
        ev('1', 'recs', 'c1', 'data', 'offsets.put', 'C1이 처리한 레코드마다 다음 offset을 offsets에 넣는다', { c1: { status: 'active', items: [chip('o', 'offsets: 처리한 것 + 1', 'new')] }, recs: { items: records('committed', 'warn', 'default') } }),
        ev('2', 'c1', 'b1', 'request', 'commitSync(offsets)', 'C1이 finally에서 offsets만 커밋한다', { b1: { status: 'active' } }),
        ev('3', 'b1', 'offs', 'data', '기록', 'Broker1이 처리한 레코드의 다음 offset을 기록한다', { offs: { status: 'active', items: [chip('k2', 'logs-2: 처리한 것 + 1', 'committed')] } }),
      ],
      note: '반복문 안에서는 커밋한 뒤 `offsets.clear()`로 비웁니다(리밸런싱 대비). finally의 커밋은 try catch로 감싸 줘야 합니다.',
    },
    {
      id: 's7',
      title: 'poll() 직후에 커밋하면 at-most-once',
      detail: [
        '처리한 뒤에 커밋하면 at-least-once로 동작합니다. 반대로 poll() 호출 후 바로 커밋하면, 처리 도중 멈췄을 때 남은 레코드는 다시 오지 않아 최대 한 번만 처리되는 at-most-once가 됩니다.',
      ],
      code: 'ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));\nconsumer.commitSync();',
      enter: enter({ c1: manual }, ['recs-c1', 'c1-b1', 'b1-offs']),
      events: [
        ev('1', 'recs', 'c1', 'message', 'poll()', 'poll()이 레코드를 반환한다', { recs: { status: 'active', items: records('default', 'default', 'default', ['레코드', '레코드', '레코드']) } }),
        ev('2', 'c1', 'b1', 'request', 'commitSync()', 'C1이 처리하기 전에 position을 커밋한다', { b1: { status: 'active' }, offs: { items: [chip('k2', 'logs-2: position', 'new')] } }),
        ev('3', 'c1', 'c1', 'error', '멈춤', 'C1이 처리 도중 멈추면 남은 레코드는 다시 오지 않는다', { c1: { status: 'error' }, recs: { items: records('committed', 'expired', 'expired', ['처리 완료', '다시 안 옴', '다시 안 옴']) } }),
      ],
    },
    {
      id: 's8',
      title: 'commitAsync()는 기다리지 않고 재시도하지 않는다',
      detail: [
        'non-blocking 방식으로 position을 커밋합니다. 호출된 순서대로 요청과 콜백이 처리되고, 에러는 callback으로 exception을 던지며 callback이 없으면 버려집니다. 재시도를 허용하면 커밋 순서가 꼬인 채로 덮어쓰일 수 있습니다.',
      ],
      code: 'consumer.commitAsync((offsets, exception) -> {\n   if (exception != null) {\n       log.error("commit failed", exception);\n   }\n});',
      enter: enter({ c1: { sublabel: 'commitAsync()' } }),
      events: [
        ev('1', 'c1', 'b1', 'request', '요청 ①', 'C1이 커밋 요청을 보내고 바로 다음 poll()로 넘어간다', { c1: { status: 'running' }, b1: { status: 'active' } }),
        ev('2', 'c1', 'b1', 'request', '요청 ②', 'C1이 다음 라운드에서 커밋 요청을 또 보낸다'),
        ev('3', 'b1', 'c1', 'response', '콜백 ①', '먼저 보낸 요청의 콜백이 먼저 돌아온다'),
        ev('4', 'b1', 'c1', 'response', '콜백 ②', '실패한 요청이 있어도 다음 라운드 커밋이 성공하면 이전 실패분까지 commit된다', { offs: { status: 'active' } }),
      ],
    },
    {
      id: 's9',
      title: 'Spring-kafka는 직전 루프의 offsets를 커밋한다',
      detail: [
        '`syncCommits=true`이면 루프 맨 앞에서 `commitSync(offsets, syncCommitTimeout)`으로 직전 루프에 처리한 offsets를 커밋해 at-least-once로 동작합니다. `false`이면 종료할 때도 commitAsync()로 커밋하고, AckMode의 기본값은 `BATCH`입니다.',
      ],
      enter: enter({ c1: { status: 'hidden' }, recs: { status: 'hidden' }, spring: { status: 'running', items: [chip('s', 'syncCommits=true')] } }, ['spring-b1', 'b1-offs']),
      events: [
        ev('1', 'spring', 'b1', 'request', 'commitSync', 'Spring-kafka가 직전 루프에서 처리한 offsets를 먼저 커밋한다', { b1: { status: 'active' } }),
        ev('2', 'spring', 'spring', 'data', 'KafkaListener', 'Spring-kafka가 poll()한 레코드로 KafkaListener를 호출하고 offsets를 채운다', { spring: { status: 'active', items: [chip('s', 'syncCommits=true'), chip('o', 'offsets 채움', 'new')] } }),
        ev('3', 'spring', 'b1', 'request', 'commitAsync', '`syncCommits=false`면 종료 시에도 결과를 기다리지 않고 커밋한다', { spring: { status: 'running', items: [chip('s', 'syncCommits=false', 'warn')] } }),
      ],
      note: '종료 시 commitAsync()가 실패했다면 이미 처리된 일부 레코드부터 중복으로 컨슘하지만, at-least-once는 보장됩니다.',
    },
  ],
  summary: {
    points: [
      '`enable.auto.commit=false`이면 poll()·close()·revoke 어디에서도 auto commit이 없어 개발자가 직접 커밋합니다.',
      'commitSync()는 position을 커밋하고 성공·unrecoverable error·타임아웃 중 하나가 될 때까지 블락하며, 재시도 가능한 에러는 재시도합니다.',
      'finally에서 position을 커밋하면 처리하지 못한 레코드가 유실될 수 있어, commitSync(offsets)로 처리한 만큼만 커밋합니다.',
      '처리한 뒤 커밋하면 at-least-once, poll() 직후 커밋하면 at-most-once입니다.',
      'commitAsync()는 기다리지 않고 재시도하지 않으며, Spring-kafka는 syncCommits와 AckMode로 커밋 시점을 정합니다.',
    ],
  },
}

export default lesson
