---
title: "카프카가 동작하는 흐름"
tags: ["Kafka", "컨슈머 그룹", "파티션", "ISR", "offset commit", "트랜잭션"]
summary: "카프카가 왜 필요한지부터 발행과 소비, 파티션과 오프셋, 컨슈머 그룹 리밸런싱, 복제와 ISR, acks, 리텐션, 전달 보장, 멱등 프로듀서와 트랜잭션, 배치와 압축, 컨슈머 랙까지 브로커 사이에 무엇이 오가는지 흐름도로 정리합니다."
---

이전에 [도커가 동작하는 흐름](../infra-flow-docker/)에 대해 작성하였습니다. 오늘은 인프라 흐름 공부의 두 번째 주제로 카프카에 대해 정리하도록 하겠습니다.

카프카는 예전에 [카프카를 공부하게 된 계기](../kafka-why/)와 [아파치 카프카의 기본 구조](../kafka-basics/)에서 강의 노트로 한 번 정리한 적이 있습니다. 이번 글에서는 구성 요소의 정의보다, 메시지 하나가 발행되고 저장되고 읽히는 동안 프로듀서·브로커·컨슈머·코디네이터 사이에 어떤 요청과 응답이 오가는지를 단계별 흐름도로 따라가 보려고 합니다. 그림의 왼쪽 시각(0ms, T+5ms 등)은 각 단계의 사건 순서를 보여 주기 위한 예시 값입니다.

## 왜 카프카인가

서비스끼리 직접 호출하면 연결이 보내는 쪽 × 받는 쪽만큼 늘어납니다. 그리고 받는 쪽 하나가 느리거나 죽으면 보내는 쪽까지 함께 막힙니다.

카프카는 2011년 LinkedIn이 활동 로그와 운영 지표를 여러 시스템에 나르려고 만들어 오픈소스로 공개한 분산 로그입니다. 보내는 쪽은 카프카의 로그에 쓰기만 하고, 받는 쪽은 그 로그를 각자 속도로 읽습니다. 로그가 디스크에 남아 있으므로 받는 쪽이 잠시 죽어도 나중에 이어서, 또는 처음부터 다시 읽을 수 있습니다.

예제는 주문 서비스와 결제 서비스(보내는 쪽)가 정산, 분석, 검색 색인(받는 쪽)에 이벤트를 전달하는 상황입니다. 두 구조를 나란히 놓으면 아래와 같습니다.

![직접 호출은 연결 6개에 장애가 번지고, 가운데 로그는 연결 5개에 쓰기와 읽기가 분리되는 그림](images/01_direct-vs-log.svg)

### 서비스끼리 직접 호출할 때

주문이 생기면 주문 서비스가 정산, 분석, 검색 색인 서비스를 하나씩 호출합니다. 보내는 쪽이 2개, 받는 쪽이 3개면 연결이 6개이고, 서비스가 늘 때마다 연결과 재시도 코드가 곱으로 늘어납니다.

직접 호출은 받는 쪽이 살아 있고 빨라야 성공합니다. 검색 색인 서비스가 멈추면 주문 서비스의 요청이 타임아웃까지 묶입니다. 재시도가 쌓이면 주문 서비스의 스레드와 커넥션이 바닥나고, 정상인 다른 호출까지 느려집니다. 장애가 받는 쪽에서 보내는 쪽으로 거꾸로 번지는 셈입니다.

![주문 서비스가 세 곳을 차례로 호출하고, 검색 색인 장애로 타임아웃과 재시도가 쌓이는 흐름](images/02_direct-call-failure.svg)

그림의 1~4는 연결이 늘어나는 과정이고, 5~7은 검색 색인 하나의 장애가 주문 서비스의 정산·분석 호출까지 밀어내는 과정입니다.

### 가운데에 로그를 두면

이제 보내는 쪽은 카프카 토픽에 이벤트를 쓰기만 합니다. 누가 읽는지, 받는 쪽이 살아 있는지 알 필요가 없습니다. 카프카는 이벤트를 디스크의 로그에 순서대로 붙여 저장하고 쓰기 성공을 응답합니다. 연결은 서비스 수의 합(2+3)으로 줄어듭니다. 이때 검색 색인 서비스는 아직 죽어 있지만, 주문 서비스의 쓰기는 성공합니다.

받는 쪽은 카프카에서 필요할 때 가져갑니다. 소비자마다 어디까지 읽었는지(오프셋)를 따로 기억합니다. 정산과 분석은 바로 읽어 가고, 죽어 있는 검색 색인은 오프셋 0에 머뭅니다. 메시지는 읽혀도 지워지지 않습니다.

![주문·결제 서비스가 카프카에 쓰고 바로 응답을 받으며, 정산·분석은 각자 읽고 검색 색인은 오프셋 0에 머무는 흐름](images/03_log-in-middle.svg)

### 밀린 만큼, 처음부터 다시

검색 색인 서비스가 살아나면 자기 오프셋부터 밀린 이벤트를 따라잡습니다. 보내는 쪽은 아무것도 다시 보내지 않습니다.

로그가 보관 기간 동안 남아 있으므로, 오프셋을 0으로 되돌려 처음부터 다시 읽을 수도 있습니다. 오프셋 재설정은 그 그룹의 컨슈머를 멈춘 상태에서 합니다.

```bash
kafka-consumer-groups.sh --reset-offsets --to-earliest --group analytics --topic orders --execute --bootstrap-server localhost:9092
```

![다시 뜬 검색 색인이 오프셋 0부터 따라잡고, 분석 그룹이 오프셋을 0으로 되돌려 다시 읽는 흐름](images/04_catch-up-replay.svg)

분석 그룹이 처음부터 다시 읽어도 정산 쪽 오프셋은 그대로이므로, 다른 소비자에게는 아무 영향이 없습니다.

### 정리

- 직접 호출은 연결이 N×M으로 늘고, 받는 쪽 장애가 보내는 쪽으로 번집니다.
- 카프카는 가운데에 내구성 있는 로그를 두어 발행과 소비를 떼어 놓습니다.
- 소비자마다 오프셋을 따로 가지므로 각자 속도로 읽고, 밀린 만큼 따라잡습니다.
- 메시지는 읽어도 지워지지 않아, 보관 기간 안에서는 처음부터 다시 읽을 수 있습니다.

```bash
kafka-topics.sh --create --topic orders --partitions 3 --replication-factor 3 --bootstrap-server localhost:9092
kafka-console-producer.sh --topic orders --bootstrap-server localhost:9092
kafka-consumer-groups.sh --reset-offsets --to-earliest --group analytics --topic orders --execute --bootstrap-server localhost:9092
```

## 1. 프로듀서 → 토픽 → 컨슈머

서비스끼리 메시지를 직접 주고받으면 받는 쪽이 죽었을 때 메시지가 사라집니다. 다시 살아난 쪽은 어디까지 받았는지도 모릅니다.

카프카는 메시지를 브로커의 로그에 먼저 저장합니다. 프로듀서는 로그에 쓰기만 하고, 컨슈머는 원할 때 자기 속도로 가져갑니다. 컨슈머는 어디까지 처리했는지를 오프셋으로 커밋하기 때문에, 재시작해도 그 위치부터 이어 읽을 수 있습니다. 이번 절에서는 프로듀서(order-service), 브로커(broker-1 · 9092), 토픽 orders의 파티션 orders-0, billing 그룹의 컨슈머, 커밋 저장소(`__consumer_offsets`) 사이의 흐름을 봅니다.

### 메시지 발행

프로듀서는 `send()`로 받은 레코드를 바로 보내지 않고 파티션별 배치에 모읍니다. `linger.ms`와 `batch.size`가 배치 크기를 정합니다.

배치는 그 파티션의 리더 브로커에 ProduceRequest로 전송됩니다. 브로커는 레코드를 파티션 로그 끝에 붙이고 오프셋을 매긴 뒤, 기록된 첫 오프셋(base offset)을 담아 응답합니다.

```bash
kafka-console-producer.sh --topic orders --bootstrap-server localhost:9092
```

### 컨슈머 poll

컨슈머는 브로커가 밀어 주기를 기다리지 않습니다. `poll()`을 호출해 Fetch 요청으로 직접 가져갑니다. 요청에는 어느 오프셋부터 읽을지가 들어 있고, 브로커는 그 위치부터 로그를 읽어 돌려줍니다.

읽어도 메시지는 지워지지 않습니다. 다른 그룹은 같은 메시지를 처음부터 다시 읽을 수 있습니다.

![프로듀서가 레코드 3개를 배치로 보내 오프셋 0~2를 받고, 컨슈머가 Fetch @0으로 #0~#2를 가져가는 흐름](images/05_produce-and-poll.svg)

1~4는 레코드 3개가 배치로 묶여 broker-1에 저장되는 과정이고, 5~8은 컨슈머가 오프셋 0부터 직접 가져가는 과정입니다.

### 오프셋 커밋

처리를 마친 컨슈머는 "다음에 읽을 오프셋"을 커밋합니다. #2까지 처리했으면 3을 커밋합니다. 커밋은 그룹 코디네이터 브로커가 받아 내부 토픽 `__consumer_offsets`에 그룹·토픽·파티션 단위로 기록합니다.

기본값은 `enable.auto.commit=true`입니다. 이때는 `auto.commit.interval.ms`(기본 5초)마다 `poll()` 안에서 자동 커밋됩니다. 직접 커밋하려면 아래와 같이 끄고 처리 후에 `commitSync()`를 부릅니다.

```properties
enable.auto.commit=false
# 처리 후 consumer.commitSync() 로 직접 커밋
```

커밋은 billing 그룹 기준으로 어디까지 읽었는지를 기록할 뿐, 메시지 자체가 바뀌는 것은 아닙니다.

### 재시작 후 이어 읽기

컨슈머가 재시작하면 먼저 OffsetFetch로 그룹의 커밋 오프셋을 조회하고, 거기서부터 다시 읽습니다. 커밋하지 않고 죽었다면 마지막 커밋 위치부터 다시 읽기 때문에 같은 메시지를 두 번 처리할 수 있습니다(at-least-once).

```bash
kafka-consumer-groups.sh --describe --group billing --bootstrap-server localhost:9092
```

![컨슈머가 오프셋 3을 커밋하고, 내려가 있는 동안 #3·#4가 쌓인 뒤 재시작해 오프셋 3부터 이어 읽는 흐름](images/06_commit-and-resume.svg)

그림의 9~12에서 재시작한 컨슈머는 이미 처리한 #0~#2를 건너뛰고 새 레코드 #3~#4만 받습니다.

### 정리

- 프로듀서는 레코드를 배치로 모아 파티션 리더 브로커에 보내고, 브로커는 로그 끝에 붙이며 오프셋을 매깁니다.
- 컨슈머는 `poll()`로 직접 가져갑니다(pull). 읽은 메시지는 지워지지 않습니다.
- 커밋 오프셋은 "다음에 읽을 위치"이며 `__consumer_offsets`에 그룹 단위로 저장됩니다.
- 재시작한 컨슈머는 커밋 오프셋부터 이어 읽습니다. 커밋 전에 죽으면 중복 처리가 생길 수 있습니다.

```bash
kafka-topics.sh --create --topic orders --partitions 1 --replication-factor 1 --bootstrap-server localhost:9092
kafka-console-producer.sh --topic orders --bootstrap-server localhost:9092
kafka-console-consumer.sh --topic orders --group billing --from-beginning --bootstrap-server localhost:9092
kafka-consumer-groups.sh --describe --group billing --bootstrap-server localhost:9092
```

## 2. 파티션과 오프셋

토픽 하나를 브로커 한 대의 로그 하나로만 두면 처리량이 그 한 대에 묶이고, 컨슈머도 하나밖에 붙일 수 없습니다.

카프카는 토픽을 여러 파티션으로 나눠 브로커들에 흩어 둡니다. 파티션마다 독립된 로그라 쓰기와 읽기를 나란히 처리합니다. 대신 순서는 파티션 안에서만 보장되기 때문에, 순서가 필요한 레코드끼리는 같은 키를 주어 같은 파티션에 모읍니다.

### 키 해시로 파티션 선택

토픽 orders는 파티션 3개로 나뉩니다. 프로듀서는 레코드마다 어느 파티션에 넣을지 직접 정합니다.

키가 있으면 기본 파티셔너가 `murmur2(키)` 해시를 파티션 수로 나눈 나머지로 파티션을 고릅니다. 아래 예제의 해시 결과는 예시입니다. 키가 없으면 해시를 쓰지 않고, 한 파티션에 배치를 채운 뒤 다음 파티션으로 넘어가는 스티키 방식으로 고르게 퍼뜨립니다.

```bash
kafka-topics.sh --create --topic orders --partitions 3 --bootstrap-server localhost:9092
```

### 파티션마다 따로 쌓이는 오프셋

오프셋은 토픽 전체가 아니라 파티션 안에서만 매겨집니다. 파티션마다 0, 1, 2…로 따로 늘어나므로 P0 #1과 P1 #1은 서로 다른 메시지입니다. 메시지 위치는 항상 (토픽, 파티션, 오프셋) 세 값으로 가리킵니다. 오프셋은 늘기만 하고 재사용되지 않습니다.

### 같은 키는 같은 파티션

해시는 결정적입니다. 파티션 수가 그대로면 user-A의 레코드는 언제나 파티션 1로 갑니다. 그래서 한 사용자, 한 주문처럼 순서가 중요한 단위를 키로 삼습니다.

```bash
kafka-topics.sh --alter --topic orders --partitions 6 --bootstrap-server localhost:9092
```

다만 위 명령처럼 파티션 수를 늘리면 나머지가 바뀌어 같은 키가 다른 파티션으로 갈 수 있다는 점은 주의해야 합니다.

![키 해시에 따라 A1·B1·C1이 각 파티션의 오프셋 0이 되고, A2~A4·B2가 파티션마다 다음 오프셋을 받는 흐름](images/07_key-hash-partition.svg)

그림에서 A 레코드는 모두 orders-1로 가서 오프셋 0~3을 받고, B2는 orders-0의 오프셋 1이 됩니다. 두 오프셋 1은 서로 무관합니다.

### 순서는 파티션 안에서만 보장된다

컨슈머는 파티션마다 오프셋 순서대로 읽습니다. 그래서 A1→A2→A3→A4 순서는 지켜집니다. 컨슈머는 세 파티션에 Fetch를 보내되 리더 브로커별로 묶어 요청합니다.

파티션끼리는 순서를 맞추지 않습니다. 응답이 오는 대로 받으므로 B1이 A4보다 늦게 도착할 수 있습니다. 토픽 전체의 순서가 꼭 필요하면 파티션을 1개로 써야 하고, 대신 병렬성을 잃습니다.

![파티션별로 쌓인 로그와, 컨슈머가 orders-1, orders-2, orders-0 순으로 받아 파티션 안 순서만 지켜지는 그림](images/08_partition-logs-order.svg)

`enable.idempotence=true`(3.0+ 기본)이면 재시도가 일어나도 파티션 안 순서와 중복 없음이 유지됩니다. 이 부분은 아래 8절에서 다시 다룹니다.

### 정리

- 토픽은 파티션으로 나뉘고, 키가 있으면 `murmur2(키) % 파티션 수`로 파티션이 정해집니다.
- 오프셋은 파티션마다 0부터 따로 늘어납니다. 메시지 위치는 (토픽, 파티션, 오프셋)입니다.
- 같은 키는 같은 파티션으로 가므로, 키 단위 순서가 보장됩니다.
- 파티션 사이의 순서는 보장되지 않습니다. 파티션 수를 바꾸면 키 배치도 바뀝니다.

```bash
kafka-topics.sh --create --topic orders --partitions 3 --bootstrap-server localhost:9092
kafka-console-producer.sh --topic orders --property parse.key=true --property key.separator=: --bootstrap-server localhost:9092
kafka-topics.sh --describe --topic orders --bootstrap-server localhost:9092
```

## 3. 컨슈머 그룹과 리밸런싱

컨슈머 하나로는 처리량에 한계가 있습니다. 그렇다고 여러 대를 그냥 띄우면 같은 메시지를 서로 중복으로 읽거나, 한 대가 죽었을 때 그 몫이 방치됩니다.

컨슈머 그룹은 같은 `group.id`의 컨슈머들이 파티션을 나눠 맡게 합니다. 파티션 하나는 그룹 안에서 한 컨슈머만 읽어 중복이 없습니다. 그룹 코디네이터가 멤버의 참가와 이탈을 지켜보다가 리밸런싱으로 파티션을 다시 나누고, 죽은 컨슈머의 몫은 남은 멤버가 이어받습니다. 예제는 파티션 3개(orders-0~2), 코디네이터 broker-2, 컨슈머 c1~c4입니다.

### 첫 컨슈머의 그룹 참가

같은 `group.id`를 쓰는 컨슈머들이 하나의 그룹이고, 그룹은 토픽의 파티션을 나눠 맡습니다.

그룹마다 코디네이터 브로커가 하나 정해집니다. `group.id` 해시로 고른 `__consumer_offsets` 파티션의 리더가 코디네이터입니다. 기본(classic) 프로토콜에서는 코디네이터가 멤버 중 하나를 리더로 정하고, 리더 컨슈머가 배정안을 계산합니다.

```properties
group.id=billing
```

### 컨슈머 추가와 리밸런싱

새 멤버가 들어오면 코디네이터는 기존 멤버에게 하트비트 응답으로 리밸런스를 알리고, 모두 다시 JoinGroup을 보냅니다. 리더가 멤버 2명 기준으로 배정안을 새로 짜고, SyncGroup으로 각자의 몫이 전달됩니다.

기본 `partition.assignment.strategy`는 RangeAssignor와 CooperativeStickyAssignor입니다. 협력적(cooperative) 방식은 옮겨 가는 파티션만 잠시 멈춥니다.

![c1이 그룹에 참가해 리더가 되고 세 파티션을 맡은 뒤, c2가 참가하자 리밸런스로 P2를 c2에 넘기는 흐름](images/09_group-join-rebalance.svg)

참가 대기 시간이 끝난 T+3.0s에 유일한 멤버 c1이 리더가 되고, c2가 들어온 뒤에는 그룹 세대(generation)가 1 올라가면서 c1은 P2를 내려놓습니다. c2는 P2를 마지막 커밋 오프셋부터 읽습니다.

### 세 번째 컨슈머

컨슈머가 3명이 되면 파티션 3개를 하나씩 나눠 맡습니다. 이것이 이 그룹이 낼 수 있는 최대 병렬성입니다. 스티키 배정은 기존 배정을 최대한 유지하므로, c2는 P2를 그대로 두고 c1의 P1만 c3로 옮깁니다.

### 파티션보다 많은 컨슈머

그룹 안에서 파티션 하나는 컨슈머 하나만 읽습니다. 파티션이 3개면 네 번째 컨슈머는 받을 몫이 없습니다. 유휴 컨슈머도 하트비트를 보내며 그룹에 남고, 다른 멤버가 빠질 때 바로 투입되는 대기 인원이 됩니다. 처리량을 늘리려면 컨슈머보다 파티션 수를 먼저 늘려야 합니다.

![c3가 참가해 P1을 맡고, c4는 빈 배정을 받아 유휴로 남아 3초마다 하트비트를 보내는 흐름](images/10_third-fourth-consumer.svg)

유휴 멤버도 `heartbeat.interval.ms`(기본 3초)마다 하트비트를 보낸다는 점이 그림의 9번입니다.

### 컨슈머 이탈과 재배정

컨슈머는 백그라운드 스레드로 하트비트를 보냅니다. `session.timeout.ms`(기본 45초) 동안 끊기면 코디네이터가 그 멤버를 그룹에서 뺍니다. `poll()` 호출 간격이 `max.poll.interval.ms`(기본 5분)를 넘어도 멤버는 스스로 그룹을 떠납니다.

빠진 멤버의 파티션은 다른 멤버가 넘겨받아 마지막 커밋 오프셋부터 읽습니다. 커밋 전에 처리한 메시지는 다시 처리됩니다.

```properties
session.timeout.ms=45000
heartbeat.interval.ms=3000
max.poll.interval.ms=300000
```

![c2가 죽어 45초 뒤 그룹에서 빠지고, 리더 c1이 P2를 유휴였던 c4에 배정하는 흐름](images/11_consumer-leaves.svg)

다섯 단계 동안 배정이 어떻게 바뀌었는지 한 장에 모으면 아래와 같습니다.

![c1 혼자 세 파티션을 맡다가 c2, c3 참가로 P2와 P1이 옮겨 가고, c4는 유휴로 있다가 c2 이탈 뒤 P2를 맡는 배정표](images/12_group-assignment-grid.svg)

### 정리

- 같은 `group.id`의 컨슈머들이 파티션을 나눠 맡고, 파티션 하나는 그룹 안에서 컨슈머 하나만 읽습니다.
- 그룹 코디네이터 브로커가 멤버십과 하트비트를 관리하고, 멤버가 바뀌면 리밸런스를 시작합니다.
- 하트비트가 `session.timeout.ms` 동안 끊긴 멤버는 제외되고, 그 파티션은 커밋 오프셋부터 다른 멤버가 이어 읽습니다.
- 파티션 수보다 많은 컨슈머는 유휴 상태로 대기합니다.
- 카프카 4.0부터는 브로커가 배정을 계산하는 새 프로토콜(`group.protocol=consumer`)도 쓸 수 있습니다.

```bash
kafka-consumer-groups.sh --describe --group billing --bootstrap-server localhost:9092
kafka-consumer-groups.sh --describe --group billing --members --bootstrap-server localhost:9092
kafka-console-consumer.sh --topic orders --group billing --bootstrap-server localhost:9092
```

## 4. 복제와 ISR

파티션이 브로커 한 대에만 있으면 그 브로커의 디스크가 망가지거나 서버가 내려갈 때 데이터와 서비스를 함께 잃습니다.

카프카는 파티션을 여러 브로커에 복제합니다. 리더 하나가 쓰기를 받고, 팔로워들이 리더를 따라 복제합니다. 리더를 충분히 따라온 레플리카 목록이 ISR이고, 리더가 죽으면 컨트롤러가 ISR 안에서 새 리더를 골라 확인된 데이터를 잃지 않고 서비스를 이어 갑니다. 예제는 `acks=all` 프로듀서, orders-0의 레플리카를 가진 broker-1~3, 메타데이터를 관리하는 KRaft 컨트롤러입니다.

### 리더와 팔로워

`replication-factor=3`이면 파티션 하나가 브로커 3대에 복사본(레플리카)으로 존재합니다. 그중 하나가 리더이고, 프로듀서의 쓰기와 컨슈머의 읽기는 기본적으로 리더가 받습니다. 나머지는 팔로워입니다.

누가 리더인지, ISR이 누구인지는 KRaft 컨트롤러가 메타데이터 로그에 기록하고 브로커들에 전파합니다.

```bash
kafka-topics.sh --create --topic orders --partitions 1 --replication-factor 3 --bootstrap-server localhost:9092
```

### 팔로워 fetch로 복제

리더가 팔로워에게 밀어 주지 않습니다. 팔로워가 컨슈머처럼 리더에 Fetch를 보내 가져갑니다. 리더는 팔로워의 다음 Fetch 오프셋을 보고 누가 어디까지 받았는지 알고, ISR 전원이 받은 지점까지를 하이 워터마크로 올립니다. 컨슈머는 하이 워터마크 아래의 메시지만 읽을 수 있습니다.

![컨트롤러가 broker-1을 리더로 정하고, 팔로워들이 Fetch @0으로 #0을 가져간 뒤 리더가 acks=all 응답을 보내는 흐름](images/13_leader-follower-fetch.svg)

그림의 10번 ack는 팔로워들의 다음 Fetch로 ISR 전원의 복제가 확인된 뒤에야 나갑니다.

### ISR 축소

ISR(In-Sync Replicas)은 리더를 충분히 따라오고 있는 레플리카 목록이며, 리더 자신도 포함됩니다. 팔로워가 `replica.lag.time.max.ms`(기본 30초) 동안 리더 로그 끝까지 따라오지 못하면 리더가 ISR에서 뺍니다. 리더는 ISR 변경을 AlterPartition 요청으로 컨트롤러에 보내고, 컨트롤러가 승인해야 확정됩니다.

ISR에서 빠져도 복제는 계속됩니다. 다시 따라잡으면 ISR에 복귀합니다.

### 리더 장애와 새 리더 선출

브로커는 컨트롤러에 주기적으로 하트비트를 보냅니다. `broker.session.timeout.ms`(기본 9초) 동안 끊기면 컨트롤러가 그 브로커를 펜싱합니다. 컨트롤러는 ISR에 남은 레플리카 중에서 새 리더를 고르며, ISR 밖의 broker-3은 후보가 아닙니다.

`unclean.leader.election.enable=false`가 기본이라, ISR이 비면 데이터 유실을 막기 위해 리더 없이 기다립니다.

![broker-3이 뒤처져 ISR이 [1,2]로 줄고, broker-1 장애 뒤 컨트롤러가 broker-2를 새 리더로 고르는 흐름](images/14_isr-shrink-election.svg)

새 리더를 기록할 때 leader epoch도 올라가고, 프로듀서는 메타데이터를 갱신한 뒤 broker-2로 #3을 씁니다.

### 따라잡기와 ISR 복귀

broker-3은 새 리더 broker-2에 Fetch를 보내 빠진 오프셋을 채우고, 로그 끝을 따라잡으면 ISR에 다시 들어갑니다. 재시작한 broker-1은 팔로워로 돌아오며, 새 리더와 어긋난 기록이 있으면 잘라내고 리더의 로그를 따릅니다.

`auto.leader.rebalance.enable=true`(기본)이면 나중에 선호 리더인 broker-1에게 리더가 되돌아갈 수 있습니다.

```bash
kafka-topics.sh --describe --topic orders --bootstrap-server localhost:9092
# Leader: 2  Replicas: 1,2,3  Isr: 2,3,1
```

![broker-3이 #1~#3을 받아 ISR에 복귀하고, 재시작한 broker-1도 #3을 받아 ISR이 [2,3,1]이 되는 흐름](images/15_catch-up-rejoin.svg)

### 정리

- 파티션은 replication-factor만큼 복제되고, 리더 하나와 팔로워들로 이뤄집니다.
- 팔로워는 리더에 Fetch를 보내 복제합니다. ISR 전원이 받은 지점이 하이 워터마크입니다.
- `replica.lag.time.max.ms` 동안 따라오지 못한 팔로워는 ISR에서 빠지고, 따라잡으면 복귀합니다.
- 리더가 죽으면 KRaft 컨트롤러가 ISR 안에서 새 리더를 고릅니다.

```bash
kafka-topics.sh --create --topic orders --partitions 1 --replication-factor 3 --bootstrap-server localhost:9092
kafka-topics.sh --describe --topic orders --bootstrap-server localhost:9092
kafka-topics.sh --describe --under-replicated-partitions --bootstrap-server localhost:9092
```

## 5. acks=0 / 1 / all

프로듀서가 성공 응답을 받았다고 해서 메시지가 안전하게 남는다는 보장은 없습니다. 응답 직후 리더가 죽으면 메시지가 사라질 수 있습니다.

`acks`는 리더가 언제 성공을 응답할지 정하는 프로듀서 설정입니다. 응답을 빨리 받을수록 지연은 줄지만, 장애 때 잃을 수 있는 범위가 커집니다. `min.insync.replicas`는 `acks=all`이 최소 몇 개의 레플리카에 쓰여야 성공으로 칠지 정하며, 두 설정을 함께 써야 내구성이 완성됩니다. 네 가지 경우를 먼저 비교하면 아래와 같습니다.

![acks=0, acks=1, acks=all, min.insync.replicas=2를 더한 경우의 성공 응답 시점과 리더 장애 때 남는 것을 비교한 표](images/16_acks-compare.svg)

### acks=0: 응답을 기다리지 않는다

`acks=0`이면 프로듀서는 레코드를 소켓에 쓰는 순간 성공으로 봅니다. 브로커는 응답을 보내지 않습니다. 응답이 없으니 실패를 알 수 없고, retries도 소용이 없으며, 돌려받는 오프셋도 -1입니다. 가장 빠르지만, 브로커에 닿지 못한 레코드는 조용히 사라집니다.

```properties
acks=0
```

### acks=1: 리더만 쓰면 응답한다

`acks=1`이면 리더가 자기 로그에 쓰는 즉시 응답하고, 팔로워 복제는 기다리지 않습니다. 응답 직후 리더가 죽고 아직 복제하지 못한 팔로워가 새 리더가 되면 그 레코드는 사라집니다. 프로듀서는 성공 응답을 받았으므로 유실을 알지 못합니다.

```properties
acks=1
```

![acks=0에서 B가 닿지 못해도 성공으로 처리되고, acks=1에서 응답받은 C가 리더 장애로 사라지는 흐름](images/17_acks-0-1.svg)

### acks=all: ISR 전원이 받아야 응답한다

`acks=all`(-1과 같습니다)이면 리더는 현재 ISR 전원이 레코드를 복제한 뒤에 응답합니다. 응답을 받은 레코드는 ISR의 모든 레플리카에 있으므로, ISR 안에서 누가 새 리더가 되어도 남아 있습니다. 카프카 3.0부터 프로듀서 기본값이 `acks=all`이고 `enable.idempotence=true`입니다.

```properties
acks=all
```

### min.insync.replicas

`acks=all`은 "현재 ISR 전원"입니다. ISR이 리더 하나로 줄면 `acks=1`과 다를 바가 없어집니다. `min.insync.replicas`는 `acks=all` 쓰기를 받아 줄 최소 ISR 크기이고, 기본값은 1입니다.

ISR이 이 값보다 작으면 리더는 쓰기를 `NOT_ENOUGH_REPLICAS`로 거절합니다. 재시도 가능한 오류라 프로듀서는 `delivery.timeout.ms`(기본 2분) 안에서 다시 보냅니다.

```properties
# 토픽 설정
replication.factor=3
min.insync.replicas=2
# 프로듀서 설정
acks=all
```

`replication.factor=3`, `min.insync.replicas=2`, `acks=all` 조합이면 브로커 1대가 죽어도 쓰기와 내구성을 함께 지킬 수 있습니다.

![acks=all에서 D가 새 리더에도 남고, ISR이 [1]로 줄자 E가 NOT_ENOUGH_REPLICAS로 거절되어 재시도하는 흐름](images/18_acks-all-min-isr.svg)

### 정리

- `acks=0`은 응답을 기다리지 않습니다. 가장 빠르지만 실패를 알 수 없습니다.
- `acks=1`은 리더가 쓰면 응답합니다. 복제 전 리더가 죽으면 응답받은 레코드도 잃을 수 있습니다.
- `acks=all`은 ISR 전원이 복제한 뒤 응답합니다. 카프카 3.0부터 기본값입니다.
- `min.insync.replicas`로 ISR이 줄었을 때 쓰기를 거절해, `acks=all`이 `acks=1`로 약해지는 것을 막습니다.

```bash
kafka-console-producer.sh --topic orders --producer-property acks=all --bootstrap-server localhost:9092
kafka-configs.sh --alter --entity-type topics --entity-name orders --add-config min.insync.replicas=2 --bootstrap-server localhost:9092
kafka-topics.sh --describe --topic orders --bootstrap-server localhost:9092
```

## 6. 리텐션

메시지를 읽은 뒤에도 지우지 않는 로그는 디스크를 끝없이 채웁니다. 그렇다고 읽자마자 지우면 다른 컨슈머가 다시 읽을 수 없습니다.

카프카는 읽었는지와 상관없이 정한 기간이나 크기만큼만 보관합니다. 정리는 세그먼트 파일 단위로 하기 때문에 비용이 작습니다. 키별 최신 상태만 필요하면 시간 대신 키 기준으로 정리하는 compaction을 씁니다. 예제는 retention 7일인 events-0, 5분 주기로 리텐션을 검사하는 broker-1, 커밋 오프셋 500에 머문 컨슈머, `policy=compact`인 user-profiles-0입니다.

### 세그먼트 단위 보관

파티션 로그는 파일 하나가 아니라 세그먼트 파일 여러 개로 나뉩니다. 새 레코드는 마지막 활성(active) 세그먼트에만 붙습니다. 활성 세그먼트가 `segment.bytes`(기본 1GiB)를 넘거나 `segment.ms`(기본 7일)가 지나면 닫히고 새 세그먼트가 열립니다(roll). 보관과 삭제는 레코드 하나가 아니라 닫힌 세그먼트 단위로 일어납니다.

```bash
ls /var/lib/kafka/data/events-0/
00000000000000000000.log
00000000000000001000.log
00000000000000002000.log
```

### retention.ms 경과 후 삭제

브로커는 `log.retention.check.interval.ms`(기본 5분)마다 닫힌 세그먼트를 검사합니다. 세그먼트 안 가장 늦은 레코드의 타임스탬프가 `retention.ms`(기본 7일)보다 오래되면 세그먼트 전체를 지웁니다. 지워진 만큼 log start offset이 올라가고, 활성 세그먼트는 기한이 지나도 지우지 않습니다.

```bash
kafka-configs.sh --alter --entity-type topics --entity-name events --add-config retention.ms=604800000 --bootstrap-server localhost:9092
```

![seg0이 D+1, seg1이 D+5에 닫히고, D+8 리텐션 검사에서 seg0이 통째로 지워져 log start offset이 1000이 되는 타임라인](images/19_segments-retention.svg)

seg0의 마지막 레코드는 D+1에 쓰였습니다. 그래서 D+0에 쓰인 레코드도 D+8까지는 남습니다.

### 지워진 오프셋을 읽으려는 컨슈머

오래 내려가 있던 컨슈머는 커밋 오프셋 500부터 읽으려 하지만, 그 오프셋은 이미 지워졌습니다. 브로커는 `OFFSET_OUT_OF_RANGE`로 응답하고, 컨슈머는 `auto.offset.reset`에 따라 위치를 다시 정합니다. `latest`(기본)는 로그 끝으로, `earliest`는 log start offset으로 가고, `none`이면 예외를 던집니다.

```properties
auto.offset.reset=earliest
```

![커밋 오프셋 500이 삭제 구간에 있어 OFFSET_OUT_OF_RANGE가 나고, latest는 2500으로 건너뛰고 earliest는 1000부터 읽는 그림](images/20_offset-reset.svg)

기본값 `latest`는 아직 남아 있는 #1000~2499까지 건너뛰므로, 빠짐없이 읽어야 하면 `earliest`를 써야 합니다. 예제에서 기본값을 따른 컨슈머는 2500부터 새로 들어오는 레코드만 읽고 500~2499는 읽지 못합니다.

### 대비: compaction

`cleanup.policy=compact`는 시간이 아니라 키 기준으로 정리합니다. 키마다 가장 최신 값만 남기고 이전 값을 지웁니다. 남은 레코드의 오프셋은 바뀌지 않기 때문에 오프셋 사이에 빈틈이 생깁니다. 값이 null인 레코드(툼스톤)는 그 키를 지우라는 뜻이고, `delete.retention.ms`가 지나면 툼스톤도 사라집니다.

```bash
kafka-topics.sh --create --topic user-profiles --config cleanup.policy=compact --bootstrap-server localhost:9092
```

![로그 클리너가 키별 최신 오프셋을 찾아 이전 값 #0, #1을 지우고 #2, #3은 오프셋 그대로 남기는 그림](images/21_compaction.svg)

### 정리

- 파티션 로그는 세그먼트로 나뉘고, 새 레코드는 활성 세그먼트에만 붙습니다.
- `cleanup.policy=delete`는 마지막 레코드가 `retention.ms`보다 오래된 세그먼트를 통째로 지웁니다.
- 지워진 오프셋을 요청한 컨슈머는 `auto.offset.reset`(기본 latest)에 따라 위치를 다시 정합니다.
- `cleanup.policy=compact`는 시간 대신 키별 최신 값만 남깁니다.

```bash
kafka-configs.sh --alter --entity-type topics --entity-name events --add-config retention.ms=604800000 --bootstrap-server localhost:9092
kafka-configs.sh --describe --entity-type topics --entity-name events --bootstrap-server localhost:9092
kafka-get-offsets.sh --topic events --time -2 --bootstrap-server localhost:9092
kafka-topics.sh --create --topic user-profiles --config cleanup.policy=compact --bootstrap-server localhost:9092
```

## 7. 전달 보장과 오프셋 커밋

컨슈머가 처리 도중 죽으면 어떤 메시지는 처리됐고 어떤 메시지는 아닙니다. 커밋 시점을 잘못 고르면 재시작 후 메시지를 건너뛰거나 다시 처리합니다.

카프카는 컨슈머가 커밋한 오프셋부터 다시 읽게 해 줍니다. 처리와 커밋은 서로 다른 동작이라, 둘 사이에서 죽으면 어긋남이 생깁니다. 처리 전에 커밋하면 at-most-once(유실 가능), 처리 후에 커밋하면 at-least-once(중복 가능)가 되며, 대부분은 처리 후 커밋에 멱등한 처리를 더합니다.

![처리 전 커밋은 at-most-once, 처리 후 커밋은 at-least-once, 트랜잭션은 exactly-once가 되는 이유를 나란히 비교한 그림](images/22_commit-timing-compare.svg)

예제는 입력 파티션 payments-0, ledger 그룹의 컨슈머, 처리 결과를 쓰는 장부 DB, 커밋 저장소(`__consumer_offsets`)입니다.

### 처리 전 커밋: at-most-once

컨슈머가 레코드를 받자마자 오프셋부터 커밋하고, 그다음에 처리합니다. 커밋과 처리 사이에서 죽으면, 커밋은 끝났지만 처리하지 못한 레코드가 남습니다.

### 재시작하면 #1, #2가 사라진다

재시작한 컨슈머는 커밋된 오프셋 3부터 읽습니다. #1, #2는 처리된 적이 없는데 다시 읽히지도 않습니다. 이 방식은 유실을 견딜 수 있는 지표 수집 같은 곳에서만 씁니다.

![처리 전에 3을 커밋하고 #0만 처리한 뒤 죽어, 재시작 후 #3부터 읽으며 #1·#2를 건너뛰는 흐름](images/23_commit-before-process.svg)

### 처리 후 커밋: at-least-once

같은 상황을 처음부터 다시 보는데, 이번에는 처리를 마친 뒤에 커밋합니다. 처리와 커밋 사이에서 죽으면, 처리는 됐지만 커밋되지 않은 레코드를 재시작 후 다시 처리합니다.

중복은 처리를 멱등하게 만들어 견딥니다. 예를 들어 결제 ID를 키로 upsert하면 두 번 써도 결과가 같습니다.

![#0·#1을 처리한 뒤 커밋 전에 죽어, 재시작 후 커밋 오프셋 0부터 다시 처리하는 흐름](images/24_commit-after-process.svg)

### 자동 커밋의 함정

`enable.auto.commit=true`(기본)이면 `poll()`이 호출될 때, `auto.commit.interval.ms`(기본 5초)가 지났으면 직전 `poll()`이 돌려준 위치까지 커밋합니다. 처리를 `poll()` 루프 안에서 끝내면 처리 후 커밋과 같고, 크래시 때 최대 5초 분량이 다시 처리됩니다.

문제는 처리를 다른 스레드에 넘기고 바로 다음 `poll()`을 부를 때입니다. 아직 처리되지 않은 레코드까지 커밋되고, 이때 죽으면 유실입니다.

```properties
enable.auto.commit=true
auto.commit.interval.ms=5000
```

### 처리 후 commitSync

`enable.auto.commit=false`로 끄고, 처리를 마친 뒤 `commitSync()`로 직접 커밋합니다. `commitSync()`는 브로커 응답을 기다리며 실패하면 예외를 던집니다. 매 레코드마다 커밋하면 느리기 때문에, 보통 `poll()`로 받은 묶음을 처리한 뒤 한 번 커밋합니다.

이 방식도 at-least-once입니다. 중복까지 없애려면 처리 결과와 오프셋을 함께 확정하는 트랜잭션이 필요하며, 다음 절에서 다룹니다.

```java
enable.auto.commit=false

records = consumer.poll(Duration.ofMillis(500));
process(records);       // 멱등하게
consumer.commitSync();
```

![자동 커밋이 워커 처리 전에 위치 3을 커밋해 크래시 때 #0~#2를 잃고, commitSync 방식은 upsert 후 커밋이 확정된 뒤 다음 poll로 가는 흐름](images/25_auto-commit-commitsync.svg)

### 정리

- 처리 전 커밋은 at-most-once입니다. 크래시 때 처리하지 못한 메시지를 잃습니다.
- 처리 후 커밋은 at-least-once입니다. 크래시 때 메시지를 다시 처리하므로 처리를 멱등하게 만듭니다.
- 자동 커밋은 `poll()` 안에서 직전 `poll()`의 위치를 커밋합니다. 비동기 처리와 함께 쓰면 유실이 생깁니다.
- 중요한 처리는 `enable.auto.commit=false`로 끄고 처리 후 `commitSync()`로 커밋합니다.

```bash
enable.auto.commit=false
kafka-consumer-groups.sh --describe --group ledger --bootstrap-server localhost:9092
kafka-consumer-groups.sh --reset-offsets --to-offset 3 --group ledger --topic payments --execute --bootstrap-server localhost:9092
```

## 8. 멱등 프로듀서와 트랜잭션

프로듀서가 보낸 메시지의 응답이 네트워크에서 사라지면, 프로듀서는 실패로 보고 다시 보냅니다. 그러면 브로커에는 같은 메시지가 두 번 쌓입니다.

멱등 프로듀서는 메시지마다 프로듀서 ID(PID)와 시퀀스 번호를 붙입니다. 브로커는 이미 받은 번호를 다시 받으면 쓰지 않고 성공만 돌려줍니다. 트랜잭션은 여러 파티션에 대한 쓰기와 컨슈머 오프셋 커밋을 하나로 묶어 모두 확정하거나 모두 취소합니다. 읽고, 바꾸고, 쓰는 앱이 정확히 한 번(exactly-once) 처리하게 해 줍니다. 예제는 입력 토픽 orders-0을 읽어 출력 payments-0(리더 broker-1)에 쓰는 처리 앱, payer 그룹의 커밋 저장소, `__transaction_state`를 쓰는 트랜잭션 코디네이터, `read_committed`로 읽는 다운스트림입니다.

### 재시도가 만드는 중복

브로커는 레코드를 로그에 썼는데, 그 응답이 네트워크에서 사라진 상황입니다. 프로듀서는 성공 여부를 알 수 없으므로 `request.timeout.ms`가 지나면 재시도합니다. 멱등성이 꺼져 있으면 브로커는 같은 레코드를 한 번 더 씁니다.

```properties
enable.idempotence=false
```

### PID와 시퀀스 번호

`enable.idempotence=true`(3.0+ 기본)이면 프로듀서는 시작할 때 브로커에서 프로듀서 ID(PID)를 받습니다. 배치마다 파티션별 시퀀스 번호가 붙고, 브로커는 PID별 마지막 시퀀스를 기억했다가 이미 받은 번호면 쓰지 않고 성공만 응답합니다.

이 보장은 한 프로듀서 세션 안에서만입니다. 앱이 재시작해 PID가 바뀌면 이전 세션의 재전송은 거르지 못하고, 그 빈틈을 트랜잭션이 메웁니다.

```properties
enable.idempotence=true
acks=all
max.in.flight.requests.per.connection=5
```

![멱등성이 꺼져 있으면 재전송한 A가 오프셋 1로 한 번 더 쓰이고, 켜면 같은 PID·시퀀스의 B 재전송을 브로커가 쓰지 않고 성공만 응답하는 흐름](images/26_idempotent-producer.svg)

### 트랜잭션 시작

입력 토픽을 읽고, 바꾸고, 출력 토픽에 쓰는 앱을 생각해 보겠습니다. 출력 쓰기와 입력 오프셋 커밋이 함께 확정돼야 정확히 한 번입니다.

`transactional.id`를 설정한 프로듀서는 `initTransactions()`로 트랜잭션 코디네이터에 등록합니다. 코디네이터는 PID와 epoch을 주고 상태를 `__transaction_state`에 기록합니다. 같은 `transactional.id`로 새 인스턴스가 등록하면 epoch가 올라가고, 옛 epoch로 오는 요청은 거절되어 죽은 줄 알았던 좀비 인스턴스가 끼어들지 못합니다.

```properties
transactional.id=payer-1
```

### 출력과 오프셋을 한 트랜잭션에

처음 쓰는 파티션은 코디네이터에 먼저 등록합니다. 그래야 코디네이터가 나중에 그 파티션에 확정 표시를 남길 수 있습니다. 출력 레코드는 바로 로그에 쓰이지만 아직 미확정이고, 입력 오프셋은 `sendOffsetsToTransaction()`으로 같은 트랜잭션 안에서 커밋됩니다.

```java
producer.send(new ProducerRecord<>("payments", key, value));
producer.sendOffsetsToTransaction(offsets, consumer.groupMetadata());
```

![처리 앱이 PID 9·epoch 3을 받고 주문 #10을 읽어 트랜잭션을 시작한 뒤, payments-0과 오프셋을 등록하고 pay #10과 오프셋 11을 보내는 흐름](images/27_transaction-begin.svg)

### 커밋과 read_committed

`commitTransaction()`을 부르면 코디네이터가 먼저 PrepareCommit을 기록합니다. 이 시점 이후로는 앱이 죽어도 커밋이 끝까지 진행됩니다. 코디네이터는 등록된 파티션마다 COMMIT 제어 마커를 쓰고, 출력 레코드와 오프셋이 함께 확정됩니다.

`isolation.level=read_committed` 컨슈머는 마커가 찍힌 뒤에야 레코드를 받습니다. 기본값은 `read_uncommitted`라 따로 설정해야 합니다.

```properties
isolation.level=read_committed
```

### 죽은 인스턴스의 트랜잭션 중단

트랜잭션 도중 앱이 죽으면 미확정 레코드가 로그에 남습니다. 같은 `transactional.id`로 새 인스턴스가 뜨면 코디네이터는 epoch를 올리고 미완료 트랜잭션을 중단합니다. 중단된 트랜잭션의 파티션에는 ABORT 마커가 쓰이고, `read_committed` 컨슈머는 그 레코드를 건너뜁니다. 오프셋도 이전 값 11에 머뭅니다.

입력 #11은 새 인스턴스가 처음부터 다시 처리하므로 결과는 한 번만 확정됩니다.

![COMMIT 마커로 pay #10과 오프셋 11이 함께 확정되고, 커밋 전에 죽은 pay #11은 새 인스턴스 등록 뒤 ABORT 마커로 중단되는 흐름](images/28_transaction-commit-abort.svg)

### 정리

- 멱등 프로듀서는 PID와 파티션별 시퀀스 번호로 재시도 중복을 브로커에서 거릅니다. 3.0부터 기본입니다.
- 트랜잭션은 여러 파티션 쓰기와 오프셋 커밋을 함께 확정하거나 함께 취소합니다.
- `transactional.id`와 epoch로 좀비 인스턴스의 쓰기를 막습니다.
- `isolation.level=read_committed` 컨슈머만 확정된 레코드만 읽습니다. 기본값은 `read_uncommitted`입니다.

```bash
enable.idempotence=true
transactional.id=payer-1
isolation.level=read_committed
kafka-transactions.sh --bootstrap-server localhost:9092 list
```

## 9. 배치와 압축

레코드를 하나 보낼 때마다 요청을 하나씩 보내면, 네트워크 왕복과 요청 처리 비용이 레코드 수만큼 듭니다. 초당 수만 건이면 브로커가 요청 처리에 묶입니다.

카프카 프로듀서는 `send()`로 받은 레코드를 메모리 버퍼에 파티션별 배치로 모읍니다. 배치 하나가 요청 하나에 실려 가므로 요청 수가 크게 줄어듭니다. 압축도 배치 단위로 합니다. 비슷한 레코드가 모일수록 압축률이 좋아지고, 브로커는 압축된 배치를 그대로 저장합니다. 대가는 배치를 모으는 동안의 지연입니다. 예제는 애플리케이션의 `send()`, 배치 버퍼(RecordAccumulator), 전송을 맡는 Sender 스레드, orders-0의 리더 broker-1과 orders-1의 리더 broker-2입니다.

### send()는 버퍼에 넣을 뿐이다

`send()`는 레코드를 직렬화하고 파티션을 정한 뒤, 그 파티션의 배치에 붙이고 바로 돌아옵니다. 결과는 Future와 콜백으로 나중에 받습니다. 실제 전송은 별도의 Sender 스레드가 합니다. 버퍼 전체 크기는 `buffer.memory`(기본 32MB)이고, 가득 차면 `send()`가 `max.block.ms`까지 기다립니다.

### linger.ms가 먼저 찰 때

배치는 `linger.ms`가 지나거나 `batch.size`가 차면 전송 대상이 됩니다. 둘 중 먼저 오는 쪽입니다. 카프카 4.0부터 `linger.ms` 기본값은 5ms이고(이전에는 0), `batch.size` 기본값은 16384바이트입니다. 트래픽이 적으면 배치가 차기 전에 `linger.ms`가 먼저 지나고, 그때까지 모인 만큼만 보냅니다.

```properties
linger.ms=5
batch.size=16384
```

![r1·r3은 P0 배치에, r2는 P1 배치에 붙고, 5ms 뒤 Sender 스레드가 P0 배치 2건을 broker-1로 보내는 흐름](images/29_send-linger.svg)

### batch.size가 먼저 찰 때

트래픽이 많으면 `linger.ms`를 기다리지 않고 배치가 먼저 찹니다. 찬 배치는 바로 전송 대상이 됩니다. Sender는 같은 브로커로 갈 배치들을 요청 하나에 묶고, 브로커와의 연결마다 응답을 기다리는 요청은 `max.in.flight.requests.per.connection`(기본 5)개까지입니다.

### 배치 단위 압축

`compression.type`을 정하면 프로듀서가 배치를 통째로 압축합니다. 레코드 하나보다 배치 전체를 압축할 때 반복이 많아 압축률이 높습니다. 토픽의 `compression.type`이 기본값 producer면 브로커는 압축된 배치를 풀지 않고 그대로 저장하고, 압축 해제는 컨슈머가 합니다.

lz4는 빠르고, zstd는 압축률이 높습니다. 네트워크와 디스크를 아끼는 대신 프로듀서와 컨슈머의 CPU를 조금 더 씁니다.

```properties
compression.type=zstd
```

![300건이 몰린 P1 배치가 16KB에 닿아 바로 broker-2로 가고, 다음 300건은 zstd로 압축되어 4KB만 broker-1로 가는 흐름](images/30_batch-size-compression.svg)

### 처리량과 지연의 맞교환

`linger.ms=0`이면 레코드가 오는 대로 작은 배치로 보냅니다. 지연은 가장 짧지만 요청이 많아집니다. `linger.ms`를 20처럼 늘리면 레코드당 최대 20ms를 더 기다리는 대신, 요청 하나에 훨씬 많은 레코드가 실려 처리량과 압축률이 오릅니다. 지연에 민감한 서비스는 작게, 로그 수집처럼 처리량이 중요한 곳은 크게 잡습니다.

```properties
# 지연 우선
linger.ms=0
# 처리량 우선
linger.ms=20
batch.size=131072
compression.type=lz4
```

![linger.ms=0은 한 건마다 요청을 보내고, linger.ms=20은 20ms 동안 120건을 모아 요청 하나로 보내는 비교](images/31_linger-tradeoff.svg)

### 정리

- `send()`는 레코드를 파티션별 배치에 넣고 바로 돌아옵니다. 전송은 Sender 스레드가 합니다.
- 배치는 `linger.ms`와 `batch.size` 중 먼저 차는 쪽에 맞춰 전송됩니다. 4.0부터 `linger.ms` 기본값은 5ms입니다.
- 압축은 배치 단위로 하고, 브로커는 압축된 배치를 그대로 저장합니다.
- `linger.ms`와 `batch.size`를 키우면 처리량과 압축률이 오르고 지연이 늘어납니다.

```bash
kafka-producer-perf-test.sh --topic orders --num-records 1000000 --record-size 200 --throughput -1 --producer-props bootstrap.servers=localhost:9092 linger.ms=20 compression.type=lz4
kafka-configs.sh --describe --entity-type topics --entity-name orders --bootstrap-server localhost:9092
```

## 10. 컨슈머 랙

컨슈머가 에러 없이 돌고 있어도 들어오는 속도를 따라가지 못하면 처리가 점점 늦어집니다. 로그만 봐서는 얼마나 밀렸는지 알 수 없습니다.

컨슈머 랙은 파티션의 로그 끝 오프셋(log-end-offset)에서 그룹의 커밋 오프셋을 뺀 값으로, 아직 처리하지 못한 메시지 수를 뜻합니다. 랙이 계속 커지면 소비 속도가 생산 속도보다 느리다는 신호입니다. 컨슈머를 늘려 따라잡되, 늘릴 수 있는 상한은 파티션 수입니다. 예제는 초당 3,000건을 쓰는 프로듀서, 파티션 orders-0~2, 각각 초당 1,800건을 처리하는 컨슈머 c1~c4, 랙을 조회하는 CLI입니다.

### 랙의 정의

파티션마다 다음에 쓰일 위치가 log-end-offset(LEO)이고, 그룹이 커밋한 오프셋은 다음에 읽을 위치입니다. 둘의 차이가 랙이며, 랙 0은 컨슈머가 로그 끝까지 따라왔다는 뜻입니다. 랙은 그룹마다, 파티션마다 따로 잽니다. 예를 들어 orders-0에 1,000건이 쓰여 LEO가 1,000이 되고, c1이 그 1,000건을 처리해 1,000을 커밋하면 랙은 0으로 돌아옵니다.

### 처리가 느리면 랙이 커진다

프로듀서는 파티션마다 초당 1,000건, 모두 3,000건을 씁니다. c1 혼자서는 초당 1,800건만 처리하므로, 세 파티션을 번갈아 읽어 파티션마다 초당 600건씩 처리합니다. 그래서 파티션마다 초당 400건씩 처리하지 못한 메시지가 쌓입니다. 30초 뒤에는 파티션마다 랙이 12,000, 60초 뒤에는 24,000으로 두 배가 됩니다. 에러는 없지만 처리 결과가 점점 늦게 나옵니다.

랙은 절댓값보다 추세가 중요합니다. 계속 늘어나면 소비 속도가 부족하다는 뜻입니다.

![orders-0의 커밋 오프셋 36000과 LEO 60000의 차이가 랙 24000이고, c1 혼자일 때 늘던 랙이 컨슈머 추가 뒤 약 30초 만에 0이 되는 그림](images/32_lag-definition-trend.svg)

### 랙 확인

`kafka-consumer-groups.sh --describe`는 그룹 코디네이터에서 커밋 오프셋을, 파티션 리더에서 LEO를 받아 파티션별 LAG을 보여 줍니다. 운영에서는 이 값을 Burrow, kcat, 모니터링 익스포터 같은 도구로 주기적으로 수집해 경보를 겁니다. 컨슈머 쪽 `records-lag-max` 지표로도 볼 수 있습니다.

```bash
kafka-consumer-groups.sh --describe --group billing --bootstrap-server localhost:9092

GROUP   TOPIC  PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
billing orders 0          36000           60000           24000
billing orders 1          36000           60000           24000
billing orders 2          36000           60000           24000
```

### 컨슈머를 늘려 따라잡기

같은 그룹에 c2, c3를 더하면 리밸런싱으로 파티션이 하나씩 나뉩니다. 컨슈머마다 초당 1,800건을 처리할 수 있으니 파티션마다 초당 800건씩 랙이 줄고, 약 30초 뒤 랙이 0에 닿습니다. 리밸런싱 동안 잠시 소비가 멈추는 것은 감안해야 합니다.

### 상한은 파티션 수

파티션 하나는 그룹 안에서 컨슈머 하나만 읽습니다. 파티션이 3개면 네 번째 컨슈머는 받을 파티션이 없습니다. 더 늘려야 하면 파티션 수를 늘립니다. 다만 키별 파티션 배치가 바뀌므로 순서가 중요한 토픽은 미리 넉넉히 잡아 두어야 합니다.

![CLI가 합계 랙 72,000을 확인하고, c2·c3 참가 뒤 파티션을 하나씩 맡아 랙이 0이 되며, c4는 배정 없이 남는 흐름](images/33_lag-check-scale.svg)

컨슈머 수를 늘려도 랙이 줄지 않는다면, 파티션 수나 컨슈머 한 대의 처리 속도(외부 호출, DB 쓰기)를 먼저 봐야 합니다.

### 정리

- 랙은 파티션의 log-end-offset에서 그룹의 커밋 오프셋을 뺀 값입니다.
- 랙이 계속 커지면 소비 속도가 생산 속도보다 느리다는 뜻입니다.
- `kafka-consumer-groups.sh --describe`로 파티션별 LAG을 확인합니다.
- 컨슈머를 늘리면 랙이 줄지만, 그룹 안 병렬성의 상한은 파티션 수입니다.

```bash
kafka-consumer-groups.sh --describe --group billing --bootstrap-server localhost:9092
kafka-consumer-groups.sh --list --bootstrap-server localhost:9092
kafka-topics.sh --alter --topic orders --partitions 6 --bootstrap-server localhost:9092
```

## 마무리

오늘은 카프카가 왜 필요한지부터 발행과 소비, 파티션과 오프셋, 컨슈머 그룹, 복제와 ISR, acks, 리텐션, 전달 보장, 멱등 프로듀서와 트랜잭션, 배치와 압축, 컨슈머 랙까지 브로커 사이에 오가는 요청을 따라가며 정리하였습니다. 예전에 강의로 정리했을 때는 용어 위주로 기억하고 있었는데, 누가 누구에게 무엇을 보내는지를 순서대로 그려 보니 오프셋 커밋 시점이나 ISR 축소처럼 헷갈리던 부분이 조금 더 분명해진 것 같습니다.

다음 글에서는 인프라 흐름 공부의 세 번째 주제로 쿠버네티스에 대해 정리하도록 하겠습니다.
