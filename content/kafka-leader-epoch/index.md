---
title: "Leader Epoch와 리더 교체 후의 데이터 정합성"
tags: ["Kafka","Leader Epoch","High Watermark","복제","ISR"]
summary: "리더가 다운된 뒤 레플리카마다 같은 offset에 다른 레코드가 남는 문제와, HW 기준으로 지우던 KIP-101 이전 방식의 한계, 이를 해결한 Leader Epoch와 leader-epoch-checkpoint 파일을 정리합니다."
---

이전에 [카프카의 commit과 High Watermark](../kafka-commit-high-watermark/)에 대해 작성하였습니다. 그 글에서는 팔로워가 FetchRequest로 리더의 레코드를 복제하고, 리더가 High Watermark(HW)를 올리면서 레코드가 commit되는 과정을 정리했는데, 이번 글에서는 그 도중에 리더가 다운되면 어떤 문제가 생기는지와 이를 해결하기 위해 도입된 Leader Epoch에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 리더 다운과 데이터 정합성 문제
- KIP-101 이전(v0.11.0 이전): HW부터 그 이후 레코드는 버리는 방식
- HW 기준 삭제 방식에서도 생기는 문제
- KIP-101 이후(v0.11.0부터): Leader Epoch
- leader-epoch-checkpoint 파일 해석

글에 나오는 예시는 모두 파티션 `logs-0` 하나를 브로커 세 대(Broker0, Broker1, Broker2)가 복제하고 있는 상황이고, 프로듀서는 `acks=all`, 토픽은 `min.insync.replicas=2`로 설정되어 있습니다. 그림의 칸은 파티션의 offset이고, 칸 위의 초록 표식이 각 브로커의 HW입니다.

## 리더 다운과 데이터 정합성 문제

### 리더가 R을 받은 뒤 다운된다

처음에는 Broker1이 리더이고 Broker0과 Broker2가 팔로워입니다. 프로듀서가 레코드 R을 produce하면 리더의 offset 0에 R이 쓰이고, Broker0이 `FetchRequest (offset=0, ...)`를 보내 `FetchResponse (hw=0, records=[R], ...)`로 R을 복제해 갑니다.

![리더 다운 — R이 Broker0에만 복제된 채 리더가 죽는다](images/01_leader-down.svg)

그림에서 Broker0은 R을 받았지만 응답의 hw가 0이었기 때문에 HW는 그대로 0입니다. Broker2는 아직 R을 가져가지 못했습니다. 이 상태에서 리더인 Broker1이 다운되고, 프로듀서는 응답을 받지 못해 Exception을 받습니다.

### 새 리더에서는 offset 0이 M이 된다

ISR에 있으면 팔로워 누구나 리더가 될 수 있습니다. 여기서는 R을 갖지 않은 Broker2가 새 리더가 되었습니다.

![새 리더 Broker2 — 같은 offset 0에 서로 다른 레코드가 남는다](images/02_new-leader-data-mismatch.svg)

새 리더 Broker2에 레코드 M이 produce되면 Broker2의 offset 0에는 M이 쓰입니다. Broker0은 자기 로그 끝인 offset 1부터 달라고 `FetchRequest (offset=1, ...)`를 보내고, 리더는 `FetchResponse (hw=1, records=[], ...)`로 답합니다. Broker0 입장에서는 받을 레코드가 없으니 HW만 1로 올리고, 프로듀서는 OK를 받습니다.

이후 다운되었던 Broker1이 복구되어 팔로워로 돌아옵니다(ISR 복귀 전). Broker1도 offset 1부터 fetch해 `hw=1, records=[]`를 받고 ISR로 복귀합니다. 결과적으로 offset 0이 Broker0과 Broker1은 R, Broker2는 M인 상태가 되고, 모든 레플리카가 ISR 안에 있는데도 데이터 차이가 생깁니다.

## 정합성 문제 해결: HW부터 그 이후 레코드는 버리자

[KIP-101](https://cwiki.apache.org/confluence/spaces/KAFKA/pages/67634337/KIP-101+-+Alter+Replication+Protocol+to+use+Leader+Epoch+rather+than+High+Watermark+for+Truncation) 이전 시대(v0.11.0 이전)에는 이 문제를 HW를 기준으로 해결하였습니다. 규칙은 아래 두 가지입니다.

- 레플리카가 재시작 됐거나 복구 됐을 때, 해당 레플리카의 HW부터 이후 레코드들을 모두 삭제합니다(리더, 팔로워 공통).
- 팔로워 레플리카의 리더가 다른 리더로 바뀌었을 때, 해당 팔로워는 HW 이후 레코드들을 모두 삭제합니다.

![KIP-101 이전 — HW부터 그 이후 레코드는 버린다](images/03_hw-truncation-rules.svg)

HW까지는 commit된 레코드이니 남기고, 그 뒤는 확실하지 않으니 지운 다음 리더에게서 다시 받아 오자는 생각입니다. 앞의 상황으로 돌아가 이 규칙을 적용해 보겠습니다.

### 리더가 바뀐 Broker0

Broker2가 새 리더가 되면 Broker0은 리더가 바뀐 팔로워입니다. Broker0의 HW는 0이므로 offset 0부터 지우고, R이 사라집니다.

![HW 기준 삭제 ① — 리더가 바뀐 Broker0은 R을 버리고 M을 받는다](images/04_hw-truncation-follower.svg)

그다음 새 리더에 M이 produce되면, Broker0은 이제 `FetchRequest (offset=0, ...)`를 보내 `FetchResponse (hw=0, records=[M], ...)`로 M을 받습니다. 이어서 offset 1을 fetch해 `hw=1`을 받고 HW를 1로 올리며, 프로듀서도 OK를 받습니다. Broker0과 Broker2의 offset 0이 모두 M이 되었습니다.

### 복구된 Broker1

Broker1이 복구되어 팔로워로 돌아오면, 이번에는 첫 번째 규칙(재시작·복구)이 적용됩니다. Broker1의 HW도 0이었으므로 offset 0의 R을 지웁니다.

![HW 기준 삭제 ② — 복구된 Broker1도 R을 버리고 데이터 차이가 사라진다](images/05_hw-truncation-recovered.svg)

지운 뒤 `FetchRequest (offset=0, ...)`로 `FetchResponse (hw=1, records=[M], ...)`를 받으면 Broker1의 offset 0도 M이 됩니다. 세 브로커의 로그가 같아졌으니, 앞에서 본 데이터 차이는 해결되었습니다.

## 그런데 HW 기준 삭제 방식에서도 문제가 생긴다

이 방식에도 문제가 있습니다. 설명의 편의를 위해 이번에는 리더 파티션을 가운데에 두고 보겠습니다. 리더는 Broker2이고, 세 브로커 모두 offset 0에 M을 가지고 있으며 LEO는 모두 1입니다.

### H가 commit되었지만 Broker0의 HW는 1이다

프로듀서가 레코드 H를 produce하면 리더 Broker2의 offset 1에 H가 쓰입니다. 두 팔로워는 `FetchRequest (offset=1, ...)`를 보내 `FetchResponse (hw=1, records=[H], ...)`로 H를 받습니다.

![HW 기준 삭제의 문제 ① — H는 커밋됐지만 Broker0의 HW는 아직 1이다](images/06_hw-case-setup.svg)

Broker0이 먼저 `FetchRequest (offset=2, ...)`를 보내는데, 이때는 Broker1이 아직 H를 가져간 것을 리더가 모르기 때문에 응답은 `hw=1, records=[]`입니다. 그다음 Broker1이 `FetchRequest (offset=2, ...)`를 보내면 리더가 보는 LEO가 모두 2가 되어 리더의 HW가 2로 올라가고, Broker1은 `FetchResponse (hw=2, records=[], ...)`를 받습니다. 프로듀서는 OK를 받고, 컨슈머는 HW까지의 [M, H]를 consume해서 처리(process)합니다.

여기서 중요한 점은 Broker0의 HW만 1에 머물러 있다는 것입니다. Broker0은 hw=2가 담긴 응답을 아직 받지 못했습니다.

### 빠르게 재시작한 Broker0이 H를 지운다

이 상태에서 Broker0이 빠르게 재시작합니다. 재시작이 빨라서 ISR에는 그대로 남아 있지만, 규칙에 따라 자기 HW인 offset 1부터 레코드를 지웁니다. 이미 commit되어 컨슈머까지 처리한 H가 Broker0에서는 사라집니다.

![HW 기준 삭제의 문제 ② — 이미 처리된 H가 브로커에서 완전히 사라진다](images/07_hw-case-h-lost.svg)

그 직후 리더 Broker2가 다운되고, ISR에 있던 Broker0이 새 리더가 됩니다. 새 리더의 LEO는 1입니다. Broker1은 리더가 바뀌었으니 자기 HW인 2부터 지우지만, H는 offset 1에 있어 이 단계에서는 남습니다.

이어서 Broker1이 `FetchRequest (offset=2, ...)`를 보내면, 새 리더에는 offset 2가 없으므로 `OFFSET_OUT_OF_RANGE`가 돌아옵니다. 그러면 Broker1은 `ListOffsetsRequest (timestamp=-1, ...)`를 보냅니다. 팔로워가 timestamp=-1로 요청하는 것은 리더의 LEO를 달라는 의미이고, 리더는 `ListOffsetsResponse (offset=1)`로 답합니다. 리더의 LEO가 1이니 Broker1은 offset 1부터 레코드를 삭제하고 HW도 1로 후퇴합니다.

결국 H는 브로커에서 완전히 사라졌는데, 컨슈머는 이미 H를 처리한 상태입니다. 처리된 데이터와 저장된 데이터가 맞지 않는 부정합이 생깁니다.

### 복구된 Broker2와 offset 1이 어긋난다

이후 새 리더 Broker0에 레코드 H가 새로 produce되면 offset 1에 쓰이고, Broker1도 이를 복제해 갑니다. 앞의 H와 구분하기 위해 이 레코드를 '새 H'라고 부르겠습니다(그림에서는 초록).

![HW 기준 삭제의 문제 ③ — 복구된 Broker2와 offset 1의 레코드가 다르다](images/08_hw-case-mismatch.svg)

이제 다운되었던 Broker2가 복구됩니다. 복구되었으니 HW부터 지워야 하지만, Broker2의 HW는 2였기 때문에 offset 1의 옛 H는 지우지 않습니다. Broker2가 `FetchRequest (offset=2, ...)`를 보내면 리더의 LEO도 2이므로 `FetchResponse (hw=2, records=[], ...)`가 돌아오고, 받을 레코드가 없습니다.

그 결과 Broker0과 Broker1의 offset 1은 새 H, Broker2의 offset 1은 옛 H가 됩니다. LEO와 HW는 세 브로커가 모두 같은데 offset 1의 레코드가 다른, 레코드 불일치가 발생합니다. 앞의 두 경우 모두 각 브로커가 자기 HW만 보고 어디까지 지울지 정한 데서 생긴 문제입니다.

## 해결책은 Leader Epoch

KIP-101 이후(v0.11.0부터)는 HW 대신 Leader Epoch를 기준으로 어디까지 지울지 정합니다. 내용은 아래와 같습니다.

- 리더 에포크(Leader epoch)는 32bit 정수입니다.
- 리더가 바뀔 때마다 1씩 증가합니다. 새 리더가 되면 리더 에포크를 1 올리고, 새로운 에포크의 startOffset은 그때의 LEO입니다.
- 팔로워는 리더가 바뀌었거나 자신이 재시작(또는 복구)했을 때 리더와 로그가 맞는지 확인합니다(`OffsetsForLeaderEpoch()` 호출).
- 리더 에포크 정보는 각 파티션 단위로 관리합니다(`leader-epoch-checkpoint` 파일).

![Leader Epoch — 리더가 바뀔 때마다 에포크를 늘리고, 끝 위치는 리더에게 묻는다](images/09_leader-epoch-concept.svg)

그림 왼쪽처럼 브로커마다 (epoch, startOffset) 목록을 가지고 있습니다. 오른쪽은 팔로워가 확인하는 방법입니다. 팔로워가 `OffsetsForLeaderEpochRequest (leader_epoch=0, ...)`를 보내는 것은 리더에게 epoch-0의 end offset을 달라는 의미입니다. 리더는 자기 에포크 정보를 기준으로, epoch-0의 end offset은 epoch-1의 start offset과 같다고 보고 그 값을 돌려줍니다. 팔로워는 받은 end offset부터 그 이후 레코드를 지웁니다.

또한 fetch로 받아 오는 records는 RecordBatch 타입으로 저장되고, RecordBatch 헤더에 리더의 epoch 정보가 담겨 있습니다. 팔로워는 레코드를 받으면서 새 에포크가 어느 offset부터 시작되는지도 알게 됩니다.

### 처음 상황에 적용하기

처음 상황으로 돌아가 보겠습니다. 세 브로커 모두 에포크 목록에 (0, 0)만 있고, Broker0은 offset 0에 R을 가지고 있습니다. 리더 Broker1이 다운되고 Broker2가 새 리더가 되면, Broker2는 리더 에포크를 1 올려 (1, 0)을 기록합니다. Broker2의 LEO가 0이었기 때문에 startOffset이 0입니다.

![Leader Epoch ① — Broker0은 리더에게 물어본 end offset으로 R을 지운다](images/10_epoch-case-a.svg)

Broker0은 이제 리더가 바뀌었다고 HW부터 지우지 않습니다. 대신 `OffsetsForLeaderEpochRequest (leader_epoch=0, ...)`를 보내고, 리더는 epoch-0의 end offset(= epoch-1의 start offset)인 `end_offset=0`으로 답합니다. Broker0은 offset 0을 포함해 그 이후 레코드를 모두 지우므로 R이 사라집니다.

그다음 M이 produce되고 Broker0이 `FetchRequest (offset=0, ...)`로 `FetchResponse (hw=0, records=[M], ...)`를 받으면, RecordBatch 헤더의 에포크 정보로 (1, 0)도 기록합니다. 이후 과정은 HW 방식과 같습니다. 복구된 Broker1도 `OffsetsForLeaderEpochRequest (leader_epoch=0, ...)`로 `end_offset=0`을 받아 R을 지우고, `FetchResponse (hw=1, records=[M], ...)`로 M과 (1, 0)을 받습니다. 이 상황에서는 결과가 HW 방식과 같지만, 지우는 기준이 자기 HW가 아니라 리더가 알려 준 end offset이라는 점이 다릅니다.

### HW 기준 삭제 방식의 문제도 해결될까

이번에는 H가 사라졌던 두 번째 상황에 적용해 보겠습니다. 세 브로커 모두 에포크 목록이 (0, 0), (1, 0)이고, 리더는 Broker2입니다. H가 commit되어 컨슈머가 [M, H]를 처리했고, Broker0의 HW만 1인 상태까지는 앞과 같습니다.

![Leader Epoch ② — 빠르게 재시작한 Broker0도, Broker1도 H를 지우지 않는다](images/11_epoch-case-b-keep.svg)

Broker0이 빠르게 재시작해도 이제는 HW부터 레코드를 지우지 않으므로 H가 남습니다. 리더 Broker2가 다운되고 Broker0이 새 리더가 되면, 리더 에포크를 1 올려 (2, 2)를 기록합니다. 이번에는 Broker0의 LEO가 2이기 때문에 startOffset이 2입니다.

Broker1은 리더가 바뀌었으니 `OffsetsForLeaderEpochRequest (leader_epoch=1, ...)`로 epoch-1의 end offset을 묻습니다. 리더는 자기 에포크 정보를 기준으로 epoch-1의 end offset(= epoch-2의 start offset)인 `end_offset=2`를 돌려줍니다. Broker1은 offset 2를 포함해 그 이후를 지우는데, 지울 레코드가 없으므로 H가 그대로 유지됩니다. 이어서 `FetchRequest (offset=2, ...)`로 `FetchResponse (hw=2, records=[], ...)`를 받는데, records가 비어 있기 때문에 Broker1의 에포크 목록에는 (2, 2)가 아직 추가되지 않습니다.

### 복구된 Broker2까지 정합성 유지

이후 새 리더 Broker0에 새 H가 produce되어 offset 2에 쓰입니다. Broker1은 offset 2 위치의 H를 fetch해 오면서, offset 2부터 epoch-2가 시작된다는 것을 알게 되어 (2, 2)를 기록합니다. LEO는 Broker0과 Broker1 모두 3입니다.

![Leader Epoch ③ — 복구된 Broker2까지 세 브로커의 로그가 같아진다](images/12_epoch-case-b-recover.svg)

그다음 Broker2가 복구되어 팔로워로 돌아옵니다. 복구되었다고 HW부터 지우지 않고, `OffsetsForLeaderEpochRequest (leader_epoch=1, ...)`로 `end_offset=2`를 받습니다. offset 2부터 지우지만 Broker2에는 offset 1까지만 있으므로 지울 레코드가 없습니다. 이어서 `FetchRequest (offset=2, ...)`로 `FetchResponse (hw=3, records=[H], ...)`를 받아 새 H와 (2, 2)를 기록하고, `FetchRequest (offset=3, ...)`로 `hw=3, records=[]`를 받은 뒤 ISR로 복귀합니다.

세 브로커의 로그가 offset 0부터 2까지 M, H, 새 H로 같고, 에포크 목록도 (0, 0), (1, 0), (2, 2)로 같아졌습니다. HW 방식에서 사라졌던 H도, offset 1의 불일치도 없이 정합성이 유지됩니다.

## leader-epoch-checkpoint 파일 해석

브로커는 이 에포크 정보를 파티션마다 `leader-epoch-checkpoint` 파일로 남깁니다. 강의에서 예로 든 파일 내용은 아래와 같습니다.

```text
0
3
0 0
1 17
2 493
```

![leader-epoch-checkpoint 파일 해석](images/13_leader-epoch-checkpoint.svg)

각 줄의 의미는 아래와 같습니다.

- 첫 줄 `0`: leader-epoch-checkpoint 파일 포맷 버전
- 둘째 줄 `3`: epoch 수
- `0 0`: epoch-0의 start offset은 0입니다. offset 0부터 16까지가 epoch-0의 레코드입니다.
- `1 17`: epoch-1의 start offset은 17입니다. offset 17부터 492까지가 epoch-1의 레코드입니다.
- `2 493`: epoch-2의 start offset은 493입니다. offset 493부터가 epoch-2의 레코드입니다.

마지막 엔트리의 epoch가 2이므로, 이 파티션에서 현재 진행 중인 leader epoch는 2입니다. 앞의 예시에서 브로커마다 그렸던 (epoch, startOffset) 목록이 이 파일의 셋째 줄부터에 해당합니다.

오늘은 리더가 다운된 뒤 레플리카 사이에 생기는 데이터 정합성 문제와, HW부터 지우던 KIP-101 이전 방식의 한계, 그리고 이를 해결한 Leader Epoch에 대해 정리하였습니다. HW는 리더가 팔로워에게 응답으로 전해 주는 값이라 레플리카마다 늦게 반영될 수 있고, 앞의 두 예시에서는 그 값을 기준으로 레코드를 지운 것이 문제의 원인이었습니다. Leader Epoch는 지울 위치를 자기 HW가 아니라 리더에게 직접 물어 정한다는 점을 기억해 두면 될 것 같습니다.

다음 글에서는 카프카 컨슈머의 뼈대를 잡는 내용을 정리하겠습니다.

참고 영상: [Kafka 6부: 리더 다운과 리더 에포크(Leader Epoch)](https://youtube.com/live/C80kt8CnhhA?feature=share)
