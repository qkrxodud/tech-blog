---
title: "ConsumerRebalanceListener"
tags: ["Kafka","컨슈머 그룹","리밸런싱","ConsumerRebalanceListener","offset commit"]
summary: "컨슈머에게 할당된 파티션이 바뀔 때 호출되는 ConsumerRebalanceListener의 세 콜백이 언제 어떤 파티션을 받아 호출되는지 Eager, Cooperative, 정상 탈퇴, 비정상 상태로 나눠 정리하고, 직접 호출과 Spring-Kafka에서의 사용법을 살펴봅니다."
---

이전에 [카프카 Manual Commit](../kafka-manual-commit/)에 대해 작성하였습니다. 그 글에서는 `enable.auto.commit=false`로 두면 `poll()`과 `close()`에서도, revoke할 때도 auto commit이 없어서 커밋을 개발자가 직접 챙겨야 한다고 정리했습니다. 이번 글에서는 컨슈머에게 할당된 파티션이 바뀔 때 호출되는 ConsumerRebalanceListener에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- ConsumerRebalanceListener와 세 가지 콜백 메서드
- onPartitionsRevoked가 호출되는 경우: 리밸런싱, 정상적인 그룹 탈퇴
- onPartitionsAssigned가 호출되는 경우
- onPartitionsLost가 호출되는 경우와 디폴트 동작의 함정
- 라이브러리 직접 호출과 Spring-Kafka에서의 사용법

## 들어가기 전에

토픽에 파티션이 추가되거나, 컨슈머가 그룹에 추가·삭제되거나, 컨슈머가 정상 상태가 아닐 때 컨슈머 리밸런싱이 발생합니다. 리밸런싱이 진행되는 과정은 [컨슈머 리밸런싱](../kafka-consumer-rebalancing/)과 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 다뤘습니다.

이번 글의 예시도 앞의 글들과 같습니다. `analyzer-group`이 `logs` 토픽을 subscribe하고, C1이 logs-0과 logs-2를, C2가 logs-1을 맡고 있습니다. group coordinator는 Broker1입니다. 커밋된 offset은 logs-0이 1000, logs-2가 0이고, C1의 position은 logs-0이 1402, logs-2가 597입니다.

## ConsumerRebalanceListener는 무엇인가

ConsumerRebalanceListener는 컨슈머에게 할당된 파티션에 변화가 생겼을 때 개발자가 원하는 액션이 실행될 수 있도록 하는 콜백 인터페이스입니다. 인터페이스는 아래와 같습니다.

```java
package org.apache.kafka.clients.consumer;
import org.apache.kafka.common.TopicPartition;
import java.util.Collection;
public interface ConsumerRebalanceListener {
   void onPartitionsRevoked(Collection<TopicPartition> partitions);
   void onPartitionsAssigned(Collection<TopicPartition> partitions);
   default void onPartitionsLost(Collection<TopicPartition> partitions) {
       onPartitionsRevoked(partitions);
   }
}
```

세 가지 메서드가 있고, 각각 호출되는 시점과 사용 예는 아래와 같습니다.

- `onPartitionsRevoked(Collection<TopicPartition> partitions)`
  - 해당 파티션의 소유권을 잃기 직전에 호출되는 콜백입니다.
  - 사용 예: 오프셋 커밋이나 파티션별 상태 정리
- `onPartitionsAssigned(Collection<TopicPartition> partitions)`
  - 파티션이 새로 할당된 후, fetch 전에 호출되는 콜백입니다.
  - 사용 예: 상태 초기화나 `seek()`으로 시작 위치 조정
- `onPartitionsLost(Collection<TopicPartition> partitions)`
  - 파티션이 이미 다른 컨슈머에게 넘어간 예외적인 경우에 호출되는 콜백입니다.
  - 사용 예: 컨슈머가 세션 타임아웃으로 그룹에서 제외됐을 때

![세 콜백이 불리는 자리 — 소유권을 잃기 직전, 새로 할당된 후 fetch 전, 이미 넘어간 뒤](images/01_callback-timing.svg)

그림의 1~4번이 정상적인 리밸런싱에서 콜백이 불리는 순서입니다. onPartitionsRevoked는 파티션을 내려놓기 전에, onPartitionsAssigned는 새 할당을 받은 뒤 fetch를 시작하기 전에 불립니다. 아래쪽 5~6번은 세션 타임아웃처럼 컨슈머가 비정상 상태였던 경우로, 이때는 파티션이 이미 넘어간 뒤라 onPartitionsLost가 불립니다. 세 메서드 중 onPartitionsLost만 default 메서드이고, 구현하지 않으면 onPartitionsRevoked를 그대로 호출합니다. 이 부분은 뒤에서 다시 정리하겠습니다.

## 언제 onPartitionsRevoked가 호출되나

onPartitionsRevoked는 리밸런싱이 발생했을 때, 혹은 컨슈머가 정상적으로 그룹에서 탈퇴할 때(e.g. `Consumer.close()`) 호출됩니다.

manual commit(`enable.auto.commit=false`)으로 동작하는 경우에는 이 콜백 메서드에서 offset commit을 수행해야 합니다. 파티션을 내려놓기 전에 지금까지 처리한 위치를 커밋해 두어야, 다음에 그 파티션을 맡는 컨슈머가 이어서 읽을 수 있기 때문입니다.

![onPartitionsRevoked에서 커밋하기 — 내려놓기 전에 position을 커밋해 두면 다음 소유자가 이어서 읽는다 (예시)](images/02_revoked-commit.svg)

그림은 앞의 예시에서 C1이 리밸런싱을 맞는 경우입니다. onPartitionsRevoked 안에서 logs-0은 1402, logs-2는 597로 커밋한 뒤 파티션을 내려놓습니다. [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 본 것처럼 새로 할당받은 컨슈머는 OffsetFetch로 커밋된 offset을 받아 그 위치부터 fetch하므로, 커밋하지 않고 내려놓으면 logs-0은 1000부터 다시 읽게 됩니다.

### 리밸런싱이 발생했을 때

리밸런싱 때 어떤 파티션이 파라미터로 전달되는지는 컨슈머 종류와 리밸런싱 방식에 따라 다릅니다.

- ClassicKafkaConsumer
  - Eager
    - 기존에 할당된 모든 파티션들이 파라미터로 전달됩니다(다 내려놓고 리밸런싱을 시작합니다).
    - 기존에 할당된 파티션이 없었더라도 empty list가 전달되는 형태로 호출됩니다. 즉, 항상 호출됩니다.
  - Cooperative
    - 기존에 할당됐었지만 더 이상 나에게 할당되지 않은 파티션들만 파라미터로 전달됩니다.
    - 더 이상 나에게 할당되지 않은 파티션이 없다면 호출되지 않습니다.
- AsyncKafkaConsumer (Cooperative와 동일)
  - 기존에 할당됐었지만 더 이상 나에게 할당되지 않은 파티션들만 파라미터로 전달됩니다.
  - 더 이상 나에게 할당되지 않은 파티션이 없다면 호출되지 않습니다.

![리밸런싱 때 onPartitionsRevoked가 받는 partitions — C3가 합류하는 경우 (예시)](images/03_revoked-eager-cooperative.svg)

그림은 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 본 것처럼 C3가 합류해 logs-2가 C1에서 C3로 옮겨 가는 경우입니다. Eager에서는 세 컨슈머 모두 호출되고, 할당이 없던 C3도 empty list로 호출됩니다. Cooperative와 AsyncKafkaConsumer에서는 logs-2를 넘겨주는 C1만 logs-2 하나를 받아 호출되고, C2와 C3는 호출되지 않습니다.

### 컨슈머가 정상적으로 그룹에서 탈퇴할 때

`Consumer.close()`처럼 정상적으로 그룹에서 탈퇴할 때는 ClassicKafkaConsumer와 AsyncKafkaConsumer가 같게 동작합니다.

- 기존에 할당된 모든 파티션들이 파라미터로 전달됩니다.
- 기존에 할당된 파티션이 하나도 없었다면 콜백 메서드는 호출되지 않습니다.

![정상적인 그룹 탈퇴 — 할당된 파티션이 있으면 모두 전달되고, 없으면 호출되지 않는다](images/04_revoked-on-close.svg)

Eager 리밸런싱에서는 할당이 없어도 empty list로 호출되었지만, 정상 탈퇴에서는 할당이 없으면 호출되지 않는다는 점이 다릅니다.

## 언제 onPartitionsAssigned가 호출되나

onPartitionsAssigned는 리밸런싱이 완료될 때 항상 정확히 한 번 호출됩니다. 할당된 파티션이 없어도 호출되기 때문에, 리밸런싱 이벤트가 발생할 때마다 무언가를 하고 싶다면 이 콜백 메서드를 활용하면 됩니다.

- ClassicKafkaConsumer
  - Eager
    - 할당된 모든 파티션들이 전달됩니다(기존에 소유했던 파티션들은 모두 revoke됐기 때문입니다).
    - 할당된 파티션이 없더라도 empty list가 전달되는 형태로 호출됩니다.
  - Cooperative
    - 기존에 소유했던 파티션들 말고 추가로 할당된 파티션들만 파라미터로 전달됩니다.
    - 할당된 파티션이 없더라도 empty list가 전달되는 형태로 호출됩니다.
- AsyncKafkaConsumer (Cooperative와 동일)
  - 기존에 소유했던 파티션들 말고 추가로 할당된 파티션들만 파라미터로 전달됩니다.
  - 할당된 파티션이 없더라도 empty list가 전달되는 형태로 호출됩니다.

![리밸런싱이 끝날 때 onPartitionsAssigned가 받는 partitions — C3가 합류하는 경우 (예시)](images/05_assigned-eager-cooperative.svg)

같은 C3 합류 예시로 보면, Eager에서는 모든 파티션을 내려놓았다가 다시 받기 때문에 C1은 logs-0을, C2는 logs-1을 다시 전달받습니다. Cooperative와 AsyncKafkaConsumer에서는 C1과 C2에 추가된 파티션이 없어 empty list로 호출되고, C3만 logs-2를 전달받습니다. onPartitionsRevoked와 달리 두 방식 모두 세 컨슈머에서 빠짐없이 호출된다는 점을 확인할 수 있습니다.

## 언제 onPartitionsLost가 호출되나

onPartitionsLost는 리밸런싱이 발생하거나 컨슈머가 그룹에서 탈퇴할 때(e.g. `Consumer.close()`) 컨슈머가 비정상 상태에 있었던 경우 호출되는 콜백 메서드입니다.

- 컨슈머가 "내가 더 이상 이 파티션의 소유자가 아니다"라는 사실을 뒤늦게 깨달았을 때 호출됩니다.
- 예를 들어 세션 타임아웃 후 `poll()`을 호출했을 때입니다.
- 자신에게 할당된 모든 파티션들이 파라미터로 전달됩니다.
- 만약 할당된 파티션이 하나도 없었다면 호출되지 않습니다.

이 콜백 메서드에서는 offset commit 코드를 실행하면 안 됩니다. 전달받은 파티션들은 이미 다른 컨슈머에게 할당된 상태이고, 그 파티션들의 offset을 커밋해서는 안 되기 때문입니다.

주의할 점은 디폴트 동작입니다. 앞의 인터페이스에서 본 것처럼 onPartitionsLost의 디폴트 구현은 onPartitionsRevoked에게 위임합니다. `enable.auto.commit=false`라서 onPartitionsRevoked에 commit 코드를 구현했는데 onPartitionsLost를 override하지 않았다면, onPartitionsLost가 호출될 때 그 commit 코드가 그대로 실행됩니다.

![onPartitionsLost의 디폴트 동작 — override하지 않으면 onPartitionsRevoked의 commit 코드가 실행된다](images/06_lost-default.svg)

그림의 첫 번째 봉투가 onPartitionsLost를 override하지 않은 경우입니다. 디폴트 메서드를 거쳐 onPartitionsRevoked가 호출되고, manual commit을 위해 넣어 둔 코드가 이미 다른 컨슈머에게 넘어간 파티션의 offset을 커밋하려고 합니다. 두 번째 봉투처럼 onPartitionsLost를 따로 override해서 commit을 하지 않도록 해 두어야 합니다.

## ConsumerRebalanceListener 사용법

### 라이브러리 직접 호출

KafkaConsumer를 직접 사용할 때는 `subscribe()`의 두 번째 인자로 ConsumerRebalanceListener 구현체를 넘깁니다.

```java
Map<String, Object> props = Map.of(...);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"), new ConsumerRebalanceListener() {
       @Override
       public void onPartitionsRevoked(Collection<TopicPartition> partitions) { ... }
       @Override
       public void onPartitionsLost(Collection<TopicPartition> partitions) { ... }
       @Override
       public void onPartitionsAssigned(Collection<TopicPartition> partitions) { ...}
   });
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           // 컨슈머 로직 수행
       }
   }
} finally {
   consumer.close();
}
```

![라이브러리 직접 호출 — subscribe()에 리스너를 넘기고, 콜백은 poll()과 close() 안에서 불린다](images/07_library-usage.svg)

예제 코드에서는 세 메서드를 모두 override하고 있고, onPartitionsLost도 따로 구현되어 있습니다. 리스너를 넘긴 뒤에는 코드에서 콜백을 직접 부르지 않습니다. [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 본 것처럼 revoke는 호출 스레드의 `poll()` 안에서 일어나므로 리밸런싱 콜백도 `poll()` 안에서 호출되고, 루프를 빠져나와 finally에서 `consumer.close()`를 호출하면 정상 탈퇴이므로 onPartitionsRevoked가 할당된 모든 파티션을 받아 호출됩니다.

### Spring-Kafka

Spring-Kafka에서는 ConsumerAwareRebalanceListener를 구현해서 사용합니다. ConsumerRebalanceListener를 상속한 인터페이스로, 메서드마다 `Consumer<?, ?>`를 함께 받고 revoke 콜백이 커밋 전(`onPartitionsRevokedBeforeCommit`)과 커밋 후(`onPartitionsRevokedAfterCommit`) 두 개로 나뉘어 있습니다.

```java
public interface ConsumerAwareRebalanceListener extends ConsumerRebalanceListener {
 
  void onPartitionsRevokedBeforeCommit(
     Consumer<?, ?> consumer, Collection<TopicPartition> partitions);
  void onPartitionsRevokedAfterCommit(
     Consumer<?, ?> consumer, Collection<TopicPartition> partitions);
  void onPartitionsAssigned(
     Consumer<?, ?> consumer, Collection<TopicPartition> partitions);
  void onPartitionsLost(
     Consumer<?, ?> consumer, Collection<TopicPartition> partitions);
}
```

구현체는 `ConcurrentKafkaListenerContainerFactory`의 ContainerProperties에 `setConsumerRebalanceListener()`로 등록합니다.

```java
@Configuration
public class KafkaConsumerConfig {
   @Bean
   public ConcurrentKafkaListenerContainerFactory<String, String> kafkaListenerContainerFactory(
           ConsumerFactory<String, String> consumerFactory) {
       ConcurrentKafkaListenerContainerFactory<String, String> factory =
               new ConcurrentKafkaListenerContainerFactory<>();
      
       factory.setConsumerFactory(consumerFactory);
       factory.getContainerProperties().setConsumerRebalanceListener(
           new ConsumerAwareRebalanceListener() {
               @Override
               public void onPartitionsRevokedBeforeCommit(
                       Consumer<?, ?> consumer, Collection<TopicPartition> partitions) { ... }
               @Override
               public void onPartitionsRevokedAfterCommit(
                       Consumer<?, ?> consumer, Collection<TopicPartition> partitions) { ... }
               @Override
               public void onPartitionsAssigned(Collection<TopicPartition> partitions) { ... }
               @Override
               public void onPartitionsLost(Collection<TopicPartition> partitions) { ... }
           }
       );
       return factory;
   }
}
```

위 인터페이스는 메서드마다 `Consumer<?, ?>`를 함께 받지만, 설정 코드의 `onPartitionsAssigned`와 `onPartitionsLost`는 슬라이드 그대로 `Consumer<?, ?>` 인자 없이 `Collection<TopicPartition>`만 받는 형태로 옮겼습니다.

## 정리

지금까지 본 세 콜백의 호출 조건을 한 장으로 모으면 아래와 같습니다.

![세 콜백의 호출 조건 — 리밸런싱 방식, 정상 탈퇴, 비정상 상태별로 전달되는 partitions](images/08_callback-summary.svg)

onPartitionsRevoked는 Eager 리밸런싱에서만 항상 호출되고, Cooperative·AsyncKafkaConsumer 리밸런싱과 정상 탈퇴에서는 넘길 파티션이 있을 때만 호출됩니다. onPartitionsAssigned는 리밸런싱이 끝날 때마다 empty list로라도 호출되고, onPartitionsLost는 비정상 상태였던 경우에만 호출됩니다.

오늘은 컨슈머에게 할당된 파티션이 바뀔 때 호출되는 ConsumerRebalanceListener의 세 콜백이 언제 어떤 파티션을 받아 호출되는지와 사용법에 대해 정리하였습니다. manual commit을 사용한다면 onPartitionsRevoked에서 커밋하는 것과 함께, onPartitionsLost를 override하지 않으면 그 커밋 코드가 이미 넘어간 파티션에 대해서도 실행된다는 점을 기억해 두는 것이 좋을 것 같습니다.

다음 글에서는 Idempotent Producer에 대해 정리하겠습니다.

참고 영상: [Kafka 14부: ConsumerRebalanceListener](https://youtube.com/live/DWuc8humOk8?feature=share)
