---
title: "롤링 업데이트와 롤백"
tags: ["Kubernetes", "Deployment", "롤링 업데이트", "롤백", "ReplicaSet"]
summary: "쿠버네티스 공식 문서를 따라 Deployment의 롤링 업데이트와 롤오버, 리비전과 롤백, 롤아웃 일시 중지와 상태, Recreate·RollingUpdate 전략과 maxSurge·maxUnavailable을 정리합니다."
---

이전에 [레플리카셋과 디플로이먼트: 자가 치유](../k8s-replicaset-deployment/)에 대해 작성하였습니다. 그 글에서는 Deployment를 만들고 파드 개수를 유지하는 방법을 다뤘는데, 이번 글에서는 쿠버네티스 공식 문서의 [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) 페이지를 읽으며 Deployment로 애플리케이션을 새 버전으로 바꾸고 되돌리는 방법을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 롤링 업데이트: 새 ReplicaSet을 늘리고 옛 ReplicaSet을 줄이는 과정
- 롤오버와 레이블 셀렉터 변경
- 롤아웃 기록과 롤백
- 롤아웃 일시 중지와 재개, 롤아웃 상태
- 배포 전략: Recreate와 RollingUpdate, maxUnavailable과 maxSurge
- 롤아웃 도중에 스케일할 때의 비례 스케일링

## 롤아웃은 파드 템플릿이 바뀔 때만 시작된다

Deployment는 파드와 ReplicaSet에 대한 선언적 업데이트를 제공합니다. Deployment에 원하는 상태를 적으면 Deployment 컨트롤러가 실제 상태를 원하는 상태로 제어된 속도에 맞춰 바꿉니다.

이때 Deployment의 롤아웃은 파드 템플릿(`.spec.template`)이 바뀔 때만 시작됩니다. 템플릿의 레이블이나 컨테이너 이미지를 바꾸는 경우가 여기에 해당하고, Deployment를 스케일하는 것 같은 다른 변경은 롤아웃을 일으키지 않습니다.

![롤아웃을 일으키는 변경 — 파드 템플릿을 바꾸면 새 ReplicaSet과 리비전이 생기고, replicas만 바꾸면 생기지 않는다](images/01_rollout-trigger.svg)

그림의 왼쪽처럼 이미지를 바꾸면 새 ReplicaSet이 만들어지고, 오른쪽처럼 replicas만 바꾸면 기존 ReplicaSet의 개수만 달라집니다.

## Deployment 업데이트하기

예시는 공식 문서의 `nginx-deployment`입니다. `nginx:1.14.2` 이미지로 `nginx` 파드 세 개를 띄우는 Deployment이고, 이 파드들이 `nginx:1.16.1` 이미지를 쓰도록 바꿔 보겠습니다.

```bash
kubectl set image deployment.v1.apps/nginx-deployment nginx=nginx:1.16.1
```

아래처럼 줄여 쓸 수도 있습니다. `deployment/nginx-deployment`는 Deployment를, `nginx`는 업데이트할 컨테이너를, `nginx:1.16.1`은 새 이미지와 태그를 가리킵니다.

```bash
kubectl set image deployment/nginx-deployment nginx=nginx:1.16.1
```

```text
deployment.apps/nginx-deployment image updated
```

`kubectl edit deployment/nginx-deployment`로 Deployment를 열어 `.spec.template.spec.containers[0].image`를 `nginx:1.14.2`에서 `nginx:1.16.1`로 직접 고쳐도 됩니다. 이 경우 출력은 `deployment.apps/nginx-deployment edited`입니다.

롤아웃 상태는 `kubectl rollout status`로 확인합니다.

```bash
kubectl rollout status deployment/nginx-deployment
```

```text
Waiting for rollout to finish: 2 out of 3 new replicas have been updated...
```

끝나면 `deployment "nginx-deployment" successfully rolled out`이 나옵니다. 이제 ReplicaSet을 조회하면 Deployment가 새 ReplicaSet을 만들어 3개로 늘리고, 옛 ReplicaSet은 0개로 줄인 것을 볼 수 있습니다.

```text
$ kubectl get rs
NAME                          DESIRED   CURRENT   READY   AGE
nginx-deployment-1564180365   3         3         3       6s
nginx-deployment-2035384211   0         0         0       36s

$ kubectl get pods
NAME                                READY     STATUS    RESTARTS   AGE
nginx-deployment-1564180365-khku8   1/1       Running   0          14s
nginx-deployment-1564180365-nacti   1/1       Running   0          14s
nginx-deployment-1564180365-z9gth   1/1       Running   0          14s
```

파드 목록에는 새 파드만 남아 있습니다.

### 새 ReplicaSet을 늘리고 옛 ReplicaSet을 줄인다

`kubectl describe deployments`의 이벤트를 보면 이 교체가 어떤 순서로 일어났는지 알 수 있습니다.

```text
Events:
  Type    Reason             Age   From                   Message
  ----    ------             ----  ----                   -------
  Normal  ScalingReplicaSet  2m    deployment-controller  Scaled up replica set nginx-deployment-2035384211 to 3
  Normal  ScalingReplicaSet  24s   deployment-controller  Scaled up replica set nginx-deployment-1564180365 to 1
  Normal  ScalingReplicaSet  22s   deployment-controller  Scaled down replica set nginx-deployment-2035384211 to 2
  Normal  ScalingReplicaSet  22s   deployment-controller  Scaled up replica set nginx-deployment-1564180365 to 2
  Normal  ScalingReplicaSet  19s   deployment-controller  Scaled down replica set nginx-deployment-2035384211 to 1
  Normal  ScalingReplicaSet  19s   deployment-controller  Scaled up replica set nginx-deployment-1564180365 to 3
  Normal  ScalingReplicaSet  14s   deployment-controller  Scaled down replica set nginx-deployment-2035384211 to 0
```

처음 Deployment를 만들 때는 ReplicaSet `nginx-deployment-2035384211`을 만들어 곧바로 3개로 늘렸습니다. 업데이트할 때는 새 ReplicaSet `nginx-deployment-1564180365`를 만들어 1개로 늘리고 그 파드가 뜨기를 기다립니다. 그다음 옛 ReplicaSet을 2개로 줄이고 새 ReplicaSet을 2개로 늘리는 식으로, 같은 롤링 업데이트 전략에 따라 두 ReplicaSet을 번갈아 늘리고 줄입니다.

![롤링 업데이트 — 새 ReplicaSet을 1개씩 늘리고 옛 ReplicaSet을 1개씩 줄인다](images/02_rolling-update-steps.svg)

그림의 일곱 칸은 위 이벤트를 한 줄씩 옮긴 것입니다. 마지막에는 새 ReplicaSet에 사용 가능한 파드 3개가 있고 옛 ReplicaSet은 0개가 됩니다. 이 과정 내내 사용 가능한 파드는 3개 이상이고, 만들어진 파드는 4개를 넘지 않습니다.

### 기본값으로 정해지는 파드 수의 범위

Deployment는 업데이트하는 동안 일정 개수의 파드만 내려가도록 보장합니다. 기본값으로는 원하는 파드 수의 75% 이상이 떠 있도록 합니다(`maxUnavailable` 25%). 또 원하는 파드 수보다 일정 개수만 더 만들도록 보장해서, 기본값으로는 원하는 파드 수의 125%까지만 띄웁니다(`maxSurge` 25%).

그래서 위 Deployment는 새 파드를 먼저 하나 만든 뒤 옛 파드를 지우고, 다시 새 파드를 만듭니다. 새 파드가 충분히 뜨기 전에는 옛 파드를 지우지 않고, 옛 파드가 충분히 지워지기 전에는 새 파드를 만들지 않습니다. 레플리카가 3개면 사용 가능한 파드는 최소 3개, 전체 파드는 최대 4개이고, 레플리카가 4개인 Deployment라면 파드 수는 3개에서 5개 사이입니다.

![maxUnavailable 25%와 maxSurge 25% — 레플리카 3개는 3~4개, 4개는 3~5개 사이에서 교체한다](images/03_surge-unavailable-range.svg)

다만 쿠버네티스는 `availableReplicas`를 계산할 때 종료 중인 파드를 세지 않습니다. 그래서 롤아웃 중에는 예상보다 파드가 많이 보일 수 있고, 종료 중인 파드의 `terminationGracePeriodSeconds`가 지날 때까지 전체 리소스가 `replicas + maxSurge`보다 많을 수 있습니다. 두 값을 직접 정하는 방법과 비율을 파드 수로 바꾸는 계산은 뒤의 배포 전략 절에서 다룹니다.

## 롤오버: 롤아웃 중에 다시 업데이트하면

Deployment 컨트롤러는 새 Deployment를 볼 때마다 원하는 파드를 띄울 ReplicaSet을 만듭니다. Deployment가 업데이트되면, 레이블은 `.spec.selector`와 맞지만 템플릿은 `.spec.template`과 다른 파드를 관리하는 기존 ReplicaSet을 줄입니다. 결국 새 ReplicaSet은 `.spec.replicas`만큼 늘어나고 옛 ReplicaSet은 모두 0이 됩니다.

롤아웃이 진행 중일 때 Deployment를 다시 업데이트하면, Deployment는 새 업데이트에 맞는 ReplicaSet을 만들어 늘리기 시작합니다. 그리고 직전까지 늘리던 ReplicaSet을 옛 ReplicaSet 목록에 넣고 줄이기 시작합니다. 이것을 롤오버(rollover)라고 합니다.

![롤오버 — 1.14.2 파드 5개 중 3개를 만든 시점에 1.16.1로 바꾸면, 나머지를 기다리지 않고 방향을 바꾼다](images/04_rollover.svg)

예를 들어 `nginx:1.14.2` 레플리카 5개를 만드는 Deployment를 만들었다가, `nginx:1.14.2` 파드가 3개만 만들어진 시점에 `nginx:1.16.1` 레플리카 5개로 바꾸었다고 하겠습니다. 이 경우 Deployment는 만들어 둔 `nginx:1.14.2` 파드 3개를 바로 지우기 시작하고 `nginx:1.16.1` 파드를 만들기 시작합니다. `nginx:1.14.2` 레플리카 5개가 다 만들어질 때까지 기다리지 않습니다.

## 레이블 셀렉터는 바꾸지 않는다

Deployment의 레이블 셀렉터는 만든 뒤에는 바꿀 수 없어서 `kubectl patch`, `kubectl edit`, `kubectl apply`나 `helm upgrade` 같은 도구로도 고칠 수 없습니다.

셀렉터를 꼭 바꿔야 하면 Deployment를 지우고 다시 만들어야 합니다. Deployment를 지우면 기본적으로 실행 중인 파드도 함께 지워져 다운타임이 생기므로, 다시 만드는 동안 파드를 살려 두려면 `--cascade=orphan`을 씁니다. 이때 셀렉터를 어떻게 바꾸느냐에 따라 결과가 달라집니다.

- 추가: 셀렉터를 좁혀 새 Deployment를 만들 때는 파드 템플릿에도 새 레이블을 더해야 합니다. 그렇지 않으면 API 서버가 검증 오류를 돌려줍니다. 겹치지 않는(non-overlapping) 변경이라 새 Deployment는 새 레이블이 없는 옛 파드를 보지 못하고, 옛 ReplicaSet은 고아(orphaned)가 되며 완전히 새로운 ReplicaSet이 만들어집니다.
- 값 변경: 셀렉터 키의 값을 바꾸는 것(예: `v1`에서 `v2`로)은 추가와 같은 결과(고아와 재생성)를 냅니다.
- 제거: 셀렉터에서 키를 빼는 것은 파드 템플릿 레이블을 고치지 않아도 됩니다. 겹치는(overlapping) 변경이라 넓어진 셀렉터가 옛 파드와도 맞아서, 기존 ReplicaSet은 고아가 되지 않고 새 ReplicaSet도 만들어지지 않습니다. 다만 뺀 레이블은 기존 파드와 ReplicaSet에 남아 있고, Deployment의 롤아웃을 한 번 일으키면 정리할 수 있습니다.

![레이블 셀렉터 변경 — 추가·값 변경은 옛 ReplicaSet이 고아가 되고, 제거는 기존 ReplicaSet이 그대로 이어진다](images/05_selector-change.svg)

## Deployment 롤백하기

Deployment가 크래시 루프에 빠지는 것처럼 안정적이지 않을 때는 롤백하고 싶을 수 있습니다. 기본적으로 Deployment의 롤아웃 기록은 모두 시스템에 남아 있어서 언제든 롤백할 수 있습니다(리비전 기록 한도로 바꿀 수 있습니다).

Deployment의 리비전은 롤아웃이 시작될 때 만들어집니다. 즉 파드 템플릿(`.spec.template`)이 바뀔 때만 새 리비전이 생기고, 스케일 같은 다른 변경은 리비전을 만들지 않습니다. 그래야 수동 스케일이나 오토스케일을 동시에 할 수 있습니다. 이 때문에 이전 리비전으로 롤백할 때도 Deployment의 파드 템플릿 부분만 되돌아갑니다.

### 잘못된 이미지로 멈춘 롤아웃

업데이트하면서 이미지 이름을 `nginx:1.16.1` 대신 `nginx:1.161`로 잘못 적었다고 하겠습니다.

```text
$ kubectl set image deployment/nginx-deployment nginx=nginx:1.161
deployment.apps/nginx-deployment image updated

$ kubectl rollout status deployment/nginx-deployment
Waiting for rollout to finish: 1 out of 3 new replicas have been updated...
```

롤아웃이 멈춥니다. ReplicaSet과 파드를 보면, 옛 레플리카(`nginx-deployment-1564180365`와 `nginx-deployment-2035384211`의 합)는 3개이고 새 레플리카(`nginx-deployment-3066724191`)는 1개입니다. 새 ReplicaSet이 만든 파드 하나는 이미지 풀 루프에 빠져 있습니다.

```text
$ kubectl get rs
NAME                          DESIRED   CURRENT   READY   AGE
nginx-deployment-1564180365   3         3         3       25s
nginx-deployment-2035384211   0         0         0       36s
nginx-deployment-3066724191   1         1         0       6s

$ kubectl get pods
NAME                                READY     STATUS             RESTARTS   AGE
nginx-deployment-1564180365-70iae   1/1       Running            0          25s
nginx-deployment-1564180365-jbqqo   1/1       Running            0          25s
nginx-deployment-1564180365-hysrc   1/1       Running            0          25s
nginx-deployment-3066724191-08mng   0/1       ImagePullBackOff   0          6s
```

Deployment 컨트롤러는 잘못된 롤아웃을 자동으로 멈추고 새 ReplicaSet을 더 늘리지 않습니다. 이 동작은 지정한 rollingUpdate 파라미터, 특히 `maxUnavailable`에 달려 있고, 쿠버네티스의 기본값은 25%입니다.

![멈춘 롤아웃 — 새 파드 하나가 ImagePullBackOff에 머물고, 옛 파드 3개가 그대로 서비스한다](images/06_stuck-rollout.svg)

`kubectl describe deployment`로 보면 `Replicas:       3 desired | 1 updated | 4 total | 3 available | 1 unavailable`이고, Conditions의 Progressing은 `ReplicaSetUpdated`입니다. 이를 고치려면 안정적인 이전 리비전으로 롤백해야 합니다.

### 롤아웃 기록 확인하기

먼저 Deployment의 리비전을 확인합니다.

```text
$ kubectl rollout history deployment/nginx-deployment
deployments "nginx-deployment"
REVISION    CHANGE-CAUSE
1           <none>
2           <none>
3           <none>
```

`CHANGE-CAUSE`는 리비전이 만들어질 때 Deployment의 `kubernetes.io/change-cause` 어노테이션에서 복사됩니다. 이 메시지는 `kubectl annotate deployment/nginx-deployment kubernetes.io/change-cause="image updated to 1.16.1"`처럼 어노테이션을 달거나, 리소스 매니페스트를 직접 고치거나, 어노테이션을 자동으로 붙여 주는 도구를 써서 남길 수 있습니다. 예전 버전에서는 kubectl 명령에 `--record` 플래그를 붙여 자동으로 채울 수 있었지만, 이 플래그는 폐기 예정(deprecated)이고 앞으로 제거될 예정입니다.

리비전마다 자세한 내용은 `--revision`으로 봅니다.

```text
$ kubectl rollout history deployment/nginx-deployment --revision=2
deployments "nginx-deployment" revision 2
  Labels:       app=nginx
          pod-template-hash=1159050644
  Containers:
   nginx:
    Image:      nginx:1.16.1
    Port:       80/TCP
     QoS Tier:
        cpu:      BestEffort
        memory:   BestEffort
    Environment Variables:      <none>
  No volumes.
```

리비전 기록은 Deployment가 관리하는 ReplicaSet에 저장됩니다. 리비전마다 설정이 그 ReplicaSet에 들어 있기 때문에, 옛 ReplicaSet을 지우면 그 리비전으로는 롤백할 수 없게 됩니다.

![리비전 기록 — 리비전마다 파드 템플릿이 ReplicaSet에 남고, revisionHistoryLimit만큼 옛 ReplicaSet을 보관한다](images/07_revision-history.svg)

`.spec.revisionHistoryLimit`은 롤백용으로 보관할 옛 ReplicaSet 개수이고, 나머지는 백그라운드에서 가비지 컬렉션됩니다. 기본값은 10입니다.

이 값을 0으로 두면 replicas가 0인 옛 ReplicaSet이 모두 정리되어 새 롤아웃을 되돌릴 수 없습니다. 정리는 Deployment가 완료(complete) 상태가 된 뒤에야 시작되고, 0으로 두어도 롤아웃은 옛 ReplicaSet을 지우기 전에 새 ReplicaSet부터 만듭니다.

### 이전 리비전으로 롤백하기

이제 현재 롤아웃을 취소하고 이전 리비전인 2로 되돌립니다.

```text
$ kubectl rollout undo deployment/nginx-deployment
deployment.apps/nginx-deployment rolled back
```

또는 `--to-revision`을 주어 특정 리비전으로 되돌릴 수도 있습니다.

```text
$ kubectl rollout undo deployment/nginx-deployment --to-revision=2
deployment.apps/nginx-deployment rolled back
```

어느 쪽이든 Deployment는 이전의 안정적인 리비전으로 돌아가고, Deployment 컨트롤러가 리비전 2로 롤백했다는 `DeploymentRollback` 이벤트를 남깁니다.

```text
$ kubectl get deployment nginx-deployment
NAME               READY   UP-TO-DATE   AVAILABLE   AGE
nginx-deployment   3/3     3            3           30m
```

![rollout undo — 파드 템플릿을 리비전 2로 되돌리고, 잘못된 ReplicaSet을 0으로 줄인다](images/08_rollout-undo.svg)

`kubectl describe deployment nginx-deployment`로 보면 이미지는 `nginx:1.16.1`이고 어노테이션은 `deployment.kubernetes.io/revision=4`입니다. 이벤트 끝부분은 아래와 같습니다.

```text
  Normal  ScalingReplicaSet   11m   deployment-controller  Scaled up replica set nginx-deployment-595696685f to 1
  Normal  DeploymentRollback  15s   deployment-controller  Rolled back deployment "nginx-deployment" to revision 2
  Normal  ScalingReplicaSet   15s   deployment-controller  Scaled down replica set nginx-deployment-595696685f to 0
```

잘못된 이미지로 1개까지 늘었던 ReplicaSet이 롤백 뒤 0으로 줄어든 것을 볼 수 있습니다. 공식 문서의 이 출력은 앞의 멈춘 롤아웃과 다른 실행에서 가져온 것이라, ReplicaSet 해시가 앞에서 본 `3066724191`이 아니라 `595696685f`로 나옵니다.

## 롤아웃 일시 중지와 재개

Deployment를 업데이트할 때, 또는 업데이트할 계획이 있을 때 하나 이상의 업데이트를 일으키기 전에 롤아웃을 일시 중지할 수 있습니다. 변경을 적용할 준비가 되면 롤아웃을 재개합니다. 이렇게 하면 일시 중지와 재개 사이에 여러 수정을 적용해도 불필요한 롤아웃이 일어나지 않습니다.

```text
$ kubectl get rs
NAME               DESIRED   CURRENT   READY     AGE
nginx-2142116321   3         3         3         1m

$ kubectl rollout pause deployment/nginx-deployment
deployment.apps/nginx-deployment paused

$ kubectl set image deployment/nginx-deployment nginx=nginx:1.16.1
deployment.apps/nginx-deployment image updated

$ kubectl rollout history deployment/nginx-deployment
deployments "nginx"
REVISION  CHANGE-CAUSE
1   <none>
```

이미지를 바꿨지만 새 롤아웃은 시작되지 않았고, `kubectl get rs`로 보면 기존 ReplicaSet도 그대로입니다. 일시 중지 상태에서는 원하는 만큼 업데이트할 수 있어서, 예를 들어 리소스도 바꿀 수 있습니다.

```text
$ kubectl set resources deployment/nginx-deployment -c=nginx --limits=cpu=200m,memory=512Mi
deployment.apps/nginx-deployment resource requirements updated
```

일시 중지 전 상태의 Deployment는 계속 동작하고, 새 업데이트는 효과를 내지 않습니다. 마지막으로 롤아웃을 재개하면 모든 변경을 담은 새 ReplicaSet이 올라옵니다.

```text
$ kubectl rollout resume deployment/nginx-deployment
deployment.apps/nginx-deployment resumed

$ kubectl get rs
NAME               DESIRED   CURRENT   READY     AGE
nginx-2142116321   0         0         0         2m
nginx-3926361531   3         3         3         28s
```

![일시 중지와 재개 — 멈춘 동안 이미지와 리소스 변경을 모아 두었다가, 재개하면 롤아웃 한 번으로 적용한다](images/09_pause-resume.svg)

재개한 뒤 `kubectl get rs --watch`로 보면 `nginx-3926361531`이 늘고 `nginx-2142116321`이 줄어드는 과정을 볼 수 있습니다. 일시 중지된 Deployment는 재개하기 전까지 롤백할 수 없습니다.

이 상태는 `.spec.paused` 필드에 담기고, 일시 중지된 Deployment와 그렇지 않은 Deployment의 차이는 PodTemplateSpec을 바꿔도 새 롤아웃이 일어나지 않는다는 것 하나뿐입니다.

## 롤아웃 상태: 진행, 완료, 실패

Deployment는 생명주기 동안 여러 상태를 거칩니다. 새 ReplicaSet을 롤아웃하는 동안 진행 중(progressing)일 수 있고, 완료(complete)될 수도 있고, 진행에 실패(fail to progress)할 수도 있습니다.

- 진행 중: 새 ReplicaSet을 만들 때, 가장 새 ReplicaSet을 늘릴 때, 옛 ReplicaSet을 줄일 때, 새 파드가 준비되거나 사용 가능해질 때입니다. `.status.conditions`에 `type: Progressing`, `status: "True"`와 `NewReplicaSetCreated`, `FoundNewReplicaSet`, `ReplicaSetUpdated` 중 하나의 reason이 붙습니다.
- 완료: 모든 레플리카가 지정한 최신 버전으로 업데이트되고, 모두 사용 가능하며, 옛 레플리카가 하나도 실행 중이지 않을 때입니다. `type: Progressing`, `status: "True"`, `reason: NewReplicaSetAvailable`이 붙고, 이 condition은 새 롤아웃이 시작될 때까지 `"True"`로 남습니다.
- 실패: 할당량 부족, readiness 프로브 실패, 이미지 풀 오류, 권한 부족, LimitRange, 애플리케이션 런타임 설정 오류 같은 이유로 가장 새 ReplicaSet을 끝내 배포하지 못하고 멈출 수 있습니다.

![롤아웃 상태 — 진행 중에서 완료로 가거나, progressDeadlineSeconds를 넘기면 실패로 표시된다](images/10_rollout-status.svg)

실패를 알아차리는 방법 하나는 `.spec.progressDeadlineSeconds`를 지정하는 것입니다. Deployment 컨트롤러가 진행이 멈췄다고 상태에 표시하기 전까지 기다리는 초 단위 시간이고, 기본값은 600입니다. 지정한다면 `.spec.minReadySeconds`보다 커야 합니다.

```text
$ kubectl patch deployment/nginx-deployment -p '{"spec":{"progressDeadlineSeconds":600}}'
deployment.apps/nginx-deployment patched
```

기한을 넘기면 `type: Progressing`, `status: "False"`, `reason: ProgressDeadlineExceeded` condition이 붙습니다. 쿠버네티스는 멈춘 Deployment에 대해 이 condition을 보고하는 것 말고는 아무 조치도 하지 않습니다. 상위 오케스트레이터가 이 condition을 보고 이전 버전으로 롤백하는 식으로 대응할 수 있습니다. 롤아웃을 일시 중지하면 기한을 검사하지 않으므로, 롤아웃 중간에 멈췄다가 재개해도 기한 초과 condition이 붙지 않습니다.

`kubectl rollout status`는 롤아웃이 성공적으로 끝나면 종료 코드 0을, 진행 기한을 넘기면 0이 아닌 종료 코드를 돌려줍니다.

```text
$ kubectl rollout status deployment/nginx-deployment
Waiting for rollout to finish: 2 out of 3 new replicas have been updated...
error: deployment "nginx" exceeded its progress deadline
$ echo $?
1
```

실패한 Deployment도 완료된 Deployment처럼 스케일, 롤백, 일시 중지를 할 수 있습니다.

## 배포 전략: Recreate와 RollingUpdate

`.spec.strategy`는 옛 파드를 새 파드로 바꾸는 전략을 지정합니다. `.spec.strategy.type`은 `Recreate`나 `RollingUpdate`이고, 기본값은 `RollingUpdate`입니다.

- Recreate: 새 파드를 만들기 전에 기존 파드를 모두 죽입니다. 업그레이드할 때 옛 리비전의 파드가 모두 바로 종료되고, 제거가 끝나기를 기다린 뒤에 새 리비전의 파드를 만듭니다.
- RollingUpdate: 옛 ReplicaSet을 점점 줄이고 새 ReplicaSet을 늘리는 롤링 업데이트 방식으로 파드를 바꿉니다. `maxUnavailable`과 `maxSurge`로 그 과정을 조절합니다.

![Recreate와 RollingUpdate — 옛 파드를 모두 지운 뒤 만드는가, 조금씩 바꾸는가](images/11_recreate-vs-rolling.svg)

Recreate는 업그레이드할 때만 종료가 생성보다 먼저임을 보장합니다. 파드를 직접 지우면 옛 파드가 아직 Terminating이어도 ReplicaSet이 대체 파드를 바로 만들므로, "최대 하나" 같은 보장이 필요하면 StatefulSet을 고려해야 합니다.

### maxUnavailable과 maxSurge

`.spec.strategy.rollingUpdate.maxUnavailable`은 업데이트하는 동안 사용할 수 없어도 되는 최대 파드 수입니다. 절대 수(예: 5)나 원하는 파드 수의 비율(예: 10%)로 적고, 비율은 내림해서 절대 수로 바꿉니다. 기본값은 25%입니다. 30%로 두면 롤링 업데이트가 시작되자마자 옛 ReplicaSet을 원하는 파드 수의 70%로 줄일 수 있고, 새 파드가 준비되면 옛 ReplicaSet을 더 줄이고 새 ReplicaSet을 늘립니다. 업데이트 내내 사용 가능한 파드는 원하는 수의 70% 이상입니다.

`.spec.strategy.rollingUpdate.maxSurge`는 원하는 파드 수보다 더 만들 수 있는 최대 파드 수입니다. 역시 절대 수나 비율로 적고, 비율은 올림해서 절대 수로 바꿉니다. 기본값은 25%입니다. 30%로 두면 롤링 업데이트가 시작되자마자 옛 파드와 새 파드를 합쳐 130%를 넘지 않게 새 ReplicaSet을 늘리고, 옛 파드가 죽으면 더 늘립니다. 업데이트 내내 실행 중인 파드는 원하는 수의 130% 이하입니다.

![maxUnavailable 30%와 maxSurge 30% — 사용 가능한 파드는 70% 아래로, 전체 파드는 130% 위로 가지 않는다](images/12_surge-unavailable-percent.svg)

두 값은 동시에 0일 수 없습니다. `maxSurge`가 0이면 `maxUnavailable`은 0일 수 없고, 반대도 마찬가지입니다. 공식 문서의 예시는 `nginx-deployment`의 `strategy`에 `maxUnavailable: 1`만, `maxSurge: 1`만, 또는 둘 다 적는 세 가지이고, 둘 다 적은 예는 아래와 같습니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx-deployment
  labels:
    app: nginx
spec:
  replicas: 3
  selector:
    matchLabels:
      app: nginx
  template:
    metadata:
      labels:
        app: nginx
    spec:
      containers:
      - name: nginx
        image: nginx:1.14.2
        ports:
        - containerPort: 80
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 1
```

`.spec.minReadySeconds`는 새로 만든 파드가 컨테이너 크래시 없이 준비 상태로 있어야 사용 가능하다고 보는 최소 시간이고, 기본값 0이면 준비되자마자 사용 가능으로 봅니다. 파드가 언제 준비되는지는 12편 프로브에서 다룹니다.

일부 사용자나 서버에만 새 릴리스를 내보내고 싶다면 릴리스마다 Deployment를 하나씩 만드는 카나리 패턴을 쓸 수 있습니다.

## 롤아웃 도중에 스케일하면: 비례 스케일링

RollingUpdate Deployment는 애플리케이션의 여러 버전을 동시에 실행할 수 있습니다. 진행 중이거나 일시 중지된 롤아웃 도중에 사용자나 오토스케일러가 RollingUpdate Deployment를 스케일하면, Deployment 컨트롤러는 위험을 줄이려고 늘어난 레플리카를 파드가 있는 활성 ReplicaSet들에 나눠 줍니다. 이것을 비례 스케일링(proportional scaling)이라고 합니다.

예를 들어 레플리카 10개, `maxSurge`=3, `maxUnavailable`=2인 Deployment를 실행하고 있다고 하겠습니다. 클러스터 안에서 받을 수 없는 이미지로 업데이트하면 새 ReplicaSet `nginx-deployment-1989198191`로 롤아웃이 시작되지만, `maxUnavailable` 조건 때문에 막힙니다.

```text
$ kubectl set image deployment/nginx-deployment nginx=nginx:sometag
deployment.apps/nginx-deployment image updated

$ kubectl get rs
NAME                          DESIRED   CURRENT   READY     AGE
nginx-deployment-1989198191   5         5         0         9s
nginx-deployment-618515232    8         8         8         1m
```

이때 오토스케일러가 Deployment의 레플리카를 15로 늘리면, Deployment 컨트롤러는 늘어난 5개를 어디에 둘지 정해야 합니다. 비례 스케일링이 없다면 5개 모두 새 ReplicaSet에 들어갑니다. 비례 스케일링은 늘어난 레플리카를 모든 ReplicaSet에 나눠서, 레플리카가 많은 ReplicaSet에 더 많이, 적은 ReplicaSet에 더 적게 줍니다. 나누고 남는 것은 레플리카가 가장 많은 ReplicaSet에 더하고, 레플리카가 0인 ReplicaSet은 늘리지 않습니다.

![비례 스케일링 — 롤아웃 도중 15개로 늘리면 늘어난 5개를 옛 ReplicaSet에 3개, 새 ReplicaSet에 2개 나눠 준다](images/13_proportional-scaling.svg)

이 예에서는 옛 ReplicaSet에 3개, 새 ReplicaSet에 2개가 더해집니다.

```text
$ kubectl get rs
NAME                          DESIRED   CURRENT   READY     AGE
nginx-deployment-1989198191   7         7         0         7m
nginx-deployment-618515232    11        11        11        7m
```

새 레플리카가 정상이 된다고 하면, 롤아웃은 결국 모든 레플리카를 새 ReplicaSet으로 옮깁니다.

## Docker Desktop에서 롤링 업데이트와 롤백 확인하기

Docker Desktop의 쿠버네티스에서 `nginx:1.30` 이미지로 파드 3개를 띄운 Deployment `web`을 `nginx:1.30-alpine`으로 바꾸고 되돌려 보면 아래와 같습니다.

```text
$ kubectl set image deployment/web nginx=nginx:1.30-alpine
deployment.apps/web image updated

$ kubectl rollout status deployment/web
Waiting for deployment "web" rollout to finish: 1 out of 3 new replicas have been updated...
Waiting for deployment "web" rollout to finish: 2 out of 3 new replicas have been updated...
Waiting for deployment "web" rollout to finish: 1 old replicas are pending termination...
deployment "web" successfully rolled out

$ kubectl get replicaset
NAME             DESIRED   CURRENT   READY   AGE
web-5d8f7c9b6d   0         0         0       9m
web-7b9c6d5f48   3         3         3       40s

$ kubectl rollout history deployment/web
deployment.apps/web
REVISION  CHANGE-CAUSE
1         <none>
2         <none>

$ kubectl rollout undo deployment/web
deployment.apps/web rolled back

$ kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
nginx:1.30
```

- 롤링 업데이트가 끝난 뒤에도 옛 ReplicaSet `web-5d8f7c9b6d`는 0개로 남아 있습니다. 이 ReplicaSet이 리비전 1의 파드 템플릿을 들고 있습니다.
- `rollout undo` 뒤 이미지가 `nginx:1.30`으로 돌아왔습니다. 같은 템플릿 해시를 가진 옛 ReplicaSet을 다시 늘리고 새 ReplicaSet을 줄인 것입니다.

오늘은 Deployment의 롤링 업데이트와 롤오버, 리비전과 롤백, 롤아웃 일시 중지와 상태, 그리고 Recreate·RollingUpdate 전략과 maxUnavailable·maxSurge, 롤아웃 도중의 비례 스케일링에 대해 정리하였습니다. 업데이트와 롤백 모두 결국 두 ReplicaSet의 개수를 옮기는 일이라서, `kubectl get rs`로 ReplicaSet이 어떻게 늘고 주는지를 같이 보면 롤아웃 중에 무슨 일이 일어나는지 이해하기 쉬울 것 같습니다.

다음 글에서는 requests·limits와 어피니티, 테인트로 파드가 놓일 노드를 정하는 스케줄링을 정리하겠습니다.

참고 문서: [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
