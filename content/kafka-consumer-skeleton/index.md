---
title: "카프카 컨슈머 뼈대 잡기"
tags: ["Kafka","컨슈머","컨슈머 그룹","KafkaConsumer","offset commit"]
summary: "컨슈머와 컨슈머 그룹을 짚고, 샘플 코드를 따라 bootstrap servers·deserializer·group ID·auto commit 설정과 subscribe(), poll(), close(), commit이 일어나는 자리까지 KafkaConsumer의 기본 뼈대를 정리합니다."
---

이전에 [Leader Epoch와 리더 교체 후의 데이터 정합성](../kafka-leader-epoch/)에 대해 작성하였습니다. 지금까지는 프로듀서가 레코드를 보내고 브로커가 이를 저장·복제하는 쪽을 정리했는데, 이번 글부터는 레코드를 읽어 가는 컨슈머 쪽으로 넘어갑니다. 이번 글에서는 컨슈머와 컨슈머 그룹을 짚은 뒤, 샘플 코드 한 편을 따라가며 KafkaConsumer의 기본 뼈대를 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Consumer와 Consumer Group
- 컨슈머 설정: bootstrap servers, deserializer, group ID, auto commit
- KafkaConsumer 인스턴스 생성: ClassicKafkaConsumer와 AsyncKafkaConsumer
- subscribe()와 assign()
- poll()과 레코드 처리
- commit이 일어나는 자리와 close()
- enable.auto.commit=false일 때

## Consumer와 Consumer Group

두 용어의 뜻은 아래와 같습니다.

- Consumer: 카프카 토픽으로부터 레코드를 읽어 와서 처리합니다.
- Consumer Group: 같은 consumer group에 속하는 consumer들은 토픽의 partition들을 나눠서 구독(subscribe)합니다.

컨슈머 그룹에는 몇 가지 규칙이 있습니다.

- 같은 consumer group 안에서는 두 개 이상의 consumer가 하나의 partition을 consume할 수 없습니다. 순서를 보장하고 offset 관리를 편하게 하기 위해서입니다.
- 서로 다른 consumer group은 독립적으로 토픽을 consume합니다.
- 서로 다른 consumer group이 같은 토픽을 consume하면, 어느 offset까지 처리됐는지를 그룹마다 독립적으로 관리합니다.

강의에서는 이 규칙을 `logs` 토픽으로 설명하였습니다. `logs` 토픽은 파티션이 두 개이고, logs-0의 리더는 Broker0, logs-1의 리더는 Broker1에 있으며 나머지 브로커에는 팔로워가 놓여 있습니다.

![Consumer Group — 그룹 안에서는 파티션을 나눠 맡고, 그룹끼리는 따로 읽는다](images/01_consumer-groups.svg)

첫 번째 그룹은 컨슈머가 세 개입니다. 두 컨슈머가 logs-0과 logs-1을 하나씩 맡고, 파티션이 두 개뿐이라 세 번째 컨슈머는 맡을 파티션이 없습니다. 두 번째 그룹도 컨슈머 두 개가 logs-0과 logs-1을 하나씩 맡고, 어디까지 읽었는지는 첫 번째 그룹과 따로 관리합니다.

## 샘플 코드

이번 글은 아래 샘플 코드를 위에서부터 한 줄씩 따라가며 정리합니다. 설정을 담은 `props`로 `KafkaConsumer`를 만들고, `logs` 토픽을 구독한 뒤, 반복문 안에서 `poll()`로 레코드를 받아 로그를 남기고, 마지막에 `close()`로 정리하는 구조입니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "broker0:9092,broker1:9092,broker2:9092",
   ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
   ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
   ConsumerConfig.GROUP_ID_CONFIG, "analyzer-group",
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, true
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           log.info("[%s, %d, %d] Key: %s, Value: %s", 
               r.topic(), r.partition(), r.offset(), r.key(), r.value());
       }
   }
} finally {
   consumer.close();
}
```

코드가 실행되는 순서를 그림으로 그리면 아래와 같습니다.

![컨슈머 뼈대 — 설정, 인스턴스 생성, subscribe, poll 반복, close](images/02_consumer-skeleton.svg)

1~3단계는 한 번만 실행되고, 4~5단계의 `poll()`과 처리는 `while (true)` 안에서 계속 반복됩니다. 반복이 끝나거나 예외가 나면 `finally`의 `close()`로 빠져나옵니다. 아래에서는 이 순서대로 하나씩 살펴보겠습니다.

## 컨슈머 설정

### Bootstrap servers

`BOOTSTRAP_SERVERS_CONFIG`에는 처음 접속할 브로커 주소를 적습니다. 샘플 코드에서는 브로커 세 대를 모두 적었지만, 모든 브로커 서버를 다 나열해 줄 필요는 없습니다. 나열된 브로커 서버 중 하나에만 접속이 성공하면, 그 브로커를 통해 모든 브로커 목록과 필요한 파티션 정보를 알 수 있기 때문입니다.

![Bootstrap servers — 한 브로커에 접속해 전체 브로커 목록과 파티션 정보를 받는다](images/03_bootstrap-servers.svg)

그림에서 컨슈머는 목록 중 broker0 한 곳에만 접속했지만, 응답으로 세 브로커의 목록과 logs-0, logs-1의 리더 위치를 함께 받습니다. 그래서 주소를 한 개만 적어도 정상 동작합니다. 다만 실무에서는 안전을 위해 최소 2~3개 이상의 브로커를 나열합니다.

### Deserializer

`KEY_DESERIALIZER_CLASS_CONFIG`와 `VALUE_DESERIALIZER_CLASS_CONFIG`는 카프카 클러스터에 저장된 바이트 배열을 자바 객체로 변환할 deserializer를 지정합니다. 프로듀싱했을 때의 Key와 Value 타입에 맞는 deserializer를 지정해야 합니다.

![Serializer와 Deserializer — Key와 Value 각각 짝이 맞아야 한다](images/04_serializer-pair.svg)

프로듀서가 serializer로 바꿔 보낸 바이트 배열을, 컨슈머는 deserializer로 다시 객체로 되돌립니다. Key와 Value 각각에 대해 serializer와 deserializer의 짝이 맞아야 하고, 샘플 코드는 Key와 Value 모두 문자열이라 둘 다 `StringDeserializer`를 지정하였습니다.

### Group ID

`GROUP_ID_CONFIG`는 이 consumer가 어느 consumer group 소속인지를 지정합니다. 샘플 코드의 컨슈머는 `analyzer-group`에 속합니다.

consumer group 안에서 partition 분배가 자동으로 되게 하려면 반드시 group ID를 지정해야 합니다(필요 조건). 카프카는 group 단위로 각 토픽 파티션의 어느 offset까지 처리됐는지를 관리하고, 그래야 컨슈머가 합류하거나 이탈할 때 이어서 consume할 수 있기 때문입니다. 이 offset을 기록하는 행위가 바로 아래에서 볼 commit입니다.

### Auto Commit

`ENABLE_AUTO_COMMIT_CONFIG`는 [카프카의 commit과 High Watermark](../kafka-commit-high-watermark/)에서 본 Consumer commit을 자동으로 할지 정하는 설정입니다. consumer 쪽에서 commit이 어떻게 이루어지는지 정리하면 아래와 같습니다.

- consumer 관점에서 commit은 자신이 파티션의 어느 offset부터 이어서 consume하면 되는지를 카프카 내부 토픽(`__consumer_offsets`)에 기록하는 행위입니다.
- 컨슈머는 내가 속한 그룹을 담당하는 group coordinator가 있는 브로커로 commit 요청을 보냅니다. 이 요청을 자동으로 할지 수동으로 할지를 이 설정으로 결정합니다.
- group coordinator는 내부 토픽(`__consumer_offsets`)에 어느 offset부터 이어서 consume하면 되는지를 저장합니다. 이때 key는 `[groupId, topic, partition]`, value는 `[offset, ..]`입니다.

![commit — group coordinator가 __consumer_offsets에 그룹의 offset을 기록한다](images/05_commit-coordinator.svg)

그림에서 컨슈머가 보낸 commit 요청은 `analyzer-group`을 담당하는 group coordinator로 가고, coordinator는 `__consumer_offsets`의 한 파티션에 `[analyzer-group, logs, 0]`을 key로 하는 레코드를 남깁니다. 저장되는 레코드의 key에는 topic과 partition까지 들어가지만, 목적지 파티션을 결정하기 위한 hashing에는 groupId만 사용합니다. 그래서 한 그룹의 commit은 모두 `__consumer_offsets`의 같은 파티션으로 모입니다.

## KafkaConsumer 인스턴스 생성

`new KafkaConsumer<>(props)`로 만든 KafkaConsumer는 내부적으로 ClassicKafkaConsumer 혹은 AsyncKafkaConsumer 중 하나로 동작합니다. 둘 중 무엇으로 동작할지는 `group.protocol` 설정이 결정합니다. 두 구현의 차이는 아래와 같습니다(출처: KIP-1274).

| 항목 | ClassicKafkaConsumer | AsyncKafkaConsumer |
|------|------|------|
| 파티션 할당 | 리더 컨슈머가 파티션 할당을 계산하고, 그룹 전체가 동기화를 위해 STW 후 재개하는 방식 | 브로커가 직접 파티션 할당을 계산하며, 필요한 컨슈머·파티션만 점진적으로 반영해 STW가 없음 |
| 스레드 | poll() 호출 시 네트워크 통신 포함, 호출 스레드에서 동기적으로 처리 | API를 호출하는 스레드와 네트워크 통신 담당 스레드 분리 |
| group.protocol | CLASSIC | CONSUMER |

![ClassicKafkaConsumer와 AsyncKafkaConsumer — 할당을 누가 계산하고 네트워크를 어느 스레드가 맡는가](images/06_classic-vs-async.svg)

그림의 위쪽은 파티션 할당, 아래쪽은 스레드 구성입니다. 위쪽에서 ClassicKafkaConsumer는 리더 컨슈머가 할당을 계산하고 그룹 전체가 동기화를 위해 멈췄다가 다시 시작하는 반면, AsyncKafkaConsumer는 필요한 컨슈머·파티션만 점진적으로 반영합니다(컨슈머 수와 바뀌는 컨슈머는 예시입니다). ClassicKafkaConsumer에도 Heartbeat thread가 별도로 존재하는데, 이 부분은 다음 글인 컨슈머 리밸런싱에서 다룹니다.

## subscribe()

`consumer.subscribe(List.of("logs"))`는 어떤 토픽들을 구독할 것인지를 등록합니다. 동작은 아래와 같습니다.

- Consumer 내부의 SubscriptionState 객체를 갱신해, 구독할 토픽들의 파티션 할당 상태, 파티션별로 처리한 마지막 포지션 등을 관리할 준비를 합니다.
- 내부적으로 브로커와 네트워크 통신을 하지는 않습니다.
- subscribe()는 마지막 호출 기준으로 전달된 토픽들을 관리합니다. 호출할 때마다 토픽이 쌓이는 누적 개념이 아닙니다.

### subscribe()와 assign()

그룹 내 컨슈머들에게 파티션 분배가 알아서 되길 원한다면 반드시 subscribe() 메서드를 사용해야 합니다. 반면 assign() 메서드는 어떤 토픽의 몇 번째 파티션을 consume할지를 직접 지정합니다. 강의에서 보여 준 assign() 예시는 아래와 같습니다.

```java
String topic = "foo";
TopicPartition partition0 = new TopicPartition(topic, 0);
TopicPartition partition1 = new TopicPartition(topic, 1);
consumer.assign(Arrays.asList(partition0, partition1));
```

![subscribe()와 assign() — 분배를 그룹에 맡길지, 파티션을 직접 지정할지](images/07_subscribe-vs-assign.svg)

subscribe()는 토픽만 등록하고 어느 파티션을 맡을지는 그룹 안의 분배에 맡깁니다. assign()은 `foo` 토픽의 0번, 1번 파티션처럼 파티션을 직접 고릅니다. subscribe()와 assign()은 동시에 사용할 수 없습니다.

## poll()

KafkaConsumer는 브로커가 레코드를 밀어 주는 push 방식이 아니라, 컨슈머가 직접 가져오는 poll 방식으로 동작합니다. `poll()`은 컨슈머 애플리케이션에게 브로커로부터 받아 온 레코드들을 반환하고, 샘플 코드는 `Duration.ofMillis(500)`을 넘겨 호출합니다.

![poll() 반복 — 컨슈머가 리더 파티션에서 레코드를 가져와 처리하고 다시 poll한다](images/08_poll-loop.svg)

그림에서 컨슈머는 맡은 파티션의 리더가 있는 브로커에서 레코드를 가져오고, 받은 `ConsumerRecords`를 처리한 뒤 다시 `poll()`을 호출합니다. 구체적인 동작은 사용하는 `group.protocol` 설정에 따라 다릅니다.

- CLASSIC(ClassicKafkaConsumer): 브로커에서 레코드들을 읽어 오고 오프셋을 커밋하는 등의 모든 과정이 동기로 진행됩니다.
- CONSUMER(AsyncKafkaConsumer): 브로커와의 통신을 포함한 대부분의 기능이 백그라운드 스레드에서 비동기로 진행됩니다.

### 필요한 처리 수행

`poll()`이 돌려준 `ConsumerRecords`를 for문으로 돌며 레코드마다 필요한 처리를 합니다. 샘플 코드는 레코드의 topic, partition, offset, key, value를 로그로 남기는 것으로 처리를 대신하였습니다.

## commit은 어디에?

샘플 코드를 다시 보면 commit을 호출하는 줄이 없습니다. `enable.auto.commit=true`이기 때문에 KafkaConsumer 내부에서 알아서 commit합니다. 이때도 commit이 일어나는 방식은 구현에 따라 다릅니다.

- CLASSIC(ClassicKafkaConsumer): `poll()` 메서드를 호출할 때 동기적으로 커밋합니다.
- CONSUMER(AsyncKafkaConsumer): 백그라운드 스레드에서 비동기적으로 커밋합니다.

## close()

`finally`의 `consumer.close()`는 컨슈머를 정리하며, 정리될 때까지 최대 30초간 기다립니다. `enable.auto.commit=true`라면 close 단계에서 아직 커밋되지 않은 레코드들을 커밋합니다.

## enable.auto.commit=false

`ENABLE_AUTO_COMMIT_CONFIG`를 `false`로 바꾸면 KafkaConsumer가 알아서 commit하지 않습니다. 이 경우 명시적으로 commit 처리를 해야 하고, 아래처럼 for문으로 레코드를 처리한 뒤 `consumer.commitSync()`를 호출합니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "broker0:9092,broker1:9092,broker2:9092",
   ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
   ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
   ConsumerConfig.GROUP_ID_CONFIG, "analyzer-group",
   ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false
);
KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props);
try {
   consumer.subscribe(List.of("logs"));
   while (true) {
       ConsumerRecords<String, String> rs = consumer.poll(Duration.ofMillis(500));
       for (ConsumerRecord<String, String> r : rs) {
           log.info("...", r.topic(), r.partition(), r.offset(), r.key(), r.value());
       }
       consumer.commitSync();
   }
} finally {
   consumer.close();
}
```

![commit이 일어나는 자리 — auto commit일 때와 commitSync()를 직접 부를 때](images/09_commit-where.svg)

그림의 오른쪽처럼 `false`이면 commit이 일어나는 자리는 코드에 적은 `commitSync()` 한 곳입니다.

오늘은 컨슈머와 컨슈머 그룹, 그리고 샘플 코드를 따라 bootstrap servers·deserializer·group ID·auto commit 설정과 KafkaConsumer 생성, subscribe(), poll(), close(), commit이 일어나는 자리까지 컨슈머의 기본 뼈대에 대해 정리하였습니다. 짧은 코드지만 commit 한 가지만 봐도 설정과 구현에 따라 일어나는 자리가 달라서, 코드에 보이지 않는 동작까지 알고 있어야 할 것 같습니다.

다음 글에서는 컨슈머 리밸런싱에 대해 정리하겠습니다.

참고 영상: [Kafka 7부: Consumer 기본기. 핵심 뼈대 잡기! (feat. group.id, subscribe(), group.protocol, etc)](https://youtube.com/live/Rx7gugcDW3I?feature=share)
