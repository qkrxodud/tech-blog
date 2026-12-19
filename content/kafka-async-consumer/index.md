---
title: "AsyncKafkaConsumer와 새 리밸런싱 프로토콜"
tags: ["Kafka","컨슈머 그룹","리밸런싱","AsyncKafkaConsumer","Group Coordinator"]
summary: "group.protocol=consumer로 동작하는 AsyncKafkaConsumer가 JoinGroup/SyncGroup 없이 멤버마다 점진적으로 리밸런싱하는 방식을 Eager·Cooperative와 비교하고, Uniform·Range assignor와 방식에 따라 달라지는 컨슈머·브로커 설정을 정리합니다."
---

이전에 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에 대해 작성하였습니다. 그 글에서는 ClassicKafkaConsumer의 Eager 방식이 JoinGroup과 SyncGroup으로 리밸런싱을 진행하는 과정과 Cooperative의 2-phase 방식을 다뤘는데, 이번 글에서는 `group.protocol=consumer`로 동작하는 AsyncKafkaConsumer가 리밸런싱을 어떻게 진행하는지, ClassicKafkaConsumer와 무엇이 다른지, 그리고 방식에 따라 적용되는 설정이 어떻게 달라지는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- `group.protocol`로 고르는 두 가지 컨슈머
- Eager, Cooperative, AsyncKafkaConsumer의 리밸런싱 흐름
- ClassicKafkaConsumer와 AsyncKafkaConsumer 비교
- AsyncKafkaConsumer의 Assignor(Uniform, Range)
- group.protocol에 따라 적용되는 Consumer 설정과 Broker 설정

## group.protocol로 고르는 두 가지 컨슈머

`group.protocol` 설정으로 컨슈머가 ClassicKafkaConsumer와 AsyncKafkaConsumer 중 하나로 동작한다는 것은 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 정리하였습니다. 두 값은 아래와 같습니다.

| group.protocol | 구현체 | 특징 |
|------|------|------|
| CLASSIC | ClassicKafkaConsumer | 초기부터 존재했던 동기 방식의 consumer |
| CONSUMER | AsyncKafkaConsumer | 더 좋아진 비동기 방식의 신규 consumer |

ClassicKafkaConsumer에는 파티션 할당 방식에 따라 Eager와 Cooperative 방식이 있고, 앞의 두 글은 이 ClassicKafkaConsumer를 기준으로 설명하였습니다. 이번 글은 `group.protocol=consumer` 기준으로 설명합니다.

![group.protocol — classic은 ClassicKafkaConsumer(Eager·Cooperative), consumer는 AsyncKafkaConsumer로 동작한다](images/01_group-protocol.svg)

## 세 방식의 리밸런싱 흐름

강의에서는 Confluent의 [KIP-848 소개 글](https://www.confluent.io/blog/kip-848-consumer-rebalance-protocol/)에 실린 그림으로 세 방식을 비교하였고, 아래 그림들은 그 그림을 이 블로그의 그림 형식으로 다시 그린 것입니다. 세 그림 모두 같은 상황입니다.

- Member A가 P1, P2, P3를, Member B가 P4, P5, P6를 맡고 있습니다.
- 여기에 Member C가 그룹에 합류합니다.
- 리밸런싱이 끝나면 Member A는 P1, P2를, Member B는 P4, P5를, Member C는 P3, P6를 맡게 됩니다.

### ClassicKafkaConsumer: Eager 방식

Member C가 합류하면 Member A와 Member B는 할당받은 파티션을 모두 스스로 revoke합니다. 그다음 세 멤버가 group coordinator와 JoinGroup 요청·응답을 주고받고, 이어서 SyncGroup 요청·응답을 주고받습니다. SyncGroup 응답으로 새 할당을 받은 뒤에야 각 멤버가 다시 파티션을 처리합니다.

![Eager 방식 — 모든 파티션을 내려놓고 JoinGroup과 SyncGroup이 끝날 때까지 세 멤버 모두 처리를 멈춘다](images/02_eager-timeline.svg)

실제로 주인이 바뀌는 파티션은 P3와 P6 두 개뿐인데도, JoinGroup부터 SyncGroup이 끝날 때까지(Processing paused) 그대로 남을 P1, P2, P4, P5까지 처리가 멈춥니다.

### ClassicKafkaConsumer: Cooperative 방식

Cooperative 방식은 리밸런싱을 두 번에 나눠 진행합니다.

1. 1st rebalance to revoke: JoinGroup과 SyncGroup을 한 번 주고받고, 옮겨야 할 P3와 P6만 revoke합니다. Member A는 P1, P2를, Member B는 P4, P5를 계속 처리합니다.
2. 2nd rebalance to assign: JoinGroup과 SyncGroup을 한 번 더 주고받고, revoke된 P3와 P6를 Member C에게 할당합니다.

![Cooperative 방식 — 첫 번째 리밸런싱에서 P3·P6만 내려놓고, 두 번째 리밸런싱에서 Member C에게 준다](images/03_cooperative-timeline.svg)

Eager와 달리 Member A와 Member B가 남는 파티션을 처리하는 동안 리밸런싱이 진행됩니다. 다만 JoinGroup/SyncGroup을 두 번 주고받아야 하고, 그 과정에 그룹의 모든 멤버가 참여한다는 점은 Eager와 같습니다. 각 단계에서 오가는 요청은 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 따라가 보았습니다.

### 새로운 AsyncKafkaConsumer 방식

AsyncKafkaConsumer에는 JoinGroup과 SyncGroup이 없습니다. 각 멤버는 group coordinator와 heartbeat를 주고받고, group coordinator가 정한 할당을 heartbeat 응답으로 전달받습니다. 그림에서 멤버와 할당 옆에 붙은 숫자는 할당의 epoch입니다.

![AsyncKafkaConsumer — 멤버마다 heartbeat로 새 할당을 받고, 내려놓은 파티션부터 새 주인에게 넘어간다](images/04_async-timeline.svg)

- epoch 0의 할당은 Member A가 P1, P2, P3, Member B가 P4, P5, P6입니다.
- Member C가 합류하면 group coordinator가 epoch 1의 할당을 새로 정합니다. Member A는 P1, P2, Member B는 P4, P5, Member C는 P3, P6입니다.
- Member A는 heartbeat로 새 할당을 전달받고 P3를 내려놓은 뒤 epoch 1이 됩니다.
- Member A가 P3를 내려놓은 뒤에야 Member C가 P3를 받습니다.

그림의 마지막 시점에서 Member B는 아직 epoch 0이고, P6는 내려놓아야 할 파티션으로 표시되어 있습니다. epoch 1의 할당대로라면 P6도 같은 방식으로 Member B가 내려놓은 뒤 Member C에게 넘어갑니다. 그룹 전체가 한꺼번에 멈추는 구간 없이, 멤버마다 자기 할당을 점진적으로 맞춰 가는 방식입니다.

## ClassicKafkaConsumer와 AsyncKafkaConsumer 비교

두 컨슈머를 항목별로 비교하면 아래와 같습니다.

| 항목 | ClassicKafkaConsumer: Eager | ClassicKafkaConsumer: Cooperative | AsyncKafkaConsumer |
|------|------|------|------|
| Rebalance protocol | Eager | Cooperative | Consumer(?) |
| Assignor | Range, Round Robin, Sticky | CooperativeSticky | Uniform, Range (둘 다 Sticky) |
| 리밸런싱 과정 | JoinGroup/SyncGroup | 2-phase JoinGroup/SyncGroup | JoinGroup/SyncGroup 방식 폐지, coordinator에 의해 각 멤버가 점진적으로 진행 |
| Revoke | 모든 partitions | 할당이 바뀌는 partitions만 | 할당이 바뀌는 partitions만 |
| STW 존재 유무 | 긴 STW | 감소된 STW | 없음 |
| group.protocol | Classic | Classic | Consumer |
| Partition 할당 주체 | Client-side: Leader Consumer | Client-side: Leader Consumer | Server-side: Group Coordinator |
| Thread | 애플리케이션 스레드: poll() 호출로 Fetch, JoinGroup, SyncGroup 등 처리 / Heartbeat 스레드: 생존 신고 | (Eager와 같음) | 애플리케이션 스레드: Consumer API 호출/콜백 처리 / Network 스레드: 모든 네트워크 통신 담당 |
| 그룹 리밸런싱 프로토콜 | JoinGroup, SyncGroup, Heartbeat, etc | (Eager와 같음) | ConsumerGroupHeartbeat로 일원화 |
| Static membership | 기능 자체는 동일 (구현에서 차이는 존재) | (공통) | (공통) |

표에서 차이가 가장 크게 드러나는 네 항목을 따로 모으면 아래와 같습니다.

![Eager, Cooperative, AsyncKafkaConsumer — Revoke 범위, STW, 할당 주체, 리밸런싱 요청 비교](images/05_classic-vs-async-grid.svg)

AsyncKafkaConsumer의 Rebalance protocol 이름은 강의 자료에도 물음표가 붙은 채로 적혀 있습니다. 표에서 Eager의 Range, AsyncKafkaConsumer의 Uniform, `group.protocol`의 Classic은 기본값으로, 뒤에서 볼 설정 표의 기본값(`[RangeAssignor class, CooperativeStickyAssignor class]`, `[uniform, range]`)과 같습니다. Static membership은 두 컨슈머에서 기능 자체는 동일하고, 구현에서 차이가 있습니다.

리밸런싱 과정, Revoke, STW 항목은 앞의 세 그림에서 본 내용입니다. 아래에서는 나머지 항목 중 그림으로 보면 차이가 잘 드러나는 세 가지를 정리하겠습니다.

### Partition 할당 주체

ClassicKafkaConsumer에서는 파티션 할당을 클라이언트 쪽에서 계산합니다. 그룹의 Leader Consumer가 할당을 정해서 group coordinator에게 넘깁니다. AsyncKafkaConsumer에서는 서버 쪽인 Group Coordinator가 직접 할당을 정합니다.

![Partition 할당 주체 — Classic은 Leader Consumer가, Async는 Group Coordinator가 할당을 정한다](images/06_assignment-owner.svg)

Leader Consumer가 할당을 정하는 과정은 [컨슈머 리밸런싱 심화: JoinGroup과 SyncGroup](../kafka-rebalancing-deep-dive/)에서 JoinGroup 응답과 SyncGroup 요청을 따라가며 정리하였습니다. AsyncKafkaConsumer에서는 이 계산이 브로커로 옮겨 갔기 때문에, 뒤에서 볼 것처럼 assignor를 고르는 설정도 브로커 쪽 설정으로 바뀌었습니다.

### Thread

ClassicKafkaConsumer는 애플리케이션 스레드가 `poll()`을 호출할 때 Fetch, JoinGroup, SyncGroup 등을 처리하고, 별도의 Heartbeat 스레드가 생존 신고를 맡습니다. AsyncKafkaConsumer는 애플리케이션 스레드가 Consumer API 호출과 콜백 처리만 맡고, 모든 네트워크 통신은 Network 스레드가 담당합니다.

![Thread — Classic은 애플리케이션 스레드가 poll()에서 요청을 보내고, Async는 Network 스레드가 모든 통신을 맡는다](images/07_threads.svg)

### 그룹 리밸런싱 프로토콜

ClassicKafkaConsumer는 그룹에 참여하고 할당을 받고 생존을 알리기 위해 JoinGroup, SyncGroup, Heartbeat 등 여러 종류의 요청을 씁니다. AsyncKafkaConsumer는 이것을 ConsumerGroupHeartbeat 하나로 일원화했습니다.

![그룹 리밸런싱 프로토콜 — JoinGroup·SyncGroup·Heartbeat가 ConsumerGroupHeartbeat 하나로 합쳐졌다](images/08_group-protocol-requests.svg)

앞의 AsyncKafkaConsumer 흐름에서 멤버가 새 할당을 heartbeat 응답으로 전달받은 것도 이 때문입니다.

## AsyncKafkaConsumer의 Assignor

AsyncKafkaConsumer에서는 Uniform Assignor와 Range Assignor를 쓸 수 있습니다.

| 항목 | Uniform Assignor | Range Assignor |
|------|------|------|
| 공통 | 둘 다 Sticky를 추구. 즉, 리밸런싱 중 파티션 이동 최소화를 추구 | (공통) |
| 유사한 assignor (ClassicKafkaConsumer) | Sticky assignor | Range assignor |
| 동작 방식 | 그룹이 구독하는 모든 토픽의 전체 파티션을 모아 컨슈머 멤버들에게 가장 균등한 수량으로 분배 | 각 토픽 단위로 파티션을 번호 순서대로 나열하고 컨슈머들도 정렬한 뒤, 연속된 파티션 구간(Range)으로 나누어 할당 |
| 특징 | 그룹 내 컨슈머들이 모두 같은 토픽을 구독하는지 아니면 다른 토픽을 구독하는지 여부와 상관 없이 최적화된 방법으로 균등하게 파티션을 할당 | 코파티셔닝(Co-partitioning) 보장: 파티션 수가 동일한 여러 토픽을 함께 구독할 때, 동일한 번호의 파티션은 동일한 컨슈머 멤버에 배정되도록 보장 |

두 assignor의 차이는 같은 파티션을 어떤 단위로 나누는지에서 드러납니다. 아래 그림은 파티션이 3개씩인 Topic A, Topic B를 컨슈머 둘이 구독하는 예시입니다.

![Uniform과 Range — 전체 파티션을 균등하게 나눌지, 토픽마다 연속 구간으로 나눌지(예시)](images/09_uniform-vs-range.svg)

Uniform은 두 토픽의 파티션 6개를 모아 3개씩 나눕니다. Range는 토픽마다 따로 구간을 자르기 때문에 수량은 고르지 않을 수 있지만, Topic A와 Topic B에서 번호가 같은 파티션이 항상 같은 컨슈머에게 갑니다. 이것이 코파티셔닝입니다.

코파티셔닝이 되기 위한 조건은 아래와 같습니다.

- 파티션 수가 동일한 여러 토픽을 함께 구독
- 동일한 파티셔너를 사용
- 동일한 레코드 키로 저장

코파티셔닝은 여러 토픽의 레코드를 Join 해서 처리해야 하는 경우에 필요합니다.

![코파티셔닝 — 같은 키의 레코드가 두 토픽의 같은 번호 파티션에 저장되고, 그 파티션들이 한 컨슈머에게 간다(예시)](images/10_co-partitioning.svg)

같은 파티셔너와 같은 키를 쓰면 두 토픽에서 같은 키의 레코드가 같은 번호의 파티션에 저장됩니다. 여기에 Range Assignor가 같은 번호의 파티션을 같은 컨슈머에게 배정하므로, 한 컨슈머 안에서 두 토픽의 레코드를 Join 할 수 있습니다.

## group.protocol에 따라 적용되는 Consumer 설정

`group.protocol`에 따라 컨슈머에서 쓸 수 있는 설정이 다릅니다. 괄호 안은 기본값입니다.

| 설정 | group.protocol=classic | group.protocol=consumer | broker 측으로 대체된 설정 |
|------|------|------|------|
| `heartbeat.interval.ms` (3 seconds) | ✅ | ❌ | `group.consumer.heartbeat.interval.ms` (5 seconds) |
| `session.timeout.ms` (45 seconds) | ✅ | ❌ | `group.consumer.session.timeout.ms` (45 seconds) |
| `partition.assignment.strategy` (`[RangeAssignor class, CooperativeStickyAssignor class]`) | ✅ | ❌ | `group.consumer.assignors` (`[uniform, range]`) |
| `group.remote.assignor` (null) | ❌ | ✅ | - |

ClassicKafkaConsumer에서 컨슈머마다 정하던 heartbeat 주기, session timeout, 할당 전략은 AsyncKafkaConsumer에서 쓸 수 없고, 브로커 쪽 설정으로 대체되었습니다.

![Consumer 설정 — classic에서 컨슈머가 정하던 세 설정이 consumer에서는 브로커 설정으로 옮겨 갔다](images/11_consumer-config-moved.svg)

AsyncKafkaConsumer에서 새로 쓸 수 있는 컨슈머 설정은 `group.remote.assignor`입니다.

- broker 쪽에서 사용할 assignor를 지정합니다.
- 만약 별도로 지정하지 않으면 group coordinator는 `group.consumer.assignors`에서 설정된 첫 번째 assignor를 선택합니다.

![group.remote.assignor — 지정하면 그 assignor를, 지정하지 않으면 group.consumer.assignors의 첫 번째를 쓴다](images/12_remote-assignor.svg)

기본값으로는 `group.remote.assignor`가 null이고 `group.consumer.assignors`가 `[uniform, range]`이므로, 별도로 지정하지 않으면 uniform이 선택됩니다.

## group.protocol에 따라 적용되는 Broker 설정

브로커 설정도 `group.protocol`에 따라 적용되는 것이 나뉩니다. 괄호 안은 기본값입니다.

| 설정 | group.protocol=classic | group.protocol=consumer | 설명 |
|------|------|------|------|
| `group.min\|max.session.timeout.ms` (6 seconds \| 30 minutes) | ✅ | ❌ | session timeout으로 허용 가능한 최소\|최대 시간 |
| `group.initial.rebalance.delay.ms` (3 seconds) | ✅ | ❌ | 최초 리밸런스 때 새 멤버 합류 대기 시간 |
| `group.max.size` (Integer.MAX_VALUE) | ✅ | ❌ | Classic 그룹에 참여할 수 있는 최대 멤버 수 |
| `group.consumer.heartbeat.interval.ms` (5 seconds) | ❌ | ✅ | 컨슈머 생존 신고 주기 |
| `group.consumer.min\|max.heartbeat.interval.ms` (5 seconds \| 15 seconds) | ❌ | ✅ | 컨슈머 생존 신고의 최소\|최대 주기 |
| `group.consumer.session.timeout.ms` (45 seconds) | ❌ | ✅ | 컨슈머 장애 판단을 위한 timeout 시간 |
| `group.consumer.min\|max.session.timeout.ms` (45 seconds \| 1 minutes) | ❌ | ✅ | session timeout으로 허용 가능한 최소\|최대 시간 |
| `group.consumer.assignors` (`[uniform, range]`) | ❌ | ✅ | group coordinator의 파티션 할당 전략 |
| `group.consumer.max.size` (Integer.MAX_VALUE) | ❌ | ✅ | Consumer 그룹에 참여할 수 있는 최대 멤버 수 |

`group.consumer.`로 시작하는 설정이 `group.protocol=consumer`에 적용되는 브로커 설정입니다. 앞의 Consumer 설정 표에서 broker 측으로 대체되었다고 한 세 설정도 여기에 들어 있습니다.

![Broker 설정 — classic과 consumer 그룹의 session timeout·heartbeat 주기 범위와 기본값](images/13_broker-timeout-range.svg)

같은 session timeout이라도 Classic 그룹은 6 seconds에서 30 minutes까지 허용하고, Consumer 그룹은 45 seconds에서 1 minutes까지 허용합니다. Consumer 그룹의 heartbeat 주기는 5 seconds에서 15 seconds 사이이고 기본값은 5 seconds입니다.

오늘은 `group.protocol=consumer`로 동작하는 AsyncKafkaConsumer가 JoinGroup/SyncGroup 없이 heartbeat만으로 멤버마다 점진적으로 리밸런싱하는 방식을 Eager, Cooperative와 비교하고, 파티션 할당 주체와 스레드 구조의 차이, Uniform·Range assignor, 그리고 방식에 따라 달라지는 컨슈머·브로커 설정에 대해 정리하였습니다. 할당 계산과 주요 타임아웃 설정이 브로커 쪽으로 옮겨 갔기 때문에, AsyncKafkaConsumer로 바꿀 때는 컨슈머 설정만이 아니라 브로커 설정도 함께 확인해야 할 것 같습니다.

다음 글에서는 카프카의 Offset Commit에 대해 정리하겠습니다.

참고 영상: [Kafka 10부: 새로운 AsyncKafkaConsumer!! (v4.0.0 부터 정식 포함) 기존 컨슈머와는 어떤 차이가 있을까요??](https://youtube.com/live/tX7mKWerkws?feature=share)
