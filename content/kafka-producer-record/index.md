---
title: "프로듀서와 레코드"
tags: ["Kafka","프로듀서","레코드","직렬화","파티션","Accumulator"]
summary: "프로듀서가 이벤트를 Record로 만들어 send()를 호출한 뒤 직렬화, 파티셔닝, Accumulator 배치 적재, Sender thread 전송을 거쳐 브로커에 도착하기까지의 흐름을 Record의 필드와 함께 정리합니다."
---

이전에 [카프카의 주요 개념들](../kafka-core-concepts/)에 대해 작성하였습니다. 그 글에서는 브로커, 토픽, 파티션, 복제 같은 카프카의 기본 용어를 정리했는데, 이번 글에서는 프로듀서가 애플리케이션에서 발생한 이벤트를 어떤 과정을 거쳐 카프카에 적재하는지 전체적인 흐름을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 이번 글에서 사용하는 예제 클러스터
- Producer와 Record
- 프로듀서가 레코드를 보내는 다섯 단계
  - producer.send(record)
  - serialization
  - partitioning
  - accumulation
  - send requests

## 예제 클러스터

Kafka cluster는 여러 개의 브로커로 구성되어 이벤트를 분산 저장하고, 토픽은 병렬 처리를 위해 여러 partition으로 나뉘어 partition 단위로 분산 저장되고 복제됩니다. 자세한 내용은 앞의 글에서 다뤘기 때문에, 여기서는 이번 글 내내 사용할 예제 클러스터만 짚고 넘어가겠습니다.

예제 클러스터는 Broker0, Broker1, Broker2 세 개의 브로커로 구성되어 있고, 토픽은 두 개입니다.

- `user_updates`: partition 2개, replication-factor 3
- `error_logs`: partition 2개, replication-factor 3

![예제 클러스터 — 브로커 3개에 토픽 2개, 파티션마다 리더가 다른 브로커에 있다](images/01_example-cluster.svg)

replication-factor가 3이고 브로커도 3개이기 때문에 모든 브로커가 네 파티션의 복제본을 하나씩 가지고 있습니다. 각 파티션의 Leader는 `user_updates-0`과 `error_logs-1`이 Broker0, `user_updates-1`이 Broker1, `error_logs-0`이 Broker2입니다. 뒤에서 Sender thread가 요청을 브로커 단위로 묶을 때 이 배치가 다시 나옵니다.

## Producer와 Record

Producer는 발생한 이벤트를 카프카에 적재하는 존재입니다. 백엔드 애플리케이션에서 발생한 이벤트를 카프카에 적재한다면, 그 백엔드 애플리케이션이 곧 Producer가 됩니다.

이후 내용은 자바 기준으로 설명하며, kafka는 4.3 기준입니다. 다른 언어에서도 대부분 비슷하지만 디테일에서는 차이가 있을 수 있습니다.

애플리케이션(Producer)에서 발생한 이벤트를 카프카에 보낼 때는 Record로 변환해야 합니다. Record를 작성할 때 필요한 주요 필드는 아래와 같습니다.

- Topic: 이벤트가 저장되어야 할 Topic
- Partition(optional): 이벤트가 저장되어야 할 파티션 번호입니다. 파티션을 직접 지정할 때 사용합니다.
- Key(optional): key가 있으면 hashing해서 어느 파티션에 저장될지를 결정합니다.
  - 같은 key는 같은 파티션에 저장되므로, 순서 보장이 필요한 경우에는 key를 잘 설계하는 것이 중요합니다.
  - Key를 지정하지 않으면 Sticky partitioning이 디폴트로 동작합니다.
- Value: 저장하려는 이벤트 내용입니다(e.g. 사용자 프로필, 주문 정보, 에러 메시지).

그 외 필드는 아래와 같습니다.

- Timestamp(optional): 디폴트는 레코드 생성 시간입니다(milliseconds since epoch).
- Header(optional): 추적, 식별, 스키마 버전 같은 부가 메타 정보를 저장하는 용도입니다.

![Record의 필드 — 이벤트를 Record로 바꿔야 카프카에 보낼 수 있다](images/02_record-fields.svg)

그림에서 optional 표시가 없는 필드는 Topic과 Value 두 개이고, 나머지는 모두 optional입니다. Partition과 Key는 둘 다 레코드가 어느 파티션으로 갈지에 관여하는데, 이 둘이 어떤 순서로 쓰이는지는 뒤의 partitioning 단계에서 정리하겠습니다.

## 레코드가 브로커에 도착하기까지

Record를 만들어 보내면 프로듀서 안에서 아래 다섯 단계를 거쳐 브로커에 도착합니다.

1. producer.send(record)
2. serialization
3. partitioning
4. accumulation (w/ compression)
5. send requests

![프로듀서의 다섯 단계 — send()로 넘긴 레코드가 직렬화, 파티셔닝, 적재를 거쳐 Sender thread가 브로커로 보낸다](images/03_producer-pipeline.svg)

그림에서 1~4단계는 레코드를 Accumulator에 쌓아 두기까지의 과정이고, 5단계의 Sender thread가 쌓인 배치를 꺼내 브로커로 보냅니다. 아래에서 단계별로 살펴보겠습니다.

### 1. producer.send(record)

이벤트가 발생하면 애플리케이션은 Topic, Partition #, Key, Value 등을 채운 Record를 만들어 `producer.send(record)`를 호출합니다. 이 호출에서 레코드가 프로듀서 내부로 넘어가고, 이후 단계가 이어집니다.

### 2. serialization

Serializer가 레코드의 key와 value를 `byte[]`로 직렬화(serialization)합니다. 카프카는 바이트 배열(`byte[]`)만 저장하고 전송하기 때문입니다. 직렬화를 거치면 레코드의 Key와 Value가 Serialized Key, Serialized Value로 바뀌고, Topic과 Partition #은 그대로 남습니다.

![serialization — Serializer가 key와 value만 byte[]로 바꾼다](images/04_serialization.svg)

그림처럼 바뀌는 것은 Key와 Value 두 필드뿐입니다. 이렇게 바이트 배열로 저장된 데이터는 Consumer에서 다시 역직렬화(deserialization)해서 사용합니다.

어떤 Serializer를 쓰는지는 key와 value의 타입에 따라 달라집니다.

- String, Integer처럼 기본 타입에 대한 Serializer들은 `org.apache.kafka.common.serialization` 패키지에서 제공합니다.
- User, Order처럼 사용자가 정의한 객체를 카프카에 저장하고 싶다면 두 가지 방법이 있습니다.
  - 범용 라이브러리(Avro, JSON, Protobuf, Thrift)를 사용합니다. 강의에서는 이 방법을 추천하였습니다.
  - `Serializer<T>` 인터페이스를 구현해서 custom serializer로 사용합니다.
- Header는 별도의 Serializer가 필요 없습니다. header의 key는 String 타입이고, value는 `byte[]` 타입이기 때문입니다.

![Serializer 고르기 — 기본 타입, 사용자 정의 객체, Header](images/05_serializer-choice.svg)

### 3. partitioning

partitioning 단계에서는 레코드가 어느 partition으로 가야 하는지를 결정합니다. 아래 순서로 확인해서 먼저 해당하는 방법을 사용합니다.

1. partition number를 직접 명시했다면 그 번호를 사용합니다.
2. custom partitioner가 있다면 그것을 사용해서 partition number를 결정합니다.
3. key가 있고 key를 무시하라는 설정을 하지 않았다면 hashing(key) 결과를 사용합니다.
4. 위에 모두 해당하지 않으면 step 4에서 결정합니다. 디폴트는 Sticky partitioning으로 동작합니다(v2.4, 2019년부터이며, 그 전까지는 Round Robin 방식이었습니다).

강의에서는 이 순서를 아래와 같이 표현하였습니다.

```text
use partition #,
else use custom_partitioner,
else hashing(key) if key && not_ignore,
else decide later (at step 4)
```

![partitioning — 파티션 번호, custom partitioner, key 순서로 확인하고 없으면 step 4로 미룬다](images/06_partition-decision.svg)

그림은 파티션 번호와 custom partitioner가 없고 key만 있는 레코드가 3번 갈래에서 hashing(key)로 파티션이 정해지는 경우입니다. key도 없으면 4번 갈래로 내려가 파티션 결정이 accumulation 단계로 미뤄집니다.

key를 사용하는 3번 방법에서는 같은 key의 hashing 값이 항상 같기 때문에 같은 key를 가진 레코드는 같은 partition에 저장됩니다. 같은 파티션 안에서는 순서대로 consume되므로, 순서를 보장하고 싶다면 key 설계가 중요합니다.

![같은 key는 같은 파티션으로 — 파티션 안에서는 들어온 순서대로 consume된다](images/07_same-key-same-partition.svg)

그림에서 key가 A인 레코드 두 개는 hashing 값이 같아 같은 파티션에 차례로 쌓이고, 컨슈머도 그 순서대로 읽습니다. 어떤 key가 몇 번 파티션으로 가는지는 예시입니다.

### 4. accumulation (w/ compression)

파티션이 정해진 레코드는 Accumulator에 `append()`됩니다. Accumulator의 동작은 아래와 같습니다.

- Topic별, partition별로 record를 내부(deque)에 저장합니다.
- 이때 배치(batch) 단위로 저장합니다(batch from BufferPool).
- 같은 타이밍에 producing된 레코드들은 배치로 묶어서 전송하는 것이 더 효율적이기 때문입니다(higher throughput).
- 기존 배치에 여유가 있으면 바로 저장합니다.
- 기존 배치가 없거나 여유 공간이 부족하면 새로 배치를 만들고 저장합니다.
- 압축하도록 설정했다면 버퍼에 append될 때 압축을 실행합니다.

![Accumulator — 토픽·파티션별 deque에 배치로 쌓고, 자리가 없으면 새 배치를 만든다](images/08_accumulator-batch.svg)

그림에서 첫 번째 레코드는 `user_updates` 0번 파티션의 기존 배치에 여유가 있어 그 배치에 바로 들어가고, 두 번째 레코드는 `error_logs` 1번 파티션의 마지막 배치가 가득 차 있어 새 배치를 만든 뒤 저장됩니다. 앞의 partitioning에서 파티션을 정하지 못한 레코드는 이 단계에서 Sticky partitioning으로 파티션이 정해집니다.

### 5. send requests

마지막 단계는 Sender thread가 맡습니다. Sender thread는 백그라운드에서 비동기로 동작하며, 아래 순서로 배치를 브로커에 보냅니다.

1. Accumulator에서 전송 가능한 배치들을 꺼내옵니다(`drain()`).
2. 꺼낸 배치들을 broker 단위로 그룹핑해서(group by broker) ProduceRequest(or ClientRequest)를 만듭니다.
3. NetworkClient(or KafkaClient)를 통해 브로커로 전송합니다(`send()`). NetworkClient 내부에서는 InFlightRequests에 브로커 단위로 deque를 두고 요청을 관리합니다.
4. I/O multiplexing으로 각 브로커에 요청을 보냅니다.

![send requests — Sender thread가 배치를 꺼내 브로커별 ProduceRequest로 묶어 NetworkClient로 보낸다](images/09_sender-request.svg)

그림의 ProduceRequest에는 `user_updates` 0번 파티션과 `error_logs` 1번 파티션의 배치가 함께 들어 있습니다. 예제 클러스터에서 두 파티션의 Leader가 모두 Broker0이기 때문에, 브로커 단위로 묶으면 하나의 요청이 됩니다. 이렇게 만든 요청은 NetworkClient의 InFlightRequests에서 브로커별 deque에 놓인 뒤 브로커로 전송됩니다.

오늘은 프로듀서가 이벤트를 Record로 만들어 `producer.send(record)`를 호출한 뒤 serialization, partitioning, accumulation, send requests를 거쳐 브로커에 도착하기까지의 전체 흐름에 대해 정리하였습니다. send()를 호출하면 바로 브로커로 전송된다고 생각하기 쉬운데, 실제로는 Accumulator에 배치로 쌓아 두었다가 Sender thread가 브로커 단위로 묶어 보낸다는 점을 기억해 두면 이후 프로듀서 설정을 이해하는 데 도움이 될 것 같습니다.

다음 글에서는 프로듀서 설정에 대해 정리하겠습니다.

참고 영상: [Kafka 3부: Producer와 Record](https://youtube.com/live/9d9aVj4rix4?feature=share)
