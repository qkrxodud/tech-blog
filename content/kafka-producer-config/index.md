---
title: "카프카 프로듀서의 주요 설정"
tags: ["Kafka", "프로듀서", "acks", "배치", "재시도", "타임아웃"]
summary: "프로듀서가 레코드를 보내는 다섯 단계를 따라가며 bootstrap.servers, serializer, partitioner, batch.size와 linger.ms, buffer.memory, acks와 min.insync.replicas, 재시도·타임아웃 설정이 각각 무엇을 정하는지 정리합니다."
---

이전에 [프로듀서와 레코드](../kafka-producer-record/)에 대해 작성하였습니다. 그 글에서는 애플리케이션에서 발생한 이벤트가 레코드로 만들어져 직렬화, 파티셔닝, 배치 적재, 전송 단계를 거쳐 카프카에 저장되는 전체 흐름을 살펴봤는데, 이번 글에서는 그 단계마다 쓰이는 주요 프로듀서 설정들을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Producer 객체 생성과 핵심 설정: `bootstrap.servers`, `client.id`
- Serialization: `key.serializer`, `value.serializer`
- Partitioning: `partitioner.class`, `partitioner.ignore.keys`
- Accumulation과 compression: `batch.size`, `linger.ms`, `buffer.memory`, `max.block.ms`, `compression.type`
- Send requests: `max.request.size`, `send.buffer.bytes`, `receive.buffer.bytes`, `acks`, `min.insync.replicas`, `request.timeout.ms`, `retries`, `retry.backoff.ms`, `max.in.flight.requests.per.connection`
- Delivery timeout과 timeout 관련 설정 정리

설정 이름 뒤 괄호에는 가능한 경우 `ProducerConfig`의 상수 이름과 기본값을 함께 적었습니다.

## 프로듀서가 레코드를 보내는 다섯 단계

앞 글에서 본 다섯 단계를 다시 놓고, 이번 글에서 다룰 설정이 어느 단계에 걸리는지 표시하면 아래와 같습니다.

![프로듀서의 다섯 단계와 단계별 주요 설정](images/01_send-pipeline-configs.svg)

`producer.send(record)`로 넘긴 레코드는 직렬화와 파티셔닝을 거쳐 Accumulator의 배치에 append되고, Sender thread가 배치를 drain해서 브로커별로 묶은 뒤 NetworkClient로 보냅니다. 아래에서는 이 순서대로 단계마다 설정을 살펴보겠습니다.

## 1. Producer 객체 생성과 핵심 설정

프로듀서는 `Properties`에 설정을 담아 `KafkaProducer`를 생성합니다. 강의에서 사용한 코드는 아래와 같습니다.

```java
final String bootstrapServers = "broker1.kafka.com:9092,broker2.kafka.com:9092,broker3.kafka.com:9092";
final String clientId = "AD-service-producer" // Producer 식별자

Properties properties = new Properties() {{
    put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
    put(ProducerConfig.CLIENT_ID_CONFIG, clientId);
    // ... 각종 Producer configuration을 여기에 추가할 수 있음
}};

Producer<String, String> producer = new KafkaProducer<>(properties);
```

- Producer에 설정 가능한 전체 항목들은 [Producer Configs](https://kafka.apache.org/43/configuration/producer-configs/) 문서를 참고합니다.
- KafkaProducer에 원하는 항목들을 설정하려면 [ProducerConfig](https://kafka.apache.org/43/javadoc/org/apache/kafka/clients/producer/ProducerConfig.html)를 설정 key로 활용합니다.

### bootstrap.servers (BOOTSTRAP_SERVERS_CONFIG)

카프카 클러스터와 연결하기 위해 브로커들의 리스트를 `host:port` 형태로, comma로 구분해서 지정합니다. 예를 들면 `"broker1.kafka.com:9092,broker2.kafka.com:9092,broker3.kafka.com:9092"`와 같습니다.

모든 브로커 이름을 다 지정해 줄 필요는 없습니다. 이 중에 하나만 연결되면 프로듀서가 알아서 전체 브로커 목록을 받아옵니다. 다만 브로커 서버를 하나만 지정하면 그 브로커가 다운됐을 때 연결할 곳이 없어지기 때문에, 최소 두 개 이상의 브로커 이름을 지정하는 것을 권장합니다.

![bootstrap.servers — 하나만 연결되면 전체 브로커 목록을 받아온다](images/02_bootstrap-servers.svg)

그림의 위쪽처럼 목록 중 첫 번째 브로커가 다운되어 있어도 다음 브로커와 연결되면 전체 목록을 받아올 수 있습니다. 아래쪽처럼 브로커를 하나만 적어 두었다면 그 브로커가 다운됐을 때 연결할 곳이 없습니다.

### client.id (CLIENT_ID_CONFIG, 빈 문자열)

Producer에 논리적인 이름을 부여하고 싶을 때 사용합니다. 예를 들면 `"AD-service-producer"`와 같습니다. 부여된 이름은 브로커 쪽에 기록되며 아래 목적으로 사용됩니다.

- Logging & Debugging: Producer가 보낸 요청은 kafka cluster 안에 client id와 함께 로그로 남습니다.
- 각종 metrics 집계 및 확인 용도로 쓰입니다.
- 카프카를 사용하는 Client의 Quota(사용량)를 `client.id` 단위로 설정할 수 있습니다.

Client ID와 group ID를 헷갈리면 안 됩니다. group ID는 Consumer 측면에서 존재하는 개념입니다.

## 2. Serialization

### key.serializer, value.serializer

`key.serializer`(KEY_SERIALIZER_CLASS_CONFIG)와 `value.serializer`(VALUE_SERIALIZER_CLASS_CONFIG)는 레코드의 key와 value를 직렬화할 Serializer 클래스를 지정합니다. 카프카 브로커는 key와 value를 바이트 배열(`byte[]`)로만 저장하기 때문에, key와 value를 바이트 배열로 직렬화하는 Serializer 클래스를 반드시 지정해 줘야 합니다.

Serializer는 기본으로 제공되는 것을 써도 되고, 직접 구현한 Serializer나 라이브러리에서 제공하는 Serializer를 써도 됩니다.

![key.serializer와 value.serializer — key와 value를 byte[]로 바꿔 브로커에 보낸다](images/03_serializer.svg)

key를 쓰지 않을 때는 주로 `StringSerializer`를 등록하고 key 값에 null을 전달합니다. key를 쓰지 않는다는 것을 명시적으로 드러내기 위해 `VoidSerializer`를 등록하기도 합니다. 그림의 아래쪽이 이 두 가지 방법입니다.

## 3. Partitioning

### partitioner.class (PARTITIONER_CLASS_CONFIG, null)

record가 어느 partition으로 producing되어야 하는지를 결정하는 Partitioner를 지정합니다. `org.apache.kafka.clients.producer.Partitioner`를 구현한 클래스라면 직접 구현한 클래스를 포함해 무엇이든 지정할 수 있습니다.

목적지 partition은 [프로듀서와 레코드](../kafka-producer-record/)에서 본 우선순위대로 결정됩니다. 이 가운데 `partitioner.class`는 2단계, 아래에서 볼 `partitioner.ignore.keys`는 3단계 조건에 걸립니다.

1. ProducerRecord에 partition number를 직접 명시했다면 그 번호를 사용합니다.
2. custom partitioner가 있다면, 즉 `partitioner.class`로 지정했다면 그것을 사용해서 partition number를 결정합니다.
3. key가 있고 key를 무시하라는 설정을 하지 않았다면 `hashing(key)` 결과를 사용합니다.
4. Sticky partitioning으로 동작합니다(v2.4, 2019년부터. 그 전까지는 Round Robin 방식이었습니다).

![partition 결정 순서 — 위에서부터 해당하는 첫 단계가 partition을 정한다](images/04_partition-decision.svg)

그림의 봉투는 partition number 없이 key만 넣은 레코드가 3단계에서 `hashing(key)`로 partition을 정하는 경로입니다. `partitioner.class`를 따로 지정하지 않았다면 2단계는 건너뛰고 1 → 3 → 4 순서로 동작합니다.

### partitioner.ignore.keys (PARTITIONER_IGNORE_KEYS_CONFIG, false)

이 값이 true가 되면 목적지 partition을 결정하는 데 key가 사용되지 않습니다. 위 그림에서 3단계의 "ignore.keys = false" 조건이 이 설정입니다. 다만 `partitioner.class`에 직접 Partitioner를 지정한 경우(예를 들어 custom partitioner를 구현해서 사용하는 경우)에는 2단계에서 이미 partition이 정해지므로 이 설정 값은 아무런 의미가 없습니다.

## 4. Accumulation과 compression

### batch.size (BATCH_SIZE_CONFIG, 16KB)

throughput 향상을 위해 같은 partition으로 향하는 레코드들은 배치(batch)에 모아서 처리합니다. 이때 batch size를 얼마로 할지를 이 설정이 결정합니다. 배치는 BufferPool에서 `batch.size`만큼을 할당받아 만들어집니다.

단일 레코드가 batch size보다 클 경우에는 그 레코드 크기만큼의 특별한 배치를 할당합니다. 예를 들어 레코드 크기가 24KB라면 24KB짜리 배치가 따로 만들어집니다.

![batch.size — 배치는 BufferPool에서 16KB씩 할당받고, 큰 레코드는 그 크기만큼 따로 받는다](images/05_batch-size-allocation.svg)

배치가 다 차지 않아도 뒤에서 볼 `linger.ms`가 지나면 처리되기 때문에, `batch.size`는 배치 크기의 상한선(upper bound)입니다. 배치를 만들 때마다 `batch.size`만큼 메모리를 잡기 때문에, 덜 찬 채로 보내지는 배치가 많으면 그만큼 메모리를 낭비할 가능성이 있습니다.

batch size를 정할 때의 트레이드오프는 아래와 같습니다.

![batch.size의 트레이드오프 — 작으면 throughput이 낮고, 크면 메모리 낭비 가능성이 커진다](images/06_batch-size-tradeoff.svg)

- 작은 batch size는 throughput을 낮추고, 큰 batch size는 메모리 낭비 가능성이 커집니다.
- batch size를 0으로 설정하면 batch로 동작하는 것을 비활성화(disable)합니다.
- sticky, hashing, custom 등 partitioning 방식과 상관없이 동일하게 동작하는 내용입니다.

### linger.ms (LINGER_MS_CONFIG, 5ms)

배치가 다 차지 않아도 `linger.ms` 시간만큼만 기다렸다가 처리됩니다(batch.size is upper bound of the batch size). 반대로 `linger.ms`만큼의 시간이 지나지 않았더라도 배치가 다 찼으면 처리됩니다(linger.ms is upper bound on the delay for batching). 두 조건 중 먼저 만족하는 쪽에서 배치가 전송 대상이 됩니다.

![linger.ms와 batch.size — 먼저 닿는 쪽에서 배치를 보낸다](images/07_linger-ms.svg)

Kafka 4.0부터 `linger.ms`의 기본값이 0ms에서 5ms로 바뀌었습니다. 링크드인, 넷플릭스 등에서 벤치마크한 결과, 아주 잠깐(5ms)이라도 기다려서 배치로 묶어 보내는 것이 throughput에도 훨씬 좋고, latency도 0ms일 때와 비슷하거나 오히려 더 좋아지는 결과를 확인했기 때문입니다.

### buffer.memory (BUFFER_MEMORY_CONFIG, 32MB)

BufferPool에서 batch들을 위해 할당할 수 있는 메모리의 상한선(upper bound)입니다. BufferPool 안에는 재사용 목적으로 batch들을 모아 두는 deque(free deque)가 있는데, 여기에는 `batch.size` 크기의 batch들만 모아 둡니다.

레코드를 accumulator로 append했을 때(`producer.send()` → `accumulator.append()`)의 동작은 아래와 같습니다.

- 이미 batch가 있고 레코드를 담을 잔여 공간이 있으면 레코드를 해당 배치에 추가합니다.
- 없으면 BufferPool에 `allocate(size, maxTimeToBlockMs)`를 요청하고, 아래 우선순위로 동작합니다.
  1. 요청한 size가 `batch.size`와 같고 deque에 batch가 있으면 그것을 할당합니다.
  2. 아니면 최대 메모리(`buffer.memory`) 대비 여유 공간이 있을 때 새로 만들어서 할당합니다.
  3. 아니면 최대 `max.block.ms` 동안 기다리며 여유 공간이 생기길 대기합니다. 이때 `producer.send()`가 블락됩니다.
  4. `max.block.ms`만큼 기다려도 여유 공간이 생기지 않으면 exception이 발생합니다.

![append()와 allocate() — 배치 자리를 찾는 순서](images/08_buffer-allocate.svg)

그림의 봉투는 기존 배치에도, deque에도, `buffer.memory` 안에도 자리가 없는 경우입니다. BufferPool이 가득 차 있으면 `producer.send()`가 3단계에서 블락되고, `max.block.ms`가 지나면 4단계의 exception으로 끝납니다.

### max.block.ms (MAX_BLOCK_MS_CONFIG, 60secs)

`producer.send()`가 최대로 대기하는 시간입니다. 이 시간이 지나도록 Producer의 BufferPool이 가득 차서 레코드를 배치에 담을 자리가 나지 않으면 exception이 발생합니다.

`max.block.ms`는 `producer.send()`뿐만 아니라 아래처럼 Producer의 다른 메서드에서도 최대 블락 시간 용도로 사용됩니다.

- `partitionsFor()`
- `initTransactions()`
- `sendOffsetsToTransaction()`
- `commitTransaction()`
- `abortTransaction()`

### compression.type (COMPRESSION_TYPE_CONFIG, none)

레코드를 압축해서 카프카 클러스터에 저장하고 싶을 때 사용합니다. 사용 가능한 값은 아래와 같습니다.

- none
- zstd: 압축률은 gzip과 비슷한데 압축 속도는 훨씬 빠릅니다. 디스크와 네트워크 비용을 줄일 수 있어 최근 많이 쓰는 추세입니다.
- lz4: 압축 속도를 최우선으로 합니다. 압축률은 zstd보다 못합니다.
- snappy: 최근 벤치마크에서는 전반적으로 속도와 압축률 모두 lz4나 zstd에 밀리는 경향이 있습니다.
- gzip: 과거에는 압축률이 가장 좋았습니다.

![compression.type — 압축은 batch 단위로 이루어진다](images/09_compression-batch.svg)

압축은 batch 단위로 이루어지기 때문에 batching을 더 많이 할수록 압축 효율이 좋아집니다. 즉 `batch.size`나 `linger.ms`를 늘릴수록 압축 효율이 더 좋아집니다.

## 5. Send requests to kafka cluster

### max.request.size (MAX_REQUEST_SIZE_CONFIG, 1MB)

Sender thread가 Accumulator로부터 `drain()`해 올 때, 각 브로커별로 전송할 batch들의 총합 크기의 상한선(upper bound)입니다. 즉 하나의 ClientRequest(또는 ProduceRequest)에 포함될 batch들의 총합 크기에 대한 상한선입니다.

![max.request.size — 브로커별로 묶은 ProduceRequest 하나의 상한](images/10_drain-max-request-size.svg)

그림에서 Broker0이 리더인 user_updates-0과 error_logs-1의 배치는 하나의 ProduceRequest로 묶여 Broker0으로 갑니다. 이 ProduceRequest에 담긴 batch들의 크기 합이 `max.request.size`를 넘을 수 없습니다.

이 값은 사실상 단일 ProducerRecord가 가질 수 있는 최대 크기를 의미한다고도 볼 수 있습니다. 이보다 큰 레코드를 보내면 exception이 발생합니다.

브로커 쪽에는 `message.max.bytes`라는 설정이 있습니다. 브로커가 허용 가능한 최대 레코드 크기이며, 이 설정과 `max.request.size`를 동일하게 맞추는 것이 좋습니다.

### send.buffer.bytes, receive.buffer.bytes

`send.buffer.bytes`(SEND_BUFFER_CONFIG, 128KB)와 `receive.buffer.bytes`(RECEIVE_BUFFER_CONFIG, 32KB)는 Producer의 NetworkClient가 TCP 통신을 할 때 소켓의 송·수신 버퍼 크기를 설정합니다. OS 레벨의 소켓 버퍼 크기(SO_SNDBUF, SO_RCVBUF)를 설정하는 옵션입니다.

### acks (ACKS_CONFIG, all)

Producer(NetworkClient)가 send 요청을 보내면, 몇 개의 replica(ISR 기준)까지 복제된 뒤에 요청에 대한 ACK(성공) 응답을 받을지 설정합니다. 설정 가능한 값은 아래와 같습니다.

- 0: ACK 응답을 기다리지 않고 바로 성공 처리합니다. 브로커도 요청을 처리만 할 뿐 응답하지 않습니다. 그러므로 재시도도 없고 `retries`도 의미가 없습니다.
- 1: 리더 레플리카에 write되면 바로 ACK 응답을 보냅니다. follower replica들이 write를 완료하기까지 기다리지는 않습니다.
- all: 리더를 포함한 모든 ISR(in-sync replicas)의 replica에 복제된 뒤에 ACK 응답을 보냅니다.
- -1: all과 동일합니다.

![acks — 0은 기다리지 않고, 1은 리더 write 뒤에, all은 ISR 복제 뒤에 ACK](images/11_acks-sequence.svg)

그림은 user_updates-0의 리더가 Broker1이고 Broker0과 Broker2가 팔로워인 경우입니다. 봉투는 `acks=all`의 경로를 따라가고, 왼쪽 표시는 `acks=0`과 `acks=1`이면 어느 시점에 성공으로 처리되는지를 나타냅니다. ACK를 늦게 받을수록 더 많은 replica에 기록된 뒤이므로, `acks`는 durability와 관련된 값입니다.

### min.insync.replicas (브로커 측 설정, 1)

`acks=all`일 때 Producer의 요청을 ACK하기 위해 필요한 최소한의 ISR replica 수를 설정합니다. 리더 replica도 포함한 숫자입니다. `acks=all`일 때 현재 ISR의 replica 수가 `min.insync.replicas`보다 작으면 예외(NotEnoughReplicas 또는 NotEnoughReplicasAfterAppend)가 발생합니다.

replication factor, `min.insync.replicas`, `acks`의 권장 값은 아래와 같습니다.

- replication factor: 3
- `min.insync.replicas`: 2
- `acks=all`

![min.insync.replicas — ISR 수가 기준보다 작으면 acks=all 요청은 예외](images/12_min-insync-replicas.svg)

그림은 권장 값으로 설정했을 때 ISR에 남은 replica 수에 따라 결과가 갈리는 예시입니다. ISR이 2개 이상이면 ACK를 받고, 1개로 줄면 NotEnoughReplicas 예외가 발생합니다.

### request.timeout.ms (REQUEST_TIMEOUT_MS_CONFIG, 30secs)

NetworkClient가 ClientRequest를 kafka cluster로 보낸 시점부터 응답(ACK)을 받기까지 기다리는 최대 시간입니다. 이 시간까지 응답을 받지 못하면 요청 실패로 간주하고 아래 두 가지 중 하나로 대응합니다.

- 재시도: 재시도 횟수(`retries`)가 남아 있고 아직 전체 허용 시간(`delivery.timeout.ms`)을 넘지 않았다면, `retry.backoff.ms`만큼 대기한 뒤 같은 메시지를 다시 브로커로 보냅니다.
- 재시도할 조건이 아니라면 exception이 발생합니다.

`acks=0`이면 응답을 기다리지 않으므로 이 값은 아무런 의미가 없습니다.

![request.timeout.ms와 재시도 — 응답이 없으면 조건을 보고 다시 보내거나 예외로 끝낸다](images/13_request-timeout-retry.svg)

그림의 봉투는 응답 없이 `request.timeout.ms`가 지나 재시도 조건을 확인하고, `retry.backoff.ms`만큼 기다린 뒤 같은 메시지를 다시 보내는 경로입니다. 재시도 조건 네 가지는 아래 `retries`에서 정리합니다.

### retries (RETRIES_CONFIG, 2147483647)

NetworkClient가 kafka cluster로 보낸 ClientRequest가 재시도 가능한 이유로 실패했을 때 재시도할 횟수입니다. 강의에서 든 실패 예는 아래와 같습니다.

| 재시도 가능한 실패 예 | 재시도 불가능한 실패 예 |
|------|------|
| `request.timeout.ms` 만료로 인한 timeout | MESSAGE_TOO_LARGE |
| LEADER_NOT_AVAILABLE (리더 선출 중) | |

재시도하려면 아래 조건을 모두 만족해야 합니다.

- `acks` ≠ 0
- 재시도 횟수를 아직 다 사용하지 않음
- `delivery.timeout.ms`가 아직 만료되지 않음
- 재시도 가능한 실패 발생

값을 0으로 주면 재시도하지 않고 어떤 실패라도 exception이 발생합니다. 핵심은 Producer가 알아서 재시도해 준다는 점이고, 이 값은 따로 수정하지 말고 `delivery.timeout.ms`로 조절하는 것을 권장합니다.

### retry.backoff.ms (RETRY_BACKOFF_MS_CONFIG, 100ms)

요청이 실패해서 재시도할 경우, 재시도하기 전에 잠시 기다리는 시간입니다. `retries=0`이거나 `acks=0`이면 재시도가 없으므로 이 값은 아무런 의미가 없습니다. 이 값 역시 수정하지 말고 `delivery.timeout.ms`로 조절하는 것을 권장합니다.

### max.in.flight.requests.per.connection (MAX_IN_FLIGHT_REQUESTS_PER_CONNECTION, 5)

Producer(NetworkClient)가 ACK를 받기 전에 보낼 수 있는 최대 요청(ClientRequest) 수입니다. 전체를 합친 개수가 아니라 각 브로커와의 연결별 최대 개수를 의미합니다.

이 값이 1보다 크고 `enable.idempotence=false`이며 재시도가 가능한 상황이면 순서 역전이 발생할 수 있습니다. 예를 들어 Producer가 A를 먼저 보냈는데 A는 실패하고 B는 성공한 경우, A가 재시도되면 카프카 클러스터 쪽에는 B, A 순서로 저장됩니다.

![max.in.flight.requests.per.connection — A가 실패해 재시도되면 B, A 순서로 저장된다](images/14_inflight-reorder.svg)

재시도를 비활성화하거나 `enable.idempotence=true`이면 순서가 보장됩니다. `max.in.flight.requests.per.connection=1`로 두는 방법도 있지만 throughput이 감소합니다. `enable.idempotence` 옵션은 이후 글에서 정리하겠습니다.

## 4~5. Delivery timeout

### delivery.timeout.ms (DELIVERY_TIMEOUT_MS_CONFIG, 2mins)

`producer.send()` 호출이 리턴된 시점, 즉 batch에 성공적으로 저장된 시점부터 카프카로부터 ACK를 받기까지 기다리는 최대 시간입니다. 재시도가 활성화되어 있다면 재시도 시간도 포함됩니다. 권장 값은 아래와 같습니다.

```text
delivery.timeout.ms >= linger.ms + request.timeout.ms + retry.backoff.ms
```

Accumulation 단계부터 Send requests 단계까지 걸쳐 있기 때문에 강의에서도 4~5단계로 따로 묶었습니다.

### timeout 관련 주요 설정 정리

지금까지 나온 timeout 관련 설정을 모아 보면 아래와 같습니다.

- `max.block.ms`(60secs): `producer.send()`부터 배치 저장 후 return까지의 최대 블락 시간
- `linger.ms`(5ms): 배치가 차기까지 기다리는 시간
- `request.timeout.ms`(30secs): NetworkClient가 요청을 보내고 ACK를 받기까지의 대기 시간
- `retry.backoff.ms`(100ms): 요청 실패로 재시도할 경우, 재시도하기 전 대기 시간
- `delivery.timeout.ms`(2mins): `producer.send()` 리턴부터 ACK를 받기까지의 최대 대기 시간

![timeout 관련 설정 — send()부터 ACK까지 어느 구간을 재는가](images/15_timeouts-timeline.svg)

그림은 강의에서 인용한 [KIP-91](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/66851583/KIP-91+Provide+Intuitive+User+Timeouts+in+The+Producer)의 그림을 다시 그린 것입니다. `max.block.ms`는 `send()` 안에서 배치에 저장되기까지를 재고, `delivery.timeout.ms`는 그 뒤 배치 대기, 전송, 재시도를 모두 포함해 ACK를 받을 때까지를 잽니다.

## Consumer에도 있는 같은 이름의 설정

아래 설정들은 Consumer에도 같은 이름으로 존재합니다.

- `client.id`
- `request.timeout.ms`
- `retry.backoff.ms`
- `send.buffer.bytes`
- `receive.buffer.bytes`

오늘은 프로듀서가 레코드를 보내는 다섯 단계를 따라가며 단계마다 쓰이는 주요 프로듀서 설정에 대해 정리하였습니다. 설정 하나하나를 따로 보면 많아 보이지만, 레코드가 어느 단계에 머무는 동안 무엇을 제한하는 값인지로 나눠 보니 기본값을 왜 그렇게 두었는지와 `retries` 대신 `delivery.timeout.ms`로 조절하라는 권장이 조금 더 이해가 되는 것 같습니다.

다음 글에서는 카프카의 commit과 High Watermark에 대해 정리하겠습니다.

참고 영상: [Kafka 4부: Producer 주요 설정](https://youtube.com/live/-uDZmf4xPA4?feature=share)
