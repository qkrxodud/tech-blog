---
title: "카프카 Manual Commit"
tags: ["Kafka","컨슈머","offset commit","commitSync","commitAsync","Spring Kafka"]
summary: "auto commit을 끄고 commitSync()와 commitAsync()로 직접 커밋할 때 커밋 위치와 커밋 값에 따라 달라지는 유실·중복, offsets 파라미터, Spring-kafka의 커밋 동작을 정리합니다."
---

이전에 [카프카 Auto Commit](../kafka-auto-commit/)에 대해 작성하였습니다. 그 글에서는 `enable.auto.commit=true`일 때 poll() 호출이 auto commit을 trigger하는 과정을 다뤘는데, 이번 글에서는 auto commit을 끄고 개발자가 직접 커밋하는 Manual Commit에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 이번 글에서 사용하는 예제 상황
- Manual Commit: `enable.auto.commit=false`
- `commitSync()`와 `commitSync(offsets)`
- 커밋 위치에 따른 at-least-once와 at-most-once
- Spring-kafka의 syncCommits=true 동작과 at-least-once
- `commitAsync()`와 Spring-kafka의 commitAsync 동작
- Spring-kafka의 AckMode

## 예제 상황

이번 글도 [카프카 Auto Commit](../kafka-auto-commit/)과 같은 상황에서 시작합니다. 그 글에서 정리한 것처럼 position은 poll()이 FetchBuffer에서 레코드들 중 일부를 반환할 때 갱신되고, 레코드를 Fetch해 오거나 OffsetCommit을 할 때 사용됩니다.

![예제 상황 — analyzer-group의 C1이 logs-0과 logs-2를 맡고 있다](images/01_example-state.svg)

Consumer Group `analyzer-group`이 `logs` 토픽을 구독(`subscribe(logs)`)하고 있고, C1은 `logs-0`과 `logs-2`를, C2는 `logs-1`을 맡고 있습니다. C1의 position은 `logs-0`이 1402, `logs-2`가 597이고, committed offset은 `logs-0`이 1000, `logs-2`가 0입니다. analyzer-group의 group coordinator는 Broker1이며, Broker1에는 `__consumer_offsets-1`의 Leader가 있습니다.

## Manual Commit: enable.auto.commit=false

컨슈머가 commit하는 방식이 `enable.auto.commit` 설정에 따라 나뉘고, `false`일 때 직접 호출하는 메서드 목록은 [카프카 Auto Commit](../kafka-auto-commit/)에서 정리하였습니다. 이번 글에서는 그중 호출한 스레드가 커밋 결과를 기다리는 `commitSync()` 계열부터 살펴보고, 이어서 기다리지 않는 `commitAsync()` 계열을 정리하겠습니다.

`ENABLE_AUTO_COMMIT_CONFIG`를 `false`로 설정하면 Manual Commit으로 동작합니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
       }
   }
} finally {
   consumer.close();
}
```

auto commit과 다르게 알아서 커밋해 주는 것이 없습니다. 위 코드의 `poll()`에서 더 이상 auto commit이 일어나지 않고, `close()`에서도, revoke할 때도 auto commit이 없습니다. 그래서 Kafka Consumer API를 직접 쓸 때는 개발자가 commit을 다 챙겨 줘야 합니다. 물론 Spring-kafka를 통해 카프카 컨슈머를 쓰면 이야기가 조금 달라지는데, 이 부분은 뒤에서 정리하겠습니다.

## Manual Commit: commitSync()

가장 기본적인 방법은 for문으로 레코드를 처리한 뒤 `consumer.commitSync()`를 호출하는 것입니다. 앞의 코드에서 for문 뒤에 `consumer.commitSync();` 한 줄이 더해졌습니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
       }
       consumer.commitSync();
   }
} finally {
   consumer.close();
}
```

`commitSync()`의 동작은 아래와 같습니다.

- offsets 파라미터가 없으면 position에 기록된 값을 커밋합니다.
- blocking 방식입니다. 아래 경우가 발생할 때까지 호출 스레드는 블락됩니다.
  - 커밋 성공
  - unrecoverable error 발생(e.g. topic이 없음)
  - `default.api.timeout.ms`(1min)만큼 대기한 후 타임아웃
- 재시도 가능한 에러는 재시도합니다.

![commitSync() — 처리를 마친 뒤 position 값을 커밋하고, 응답이 올 때까지 호출 스레드가 기다린다](images/03_commit-sync-flow.svg)

그림에서 1~2단계로 레코드를 처리한 뒤 3단계 `commitSync()`가 group coordinator인 Broker1로 OffsetCommit 요청을 보내고, 응답이 돌아올 때까지 호출 스레드는 다음 `poll()`로 넘어가지 못합니다. `poll()`과 `close()`에는 auto commit이 없기 때문에, 이 코드에서 커밋이 일어나는 곳은 `commitSync()` 한 곳입니다.

블락이 풀리는 세 가지 경우 중 unrecoverable error와 타임아웃은 exception을 던집니다(throw exception).

![commitSync()가 돌아오는 경우 — 성공하면 반환하고, unrecoverable error와 타임아웃은 exception을 던지며, 재시도 가능한 에러는 재시도한다](images/04_commit-sync-exits.svg)

재시도와 대기 시간에 관련된 설정은 아래와 같습니다.

- `default.api.timeout.ms`(1min): 전체 응답 대기 시간
- `request.timeout.ms`(30sec): 개별 요청 1회의 응답 대기 시간
- `retry.backoff.ms`(100ms): 재시도 사이의 대기 간격
- `commitSync(Duration timeout)`처럼 파라미터에 timeout이 있는 경우, 그 timeout이 `default.api.timeout.ms`를 대체합니다.

![commitSync()의 대기 시간 — 요청 1회는 request.timeout.ms, 재시도 사이는 retry.backoff.ms, 전체는 default.api.timeout.ms 안에서 이뤄진다](images/05_commit-sync-timeouts.svg)

그림처럼 요청 한 번은 `request.timeout.ms`만큼 응답을 기다리고, 재시도할 때는 `retry.backoff.ms`만큼 쉰 뒤 다시 요청합니다. 이 모든 과정이 `default.api.timeout.ms` 안에서 일어나고, 그 시간을 넘기면 타임아웃으로 exception을 던집니다.

## finally에서 commitSync()를 호출하면

종료할 때도 커밋을 하기 위해 아래처럼 `finally`에서 `commitSync()`를 호출하는 경우를 살펴보겠습니다. 앞의 코드에서 `finally`의 `consumer.close()` 앞에 `consumer.commitSync();`가 더해졌습니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
       }
       consumer.commitSync();
   }
} finally {
   consumer.commitSync();
   consumer.close();
}
```

이 경우 레코드 유실이 발생할 수 있습니다. offsets 파라미터가 없는 `commitSync()`는 position에 기록된 값을 커밋하는데, position은 poll()이 레코드를 반환할 때 이미 갱신되어 있습니다. 컨슈머 로직을 수행하다가 중간에 exception이 나서 `finally`로 넘어오면, 아직 처리하지 못한 레코드까지 처리한 것으로 커밋됩니다.

## Manual Commit: commitSync(offsets)

이 문제는 `commitSync(offsets)`로 처리한 부분까지만 커밋해서 해결합니다. 레코드를 하나 처리할 때마다 `offsets`에 그 레코드의 파티션과 `r.offset() + 1`을 넣어 두고, `finally`에서는 이 `offsets`를 커밋합니다. 앞의 코드와 달라진 곳은 `offsets` 선언, for문 안의 `offsets.put(...)`, 반복문 끝의 `offsets.clear()`, `finally`의 `commitSync(offsets)`입니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
Map<TopicPartition, OffsetAndMetadata> offsets = new HashMap<>();
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
           offsets.put(new TopicPartition(r.topic(), r.partition()),
                       new OffsetAndMetadata(r.offset() + 1));
       }
       consumer.commitSync();
       offsets.clear(); // 리밸런싱 대비
   }
} finally {
   consumer.commitSync(offsets); // 처리한 부분까지 커밋. try catch로 감싸줘야함
   consumer.close();
}
```

- 반복문 안에서는 for문을 다 돌고 나면 `commitSync()`로 커밋한 뒤 `offsets.clear()`로 비웁니다(리밸런싱 대비).
- `finally`의 `commitSync(offsets)`는 처리한 부분까지만 커밋하며, try catch로 감싸 줘야 합니다.
- 이렇게 하면 각 파티션별로 처리된 만큼만 오프셋을 커밋할 수 있습니다.

![commitSync()와 commitSync(offsets) — position을 커밋하면 처리하지 못한 레코드가 유실되고, offsets를 커밋하면 처리한 만큼만 커밋된다](images/06_commit-position-vs-offsets.svg)

그림의 위쪽은 `finally`에서 `commitSync()`로 position을 커밋한 경우이고, 아래쪽은 `commitSync(offsets)`로 처리한 레코드의 다음 offset을 커밋한 경우입니다. 아래쪽은 다시 시작할 때 처리하지 못한 레코드부터 이어서 컨슘합니다.

## 커밋 위치: at-least-once와 at-most-once

위 코드처럼 for문으로 레코드를 다 처리한 뒤의 위치에서 manual commit을 하면 at-least-once로 동작합니다.

at-most-once, 즉 최대 한 번 컨슘으로 동작하게 하려면 아래처럼 poll() 호출 후 바로 커밋하면 됩니다. 앞의 코드에서 `consumer.commitSync();`가 for문 뒤에서 `poll()` 바로 아래로 옮겨졌습니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
Map<TopicPartition, OffsetAndMetadata> offsets = new HashMap<>();
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       consumer.commitSync();
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
           offsets.put(new TopicPartition(r.topic(), r.partition()),
                       new OffsetAndMetadata(r.offset() + 1));
       }
       offsets.clear();
   }
} finally {
   consumer.commitSync(offsets); // 처리한 부분까지 커밋. try catch로 감싸줘야함
   consumer.close();
}
```

![커밋 위치에 따른 차이 — 처리한 뒤 커밋하면 at-least-once, poll() 직후 커밋하면 at-most-once](images/07_commit-position-semantics.svg)

그림처럼 처리한 뒤에 커밋하면, 커밋 전에 멈췄을 때 이미 처리한 레코드를 다시 컨슘하게 되므로 같은 레코드가 한 번 이상 처리될 수 있습니다. 반대로 poll() 직후에 커밋하면 커밋은 이미 끝났기 때문에, 처리 도중 멈췄을 때 남은 레코드는 다시 오지 않고 최대 한 번만 처리됩니다.

## Spring-kafka: syncCommits=true와 at-least-once

Spring-kafka(v4.1)에서 `syncCommits=true`일 때의 내부 코드를 보면, 커밋이 poll()보다 앞에 있습니다. 아래 코드는 핵심만 이해하기 쉽게 재정리한 내부 코드로, 실제 소스코드와 불일치가 존재합니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
Map<TopicPartition, OffsetAndMetadata> offsets = new HashMap<>();
consumer.subscribe(List.of("logs"));
while (isRunning()) {
  try {
     consumer.commitSync(offsets, syncCommitTimeout);
     offsets.clear();
     ConsumerRecords<String, String> rs = consumer.poll(pollTimeout);
     for (ConsumerRecord<String, String> r : rs) {
        ... // KafkaListener 호출
        offsets.put(new TopicPartition(r.topic(), r.partition()),
                    new OffsetAndMetadata(r.offset() + 1));
     }
  }
  catch (Exception e) {..}
  finally {..}
}
consumer.commitSync(offsets);
consumer.close();
```

for문 안의 "KafkaListener 호출"은 아래처럼 개발자가 작성한 `@KafkaListener` 메서드를 호출하는 자리입니다.

```java
@KafkaListener(topics = "logs", groupId = "analyzer-group")
public void listen(ConsumerRecord<String, String> record) {
    ... // 컨슈머 로직 수행
}
```

앞에서 poll() 호출 후 바로 커밋하면 at-most-once로 동작한다고 정리했는데, Spring-kafka는 커밋을 poll()보다 먼저 하면서도 at-least-once로 동작합니다. 루프 맨 앞에서 `commitSync(Map<TopicPartition, OffsetAndMetadata> offsets, Duration timeout)`로 커밋하는 것이 position이 아니라, 직전 루프에서 KafkaListener가 처리를 마친 레코드들의 `offsets`이기 때문입니다.

![Spring-kafka syncCommits=true — 루프 맨 앞에서 직전 루프에 처리한 offsets를 커밋한다](images/08_spring-sync-loop.svg)

그림에서 3~5단계로 레코드를 처리하며 `offsets`를 채우고, 다음 루프의 1단계에서 그 `offsets`를 커밋한 뒤 2단계에서 비웁니다. 결국 처리한 뒤 커밋하는 순서와 같아서 at-least-once가 됩니다.

## Manual Commit: commitAsync()

이제 `commitAsync()`를 살펴보겠습니다. 앞의 코드에서 반복문 안의 `commitSync()`를 `commitAsync()`로 바꾼 모습입니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
Map<TopicPartition, OffsetAndMetadata> offsets = new HashMap<>();
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           ... // 컨슈머 로직 동기적으로 수행
           offsets.put(new TopicPartition(r.topic(), r.partition()),
                       new OffsetAndMetadata(r.offset() + 1));
       }
       consumer.commitAsync();
       offsets.clear();
   }
} finally {
   consumer.commitSync(offsets);
   consumer.close();
}
```

`commitAsync()`의 동작은 아래와 같습니다.

- non-blocking 방식으로 position에 기록된 값을 커밋합니다.
- 네트워크로 전달된 요청에서 에러가 발생하면 callback으로 exception을 던지고, callback이 없으면 버려집니다.
- 호출된 순서대로 요청이 전달되고, 콜백도 마찬가지입니다.
- 실패해도 재시도하지 않습니다.

![commitAsync() — 커밋 결과를 기다리지 않고 다음 poll()로 넘어가며, 요청과 콜백은 호출 순서대로 처리된다](images/09_commit-async-flow.svg)

그림처럼 호출 스레드는 커밋 요청을 보낸 뒤 결과를 기다리지 않고 바로 다음 `poll()`로 넘어갑니다. 먼저 보낸 요청의 콜백이 먼저 돌아오고, 실패하더라도 그 요청을 다시 보내지는 않습니다.

callback을 지정하려면 `commitAsync(OffsetCommitCallback callback)`을 사용합니다.

```java
consumer.commitAsync((offsets, exception) -> {
   if (exception != null) {
       log.error("commit failed", exception);
   }
});
```

## commitAsync()가 재시도하지 않는 이유

async commit 요청을 재시도하도록 허용하면, 커밋 순서가 꼬인 채로 덮어쓰일 수 있습니다. 반대로 우연히 실패했을 때 재시도하지 않더라도, 다음 라운드에서 커밋이 성공하면 이전 실패분까지 commit됩니다.

![commitAsync() 재시도 — 실패한 요청을 재시도하면 더 뒤의 커밋을 덮어쓰고, 재시도하지 않아도 다음 라운드 커밋이 앞의 실패분까지 덮는다](images/10_commit-async-retry.svg)

그림의 위쪽은 재시도를 허용한 경우로, 먼저 보낸 요청이 실패한 사이에 뒤의 요청이 성공했는데 실패한 요청을 재시도해서 성공하면 committed offset이 다시 앞으로 돌아갑니다. 아래쪽은 재시도하지 않는 경우로, 다음 라운드의 커밋이 성공하면서 앞의 실패분까지 함께 커밋됩니다.

## Spring-kafka: commitAsync()

Spring-kafka(v4.1)에서 `syncCommits=false`이면 내부에서 `commitAsync(Map<TopicPartition, OffsetAndMetadata> offsets, OffsetCommitCallback callback)`로 커밋합니다. 이 코드도 핵심만 이해하기 쉽게 재정리한 내부 코드로, 실제 소스코드와 불일치가 존재합니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false, ...
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
Map<TopicPartition, OffsetAndMetadata> offsets = new HashMap<>();
consumer.subscribe(List.of("logs"));
while (isRunning()) {
  try {
     consumer.commitAsync(offsets, callback);
     offsets.clear();
     ConsumerRecords<String, String> rs = consumer.poll(pollTimeout);
     for (ConsumerRecord<String, String> r : rs) {
        ... // KafkaListener 호출
        offsets.put(new TopicPartition(r.topic(), r.partition()),
                    new OffsetAndMetadata(r.offset() + 1));
     }
  }
  catch (Exception e) {..}
  finally {..}
}
consumer.commitAsync(offsets, callback);
consumer.close();
```

Spring-kafka를 쓰면서 callback을 지정해 주려면, 아래처럼 `ConcurrentKafkaListenerContainerFactoryCustomizer`에서 `ContainerProperties`에 `setSyncCommits(false)`와 `setCommitCallback()`을 설정합니다.

```java
@Bean
public ConcurrentKafkaListenerContainerFactoryCustomizer<String, String> 
kafkaFactoryCustomizer() {
  return factory -> {
     ContainerProperties properties = factory.getContainerProperties();
     properties.setSyncCommits(false);
     properties.setCommitCallback((offsets, exception) -> {
        if (exception != null) {
              log.error("Offset commit failed: {}", offsets, exception);
        }
     });
  };
}
```

`syncCommits=false`일 때 주의할 점은 아래와 같습니다.

- 종료 시에도 `commitAsync()`로 동작합니다.
- 커밋 요청의 성공·실패 여부를 기다리지 않습니다.
- 브로커 쪽에서 커밋이 성공했다면 해당 오프셋부터 이어서 consume합니다.
- 실패했다면 이미 처리된 일부 레코드들부터 중복으로 컨슘합니다.
- 어느 경우든 at-least-once는 보장됩니다.

![Spring-kafka syncCommits=false 종료 — 마지막 commitAsync()의 결과를 기다리지 않아, 실패하면 처리한 레코드부터 다시 컨슘한다](images/11_spring-async-shutdown.svg)

그림처럼 종료 시 마지막 커밋의 결과에 따라 다시 시작하는 위치가 갈리지만, 어느 쪽이든 처리하지 않은 레코드를 건너뛰지는 않기 때문에 at-least-once가 보장됩니다.

## Spring-kafka: AckMode

Spring-kafka에서는 AckMode를 통해 commit timing을 디테일하게 제어할 수 있습니다. 기본값은 `BATCH`이고, Spring-kafka로 개발할 때는 이 부분을 잘 고려해서 개발해야 합니다.

![Spring-kafka AckMode — 모드마다 이전 poll()이 반환한 레코드를 언제 커밋하는지가 다르다](images/12_spring-ackmode.svg)

강의에서 보여 준 Spring-kafka 문서의 AckMode 설명을 옮기면 아래와 같습니다.

| AckMode | 설명 |
|---|---|
| `BATCH` | 이전 poll이 반환한 모든 레코드를 리스너가 처리한 뒤, 그 레코드들의 offset을 커밋합니다. |
| `COUNT` | `ackCount`를 넘으면 대기 중인 offset을 커밋합니다. |
| `COUNT_TIME` | `ackCount`를 넘거나 `ackTime`이 지나면 대기 중인 offset을 커밋합니다. |
| `MANUAL` | 리스너가 ack를 책임집니다(`AcknowledgingMessageListener` 사용). ack는 큐에 쌓이고, 이전 poll이 반환한 모든 레코드를 리스너가 처리했을 때 offset을 커밋합니다. |
| `MANUAL_IMMEDIATE` | 리스너가 ack를 책임집니다(`AcknowledgingMessageListener` 사용). `Acknowledgment`를 호출한 consumer 스레드에서 ack하면 즉시 커밋하고, 그렇지 않으면 ack를 큐에 쌓았다가 이전 poll이 반환한 모든 레코드를 처리했을 때 커밋합니다. 호출한 스레드에서 ack할 때와 아닐 때가 섞이면 결과를 보장할 수 없습니다. |
| `RECORD` | 리스너가 레코드를 하나 처리할 때마다 그 offset을 커밋합니다. |
| `TIME` | `ackTime`이 지나면 대기 중인 offset을 커밋합니다. |

오늘은 `enable.auto.commit=false`로 auto commit을 끄고 `commitSync()`와 `commitAsync()`로 직접 커밋하는 Manual Commit에 대해 정리하였습니다. 같은 `commitSync()`라도 어디서 호출하는지, position을 커밋하는지 처리한 offsets를 커밋하는지에 따라 유실이나 중복이 생길 수 있어서, Kafka Consumer API를 직접 쓸 때는 커밋 위치를 코드에서 한 줄씩 확인해야 할 것 같습니다. Spring-kafka를 쓴다면 syncCommits와 AckMode에 따라 내부 커밋 시점이 달라진다는 점도 함께 기억해 두려고 합니다.

다음 글에서는 ConsumerRebalanceListener에 대해 정리하겠습니다.

참고 영상: [Kafka 13부: manual commit 동작 방식 (enable.auto.commit=false)](https://youtube.com/live/jZ09HQx6gKU?feature=share)
