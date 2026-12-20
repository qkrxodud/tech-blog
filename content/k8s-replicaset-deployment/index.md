---
title: "레플리카셋과 디플로이먼트: 자가 치유"
tags: ["Kubernetes", "ReplicaSet", "Deployment", "자가 치유", "kubectl"]
summary: "쿠버네티스 공식 문서를 따라 ReplicaSet이 셀렉터·replicas·파드 템플릿으로 파드 개수를 유지하는 방식과, Deployment로 ReplicaSet을 만들고 스케일하며 사라진 파드를 다시 채우는 과정을 정리합니다."
---

이전에 [파드: 가장 작은 실행 단위와 생명주기](../k8s-pod/)에 대해 작성하였습니다. 그 글에서는 파드 하나가 어떻게 실행되고 어떤 생명주기를 거치는지를 다뤘는데, 파드를 직접 만들면 그 파드가 사라졌을 때 다시 채워 줄 주체가 없습니다. 이번 글에서는 쿠버네티스 공식 문서의 [ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/)과 [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) 페이지를 읽으며 정해진 수의 파드를 유지하는 ReplicaSet과, 그 ReplicaSet을 관리하는 Deployment를 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- ReplicaSet이 동작하는 방식: 셀렉터, replicas, 파드 템플릿, ownerReferences
- ReplicaSet 예제와 템플릿 밖의 파드를 거두는 동작
- ReplicaSet 다루기: 삭제, 파드 격리, 스케일, 대안
- Deployment 만들기와 `pod-template-hash` 레이블
- Deployment 스케일과 셀렉터, 자가 치유

Deployment의 업데이트와 롤백, 롤아웃 도중의 비례 스케일링은 다음 글에서 따로 다룹니다.

## ReplicaSet은 정해진 수의 파드를 유지한다

ReplicaSet의 목적은 언제든 안정적인 수의 레플리카 파드가 실행되도록 유지하는 것입니다. 그래서 똑같은 파드를 지정한 개수만큼 가용 상태로 보장하는 데 자주 쓰입니다.

ReplicaSet은 아래 세 필드로 정의합니다.

- 셀렉터(selector): ReplicaSet이 거둘 수 있는 파드를 어떻게 알아볼지 정합니다.
- 레플리카 수(replicas): 몇 개의 파드를 유지해야 하는지 정합니다.
- 파드 템플릿(pod template): 레플리카 수를 채우려고 새로 만드는 파드의 내용입니다.

ReplicaSet은 원하는 수에 도달하도록 필요에 따라 파드를 만들고 지우는 방식으로 목적을 이룹니다. 새 파드를 만들어야 할 때는 파드 템플릿을 사용합니다.

![ReplicaSet의 세 필드 — 셀렉터로 파드를 세고, replicas와 비교해 모자라면 템플릿으로 만든다](images/01_replicaset-fields.svg)

그림은 셀렉터에 맞는 파드를 세어 replicas와 비교하고, 모자라면 템플릿으로 새 파드를 만드는 흐름입니다. 파드가 많으면 반대로 지웁니다.

ReplicaSet과 파드는 파드의 `metadata.ownerReferences` 필드로 이어집니다. 이 필드는 현재 오브젝트를 어떤 리소스가 소유하는지 나타내고, ReplicaSet이 거둔 파드는 모두 소유자 ReplicaSet의 식별 정보를 이 필드에 갖고 있습니다. ReplicaSet은 이 연결을 통해 자기가 유지하는 파드의 상태를 알고 그에 맞게 계획을 세웁니다.

새로 거둘 파드는 셀렉터로 찾습니다. OwnerReference가 없거나, OwnerReference가 컨트롤러가 아닌 파드가 ReplicaSet의 셀렉터와 맞으면 그 ReplicaSet이 곧바로 거둡니다.

## ReplicaSet 예제

공식 문서의 예제는 `tier: frontend` 레이블을 가진 파드 세 개를 유지하는 ReplicaSet입니다.

```yaml
apiVersion: apps/v1
kind: ReplicaSet
metadata:
  name: frontend
  labels:
    app: guestbook
    tier: frontend
spec:
  # modify replicas according to your case
  replicas: 3
  selector:
    matchLabels:
      tier: frontend
  template:
    metadata:
      labels:
        tier: frontend
    spec:
      containers:
      - name: php-redis
        image: us-docker.pkg.dev/google-samples/containers/gke/gb-frontend:v5
```

이 매니페스트를 `frontend.yaml`로 저장해 클러스터에 제출하면, 정의한 ReplicaSet과 그 ReplicaSet이 관리하는 파드가 만들어집니다.

```bash
kubectl apply -f https://kubernetes.io/examples/controllers/frontend.yaml
```

배포된 ReplicaSet을 조회하면 방금 만든 frontend가 보입니다.

```text
$ kubectl get rs
NAME       DESIRED   CURRENT   READY   AGE
frontend   3         3         3       6s
```

`kubectl describe rs/frontend`로 상태를 보면 아래와 비슷하게 나옵니다.

```text
Name:         frontend
Namespace:    default
Selector:     tier=frontend
Labels:       app=guestbook
              tier=frontend
Annotations:  <none>
Replicas:     3 current / 3 desired
Pods Status:  3 Running / 0 Waiting / 0 Succeeded / 0 Failed
Pod Template:
  Labels:  tier=frontend
  Containers:
   php-redis:
    Image:        us-docker.pkg.dev/google-samples/containers/gke/gb-frontend:v5
    Port:         <none>
    Host Port:    <none>
    Environment:  <none>
    Mounts:       <none>
  Volumes:        <none>
Events:
  Type    Reason            Age   From                   Message
  ----    ------            ----  ----                   -------
  Normal  SuccessfulCreate  13s   replicaset-controller  Created pod: frontend-gbgfx
  Normal  SuccessfulCreate  13s   replicaset-controller  Created pod: frontend-rwz57
  Normal  SuccessfulCreate  13s   replicaset-controller  Created pod: frontend-wkl7w
```

Events에서 replicaset-controller가 파드 세 개를 만든 것을 볼 수 있습니다. 실제로 뜬 파드는 아래와 같습니다.

```text
$ kubectl get pods
NAME             READY   STATUS    RESTARTS   AGE
frontend-gbgfx   1/1     Running   0          10m
frontend-rwz57   1/1     Running   0          10m
frontend-wkl7w   1/1     Running   0          10m
```

이 파드들의 소유자가 frontend ReplicaSet인지도 확인할 수 있습니다. 파드 하나의 yaml을 가져오면 metadata의 ownerReferences 필드에 frontend ReplicaSet의 정보가 들어 있습니다.

```bash
kubectl get pods frontend-gbgfx -o yaml
```

```yaml
apiVersion: v1
kind: Pod
metadata:
  creationTimestamp: "2024-02-28T22:30:44Z"
  generateName: frontend-
  labels:
    tier: frontend
  name: frontend-gbgfx
  namespace: default
  ownerReferences:
  - apiVersion: apps/v1
    blockOwnerDeletion: true
    controller: true
    kind: ReplicaSet
    name: frontend
    uid: e129deca-f864-481b-bb16-b27abfd92292
...
```

![ownerReferences — 파드 세 개가 모두 frontend ReplicaSet을 소유자로 가리킨다](images/02_owner-references.svg)

그림처럼 파드 이름은 ReplicaSet 이름 `frontend`에 무작위 접미사가 붙은 모양이고, 세 파드 모두 `controller: true`인 소유자로 frontend를 가리킵니다.

## 템플릿 밖의 파드도 거둔다

ReplicaSet은 자기 템플릿으로 만든 파드만 소유하는 것이 아니라, 앞에서 본 방식대로 다른 파드도 거둘 수 있습니다. 그래서 ReplicaSet 없이 만드는 베어(bare) 파드는 만들어도 문제는 없지만, ReplicaSet의 셀렉터와 맞는 레이블을 붙이지 않도록 주의해야 합니다.

아래 두 파드는 소유자가 없고 레이블이 `tier: frontend`라서 frontend ReplicaSet의 셀렉터와 맞습니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: pod1
  labels:
    tier: frontend
spec:
  containers:
  - name: hello1
    image: gcr.io/google-samples/hello-app:2.0

---

apiVersion: v1
kind: Pod
metadata:
  name: pod2
  labels:
    tier: frontend
spec:
  containers:
  - name: hello2
    image: gcr.io/google-samples/hello-app:1.0
```

ReplicaSet이 먼저 배포되어 파드 세 개를 채운 뒤에 이 파드들을 만들면, 새 파드는 ReplicaSet에 거둬지고 원하는 수를 넘기 때문에 곧바로 종료됩니다.

```text
$ kubectl apply -f https://kubernetes.io/examples/pods/pod-rs.yaml
$ kubectl get pods
NAME             READY   STATUS        RESTARTS   AGE
frontend-b2zdv   1/1     Running       0          10m
frontend-vcmts   1/1     Running       0          10m
frontend-wtsmm   1/1     Running       0          10m
pod1             0/1     Terminating   0          1s
pod2             0/1     Terminating   0          1s
```

반대로 파드를 먼저 만들고 ReplicaSet을 나중에 만들면, ReplicaSet은 두 파드를 거두고 원하는 수에 모자란 만큼만 새로 만듭니다.

```text
$ kubectl apply -f https://kubernetes.io/examples/pods/pod-rs.yaml
$ kubectl apply -f https://kubernetes.io/examples/controllers/frontend.yaml
$ kubectl get pods
NAME             READY   STATUS    RESTARTS   AGE
frontend-hmmj2   1/1     Running   0          9s
pod1             1/1     Running   0          36s
pod2             1/1     Running   0          36s
```

![템플릿 밖의 파드 — 순서에 따라 거둔 뒤 지우거나, 거두고 모자란 만큼만 만든다](images/03_non-template-acquisition.svg)

두 경우 모두 ReplicaSet은 셀렉터에 맞는 파드를 자기 것으로 셉니다. 두 번째 경우처럼 ReplicaSet은 템플릿과 다른 이미지의 파드가 섞인, 균일하지 않은 파드 집합을 소유할 수도 있습니다.

## ReplicaSet 매니페스트 작성하기

다른 쿠버네티스 API 오브젝트와 마찬가지로 ReplicaSet에도 `apiVersion`, `kind`, `metadata` 필드가 필요하고, `kind`는 항상 ReplicaSet입니다. 컨트롤 플레인이 새 파드를 만들 때 ReplicaSet의 `.metadata.name`이 파드 이름의 바탕이 됩니다. 이름은 유효한 DNS 서브도메인 값이어야 하지만 파드 호스트네임에서 예상치 못한 결과가 나올 수 있으므로, 더 엄격한 DNS 레이블 규칙을 따르는 것이 가장 호환성이 좋습니다. 그리고 `.spec` 절이 필요합니다.

- 파드 템플릿: `.spec.template`은 레이블이 반드시 있어야 하는 파드 템플릿입니다. 예제에서는 `tier: frontend` 레이블 하나를 붙였습니다. 다른 컨트롤러가 이 파드를 거두려 하지 않도록 다른 컨트롤러의 셀렉터와 겹치지 않게 해야 합니다. 재시작 정책 `.spec.template.spec.restartPolicy`에 허용되는 값은 기본값인 `Always` 하나입니다.
- 파드 셀렉터: `.spec.selector`는 거둘 파드를 알아보는 레이블 셀렉터입니다. 예제의 셀렉터는 `matchLabels`의 `tier: frontend`였습니다. `.spec.template.metadata.labels`가 `spec.selector`와 맞지 않으면 API가 거부합니다.
- 레플리카 수: `.spec.replicas`로 동시에 실행할 파드 수를 정하고, ReplicaSet은 이 수에 맞게 파드를 만들거나 지웁니다. 지정하지 않으면 1입니다.

![셀렉터와 템플릿 레이블 — 맞으면 받아들이고, 맞지 않으면 API가 거부한다](images/04_selector-template.svg)

같은 `.spec.selector`를 쓰더라도 `.spec.template.metadata.labels`와 `.spec.template.spec`이 다른 두 ReplicaSet은 서로가 만든 파드를 무시합니다.

## ReplicaSet 다루기

### 삭제

ReplicaSet과 그 파드를 모두 지우려면 `kubectl delete`를 씁니다. 가비지 컬렉터가 기본으로 딸린 파드를 모두 자동으로 지웁니다. REST API나 `client-go` 라이브러리를 쓸 때는 `-d` 옵션에서 `propagationPolicy`를 `Background`나 `Foreground`로 지정해야 합니다.

```bash
kubectl proxy --port=8080
curl -X DELETE  'localhost:8080/apis/apps/v1/namespaces/default/replicasets/frontend' \
  -d '{"kind":"DeleteOptions","apiVersion":"v1","propagationPolicy":"Foreground"}' \
  -H "Content-Type: application/json"
```

파드는 그대로 두고 ReplicaSet만 지우려면 `kubectl delete`에 `--cascade=orphan` 옵션을 붙이고, REST API에서는 `propagationPolicy`를 `Orphan`으로 지정합니다.

```bash
kubectl proxy --port=8080
curl -X DELETE  'localhost:8080/apis/apps/v1/namespaces/default/replicasets/frontend' \
  -d '{"kind":"DeleteOptions","apiVersion":"v1","propagationPolicy":"Orphan"}' \
  -H "Content-Type: application/json"
```

원래 ReplicaSet을 지운 뒤 새 ReplicaSet을 만들어 대체할 수 있습니다. 옛 것과 새 것의 `.spec.selector`가 같으면 새 ReplicaSet이 옛 파드를 거둡니다. 다만 기존 파드를 새롭고 다른 파드 템플릿에 맞추려는 노력은 하지 않습니다. ReplicaSet은 롤링 업데이트를 직접 지원하지 않으므로, 통제된 방식으로 파드를 새 스펙으로 바꾸려면 Deployment를 씁니다.

지우거나 스케일 다운해서 종료 중(terminating)이 된 파드는 끝나기까지 오래 걸리며 그동안 리소스를 더 쓸 수 있어서, 전체 파드 수가 잠시 `.spec.replicas`를 넘을 수 있습니다. `DeploymentReplicaSetTerminatingReplicas` 기능 게이트를 API 서버와 kube-controller-manager에 켜면 ReplicaSet의 `.status.terminatingReplicas` 필드로 이런 파드를 추적할 수 있습니다.

### ReplicaSet에서 파드 떼어 내기

파드의 레이블을 바꾸면 그 파드를 ReplicaSet에서 떼어 낼 수 있습니다. 디버깅이나 데이터 복구 같은 목적으로 파드를 서비스에서 빼낼 때 쓰는 방법입니다. 이렇게 떼어 낸 파드는 레플리카 수를 함께 바꾸지 않았다면 자동으로 대체됩니다.

![레이블을 바꿔 파드 떼어 내기 — 셀렉터에서 빠진 파드 대신 새 파드가 만들어진다](images/05_isolate-pod.svg)

그림에서 레이블이 바뀐 파드는 셀렉터에 더 이상 맞지 않으므로 ReplicaSet이 세는 파드는 두 개가 되고, ReplicaSet은 모자란 하나를 템플릿으로 새로 만듭니다.

### 스케일

ReplicaSet은 `.spec.replicas` 필드만 바꾸면 쉽게 늘리거나 줄일 수 있습니다. ReplicaSet 컨트롤러는 셀렉터에 맞는 파드가 원하는 수만큼 가용 상태로 동작하도록 보장합니다.

스케일 다운할 때는 가용 파드를 정렬해서 지울 파드를 고르며, 일반적인 기준은 아래 순서입니다.

1. Pending(스케줄할 수 없는) 파드를 먼저 줄입니다.
2. `controller.kubernetes.io/pod-deletion-cost` 어노테이션이 있으면 값이 낮은 파드가 먼저입니다.
3. 레플리카가 더 많은 노드의 파드가 더 적은 노드의 파드보다 먼저입니다.
4. 생성 시각이 다르면 더 최근에 만든 파드가 오래된 파드보다 먼저입니다(생성 시각은 정수 로그 스케일로 구간을 나눠 비교합니다).

위 기준이 모두 같으면 무작위로 고릅니다.

![스케일 다운 순서 — 네 기준으로 차례로 비교하고, 모두 같으면 무작위](images/06_scale-down-order.svg)

`controller.kubernetes.io/pod-deletion-cost` 어노테이션은 파드에 붙이며, 범위는 [-2147483648, 2147483647]입니다. 같은 ReplicaSet에 속한 다른 파드와 비교한 그 파드의 삭제 비용을 나타내고, 붙이지 않은 파드는 0으로 봅니다. v1.22부터 베타이고 기본으로 켜져 있지만, 최선을 다하는(best-effort) 방식이라 삭제 순서를 보장하지 않습니다. 메트릭 값에 따라 자주 바꾸면 API 서버에 파드 업데이트가 많이 생기므로, 스케일 다운 직전에 사용률에 비례한 값을 한 번 설정하는 식으로 씁니다.

ReplicaSet은 HorizontalPodAutoscaler(HPA)의 대상이 될 수도 있습니다. 예를 들어 `kubectl autoscale rs frontend --max=10 --min=3 --cpu=50%`로 파드의 CPU 사용량에 따라 frontend를 자동으로 스케일하게 할 수 있고, HPA는 13편에서 자세히 다룹니다.

### ReplicaSet 대신 쓸 것

ReplicaSet을 따로 쓸 수도 있지만, 지금은 주로 Deployment가 파드 생성·삭제·업데이트를 조율하는 수단으로 씁니다. Deployment는 ReplicaSet을 소유하고 선언적인 서버 측 롤링 업데이트로 ReplicaSet과 파드를 업데이트하며, Deployment를 쓰면 그것이 만든 ReplicaSet을 관리할 필요가 없습니다. 그래서 문서는 업데이트 과정을 직접 조율해야 하거나 업데이트가 아예 필요 없는 경우가 아니라면 ReplicaSet을 직접 쓰지 말고 Deployment를 쓰라고 권장합니다.

- 베어 파드: 사용자가 파드를 직접 만든 경우와 달리, ReplicaSet은 노드 장애나 커널 업그레이드 같은 노드 유지 보수처럼 어떤 이유로든 지워지거나 종료된 파드를 대체합니다. 그래서 파드가 하나만 필요한 애플리케이션이라도 ReplicaSet을 쓰라고 권장합니다. 프로세스 감독자(process supervisor)와 비슷하지만, 한 노드의 프로세스가 아니라 여러 노드에 걸친 파드를 감독합니다. 노드 안의 컨테이너 재시작은 kubelet 같은 노드의 에이전트에 맡깁니다.
- 잡(Job): 스스로 끝나는 배치 작업 파드에 씁니다.
- 데몬셋(DaemonSet): 머신 모니터링, 머신 로깅처럼 머신 단위 기능을 하는 파드에 씁니다. 이런 파드는 수명이 머신과 묶여 있습니다.
- 레플리케이션컨트롤러(ReplicationController): ReplicaSet의 전신으로 목적과 동작이 같지만, 집합 기반(set-based) 셀렉터를 지원하지 않습니다. 그래서 ReplicaSet을 더 권장합니다.

![ReplicaSet 대신 쓸 것 — 파드의 성격에 따라 Deployment, 잡, 데몬셋을 고른다](images/07_alternatives.svg)

## Deployment는 ReplicaSet을 관리한다

Deployment는 파드와 ReplicaSet에 선언적 업데이트를 제공합니다. Deployment에 원하는 상태(desired state)를 적으면, Deployment 컨트롤러가 실제 상태를 통제된 속도로 원하는 상태로 바꿉니다. Deployment를 정의해 새 ReplicaSet을 만들 수도 있고, 기존 Deployment를 지우고 그 리소스를 모두 새 Deployment가 거두게 할 수도 있습니다. Deployment가 소유한 ReplicaSet은 직접 관리하지 않아야 합니다.

문서는 ReplicaSet을 롤아웃하는 Deployment 만들기, 파드의 새 상태 선언, 롤백, 스케일 업, 롤아웃 일시 중지, 옛 ReplicaSet 정리 같은 사용 사례를 꼽습니다. 이 글에서는 이 가운데 만들기와 스케일을 봅니다.

## Deployment 만들기

아래 예제는 `nginx` 파드 세 개를 띄우는 ReplicaSet을 만드는 Deployment입니다.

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
```

- `.metadata.name`에 따라 `nginx-deployment`라는 Deployment가 만들어지고, 이 이름이 나중에 만들어지는 ReplicaSet과 파드 이름의 바탕이 됩니다.
- Deployment는 `.spec.replicas`에 따라 복제된 파드 세 개를 만드는 ReplicaSet을 만듭니다.
- `.spec.selector`는 만들어진 ReplicaSet이 관리할 파드를 찾는 방법입니다. 여기서는 파드 템플릿에 정의한 레이블(`app: nginx`)을 고릅니다. 파드 템플릿이 규칙을 만족하기만 하면 더 정교한 선택 규칙도 쓸 수 있습니다.
- `.spec.template`의 `.metadata.labels`로 파드에 `app: nginx` 레이블을 붙이고, 템플릿의 `.spec`은 파드가 Docker Hub의 `nginx` 1.14.2 이미지를 쓰는 `nginx` 컨테이너 하나를 실행한다는 뜻입니다.

`.spec.selector.matchLabels`는 {key,value} 쌍의 맵입니다. `matchLabels`의 {key,value} 하나는 `key` 필드가 "key", `operator`가 "In", `values` 배열에 "value"만 있는 `matchExpressions` 요소와 같고, `matchLabels`와 `matchExpressions`의 요구 사항을 모두 만족해야 맞습니다.

![Deployment가 ReplicaSet을, ReplicaSet이 파드를 만든다](images/08_deployment-create.svg)

그림의 순서대로 Deployment를 만들고 확인해 보겠습니다. 먼저 `kubectl apply`로 Deployment를 만들고, 바로 조회하면 아직 만들어지는 중입니다.

```text
$ kubectl apply -f https://k8s.io/examples/controllers/nginx-deployment.yaml
$ kubectl get deployments
NAME               READY   UP-TO-DATE   AVAILABLE   AGE
nginx-deployment   0/3     0            0           1s
```

- `NAME`: 네임스페이스의 Deployment 이름
- `READY`: 사용자가 쓸 수 있는 레플리카 수로, ready/desired 꼴
- `UP-TO-DATE`: 원하는 상태가 되도록 업데이트된 레플리카 수
- `AVAILABLE`: 사용자가 쓸 수 있는 레플리카 수
- `AGE`: 애플리케이션이 실행된 시간

원하는 레플리카 수가 `.spec.replicas`에 따라 3인 것을 볼 수 있습니다. 롤아웃 상태를 보고, 몇 초 뒤 다시 조회하면 세 레플리카가 모두 최신 파드 템플릿으로 만들어져 가용 상태입니다.

```text
$ kubectl rollout status deployment/nginx-deployment
Waiting for rollout to finish: 2 out of 3 new replicas have been updated...
deployment "nginx-deployment" successfully rolled out
$ kubectl get deployments
NAME               READY   UP-TO-DATE   AVAILABLE   AGE
nginx-deployment   3/3     3            3           18s
```

Deployment가 만든 ReplicaSet(`rs`)과 파드마다 자동으로 붙은 레이블은 아래와 같습니다.

```text
$ kubectl get rs
NAME                          DESIRED   CURRENT   READY   AGE
nginx-deployment-75675f5897   3         3         3       18s
$ kubectl get pods --show-labels
NAME                                READY     STATUS    RESTARTS   AGE       LABELS
nginx-deployment-75675f5897-7ci7o   1/1       Running   0          18s       app=nginx,pod-template-hash=75675f5897
nginx-deployment-75675f5897-kzszj   1/1       Running   0          18s       app=nginx,pod-template-hash=75675f5897
nginx-deployment-75675f5897-qqcnn   1/1       Running   0          18s       app=nginx,pod-template-hash=75675f5897
```

ReplicaSet 출력의 `DESIRED`는 Deployment를 만들 때 정한 원하는 레플리카 수, 곧 원하는 상태이고, `CURRENT`는 지금 실행 중인 수, `READY`는 사용자가 쓸 수 있는 수입니다. 만들어진 ReplicaSet이 `nginx` 파드 세 개를 보장합니다.

Deployment 매니페스트의 이름 규칙과 재시작 정책(`Always`만 허용)은 ReplicaSet과 같고, `.spec`에서 반드시 있어야 하는 필드는 `.spec.template`과 `.spec.selector` 둘뿐입니다. `.spec.selector`가 `.spec.template.metadata.labels`와 맞지 않으면 API가 거부합니다. `apps/v1`에서는 `.spec.selector`와 `.metadata.labels`를 비워 두어도 `.spec.template.metadata.labels`로 채워지지 않으므로 직접 지정해야 하고, Deployment를 만든 뒤에는 `.spec.selector`를 바꿀 수 없습니다.

Deployment는 셀렉터에 맞는 파드 가운데 템플릿이 `.spec.template`과 다르거나 전체 수가 `.spec.replicas`를 넘는 파드를 종료할 수 있고, 파드가 원하는 수보다 적으면 `.spec.template`으로 새 파드를 띄웁니다. 그래서 이 셀렉터에 맞는 파드를 직접 만들거나 다른 Deployment, ReplicaSet, 레플리케이션컨트롤러, 스테이트풀셋 같은 컨트롤러로 만들면, 첫 번째 Deployment는 그 파드도 자기가 만들었다고 여깁니다. 쿠버네티스는 레이블이나 셀렉터가 겹치는 것을 막지 않으므로, 셀렉터가 겹치는 컨트롤러는 서로 다투며 예상치 못하게 동작할 수 있습니다. 셀렉터와 파드 템플릿 레이블(여기서는 `app: nginx`)은 다른 컨트롤러와 겹치지 않게 지정해야 합니다.

### pod-template-hash 레이블

ReplicaSet 이름은 항상 `[DEPLOYMENT-NAME]-[HASH]` 꼴이고, 이 이름이 만들어지는 파드 이름의 바탕이 됩니다. `HASH` 문자열은 ReplicaSet의 `pod-template-hash` 레이블과 같습니다.

`pod-template-hash` 레이블은 Deployment 컨트롤러가 Deployment가 만들거나 거둔 모든 ReplicaSet에 붙입니다. 이 레이블은 한 Deployment의 자식 ReplicaSet끼리 겹치지 않게 해 줍니다. ReplicaSet의 `PodTemplate`을 해시한 값을 ReplicaSet 셀렉터, 파드 템플릿 레이블, 그리고 ReplicaSet에 이미 있는 파드에 레이블 값으로 붙입니다. 이 레이블은 바꾸지 않아야 합니다.

![pod-template-hash — 파드 템플릿의 해시가 ReplicaSet 이름과 파드 레이블에 붙는다](images/09_pod-template-hash.svg)

그림처럼 이름만 보고도 어느 Deployment의 어느 ReplicaSet이 만든 파드인지 알 수 있습니다. 템플릿을 바꾸면 해시가 달라져 새 ReplicaSet이 생깁니다.

## Deployment 스케일

Deployment는 아래 명령으로 스케일할 수 있습니다.

```text
$ kubectl scale deployment/nginx-deployment --replicas=10
deployment.apps/nginx-deployment scaled
```

클러스터에 Horizontal Pod Autoscaling이 켜져 있다면, 기존 파드의 CPU 사용률에 따라 실행할 최소·최대 파드 수를 정하는 오토스케일러를 Deployment에 둘 수 있습니다.

```text
$ kubectl autoscale deployment/nginx-deployment --min=10 --max=15 --cpu-percent=80%
deployment.apps/nginx-deployment scaled
```

`.spec.replicas`는 원하는 파드 수를 정하는 선택 필드이고 기본값은 1입니다. `kubectl scale`처럼 직접 스케일한 뒤 매니페스트로 Deployment를 업데이트하면(예: `kubectl apply -f deployment.yaml`), 매니페스트를 적용하면서 앞서 직접 스케일한 값을 덮어씁니다. HorizontalPodAutoscaler 같은 수평 스케일 API가 Deployment를 관리한다면 `.spec.replicas`를 설정하지 말고 컨트롤 플레인이 이 필드를 자동으로 관리하게 둡니다.

![Deployment 스케일 — scale로 바꾼 replicas는 다음 apply에서 매니페스트 값으로 덮어써진다](images/10_scale-apply.svg)

그림의 첫 번째 움직임은 `kubectl scale`이 replicas를 10으로 바꿔 파드가 늘어나는 길이고, 두 번째 움직임은 매니페스트를 다시 `kubectl apply`해 replicas가 3으로 돌아가는 길입니다.

## 자가 치유

Deployment가 만든 ReplicaSet도 앞에서 본 ReplicaSet과 똑같이, 셀렉터에 맞는 파드가 replicas보다 적으면 템플릿으로 새 파드를 만듭니다. 이 글에서는 이렇게 원하는 수에 맞춰 사라진 파드를 다시 채우는 동작을 자가 치유라고 부르겠습니다. 베어 파드와 견주어 보았듯이 노드 장애나 유지 보수, 사람의 삭제처럼 어떤 이유로든 파드가 사라지면 그 자리가 채워집니다. 파드 안의 컨테이너 재시작은 노드의 kubelet이 맡고, ReplicaSet은 파드 수를 맡습니다.

![자가 치유 — 파드 하나가 지워지면 ReplicaSet이 모자란 하나를 템플릿으로 다시 만든다](images/11_self-healing.svg)

그림은 파드 하나가 지워져 셀렉터에 맞는 파드가 2개로 줄면, ReplicaSet이 replicas 3과 비교해 모자란 하나를 템플릿으로 다시 만드는 흐름입니다. 새 파드는 지운 파드와 다른 이름을 받습니다.

## Docker Desktop에서 파드를 지워 확인하기

Docker Desktop의 단일 노드 클러스터에 앞의 예제와 같은 모양으로 이름을 `web`, 레이블을 `app: web`으로 한 Deployment(replicas 3)를 띄우면, ReplicaSet과 파드는 아래와 같습니다.

```text
$ kubectl get replicaset
NAME             DESIRED   CURRENT   READY   AGE
web-5d8f7c9b6d   3         3         3       1m

$ kubectl get pods -l app=web
NAME                   READY   STATUS    RESTARTS   AGE
web-5d8f7c9b6d-m4q9z   1/1     Running   0          1m
web-5d8f7c9b6d-t2v8w   1/1     Running   0          1m
web-5d8f7c9b6d-x7k2p   1/1     Running   0          1m
```

한 터미널에서 `kubectl get pods -l app=web -w`로 변화를 지켜보면서, 다른 터미널에서 파드 하나를 지웁니다.

```text
$ kubectl delete pod web-5d8f7c9b6d-x7k2p
pod "web-5d8f7c9b6d-x7k2p" deleted from default namespace
```

지켜보던 터미널에는 지운 파드가 Terminating으로 가는 사이 새 파드가 Pending, ContainerCreating을 거쳐 Running이 되는 것이 보입니다.

```text
web-5d8f7c9b6d-x7k2p   1/1     Terminating         0          3m
web-5d8f7c9b6d-h5n6r   0/1     Pending             0          0s
web-5d8f7c9b6d-h5n6r   0/1     ContainerCreating   0          0s
web-5d8f7c9b6d-h5n6r   1/1     Running             0          2s
```

지운 `x7k2p` 대신 `h5n6r`이라는 다른 이름의 파드가 생겨 다시 세 개가 되었고, 이름 가운데의 `5d8f7c9b6d`가 같으므로 같은 ReplicaSet이 만든 파드입니다.

오늘은 ReplicaSet이 셀렉터, replicas, 파드 템플릿으로 파드 수를 유지하는 방식과, Deployment로 ReplicaSet을 만들고 스케일하며 사라진 파드를 다시 채우는 자가 치유에 대해 정리하였습니다. ReplicaSet과 Deployment는 셀렉터에 맞는 파드를 자기 것으로 거두기 때문에, 레이블과 셀렉터를 다른 컨트롤러와 겹치지 않게 두는 것이 생각보다 중요한 것 같습니다.

다음 글에서는 롤링 업데이트와 롤백을 정리하겠습니다.

참고 문서: [ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/), [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
