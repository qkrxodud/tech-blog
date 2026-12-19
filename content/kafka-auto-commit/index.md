---
title: "카프카 Auto Commit"
tags: ["Kafka","컨슈머","offset commit","Auto Commit","at-least-once"]
summary: "enable.auto.commit=true일 때 poll() 안에서 AutoCommit이 언제 어떤 position을 커밋하는지 예제 라운드로 따라가고, at-least-once가 보장되는 조건과 비동기 처리·close()에서 보장이 깨지는 경우, 실 서비스에서 권장하지 않는 이유를 정리합니다."
---

이전에 [카프카 Offset Commit](../kafka-offset-commit/)에 대해 작성하였습니다. 그 글에서는 컨슈머가 이어서 컨슘해야 할 오프셋을 기록하는 commit과 이를 처리하는 group coordinator를 정리했는데, 이번 글에서는 `enable.auto.commit=true`일 때 commit이 실제로 언제, 어떤 값으로 일어나는지 `poll()`의 내부 흐름을 따라가며 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 컨슈머가 commit하는 두 가지 방식
- 자동 커밋 설정
- `poll()` 내부 흐름
- 예제로 따라가는 자동 커밋: 네 번의 `poll()`과 C1의 장애
- 자동 커밋과 at-least-once
- at-least-once 보장이 깨지는 두 가지 경우
- 실 서비스에서 auto commit을 권장하지 않는 이유

## 들어가기 전에

앞의 글에서 정리한 내용 중 이번 글에 필요한 것만 짚으면 아래와 같습니다.

- committed offset은 이어서 컨슘해야 할 오프셋을 가리키고, 그 이전의 레코드들은 모두 안전하게 컨슘됐다고 판단합니다. 파티션 단위로 카프카 내부 토픽인 `__consumer_offsets`에 기록되며, 리밸런싱 뒤 새로 할당받은 파티션을 이어서 컨슘하기 위해 사용합니다.
- group coordinator는 컨슈머의 offset fetch와 offset commit 요청을 처리합니다.
- Fetch는 레코드를 오프셋 기준으로 컨슘하여 내부 FetchBuffer에 저장하고, `poll()`은 FetchBuffer에 있는 레코드들 중 일부를 반환합니다.

## 컨슈머는 언제 commit하나

컨슈머가 commit하는 방식은 `enable.auto.commit` 설정에 따라 나뉩니다.

- `enable.auto.commit=true`: 자동 커밋입니다. 이번 글에서 다루는 방식입니다.
- `enable.auto.commit=false`: 아래 메서드를 직접 호출해서 commit합니다.
  - `commitSync()`
    - `commitSync(Duration timeout)`
    - `commitSync(Map<TopicPartition, OffsetAndMetadata> offsets)`
    - `commitSync(Map<TopicPartition, OffsetAndMetadata> offsets, Duration timeout)`
  - `commitAsync()`
    - `commitAsync(OffsetCommitCallback callback)`
    - `commitAsync(Map<TopicPartition, OffsetAndMetadata> offsets, OffsetCommitCallback callback)`

![컨슈머의 commit 방식 — enable.auto.commit 설정으로 자동 커밋과 직접 호출이 나뉜다](images/01_commit-modes.svg)

오른쪽의 `commitSync()`, `commitAsync()` 계열은 다음 글에서 정리하고, 이번 글에서는 왼쪽의 자동 커밋만 다룹니다.

## 자동 커밋 설정

자동 커밋은 컨슈머 설정에서 `ENABLE_AUTO_COMMIT_CONFIG`를 `true`로 지정하면 동작합니다. 이번 글의 예제는 아래 코드를 기준으로 합니다.

```java
Map<String, Object> props = Map.of(
    ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, true,
    ConsumerConfig.GROUP_ID_CONFIG, "analyzer-group",
    ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest",
    ...
);

KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);

try {
    consumer.subscribe(List.of("logs"));

    while (true) {
        ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
        for (ConsumerRecord<String, String> r : rs) {
            ... // 컨슈머 로직 수행
        }
    }
} finally {
    consumer.close();
}
```

Spring Kafka에서는 `@KafkaListener`로 같은 컨슈머를 아래와 같이 작성할 수 있습니다.

```java
@KafkaListener(topics = "logs", groupId = "analyzer-group")
public void listen(ConsumerRecord<String, String> record) {
    ... // 컨슈머 로직 수행
}
```

두 코드 모두 commit을 호출하는 부분이 없습니다. 자동 커밋은 개발자가 챙기지 않아도 `poll()` 호출과 연동되어 내부적으로 자동으로 커밋하기 때문입니다. 그래서 자동 커밋이 언제 어떤 값을 커밋하는지 알려면, `poll()`을 호출했을 때 내부에서 어떤 일이 일어나는지부터 봐야 합니다.

## poll() 내부 흐름

`poll()`의 내부는 실제로는 더 복잡하지만, 이해하기 쉽게 대략적인 흐름으로 정리하면 아래와 같습니다.

1. Group join/rebalance 처리: 이때 파티션을 할당받습니다. revoke 시에는 모든 파티션을 AutoCommit합니다.
2. AutoCommit: 일정 간격 이상이 지났으면 직전 poll까지 반환된 position을 커밋합니다. 최초에는 생략합니다.
3. 파티션별 position 정보가 있는지 확인합니다. 없는 파티션이 있다면 아래 순서로 채웁니다.
   - 3.1 OffsetFetch: coordinator에 committed offset을 요청하고 position을 갱신합니다.
   - 3.2 ListOffsets(committed offset이 없을 때): 각 브로커에 offset을 요청하고 position을 갱신합니다.
4. Fetch from FetchBuffer: 버퍼에 레코드가 있다면 반환할 레코드를 확보하고, 마지막 반환 레코드 + 1로 position을 갱신합니다.
5. Fetch(offset=position): 버퍼에 없다면 파티션별로 레코드를 요청해 FetchBuffer에 저장합니다.
6. Fetch from FetchBuffer: 반환할 레코드를 확보하고, 마지막 반환 레코드 + 1로 position을 갱신합니다. 여전히 버퍼에 레코드가 없다면 타임아웃 전까지 다시 1번부터 반복합니다.
7. Fetch(offset=position): 다음 라운드에 대비해 fetch를 미리 전송합니다. 미리 받은 레코드는 다음 `poll()`의 4번에서 꺼냅니다.
8. poll() 종료: 확보한 레코드를 반환합니다.

![poll() 내부 흐름 — AutoCommit이 position 갱신보다 먼저 일어난다](images/02_poll-internal-flow.svg)

위 흐름은 ClassicKafkaConsumer 기준이지만, AsyncKafkaConsumer도 네트워크 통신을 백그라운드에서 할 뿐 동작 흐름 자체는 거의 유사합니다. 여기서 눈여겨볼 점은 2번 AutoCommit이 4번, 6번의 position 갱신보다 앞에 있다는 것입니다. 아래 예제에서 이 순서가 어떤 값으로 이어지는지 확인해 보겠습니다.

## 예제: C1이 poll()을 호출했을 때

예제는 아래 상황에서 시작합니다.

- 브로커 세 개(Broker0, Broker1, Broker2)에 `logs` 토픽의 파티션 세 개가 있습니다. `logs-0`과 `logs-2`의 Leader는 Broker0, `logs-1`의 Leader는 Broker1입니다.
- `analyzer-group`의 group coordinator는 Broker1입니다.
- 컨슈머 그룹 `analyzer-group`의 C1과 C2가 `logs`를 구독하고 있고, C1은 `logs-0`과 `logs-2`를, C2는 `logs-1`을 할당받습니다.
- `max.poll.records`는 500, `auto.commit.interval.ms`는 5초이고, 매 라운드의 컨슈머 로직은 3초가 걸립니다.

![예제 클러스터 — C1이 logs-0과 logs-2를 맡고, coordinator는 Broker1이다](images/03_example-cluster.svg)

C1이 맡은 두 파티션의 Leader가 모두 Broker0에 있다는 점이 뒤에서 Fetch 요청을 보낼지 판단할 때 다시 나옵니다. 이후로는 C1 하나만 따라갑니다.

### 첫 번째 poll(): position 정하기

1번에서 파티션을 할당받고, 2번 AutoCommit은 최초라 커밋할 것이 없어 생략합니다. 3번에서 position 상태를 확인하는데, 초기라 position 자체가 없습니다.

그래서 3.1 OffsetFetch로 coordinator인 Broker1에 committed offset을 요청하지만, 아직 커밋한 적이 없어 No committed offset 응답을 받습니다. committed offset이 없으니 3.2 ListOffsets로 오프셋을 리셋합니다. 예제 코드의 `AUTO_OFFSET_RESET_CONFIG`는 `"earliest"`이고, 두 파티션의 Leader인 Broker0에서 `logs-0 : 0`, `logs-2 : 0`을 받아 position에 저장합니다.

![첫 번째 poll()의 3단계 — committed offset이 없어 ListOffsets로 position을 0으로 정한다](images/04_first-poll-offset-reset.svg)

### 첫 번째 poll(): Fetch와 레코드 반환

4번에서 FetchBuffer를 확인하지만 지금은 빈 상태입니다. 그래서 5번에서 position을 기준으로 `fetch(0)`, `fetch(0)`을 보냅니다. 응답으로 `logs-0`은 [0, 999], `logs-2`는 [0, 498]이 와서 FetchBuffer에 저장됩니다.

Fetch 응답의 크기와 대기 시간을 정하는 설정은 [카프카 Offset Commit](../kafka-offset-commit/)의 Fetch와 FetchBuffer에서 정리하였습니다.

6번에서는 FetchBuffer에서 `max.poll.records`(500)만큼 읽습니다. 버퍼 앞쪽에 있는 `logs-0`의 0~499를 확보하고, `logs-0`의 position을 500으로 갱신합니다.

7번에서는 다음 라운드에 대비해 fetch를 미리 보내야 하지만, C1이 fetch할 브로커는 Broker0뿐인데 Broker0에서 읽어 온 레코드가 아직 FetchBuffer에 있기 때문에 Fetch 요청을 보내지 않습니다. 8번에서 확보한 레코드(`logs-0`, 0~499)를 반환하고 `poll()`이 끝납니다. 이번 라운드에서는 `logs-0` 레코드들만 3초 동안 처리합니다.

![첫 번째 poll()의 4~8단계 — fetch(0) 응답을 FetchBuffer에 담고 500개를 꺼낸다](images/05_first-poll-fetch.svg)

position은 레코드를 FetchBuffer에서 꺼내는 6번에서 바뀌고, Fetch 응답이 도착한 것만으로는 움직이지 않습니다.

### 두 번째 poll(): 아직 5초가 지나지 않음

다음 라운드 `poll()`을 호출하면 1번에서는 따로 할 것이 없습니다. 2번 AutoCommit은 `auto.commit.interval.ms`(5초)를 지나지 않아서 하지 않고, 3번 position 상태도 이상이 없습니다.

4번에서 FetchBuffer에 남은 레코드 중 `max.poll.records`(500)만큼인 `logs-0`의 500~999를 읽고, `logs-0`의 position을 1000으로 갱신합니다. 7번에서는 Broker0에서 읽어 온 `logs-2` 레코드가 아직 버퍼에 남아 있어 Fetch 요청을 보내지 않고, 8번에서 `logs-0`의 500~999를 반환합니다. 이번 라운드에서도 `logs-0` 레코드들만 3초 동안 처리합니다.

![두 번째 poll() — AutoCommit을 건너뛰고 버퍼에 남은 logs-0 500~999를 반환한다](images/06_second-poll.svg)

이 시점까지 C1은 `logs-0`의 0~999를 처리했지만, coordinator에는 아직 committed offset이 하나도 없습니다.

### 세 번째 poll(): AutoCommit

세 번째 `poll()`에서는 2번 AutoCommit이 동작합니다. C1은 `logs-0:1000`, `logs-2:0`을 OffsetCommit으로 coordinator에 커밋합니다. 직전 poll까지 반환된 position을 커밋하는 것이라, `logs-0`은 두 번째 `poll()`까지 반환한 999 다음인 1000이고, 아직 반환한 적이 없는 `logs-2`는 0입니다. 이제 coordinator에는 `logs-0` committed offset 1000, `logs-2` committed offset 0이 남습니다.

3번은 이상이 없고, 4번에서 FetchBuffer에 남은 `logs-2`의 0~498을 읽어 position을 499로 갱신합니다. 읽은 레코드가 499개로 `max.poll.records`(500)보다 적어(499 < 500) 더 컨슘할 것이 없음을 확인합니다.

7번에서는 버퍼에 더 이상 읽을 레코드가 없으므로 `fetch(1000)`, `fetch(499)`를 미리 보냅니다. 응답을 기다리지 않는 Non-blocking I/O multiplexing입니다.

8번에서 `logs-2`의 0~498을 반환하고, 이번 라운드에서는 `logs-2` 레코드들만 3초 동안 처리합니다. 그동안 미리 보낸 fetch의 응답이 도착하는데, Heartbeat thread나 background thread에서 fetch 응답을 비동기로 처리할 수 있습니다. 응답으로 `fetch(1000)`에는 [1000, 1401], `fetch(499)`에는 [499, 1001]이 와서 FetchBuffer에 저장됩니다.

![세 번째 poll() — AutoCommit으로 1000·0을 커밋한 뒤 logs-2를 꺼내고 fetch를 미리 보낸다](images/07_third-poll-autocommit.svg)

AutoCommit이 FetchBuffer에서 레코드를 꺼내기 전에 일어나기 때문에, 이번 `poll()`이 반환하는 `logs-2` 0~498은 이번 커밋 값에 들어가지 않습니다.

### 네 번째 poll(): position과 committed offset의 차이

네 번째 `poll()`에서도 1번은 할 것이 없고, 2번 AutoCommit은 `auto.commit.interval.ms`(5초)를 지나지 않아 하지 않습니다. 만약 5초를 지났다면, 직전 poll까지 반환된 position인 `logs-0:1000`, `logs-2:499`가 커밋되었을 것입니다.

4번에서는 FetchBuffer에서 500개를 읽어 `logs-0`의 1000~1401(402개)과 `logs-2`의 499~596(98개)을 확보하고, position을 각각 1402, 597로 갱신합니다. 8번에서 이 레코드들을 반환하고, 이번 라운드는 `logs-0`, `logs-2` 레코드들을 모두 3초 동안 처리합니다.

![네 번째 poll() — position은 1402·597로 나아갔지만 committed offset은 1000·0에 머문다](images/08_fourth-poll.svg)

이 라운드가 끝난 시점에 C1의 position은 `logs-0` 1402, `logs-2` 597이지만, coordinator에 남은 committed offset은 여전히 1000과 0입니다. 네 번의 `poll()`을 한 장에 모으면 아래와 같습니다.

![네 번의 poll() 정리 — AutoCommit은 세 번째 poll()에서 한 번 일어났다](images/09_rounds-summary.svg)

### C1이 죽는다면

다음 라운드 `poll()`을 호출하는 순간 C1이 죽어서 모든 파티션이 C2에게 리밸런싱됐다고 해 보겠습니다. C2는 새로 할당받은 파티션의 position이 없으므로 3.1 OffsetFetch로 committed offset을 받아 이어서 컨슘합니다. coordinator에 남은 값은 `logs-0` 1000, `logs-2` 0이므로, C2는 `logs-0`을 1000번부터, `logs-2`를 0번부터 컨슘합니다.

C1은 이미 `logs-0`의 1000~1401과 `logs-2`의 0~596을 처리했기 때문에, 이 레코드들은 C2에서 한 번 더 처리됩니다. 빠지는 레코드는 없지만 중복 처리가 생깁니다.

![C1이 죽으면 — C2는 committed offset 1000·0부터 다시 컨슘한다](images/10_c1-dies.svg)

## 자동 커밋과 at-least-once

AutoCommit은 `poll()` 호출 이벤트가 트리거하고, AutoCommit 요청을 만든 후에 FetchBuffer에서 fetch하며 position을 갱신합니다. 즉, AutoCommit은 직전 poll까지 반환된 position을 commit합니다. 그러므로 `poll()`이 반환한 레코드들을 호출 스레드에서 동기적으로 처리한다면, 임의의 레코드가 처리되지 않고 커밋될 일은 없습니다. 다만 예외 케이스가 있으며, 아래에서 설명합니다.

반면 앞의 예제처럼 컨슈머에 문제가 생겼을 때 중복 처리될 가능성은 있습니다. 이를 at-least-once라고 부르며, 최소 한 번은 반드시 컨슘한다는 뜻입니다. ClassicKafkaConsumer와 AsyncKafkaConsumer 모두 공통적으로 이 특징을 따릅니다.

![자동 커밋과 at-least-once — 커밋되는 값은 이미 처리가 끝난 레코드까지다](images/11_at-least-once.svg)

예제에서도 세 번째 `poll()`이 `logs-0:1000`을 커밋할 때, `logs-0`의 500~999는 두 번째 라운드에서 호출 스레드가 이미 처리를 끝낸 뒤였습니다.

## at-least-once 보장 실패 1: 컨슈머 로직을 비동기로 수행

아래 코드는 컨슈머 로직을 개별 스레드에서 비동기로 수행합니다.

```java
try {
    consumer.subscribe(List.of("logs"));

    while (true) {
        ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
        for (ConsumerRecord<String, String> r : rs) {
            executor.submit(() -> { ... }) // 컨슈머 로직을 개별 스레드에서 비동기 수행
        }
    }
} finally {
    consumer.close();
}
```

이렇게 하면 이번 라운드에 대한 컨슈머 로직이 아직 처리 중인데 다음 라운드 `poll()`이 호출됩니다. 다음 `poll()`의 AutoCommit은 직전 poll까지 반환된 position을 커밋하므로, 아직 처리 중인 레코드까지 커밋됩니다. 오토 커밋된 후 컨슈머가 죽는다면 그 레코드들은 처리되지 못한 채 다시 컨슘되지 않고, at-least-once가 보장되지 않습니다.

![실패 1 — 로직을 개별 스레드에 넘기면 처리가 끝나기 전에 커밋된다](images/12_async-executor.svg)

## at-least-once 보장 실패 2: close() 호출

`enable.auto.commit=true`일 때 `close()`를 호출하면 현재 position을 기준으로 AutoCommit 요청을 보냅니다. 예제 코드의 `finally` 블록이 그 자리입니다.

```java
try {
    consumer.subscribe(List.of("logs"));

    while (true) {
        ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
        for (ConsumerRecord<String, String> r : rs) {
            ... // 컨슈머 로직을 수행
        }
    }
} finally {
    consumer.close();
}
```

`poll()`이 반환한 레코드들을 다 처리하기 전에 `close()`가 호출된다면, 처리하지 못한 레코드까지 포함한 position이 커밋됩니다. 이 경우에도 at-least-once가 보장되지 않습니다.

Spring Kafka에서는 `enable.auto.commit=true`일 때 `spring.kafka.listener.immediate-stop=true`이면 동일한 문제가 발생합니다.

![실패 2 — 처리 중에 close()가 호출되면 현재 position이 커밋된다](images/13_close-commit.svg)

예를 들어 앞 예제의 네 번째 `poll()`이 반환한 레코드를 처리하는 도중에 `close()`가 호출되면, 커밋되는 값은 직전 poll까지가 아니라 현재 position인 `logs-0:1402`, `logs-2:597`입니다.

## 실 서비스에서는 auto commit 비권장

이런 이유로 실 서비스에서는 auto commit을 권장하지 않습니다. 주요 이유는 아래와 같습니다.

- 디테일한 커밋 컨트롤이 어렵습니다.
- 커밋 실패에 대한 자체적인 대응이 불가능합니다.
- 앞의 두 경우처럼 처리되지 못하고 유실될 수 있는 경우가 존재합니다.

카프카 클라이언트로 제공되는 기본 컨슈머는 `enable.auto.commit=true`가 디폴트 값이지만, Spring Kafka를 사용하면 Spring Kafka v2.3부터 `enable.auto.commit=false`로 지정해서 실행시킵니다.

오늘은 `enable.auto.commit=true`일 때 `poll()` 안에서 AutoCommit이 언제 어떤 값을 커밋하는지 예제의 네 라운드를 따라가 보고, 자동 커밋이 at-least-once를 보장하는 조건과 비동기 처리, `close()`에서 그 보장이 깨지는 경우에 대해 정리하였습니다. AutoCommit이 position을 갱신하기 전에 일어난다는 순서 하나로 커밋되는 값이 정해지는 것이 인상적이었고, 코드에 commit이 보이지 않더라도 이 순서를 알고 있어야 중복이나 유실이 생겼을 때 원인을 찾을 수 있을 것 같습니다.

다음 글에서는 `enable.auto.commit=false`로 두고 `commitSync()`, `commitAsync()`를 직접 호출하는 수동 커밋에 대해 정리하겠습니다.

참고 영상: [Kafka 12부: auto commit 동작 방식 (컨슈머는 언제 커밋하는가?)](https://youtube.com/live/KyKjCvlNhdo?feature=share)
