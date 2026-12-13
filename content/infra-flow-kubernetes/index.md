---
title: "쿠버네티스가 동작하는 흐름"
tags: ["Kubernetes", "Pod", "Deployment", "Ingress", "HPA"]
summary: "kubectl apply가 실행 중인 파드가 되기까지의 컴포넌트 흐름부터 Deployment 자가 치유, 롤링 업데이트, 스케줄링과 리소스, Service, Ingress, ConfigMap과 Secret, PV와 PVC, 프로브, HPA까지 누가 무엇을 watch하고 쓰는지 흐름도로 정리합니다."
---

이전에 [카프카가 동작하는 흐름](../infra-flow-kafka/)에 대해 작성하였습니다. "인프라 흐름 공부" 연재의 세 번째 글인 오늘은 쿠버네티스에 대해 정리하도록 하겠습니다.

쿠버네티스의 구성 요소와 오브젝트는 [쿠버네티스 알아보기](../kubernetes-intro/)에서, 컨테이너가 많아질 때 오케스트레이션이 필요한 이유는 [컨테이너 오케스트레이션](../container-orchestration/)에서 정리한 적이 있습니다. 이번 글에서는 그 구성 요소들이 실제로 어떤 순서로 움직이는지에 집중해, 쿠버네티스가 왜 필요한지부터 apply가 파드가 되는 과정, Deployment와 자가 치유, 롤링 업데이트와 롤백, 스케줄링과 리소스, Service, Ingress, ConfigMap과 Secret, PV와 PVC, 프로브, HPA 순서로 누가 무엇을 watch하고 무엇을 쓰는지 그림과 함께 정리하겠습니다.

## 왜 쿠버네티스가 필요한가

도커로 컨테이너 하나를 띄우는 것은 어렵지 않습니다. 하지만 서버가 여러 대이고 컨테이너가 수십 개가 되면, 어디에 무엇을 띄울지, 죽으면 누가 다시 띄울지, 늘릴 때 어디에 둘지를 사람이 전부 기억하고 처리해야 합니다.

쿠버네티스는 "무엇을 어떻게 실행하라"는 명령 대신 "이런 상태여야 한다"는 선언을 받습니다. 예를 들어 `replicas: 6`처럼 원하는 상태를 API 서버에 적어 둡니다. 그러면 컨트롤 플레인이 그 상태를 지킵니다. 스케줄러는 파드를 둘 노드를 고르고, 컨트롤러는 원하는 상태와 실제 상태가 어긋날 때마다 다시 맞춥니다. 서버가 죽어도 사람이 깨어날 필요가 없습니다. 쿠버네티스가 없을 때와 있을 때를 차례로 살펴보겠습니다.

### 서버마다 손으로 띄우기

쿠버네티스가 없으면 운영자가 서버마다 ssh로 들어가 `docker run`을 실행합니다. 어느 서버에 무엇을 띄웠는지는 운영자의 기억이나 문서에만 남습니다. 서버마다 남은 CPU와 메모리를 보고 어디에 둘지도 사람이 정합니다.

```bash
ssh 10.0.0.11 docker run -d --restart unless-stopped web:1.0
ssh 10.0.0.12 docker run -d --restart unless-stopped api:1.0
```

트래픽이 늘어 web을 하나 더 띄워야 할 때도 마찬가지입니다. 운영자는 서버마다 `docker stats`로 여유를 확인하고 가장 한가한 서버를 고릅니다. 배치 기록도 직접 고쳐야 하고, 로드 밸런서 설정에 새 주소를 넣는 것도 사람 몫입니다. 아래 그림은 아침에 컨테이너를 배치하고 오후에 web-4를 늘리는 과정입니다.

![운영자가 09:00에 서버 1에 web 2개, 09:04에 서버 2에 web 1개와 api 1개, 09:07에 서버 3에 api 1개를 docker run으로 띄우고, 14:00에 docker stats로 여유를 확인해 14:05에 서버 3에 web-4를 띄운 뒤 14:10에 배치 문서와 로드 밸런서 설정을 손으로 고치는 흐름](images/01_manual-ops.svg)

그림의 여섯 단계가 모두 운영자 한 사람을 거칩니다. 배치를 정하는 것도, 결과를 기록하는 것도 사람입니다.

### 새벽에 서버가 죽으면

이번에는 새벽에 서버 2의 하드웨어가 죽었다고 가정합니다. `--restart` 정책은 같은 서버 안에서만 컨테이너를 다시 띄우기 때문에, 서버 자체가 사라지면 아무 소용이 없습니다. 알림을 받은 운영자가 일어나 남은 서버에 web-3과 api-1을 다시 띄웁니다. 그동안 서비스는 용량이 줄거나 일부가 멈춥니다.

![03:12에 서버 2가 멈춰 그 위의 컨테이너 2개가 사라지고, 03:14에 모니터링 알림이 운영자에게 가며, 03:41에 운영자가 서버 1에 web-3을, 03:45에 서버 3에 api-1을 다시 띄우고 설정을 고치는 흐름](images/02_server-down-manual.svg)

이 절차가 사람의 기억과 손에 달려 있는 한, 장애 복구 시간은 사람이 깨어나는 시간에 묶입니다. 그림에서도 알림부터 다시 띄우기까지 27분이 비어 있습니다.

### 원하는 상태를 선언하기

이제 세 서버를 쿠버네티스 노드로 묶습니다. 운영자는 서버에 들어가지 않고 API 서버에 원하는 상태를 적습니다. "web 파드 6개"라고 적으면 컨트롤러가 파드 6개를 만들고, 스케줄러가 노드마다 여유를 보고 배치합니다.

```yaml
spec:
  replicas: 6

# kubectl apply -f web.yaml
```

![운영자가 API 서버에 replicas 6을 적으면 0.05초에 컨트롤러가 watch로 원하는 상태를 보고, 0.1초에 노드가 정해지지 않은 파드 6개를 스케줄러에 넘기며, 0.15초에 스케줄러가 Binding 6개를 API 서버에 쓰고, 3초에 각 노드의 kubelet이 자기 파드를 받아 실행하는 흐름](images/03_declare-replicas.svg)

그림에서 운영자가 하는 일은 1번 하나뿐입니다. 나머지는 컨트롤 플레인 안의 컴포넌트가 API 서버를 거쳐 이어받습니다.

### 노드 장애를 스스로 메우기

이 상태에서 node-2가 다시 죽었다고 가정합니다. kubelet의 하트비트가 끊기면 노드 컨트롤러가 node-2를 `NotReady`로 표시합니다. 기본 설정에서는 약 5분 뒤 node-2의 파드를 축출합니다. 그러면 파드 수가 원하는 6개에서 4개로 줄고, 컨트롤러가 새 파드 2개를 만듭니다. 스케줄러는 이 파드를 살아 있는 노드에 배치합니다.

![T+0에 node-2가 멈춰 하트비트가 끊기고, T+50s에 노드 컨트롤러가 node-2를 NotReady로 표시하며, T+5m에 파드 2개를 축출해 원하는 6개에 실제 4개가 되자 컨트롤러가 새 파드 2개를 만들고, T+5m3s에 스케줄러가 Binding으로 살아 있는 node-1과 node-3에 하나씩 배치하는 흐름](images/04_node-failure-self-heal.svg)

운영자는 잠을 깨지 않고, 고장 난 서버는 아침에 고치면 됩니다. 사람은 "무엇이어야 하는지"만 적고, "어떻게 맞출지"는 컨트롤 플레인이 끝없이 반복합니다.

내용을 정리하면 다음과 같습니다.

- 서버가 여러 대가 되면 배치, 재시작, 확장을 사람이 손으로 하기 어렵습니다.
- docker의 `--restart`는 같은 서버 안에서만 다시 띄웁니다. 서버가 죽으면 다른 서버로 옮겨 주지 않습니다.
- 쿠버네티스에서는 replicas 같은 원하는 상태를 API 서버에 선언합니다.
- 스케줄러가 배치를 정하고, 컨트롤러가 원하는 상태와 실제 상태의 차이를 계속 메웁니다.

```bash
kubectl apply -f web.yaml
kubectl get nodes
kubectl get pods -o wide
kubectl scale deployment web --replicas=8
```

## 1. apply가 파드가 되기까지

`kubectl apply` 뒤에 무슨 일이 일어나는지 모르면, 파드가 `Pending`이나 `ContainerCreating`에 멈췄을 때 어디를 봐야 할지 알 수 없습니다. 이 절에서는 apply 한 번이 API 서버, etcd, 스케줄러, kubelet을 거쳐 실행 중인 파드가 되는 과정을 따라가 보겠습니다.

쿠버네티스는 한 프로그램이 모든 일을 하지 않습니다. API 서버, etcd, 스케줄러, kubelet이 각자 한 가지 일만 맡습니다. 그리고 이들은 서로를 직접 부르지 않습니다. 모두 API 서버에 원하는 상태를 쓰고, API 서버를 watch하다가 자기 몫의 변화를 보면 움직입니다. 그래서 한 컴포넌트가 잠시 멈춰도 다시 살아나면 이어서 일합니다.

### API 서버의 검사와 etcd 저장

`kubectl apply`는 매니페스트를 읽어 API 서버에 보냅니다. 오브젝트가 아직 없으니 생성 요청이 됩니다. API 서버는 인증(누구인가), 인가(RBAC로 이 일을 해도 되는가), 어드미션(기본값 채우기와 정책 검사), 스키마 검증을 차례로 거칩니다. 하나라도 실패하면 etcd에 아무것도 쓰지 않고 오류를 돌려줍니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
  - name: nginx
    image: nginx:1.27

# kubectl apply -f pod.yaml
```

검사를 통과하면 etcd에 저장합니다. etcd는 클러스터의 모든 오브젝트를 담는 키-값 저장소이고, etcd와 직접 이야기하는 컴포넌트는 API 서버 하나뿐입니다. 저장이 끝나면 kubectl은 `pod/web created`를 받습니다. 이때 파드는 아직 어느 노드에도 배정되지 않은 `Pending` 상태입니다. 즉 created는 "실행됐다"가 아니라 "원하는 상태가 기록됐다"는 뜻입니다.

### 스케줄러의 노드 선택

스케줄러는 API 서버를 watch하다가 `spec.nodeName`이 비어 있는 파드를 발견합니다. 조건에 맞지 않는 노드를 걸러 내고(필터), 남은 노드에 점수를 매겨 하나를 고릅니다. 결정은 Binding으로 API 서버에 보내고, 그러면 파드의 `spec.nodeName`이 worker-1로 기록됩니다. 여기까지의 흐름은 아래와 같습니다.

![kubectl이 POST pods를 보내면 API 서버가 2ms에 인증·인가, 4ms에 어드미션·검증을 거쳐 6ms에 etcd에 저장하고, 10ms에 kubectl에 201 Created를 돌려주며, 15ms에 스케줄러가 watch로 노드 미정 파드를 받아 17ms에 필터·점수로 worker-1을 골라 19ms에 Binding을 보내면 22ms에 nodeName이 etcd에 기록되는 흐름](images/05_apply-to-etcd.svg)

6번에서 kubectl은 이미 응답을 받았지만, 파드는 7번부터 10번까지를 더 거쳐야 노드가 정해집니다. 스케줄러는 노드를 골라 기록할 뿐 파드를 직접 띄우지는 않습니다.

### kubelet이 컨테이너를 띄우고 보고하기

각 노드의 kubelet은 자기 노드에 배정된 파드를 watch합니다. worker-1의 kubelet이 파드 web을 받으면, CRI로 컨테이너 런타임(containerd)에 일을 시킵니다. 먼저 파드 샌드박스(네트워크 네임스페이스)를 만들고, 이미지를 받고, 컨테이너를 시작합니다. 이미지를 받는 동안 `kubectl get pods`에는 `ContainerCreating`이 보입니다.

kubelet은 컨테이너 상태를 계속 살피고, 바뀐 상태를 파드의 status 필드에 써 넣습니다. 이제 etcd에 기록된 상태도 `Running`이 되고, `kubectl get pods`는 이 status를 읽어 보여 줍니다.

```bash
kubectl get pods -o wide
kubectl describe pod web
```

![30ms에 worker-1의 kubelet이 watch로 자기 파드를 받아 35ms에 containerd에 RunPodSandbox를 요청하고, 0.20s에 containerd가 레지스트리에 nginx:1.27을 요청해 2.40s에 레이어를 받으며, 2.60s에 컨테이너를 시작하고 2.61s에 kubelet이 running을 확인해 2.70s에 status를 갱신하면 2.72s에 etcd에 Running이 기록되고 3.00s에 kubectl에 1/1 Running이 보이는 흐름](images/06_kubelet-start.svg)

그림을 보면 kubelet이 API 서버에서 받고(1번) API 서버에 쓰는(7번) 사이에만 노드 안의 일이 일어납니다. 이 구조를 컴포넌트 기준으로 다시 그리면 아래와 같습니다.

![API 서버를 가운데에 두고 etcd는 API 서버만 저장하고 읽으며, 스케줄러·컨트롤러 매니저·kubelet은 API 서버를 watch해 자기 몫의 변화를 받고 Binding, 생성 요청, status 갱신을 다시 API 서버에 쓰는 구조. 스케줄러와 kubelet도 서로 부르지 않는다](images/07_watch-hub.svg)

어떤 컴포넌트도 다른 컴포넌트를 직접 부르지 않습니다. 모두 API 서버를 watch하고 API 서버에 씁니다.

내용을 정리하면 다음과 같습니다.

- API 서버는 인증, 인가, 어드미션, 검증을 거친 요청만 etcd에 저장합니다.
- etcd에 직접 접근하는 것은 API 서버뿐이고, 다른 컴포넌트는 API 서버를 watch합니다.
- 스케줄러는 노드를 골라 `spec.nodeName`을 기록할 뿐, 파드를 직접 띄우지 않습니다.
- kubelet이 CRI로 컨테이너 런타임을 움직여 컨테이너를 띄우고 status를 보고합니다.

```bash
kubectl apply -f pod.yaml
kubectl get pods -o wide
kubectl describe pod web
kubectl get events --sort-by=.lastTimestamp
```

## 2. Deployment와 자가 치유

파드를 직접 하나씩 만들면, 노드가 죽거나 누가 파드를 지웠을 때 그 파드는 그냥 사라집니다. 사람이 알아채고 다시 만들어야 합니다.

Deployment는 "이 파드를 3개 유지하라"는 원하는 상태를 적는 오브젝트입니다. 실제 파드는 Deployment가 만든 ReplicaSet이 관리합니다. 컨트롤러는 원하는 상태와 실제 상태를 끝없이 비교하고, 차이가 나면 차이를 줄이는 쪽으로 움직입니다. 이것을 조정 루프(reconcile loop)라고 부릅니다. 그래서 파드가 사라져도 사람이 개입하지 않아도 다시 채워집니다.

### Deployment가 ReplicaSet과 파드를 만들기

Deployment에는 replicas와 파드 템플릿이 들어 있습니다. `kubectl apply`로 이 원하는 상태를 API 서버에 저장하면, 컨트롤러 매니저 안의 Deployment 컨트롤러가 새 Deployment를 보고 템플릿에 맞는 ReplicaSet을 만듭니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
      - name: nginx
        image: nginx:1.27
```

이어서 ReplicaSet 컨트롤러가 selector에 맞는 파드 수를 셉니다. 0개이니 3개를 만듭니다. 파드 이름은 ReplicaSet 이름 뒤에 임의의 5글자를 붙여 만듭니다. 만들어진 파드는 1절처럼 스케줄러와 kubelet을 거쳐 실행됩니다.

![kubectl이 Deployment web을 apply하면 20ms에 Deployment 컨트롤러가 watch로 감지해 25ms에 템플릿 해시를 이름에 붙인 ReplicaSet 생성을 요청하고, 30ms에 ReplicaSet web-7c9f8d가 생겨 Deployment가 소유자가 되며, 40ms에 ReplicaSet 컨트롤러가 이를 감지해 45ms에 파드 3개를 요청하고, 2.8s부터 3.0s까지 web-4xk2p, web-9qz7m, web-h6d3n이 차례로 실행되는 흐름](images/08_deployment-owns.svg)

Deployment 컨트롤러와 ReplicaSet 컨트롤러는 같은 컨트롤러 매니저 안에 있지만, 각자 자기 오브젝트만 watch합니다. 2번과 5번이 각각 그 감지 지점입니다.

### 파드 하나가 사라지면

파드는 노드 장애, 축출(eviction), 사람의 실수로 사라질 수 있습니다. 여기서는 `kubectl delete pod`로 하나를 지웁니다. 삭제된 파드는 `Terminating`이 됩니다. kubelet이 컨테이너에 SIGTERM을 보내고, 기본 유예 시간 30초 안에 끝나지 않으면 SIGKILL을 보냅니다.

```bash
kubectl delete pod web-9qz7m
```

ReplicaSet 컨트롤러는 파드 변화를 watch하고 있습니다. 파드를 다시 세어 보니 원하는 3개에 실제 2개입니다. 컨트롤러는 "왜 사라졌는지"를 따지지 않고 차이만큼 새 파드를 만듭니다. 새 파드는 이름도 IP도 새로 받습니다.

```bash
kubectl get pods -w
kubectl get rs
```

![kubectl이 web-9qz7m 삭제를 요청하면 10ms에 파드가 Terminating이 되어 SIGTERM을 받고 1.2s에 지워지며, 1.21s에 ReplicaSet 컨트롤러가 watch로 삭제를 감지해 1.22s에 원하는 3과 실제 2의 차이를 계산하고, 1.23s에 파드 1개 생성을 요청해 3.9s에 새 파드 web-r8t2w가 실행되어 다시 3개가 되는 흐름](images/09_reconcile-loop.svg)

조정 루프는 한 번 실행하는 명령이 아니라, 원하는 상태와 실제 상태를 계속 맞추는 반복입니다.

### 컨테이너만 죽을 때와 파드가 사라질 때

다만 모든 장애에서 ReplicaSet이 움직이는 것은 아닙니다. 컨테이너 프로세스만 죽으면 파드는 그대로 두고 kubelet이 같은 파드 안에서 컨테이너를 재시작합니다. ReplicaSet이 새 파드를 만드는 것은 파드 자체가 사라질 때입니다.

![컨테이너 프로세스만 죽으면 파드 오브젝트는 그대로이고 kubelet이 같은 파드 안에서 재시작해 이름이 그대로이며 ReplicaSet은 움직이지 않고, 파드 자체가 삭제·축출·노드 장애로 사라지면 ReplicaSet 컨트롤러가 원하는 3과 실제 2의 차이를 보고 새 이름과 새 IP의 파드 web-r8t2w를 만드는 비교](images/10_restart-scope.svg)

내용을 정리하면 다음과 같습니다.

- Deployment는 ReplicaSet을, ReplicaSet은 파드를 소유합니다. 둘 다 컨트롤러 매니저 안의 컨트롤러가 관리합니다.
- 컨트롤러는 API 서버를 watch하고, 원하는 상태와 실제 상태의 차이를 메웁니다.
- 파드가 사라지면 같은 템플릿으로 새 이름의 파드를 만듭니다. 파드는 언제든 바뀔 수 있는 소모품입니다.
- 컨테이너만 죽으면 kubelet이 같은 파드 안에서 재시작합니다.

```bash
kubectl apply -f deploy.yaml
kubectl get deploy,rs,pods
kubectl delete pod <파드 이름>
kubectl get pods -w
```

## 3. 롤링 업데이트와 롤백

파드를 한꺼번에 지우고 새 버전으로 다시 띄우면 그 사이 서비스가 멈춥니다. 새 버전에 문제가 있으면 되돌리는 것도 손으로 해야 합니다.

Deployment는 파드 템플릿이 바뀌면 새 ReplicaSet을 만들고, 새 쪽을 조금씩 늘리면서 옛 쪽을 조금씩 줄입니다. 이것이 롤링 업데이트입니다. 한 번에 얼마나 늘리고 줄일지는 maxSurge와 maxUnavailable이 정합니다. 옛 ReplicaSet은 파드 0개로 남겨 두기 때문에, 문제가 생기면 그 ReplicaSet을 다시 늘려 빠르게 되돌릴 수 있습니다.

### 이미지 변경과 새 ReplicaSet

`kubectl set image`는 Deployment의 파드 템플릿에서 이미지를 바꿉니다. 템플릿이 바뀌면 템플릿 해시가 달라지고, Deployment 컨트롤러는 새 해시로 ReplicaSet v2를 만들고 리비전을 2로 올립니다. replicas만 바꾸는 것은 템플릿 변경이 아니라서 롤아웃을 일으키지 않습니다.

```bash
kubectl set image deployment/web nginx=nginx:1.27
```

maxSurge와 maxUnavailable의 기본값은 둘 다 25%입니다. replicas 3이면 maxSurge는 올림해 1, maxUnavailable은 내림해 0이 됩니다. 따라서 파드는 최대 4개까지 늘 수 있고, Ready 파드가 3개 아래로 내려가면 안 됩니다. 새 파드를 먼저 하나 띄우는 수밖에 없습니다. 새 파드는 readiness 검사를 통과해 Ready가 되어야 교체가 다음으로 넘어갑니다.

![kubectl이 이미지를 nginx:1.27로 PATCH하면 0.01s에 Deployment의 템플릿이 바뀌어 리비전 2가 되고, 0.02s에 Deployment 컨트롤러가 이를 감지해 0.03s에 ReplicaSet v2를 replicas 0으로 만들며, 0.04s에 3의 25%로 surge 1과 unavailable 0을 계산해 0.05s에 v2를 1로 늘려 파드가 모두 4개가 되고, 3.2s에 새 파드가 readiness를 통과해 Ready가 되는 흐름](images/11_rollout-start.svg)

### 한 개씩 교체하기

새 파드 하나가 Ready가 되면 옛 ReplicaSet을 하나 줄입니다. 그러면 다시 하나를 늘릴 여유가 생깁니다. 이 "하나 늘리고, Ready를 확인하고, 하나 줄이기"를 v2가 3개, v1이 0개가 될 때까지 반복합니다. 줄어든 옛 파드는 `Terminating`을 거쳐 사라집니다. 파드가 줄어드는 동안에도 Ready 파드는 늘 3개 이상입니다.

마지막 새 파드가 Ready가 되면 v1을 0으로 줄이고 롤아웃이 끝납니다. 옛 ReplicaSet은 지워지지 않고 replicas 0으로 남습니다. 남겨 두는 개수는 revisionHistoryLimit(기본 10)이 정합니다.

```bash
kubectl rollout status deployment/web
kubectl rollout history deployment/web
```

시각마다 두 ReplicaSet의 파드 수를 나란히 놓으면 아래와 같습니다.

![replicas 3에서 maxSurge 1, maxUnavailable 0으로 0.05s에 v2를 1로 늘리고, 3.3s에 v1을 2로, 3.4s에 v2를 2로, 6.5s에 v1을 1로, 6.6s에 v2를 3으로, 9.7s에 v1을 0으로 바꾸는 동안 파드 수는 3개와 4개를 오가고 Ready 파드는 늘 3개로 유지되는 격자](images/12_rolling-steps.svg)

파드 수가 4개인 칸은 늘 새 파드가 아직 Ready가 아닌 칸입니다. 그 파드가 Ready가 되어야 다음 칸에서 v1이 하나 줄어듭니다. 9.7s 뒤에는 Deployment status에 업데이트된 파드 3개, 사용 가능 3개가 기록되고 `rollout status`가 successfully rolled out을 출력합니다.

### rollout undo로 되돌리기

`kubectl rollout undo`는 Deployment의 파드 템플릿을 직전 리비전의 템플릿으로 되돌립니다. 템플릿 해시가 v1과 같아지므로 컨트롤러는 새 ReplicaSet을 만들지 않고 v1을 다시 늘립니다. 교체 방식은 업데이트 때와 같습니다. 되돌린 결과는 리비전 1이 아니라 새 리비전 3으로 기록됩니다.

```bash
kubectl rollout undo deployment/web
kubectl rollout undo deployment/web --to-revision=1
```

![kubectl이 rollout undo를 요청하면 0.01s에 템플릿이 nginx:1.26으로 돌아가며 리비전 3이 되고, 0.05s에 컨트롤러가 새 ReplicaSet 없이 v1을 1로 늘리며, 3.1s에 되살아난 파드가 Ready가 되자 v2를 2로 줄이고, 같은 교체를 반복해 9.5s에 v1 3개, v2 0개가 되어 9.7s에 rolled back이 되는 흐름](images/13_rollout-undo.svg)

파드는 새로 만들어지므로 이름이 바뀝니다. 되살아나는 것은 옛 파드가 아니라 옛 템플릿입니다.

내용을 정리하면 다음과 같습니다.

- 파드 템플릿이 바뀌면 Deployment는 새 ReplicaSet을 만들고 리비전을 올립니다.
- maxSurge와 maxUnavailable(기본 25%)이 한 번에 늘리고 줄일 파드 수를 정합니다.
- 새 파드가 Ready가 되어야 옛 파드를 줄이므로 교체 중에도 서비스가 이어집니다.
- 옛 ReplicaSet은 0개로 남고, rollout undo는 그 ReplicaSet을 다시 늘려 새 리비전으로 기록합니다.

```bash
kubectl set image deployment/web nginx=nginx:1.27
kubectl rollout status deployment/web
kubectl rollout history deployment/web
kubectl rollout undo deployment/web
```

## 4. 스케줄링과 리소스

파드를 아무 노드에나 올리면 한 노드에 몰려 자원이 바닥나고, 다른 노드는 놀게 됩니다. 메모리를 마구 쓰는 컨테이너 하나가 노드의 다른 파드까지 흔들 수도 있습니다.

그래서 파드는 requests로 "최소 이만큼은 필요하다"를, limits로 "이 이상은 쓰지 못한다"를 적습니다. 스케줄러는 requests를 기준으로 들어갈 수 있는 노드만 남기고(필터), 그중 가장 알맞은 노드를 고릅니다(점수). 실행 중에는 노드의 커널이 limits를 강제합니다. taint는 노드 쪽에서 특정 파드만 받도록 막는 장치입니다.

### requests와 limits

requests는 스케줄링에 쓰는 값입니다. 스케줄러는 노드의 allocatable에서 이미 배치된 파드들의 requests 합을 뺀 만큼만 여유로 봅니다. limits는 실행 중 상한입니다. 스케줄러는 limits를 보지 않고, 실제 사용량도 보지 않습니다.

```yaml
resources:
  requests:
    cpu: 500m
    memory: 512Mi
  limits:
    cpu: "1"
    memory: 512Mi
```

### 필터와 점수, 바인딩

스케줄러는 API 서버에서 받아 둔 노드 정보로 판단하고, 노드에 직접 묻지 않습니다. NodeResourcesFit 필터는 여유 requests가 파드의 requests보다 작은 노드를 뺍니다. node-1은 여유 CPU가 200m뿐이라 빠집니다.

남은 노드마다 점수 플러그인이 점수를 매깁니다. 기본 설정에서는 requests가 덜 찬 노드가 높은 점수를 받습니다(LeastAllocated). 그래서 여유가 더 큰 node-3이 선택되고, 스케줄러가 Binding을 쓰면 node-3의 kubelet이 파드를 띄웁니다.

![cpu 500m과 memory 512Mi를 요청하는 파드 web을 만들면 15ms에 스케줄러가 watch로 미배정 파드를 받아 16ms에 NodeResourcesFit으로 node-1을 제외하고, 17ms에 node-2와 node-3을 후보로 남기며, 18ms에 Score로 node-3에 더 높은 점수를 주고, 20ms에 node-3에 Binding해 2.5s에 node-3의 kubelet이 파드를 실행하는 흐름](images/14_schedule-web.svg)

### 들어갈 노드가 없으면 Pending

cpu 8을 요청하는 파드 big은 어느 노드의 여유에도 들어가지 않아, 필터를 통과하는 노드가 0개입니다. 파드는 `Pending`으로 남고, 스케줄러는 FailedScheduling 이벤트에 이유를 남깁니다. 자원이 생기면 다시 시도합니다.

```bash
kubectl describe pod big
# Warning FailedScheduling  0/3 nodes are available: 3 Insufficient cpu.
```

파드 web과 파드 big이 세 노드에서 어떻게 갈리는지 나란히 놓으면 아래와 같습니다.

![cpu 500m을 요청하는 파드 web은 여유 CPU 200m인 node-1이 필터에서 빠지고 여유 1.5인 node-2와 3인 node-3이 통과해 여유가 큰 node-3이 높은 점수로 Binding되고, cpu 8을 요청하는 파드 big은 세 노드가 모두 제외되어 FailedScheduling 이벤트와 함께 Pending에 남는 비교](images/15_filter-score-pending.svg)

실제 사용량이 낮아도 requests 합이 차 있으면 노드는 꽉 찬 것으로 봅니다.

### limits를 넘으면

limits는 노드의 커널이 cgroup으로 강제합니다. 컨테이너 메모리가 limits 512Mi를 넘으면 커널의 OOM killer가 프로세스를 죽입니다. 컨테이너는 종료 코드 137, 이유 OOMKilled로 끝납니다. kubelet은 restartPolicy(Deployment 파드는 Always)에 따라 같은 파드 안에서 다시 시작하고, 반복되면 재시작 간격을 늘립니다(CrashLoopBackOff).

CPU는 다릅니다. limits를 넘으려 하면 죽이지 않고 쓸 수 있는 시간을 깎습니다(스로틀링).

```bash
kubectl get pod web
# web  0/1  OOMKilled  1 (2s ago)
```

![메모리가 limits 512Mi를 넘으면 커널 OOM killer가 프로세스를 죽여 종료 코드 137 OOMKilled로 끝나고 kubelet이 같은 파드 안에서 재시작하며 반복되면 CrashLoopBackOff가 되고, CPU가 limits를 넘으면 죽이지 않고 쓸 시간을 깎는 스로틀링이 되는 비교](images/16_oom-vs-throttle.svg)

시간 순서로 보면 node-3에서 메모리가 512Mi를 넘은 직후 kubelet이 0.1초 만에 종료 이유와 재시작 횟수를 보고하고, 10초 뒤 같은 파드 안에서 컨테이너를 다시 띄웁니다.

### taint와 toleration

taint는 노드에 거는 표시입니다. 효과가 NoSchedule이면 그 taint를 견디는 toleration이 없는 파드는 그 노드에 배치되지 않습니다. node-2에 `dedicated=gpu:NoSchedule`을 걸면, toleration이 없는 새 파드 api2는 node-2를 후보에서 뺍니다. NoSchedule은 이미 돌던 파드를 내쫓지 않으며, 내쫓으려면 NoExecute를 씁니다.

```yaml
kubectl taint nodes node-2 dedicated=gpu:NoSchedule

# 이 노드에 올릴 파드의 spec
tolerations:
- key: dedicated
  value: gpu
  effect: NoSchedule
```

![toleration이 없는 파드 api2는 node-1이 CPU 부족으로 NodeResourcesFit에서, node-2가 dedicated=gpu:NoSchedule taint로 TaintToleration에서 제외되고 node-3에 배치되어 2.5s에 실행되며, toleration은 taint 걸린 노드에 갈 수 있게만 하고 특정 노드로 보내려면 nodeAffinity를 함께 쓴다는 정리](images/17_taint-toleration.svg)

toleration은 taint 걸린 노드에 "갈 수 있게" 할 뿐, 그 노드로 "가게" 하지는 않습니다. 특정 노드로 보내려면 nodeAffinity를 함께 씁니다.

내용을 정리하면 다음과 같습니다.

- 스케줄러는 실제 사용량이나 limits가 아니라 requests로 노드의 여유를 계산합니다.
- 필터로 들어갈 수 없는 노드를 빼고, 남은 노드에 점수를 매겨 하나를 고릅니다.
- 통과하는 노드가 없으면 파드는 Pending으로 남고 FailedScheduling 이벤트에 이유가 적힙니다.
- 메모리가 limits를 넘으면 OOMKilled(137)로 죽고 재시작됩니다. CPU는 스로틀링됩니다.
- NoSchedule taint는 toleration이 없는 새 파드를 그 노드에서 막습니다.

```bash
kubectl describe node node-1
kubectl describe pod big
kubectl top pod
kubectl taint nodes node-2 dedicated=gpu:NoSchedule
kubectl taint nodes node-2 dedicated=gpu:NoSchedule-
```

## 5. Service

파드 IP는 파드가 재생성될 때마다 바뀝니다. 그래서 클라이언트는 지금 어느 IP로 보내야 할지 알 수 없습니다.

Service는 라벨 셀렉터로 파드 묶음을 가리키는 고정된 이름과 가상 IP(ClusterIP)입니다. 뒤의 파드가 바뀌어도 이름과 IP는 그대로입니다. 컨트롤 플레인은 셀렉터에 맞는 Ready 파드 목록을 EndpointSlice로 계속 갱신하고, 각 노드의 kube-proxy는 이 목록으로 커널 규칙을 만들어 ClusterIP로 온 패킷을 실제 파드로 돌립니다.

### Service 생성과 EndpointSlice

Service는 selector와 포트로 정의합니다. 아래 예는 라벨 `app=web`인 파드의 8080 포트를 80 포트로 묶습니다. kube-apiserver는 Service를 저장하면서 서비스 대역에서 ClusterIP를 하나 할당합니다. 이 IP는 어떤 네트워크 장치에도 붙지 않은 가상 IP입니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 8080
```

EndpointSlice 컨트롤러는 셀렉터 `app=web`에 맞는 파드를 찾아, 파드 IP와 포트, Ready 여부를 EndpointSlice 오브젝트에 적습니다. 파드가 생기거나 사라지거나 Ready 상태가 바뀔 때마다 이 목록이 갱신됩니다. Service의 실체는 이 목록이라고 볼 수 있습니다.

```bash
kubectl get endpointslices -l kubernetes.io/service-name=web
```

### kube-proxy가 노드 규칙을 깔기

모든 노드의 kube-proxy는 Service와 EndpointSlice를 watch하고, 바뀔 때마다 노드 커널에 규칙을 다시 만듭니다. 기본 모드는 iptables이고, 대규모 클러스터에서는 IPVS를, 최신 버전에서는 nftables 모드도 쓸 수 있습니다. 규칙은 "목적지 10.96.0.20:80이면 엔드포인트 중 하나로 DNAT"입니다. 트래픽은 kube-proxy 프로세스를 거치지 않고 커널에서 바로 바뀝니다.

```bash
iptables -t nat -L KUBE-SERVICES -n | grep 10.96.0.20
```

![kubectl apply로 Service web을 저장하며 ClusterIP 10.96.0.20을 할당하면 0.01s에 EndpointSlice 컨트롤러가 watch로 새 Service를 감지하고, 0.02s에 셀렉터 app=web에 맞고 Ready인 web-1과 web-2를 찾아 0.03s에 EndpointSlice를 만들며, 0.04s에 Service web 뒤에 엔드포인트 2개가 연결되고, 0.05s에 worker-1의 kube-proxy가 watch로 변경을 받아 0.06s에 DNAT 규칙을 커널에 쓰는 흐름](images/18_service-endpoints.svg)

그림의 7번과 8번처럼 kube-proxy는 규칙을 쓰는 일만 합니다. 실제 패킷은 이 규칙을 따라 커널 안에서 목적지가 바뀝니다.

### CoreDNS와 요청 분산

CoreDNS도 API 서버를 watch해 Service마다 DNS 레코드를 만듭니다. 전체 이름은 `web.default.svc.cluster.local`입니다. 파드의 `/etc/resolv.conf`에는 검색 도메인이 들어 있어서, 같은 네임스페이스라면 `web`만 써도 됩니다.

```bash
kubectl exec frontend -- nslookup web
```

frontend는 10.96.0.20:80으로 보냅니다. 노드 커널의 규칙이 연결마다 엔드포인트 하나를 골라 목적지를 바꿉니다. iptables 모드는 엔드포인트를 확률로 고르며, 분산은 요청 단위가 아니라 TCP 연결 단위입니다.

![frontend가 1.00s에 CoreDNS에 web.default.svc.cluster.local의 A 레코드를 물어 1.01s에 ClusterIP 10.96.0.20을 받고, 2.00s에 그 주소로 첫 연결을 열면 iptables 규칙이 목적지를 web-1의 10.244.1.5:8080으로 바꾸고, 2.50s의 다음 연결은 web-2의 10.244.1.6으로 바꾸는 흐름](images/19_dns-and-dnat.svg)

2번에서 CoreDNS가 돌려주는 것은 파드 IP가 아니라 Service의 ClusterIP입니다. 그리고 분산이 연결 단위이기 때문에, 연결을 오래 유지하는 HTTP/2나 gRPC는 한 파드에 몰릴 수 있습니다.

### 파드가 바뀌어도 IP는 하나

web-2가 죽으면 EndpointSlice에서 빠지고, 새로 뜬 web-3이 Ready가 되면 들어갑니다. kube-proxy는 그때마다 규칙을 고칩니다. frontend는 아무것도 바꾸지 않고 계속 `web`, 곧 10.96.0.20으로 보냅니다.

![10.0s에 web-2가 종료되면 10.1s에 컨트롤러가 EndpointSlice에서 10.244.1.6을 빼고, 14.0s에 대신 만들어진 web-3이 10.244.1.7로 Ready가 되면 14.1s에 엔드포인트에 넣으며, 14.2s에 kube-proxy가 DNAT 대상을 .5와 .7로 다시 쓰고, 15.0s에 frontend가 같은 ClusterIP로 보낸 요청이 web-3에 닿는 흐름](images/20_pod-replaced-same-ip.svg)

내용을 정리하면 다음과 같습니다.

- Service는 셀렉터로 파드를 묶고, 바뀌지 않는 이름과 ClusterIP를 줍니다.
- EndpointSlice 컨트롤러가 셀렉터에 맞는 Ready 파드 목록을 계속 갱신합니다.
- ClusterIP는 가상 IP입니다. kube-proxy가 노드마다 iptables/IPVS 규칙을 깔아 파드 IP로 DNAT합니다.
- CoreDNS가 `<서비스>.<네임스페이스>.svc.cluster.local`을 ClusterIP로 해석합니다.

```bash
kubectl expose deployment web --port 80 --target-port 8080
kubectl get svc web
kubectl get endpointslices -l kubernetes.io/service-name=web
kubectl exec frontend -- nslookup web
```

## 6. Ingress

Service마다 LoadBalancer를 하나씩 만들면 외부 IP와 비용이 서비스 수만큼 늘어납니다. TLS 인증서도 서비스마다 따로 관리해야 합니다.

Ingress는 "이 호스트와 경로는 이 Service로"라는 L7 라우팅 규칙입니다. 진입점 하나로 여러 Service를 나눠 받습니다. 다만 규칙만으로는 아무 일도 일어나지 않습니다. ingress-nginx 같은 Ingress 컨트롤러가 규칙을 읽어 자기 프록시 설정으로 바꾸고, TLS 종료까지 맡습니다. 같은 역할을 더 풍부하게 표현하는 후속 API로 Gateway API가 있습니다.

![Service마다 LoadBalancer를 만들면 LB와 외부 IP, 인증서가 서비스 수만큼 늘어나고, Ingress를 두면 로드밸런서 하나 뒤의 Ingress 컨트롤러가 호스트·경로 규칙과 TLS 종료를 맡아 / 경로는 Service web으로, /api 경로는 Service api로 나눠 보내는 비교](images/21_lb-vs-ingress.svg)

### Ingress 규칙 등록

Ingress 오브젝트에는 호스트와 경로별로 어느 Service의 어느 포트로 보낼지 적고, `ingressClassName`으로 어떤 컨트롤러가 처리할지 정합니다. 컨트롤러는 Ingress, Service, EndpointSlice, Secret을 watch하고, 바뀔 때마다 nginx 설정을 다시 만듭니다.

```yaml
spec:
  ingressClassName: nginx
  tls:
  - hosts: [shop.example.com]
    secretName: shop-tls
  rules:
  - host: shop.example.com
    http:
      paths:
      - path: /api
        pathType: Prefix
        backend:
          service: { name: api, port: { number: 80 } }
      - path: /
        pathType: Prefix
        backend:
          service: { name: web, port: { number: 80 } }
```

![kubectl apply로 Ingress shop이 API 서버에 저장되면 0.01s에 ingressClassName이 nginx라 ingress-nginx 컨트롤러가 이 Ingress를 맡고, 0.02s에 규칙이 가리키는 Service api의 EndpointSlice에서 파드 IP를 읽어, 0.05s에 nginx 설정을 만들어 reload하는 흐름](images/22_ingress-config.svg)

### 외부에서 컨트롤러까지, 그리고 TLS 종료

컨트롤러 파드는 보통 `type: LoadBalancer` Service로 노출됩니다. 클라우드 로드밸런서가 노드의 NodePort를 거쳐 컨트롤러 파드로 연결을 넘깁니다. NodePort는 모든 노드의 30000–32767 포트를 여는 방식이고, LoadBalancer는 그 앞에 외부 로드밸런서를 붙입니다. 둘 다 L4라 호스트나 경로를 보지 못합니다. Ingress는 이 진입점 하나 뒤에서 HTTP 요청을 읽고 여러 Service로 나눕니다.

```bash
kubectl get svc -n ingress-nginx ingress-nginx-controller
```

tls 항목의 secretName은 `type: kubernetes.io/tls` Secret을 가리키고, 이 Secret에는 `tls.crt`와 `tls.key`가 들어 있습니다. 로드밸런서는 L4라 암호화를 풀지 않습니다. 컨트롤러가 SNI로 호스트를 보고 맞는 인증서로 핸드셰이크합니다. 여기서 TLS가 끝나므로, 컨트롤러 뒤의 파드들은 평문 HTTP만 다루면 됩니다.

```bash
kubectl create secret tls shop-tls --cert=tls.crt --key=tls.key
```

![1.00s에 브라우저가 shop.example.com의 외부 IP 443으로 연결하면 1.01s에 L4 로드밸런서가 노드의 NodePort를 거쳐 ingress-nginx로 넘기고, 1.02s에 컨트롤러가 Secret shop-tls의 인증서와 키를 읽어 둔 상태에서 브라우저가 SNI에 shop.example.com을 담은 ClientHello를 보내며, 1.03s에 컨트롤러가 shop-tls 인증서로 응답해 1.05s에 TLS를 종료하는 흐름](images/23_ingress-tls.svg)

### 경로 규칙에 따라 보내기

컨트롤러는 Host 헤더와 경로를 규칙과 비교합니다. `/api/orders`는 `/api` Prefix 규칙에 맞습니다. 규칙은 Service를 가리키지만, ingress-nginx는 기본적으로 ClusterIP를 거치지 않고 EndpointSlice의 파드 IP로 바로 보냅니다.

`/api`에 맞지 않는 요청은 `/` 규칙으로 갑니다. 여러 규칙이 맞으면 가장 긴 경로가 이깁니다. 응답은 컨트롤러에서 다시 TLS로 암호화되어 브라우저로 갑니다.

![2.00s에 브라우저의 GET /api/orders가 로드밸런서를 거쳐 TLS 레코드 그대로 컨트롤러에 닿고, 2.01s에 복호화된 요청이 /api 규칙에 맞아 api 파드 10.244.3.4로 평문 HTTP가 가서 2.05s에 200이 돌아오며, 3.00s의 GET /는 / 규칙에 맞아 3.01s에 web 파드로 가고 3.04s에 200 HTML이 돌아와 3.05s에 컨트롤러가 TLS로 암호화해 브라우저에 돌려주는 흐름](images/24_ingress-routing.svg)

Prefix는 경로 요소 단위로 비교합니다. 그래서 `/api`는 `/api/orders`에 맞지만 `/apis`에는 맞지 않습니다. 세 경로를 규칙과 비교하면 아래와 같습니다.

![/api/orders는 /api와 / 규칙에 모두 맞지만 더 긴 /api가 이겨 Service api로 가고, /apis는 경로 요소가 달라 /api에 맞지 않아 / 규칙으로 Service web에 가며, /는 Service web으로 가는 비교](images/25_path-match.svg)

내용을 정리하면 다음과 같습니다.

- Ingress는 호스트·경로별로 Service를 고르는 L7 규칙이고, Ingress 컨트롤러가 있어야 동작합니다.
- 외부 진입은 컨트롤러 앞의 LoadBalancer나 NodePort 하나로 모입니다.
- TLS는 `kubernetes.io/tls` Secret의 인증서로 컨트롤러에서 종료됩니다.
- ingress-nginx는 규칙이 가리키는 Service의 엔드포인트로 파드에 바로 보냅니다.
- 후속 API로 Gateway API가 있습니다.

```bash
kubectl apply -f ingress.yaml
kubectl get ingress shop
kubectl describe ingress shop
kubectl create secret tls shop-tls --cert=tls.crt --key=tls.key
```

## 7. ConfigMap과 Secret

설정값을 이미지에 넣으면 환경마다 이미지를 따로 빌드해야 합니다. 비밀번호도 이미지와 저장소에 그대로 남습니다.

ConfigMap과 Secret은 설정을 API 오브젝트로 따로 저장합니다. 그래서 같은 이미지에 환경마다 다른 값을 넣을 수 있습니다. 값은 환경 변수나 볼륨 파일로 들어가는데, 두 방식은 값이 바뀌었을 때 반영되는 방식이 다릅니다. 또한 Secret은 이름과 달리 기본으로는 base64 인코딩일 뿐이라, etcd 암호화와 RBAC를 따로 걸어야 비밀로 지켜집니다.

### ConfigMap과 Secret 생성

ConfigMap은 키-값 설정을, Secret은 비밀번호나 토큰을 담습니다. 둘 다 API 서버를 거쳐 etcd에 저장됩니다. Secret의 data 필드 값은 base64로 인코딩되는데, 이는 바이너리를 담기 위한 인코딩이지 암호화가 아닙니다.

```bash
kubectl create configmap app-config --from-literal=LOG_LEVEL=info
kubectl create secret generic db-secret --from-literal=DB_PASSWORD=s3cret
```

### 환경 변수와 볼륨 파일로 넣기

파드 스펙의 `env.valueFrom`이나 `envFrom`으로 ConfigMap과 Secret의 키를 환경 변수로 넣습니다. kubelet은 컨테이너를 시작하기 직전에 값을 읽어 환경 변수로 넘기며, 시작한 뒤에는 바뀌지 않습니다.

```yaml
env:
- name: LOG_LEVEL
  valueFrom:
    configMapKeyRef: { name: app-config, key: LOG_LEVEL }
- name: DB_PASSWORD
  valueFrom:
    secretKeyRef: { name: db-secret, key: DB_PASSWORD }
```

ConfigMap이나 Secret을 볼륨으로 마운트하면 키 하나가 파일 하나가 됩니다. Secret 볼륨은 디스크가 아니라 메모리(tmpfs)에 쓰입니다. 파일은 숨은 디렉터리를 가리키는 심볼릭 링크로 만들어지는데, 갱신할 때 링크를 한 번에 바꿔서 반쯤 쓰인 파일을 읽지 않게 하려는 것입니다.

```yaml
volumes:
- name: config
  configMap: { name: app-config }
containers:
- volumeMounts:
  - name: config
    mountPath: /etc/config
```

![API 서버가 ConfigMap app-config와 Secret db-secret을 base64 그대로 etcd에 저장하고, 1.00s에 worker-1의 kubelet이 파드 app 배정을 받아 1.01s에 두 값을 가져오면 API 서버가 Secret은 base64를 풀어 넘기며, 1.20s에 kubelet이 두 값을 환경 변수로 넣어 컨테이너를 시작하고, 1.30s에 ConfigMap 키를 파일로 써서 1.35s에 /etc/config에 마운트하는 흐름](images/26_config-inject.svg)

실제로는 볼륨도 env와 같은 파드 시작 과정에서, 컨테이너가 뜨기 전에 마운트됩니다. 그림에서는 두 방식을 구분해 보기 위해 7번과 8번으로 따로 떼어 두었습니다.

### ConfigMap을 고치면 파일만 바뀐다

ConfigMap을 고치면 kubelet이 주기적인 동기화 때 볼륨 파일을 새 값으로 바꿉니다. 반영까지 보통 1분 안팎이 걸립니다. 환경 변수는 프로세스 시작 때 복사된 값이라 그대로이고, 앱도 파일을 다시 읽어야 새 값을 씁니다. 그리고 subPath로 마운트한 파일은 ConfigMap을 고쳐도 갱신되지 않는다는 점에 주의해야 합니다.

```bash
kubectl edit configmap app-config
```

환경 변수를 새 값으로 바꾸려면 컨테이너를 새로 시작해야 합니다. Deployment라면 `kubectl rollout restart`가 파드를 차례로 새로 만듭니다. rollout restart는 파드 템플릿에 재시작 시각 어노테이션(restartedAt)을 넣고, 템플릿이 바뀌었으니 3절의 롤링 업데이트가 일어납니다.

```bash
kubectl rollout restart deployment/app
```

![10초에 ConfigMap 값을 info에서 debug로 바꾸면 볼륨 파일은 55초 주기 동기화 때 debug로 바뀌지만 기존 컨테이너의 환경 변수는 info 그대로이고, 60초 rollout restart로 기존 파드가 교체되어 62초에 시작한 새 파드만 debug를 환경 변수로 받는 타임라인](images/27_env-vs-volume.svg)

### Secret은 암호화가 아니다

base64는 누구나 되돌릴 수 있습니다. get secret 권한이 있거나 etcd 백업을 손에 넣으면 값을 그대로 읽습니다.

```bash
kubectl get secret db-secret -o jsonpath='{.data.DB_PASSWORD}' | base64 -d
# s3cret
```

API 서버에 EncryptionConfiguration을 주면(`--encryption-provider-config`) etcd에 쓰기 전에 aescbc, aesgcm, KMS 같은 프로바이더로 암호화합니다. 이미 있던 Secret은 다시 써야 암호화됩니다. 또한 RBAC로 secrets의 get, list, watch를 꼭 필요한 주체에만 줍니다. 네임스페이스에 파드를 만들 수 있으면 그 안의 Secret을 마운트해 읽을 수 있다는 점도 기억해야 합니다.

![기본 설정에서는 Secret이 etcd에 base64 문자열 그대로 남아 get secret 권한이나 etcd 백업만 있으면 base64 -d로 s3cret이 읽히고, API 서버에 EncryptionConfiguration을 주면 aescbc 같은 프로바이더로 암호화해 k8s:enc:aescbc 바이트로 저장되며 RBAC로 secrets 접근을 좁히는 비교](images/28_secret-encryption.svg)

Secret을 지키는 것은 base64가 아니라 etcd 암호화와 RBAC입니다.

내용을 정리하면 다음과 같습니다.

- ConfigMap은 설정을, Secret은 비밀값을 이미지 밖 API 오브젝트로 둡니다.
- env는 컨테이너 시작 때 고정됩니다. 바꾸려면 `kubectl rollout restart`로 파드를 새로 만듭니다.
- 볼륨 마운트는 kubelet 동기화로 파일이 갱신됩니다. subPath 마운트는 예외입니다.
- Secret은 base64 인코딩일 뿐입니다. etcd 암호화와 RBAC로 지켜야 합니다.

```bash
kubectl create configmap app-config --from-literal=LOG_LEVEL=info
kubectl create secret generic db-secret --from-literal=DB_PASSWORD=s3cret
kubectl rollout restart deployment/app
kubectl get secret db-secret -o yaml
```

## 8. PV와 PVC

파드가 재생성되면 컨테이너 안에 쓴 데이터는 사라집니다. 그렇다고 디스크를 직접 지정하면 매니페스트가 특정 클라우드와 인프라에 묶입니다.

그래서 쿠버네티스는 저장소를 "쓰는 쪽"과 "제공하는 쪽"으로 나눴습니다. 앱은 PVC로 용량과 접근 방식만 요청하고, 실제 디스크는 PV가 나타냅니다. StorageClass를 두면 관리자가 PV를 미리 만들어 둘 필요가 없습니다. PVC가 생기면 CSI 드라이버가 디스크를 동적으로 만들고 PV를 붙여 줍니다.

### PVC 생성과 파드 배정

PVC(PersistentVolumeClaim)는 "10Gi, ReadWriteOnce 디스크가 필요하다"는 요청이고, 어떤 디스크인지는 storageClassName이 정합니다. StorageClass의 volumeBindingMode가 WaitForFirstConsumer면, 이 PVC를 쓰는 파드가 노드에 배정될 때까지 디스크를 만들지 않습니다. 디스크가 어느 존에 생길지를 파드가 갈 노드에 맞추기 위해서이며, 그동안 PVC는 `Pending`으로 남습니다.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: standard
  resources:
    requests:
      storage: 10Gi
```

replicas 1인 Deployment가 `claimName: data`를 쓰는 파드를 만듭니다. 스케줄러는 CPU·메모리뿐 아니라 볼륨 제약까지 따져 노드를 고르고, 고른 노드는 PVC에 selected-node 어노테이션으로 남깁니다.

```yaml
volumes:
- name: data
  persistentVolumeClaim:
    claimName: data
```

### 동적 프로비저닝과 바인딩

CSI 프로비저너는 StorageClass의 provisioner와 parameters대로 실제 디스크를 만들고, 디스크는 worker-1과 같은 존에 생깁니다. 디스크가 생기면 그것을 나타내는 PV 오브젝트를 만들고, PV 컨트롤러가 PV와 PVC를 1:1로 묶어 둘 다 `Bound`가 됩니다. 한 번 묶인 PV는 다른 PVC가 가져갈 수 없습니다.

![kubectl이 10Gi RWO PVC data를 만들면 CSI 프로비저너가 감지하지만 배정된 노드가 없어 기다리고, T+5s에 db Deployment를 만들어 T+5.2s에 스케줄러가 볼륨 제약까지 따져 파드를 worker-1에 배정하며 selected-node를 남기면, T+5.3s에 프로비저너가 이를 보고 T+5.5s에 같은 존에 CreateVolume을 요청해 T+12s에 vol-1이 만들어지고, PV를 만들어 PV 컨트롤러가 PVC와 1:1로 Bound하는 흐름](images/29_pvc-provision.svg)

그림의 2번에서 프로비저너는 이미 PVC를 봤지만 6번이 올 때까지 움직이지 않습니다. WaitForFirstConsumer가 만드는 대기입니다.

### 디스크 연결과 마운트

먼저 디스크를 노드에 붙입니다(attach). attach-detach 컨트롤러와 CSI 드라이버가 이 일을 합니다. 그다음 kubelet이 CSI 노드 플러그인으로 디스크를 포맷·마운트하고, 컨테이너의 `/data`에 연결합니다. 파드가 `/data`에 쓰는 내용은 컨테이너가 아니라 디스크에 저장됩니다.

파드가 지워지면 ReplicaSet이 같은 템플릿으로 새 파드를 만들고, 새 파드도 같은 PVC data를 씁니다. PV에는 디스크가 있는 존이 nodeAffinity로 적혀 있어서, 새 파드는 디스크를 붙일 수 있는 노드로 갑니다.

![T+13s에 디스크 vol-1을 worker-1에 붙이고 T+20s에 kubelet이 CSI 노드 플러그인으로 포맷·마운트해 T+21s에 db 파드의 /data에 연결되며, T+30s에 파드가 /data/orders.db에 쓰고, T+5m에 파드가 지워져 마운트가 해제되어도 ReplicaSet이 만든 새 파드가 같은 노드에 배정되어 같은 디스크를 /data에 다시 마운트하고 orders.db를 그대로 읽는 흐름](images/30_attach-mount-persist.svg)

여기서 ReadWriteOnce는 한 번에 노드 하나만 읽기·쓰기로 마운트할 수 있다는 뜻입니다. 파드 하나가 아니라 노드 하나입니다.

### reclaimPolicy

PVC를 지우면 PV는 `Released` 상태가 되고, 그다음은 PV의 persistentVolumeReclaimPolicy가 정합니다. 동적 프로비저닝의 기본값 Delete는 PV와 실제 디스크까지 지웁니다. Retain은 PV와 디스크를 남겨 두고, 관리자가 직접 정리합니다. 파드가 쓰고 있는 PVC는 보호 finalizer 때문에 바로 지워지지 않고, 파드가 사라진 뒤에 지워집니다.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: standard
provisioner: ebs.csi.aws.com
reclaimPolicy: Delete
volumeBindingMode: WaitForFirstConsumer
```

![Deployment를 지운 뒤 PVC data를 지우면 PV가 Released가 되고, reclaimPolicy가 Delete면 프로비저너가 DeleteVolume으로 실제 디스크를 지운 뒤 PV 오브젝트도 지우며, Retain이면 PV와 디스크가 남아 관리자가 직접 정리하는 비교](images/31_reclaim-policy.svg)

Delete면 PVC 삭제가 곧 디스크 삭제입니다. 중요한 데이터는 `reclaimPolicy: Retain`인 StorageClass를 쓰거나 백업을 둡니다.

내용을 정리하면 다음과 같습니다.

- PVC는 용량과 접근 방식의 요청이고, PV는 실제 디스크를 나타내는 오브젝트입니다. 둘은 1:1로 묶입니다.
- StorageClass가 있으면 CSI 드라이버가 디스크와 PV를 동적으로 만듭니다. WaitForFirstConsumer는 파드 배정 뒤로 미룹니다.
- 데이터는 디스크에 있으므로 파드가 다시 만들어져도 남습니다.
- reclaimPolicy Delete는 PVC 삭제 시 디스크까지 지우고, Retain은 남깁니다.

```bash
kubectl get storageclass
kubectl get pvc,pv
kubectl describe pvc data
kubectl delete pvc data
```

## 9. 프로브

프로세스가 떠 있다고 앱이 요청을 받을 수 있는 것은 아닙니다. 프로브가 없으면 초기화 중이거나 교착 상태인 파드에도 트래픽이 가고, 아무도 재시작하지 않습니다.

쿠버네티스는 컨테이너 프로세스가 살아 있는지만 보고는 앱 상태를 알 수 없기 때문에, 앱에 직접 물어보는 프로브를 두었습니다. 질문은 셋으로 나뉩니다. 다 떴는가(startup), 지금 요청을 받을 수 있는가(readiness), 살아 있는가(liveness). 답에 따라 대응이 다릅니다.

![startupProbe는 다 떴는가를 묻고 허용 시간 안에 못 뜨면 재시작하며 성공 전에는 나머지 두 프로브를 멈추고, readinessProbe는 요청을 받을 수 있는가를 물어 실패하면 Ready=False로 엔드포인트에서만 빼고 재시작하지 않으며, livenessProbe는 살아 있는가를 물어 실패하면 컨테이너를 kill하고 같은 파드 안에서 재시작하고 반복되면 CrashLoopBackOff가 되는 비교](images/32_probe-compare.svg)

### startupProbe와 readiness 성공

프로브는 각 노드의 kubelet이 실행합니다. HTTP GET, TCP 연결, gRPC, 명령 실행 중 하나로 검사합니다. startupProbe가 있으면 성공할 때까지 liveness와 readiness 프로브를 멈춥니다. 시작이 느린 앱이 liveness에 걸려 죽지 않게 하려는 것입니다. failureThreshold × periodSeconds가 허용하는 최대 시작 시간이고, 그 안에 성공하지 못하면 컨테이너를 재시작합니다.

```yaml
startupProbe:
  httpGet: { path: /healthz, port: 8080 }
  periodSeconds: 10
  failureThreshold: 30   # 최대 300초
```

readinessProbe는 "지금 요청을 받을 수 있는가"를 묻습니다. 성공하면 kubelet이 파드의 Ready 조건을 True로 보고합니다. EndpointSlice 컨트롤러는 파드 상태를 보고 Service의 엔드포인트 목록을 갱신하며, Ready인 파드만 트래픽을 받습니다.

```yaml
readinessProbe:
  httpGet: { path: /ready, port: 8080 }
  periodSeconds: 5
```

![kubelet이 web-a에 startupProbe GET /healthz를 보내 503이 오면 failureThreshold 30회까지 기다리며 10초 간격으로 다시 검사하다 T+40.1s에 200이 오면 startup을 멈추고, T+45s에 readinessProbe GET /ready가 200을 받아 kubelet이 Ready=True를 갱신하면 EndpointSlice 컨트롤러가 파드 변화를 감지해 web-a를 Service web의 ready 엔드포인트로 추가하는 흐름](images/33_probe-startup-ready.svg)

그림의 4번과 5번 사이에서 startup이 끝나야 readiness 검사가 시작됩니다. web-a가 트래픽을 받기 시작하는 것은 9번입니다.

### readiness 실패와 liveness 실패

readiness가 failureThreshold(기본 3)번 연속 실패하면 Ready가 False가 됩니다. 엔드포인트에서 ready가 false로 바뀌어 Service 트래픽이 더 가지 않지만, 컨테이너는 재시작하지 않습니다. 검사는 계속되며, 다시 성공하면 엔드포인트로 자동 복귀합니다. readiness는 트래픽만 끊고, 재시작은 liveness의 일입니다.

livenessProbe는 "살아 있는가"를 묻고, 교착 상태처럼 스스로 회복하지 못하는 상황을 잡습니다. failureThreshold(기본 3)번 연속 실패하면 kubelet이 컨테이너를 죽이고 restartPolicy에 따라 다시 띄웁니다. 기본 periodSeconds는 10초입니다. 재시작이 반복되면 kubelet은 대기 시간을 늘려 가며(최대 5분) 다시 띄우는데, 이것이 CrashLoopBackOff입니다.

```yaml
livenessProbe:
  httpGet: { path: /healthz, port: 8080 }
  periodSeconds: 10
  timeoutSeconds: 1
  failureThreshold: 3
```

![T+60s에 web-b의 readinessProbe가 DB 연결이 끊겨 T+70s까지 연속 3번 503이면 kubelet이 Ready=False로 바꾸고 web-b 엔드포인트가 not ready가 되어 트래픽에서 빠지며, T+90s에 web-a의 livenessProbe가 교착 상태로 timeoutSeconds 1초 안에 응답하지 못하고 T+111s에 세 번 연속 실패하자 kubelet이 SIGTERM으로 종료한 뒤 T+113s에 같은 파드 안에서 다시 띄우고, T+160s에 startup과 readiness를 다시 통과해 Ready=True로 돌아오는 흐름](images/34_probe-failures.svg)

9번에서 다시 뜬 컨테이너는 파드 IP와 이름이 그대로입니다. 다만 10번처럼 startup과 readiness를 다시 통과한 뒤에야 Ready로 돌아옵니다. 그리고 liveness에 DB 같은 외부 의존성 검사를 넣지 않아야 합니다. 외부 장애 때 모든 파드가 함께 재시작되기 때문입니다.

내용을 정리하면 다음과 같습니다.

- 프로브는 kubelet이 실행하고, startup, readiness, liveness 세 종류가 있습니다.
- startupProbe가 성공하기 전에는 나머지 프로브가 돌지 않습니다. 느린 시작을 보호합니다.
- readiness 실패는 엔드포인트에서 빼서 트래픽만 끊습니다. 재시작하지 않습니다.
- liveness 실패는 kubelet이 컨테이너를 재시작합니다. 반복되면 CrashLoopBackOff가 됩니다.

```bash
kubectl describe pod web-a
kubectl get pods -w
kubectl get endpointslices -l kubernetes.io/service-name=web
```

## 10. HPA

레플리카 수를 고정하면 트래픽이 몰릴 때는 느려지고, 한가할 때는 자원이 남습니다. 사람이 지켜보며 조절하기에는 너무 자주 바뀝니다.

HorizontalPodAutoscaler(HPA)는 관측한 메트릭과 목표값을 비교해 Deployment의 replicas를 자동으로 바꾸는 컨트롤러입니다. CPU 사용률은 파드의 resource requests 대비 비율로 계산합니다. 그래서 requests가 없으면 CPU 기준 자동 확장이 동작하지 않습니다.

### HPA 만들기와 메트릭 수집

HPA는 대상(Deployment web), 메트릭과 목표값(CPU 평균 사용률 50%), 범위(minReplicas 2, maxReplicas 5)를 가집니다. 사용률은 파드의 requests 대비 비율이라, CPU requests가 200m인 web 파드가 100m을 쓰면 50%입니다. HPA 컨트롤러는 kube-controller-manager 안에서 돌며 기본 15초마다 모든 HPA를 다시 계산합니다.

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: web }
  minReplicas: 2
  maxReplicas: 5
  metrics:
  - type: Resource
    resource:
      name: cpu
      target: { type: Utilization, averageUtilization: 50 }
```

kubelet은 내장된 cAdvisor로 컨테이너별 CPU·메모리 사용량을 집계합니다. metrics-server는 기본 15초마다 각 노드 kubelet의 `/metrics/resource`에서 이 값을 가져와 메모리에 들고 있습니다. metrics-server는 apiserver의 aggregation layer에 Metrics API(metrics.k8s.io)로 등록되며, `kubectl top`도 이 API를 읽습니다.

```bash
kubectl top pods -l app=web
```

![HPA 컨트롤러가 새 HPA web을 감지해 T+0.1s에 scale 서브리소스로 현재 레플리카 2를 읽고, T+60s에 트래픽이 늘어 두 파드의 CPU 사용률이 90%가 되자 T+62s에 metrics-server가 kubelet의 /metrics/resource에서 파드별 CPU 180m을 가져오는 흐름](images/35_hpa-metrics.svg)

### 계산과 확장

HPA는 필요한 레플리카 수를 ceil(현재 레플리카 × 현재 사용률 ÷ 목표 사용률)로 계산합니다. 결과는 minReplicas와 maxReplicas 사이로 맞추고, 계산값이 현재와 거의 같으면(기본 허용 오차 10%) 바꾸지 않습니다. 이 예에서는 ceil(2 × 90 ÷ 50) = ceil(3.6) = 4입니다.

HPA는 Deployment의 scale 서브리소스만 바꿉니다. 파드를 만드는 일은 Deployment와 ReplicaSet, 스케줄러가 합니다.

![T+75s에 HPA 컨트롤러가 15초 주기 루프에서 Metrics API로 web 파드의 CPU를 조회하면 API 서버가 aggregation layer로 metrics-server에 넘겨 평균 90%가 돌아오고, ceil(2×90/50)=4를 계산해 scale 서브리소스를 4로 바꾸면 T+80s에 ReplicaSet이 파드 2개를 더 만들고 스케줄러와 kubelet이 띄우는 흐름](images/36_hpa-scale-up.svg)

### 유지와 축소

새 파드가 Ready가 되면 Service가 요청을 4개 파드에 나누고, 파드당 사용률이 내려갑니다. 다시 계산해도 레플리카 수가 그대로면 HPA는 아무것도 바꾸지 않습니다.

부하가 줄어도 바로 줄이지 않습니다. 축소는 기본 300초 안정화 창 동안 나온 권고값 중 가장 큰 값을 따릅니다. 잠깐 줄었다가 다시 느는 트래픽에 파드가 들쭉날쭉 늘고 줄지 않게 하려는 것이며, 확장에는 기본 안정화 창이 없습니다. 계산값이 minReplicas보다 작으면 minReplicas로 올려 잡습니다.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300
```

![CPU 사용률이 90%로 오르자 T+75s에 ceil(2×90/50)=4로 확장하고, 40%로 내려간 T+135s에는 ceil(4×40/50)=4라 그대로 두며, 10%로 떨어진 T+10m에는 계산값 1을 minReplicas 2로 올려 잡지만 안정화 창 300초 동안 최근 권고값 중 가장 큰 4를 유지하다, 5분 동안 권고값이 2로 유지된 T+15m에 2로 줄여 ReplicaSet이 파드 2개를 종료하는 타임라인](images/37_hpa-timeline.svg)

CPU 기준 HPA를 쓰려면 컨테이너에 `resources.requests.cpu`가 있어야 합니다. 없으면 사용률을 계산하지 못합니다.

내용을 정리하면 다음과 같습니다.

- metrics-server가 kubelet에서 CPU·메모리 사용량을 모아 Metrics API로 제공합니다.
- HPA 컨트롤러는 15초마다 ceil(현재 레플리카 × 현재 사용률 ÷ 목표)로 레플리카 수를 계산합니다.
- CPU 사용률은 requests 대비 비율이라 requests가 반드시 있어야 합니다.
- HPA는 scale 서브리소스만 바꾸고, 축소는 기본 300초 안정화 창을 거칩니다.

```bash
kubectl get hpa web --watch
kubectl describe hpa web
kubectl top pods -l app=web
```

## 마무리

오늘은 쿠버네티스가 왜 필요한지부터 apply가 파드가 되는 과정, Deployment와 자가 치유, 롤링 업데이트와 롤백, 스케줄링과 리소스, Service, Ingress, ConfigMap과 Secret, PV와 PVC, 프로브, HPA까지 컴포넌트 사이에 무엇이 오가는지 정리하였습니다. 기능마다 이름은 달라도 결국 누군가 API 서버에 원하는 상태를 쓰고, 그것을 watch하는 컨트롤러가 실제 상태를 맞춰 가는 같은 구조가 반복된다는 점을 순서대로 따라가 볼 수 있었습니다. 다음 글에서는 Nginx의 흐름을 정리하려고 합니다.
