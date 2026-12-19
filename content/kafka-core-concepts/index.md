---
title: "카프카의 주요 개념들"
tags: ["Kafka","브로커","파티션","컨슈머 그룹","복제","KRaft"]
summary: "카프카 클러스터와 브로커, 토픽·파티션·오프셋, 프로듀서와 컨슈머 그룹, 로그와 세그먼트, 복제와 ISR, Zookeeper와 KRaft까지 카프카를 공부하며 계속 만나게 될 개념들을 정리합니다."
---

이전에 [카프카는 무엇인가: 탄생 배경과 쓰기 좋은 경우](../kafka-what-is/)에 대해 작성하였습니다. 그 글에서는 카프카가 무엇이고 어떤 배경에서 탄생했는지를 정리했는데, 이번 글에서는 앞으로 카프카를 공부하면서 계속 마주치게 될 주요 개념들을 이어서 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Kafka, Kafka cluster, Broker
- Topic, Partition, Offset
- Producer, Consumer, Consumer Group
- Event, Message, Record
- Log, Segment
- Replication, Leader, Follower, ISR
- Zookeeper, KRaft

## Kafka, Kafka cluster, Broker

세 용어의 뜻은 아래와 같습니다.

- Kafka: 분산 이벤트 스트리밍 플랫폼
- Kafka cluster: 카프카가 동작하는 카프카 프로세스(서버)의 집합
- Broker: Kafka cluster를 구성하는 카프카 프로세스(서버) 각각

운영 환경에서는 보통 서버 한 대에 카프카 프로세스 하나를 띄워, 서버와 프로세스가 1:1 관계가 됩니다. 다만 한 서버에 여러 프로세스를 띄워서 클러스터를 구성할 수도 있습니다.

![Kafka cluster와 Broker — 서버마다 프로세스 하나, 또는 한 서버에 여러 프로세스](images/01_cluster-broker.svg)

그림의 왼쪽과 오른쪽 모두 브로커가 세 개인 클러스터입니다. 차이는 브로커가 서버 세 대에 나뉘어 있는지, 서버 한 대에 모여 있는지입니다.

카프카를 하나의 프로세스가 아니라 클러스터로 구성하는 이유는 두 가지입니다.

- 브로커를 추가하는 방식으로 수평 확장(scale out)이 쉽습니다.
- 데이터를 여러 브로커에 분산하고 복제해 두기 때문에 장애 허용성(fault tolerance)을 확보할 수 있습니다.

## Topic, Partition, Offset

### Topic

Topic은 메시지가 분류되어 저장되는 주제 혹은 카테고리입니다. 예를 들어 사용자 정보 변경 메시지를 모아 두는 `user_info_change` 같은 토픽을 만들 수 있고, 하나의 카프카에 여러 개의 토픽을 만들 수 있습니다.

### Partition

토픽은 병렬 처리(high throughput)를 위해 여러 개의 Partition으로 나뉩니다. 메시지는 partition들 중 한 곳에 immutable로 append됩니다. 이미 쓰인 메시지를 고치지 않고, 끝에 이어 붙이기만 한다는 뜻입니다.

![Topic과 Partition — 메시지는 파티션 하나의 끝에 이어 붙는다](images/02_topic-partition-append.svg)

그림에서 새 메시지는 세 파티션 중 partition0 한 곳에만 들어가고, 그 파티션의 맨 끝에 붙습니다.

파티션의 성질을 정리하면 아래와 같습니다.

- FIFO 구조이지만, 소비되는 즉시 삭제되지는 않는 log 성격을 가집니다. 메시지는 정해진 retention 기간 동안 남아 있습니다.
- 하나의 메시지는 반드시 하나의 partition에만 저장됩니다.
- 내용이 같은 메시지를 두 번 보냈다면 서로 다른 메시지이므로, 각각 별개로 저장됩니다.

강의에서는 파티션 설명 중 부족했던 부분을 보충해 주셨는데, 카프카의 scalability와 distributed 특징이 partition을 통해 구현된다는 점입니다. 하나의 topic은 partition 단위로 여러 브로커에 분산 저장되고(distributed), 덕분에 broker를 추가하거나 partition을 추가하기가 쉬워집니다(scalability).

![Partition 단위 분산 저장 — 한 토픽의 파티션이 여러 브로커에 나뉘어 저장된다](images/03_partition-distributed.svg)

그림처럼 토픽 하나가 통째로 한 브로커에 있는 것이 아니라, 파티션마다 다른 브로커에 놓일 수 있습니다.

### Offset

Offset은 partition 안에 저장된 메시지들의 순서입니다. 0부터 순차적으로 증가하는 64비트 숫자입니다. 앞의 그림에서 각 칸에 적힌 0, 1, 2… 가 오프셋이고, 파티션마다 따로 증가하기 때문에 partition0은 8까지, partition1과 partition2는 7까지 차 있습니다.

## Producer와 Consumer

### Producer

Producer는 애플리케이션에서 발생한 이벤트(메시지)를 topic에 저장합니다. 이때 이벤트가 어떤 partition에 저장되어야 하는지는 partitioner가 결정합니다.

![Producer와 partitioner — 이벤트가 저장될 파티션을 정해 그 끝에 쓴다](images/04_producer-partitioner.svg)

그림은 프로듀서가 보낸 이벤트가 partitioner를 거쳐 파티션 하나에 쓰이는 흐름입니다. 어느 파티션으로 갈지는 partitioner가 정하고, 쓰는 자리는 앞에서 본 것처럼 그 파티션의 맨 끝입니다.

### Consumer

Consumer는 topic에 저장된 이벤트를 consume해서 목적에 맞게 처리합니다. 어디까지 consume했는지는 offset으로 추적합니다.

### Consumer Group

Consumer Group은 동일한 목적으로 묶인 consumer들의 그룹입니다. 특징은 아래와 같습니다.

- 같은 group에 속한 consumer들은 partition들을 나눠 맡아 메시지를 처리합니다.
- 어디까지 읽었는지(offset)는 consumer group 단위로 관리됩니다. 그래서 특정 consumer가 죽어도 같은 그룹의 다른 consumer가 이어서 처리할 수 있습니다.
- partition 수보다 consumer가 더 많으면 맡을 파티션이 없는 consumer가 생깁니다.
- 서로 다른 consumer group은 같은 topic도 독립적으로 consume합니다.
- 모든 consumer는 반드시 단 하나의 consumer group에 속해야 합니다.

![Consumer Group — 그룹 안에서는 파티션을 나눠 맡고, 그룹끼리는 따로 읽는다](images/05_consumer-groups.svg)

그림에서 두 그룹은 같은 토픽의 세 파티션을 각각 따로 읽습니다. 그룹 A는 컨슈머 세 개가 파티션을 하나씩 맡고, 그룹 B는 네 번째 컨슈머 C4가 맡을 파티션이 없어 놀게 됩니다. 그룹마다 오프셋을 따로 관리하기 때문에 한 그룹이 읽었다고 다른 그룹이 그 메시지를 못 읽는 일은 없습니다.

## Event, Message, Record

카프카에 오가는 데이터를 Event, Message, Record라고 부릅니다. 세 용어는 모두 같은 대상을 가리키지만 강조하는 관점이 다르고, 엄격히 구분해서 쓰지는 않습니다.

- Event: 비즈니스 관점입니다. source application에서 발생한 일 혹은 사실임을 강조합니다.
- Message: 전달 관점입니다. producer에서 consumer로 전달된다는 것을 강조합니다.
- Record: 카프카 내부 관점입니다. 카프카에 저장되는 데이터 그 자체를 강조합니다.

![Event, Message, Record — 같은 데이터를 보는 세 가지 관점](images/06_event-message-record.svg)

그림처럼 같은 데이터라도 발생한 사실로 볼 때는 Event, 전달되는 것으로 볼 때는 Message, 카프카에 저장된 데이터로 볼 때는 Record라고 부릅니다.

## Log와 Segment

Log는 하나의 파티션에 순서대로 append되는 immutable한 메시지 흐름(stream)입니다. Segment는 이 Log를 실제로 저장하기 위해 여러 개의 파일로 나눈 단위입니다.

하나의 segment는 `.log`, `.index`, `.timeindex` 세 개의 파일로 구성됩니다. `user_info_change` 토픽의 0번 파티션 디렉터리를 보면 아래와 같습니다.

```text
user_info_change-0 > ls 
00000000000000000000.log
00000000000000000000.index
00000000000000000000.timeindex
```

Log를 하나의 파일로 두지 않고 segment로 나눠서 관리하는 이유는 아래와 같습니다.

- log를 하나의 파일로 관리하면 파일 크기가 너무 커져서 관리가 어렵습니다.
- 일정 크기(기본 1GB)나 시간(기본 7일) 단위로 새로운 segment를 만듭니다.
- 현재 쓰고 있는 active segment에만 append할 수 있고, 나머지 segment들은 immutable입니다.
- log는 segment 단위로 삭제됩니다. 특정 시간이나 사이즈를 넘으면 가장 오래된 segment부터 삭제됩니다.

![Log와 Segment — 쓰기는 active segment에만, 삭제는 가장 오래된 segment부터](images/07_log-segment.svg)

그림에서 새 메시지는 오른쪽 끝의 active segment에만 붙고, 삭제는 왼쪽 끝의 가장 오래된 segment부터 파일 단위로 이뤄집니다.

## Replication, Leader, Follower, ISR

Replication은 각 partition의 데이터를 여러 브로커에 복제해서, 일부 브로커에 문제가 생겨도 메시지 유실 없이 Kafka가 정상적으로 동작하도록 하는 기능입니다. 관련 용어는 아래와 같습니다.

- Leader: partition에 대한 produce/consume 요청을 처리하는 브로커입니다. 한 partition당 하나만 존재합니다.
- Follower: Leader로부터 partition을 복제해서 저장하고 있는 브로커입니다.
- Replica: partition의 원본과 복제본을 가지고 있는 브로커들 전체를 말합니다.
- ISR(In-Sync Replicas): 복제가 잘 되고 있어서 Leader와 동기화된 상태인 replica들입니다. Leader에 장애가 나면 여기서 새로운 Leader를 선출합니다.
- replication-factor: topic을 생성할 때 원본을 포함해 복제본을 몇 개 둘 것인지 정하는 설정입니다. 보통 3을 추천하며, broker 수보다 클 수는 없습니다.

강의에서는 `user_info_change` 토픽을 replication-factor 3으로 두고, 파티션이 1개일 때와 2개일 때를 예로 들었습니다. 파티션이 1개이면 Broker1이 partition0의 Leader이고, Broker2와 Broker3이 Follower가 됩니다.

![Replication — 리더가 요청을 받고 팔로워가 리더의 파티션을 복제한다](images/08_replication-leader-follower.svg)

그림은 프로듀서의 요청을 partition0의 Leader인 Broker1이 받고, Follower인 Broker2와 Broker3이 Leader로부터 같은 데이터를 복제해 가는 모습입니다. 이렇게 Leader와 동기화된 상태를 유지하는 replica들이 ISR이 되고, Leader에 장애가 나면 이 중에서 새로운 Leader가 선출됩니다.

파티션을 2개로 늘리면 브로커 4개에 파티션이 아래 그림처럼 놓입니다.

![파티션 2개, replication-factor 3 — 파티션마다 리더가 다른 브로커에 있다](images/09_replication-two-partitions.svg)

partition0의 Leader는 Broker1, partition1의 Leader는 Broker2입니다. Broker2는 partition0에서는 Follower이면서 partition1에서는 Leader가 되는 것처럼, 한 브로커가 파티션마다 다른 역할을 맡을 수 있습니다.

## Zookeeper와 KRaft

Zookeeper는 Kafka라는 분산 시스템을 안정적이고 일관성 있게 유지하는 데 필요한 메타데이터를 관리하고 조정 작업을 수행하던 시스템입니다. 운영 복잡성, 스케일링 등 여러 이슈로 지금은 은퇴하였습니다.

KRaft는 Zookeeper가 하던 역할을 Kafka cluster 내부의 일부 노드들이 수행하는 방식입니다. 그래서 더 이상 Zookeeper cluster를 따로 구축하고 관리할 필요가 없어졌습니다.

![Zookeeper와 KRaft — 메타데이터 관리를 클러스터 바깥에서 안으로](images/10_zookeeper-kraft.svg)

그림의 왼쪽은 Kafka cluster 옆에 Zookeeper cluster를 따로 두는 구성이고, 오른쪽은 Kafka cluster 안의 일부 노드가 그 역할을 맡는 구성입니다. Zookeeper를 대체하게 된 배경은 [Confluent의 글](https://www.confluent.io/learn/zookeeper-kafka/#why-is-kafka-replacing-zookeeper)에 정리되어 있습니다.

오늘은 카프카 클러스터와 브로커, 토픽·파티션·오프셋, 프로듀서와 컨슈머 그룹, Event·Message·Record, 로그와 세그먼트, 복제와 ISR, Zookeeper와 KRaft까지 카프카의 주요 개념들에 대해 정리하였습니다. 용어가 많지만 대부분 파티션을 중심으로 이어져 있어서, 파티션이 어떻게 나뉘고 저장되고 복제되는지를 기억해 두면 이후 내용을 따라가기 쉬울 것 같습니다.

다음 글에서는 프로듀서와 레코드에 대해 정리하겠습니다.

참고 영상: [Kafka 2부: 카프카의 주요 개념들. 큰 그림 잡기](https://youtube.com/live/VCSjdgV6d2c?feature=share)
