---
title: "컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup"
tags: ["Kafka","컨슈머 그룹","리밸런싱","Group Coordinator","Cooperative"]
summary: "새 컨슈머가 합류했을 때 Eager 방식 리밸런싱이 JoinGroup과 SyncGroup 요청으로 진행되는 과정을 group coordinator의 상태 변화와 대기 시간을 따라 정리하고, Eager의 문제점과 Cooperative의 2-phase 방식을 비교합니다."
---

이전에 [컨슈머 리밸런싱](../kafka-consumer-rebalancing/)에 대해 작성하였습니다. 그 글에서는 리밸런싱이 언제 일어나고 컨슈머의 비정상 상태를 어떻게 판단하는지를 정리했는데, 이번 글에서는 리밸런싱이 실제로 어떤 요청을 주고받으며 진행되는지 Eager 방식을 기준으로 따라가 보고, Cooperative 방식과의 차이까지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 예시로 쓰는 컨슈머 그룹과 클러스터 상황
- Eager 방식에서 리밸런싱이 진행되는 과정
- Eager 방식의 문제점
- Cooperative 방식과의 차이와 2-phase 방식

## 들어가기 전에

리밸런싱은 consumer group이 구독하는 topic(s)의 파티션들을 그룹 내의 consumer들에게 분배(재할당)하는 것을 말합니다. 3.7.0부터는 `group.protocol` 설정으로 Kafka consumer가 ClassicKafkaConsumer와 AsyncKafkaConsumer 중 하나로 동작할 수 있게 되었고, 4.0.0에서 정식 버전으로 포함되었습니다.

- `group.protocol=classic`: ClassicKafkaConsumer. 초기부터 존재했던 동기 방식의 consumer
- `group.protocol=consumer`: AsyncKafkaConsumer. 더 좋아진 비동기 방식의 신규 consumer

ClassicKafkaConsumer에는 파티션 할당 방식에 따라 Eager와 Cooperative 방식이 있습니다. 이 글은 `group.protocol=classic` 기준으로 설명합니다.

## 예시 상황

강의에서는 아래 상황을 예로 들어 설명합니다.

- analyzer-group이 `logs` 토픽을 subscribe하고 있습니다. `logs` 토픽의 파티션은 3개이고, logs-0의 리더는 Broker0, logs-1의 리더는 Broker1, logs-2의 리더는 Broker2에 있습니다.
- C1이 logs-0과 logs-2를, C2가 logs-1을 맡고 있습니다.
- Broker1이 analyzer-group의 group coordinator입니다.
- 컨슈머의 Heartbeat 스레드는 group coordinator에게 heartbeat 요청을 보냅니다.
- 호출 스레드는 `consumer.poll()`로 레코드들을 읽어 옵니다. poll() 내부에는 할당된 partition들이 있는 브로커로 FetchRequest를 보내서 레코드를 읽어 오는 코드가 있습니다.

![예시 상황 — C1·C2가 파티션 리더에서 Fetch하고, group coordinator인 Broker1에 heartbeat를 보낸다](images/01_current-state.svg)

여기에 새 컨슈머 C3가 합류하면서 리밸런싱이 필요해지는 상황을 따라가 보겠습니다.

## Eager 방식에서 리밸런싱 되는 과정

리밸런싱이 진행되는 동안 group coordinator가 관리하는 그룹 상태는 Stable → PreparingRebalance → CompletingRebalance → Stable 순서로 바뀝니다. 아래 단계들을 읽을 때 지금 어느 상태에 있는지를 같이 보면 따라가기 쉽습니다.

![그룹 상태 변화 — JoinGroup을 모으는 동안 PreparingRebalance, SyncGroup을 기다리는 동안 CompletingRebalance](images/02_group-state.svg)

PreparingRebalance는 JoinGroup 요청을 모으는 구간이고, CompletingRebalance는 SyncGroup 요청을 기다리는 구간입니다. 두 구간 모두 최대 대기 시간이 정해져 있는데, 각 단계에서 다시 정리하겠습니다.

### 1. 새로운 consumer가 합류

새로 합류한 컨슈머 C3는 아직 member id가 없습니다. 그래서 아래 순서로 진행됩니다.

1. 1차 JoinGroup 요청: C3가 group coordinator에게 JoinGroup을 요청합니다. 이 요청을 보내는 코드는 poll() 내부에 있습니다.
2. member id가 없으므로 coordinator는 응답에 `MEMBER_ID_REQUIRED` 에러를 반환합니다. 이때 coordinator가 발급한 새 member id도 같이 반환합니다.
3. 2차 JoinGroup 요청: C3는 발급받은 새 member id를 포함해서 다시 요청합니다.
4. group coordinator는 이 join 요청을 실제 합류 요청으로 판단하고, 그룹 상태를 리밸런싱을 해야 할 상태로 바꿉니다(Stable → PreparingRebalance). 그리고 2차 요청에 바로 응답하지 않고 대기 큐에 넣어 둡니다.

![새 컨슈머 합류 — member id를 발급받아 다시 JoinGroup을 보내면 coordinator가 PreparingRebalance로 바꾸고 대기 큐에 넣는다](images/03_new-member-join.svg)

1차 요청은 에러 응답을 바로 받지만, 2차 요청은 대기 큐에 C3_join으로 남아 다른 컨슈머들의 JoinGroup을 기다립니다.

### 2. 그룹 내 컨슈머의 리밸런싱 감지와 JoinGroup 요청

리밸런싱을 감지하는 시나리오는 여러 가지지만 강의에서는 Heartbeat로 설명합니다. C1 입장에서는 아래 순서대로 진행됩니다.

1. C1은 consume한 레코드를 비즈니스 로직으로 처리하는 중입니다.

```java
for (ConsumerRecord<String, String> r : rs) {
    // 컨슈머의 비즈니스 로직 처리!!
}
```

2. 백그라운드의 Heartbeat 스레드에서 Heartbeat 요청을 보냅니다.
3. group coordinator는 응답에 `REBALANCE_IN_PROGRESS` 에러를 반환합니다.
4. C1이 비즈니스 로직을 다 처리하고 다시 poll()을 호출합니다.

```java
while (true) {
    ConsumerRecords<String, String> rs = consumer.poll(...);
    ...
}
```

5. poll() 내부에서 리밸런싱이 필요하다는 것을 인지합니다.
6. 할당받았던 모든 partition들을 revoke합니다. 이때 `ConsumerRebalanceListener.onPartitionsRevoked()` 콜백이 호출됩니다. Cooperative 방식은 이 부분이 다르게 동작하는데, 뒤에서 정리하겠습니다.
7. 이미 할당받았던 member id를 포함해서 JoinGroup을 요청합니다.
8. group coordinator는 이 join 요청도 대기 큐에 넣고 응답을 보류합니다.

![기존 컨슈머의 감지 — Heartbeat 스레드가 REBALANCE_IN_PROGRESS를 받고, 호출 스레드가 다음 poll()에서 revoke 후 JoinGroup을 보낸다](images/04_member-detect-join.svg)

리밸런싱 소식은 Heartbeat 스레드가 먼저 받지만, revoke와 JoinGroup은 호출 스레드의 poll() 안에서 일어납니다. 그래서 C1은 처리 중이던 비즈니스 로직을 마치고 poll()을 다시 호출한 뒤에야 JoinGroup을 보냅니다. 대기 큐에는 이제 C3_join과 C1_join이 있습니다.

### 3. group coordinator는 JoinGroup 요청을 언제까지 기다리는가

coordinator가 JoinGroup 요청을 기다리는 시간은 아래와 같이 정해집니다.

- 최대 `max.poll.interval.ms`만큼 기다립니다. KafkaConsumer 내부 코드를 보면 기다리는 시간은 `rebalanceTimeoutMs`로 관리되는데, 이 값을 `max.poll.interval.ms`로 세팅합니다.
- consumer들의 `max.poll.interval.ms`가 다르다면 가장 큰 `max.poll.interval.ms`만큼을 최대로 기다립니다.
- coordinator가 기다리는 대상은 consumer group에 있던 기존 consumer들입니다. coordinator가 기다리는 동안 JoinGroup으로 합류하는 신규 컨슈머들은 이번 리밸런싱 과정에 같이 포함됩니다.

강의에서는 `max.poll.interval.ms`를 5분으로 두고 이 과정을 시간 축으로 그려 설명합니다.

![JoinGroup 대기 — C3의 JoinGroup으로 PreparingRebalance가 시작되고, C1·C2가 다음 poll()에서 JoinGroup을 보낼 때까지 최대 5분 기다린다](images/05_join-wait-timeline.svg)

C1과 C2는 poll()에서 Fetch를 하다가 Heartbeat 응답으로 REBALANCE_IN_PROGRESS(그림의 RIP)를 받고, 각자 비즈니스 로직을 마친 뒤 다음 poll()에서 JoinGroup을 보냅니다. 기존 멤버인 C1과 C2의 요청이 모두 대기 큐에 들어오면 coordinator는 더 기다리지 않습니다.

### 4. JoinGroup 요청이 다 모이면 JoinGroup 응답 전송

기존 멤버들이 모두 JoinGroup 요청을 보냈거나 rebalance timeout이 지나면, 그때까지 JoinGroup 요청을 보낸 컨슈머들이 이번 리밸런싱의 대상이 됩니다. 그룹 상태는 PreparingRebalance → CompletingRebalance로 바뀌고, coordinator는 대기 큐에 있던 JoinGroup 요청들에 응답을 내려 줍니다.

이때 leader consumer인지 follower consumer인지에 따라 응답이 조금 다릅니다.

- 공통: generation id, protocol, leader의 member id, 자신의 member id
- 차이: leader는 그룹 내 모든 consumer들의 정보(member id, metadata)를 받습니다. leader consumer가 토픽-파티션을 어떻게 할당할지 결정하기 때문입니다.

![JoinGroup 응답 — 공통 항목은 모두 받고, 리더만 그룹 내 모든 consumer 정보를 더 받는다](images/06_join-response.svg)

### 5. 리더는 언제 결정되나

리더는 JoinGroup 요청 단계가 마무리된 직후에 선정됩니다. 기준은 아래와 같습니다.

- 최초 리밸런싱 때는 JoinGroup을 가장 먼저 보낸 consumer가 리더가 됩니다.
- 이미 리더가 존재한다면 해당 리더를 유지합니다. 강의에서는 C1이 리더를 유지한다고 가정합니다.
- 리더가 있었으나 이번 리밸런싱에서 이탈했다면 동일하게 선착순으로 선정합니다.

![리더 선정 — 기존 리더가 남아 있으면 유지하고, 아니면 JoinGroup 선착순](images/07_leader-election.svg)

이 예에서는 C3가 JoinGroup을 가장 먼저 보냈지만, 기존 리더인 C1이 이번 리밸런싱에도 참여했기 때문에 C1이 리더로 남습니다.

### 6. 클라이언트(leader consumer) 주도의 파티션 할당

파티션 할당은 coordinator가 아니라 리더 컨슈머가 합니다. 리더는 JoinGroup response의 protocol에 명시된 방식으로 파티션을 할당합니다. protocol이 정해지는 과정은 아래와 같습니다.

- consumer는 `partition.assignment.strategy` 설정 값을 리스트로 가지고 있습니다. 디폴트는 [RangeAssignor class, CooperativeStickyAssignor class]입니다.
- JoinGroup 요청을 보낼 때 protocols 필드에 이 값을 담아서 보냅니다.
- group coordinator는 JoinGroup 요청을 보낸 모든 consumer들이 공통으로 가지는 protocol 중에 우선순위가 가장 높은 protocol을 선택합니다.

![protocol 결정 — 세 컨슈머 모두 디폴트 설정인 예시에서 공통 protocols 중 우선순위가 가장 높은 것을 고른다](images/08_protocol-select.svg)

### 7. consumer들의 SyncGroup 요청

리밸런싱에 참여 중인 모든 컨슈머는 coordinator로 SyncGroup 요청을 보냅니다.

- 팔로워는 JoinGroup response를 받고 이어서 바로 SyncGroup 요청을 보냅니다.
- 리더는 파티션을 할당한 뒤, 결정된 매칭을 SyncGroup 요청에 포함해서 보냅니다.
- coordinator는 할당 정보를 확인한 뒤 `__consumer_offsets`에 영속화하고, 이어서 그룹 상태를 CompletingRebalance → Stable로 바꿉니다.

coordinator가 SyncGroup 요청을 기다리는 시간도 정해져 있습니다. CompletingRebalance가 시작될 때부터 최대 `max.poll.interval.ms`만큼 기다리고, timeout이 발생하면 consumer에 문제가 있다고 판단해 리밸런싱이 다시 발생합니다.

### 8. SyncGroup 응답: consumer에게 할당된 파티션 정보를 전달

coordinator는 SyncGroup 응답에 해당 consumer에게 할당된 파티션 정보를 담아서 반환합니다. 다만 리더보다 먼저 SyncGroup 요청이 도착한 경우에는 coordinator에서 응답을 보류합니다.

- 가령 C3의 요청이 먼저 도착했다면, 리더(C1)의 SyncGroup 요청이 올 때까지 기다렸다가 C3에게 할당된 파티션 정보를 응답으로 내려 줍니다.
- 이후 C2의 요청이 도착했다면 이때는 파티션 할당 정보가 이미 확보된 상황이므로, C2에게 할당된 파티션 정보를 응답에 담아 바로 반환합니다.
- C1도 응답을 받습니다.

![SyncGroup — 리더보다 먼저 온 C3의 요청은 보류되고, 리더의 할당이 영속화된 뒤 각자 자기 파티션을 받는다](images/09_sync-group.svg)

### 9. SyncGroup 응답 처리

SyncGroup 응답을 받은 consumer들은 아래 순서대로 동작합니다.

1. `ConsumerRebalanceListener.onPartitionsAssigned()` 콜백을 호출합니다.
2. OffsetFetch: 할당된 파티션의 commit된 offset 정보를 알기 위해 group coordinator로 OffsetFetch 요청을 보냅니다.
3. Fetch: 할당된 파티션들의 리더 레플리카가 있는 브로커들에 요청을 보내서 commit된 offset부터 레코드를 fetch합니다.

그 뒤로는 다시 비즈니스 로직을 처리합니다. 리밸런싱이 끝나면 C1이 logs-0, C2가 logs-1, C3가 logs-2를 맡게 됩니다. C3를 예로 들면 OffsetFetch는 group coordinator인 Broker1로, Fetch는 logs-2의 리더가 있는 Broker2로 갑니다.

![SyncGroup 응답 처리 — onPartitionsAssigned 호출, coordinator에 OffsetFetch, 파티션 리더에 Fetch, 비즈니스 로직](images/10_after-sync.svg)

## Eager 방식의 문제점

Eager 방식에는 아래와 같은 문제가 있습니다.

1. poll()에서 JoinGroup/SyncGroup을 하는 동안 비즈니스 로직이 중단됩니다. 이 문제는 Cooperative에서도 남아 있고, `group.protocol=consumer`로 해결합니다.
2. consumer 하나라도 요청이 늦어지면 모두가 기다리게 됩니다. 이 문제도 Cooperative에서 남아 있고, `group.protocol=consumer`로 해결합니다.
3. revoke가 필수이기 때문에, 리밸런싱 전후로 파티션 할당에 차이가 없더라도 OffsetFetch, 컨슈머 내부의 포지션 조정, 메타데이터 업데이트 같은 불필요한 작업들을 수행합니다. 이 동안은 STW(Stop The World)가 되고, 특히 Stateful consumer에 치명적입니다. 이 문제는 Cooperative에서 해결합니다.

![Eager 리밸런싱 전체 — JoinGroup부터 Fetch까지 세 컨슈머 모두 비즈니스 로직이 멈춘다](images/11_eager-stop-timeline.svg)

앞에서 따라온 과정을 하나의 시간 축에 이으면, 세 컨슈머 모두 JoinGroup을 보낸 뒤 Fetch를 다시 할 때까지 비즈니스 로직(biz)을 처리하지 못합니다(1번 문제). 또한 C1과 C2는 할당이 바뀌지 않은 logs-0, logs-1도 revoke했기 때문에 다시 받은 뒤 OffsetFetch부터 다시 하는데, 3번 문제가 이 부분입니다.

## Cooperative와의 차이점

Eager와 Cooperative를 비교하면 아래와 같습니다.

| 항목 | Eager | Cooperative |
|------|-------|-------------|
| JoinGroup/SyncGroup 횟수 | 1회 | 2-phase 방식 |
| Revoke partitions | 모든 파티션들 | 할당이 바뀐 파티션들만 |
| onPartitionsRevoked() | 모든 파티션 | 넘겨줘야 할 파티션들만 |
| onPartitionsAssigned() | 모든 파티션 | 새로 추가된 파티션들만 |

Eager 대비 Cooperative의 장점은 할당이 바뀐 부분만 revoke한다는 점입니다.

### Cooperative의 2-phase 방식

Cooperative 방식은 JoinGroup/SyncGroup을 두 번에 나눠 진행합니다.

1. 첫 번째 JoinGroup/SyncGroup
   - 파티션 할당만 재조정해서 각 컨슈머에 할당된 파티션을 전달합니다.
   - 이때 이동해야 할 파티션들은 SyncGroup 응답 때 내려주지 않습니다.
   - 컨슈머는 SyncGroup 응답과 비교해서 기존 할당에서 제외된 것을 revoke합니다.
2. 비즈니스 로직 수행: 할당이 바뀌지 않은 파티션들은 컨슘해서 로직을 처리합니다. revoke된 파티션들만 컨슘을 중단합니다.
3. 두 번째 JoinGroup/SyncGroup
   - 할당이 바뀐 파티션들까지 포함해서 SyncGroup 응답 때 내려줍니다.
   - consumer는 새로 추가된 partition들만 추려서 추가 작업을 합니다.

Eager와 Cooperative에서 revoke되는 파티션을 그림으로 비교한 것은 [컨슈머 리밸런싱](../kafka-consumer-rebalancing/)에 정리하였습니다.

오늘은 새 컨슈머가 합류했을 때 Eager 방식 리밸런싱이 JoinGroup과 SyncGroup으로 진행되는 과정과, group coordinator가 각 단계에서 얼마나 기다리는지, 그리고 Eager의 문제점과 Cooperative의 2-phase 방식에 대해 정리하였습니다. 리밸런싱 동안 비즈니스 로직이 멈추는 문제는 Cooperative에서도 남아 있어서, 이를 해결한 `group.protocol=consumer` 방식을 이어서 보면 차이가 더 잘 보일 것 같습니다.

다음 글에서는 AsyncKafkaConsumer에 대해 정리하겠습니다.

참고 영상: [Kafka 9부: KafkaConsumer 리밸런싱 동작 심화. classic 기준 (feat. JoinGroup/SyncGroup, Eager vs Cooperative)](https://youtube.com/live/xi96cBaA5gs?feature=share)
