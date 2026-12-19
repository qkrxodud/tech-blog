---
title: "카프카의 commit과 High Watermark"
tags: ["Kafka","High Watermark","ISR","LEO","offset commit","복제"]
summary: "카프카의 Consumer commit과 Broker-side commit을 나누고, 리더와 팔로워가 FetchRequest·FetchResponse를 주고받으며 High Watermark와 LEO가 움직이는 과정, 팔로워가 ISR에서 제외되는 조건까지 정리합니다."
---

이전에 [카프카 프로듀서의 주요 설정](../kafka-producer-config/)에 대해 작성하였습니다. 그 글에서 acks와 min.insync.replicas를 다뤘는데, 이번 글에서는 카프카에서 commit이라는 말이 가리키는 두 가지와, 브로커 쪽 commit의 기준이 되는 High Watermark가 복제 과정에서 실제로 어떻게 움직이는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Consumer commit과 Broker-side commit
- High Watermark(HW)와 LEO(Log End Offset)
- 레코드가 복제되며 HW가 전진하는 과정(`acks=all`, `acks=1`)
- 팔로워 레플리카가 ISR에서 제외될 때와 그 조건

## 카프카에 존재하는 두 가지 commit

카프카에서 commit이라는 말은 두 곳에서 쓰입니다.

1. Consumer commit: Consumer가 처리한 위치를 커밋합니다.
2. Broker-side commit: leader replica가 ISR(in-sync replica)에 속한 모든 replica에 복제된 레코드를 커밋합니다.

![카프카의 두 가지 commit — Consumer commit과 Broker-side commit](images/01_two-commits.svg)

그림처럼 Consumer commit은 컨슈머가 어디까지 처리했는지를 남기는 것이고, Broker-side commit은 리더가 어디까지 안전하게 복제됐는지를 표시하는 것입니다. 이름은 같지만 주체와 의미가 다르기 때문에 나눠서 보겠습니다.

## Consumer commit

Consumer commit은 Consumer가 consume해서 처리한 records의 마지막 offset에 1을 더한 값, 즉 다음 차례의 offset을 커밋하는 것입니다. 커밋된 offset의 직전까지는 consumer에서 처리가 완료됐다는 의미입니다.

강의 예시에서는 Broker1이 logs-0 파티션의 리더이고, Broker0과 Broker2가 팔로워입니다. 컨슈머는 아래 순서로 커밋합니다.

1. offset 4까지의 레코드들을 consume합니다.
2. consume한 레코드들을 모두 처리합니다.
3. consume한 레코드들의 마지막 offset의 다음 offset을 Group Coordinator에 commit합니다. 여기서는 offset 5입니다.

![Consumer commit — offset 4까지 처리하고 offset 5를 커밋한다](images/02_consumer-commit.svg)

커밋한 값이 4가 아니라 5라는 점이 헷갈리기 쉽습니다. 커밋된 offset은 다음에 읽을 자리이고, 그 직전인 offset 4까지 처리가 끝났다는 뜻으로 보면 됩니다.

## Broker-side commit과 High Watermark

Broker-side commit은 ISR에 속한 모든 replica에 레코드가 복제되면 leader replica가 해당 레코드를 커밋하는 것으로, 복제가 안전하게 완료됐다는 의미입니다. 그리고 레코드를 커밋한다는 것은 High Watermark를 해당 레코드의 오프셋 다음까지 전진시키는 것을 의미합니다.

- HW(High Watermark): 커밋된, 즉 믿고 consume할 수 있는 레코드들의 offset의 상한 경계입니다. exclusive offset이라서 HW 값 자체는 포함하지 않습니다.

consumer는 HW 이전의 레코드들만 읽어 갑니다.

![High Watermark — HW 이전은 커밋되어 읽을 수 있고, 이후는 아직 읽지 않는다](images/03_hw-boundary.svg)

그림에서 HW가 2이면 offset 0과 1은 커밋된 레코드이고 컨슈머가 읽을 수 있습니다. offset 2와 3은 리더에 쓰였더라도 아직 커밋되지 않았기 때문에 컨슈머가 읽어 가지 않습니다.

## 레코드 하나가 커밋되는 과정

강의에서는 브로커 세 대(Broker1이 리더, Broker0과 Broker2가 팔로워)에 `acks=all`, `min.insync.replicas=2`인 상태로 레코드가 커밋되는 과정을 한 단계씩 보여 줍니다. 팔로워는 리더에게 FetchRequest를 보내 레코드를 가져가고, 리더는 FetchResponse에 레코드와 함께 자신의 hw를 담아 돌려줍니다.

레코드가 하나도 없을 때도 팔로워는 `FetchRequest (offset=0, ...)`를 보내고, 리더는 `FetchResponse (hw=0, records=[], ...)`로 빈 응답을 돌려줍니다.

### 복제: 리더에 쓰인 R0를 팔로워가 가져간다

프로듀서가 R0를 produce하면 리더인 Broker1의 offset 0에 쓰입니다. 이어서 두 팔로워가 `FetchRequest (offset=0, ...)`를 보내면, 리더는 `FetchResponse (hw=0, records=[R0], ...)`로 R0를 돌려주고 팔로워도 offset 0에 R0를 저장합니다.

![복제 — 리더에 쓰인 R0를 두 팔로워가 FetchRequest로 가져간다](images/04_r0-replicate.svg)

이 시점에 R0는 세 replica 모두에 있지만 HW는 아직 0입니다. 리더는 팔로워들이 다음 FetchRequest를 보내기 전까지 R0가 복제됐다는 것을 알지 못합니다.

### HW 전진: 다음 FetchRequest에서 복제를 확인한다

R0를 저장한 팔로워들은 다음에 `FetchRequest (offset=1, ...)`을 보냅니다. Broker0의 요청이 먼저 도착했을 때는 Broker2가 아직 offset 1을 요청하지 않았기 때문에, 리더는 `FetchResponse (hw=0, records=[], ...)`로 응답합니다.

이어서 Broker2의 `FetchRequest (offset=1, ...)`이 도착하면, 리더는 팔로워들이 요청한 다음 offset이 모두 1이라는 것을 확인합니다. offset 1 직전까지는 모두 복제됐다는 뜻이므로 리더는 HW를 1로 전진시킵니다. R0가 커밋된 것입니다. 그다음 Broker2에 `FetchResponse (hw=1, records=[], ...)`를 보내 Broker2도 HW를 1로 올리고, 프로듀서에게 OK를 응답합니다.

Broker0은 다음 `FetchRequest (offset=1, ...)`에 대한 `FetchResponse (hw=1, records=[], ...)`를 받고 나서야 HW를 1로 올립니다.

![HW 전진 — 다음 offset이 모두 1이 되면 리더가 HW를 1로 올린다](images/05_r0-hw-advance.svg)

그림에서 리더의 HW가 먼저 오르고, 팔로워의 HW는 그다음 FetchResponse를 받을 때 따라 오릅니다. 이처럼 Leader와 Follower의 HW가 증가하는 데는 약간의 시간 차가 존재합니다.

## LEO(Log End Offset)

HW와 함께 보는 값이 LEO입니다.

- LEO(Log End Offset): 마지막으로 append된 레코드의 그 다음 offset

R0가 세 replica 모두에 저장된 지금은 세 replica의 LEO가 모두 1입니다. 팔로워가 FetchRequest에 담아 보내는 offset이 곧 그 팔로워의 다음 offset이므로, 리더는 이 값으로 각 replica의 LEO를 알고 있습니다. 강의에서는 이를 "leader 관점에서" 본 LEO 표(F0, L1, F2)로 보여 주고, 뒤의 `acks=1` 그림들의 메모에도 같은 표기를 썼습니다.

앞에서 리더가 HW를 1로 올린 것도 이 표의 값이 모두 1이 됐기 때문입니다. 뒤에서 보겠지만 리더는 이 표에서 LEO의 최소값을 보고, 그 직전까지는 모두 복제됐다고 판단합니다.

## acks=1일 때 HW와 LEO

다음 예시부터는 프로듀서 설정을 `acks=1`로 바꿔서 진행합니다.

### R1: 리더에 쓰이자마자 OK

프로듀서가 R1을 produce하면 리더의 offset 1에 쓰이고 리더의 LEO는 2가 됩니다. `acks=1`이기 때문에 리더는 팔로워의 복제를 기다리지 않고 바로 OK를 응답합니다.

Broker0이 `FetchRequest (offset=1, ...)`을 보내면 리더는 `FetchResponse (hw=1, records=[R1], ...)`을 돌려주고, Broker0은 R1을 저장해 LEO가 2가 됩니다. 이때 리더는 LEO 2에 HW 1, Broker0도 LEO 2에 HW 1입니다. 이처럼 각 replica는 LEO >= HW인 특징을 보입니다.

다만 리더가 아는 Broker0의 LEO는 여전히 1이라서, 실제 LEO와 리더 관점의 LEO 사이에 차이가 생깁니다.

Broker0이 다음 `FetchRequest (offset=2, ...)`를 보내면 리더는 Broker0의 LEO를 2로 맞춥니다. 하지만 Broker2의 LEO가 아직 1이므로 HW는 1에 머물고, `FetchResponse (hw=1, records=[], ...)`를 돌려줍니다.

![acks=1에서 R1 — 리더에 쓰이자마자 OK, 리더가 아는 LEO는 한 박자 늦다](images/06_r1-acks1.svg)

그림의 빨간 메모가 차이가 생긴 순간이고, 회색 메모가 다음 FetchRequest로 리더 관점의 LEO가 실제 값과 맞춰진 순간입니다.

### R2, R3: Broker2가 한 번에 따라잡는다

이어서 프로듀서가 R2, R3을 한 번에 produce하면 리더의 offset 2, 3에 쓰이고 리더의 LEO는 4가 됩니다. 이번에도 리더는 바로 OK를 응답합니다.

이제 Broker2가 `FetchRequest (offset=1, ...)`을 보냅니다. 리더는 `FetchResponse (hw=1, records=[R1, R2, R3], ...)`로 밀린 레코드를 한 번에 돌려주고, Broker2의 LEO는 4가 됩니다. 리더의 표에는 아직 1로 남아 있어 여기서도 차이가 생깁니다.

Broker2가 `FetchRequest (offset=4, ...)`를 보내면 리더의 표가 F0 2, L1 4, F2 4로 맞춰집니다. LEO들의 최소값이 2이므로 offset 2 직전까지는 모두 복제됐다는 뜻이고, 리더는 HW를 2로 전진시킵니다. Broker2는 `FetchResponse (hw=2, records=[], ...)`를 받아 HW를 2로 올립니다.

![R2, R3 — Broker2가 따라잡자 LEO 최소값 2까지 HW가 오른다](images/07_r2r3-broker2.svg)

리더에는 offset 3까지 쓰여 있지만, Broker0이 아직 offset 1까지만 가지고 있기 때문에 HW는 2에서 멈춥니다.

### Quiz: consumer는 offset 몇까지 consume할 수 있을까

강의에서는 이 시점에 consumer가 offset 몇까지 consume할 수 있는지 퀴즈를 냈습니다. 리더에는 offset 3까지 있지만 HW가 2이고, consumer는 HW 이전의 레코드들만 읽어 가기 때문에 offset 1까지 consume할 수 있습니다.

![Quiz — HW가 2이므로 consumer는 offset 1까지 consume한다](images/08_quiz-state.svg)

그림에서 초록 칸이 HW 이전의 커밋된 레코드이고, 노란 칸은 리더와 Broker2에 쓰였지만 아직 커밋되지 않은 레코드입니다.

### Broker0이 따라잡고 HW가 4까지

Broker0이 `FetchRequest (offset=2, ...)`를 보내면 리더는 `FetchResponse (hw=2, records=[R2, R3], ...)`을 돌려주고, Broker0은 R2, R3을 저장하면서 HW를 2로 올립니다. Broker0의 실제 LEO는 4가 되지만 리더의 표에는 아직 2입니다.

Broker0이 다음 `FetchRequest (offset=4, ...)`를 보내면 리더의 표가 4, 4, 4로 맞춰집니다. LEO들의 최소값이 4이므로 리더는 HW를 4로 전진시키고, Broker0에 `FetchResponse (hw=4, records=[], ...)`를 보내 Broker0도 HW를 4로 올립니다. 마지막으로 Broker2가 `FetchRequest (offset=4, ...)`를 보내 `FetchResponse (hw=4, records=[], ...)`를 받으면 Broker2의 HW도 4가 됩니다.

![Broker0까지 따라잡으면 LEO가 4, 4, 4가 되고 HW가 4로 오른다](images/09_broker0-catchup.svg)

여기까지 보면 리더의 HW는 팔로워가 보낸 FetchRequest의 offset으로 정해지고, 팔로워의 HW는 리더의 FetchResponse에 담긴 hw를 받아 따라갑니다.

## 팔로워 레플리카가 ISR에서 제외된다면

이번에는 브로커 다운 같은 이유로 팔로워 레플리카가 ISR에서 제외되는 경우입니다. 프로듀서 설정은 다시 `acks=all`이고, Broker2가 ISR에서 제외된 상태입니다.

프로듀서가 R4를 produce하면 리더의 offset 4에 쓰이고 리더의 LEO는 5가 됩니다. Broker0이 `FetchRequest (offset=4, ...)`로 R4를 가져가고, 다음 `FetchRequest (offset=5, ...)`를 보내면 리더의 표는 F0 5, L1 5가 됩니다. Broker2의 LEO는 4에 머물러 있지만 ISR에서 제외됐기 때문에 기준에서 빠지고, 리더는 HW를 5로 전진시킵니다. Broker0은 `FetchResponse (hw=5, records=[], ...)`를 받고, 프로듀서는 OK 응답을 받습니다.

![ISR에서 빠진 Broker2를 기다리지 않고 HW가 5로 오른다](images/10_isr-shrink.svg)

Broker-side commit의 기준이 ISR에 속한 모든 replica이기 때문에, ISR에서 빠진 Broker2를 기다리지 않고 커밋이 진행됩니다. 이 예시에서는 `min.insync.replicas=2`가 설정되어 있고, ISR에는 Broker1과 Broker0 두 replica가 남아 있습니다.

## 팔로워 레플리카는 언제 ISR에서 제외되나

ISR에서 제외되는 기준은 브로커 설정으로 정해집니다.

- `replica.lag.time.max.ms` (브로커 설정, 30secs): 아래 두 조건 중 하나에 해당하면 ISR에서 제외합니다.
  - 이 시간 동안 follower가 leader에게 FetchRequest를 보내지 않으면 제외합니다.
  - 이 시간 동안 follower가 leader의 LEO(Log End Offset)를 따라잡지 못하면 제외합니다.
- `replica.lag.max.messages` (브로커 설정, 4,000): follower가 이 메시지(=레코드) 수 이상으로 리더와 간격이 벌어지면 ISR에서 제외합니다. 0.9.0.0 버전부터 이 옵션은 제외되었습니다.

![팔로워 레플리카가 ISR에서 제외되는 조건과 ISR이 중요한 이유](images/11_isr-conditions.svg)

## 브로커 장애 관점에서 ISR이 중요한 이유

leader가 다운되면 ISR 중에 하나의 replica가 leader가 됩니다. 커밋은 ISR에 속한 모든 replica에 복제됐다는 뜻이므로, ISR 중에서 새 leader를 뽑으면 커밋된 레코드는 새 leader에도 남아 있게 됩니다.

오늘은 카프카의 Consumer commit과 Broker-side commit, 그리고 Broker-side commit의 기준이 되는 High Watermark와 LEO가 FetchRequest와 FetchResponse를 주고받으며 어떻게 움직이는지 정리하였습니다. 슬라이드를 한 장씩 따라가 보니, 리더의 HW는 팔로워가 다음에 요청하는 offset을 보고 오르고 팔로워의 HW는 그다음 응답을 받아야 따라 오른다는 시간 차가 가장 기억에 남는 것 같습니다.

다음 글에서는 leader epoch에 대해 정리하겠습니다.

참고 영상: [Kafka 5부: Commit과 High Watermark](https://youtube.com/live/aBl9YZrwXZ0?feature=share)
