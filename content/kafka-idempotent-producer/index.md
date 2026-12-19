---
title: "Idempotent Producer의 중복 방지와 순서 보장"
tags: ["Kafka","프로듀서","Idempotent Producer","멱등성","재시도","sequence number"]
summary: "프로듀서가 내부적으로 재시도할 때 레코드가 중복으로 기록되는 경우와, Idempotent Producer가 Producer ID와 sequence number로 중복을 막고 순서를 지키는 방법, 디폴트 설정과 보장 범위의 한계를 정리합니다."
---

이전에 [ConsumerRebalanceListener](../kafka-rebalance-listener/)에 대해 작성하였습니다. 지금까지 몇 편에 걸쳐 컨슈머 쪽 동작을 정리했는데, 이번 글에서는 다시 프로듀서로 돌아와 프로듀서가 내부적으로 재시도할 때 같은 레코드가 중복으로 기록되는 문제와, 이를 막기 위한 Idempotent Producer에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Producer의 레코드 중복 생성 시나리오
- Idempotent Producer와 설정 방법
- Idempotent Producer가 중복 producing을 막는 방법
- Idempotent Producer가 내부 재시도 때 순서를 보장하는 방법
- `enable.idempotence=false`일 때 주의 사항
- Idempotent Producer의 한계와 의의
- Transactional Producer를 꼭 알아야 할까

## 복습: 프로듀서가 레코드를 보내는 흐름

프로듀서는 `producer.send(record)`로 넘긴 레코드를 직렬화하고 파티션을 정한 뒤 Accumulator에 배치로 쌓고, Sender thread가 이 배치를 브로커 단위로 묶어 NetworkClient로 보냅니다. NetworkClient는 내부의 InFlightRequests에서 브로커 단위로 요청을 관리합니다. 자세한 흐름은 [프로듀서와 레코드](../kafka-producer-record/)에서, `acks`·`retries`·`max.in.flight.requests.per.connection` 같은 전송 설정은 [카프카 프로듀서의 주요 설정](../kafka-producer-config/)에서 다뤘습니다.

## Producer의 레코드 중복 생성 시나리오

프로듀서가 `topicA-partition0`에 m1, m2 두 레코드를 보내는 상황을 보겠습니다. 아래에서 commit은 [카프카의 commit과 High Watermark](../kafka-commit-high-watermark/)에서 정리한 Broker-side commit, 즉 브로커가 레코드를 커밋하는 것을 가리킵니다.

1. Producer가 `send(m1)`을 보내면 Kafka가 m1을 commit하고 ack를 보냅니다.
2. Producer가 `send(m2)`를 보내면 Kafka가 m2를 commit하고 ack를 보냅니다.
3. 그런데 이 ack가 네트워크 문제로 Producer에 도착하지 못합니다(network failed).
4. Producer는 ack를 받지 못한 채 timeout이 나고, m2를 내부적으로 재시도(retry)합니다.
5. Kafka는 이미 기록한 m2를 한 번 더 commit하고 ack를 보냅니다. m2가 중복으로 기록됩니다.

![Producer의 레코드 중복 생성 시나리오 — ack가 유실되면 재시도한 m2가 한 번 더 기록된다](images/01_duplicate-scenario.svg)

그림에서 m2는 이미 기록되었지만 Producer는 그 사실을 알 수 없습니다. Producer 입장에서는 ack를 받지 못했으니 재시도하는 것이 맞고, Kafka 입장에서는 같은 레코드가 다시 왔는지 구분할 방법이 없기 때문에 중복이 생깁니다.

## Idempotent Producer

Idempotent Producer는 Kafka Producer가 내부적으로 retry하는 경우에 카프카 브로커에 동일한 레코드가 중복으로 기록되지 않도록 동작하는 producer입니다.

### 설정 방법

Kafka 3.0부터는 Idempotent Producer 방식으로 동작하는 것이 디폴트 설정입니다. 즉, 아래 설정이 디폴트로 적용되어 있습니다.

- `enable.idempotence=true`
- `acks=all(-1)`
- `retries` (MAX_INT): 0보다 커야 합니다.
- `max.in.flight.requests.per.connection` (5): 5 이하여야 합니다(0보다는 커야 합니다).

다만 `enable.idempotence=true`를 직접 명시했을 때와 디폴트 값으로 암묵적으로 쓸 때는 차이가 있습니다.

- `enable.idempotence=true`를 직접 명시한 경우: 나머지 설정들이 Idempotent Producer에 필요한 설정들과 충돌하면 ConfigException이 발생합니다.
- `enable.idempotence=true`를 직접 명시하지 않고 디폴트 설정으로 쓰는 경우: 나머지 설정들이 Idempotent Producer에 필요한 설정들과 충돌하면 producer가 idempotent로 동작하지 않습니다.

![Idempotent Producer 설정 — 직접 명시하면 충돌 시 ConfigException, 디폴트로 쓰면 idempotent로 동작하지 않는다](images/02_idempotence-config.svg)

그림에서 두 경우 모두 Kafka 3.0부터의 디폴트 설정 네 가지가 기준입니다. 직접 명시한 왼쪽은 충돌이 ConfigException으로 드러나고, 디폴트로 쓰는 오른쪽은 producer가 idempotent로 동작하지 않는 것으로 끝납니다.

## Idempotent Producer는 중복 producing을 어떻게 막는가

아래 설명은 개념적으로 이해하기 쉽게 레코드 단위로 정리한 것입니다. 실제 동작은 레코드 단위뿐만 아니라 Batch 단위이기 때문에, 아래 설명보다 더 복잡합니다.

동작 원리는 아래와 같습니다.

- 최초에 브로커가 producer에게 Producer ID를 발급합니다.
- producer는 카프카로 보내는 레코드마다 Producer ID와 sequence number를 같이 전송합니다.
- sequence number는 보내는 레코드마다 파티션 단위로 1씩 순차적으로 증가시키며 전송합니다.
- 브로커는 파티션 단위로 producer ID와 sequence number를 관리합니다(캐싱을 통해 어디까지 처리됐는지 추적).

![Producer ID와 sequence number — 발급받은 ID와 1씩 늘어나는 번호를 레코드마다 함께 보낸다](images/03_producer-id-sequence.svg)

그림에서 Producer는 `get producer ID`로 Producer ID 1773을 발급받은 뒤, m1, m2, m3를 각각 `1773, 0`, `1773, 1`, `1773, 2`와 함께 보냅니다. 브로커는 기록한 레코드마다 Producer ID 1773 아래에 sequence number와 기록된 offset 등을 캐싱해 둡니다.

브로커는 이 정보로 중복과 순서를 판단합니다.

- 중복인지, 순서대로 브로커에 도착했는지는 레코드의 producer ID와 sequence number로 판단합니다.
- 중복 전송인 경우 브로커는 파티션에 쓰지 않고 캐싱된 정보(기록된 offset 위치 정보 등)만 반환합니다.
- 순서가 꼬여서 도착한 경우 브로커는 OutOfOrderSequenceNumber 에러를 반환합니다.

앞의 중복 생성 시나리오를 Idempotent Producer로 다시 보면 아래와 같습니다. m1, m2, m3를 보내 모두 commit되었는데, m2의 ack만 Producer에 도착하지 못한 경우입니다.

![중복 전송 걸러내기 — 재시도한 m2는 Seq 1이 이미 있어 기록하지 않고 캐싱된 ack만 돌려준다](images/04_duplicate-filtered.svg)

timeout이 나서 Producer가 m2를 `1773, 1`로 재시도하면, 브로커는 Producer ID 1773의 sequence number 1이 이미 기록되어 있다는 것을 캐시에서 확인합니다(Seq 1 중복). 그래서 m2를 파티션에 다시 쓰지 않고, 캐싱해 둔 offset 정보로 ack만 보냅니다. Producer는 ack를 받았으니 m2가 정상적으로 기록되었다고 보고, 파티션에는 m2가 한 번만 남습니다.

## Idempotent Producer는 내부 재시도 때 순서를 어떻게 보장하는가

순서가 꼬여서 도착한 경우는 OutOfOrderSequenceNumber 에러로 처리합니다. OutOfOrderSequenceNumber를 받은 producer는 다시 재시도하고, 이전에 누락된 레코드 또한 ack를 받지 못해 재시도되기 때문에 최종적으로는 순서가 맞게 브로커에 도착합니다.

예를 들어 m1, m2, m3를 보냈는데 m2 요청이 브로커에 도착하지 못한 경우를 보겠습니다.

![내부 재시도 때 순서 보장 — m2가 빠진 채 m3가 오면 OutOfOrderSequenceNumber로 돌려보내고, 재시도로 순서대로 기록한다](images/05_out-of-order-retry.svg)

1. m1(`1773, 0`)은 정상적으로 commit되고 ack가 돌아갑니다.
2. m2(`1773, 1`)는 브로커에 도착하지 못합니다.
3. m3(`1773, 2`)가 도착하지만, 브로커가 기억하는 마지막 sequence number는 0이므로 다음 번호인 1이 아닙니다. 브로커는 m3를 기록하지 않고 OutOfOrderSequenceNumber를 반환합니다.
4. m2는 ack를 받지 못해 timeout이 나고, m3는 OutOfOrderSequenceNumber를 받았으므로 둘 다 재시도됩니다.
5. 재시도한 m2(`1773, 1`), m3(`1773, 2`)가 차례로 commit되어, 파티션에는 m1, m2, m3 순서대로 남습니다.

## enable.idempotence=false 일 때 주의 사항

`enable.idempotence=false`, `max.in.flight.requests.per.connection > 1`, `retries > 0`이면 순서가 역전돼서 카프카에 저장될 수 있습니다.

예를 들어 설정이 아래와 같고, m1, m2 모두 같은 토픽의 같은 파티션으로 저장된다고 해 보겠습니다.

- `enable.idempotence=false`
- `retries=1`
- `max.in.flight.requests.per.connection=2`

![enable.idempotence=false일 때 — 실패한 m1이 재시도되면서 m2 뒤에 저장된다](images/06_reorder-without-idempotence.svg)

그림에서 m1은 브로커에서 실패해 retriable error를 받고, 그사이 m2는 commit되어 ack를 받습니다. 이후 m1이 내부 재시도로 다시 전송되어 commit되면, 파티션에는 m2, m1 순서로 저장됩니다. 호출 순서가 역전돼서 저장된 것입니다.

그러므로 Kafka producer가 내부적으로 재시도를 하는 경우에도 중복 없이 `producer.send()`가 호출된 순서대로 동일 토픽-파티션 내에 적재되게 하려면 idempotent producer를 사용해야 합니다.

## Idempotent Producer의 한계와 의의

Idempotent Producer가 보장하는 멱등성의 범위는 producer가 살아있는 동안 producer 내부에서 자체적으로 재시도하는 경우로 한정됩니다.

- ‘producer가 살아있는 동안’은 더 정확히는 `같은 Producer ID와 epoch 세션`일 때를 의미합니다.
- 여기서 epoch는 producer의 epoch로, 같은 Producer ID에서 "몇 번째 세대"인지를 뜻합니다. [Leader Epoch와 리더 교체 후의 데이터 정합성](../kafka-leader-epoch/)에서 다룬 leader epoch와는 상관없는 개념입니다.

아래 경우들은 멱등성을 보장하지 않습니다. 즉, Idempotent Producer로는 아래의 중복 문제들을 해결하지 못합니다.

- `producer.send(m)` 자체가 최종적으로 실패한 후에 `producer.send(m)`을 다시 호출하는 경우에는 다른 레코드로 판단합니다. `producer.send()` 단위로 호출되는 레코드는 동일하지 않은 별개의 레코드로 인지한다는 것이 Kafka Producer의 철학입니다.
- producer가 재시작한 후에는 재시작 전과 sequence number가 동일하다고 해도 중복으로 판단하지 않습니다. 재시작하면 producer ID가 새로 발급되기 때문입니다.

![Idempotent Producer가 막는 중복과 못 막는 중복 — 같은 Producer ID 세션 안의 내부 재시도만 걸러낸다](images/07_idempotence-scope.svg)

그림처럼 Idempotent Producer가 걸러내는 것은 첫 번째 줄의 내부 재시도뿐입니다. 그럼에도 백엔드에서 Idempotent Producer로 동작하는 것이 좋은 이유는, 동일한 레코드가 중복으로 producing되는 것을 최소화하는 것 자체로 충분히 의미가 있기 때문입니다.

## Transactional Producer를 꼭 알아야 할까

Transactional Producer가 필요한 상황은 아래와 같습니다.

1. 여러 토픽-파티션에 원자적으로 써야 할 때
   - 즉, 여러 파티션에 쓰기를 모두 성공하거나 쓰기를 모두 실패해야 할 때입니다.
   - 단일 파티션에 써야 하는 경우에는 필요 없습니다.
2. kafka-streams처럼 consume-process-produce 체인을 구현해야 할 때
   - 토픽에서 consume하여 처리한 후 그 결과를 또 다른 토픽에 produce하고 offset commit까지 하는 전 과정을 트랜잭션으로 원자적으로 묶고 싶을 때입니다.
   - 이 경우에 Transactional Producer를 쓰면 exactly once로 동작합니다.
   - 물론 이때도 처리 과정에서 DB에 쓰거나 3rd party API를 호출하는 경우는 멱등적으로 동작하지 않습니다(즉, exactly once가 되지 않습니다).
3. 좀비 프로듀서 격리
   - 일반 웹 애플리케이션의 백엔드 상황에서는 발생할 일이 거의 없습니다.

![Transactional Producer가 필요한 세 가지 상황 — 일반 웹 애플리케이션에서는 드물다](images/08_transactional-cases.svg)

일반적인 웹 애플리케이션 상황에서는 1, 2, 3번으로 동작해야 하는 경우가 드뭅니다. 그러므로 Idempotent Producer까지만 이해하고, Transactional Producer는 정말로 써야 할 상황이 오면 그때 공부해도 괜찮습니다.

## 결국 중복 자체를 완벽히 피할 순 없다

Idempotent Producer를 쓰더라도 몇몇 코너 케이스에서는 카프카 브로커에 레코드가 중복으로 기록될 수 있습니다. Consumer에서도 중복 소비가 발생할 수 있습니다. 가령 offset commit 상황에 따라 리밸런싱 후 이미 처리된 레코드들이 중복으로 컨슘될 수 있습니다.

![중복은 양쪽에서 생길 수 있다 — 그래서 컨슈머가 멱등적으로 동작해야 한다](images/09_duplicates-remain.svg)

그러므로 컨슈머가 멱등적으로 동작하게 구현하는 것이 중요합니다.

오늘은 프로듀서가 내부적으로 재시도할 때 생기는 레코드 중복과, Idempotent Producer가 Producer ID와 sequence number로 중복을 걸러내고 OutOfOrderSequenceNumber와 재시도로 순서를 지키는 방법, 그리고 그 보장 범위의 한계에 대해 정리하였습니다. Kafka 3.0부터 디폴트로 켜져 있어 신경 쓰지 않고 지나가기 쉬운데, 직접 명시하지 않으면 다른 설정과 충돌할 때 idempotent로 동작하지 않을 수 있다는 점과 같은 Producer ID 세션 안의 내부 재시도만 막아 준다는 점은 기억해 두어야 할 것 같습니다.

다음 글에서는 컨슈머의 멱등성에 대해 정리하겠습니다.

참고 영상: [Kafka 15부: 멱등 프로듀서 (Idempotent Producer)](https://youtube.com/live/sWW6dwAU9Sw?feature=share)
