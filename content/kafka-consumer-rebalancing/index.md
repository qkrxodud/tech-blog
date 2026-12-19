---
title: "컨슈머 리밸런싱"
tags: ["Kafka","컨슈머 그룹","리밸런싱","Group Coordinator","Static Membership"]
summary: "컨슈머 리밸런싱이 일어나는 경우, heartbeat와 두 타임아웃으로 비정상 컨슈머를 판단하는 방식, 파티션 할당 전략 네 가지, static membership으로 배포 때 리밸런싱을 줄이는 방법을 정리합니다."
---

이전에 [카프카 컨슈머 뼈대 잡기](../kafka-consumer-skeleton/)에 대해 작성하였습니다. 그 글에서는 샘플 코드를 따라 KafkaConsumer의 기본 뼈대를 정리했는데, 그룹 안의 파티션 할당이 바뀌는 시점과 방식은 다루지 않았습니다. 이번 글에서는 컨슈머 그룹 안에서 파티션을 다시 나누는 리밸런싱에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 리밸런싱이 일어나는 경우
- 컨슈머의 비정상 상태 판단 조건: heartbeat, session.timeout.ms, max.poll.interval.ms
- 비정상 상태를 감안한 개발
- 파티션 할당 전략: RangeAssignor, RoundRobinAssignor, StickyAssignor, CooperativeStickyAssignor
- 컨슈머 배포 시 리밸런싱과 static membership

## 리밸런싱이란

리밸런싱은 consumer group이 구독하는 topic(들)의 파티션들을 그룹 안의 consumer들에게 분배(재할당)하는 것을 말합니다.

- 같은 `group.id`를 가진 consumer들이 topic을 `subscribe()` 해야 자동 리밸런싱의 이점을 누릴 수 있습니다.
- 리밸런싱은 consumer group 단위로 이루어집니다.

![리밸런싱 — 파티션이 늘어나면 그룹 안의 컨슈머에게 다시 나눈다](images/01_rebalancing-partition-added.svg)

그림은 `analyzer-group`이 `logs` 토픽을 구독하는 상황입니다. 처음에는 파티션 두 개를 컨슈머 두 개가 하나씩 맡고 있다가, `logs-2` 파티션이 추가되면 리밸런싱이 일어나 새 파티션도 그룹 안의 컨슈머 중 하나에게 할당됩니다.

## 리밸런싱은 언제 일어나는가

리밸런싱이 일어나는 경우는 아래와 같습니다.

- topic에 partition이 추가될 때
- consumer가 consumer group에 추가될 때
- consumer가 consumer group에서 정상적으로 이탈할 때
- `subscribe()` 대상 topic을 바꿨을 때
- consumer가 비정상 상태에 빠졌다고 판단될 때

![리밸런싱이 일어나는 다섯 가지 경우](images/02_rebalancing-triggers.svg)

앞의 네 가지는 그룹 구성이 바뀐 경우이고, 마지막은 컨슈머에 문제가 생긴 경우입니다. 모두가 자는 밤에 컨슈머 하나에 장애가 나더라도, 그룹이 이를 알아채고 남은 컨슈머에게 파티션을 다시 나눠 주어야 처리가 멈추지 않습니다. 그래서 카프카가 컨슈머의 비정상 상태를 어떻게 판단하는지가 중요합니다.

## 컨슈머의 비정상 상태 판단 조건

여기서부터는 `group.protocol=classic` 기준으로 설명합니다. 컨슈머의 상태 판단에 집중하기 위해 그림에서도 `logs` 토픽은 생략합니다.

### 조건 1. heartbeat와 session.timeout.ms

`heartbeat.interval.ms`(기본 3초)는 consumer가 브로커(group coordinator)에게 heartbeat를 전송하는 주기입니다.

- 0.10.1 이전까지는 `poll()` 호출에 종속되어 heartbeat를 전송하였습니다.
- 0.10.1부터는 백그라운드 스레드(Heartbeat Thread)에서 전송합니다(KIP-62).
- heartbeat는 group coordinator에게 전송합니다.

Group coordinator(= consumer coordinator)는 consumer group의 heartbeat 감지, 오프셋 커밋 저장, 리밸런싱을 총괄하는 브로커입니다. 어떤 브로커가 특정 컨슈머 그룹의 group coordinator가 되는지는 아래 규칙으로 정해집니다.

- `hash(group.id) % __consumer_offsets의 파티션 수` 번째 파티션의 리더가 있는 브로커
- `__consumer_offsets`의 파티션 수는 브로커 측 설정인 `offsets.topic.num.partitions`로 정하고, 기본값은 50입니다.

![group coordinator — group.id의 해시로 __consumer_offsets 파티션을 고르고, 그 리더 브로커가 맡는다](images/03_group-coordinator.svg)

예를 들어 `hash("analyzer-group")`이 125라면 125 % 50 = 25이므로, `__consumer_offsets-25`의 리더가 있는 브로커가 coordinator가 됩니다. 그림에서는 그 리더가 Broker1에 있으므로, Broker1이 `analyzer-group`의 group coordinator 역할을 수행합니다. 그룹의 컨슈머들은 모두 이 Broker1에게 heartbeat를 보냅니다. [카프카 컨슈머 뼈대 잡기](../kafka-consumer-skeleton/)에서 commit이 groupId 해시로 정한 `__consumer_offsets` 파티션에 모인다고 했는데, 그 파티션의 리더가 있는 브로커가 바로 이 coordinator입니다.

`session.timeout.ms`(기본 45초)는 group coordinator가 이 기간 동안 consumer로부터 heartbeat를 받지 못하면, consumer에 문제가 생겼다고 판단하고 group에서 제거한 뒤 리밸런싱을 수행하는 기준입니다. 이 조건을 감시하는 역할은 broker(group coordinator) 쪽에 있습니다.

![session.timeout.ms — heartbeat가 끊기면 coordinator가 컨슈머를 그룹에서 제거한다](images/04_heartbeat-session-timeout.svg)

그림에서 컨슈머 세 개는 Heartbeat Thread로 3초마다 coordinator에게 heartbeat를 보냅니다. 그중 하나의 heartbeat가 45초 동안 오지 않으면, coordinator는 그 컨슈머를 그룹에서 빼고 리밸런싱을 시작합니다.

### 조건 2. max.poll.interval.ms

`max.poll.interval.ms`(기본 5분)는 consumer가 이 기간 동안 `poll()`을 호출하지 않으면, consumer 스스로 정상적으로 consume할 수 없는 상태라고 판단하는 기준입니다.

- 이때 consumer는 group coordinator에게 그룹에서 제외해 달라는 요청을 보냅니다. static membership인 경우에는 heartbeat 전송만 중단합니다.
- 제외 요청을 받은 group coordinator는(혹은 heartbeat가 session timeout 기간만큼 오지 않으면) 해당 컨슈머를 그룹에서 제거하고 리밸런싱을 수행합니다.
- 이 조건을 감시하는 역할은 consumer 쪽에 있습니다. 백그라운드 스레드(Heartbeat Thread)가 마지막 `poll()` 호출 시간을 기준으로 감시합니다(KIP-62).

![max.poll.interval.ms — poll()이 멈추면 컨슈머가 스스로 그룹에서 빠진다](images/05_max-poll-interval.svg)

그림에서 컨슈머의 메인 스레드가 레코드를 처리하느라 5분 넘게 `poll()`을 호출하지 못하면, 같은 컨슈머 안의 Heartbeat Thread가 이를 알아채고 coordinator에게 제외 요청을 보냅니다. coordinator는 요청을 받아 컨슈머를 그룹에서 제거하고 리밸런싱을 시작합니다.

두 조건은 누가 감시하는지가 다릅니다.

![두 조건 비교 — session.timeout.ms는 브로커가, max.poll.interval.ms는 컨슈머가 감시한다](images/06_two-conditions.svg)

`session.timeout.ms`는 heartbeat가 도착하지 않는 것을 브로커가 보고 판단하고, `max.poll.interval.ms`는 `poll()` 호출이 멈춘 것을 컨슈머가 스스로 보고 판단합니다. 그래서 Heartbeat Thread가 heartbeat를 잘 보내고 있어도, 메인 스레드의 처리가 오래 걸리면 두 번째 조건에 걸려 그룹에서 빠질 수 있습니다.

## 비정상 상태를 감안한 개발

컨슈머는 정상이었는데도 리밸런싱이 되는 시나리오가 있습니다.

- 네트워크 등의 이슈로 heartbeat가 전달되지 않은 경우(`session.timeout.ms`)
- 특정 레코드를 처리하는 데 시간이 너무 오래 걸린 경우(`max.poll.interval.ms`)

이전 컨슈머가 커밋을 하지 않았는데 리밸런싱이 되었다면, 새로 할당받은 컨슈머가 같은 레코드를 중복 처리할 가능성이 있습니다.

![리밸런싱 뒤 중복 처리 — 커밋 전에 파티션이 넘어가면 같은 레코드를 다시 읽는다](images/07_duplicate-after-rebalance.svg)

그림에서 C1은 레코드를 처리했지만 커밋하기 전에 그룹에서 빠졌습니다. 파티션을 새로 받은 C2는 마지막으로 커밋된 offset부터 읽기 때문에, C1이 이미 처리한 레코드를 한 번 더 처리하게 됩니다.

그러므로 컨슈머 로직은 멱등성을 보장하도록 구현하는 것이 중요합니다. 리밸런싱 때문만이 아니더라도 중요한 부분입니다. 앞 글의 샘플 코드로 보면, 레코드를 처리하는 반복문 안이 멱등성을 지켜야 하는 자리입니다.

```java
Map<String, Object> props = Map.of(
   ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "brok0:9092,brok1:9092,brok2:9092",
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
           // 여기에 컨슈머 로직. 멱등성 보장되도록 구현!!
       }
       consumer.commitSync();
   }
} finally {
   consumer.close();
}
```

## 파티션은 어떻게 할당되는가

`partition.assignment.strategy`는 리밸런싱 때 토픽 파티션들을 컨슈머에게 어떻게 나눌지 지정하는 설정입니다. 기본값은 `[RangeAssignor class, CooperativeStickyAssignor class]`입니다.

| Assignor | 설명 | Protocol |
|------|------|------|
| RangeAssignor (0.9.0+) | 토픽마다 파티션을 번호순으로, 컨슈머를 이름순으로 정렬한 뒤 연속 구간(range)으로 잘라 할당 | Eager |
| RoundRobinAssignor (0.9.0+) | 구독 중인 모든 토픽 파티션을 한 리스트로 모은 뒤 컨슈머에게 한 개씩 돌아가며 할당 | Eager |
| StickyAssignor (0.11.0+) | 최대한 균등하게 분배하되, 리밸런스 때 기존 할당을 가능한 한 유지(sticky) | Eager |
| CooperativeStickyAssignor (2.4.0+) | Sticky처럼 기존 할당 유지 로직을 그대로 쓰면서 리밸런스 방식을 Cooperative로 전환 | Cooperative |

Protocol 열의 두 방식은 아래와 같습니다.

- Eager: 모든 consumer가 partition 소유권을 내려놓는(revoke) STW 방식
- Cooperative: 이동할 파티션만 내려놓는 incremental(증분) 방식이고, STW가 없습니다.

![Eager와 Cooperative — 모두 내려놓을지, 옮길 파티션만 내려놓을지](images/08_eager-vs-cooperative.svg)

아래에서는 Topic A(파티션 5개)와 Topic B(파티션 4개)를 구독하는 그룹에 C1~C3가 있다가 C4가 합류하는 상황으로 네 가지 할당 전략을 비교합니다. 그림에서 `A0`은 Topic A의 Partition_0을 뜻합니다.

### RangeAssignor

토픽마다 따로 연속 구간을 잘라 나눕니다. 컨슈머가 셋일 때 Topic A의 파티션 5개는 2·2·1개로, Topic B의 파티션 4개는 2·1·1개로 나뉩니다.

![RangeAssignor — 토픽마다 연속 구간으로 잘라 할당](images/09_range-assignor.svg)

C4가 합류하면 모든 컨슈머가 소유권을 내려놓고(STW), 컨슈머 네 개를 기준으로 다시 나눕니다. Topic A는 2·1·1·1개, Topic B는 1·1·1·1개로 나뉘어 C1이 3개, 나머지가 2개씩을 맡습니다.

### RoundRobinAssignor

두 토픽의 파티션을 한 리스트로 모은 뒤, 컨슈머에게 한 개씩 돌아가며 할당합니다.

![RoundRobinAssignor — 모든 파티션을 한 줄로 세워 돌아가며 할당](images/10_roundrobin-assignor.svg)

컨슈머가 셋일 때는 3·3·3개로 고르게 나뉩니다. C4가 합류하면 역시 모든 컨슈머가 소유권을 내려놓은 뒤 처음부터 다시 돌아가며 나누기 때문에, 그림에서는 9개 중 6개 파티션의 주인이 바뀝니다.

### StickyAssignor

최초 할당은 RoundRobin과 매우 비슷합니다. 차이는 리밸런스 때 드러납니다.

![StickyAssignor — 기존 할당을 최대한 유지하고 필요한 만큼만 옮긴다](images/11_sticky-assignor.svg)

C4가 합류하면 Eager 방식이라 소유권을 모두 내려놓기는 하지만, 다시 나눌 때 기존 할당을 최대한 유지합니다. C1과 C2에서 파티션을 하나씩 떼어 C4에 주고, 나머지는 원래 주인에게 그대로 돌아갑니다. 결과는 2·2·3·2개이고, 9개를 네 컨슈머에게 나누므로 더 이상 균등하게 분배하기는 어렵습니다. 변화가 최소화되기 때문에 그만큼 리밸런싱이 빨리 끝납니다.

### CooperativeStickyAssignor

할당 결과는 StickyAssignor와 같은데, 그룹 전체가 멈추는 STW가 없습니다.

![CooperativeStickyAssignor — 옮길 두 파티션만 잠시 멈춘다](images/12_cooperative-sticky.svg)

그림에서 소유권을 내려놓는 것은 C4로 옮겨 갈 `A0`과 `A1` 두 파티션뿐입니다. 이 두 파티션만 일시적으로 consume이 중단되고, 나머지 파티션은 원래 컨슈머가 계속 처리합니다.

## Consumer 배포 시 리밸런싱

컨슈머가 세 개인 그룹을 한 대씩 롤링 배포하면 리밸런싱은 모두 여섯 번 일어납니다.

![롤링 배포 — 컨슈머마다 LeaveGroup과 JoinGroup에서 한 번씩, 모두 여섯 번](images/13_rolling-deploy.svg)

컨슈머 하나를 내리면 LeaveGroup을 보내 그룹에서 빠지면서 리밸런싱이 한 번 일어나고, 새 버전이 올라와 JoinGroup으로 다시 들어오면서 한 번 더 일어납니다. 컨슈머 세 개를 차례로 배포하므로 3 × 2 = 6번입니다.

정상적인 배포 과정에서 매번 리밸런싱이 일어나면 불필요한 비용이 듭니다.

- 리밸런싱 조율 비용(CPU, Network 등)
- Eager 프로토콜을 사용할 때 Consumer group 전체의 STW 비용
- 상태 및 메타데이터 재구축 비용

이 문제의 해결 방법이 static membership이고, v2.3.0부터 사용할 수 있습니다.

## Static membership

`group.instance.id`(기본값 null)를 설정하면 static membership으로 동작합니다. 이 값은 컨슈머마다 유니크하게 지정해야 하며, 같은 그룹 안에서만 유니크하면 됩니다.

`group.instance.id`가 없으면 dynamic membership으로 동작합니다.

- group coordinator가 `member.id`를 발급합니다.
- 컨슈머가 재시작하면 새로운 `member.id`를 발급합니다.
- 같은 컨슈머가 재시작한 경우라도 다른 컨슈머로 인지합니다.

`group.instance.id`가 있으면 static membership으로 동작합니다.

- consumer가 종료될 때 LeaveGroup을 전송하지 않습니다. 즉, 즉각적인 리밸런싱이 일어나지 않습니다.
- group coordinator는 해당 컨슈머가 아직 살아 있다고 간주합니다.
- `session.timeout.ms`가 만료되기 전에 컨슈머가 다시 시작하면, group coordinator는 `group.instance.id`를 보고 같은 컨슈머로 인지하고 여전히 정상 상태로 파악해 리밸런싱하지 않습니다.
- `session.timeout.ms`가 만료되기 전에 재시작에 실패하면 리밸런싱이 일어납니다.

![dynamic과 static membership — 재시작한 컨슈머를 같은 컨슈머로 알아보는지](images/14_dynamic-vs-static.svg)

그림의 위쪽 dynamic membership에서는 재시작한 컨슈머가 새 `member.id`를 받아 다른 컨슈머가 되므로 내릴 때와 올릴 때 리밸런싱이 일어납니다. 아래쪽 static membership에서는 같은 `group.instance.id`로 돌아오면 리밸런싱 없이 이어서 처리합니다.

그렇다면 `session.timeout.ms`는 어느 정도가 적당할지 고민이 됩니다.

- 컨슈머 재시작 시간보다는 넉넉해야 합니다.
- 컨슈머가 비정상 상태일 때는 최대한 빠르게 리밸런싱이 될 수 있어야 합니다. 카프카에 레코드가 계속 쌓이는데 컨슈머가 따라가지 못하면 안 되기 때문입니다.
- 기본값은 45초이고, 강의에서는 AI에게 물어본 값으로 60~120초 정도를 언급하였습니다.

![session.timeout.ms 범위 — 재시작 시간보다 길고, 허용 가능한 적체 시간보다 짧게](images/15_session-timeout-range.svg)

정리하면 `배포/재시작 p99 + 여유 < session.timeout.ms < 허용 가능한 레코드 적체 시간`이 되도록 잡으면 됩니다.

오늘은 컨슈머 리밸런싱이 일어나는 경우와 heartbeat·`session.timeout.ms`·`max.poll.interval.ms`로 컨슈머의 비정상 상태를 판단하는 방식, 파티션 할당 전략 네 가지, 그리고 롤링 배포 때 반복되는 리밸런싱을 static membership으로 줄이는 방법에 대해 정리하였습니다. 컨슈머가 정상이어도 리밸런싱은 언제든 일어날 수 있어서, 할당 전략과 타임아웃 값을 정하는 것과 함께 컨슈머 로직을 멱등하게 만드는 것까지 챙겨야 할 것 같습니다.

다음 글에서는 컨슈머 리밸런싱을 좀 더 깊이 정리하겠습니다.

참고 영상: [Kafka 8부: Consumer Rebalancing! (feat. static membership, sticky assignor, group.protocol)](https://youtube.com/live/0_yAh6ee3_M?feature=share)
