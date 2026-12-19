---
title: "카프카 Offset Commit"
tags: ["Kafka","컨슈머","offset commit","__consumer_offsets","Consumer Lag"]
summary: "컨슈머가 Fetch로 레코드를 버퍼에 받아 poll()로 꺼내는 과정과, committed offset과 position의 차이, committed offset이 __consumer_offsets에 저장되는 위치와 형태, 값이 없을 때의 auto.offset.reset 동작, consumer lag와 Offset Fetch까지 정리합니다."
---

이전에 [AsyncKafkaConsumer와 새 리밸런싱 프로토콜](../kafka-async-consumer/)에 대해 작성하였습니다. 앞의 글들에서 컨슈머 그룹과 리밸런싱이 어떻게 진행되는지를 정리했는데, 리밸런싱 뒤에 컨슈머가 파티션의 어디서부터 다시 읽을지는 offset commit이 정합니다. 이번 글에서는 컨슈머가 무엇을 commit하고, commit된 오프셋이 어디에 어떤 형태로 저장되며, 값이 없을 때는 어떻게 동작하는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Fetch와 FetchBuffer, poll()
- Consumer는 무엇을 commit하는가: committed offset과 position
- offset commit이 중요한 이유
- committed offset은 어디에, 누가, 어떤 형태로 저장하는가
- committed offset이 없을 때와 가리키는 레코드가 없을 때
- consumer lag
- Offset Fetch

## 들어가기 전에

이번 글에서 자주 쓰는 용어는 아래와 같습니다. Topic, Partition, Offset은 [카프카의 주요 개념들](../kafka-core-concepts/)에서 다룬 것과 같습니다.

- Topic: 메시지가 분류되어 저장되는 주제 혹은 카테고리
- Partition: topic은 내부적으로 하나 이상의 partition으로 나뉘고, 메시지는 파티션에 저장됩니다.
- Offset: partition 안에 저장된 메시지들의 순서입니다. 0부터 순차적으로 증가하는 숫자(64 bit)입니다.
- Offset Fetch: partition(s)의 몇 번 오프셋부터 읽어야 하는지를 fetch합니다.
- Fetch: partition(s)에 저장된 실제 레코드를 오프셋 기준으로 fetch합니다.
- poll(): 카프카의 consumer API가 제공하는 메서드로, 카프카로부터 받아온 레코드들을 반환합니다.

예제 클러스터는 Broker0, Broker1, Broker2 세 개의 브로커에 `logs` 토픽이 파티션 3개로 놓여 있습니다. logs-0과 logs-2의 리더는 Broker0, logs-1의 리더는 Broker1에 있습니다. analyzer-group이 `logs`를 subscribe하고 있고, C1이 logs-0과 logs-2를, C2가 logs-1을 맡고 있습니다. 이 글의 예제는 모두 이 배치를 기준으로 합니다.

![예제 클러스터 — logs 토픽 파티션 3개와 analyzer-group의 C1, C2](images/01_example-cluster.svg)

## Fetch와 FetchBuffer

consumer가 레코드들을 브로커에서 컨슘할 때는 네트워크 I/O와 처리 효율을 높이기 위해 여러 레코드들을 한 번에 Fetch해서 내부 버퍼(FetchBuffer)에 저장합니다. 한 Fetch 응답에는 여러 파티션들의 레코드들이 담겨 있습니다. Fetch 응답과 관련된 설정은 아래와 같습니다(괄호 안은 기본값).

- `fetch.min.bytes` (1byte): Fetch 응답의 최소 크기
- `fetch.max.wait.ms` (500ms): Fetch 시 최대 응답 대기 시간
- `fetch.max.bytes` (약 50MB): Fetch 응답의 최대 크기
- `max.partition.fetch.bytes` (약 1MB): Fetch 응답의 파티션 단위 최대 크기

![Fetch와 FetchBuffer — 한 번의 Fetch 응답에 logs-0과 logs-2의 레코드가 함께 담겨 버퍼에 쌓인다](images/02_fetch-buffer.svg)

### fetch가 트리거되는 시점

fetch 요청을 보내는 주체는 컨슈머 구현에 따라 다릅니다. 두 컨슈머의 스레드 구조는 [AsyncKafkaConsumer와 새 리밸런싱 프로토콜](../kafka-async-consumer/)의 Thread 비교에서 다뤘습니다.

- ClassicKafkaConsumer: 애플리케이션 스레드가 `poll()` 메서드를 호출할 때 내부적으로 Java NIO Selector(I/O multiplexing)를 통해 fetch 요청을 보냅니다.
- AsyncKafkaConsumer: 백그라운드 스레드가 비동기로 Java NIO Selector(I/O multiplexing)를 통해 fetch 요청을 보냅니다.

![fetch가 트리거되는 시점 — Classic은 poll()을 부른 애플리케이션 스레드가, Async는 백그라운드 스레드가 보낸다](images/03_fetch-trigger.svg)

## poll()과 FetchBuffer

`poll()`을 호출해도 FetchBuffer의 모든 레코드들을 항상 한 번에 다 반환하지는 않습니다. 설정된 값에 따라 버퍼된 레코드들 중 일부만 반환합니다.

- `max.poll.records` (500): 한 번의 `poll()` 호출 때 반환되는 최대 레코드 수

한 번에 너무 많은 레코드를 반환하면 `max.poll.interval.ms` 시간 안에 처리하지 못해서, 컨슈머에 문제가 생겼다고 오판할 수 있기 때문입니다.

![poll()과 FetchBuffer — 버퍼에 쌓인 레코드 중 max.poll.records만큼만 꺼내 반환한다](images/04_poll-max-records.svg)

### 처리 시간이 max.poll.interval.ms보다 길면 무엇을 먼저 조정할까

`max.poll.interval.ms` 시간보다 처리 시간이 더 오래 걸릴 때, 실무에서는 `max.poll.records`를 먼저 조정하길 권장합니다. `max.poll.interval.ms`는 비즈니스 로직을 수행하던 컨슈머에 문제가 생겼는지를 감지하는 용도로 사용되기 때문입니다.

- 너무 짧으면 장애가 아닌데 장애로 오판합니다.
- 너무 길면 장애를 늦게 감지합니다.

![무엇을 먼저 조정할까 — max.poll.records를 줄여 한 번에 처리할 양을 줄이고, max.poll.interval.ms는 감지 용도로 둔다](images/05_tune-order.svg)

## Consumer는 무엇을 commit하는가?

commit은 토픽-파티션 단위로 consumer가 어느 offset까지 안전하게 처리했는지를 기록하는 행위입니다. 기본적으로 카프카 내부에 기록합니다.

- committed offset: `poll()`을 통해 반환된 레코드들 중 가장 큰 offset + 1 값을 commit하며, 이때 commit된 오프셋을 committed offset이라고 부릅니다.
  - 즉, 다음에 이어서 컨슘해야 할 오프셋 위치를 커밋하는 것입니다.
  - committed position이라고도 부릅니다.
  - cumulative commit 방식이라 committed offset 이전의 모든 레코드들은 안전하게 처리됐다고 볼 수 있습니다.
- position: `poll()`을 통해 반환된 레코드들 중 가장 큰 offset + 1입니다.
  - 컨슈머 내부(in-memory)에서 사용되는 변수이며 `poll()` 호출 시 갱신됩니다.
  - Fetch 요청을 보낼 때 현재 position 값을 전달해서 해당 위치부터 컨슘합니다.
  - 그래서 컨슈머는 커밋을 하지 않아도 이어서 컨슘이 가능합니다(살아 있고 리밸런싱이 없다면).

![committed offset과 position — 카프카에 기록되는 값과 컨슈머 메모리에만 있는 값](images/06_committed-vs-position.svg)

### 예제 1

컨슈머 C1이 직전 `poll()` 호출로 logs-0은 offset 0~2까지의 레코드들을 받아서 처리하고, logs-2는 offset 0~1까지의 레코드들을 받아서 처리했다면 각 파티션에 대해 커밋되는 오프셋은 아래와 같습니다.

- logs-0: 3
- logs-2: 2

![예제 1 — logs-0은 가장 큰 offset 2에 1을 더한 3, logs-2는 1에 1을 더한 2를 커밋한다](images/07_example1.svg)

커밋은 토픽-파티션 단위라 C1이 두 파티션을 맡고 있으면 오프셋도 파티션마다 따로 커밋됩니다.

### 예제 2

ClassicKafkaConsumer 기준으로, C2의 logs-1 파티션에 대해 committed offset과 position이 어떻게 바뀌는지 따라가 보겠습니다. `[0, 1]`은 offset 0부터 1까지의 레코드를, `[2, 2]`는 offset 2 레코드 하나를 받았다는 뜻입니다.

| | 초기값 | poll() [0, 1] | 컨슈머 로직 | commit | poll() [2, 2] | 컨슈머 로직 | commit |
|---|---|---|---|---|---|---|---|
| committed offset | - | - | - | 2 | 2 | 2 | 3 |
| position | 0 | 2 | 2 | 2 | 3 | 3 | 3 |

![예제 2 — poll()에서 position이 먼저 바뀌고, commit에서 committed offset이 따라온다](images/08_example2-timeline.svg)

position은 `poll()` 때마다 바로 바뀌고, committed offset은 commit 시점에만 바뀝니다. 컨슈머 로직을 수행하는 동안에는 position이 committed offset보다 앞서 있습니다.

## offset commit은 왜 중요한가?

컨슈머 그룹에서 리밸런싱 후 파티션의 레코드를 어디서부터 이어서 읽어 와야 하는지를 결정하는 것이 committed offset이기 때문입니다. 리밸런싱은 무중단 배포, 장애, 파티션 추가 등 다양한 상황에서 발생합니다.

### 예제 3

현재 logs-1의 committed offset이 100이고, C2는 logs-1의 오프셋 100~200에 해당하는 레코드들을 처리하고 있었습니다. C2는 100~150까지는 처리했고 151번째 레코드를 처리하던 중 장애를 맞았습니다. 이때 리밸런싱이 발생해서 C2에 할당됐던 logs-1이 C1에게 할당되면, C1은 logs-1의 몇 번 offset부터 다시 컨슘해야 할까요?

정답은 100입니다.

![예제 3 — C2가 150까지 처리했어도 커밋하지 못했다면 C1은 committed offset인 100부터 다시 읽는다](images/09_example3-rebalance.svg)

C2의 position은 메모리에만 있었기 때문에 C2가 장애를 맞으면서 함께 사라집니다. C1이 알 수 있는 것은 카프카에 기록된 committed offset 100뿐이라, 이미 처리된 100~150의 레코드도 C1이 다시 컨슘하게 됩니다.

## committed offset은 어디에 저장되는가?

committed offset은 카프카 내부의 `__consumer_offsets` 토픽의 특정 파티션에 저장됩니다. 동일한 컨슈머 그룹은 동일한 파티션에 committed offset이 기록됩니다.

- 파티션은 `Math.abs(groupId.hashCode()) % offsets.topic.num.partitions`(50)로 계산합니다.
- 이렇게 계산된 파티션의 리더 레플리카가 있는 브로커는 해당 그룹의 group coordinator가 됩니다.

그래서 컨슈머 그룹마다 담당 group coordinator(broker)가 존재합니다.

### 예제 4

`offsets.topic.num.partitions` = 50, `analyzer-group.hashCode()` = 201일 때, analyzer-group의 committed offset이 저장되는 파티션과 analyzer-group의 group coordinator는 아래와 같습니다.

- committed offset이 저장되는 파티션: 1
- group coordinator: Broker1

![예제 4 — 201 % 50 = 1이라 __consumer_offsets-1에 저장되고, 그 리더가 있는 Broker1이 group coordinator가 된다](images/10_offsets-partition.svg)

예제 클러스터에서 `__consumer_offsets-1`의 리더는 Broker1에 있고 Broker0과 Broker2에는 팔로워가 있습니다. 그래서 analyzer-group의 commit은 모두 Broker1이 받아 처리합니다.

## committed offset은 누가 어떻게 저장하는가?

committed offset은 group coordinator가 저장합니다.

1. consumer가 group coordinator에게 offset commit 요청을 보냅니다.
2. coordinator는 `__consumer_offsets` 토픽의 특정 파티션에 기록합니다.
3. 이때 모든 ISR(in-sync replicas)에 다 복제된 후에 응답을 내려줍니다.

![offset commit 요청 — coordinator가 __consumer_offsets-1에 기록하고 ISR에 모두 복제된 뒤 응답한다](images/11_commit-request.svg)

관련 브로커 설정은 아래와 같습니다.

- `offsets.commit.required.acks` (-1, deprecated 3.8.0, removed 4.0.0, KIP-1041): offset commit 요청이 처리됐다고 판단하기 위해 필요한 acks 수
- `offsets.commit.timeout.ms` (5 secs): offset commit 요청이 처리되기까지 기다릴 최대 시간
- `offsets.topic.replication.factor` (3): `__consumer_offsets`의 replication factor

## committed offset은 어떤 형태로 저장되는가?

아래 정보를 레코드로 `__consumer_offsets` 토픽에 저장합니다.

| Key | Value |
|---|---|
| version: key 스키마 버전 | version: Value 스키마 버전 |
| group: 컨슈머 그룹 식별자(`group.id`) | offset: committed offset |
| topic: 대상 토픽 이름 | leaderEpoch: 레코드 컨슘 시점의 파티션 Leader Epoch 번호 |
| partition: 대상 파티션 번호 | metadata: 커밋 때 임의 전달 데이터 |
| | commitTimestamp: 커밋 시점 |

`__consumer_offsets`는 로그 컴팩션(Log compaction)으로 관리됩니다. key에 group, topic, partition이 들어가므로 같은 그룹의 같은 파티션에 대한 커밋은 같은 key가 되고, 그중 가장 마지막에 커밋된 최신 레코드 1개만 남기고 과거 레코드는 정리합니다.

![레코드 형태와 로그 컴팩션 — 같은 key의 레코드는 마지막에 커밋된 1개만 남는다](images/12_record-compaction.svg)

## committed offset이 없을 땐 어떻게 동작하나?

committed offset이 없을 수 있는 경우는 아래와 같습니다.

1. 컨슈머 그룹이 최초로 consume을 시작했을 때(또는 파티션이 추가됐을 때)
2. 오프셋 보관 기간이 지나 카프카에서 committed offset이 삭제된 경우
   - 관련 브로커 설정: `offsets.retention.minutes` (7days)
   - 보관 기간을 세기 시작하는 시점은 아래와 같습니다.
     - 컨슈머 그룹이 더 이상 토픽을 구독하지 않을 때(마지막 커밋 기준)
     - 컨슈머 그룹이 비게 됐을 때(empty된 시점 기준, KIP-211)

committed offset이 없으면 컨슈머는 `auto.offset.reset` (latest)에 따라 동작합니다.

| auto.offset.reset 값 | 설명 |
|---|---|
| earliest | 해당 파티션에 남아 있는 가장 오래된 오프셋으로 리셋 |
| latest | 해당 파티션에 남아 있는 가장 최근의 오프셋 + 1로 리셋 |
| none | 예외(NoOffsetForPartitionException)를 던져 컨슈머를 실패 유도 |
| by_duration | 현재 시각 기준 지정된 시간 이전의 오프셋으로 리셋 (KIP-1106, from v4.0.0, e.g. P1DT12H) |

![auto.offset.reset — committed offset이 없을 때 값마다 어디서부터 읽기 시작하는지](images/13_auto-offset-reset.svg)

기본값인 latest는 파티션의 가장 최근 오프셋 + 1부터 읽기 때문에, 그룹이 처음 시작하기 전에 쌓여 있던 레코드는 읽지 않습니다.

## committed offset이 가리키는 레코드가 없으면?

committed offset이 가리키는 레코드가 없을 수 있는 경우(offset out-of-range)는 아래와 같습니다. 둘 다 컨슈머 그룹이 중단된 상황입니다.

1. 오프셋 보관 기간보다 레코드 보관 기간이 짧을 때
2. 파티션 로그에 너무 많이 쌓여서 오래된 레코드가 삭제됐을 때
   - 프로듀서는 계속 레코드를 생산하는데 컨슈머 그룹이 중단 상태라면, committed offset이 가리키는 레코드도 삭제될 수 있습니다.

레코드 보관 관련 설정은 아래와 같습니다. 토픽 단위로 설정하고 파티션 단위로 적용됩니다.

| 브로커 설정 | 토픽별 오버라이드 설정 | 설명 |
|---|---|---|
| `log.retention.ms` (null), `log.retention.minutes` (null), `log.retention.hours` (7D) | `retention.ms` | 레코드 보관 기간 |
| `log.retention.bytes` (-1) | `retention.bytes` | 파티션 로그 최대 크기 |

committed offset이 가리키는 레코드가 없을 때도 `auto.offset.reset` (latest)에 따라 동작합니다.

![offset out-of-range — 그룹이 멈춘 사이 오래된 레코드가 지워져 committed offset이 가리키는 자리가 사라진다](images/14_out-of-range.svg)

## consumer lag

consumer lag는 컨슈머가 아직 따라가지 못하고 밀려 있는 메시지 수입니다.

- Lag = LEO(log end offset) − committed offset
- 카프카 측에는 last committed offset과 LEO가, 컨슈머 측에는 current position이 있습니다.

![consumer lag — logs-0에서 LEO와 last committed offset 사이가 lag이다](images/15_consumer-lag.svg)

강의에서 든 logs-0 예시에서는 last committed offset이 3, current position이 8, LEO가 14입니다. lag는 카프카 측 값인 LEO와 committed offset으로 계산하므로 14 − 3 = 11입니다.

### consumer lag 모니터링이 중요한 이유

lag 값이 움직이는 모양으로 컨슈머 상태를 알 수 있습니다.

- Lag 값이 0에 근접: 컨슈머가 신속하게 잘 처리하고 있는 건강한 상태입니다.
- Lag 값이 일정 수준에서 등락을 반복: 트래픽이 몰린 상황이지만 컨슈머가 제 몫을 어느 정도 해 주고 있어서 조금 더 지켜볼 만한 상황입니다.
- Lag가 계속 증가: Producer의 생산 속도를 Consumer의 처리 속도가 따라잡지 못하는 위험한 상황입니다.

lag가 계속 증가하는 상황에서는 아래 방법으로 해결합니다.

- 컨슈머 수를 늘립니다.
- 파티션 수를 늘립니다.
- 처리 로직 자체를 개선해서 처리 시간을 단축합니다.
- 잦은 리밸런싱이 발생하고 있는 것은 아닌지 점검하고 개선합니다.
- 컨슈머와 카프카 클러스터 사이의 네트워크 통신을 점검하고 개선합니다.

## Offset Fetch

컨슈머는 파티션을 새로 할당받은 뒤 처음 한 번만 committed offset을 읽어 옵니다. [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)의 SyncGroup 응답 처리 2단계(OffsetFetch)가 이 요청입니다.

- consumer는 파티션을 새로 할당받은 후 처음 컨슘할 때만 offset fetch 요청을 group coordinator로 전송합니다.
- coordinator로부터 응답을 받으면 offset 정보를 내부적으로 position에 저장합니다.
- 이후에는 coordinator로 offset fetch 요청 없이 position 값을 사용하여 레코드를 Fetch합니다.

![Offset Fetch — 새로 할당받은 뒤 한 번만 coordinator에 묻고, 이후에는 position으로 리더에서 Fetch한다](images/16_offset-fetch.svg)

예제 3에서 C1이 logs-1을 새로 할당받은 경우를 보면, C1은 group coordinator인 Broker1에 offset fetch를 한 번 보내 committed offset 100을 받고, 이 값을 position에 넣습니다. 그 뒤로는 position만 가지고 logs-1의 리더(Broker1)에 Fetch를 보내며 `poll()`마다 position을 갱신합니다. 예제 클러스터에서는 coordinator와 logs-1의 리더가 모두 Broker1이지만, 두 요청은 각각 coordinator와 파티션 리더에게 가는 것입니다.

오늘은 컨슈머가 Fetch로 레코드를 버퍼에 받아 `poll()`로 꺼내는 과정과, committed offset과 position의 차이, committed offset이 `__consumer_offsets`에 저장되는 위치와 형태, 값이 없거나 가리키는 레코드가 없을 때의 `auto.offset.reset` 동작, consumer lag와 Offset Fetch에 대해 정리하였습니다. position만으로도 컨슈머는 계속 읽어 나갈 수 있지만 리밸런싱이 일어나는 순간에는 committed offset만 남기 때문에, 언제 commit하는지가 중복 처리와 바로 이어진다는 점을 기억해 두어야 할 것 같습니다.

다음 글에서는 컨슈머가 언제 commit하는지, auto commit에 대해 정리하겠습니다.

참고 영상: [Kafka 11부: 컨슈머의 offset commit 왜 중요한가? (feat. fetch, offset lag)](https://youtube.com/live/PP25nlx9WrU?feature=share)
