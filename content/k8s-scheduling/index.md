---
title: "스케줄링: requests·limits, 어피니티, 테인트"
tags: ["Kubernetes", "kube-scheduler", "스케줄링", "requests", "limits", "어피니티", "테인트"]
summary: "쿠버네티스 공식 문서를 따라 kube-scheduler가 필터링과 점수 매기기로 노드를 고르는 과정, requests·limits가 스케줄링과 실행에 쓰이는 방식, nodeSelector·어피니티, 테인트와 톨러레이션을 정리합니다."
---

이전에 [롤링 업데이트와 롤백](../k8s-rolling-update/)에 대해 작성하였습니다. 그 글까지는 Deployment가 파드를 만들고 바꾸는 흐름을 봤는데, 만들어진 파드가 어느 노드에서 실행될지는 스케줄러가 정합니다. 이번 글에서는 쿠버네티스 공식 문서의 [Kubernetes Scheduler](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/), [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/), [Assigning Pods to Nodes](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/), [Taints and Tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/) 페이지를 읽으며 스케줄링에 대해 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- kube-scheduler가 노드를 고르는 두 단계: 필터링과 점수 매기기
- requests와 limits: 스케줄러가 쓰는 값과 kubelet이 거는 값
- 노드 레이블과 nodeSelector, 노드 어피니티, 파드 간 어피니티, nodeName
- 테인트와 톨러레이션, 테인트 기반 축출

## 스케줄링은 파드를 노드에 맞추는 일

쿠버네티스에서 스케줄링은 kubelet이 파드를 실행할 수 있도록 파드를 노드에 맞춰 주는 일입니다. 스케줄러는 노드가 배정되지 않은 새 파드를 watch하고, 발견한 파드마다 실행될 가장 좋은 노드를 찾습니다. 기본 스케줄러인 kube-scheduler는 컨트롤 플레인의 일부로 실행되고, 필요하면 직접 만든 스케줄링 컴포넌트로 대신할 수 있게 설계되어 있습니다.

파드의 스케줄링 요구사항을 만족하는 노드를 실행 가능한(feasible) 노드라고 부릅니다. 맞는 노드가 하나도 없으면 파드는 배치될 수 있을 때까지 스케줄되지 않은 상태로 남습니다.

![스케줄링 흐름 — 노드 없는 파드를 watch하고, 필터링과 점수 매기기를 거쳐 고른 노드를 바인딩한다](images/01_scheduling-flow.svg)

1. 스케줄러가 노드가 배정되지 않은 새 파드를 발견합니다.
2. 실행 가능한 노드를 찾습니다(필터링).
3. 실행 가능한 노드에 점수를 매기고 가장 높은 노드를 고릅니다.
4. 이 결정을 API 서버에 알립니다. 이 과정을 바인딩(binding)이라고 부릅니다.

## 필터링과 점수 매기기

kube-scheduler는 두 단계로 노드를 고릅니다.

- 필터링: 파드를 스케줄할 수 있는 노드 집합을 찾습니다. 예를 들어 PodFitsResources 필터는 후보 노드에 파드의 리소스 요청을 채울 가용 리소스가 있는지 확인합니다. 목록이 비면 그 파드는 (아직) 스케줄할 수 없습니다.
- 점수 매기기: 남은 노드마다 활성화된 점수 규칙으로 점수를 매깁니다. 가장 높은 노드에 파드를 배정하고, 같은 점수가 여럿이면 무작위로 고릅니다.

![필터링과 점수 매기기 — 요구사항을 못 채운 노드는 빠지고, 남은 노드 중 점수가 가장 높은 노드에 배정한다](images/02_filter-score.svg)

그림의 노드 수와 점수는 예시입니다. 뒤에서 볼 requests, nodeSelector, 어피니티, 테인트도 이 두 단계 중 어디에 영향을 주는지로 나눠 보면 정리가 쉽습니다. 두 단계의 동작은 스케줄링 정책(Predicates·Priorities)이나 스케줄링 프로파일(`Filter`, `Score`, `Bind` 같은 단계의 플러그인)로 설정할 수 있습니다.

## requests와 limits

파드를 정의할 때 컨테이너나 파드가 각 리소스를 얼마나 필요로 하는지 적을 수 있고, 가장 흔한 것은 CPU와 메모리입니다.

- 요청(request)을 적으면 kube-scheduler가 이 값으로 파드를 둘 노드를 정합니다. kubelet도 최소한 요청한 양은 그 컨테이너가 쓸 수 있게 예약해 둡니다.
- 제한(limit)을 적으면 kubelet이 실행 중인 워크로드가 그 이상 쓰지 못하게 강제합니다.

노드에 여유가 있으면 컨테이너가 `request`보다 더 쓰는 것은 허용됩니다. `memory` 요청이 256 MiB인 컨테이너가 메모리 8GiB에 다른 파드가 없는 노드에 있다면 RAM을 더 쓰려고 할 수 있습니다.

![request와 limit — request는 스케줄러가 노드를 고를 때, limit은 kubelet과 커널이 실행 중에 쓴다](images/03_request-limit.svg)

limit은 kubelet과 컨테이너 런타임이 걸고 최종적으로는 커널이 강제합니다. 리눅스에서는 cgroups를 씁니다.

- `cpu` limit은 CPU 스로틀링으로 강제하는 하드 리밋입니다. 컨테이너는 limit보다 많은 CPU를 쓸 수 없습니다.
- `memory` limit은 OOM kill로 강제합니다. 커널이 메모리 압박을 감지했을 때만 종료하므로 넘게 쓴 컨테이너가 바로 죽지는 않을 수 있고, 그래서 반응적(reactive)으로 강제된다고 표현합니다.

limit만 적고 request를 적지 않았으며 기본 request를 넣어 주는 장치도 없다면, 쿠버네티스는 limit을 복사해 request로 씁니다.

### 리소스 종류와 단위

기본 제공되는 리소스 종류와 단위는 아래와 같습니다.

| 리소스 종류 | 설명 | 기본 단위 |
|---|---|---|
| `cpu` | 연산 처리 | cpu (코어) |
| `memory` | RAM | 바이트 |
| `ephemeral-storage` | 로컬 임시 스토리지 | 바이트 |
| `hugepages-<size>` | 휴즈 페이지(리눅스 전용) | 바이트 |

CPU 1단위는 물리 코어 1개 또는 가상 코어 1개입니다. `0.1`은 `100m`(100 millicpu)과 같고, CPU는 항상 절대량이라 `500m`은 싱글 코어든 48코어 머신이든 거의 같은 연산 능력입니다. `1m`보다 세밀하게는 지정할 수 없어서 1 CPU 미만은 milliCPU 형식(예: `5m`)으로 쓰면 잘못된 값을 알아보기 쉽습니다.

메모리는 바이트 단위로 E, P, T, G, M, k나 Ei, Pi, Ti, Gi, Mi, Ki 접미사를 씁니다. `400m`은 0.4바이트 요청이니 `400Mi`나 `400M`과 헷갈리지 않아야 합니다.

```shell
128974848, 129e6, 129M,  128974848000m, 123Mi
```

위 값들은 모두 거의 같은 양을 나타냅니다.

### 컨테이너 리소스 예시

아래 파드는 컨테이너가 두 개이고, 두 컨테이너 모두 0.25 CPU와 64MiB 메모리를 요청하고 0.5 CPU와 128MiB 메모리로 제한합니다.

```yaml
---
apiVersion: v1
kind: Pod
metadata:
  name: frontend
spec:
  containers:
  - name: app
    image: images.my-company.example/app:v4
    resources:
      requests:
        memory: "64Mi"
        cpu: "250m"
      limits:
        memory: "128Mi"
        cpu: "500m"
  - name: log-aggregator
    image: images.my-company.example/log-aggregator:v6
    resources:
      requests:
        memory: "64Mi"
        cpu: "250m"
      limits:
        memory: "128Mi"
        cpu: "500m"
```

![frontend 파드의 리소스 — 컨테이너 두 개의 request와 limit을 더하면 파드의 request와 limit이 된다](images/04_frontend-resources.svg)

그래서 이 파드는 0.5 CPU와 128 MiB 메모리를 요청하고, 1 CPU와 256MiB 메모리로 제한된다고 말할 수 있습니다. init 컨테이너가 있으면 단순 합은 아니고 파드 오버헤드도 더해집니다.

## requests로 노드를 거르는 방식

노드마다 파드에 내줄 수 있는 리소스 종류별 최대 용량이 있고, 스케줄러는 스케줄된 파드들의 요청 합이 노드 용량보다 작도록 보장합니다. 실제 사용량이 아주 낮아도 이 확인을 통과하지 못하면 그 노드에 파드를 두지 않습니다. 하루 중 요청이 몰리는 시간처럼 나중에 사용량이 늘 때 리소스가 모자라는 일을 막기 위해서입니다.

![requests 합으로 거르기 — 실제 사용량이 낮아도 요청 합이 용량을 넘으면 그 노드에는 두지 않는다](images/05_requests-capacity.svg)

그림의 막대 길이는 예시입니다. 스케줄러가 비교하는 것은 아래쪽의 실제 사용량이 아니라 위쪽의 요청 합이라는 점을 보면 됩니다.

### kubelet이 requests와 limits를 거는 방식

kubelet은 컨테이너를 시작할 때 메모리·CPU 요청과 제한을 컨테이너 런타임에 넘기고, 리눅스에서는 런타임이 보통 커널 cgroups를 설정합니다.

![kubelet이 requests·limits를 거는 흐름 — kubelet이 런타임에 넘기고, 런타임이 cgroups를 설정한다](images/06_kubelet-cgroups.svg)

- CPU limit: time slice마다 커널이 넘었는지 확인하고, 넘었으면 그 cgroup을 기다리게 합니다.
- CPU request: 보통 가중치가 되어, 경합할 때 request가 큰 워크로드가 CPU 시간을 더 받습니다.
- 메모리 request: 주로 스케줄링에 쓰이고, cgroups v2에서는 `memory.min`과 `memory.low`의 힌트가 될 수 있습니다.
- 메모리 limit: 넘게 할당하려 하면 커널 OOM 서브시스템이 보통 그 프로세스를 멈추고, 그게 PID 1이고 재시작할 수 있는 컨테이너면 쿠버네티스가 재시작합니다.

메모리 request를 넘게 쓰는 중에 노드 메모리가 모자라면 그 파드는 축출(eviction)될 가능성이 큽니다. CPU를 많이 쓴다고 파드나 컨테이너를 종료하지는 않습니다.

## FailedScheduling으로 Pending에 머물 때

스케줄러가 둘 노드를 찾지 못하면 파드는 스케줄되지 않은 채 남고, 그때마다 이벤트가 남습니다.

```shell
kubectl describe pod frontend | grep -A 9999999999 Events
```
```
Events:
  Type     Reason            Age   From               Message
  ----     ------            ----  ----               -------
  Warning  FailedScheduling  23s   default-scheduler  0/42 nodes available: insufficient cpu
```

frontend 파드가 어느 노드에서도 CPU가 모자라 스케줄되지 못한 경우입니다. 메모리가 모자랄 때도 비슷한 메시지로 실패하며, 이때는 PodExceedsFreeMemory가 나옵니다. 해 볼 수 있는 것은 아래와 같습니다.

- 노드를 더하거나, 필요 없는 파드를 종료해 자리를 만듭니다.
- 파드가 모든 노드보다 크지 않은지 봅니다. 모든 노드가 `cpu: 1`이면 `cpu: 1.1` 파드는 절대 스케줄되지 않습니다.
- 노드 테인트를 확인합니다. 파드가 용인하지 않는 테인트가 있는 노드는 고려 대상에서 빠집니다.

노드의 용량과 할당된 양은 `kubectl describe nodes`로 볼 수 있습니다.

```shell
kubectl describe nodes e2e-test-node-pool-4lw4
```
```
Name:            e2e-test-node-pool-4lw4
[ ... lines removed for clarity ...]
Capacity:
 cpu:                               2
 memory:                            7679792Ki
 pods:                              110
Allocatable:
 cpu:                               1800m
 memory:                            7474992Ki
 pods:                              110
[ ... lines removed for clarity ...]
Non-terminated Pods:        (5 in total)
  Namespace    Name                                  CPU Requests  CPU Limits  Memory Requests  Memory Limits
  ---------    ----                                  ------------  ----------  ---------------  -------------
  kube-system  fluentd-gcp-v1.38-28bv1               100m (5%)     0 (0%)      200Mi (2%)       200Mi (2%)
  kube-system  coredns-3297075139-61lj3              260m (13%)    0 (0%)      100Mi (1%)       170Mi (2%)
  kube-system  kube-proxy-e2e-test-...               100m (5%)     0 (0%)      0 (0%)           0 (0%)
  kube-system  monitoring-influxdb-grafana-v4-z1m12  200m (10%)    200m (10%)  600Mi (8%)       600Mi (8%)
  kube-system  node-problem-detector-v0.1-fj7m3      20m (1%)      200m (10%)  20Mi (0%)        100Mi (1%)
Allocated resources:
  (Total limits may be over 100 percent, i.e., overcommitted.)
  CPU Requests    CPU Limits    Memory Requests    Memory Limits
  ------------    ----------    ---------------    -------------
  680m (34%)      400m (20%)    920Mi (11%)        1070Mi (13%)
```

파드가 1.120 CPU나 6.23Gi 메모리보다 많이 요청하면 이 노드에는 들어가지 않습니다. 시스템 데몬이 일부를 쓰기 때문에 Allocatable(`.status.allocatable`)은 Capacity보다 작습니다.

## kind 클러스터에서 확인하기

[클러스터 구성 요소](../k8s-cluster-components/) 글의 kind 세 노드 클러스터(control-plane 1대, 워커 2대)에서 확인하면 아래와 같습니다. 먼저 CPU 250m, 메모리 64Mi를 요청하는 파드입니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: req-demo
  namespace: res
spec:
  containers:
  - name: web
    image: nginx:1.30-alpine
    resources:
      requests:
        cpu: 250m
        memory: 64Mi
      limits:
        cpu: 500m
        memory: 128Mi
```

```text
$ kubectl get pod req-demo -n res -o wide
NAME       READY   STATUS    RESTARTS   AGE   IP           NODE         NOMINATED NODE   READINESS GATES
req-demo   1/1     Running   0          15s   10.244.1.7   lab-worker   <none>           <none>

$ kubectl describe node lab-worker | grep -A 6 "Allocated resources"
Allocated resources:
  (Total limits may be over 100 percent, i.e., overcommitted.)
  Resource           Requests     Limits
  --------           --------     ------
  cpu                350m (4%)    600m (7%)
  memory             114Mi (1%)   178Mi (2%)
  ephemeral-storage  0 (0%)       0 (0%)
```

lab-worker의 cpu Requests에 250m이 더해져 있습니다(퍼센트는 kind를 돌리는 Docker Desktop에 준 CPU·메모리에 따라 다릅니다). CPU를 `"100"`코어 요청하는 파드 big은 어느 노드에도 들어가지 않아 Pending에 머뭅니다.

```text
$ kubectl get pod big -n res
NAME   READY   STATUS    RESTARTS   AGE
big    0/1     Pending   0          10s
```

Events에는 FailedScheduling이 남고, 워커 두 대는 CPU가 모자라서, control-plane은 테인트 때문에 빠집니다. 테인트는 이 글 뒤쪽에서 다룹니다.

## nodeSelector와 노드 레이블

보통은 제약 없이도 스케줄러가 적절히 배치하지만, SSD가 달린 노드에 두거나 통신이 많은 두 서비스의 파드를 같은 가용 영역에 두고 싶을 때는 직접 정할 수 있습니다. 방법은 nodeSelector, 어피니티와 안티 어피니티, nodeName, 파드 토폴로지 분배 제약이고, 권장하는 방법은 모두 레이블 셀렉터를 씁니다.

노드에는 직접 붙인 레이블과 쿠버네티스가 붙이는 표준 레이블이 있습니다. `nodeSelector`는 가장 단순한 노드 선택 제약으로, 파드 스펙에 대상 노드가 가져야 할 레이블을 적으면 그 레이블을 모두 가진 노드에만 스케줄합니다.

![nodeSelector — 적은 레이블을 모두 가진 노드만 남는다](images/07_nodeselector.svg)

그림의 레이블과 노드는 예시입니다. 레이블을 노드 격리에 쓴다면 공격당한 노드가 스스로 레이블을 붙이지 못하도록 kubelet이 바꿀 수 없는 키를 고릅니다. `NodeRestriction` 승인 플러그인은 kubelet이 `node-restriction.kubernetes.io/` 접두사 레이블을 바꾸지 못하게 합니다.

## 노드 어피니티

어피니티는 `nodeSelector`보다 표현력이 넓어서, 맞는 노드가 없어도 스케줄되는 soft 규칙을 둘 수 있고 다른 파드의 레이블로도 제약을 걸 수 있습니다. 노드 어피니티(`.spec.affinity.nodeAffinity`)는 두 종류입니다.

- `requiredDuringSchedulingIgnoredDuringExecution`: 규칙을 만족하지 않으면 스케줄할 수 없습니다. `nodeSelector`와 같지만 문법이 풍부합니다.
- `preferredDuringSchedulingIgnoredDuringExecution`: 맞는 노드를 찾으려 하지만, 없어도 스케줄합니다.

`IgnoredDuringExecution`은 스케줄된 뒤 노드 레이블이 바뀌어도 파드가 계속 실행된다는 뜻입니다. 공식 문서 예시는 노드가 반드시 `topology.kubernetes.io/zone` 값이 `antarctica-east1`이나 `antarctica-west1`이어야 하고, 가능하면 `another-node-label-key=another-node-label-value` 레이블을 가지게 합니다. 이 예시의 두 규칙이 노드를 어떻게 거르고 점수를 더하는지는 아래 그림으로 옮겼습니다.

![노드 어피니티 — required는 필터링에서 노드를 거르고, preferred는 점수 매기기에서 weight를 더한다](images/08_node-affinity.svg)

preferred 규칙에는 1에서 100 사이의 `weight`를 줄 수 있고, 스케줄러는 노드가 만족하는 규칙의 `weight` 합을 그 노드의 다른 점수에 더합니다. 그림의 노드와 weight 값은 예시입니다.

`operator`에는 `In`, `NotIn`, `Exists`, `DoesNotExist`와 노드 어피니티 전용인 `Gt`, `Lt`(정수 비교)를 쓰고, `NotIn`과 `DoesNotExist`로 노드 안티 어피니티를 표현합니다. `nodeSelector`와 `nodeAffinity`를 함께 적으면 둘 다 만족해야 하고, `nodeSelectorTerms`의 여러 조건은 OR, 한 `matchExpressions`의 여러 식은 AND입니다.

## 파드 간 어피니티와 안티 어피니티

파드 간 어피니티(`affinity.podAffinity`)와 안티 어피니티(`affinity.podAntiAffinity`)는 노드에서 이미 실행 중인 파드의 레이블로 노드를 제한합니다. "X에서 규칙 Y를 만족하는 파드가 실행 중이면 이 파드는 X에서 실행되어야 한다(안티 어피니티면 안 된다)"는 꼴이고, X는 노드나 영역(zone) 같은 토폴로지 도메인으로 `topologyKey`에, Y는 레이블 셀렉터로 적습니다.

새 파드의 required 규칙은 필터링에, preferred 규칙은 점수 매기기에 쓰입니다. 파드 간 어피니티와 안티 어피니티는 많은 처리가 필요해서 큰 클러스터에서는 스케줄링을 크게 늦출 수 있으므로 수백 노드가 넘는 클러스터에서는 권장하지 않습니다. 또 안티 어피니티는 모든 노드에 `topologyKey` 레이블이 있어야 의도대로 동작합니다.

공식 문서는 노드 세 대에서 웹 애플리케이션과 Redis 캐시를 같은 노드에 두는 예시를 듭니다. 캐시 Deployment는 `app=store` 레플리카끼리 한 노드에 두지 않도록 안티 어피니티를 겁니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis-cache
spec:
  selector:
    matchLabels:
      app: store
  replicas: 3
  template:
    metadata:
      labels:
        app: store
    spec:
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchExpressions:
              - key: app
                operator: In
                values:
                - store
            topologyKey: "kubernetes.io/hostname"
      containers:
      - name: redis-server
        image: redis:3.2-alpine
```

웹 서버 Deployment는 `app=store` 파드가 있는 노드에 두도록 어피니티를, 웹 서버끼리는 흩어지도록 안티 어피니티를 겁니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web-server
spec:
  selector:
    matchLabels:
      app: web-store
  replicas: 3
  template:
    metadata:
      labels:
        app: web-store
    spec:
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchExpressions:
              - key: app
                operator: In
                values:
                - web-store
            topologyKey: "kubernetes.io/hostname"
        podAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchExpressions:
              - key: app
                operator: In
                values:
                - store
            topologyKey: "kubernetes.io/hostname"
      containers:
      - name: web-app
        image: nginx:1.16-alpine
```

![파드 간 어피니티 예시 — 캐시는 노드마다 하나씩 흩어지고, 웹 서버는 캐시가 있는 노드에 하나씩 붙는다](images/09_pod-affinity.svg)

두 Deployment를 만들면 웹 서버마다 캐시 하나가 같은 노드에 붙어 세 노드에 나뉘고, 부하 쏠림과 지연을 함께 줄이는 구성이 됩니다.

## nodeName

파드 스펙의 `nodeName`이 비어 있지 않으면 스케줄러는 그 파드를 무시하고, 지정한 노드의 kubelet이 파드를 두려고 합니다. `nodeSelector`나 어피니티보다 우선합니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: nginx
spec:
  containers:
  - name: nginx
    image: nginx
  nodeName: kube-01
```

위 파드는 `kube-01`에서만 실행됩니다. 노드가 없으면 실행되지 않고, 리소스가 모자라면 OutOfmemory나 OutOfcpu로 실패합니다. 커스텀 스케줄러 같은 고급 용도를 위한 것이라, 보통은 노드 어피니티나 `nodeSelector`를 씁니다.

## 테인트와 톨러레이션

노드 어피니티가 파드를 노드로 끌어당긴다면, 테인트(taint)는 반대로 노드가 파드를 밀어내게 합니다. 파드에 적는 톨러레이션(toleration)은 맞는 테인트가 있는 노드에도 스케줄될 수 있게 해 주지만, 허용할 뿐 보장하지는 않습니다.

```shell
kubectl taint nodes node1 key1=value1:NoSchedule
```

`node1`에 키 `key1`, 값 `value1`, 효과 `NoSchedule`인 테인트를 붙여, 맞는 톨러레이션이 없는 파드는 스케줄될 수 없게 합니다. 지우려면 끝에 `-`를 붙입니다.

```shell
kubectl taint nodes node1 key1=value1:NoSchedule-
```

아래 두 톨러레이션 모두 위 테인트와 맞습니다.

```yaml
tolerations:
- key: "key1"
  operator: "Equal"
  value: "value1"
  effect: "NoSchedule"
```

```yaml
tolerations:
- key: "key1"
  operator: "Exists"
  effect: "NoSchedule"
```

키와 효과가 같고, `operator`가 `Exists`이거나 `Equal`(기본값)이면서 값이 같으면 맞습니다.

![테인트와 톨러레이션 — 맞는 톨러레이션이 있는 파드만 테인트가 있는 노드에 들어간다](images/10_taint-toleration.svg)

`effect`에 쓸 수 있는 값은 세 가지입니다.

- `NoSchedule`: 맞는 톨러레이션이 없는 새 파드를 스케줄하지 않습니다. 실행 중인 파드는 축출하지 않습니다.
- `PreferNoSchedule`: soft 버전으로, 두지 않으려고 하지만 보장하지 않습니다.
- `NoExecute`: 실행 중인 파드에도 영향을 줍니다. 용인하지 않으면 바로 축출되고, `tolerationSeconds`를 적고 용인했으면 그 시간만큼 남았다가 축출됩니다.

`.spec.nodeName`을 직접 지정하면 스케줄러를 거치지 않아 `NoSchedule` 노드에도 바인딩되지만, `NoExecute` 테인트가 있으면 kubelet이 파드를 쫓아냅니다.

### 테인트가 여러 개일 때

쿠버네티스는 노드의 테인트에서 파드에 맞는 톨러레이션이 있는 것을 지우고, 남은 테인트의 효과만 적용합니다. 남은 것 중 `NoSchedule`이 있으면 스케줄하지 않고, `PreferNoSchedule`만 있으면 피하려 하며, `NoExecute`가 있으면 실행 중인 파드도 축출합니다. 테인트 세 개, 톨러레이션 두 개인 예시입니다.

```shell
kubectl taint nodes node1 key1=value1:NoSchedule
kubectl taint nodes node1 key1=value1:NoExecute
kubectl taint nodes node1 key2=value2:NoSchedule
```

```yaml
tolerations:
- key: "key1"
  operator: "Equal"
  value: "value1"
  effect: "NoSchedule"
- key: "key1"
  operator: "Equal"
  value: "value1"
  effect: "NoExecute"
```

![테인트가 여러 개일 때 — 맞는 톨러레이션이 있는 테인트를 지우고 남은 것만 효과를 낸다](images/11_multiple-taints.svg)

세 번째 테인트에 맞는 톨러레이션이 없어 이 노드에 스케줄될 수 없지만, 이미 실행 중이었다면 남은 테인트가 `NoSchedule`이라 계속 실행됩니다. 아래 톨러레이션은 맞는 `NoExecute` 테인트가 붙으면 3600초 동안 남았다가 축출되고, 그 전에 테인트가 지워지면 남습니다.

```yaml
tolerations:
- key: "key1"
  operator: "Equal"
  value: "value1"
  effect: "NoExecute"
  tolerationSeconds: 3600
```

### 쓰임새

- 전용 노드: `dedicated=groupName:NoSchedule` 테인트와 톨러레이션을 줍니다. 톨러레이션만으로는 다른 노드도 쓰므로, 전용 노드만 쓰게 하려면 `dedicated=groupName` 레이블과 이를 요구하는 노드 어피니티를 더합니다.
- 특수 하드웨어 노드: GPU 노드에 테인트를 붙여 필요한 파드만 들어가게 합니다.
- 테인트 기반 축출: 노드에 문제가 생겼을 때의 축출 동작을 파드마다 정합니다.

### 테인트 기반 축출과 조건별 테인트

노드 컨트롤러는 조건이 참이면 `node.kubernetes.io/not-ready`(`Ready`가 `False`), `node.kubernetes.io/unreachable`(`Ready`가 `Unknown`), `memory-pressure`, `disk-pressure` 같은 테인트를 자동으로 붙입니다. `not-ready`와 `unreachable`에는 `NoExecute`가 붙고, 파드에는 `tolerationSeconds=300` 톨러레이션이 자동으로 들어가 5분 동안 남습니다. 로컬 상태가 많은 애플리케이션은 더 길게 정할 수 있습니다.

```yaml
tolerations:
- key: "node.kubernetes.io/unreachable"
  operator: "Exists"
  effect: "NoExecute"
  tolerationSeconds: 6000
```

![조건별 테인트 — 노드 조건을 노드 컨트롤러가 테인트로 바꾸고, 스케줄러는 테인트만 보고 노드를 거른다](images/12_condition-taint.svg)

스케줄러는 노드 조건이 아니라 테인트를 확인합니다. `DiskPressure` 조건이 켜지면 컨트롤 플레인이 `node.kubernetes.io/disk-pressure` 테인트(`NoSchedule`)를 붙이고, 그 노드에는 새 파드를 스케줄하지 않습니다. DaemonSet 파드는 이런 테인트에 대한 톨러레이션을 자동으로 받아 축출되지 않습니다.

앞의 kind 클러스터 control-plane 노드에도 테인트가 있습니다.

```text
$ kubectl describe node lab-control-plane | grep Taints
Taints:             node-role.kubernetes.io/control-plane:NoSchedule
```

톨러레이션이 없는 일반 파드는 필터링에서 이 노드가 빠져 워커에만 배치되고, big 파드에서 control-plane이 빠진 것도 이 때문입니다.

오늘은 kube-scheduler가 필터링과 점수 매기기로 노드를 고르는 과정과, requests·limits, nodeSelector와 어피니티, 테인트와 톨러레이션이 그 과정에 어떻게 쓰이는지에 대해 정리하였습니다. 설정 이름이 많지만 required 규칙과 `NoSchedule`은 맞지 않는 노드를 아예 거르고, preferred 규칙과 `PreferNoSchedule`은 되도록 고르거나 피하게 할 뿐이라는 차이로 나눠 보면 기억하기 쉬울 것 같습니다.

다음 글에서는 서비스와 ClusterIP, EndpointSlice, kube-proxy에 대해 정리하겠습니다.

참고 문서: [Kubernetes Scheduler](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/), [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/), [Assigning Pods to Nodes](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/), [Taints and Tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
