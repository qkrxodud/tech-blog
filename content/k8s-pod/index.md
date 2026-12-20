---
title: "파드: 가장 작은 실행 단위와 생명주기"
tags: ["Kubernetes", "Pod", "파드 생명주기", "restartPolicy", "사이드카 컨테이너"]
summary: "쿠버네티스 공식 문서를 따라 파드가 무엇이고 워크로드 리소스와 어떻게 이어지는지, 그리고 phase, 컨테이너 상태, 재시작 정책, condition, 종료로 이어지는 파드의 생명주기를 정리합니다."
---

이전에 [kubectl apply에서 파드가 뜨기까지: 선언형과 조정 루프](../k8s-apply-to-pod/)에 대해 작성하였습니다. 그 글에서는 오브젝트의 spec과 status, 컨트롤러의 조정 루프와 함께 kubectl apply로 파드가 뜨는 과정을 정리했는데, 이번 글에서는 쿠버네티스 공식 문서의 [Pods](https://kubernetes.io/docs/concepts/workloads/pods/)와 [Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) 페이지를 읽으며 파드가 무엇이고 어떤 생명주기를 거치는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 파드의 정의와 두 가지 사용 방식
- 워크로드 리소스, 파드 템플릿, 파드를 직접 고칠 때의 제약
- 파드 안의 저장소·네트워크 공유, 여러 컨테이너를 담는 파드와 정적 파드
- 파드의 수명, phase, 컨테이너 상태
- 컨테이너 재시작 정책과 CrashLoopBackOff
- 파드 condition과 파드 종료

## 파드는 무엇인가

파드는 쿠버네티스에서 만들고 관리할 수 있는 가장 작은 배포 단위입니다. 이름은 고래 떼(pod of whales)나 완두콩 꼬투리(pea pod)에서 왔습니다. 하나 이상의 컨테이너와 그 컨테이너들이 함께 쓰는 저장소·네트워크 자원, 그리고 컨테이너를 어떻게 실행할지에 대한 명세를 묶은 것입니다. 파드의 내용물은 항상 같은 곳에 놓이고(co-located) 함께 스케줄링되며(co-scheduled), 공유된 컨텍스트 안에서 실행됩니다.

공식 문서는 파드를 비교적 강하게 결합된 애플리케이션 컨테이너를 담는 애플리케이션별 "논리 호스트"라고 설명합니다. 공유 컨텍스트는 리눅스 네임스페이스, cgroup처럼 컨테이너를 격리하는 것과 같은 요소들이라, 파드는 네임스페이스와 파일시스템 볼륨을 공유하는 컨테이너 묶음과 비슷합니다. 파드에는 애플리케이션 컨테이너 말고도 파드가 시작될 때 실행되는 init 컨테이너를 둘 수 있고, 실행 중인 파드를 디버깅하려고 임시(ephemeral) 컨테이너를 주입할 수도 있습니다.

![파드](images/01_pod-shared-context.svg)

그림은 공식 문서가 예로 드는 파드입니다. 공유 볼륨의 파일을 서비스하는 웹 서버 컨테이너와, 원격 소스에서 그 파일을 받아 갱신하는 사이드카 컨테이너가 들어 있습니다. 두 컨테이너는 emptyDir 볼륨을 함께 쓰고, 파드의 IP와 포트 공간도 함께 씁니다.

파드는 클러스터에서 크게 두 가지 방식으로 쓰입니다.

- 컨테이너 하나를 실행하는 파드: 가장 흔한 방식입니다. 파드는 컨테이너 하나를 감싼 래퍼이고, 쿠버네티스는 컨테이너 대신 파드를 관리합니다.
- 함께 동작해야 하는 여러 컨테이너를 실행하는 파드: 자원을 공유해야 하는 컨테이너들을 한 단위로 묶습니다. 비교적 고급 방식이라 정말 강하게 결합된 경우에만 씁니다.

복제(장애 대비나 처리량 확보)를 위해 여러 컨테이너를 실행할 필요는 없습니다. 복제본이 여러 개 필요하면 워크로드 리소스를 씁니다.

## 파드는 보통 워크로드 리소스로 만든다

공식 문서의 첫 예시는 `nginx:1.14.2` 이미지를 실행하는 컨테이너 하나로 된 파드입니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: nginx
spec:
  containers:
  - name: nginx
    image: nginx:1.14.2
    ports:
    - containerPort: 80
```

이 파드는 아래 명령으로 만듭니다.

```bash
kubectl apply -f https://k8s.io/examples/pods/simple-pod.yaml
```

다만 파드는 싱글톤이라도 직접 만드는 일이 드뭅니다. 파드는 비교적 일시적이고 쓰고 버리는(disposable) 엔티티로 설계되었기 때문입니다. 만들어진 파드는 노드 하나에 스케줄링되어, 실행이 끝나거나, 삭제되거나, 자원 부족으로 축출(evict)되거나, 노드가 장애를 일으킬 때까지 그 노드에 남습니다. 파드 안의 컨테이너를 재시작하는 것과 파드를 재시작하는 것은 다릅니다. 파드는 프로세스가 아니라 컨테이너를 실행하는 환경이고, 삭제될 때까지 유지됩니다.

그래서 보통은 Deployment나 Job 같은 워크로드 리소스로 파드를 만들고, 상태를 추적해야 하는 파드라면 StatefulSet을 고려합니다. 파드 하나는 애플리케이션 인스턴스 하나를 실행하므로, 수평 확장하려면 인스턴스마다 파드를 하나씩 둡니다. 이를 복제(replication)라고 하고, 복제된 파드는 보통 워크로드 리소스와 그 컨트롤러가 그룹으로 관리합니다. 컨트롤러는 복제와 롤아웃, 파드 장애 시 자동 복구를 맡습니다.

### 파드 템플릿

워크로드 리소스의 컨트롤러는 파드 템플릿(pod template)으로 파드를 만듭니다. 파드 템플릿은 파드를 만들기 위한 명세로, Deployment, Job, DaemonSet 같은 워크로드 리소스 안에 들어 있고 그 워크로드 리소스가 원하는 상태(desired state)의 일부입니다. 아래는 컨테이너 하나를 시작하는 `template`을 가진 간단한 Job으로, 컨테이너는 메시지를 출력한 뒤 멈춰 있습니다.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: hello
spec:
  template:
    # This is the pod template
    spec:
      containers:
      - name: hello
        image: busybox:1.28
        command: ['sh', '-c', 'echo "Hello, Kubernetes!" && sleep 3600']
      restartPolicy: OnFailure
    # The pod template ends here
```

파드 템플릿을 고치거나 새 템플릿으로 바꿔도 이미 있는 파드에는 직접적인 영향이 없습니다. 템플릿이 바뀌면 워크로드 리소스가 바뀐 템플릿으로 대체 파드를 만들어야 합니다. 예를 들어 StatefulSet의 파드 템플릿을 바꾸면 StatefulSet 컨트롤러가 새 템플릿으로 파드를 만들기 시작하고, 옛 파드가 모두 새 파드로 바뀌면 업데이트가 끝납니다. 템플릿 변경을 어떻게 처리할지는 워크로드 리소스마다 규칙이 다릅니다.

![파드 템플릿](images/02_pod-template-replace.svg)

그림처럼 템플릿 변경은 컨트롤러가 새 파드를 만들어 옛 파드를 교체하는 일로 이어집니다. 노드의 kubelet은 파드 템플릿과 그 업데이트를 직접 관찰하거나 관리하지 않습니다. 이렇게 관심사를 나눈 덕분에 시스템의 의미가 단순해지고, 기존 코드를 바꾸지 않고도 클러스터의 동작을 확장할 수 있습니다.

### 파드를 직접 고칠 때의 제약

쿠버네티스가 파드를 직접 관리하는 것을 막지는 않고, 실행 중인 파드의 일부 필드는 그 자리에서 고칠 수 있습니다. 다만 `patch`, `replace` 같은 파드 업데이트에는 아래와 같은 제약이 있습니다.

- `namespace`, `name`, `uid`, `creationTimestamp`처럼 파드 메타데이터는 대부분 바꿀 수 없습니다.
- 파드 업데이트로 바꿀 수 있는 필드는 컨테이너·init 컨테이너의 `image`, `spec.activeDeadlineSeconds`, `spec.terminationGracePeriodSeconds`, `spec.tolerations`, `spec.schedulingGates`뿐입니다. `spec.tolerations`는 새 항목을 더하는 것만, `spec.activeDeadlineSeconds`는 양수로 정하거나 더 작게 줄이는 것만 됩니다.
- 이 밖의 필드는 서브리소스로 바꿉니다. 컨테이너 자원은 `resize`, 임시 컨테이너 추가는 `ephemeralContainers`, 앱 컨테이너 추가·제거는 `dynamic`, 파드 상태는 주로 kubelet이 `status`, 노드 배정(`spec.nodeName`)은 주로 스케줄러가 `binding`으로 바꿉니다.

![파드를 직접 고칠 때](images/03_pod-update-fields.svg)

## 파드 안에서 공유하는 것

파드는 컨테이너들에게 네트워크와 저장소, 두 가지 공유 자원을 제공합니다.

파드의 모든 컨테이너는 파드에 지정한 공유 볼륨에 접근해 데이터를 나눌 수 있고, 볼륨 덕분에 컨테이너 하나가 재시작되어도 파드의 영속 데이터가 남습니다. 네트워크 쪽을 보면, 파드는 주소 체계(address family)마다 고유한 IP 주소를 하나씩 받고, 파드 안의 컨테이너는 IP 주소와 네트워크 포트를 포함한 네트워크 네임스페이스를 공유합니다. 그래서 같은 파드 안의 컨테이너끼리는, 그리고 같은 파드 안에서만, `localhost`로 서로 통신할 수 있습니다. SystemV 세마포어나 POSIX 공유 메모리 같은 표준 프로세스 간 통신(IPC)도 쓸 수 있습니다. 대신 포트 같은 공유 네트워크 자원은 컨테이너끼리 조율해서 써야 합니다.

![파드 네트워크](images/04_pod-networking.svg)

그림의 첫 번째 봉투는 같은 파드 안에서 `localhost`로 가는 길이고, 두 번째 봉투는 다른 파드로 가는 길입니다. 다른 파드의 컨테이너는 IP 주소가 서로 다르고, 특별한 설정 없이는 OS 수준 IPC로 통신할 수 없습니다. 그래서 다른 파드의 컨테이너와 주고받으려면 IP 네트워킹을 씁니다. 그림의 IP 주소는 예시입니다.

컨테이너별 자원 요청(request)과 제한(limit)은 스케줄링을 다루는 글에서 따로 정리하겠습니다.

## 여러 컨테이너를 담는 파드와 정적 파드

파드는 응집된 서비스 단위를 이루는 협력 프로세스(컨테이너) 여러 개를 지원하도록 설계되었습니다. 파드 안의 컨테이너는 같은 머신에 함께 배치·스케줄링되고, 자원을 공유하고 서로 통신하며 종료 시점도 조율할 수 있습니다. 앞의 첫 그림의 웹 서버와 사이드카가 그 예입니다.

일부 파드에는 앱 컨테이너 말고 init 컨테이너도 있습니다. 기본적으로 init 컨테이너는 앱 컨테이너가 시작되기 전에 실행되어 끝납니다. 메인 애플리케이션에 보조 서비스(예: 서비스 메시)를 제공하는 사이드카 컨테이너도 둘 수 있습니다. 기본으로 켜져 있는 `SidecarContainers` 기능 게이트를 쓰면 init 컨테이너에 `restartPolicy: Always`를 지정할 수 있고, 이렇게 지정한 컨테이너는 파드의 전체 수명 동안 계속 실행되는 사이드카로 취급됩니다. 사이드카는 메인 애플리케이션보다 먼저 시작해 파드가 내려갈 때까지 실행됩니다.

![여러 컨테이너를 담는 파드](images/05_init-sidecar-order.svg)

그림의 막대 길이와 시작 시점은 예시입니다.

정적 파드(static Pod)는 API 서버가 관찰하지 않고 특정 노드의 kubelet 데몬이 직접 관리하는 파드입니다. 대부분의 파드는 Deployment처럼 컨트롤 플레인이 관리하지만, 정적 파드는 kubelet이 직접 감독하고 실패하면 재시작합니다. 주된 용도는 kubelet으로 컨트롤 플레인 컴포넌트를 감독하는 셀프 호스팅 컨트롤 플레인입니다. [클러스터 구성 요소](../k8s-cluster-components/) 글의 `kube-system` 목록에서 이름 끝에 `-docker-desktop`이 붙어 있던 파드가 이 정적 파드였습니다.

## 직접 만들어 확인하기

[kubectl apply에서 파드가 뜨기까지](../k8s-apply-to-pod/) 글의 마지막 장에서 Docker Desktop 단일 노드 클러스터에 컨테이너 하나짜리 파드 `web`을 apply하고 Events를 확인했습니다. 같은 파드를 `-o wide`로 조회하면 IP와 노드가 보입니다.

```text
$ kubectl get pods -o wide
NAME   READY   STATUS    RESTARTS   AGE   IP          NODE             NOMINATED NODE   READINESS GATES
web    1/1     Running   0          40s   10.1.0.12   docker-desktop   <none>           <none>
```

파드는 `10.1.0.12`라는 자기 IP를 받고 `docker-desktop` 노드에 배치되었습니다.

아래 `web-sidecar`는 nginx와 busybox를 둘 다 `containers`에 둔 일반 다중 컨테이너 파드로, 앞에서 본 init 컨테이너 방식의 사이드카(`restartPolicy: Always`)와는 다릅니다. busybox 컨테이너(checker)는 5초마다 같은 파드의 nginx를 `localhost:80`으로 부릅니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: web-sidecar
spec:
  containers:
    - name: web
      image: nginx:1.30
    - name: checker
      image: busybox:1.38
      command: ["sh", "-c"]
      args:
        - while true; do wget -qO- localhost:80 > /dev/null && echo ok; sleep 5; done
```

```text
$ kubectl apply -f sidecar.yaml
pod/web-sidecar created

$ kubectl get pod web-sidecar
NAME          READY   STATUS    RESTARTS   AGE
web-sidecar   2/2     Running   0          15s

$ kubectl logs web-sidecar -c checker
ok
ok
ok
```

READY가 `2/2`이고 checker 로그에 `ok`가 찍힙니다. 컨테이너가 여럿이면 `kubectl logs`에 `-c`로 컨테이너를 고릅니다. 직접 만든 파드는 지우면 다시 생기지 않습니다.

```text
$ kubectl delete pod web
pod "web" deleted from default namespace

$ kubectl get pods
NAME          READY   STATUS    RESTARTS   AGE
web-sidecar   2/2     Running   0          2m
```

## 파드의 수명

파드는 개별 컨테이너처럼 비교적 일시적인 엔티티입니다. 파드는 만들어질 때 고유 ID(UID)를 받고 노드에 스케줄링되며, 재시작 정책에 따라 종료되거나 삭제될 때까지 그 노드에 남습니다. 실행 중에는 kubelet이 원하는 상태(파드 spec)와 컨테이너의 실제 상태를 주기적으로 맞추는 폴링 루프에서, 일부 장애를 처리하려고 컨테이너를 재시작할 수 있습니다.

파드는 수명 동안 한 번만 스케줄링됩니다. 파드를 특정 노드에 할당하는 것을 바인딩(binding), 어느 노드를 쓸지 고르는 과정을 스케줄링이라고 합니다. 바인딩된 뒤에는 파드가 멈추거나 종료될 때까지 그 노드에서 실행됩니다. 선택된 노드에서 파드를 시작하지 못하면(예: 파드가 시작되기 전에 노드가 죽으면) 그 파드는 끝내 시작되지 않습니다.

클러스터가 복구할 수 없게 파드가 실패하면 쿠버네티스는 파드를 삭제하고 다른 컴포넌트의 자동 복구에 맡깁니다. 노드가 장애를 일으키면 그 노드의 파드는 결국 삭제되고, 자원 부족이나 노드 유지보수로 인한 축출에서도 살아남지 못합니다.

UID로 구분되는 파드 하나는 다른 노드로 "다시 스케줄링"되지 않습니다. 대신 거의 같은 새 파드로 대체될 수 있습니다. 대체 파드는 옛 파드와 같은 이름(`.metadata.name`)을 가질 수도 있지만 `.metadata.uid`는 다르고, 옛 파드와 같은 노드에 놓인다는 보장도 없습니다.

![파드는 옮겨지지 않는다](images/06_pod-replacement-uid.svg)

그림의 노드 이름과 uid 값은 예시입니다. 볼륨처럼 "파드와 수명이 같다"고 하는 것도 같은 기준을 따릅니다. 그 UID를 가진 파드가 있는 동안만 존재한다는 뜻이라, 파드가 삭제되면 똑같은 대체 파드가 만들어지더라도 볼륨은 함께 지워지고 새로 만들어집니다.

## 파드 phase

파드의 `status` 필드는 PodStatus 오브젝트이고, 그 안에 `phase` 필드가 있습니다. phase는 파드가 생명주기의 어디쯤에 있는지 보여 주는 단순한 상위 요약이고, 완전한 상태 기계가 아닙니다. 값의 개수와 의미는 엄격하게 관리되므로 아래에 적힌 것 외에는 가정하지 않아야 합니다.

| 값 | 설명 |
|---|---|
| `Pending` | 클러스터가 파드를 받아들였지만 컨테이너 하나 이상이 아직 실행 준비가 안 된 상태로, 스케줄링 대기와 이미지 받는 시간이 들어갑니다. |
| `Running` | 노드에 바인딩되어 모든 컨테이너가 만들어졌고, 하나 이상이 실행·시작·재시작 중입니다. |
| `Succeeded` | 모든 컨테이너가 성공으로 종료되었고 재시작되지 않습니다. |
| `Failed` | 모든 컨테이너가 종료되었고, 하나 이상이 0이 아닌 상태로 끝났거나 시스템에 의해 종료되었으며 자동 재시작이 설정되지 않았습니다. |
| `Unknown` | 파드 상태를 얻지 못했습니다. 보통 노드와 통신하는 데 오류가 있을 때입니다. |

![파드 phase](images/07_pod-phase.svg)

그림의 봉투는 `Pending`에서 주 컨테이너 하나 이상이 시작되면 `Running`을 거쳐, 모두 성공으로 끝나 `Succeeded`에 이르는 길입니다. 실패로 끝난 컨테이너가 있으면 `Failed`로 갑니다.

kubectl 명령의 `Status` 열에 보이는 `CrashLoopBackOff`나 `Terminating`은 phase가 아닙니다. Status는 사용자가 알아보기 쉽게 kubectl이 보여 주는 표시 필드이고, phase는 쿠버네티스 데이터 모델과 Pod API의 명시적인 일부입니다. [이전 글](../k8s-apply-to-pod/)의 확인 장에서 STATUS 열에 보인 `ContainerCreating`도 이 표시 필드에 나온 값입니다.

쿠버네티스 1.27부터 kubelet은 삭제된 파드를 API 서버에서 지우기 전에 `Failed`나 `Succeeded` 같은 종료 phase로 바꿉니다(정적 파드 등은 예외). 노드가 죽거나 클러스터와 끊기면 그 노드의 모든 파드 phase는 Failed가 됩니다.

## 컨테이너 상태

쿠버네티스는 파드 전체의 phase와 별도로 파드 안 컨테이너마다 상태를 추적합니다. 스케줄러가 파드를 노드에 할당하면 kubelet이 컨테이너 런타임으로 파드의 컨테이너를 만들기 시작하고, 컨테이너 상태는 `Waiting`, `Running`, `Terminated` 세 가지입니다. `kubectl describe pod <name-of-pod>`로 각 컨테이너의 상태를 볼 수 있습니다.

- `Waiting`: `Running`도 `Terminated`도 아닌 상태입니다. 이미지 레지스트리에서 이미지를 받거나 Secret 데이터를 적용하는 등 시작에 필요한 작업을 하고 있고, kubectl로 조회하면 이유를 요약한 Reason 필드가 함께 보입니다.
- `Running`: 컨테이너가 문제없이 실행 중입니다. `postStart` 훅이 설정되어 있었다면 이미 실행을 마친 상태이고, 언제 `Running`에 들어갔는지가 함께 보입니다.
- `Terminated`: 실행을 시작한 뒤 끝까지 실행되었거나 어떤 이유로 실패한 상태입니다. 이유, 종료 코드, 실행 시작·종료 시각이 보이고, `preStop` 훅이 설정되어 있으면 `Terminated`에 들어가기 전에 실행됩니다.

![컨테이너 상태](images/08_container-states.svg)

## 컨테이너 재시작과 CrashLoopBackOff

쿠버네티스는 파드 `spec`의 `restartPolicy`로 컨테이너 장애를 다룹니다. 값은 Always, OnFailure, Never이고 기본값은 Always입니다. 이 정책은 파드의 앱 컨테이너와 일반 init 컨테이너에 적용되고, 사이드카 컨테이너는 파드 수준 `restartPolicy`를 무시합니다.

`Always`는 어떻게 끝나든, `OnFailure`는 0이 아닌 종료 코드로 끝났을 때만 재시작하고, `Never`는 재시작하지 않습니다. 종료 코드별 동작은 아래 표와 같습니다.

| 종료 코드 | `restartPolicy: Always` | `restartPolicy: OnFailure` | `restartPolicy: Never` | 사이드카 컨테이너 |
|---|---|---|---|---|
| 0 (성공) | 재시작 | 재시작 안 함 | 재시작 안 함 | 항상 재시작 |
| 0이 아님 (실패) | 재시작 | 재시작 | 재시작 안 함 | 항상 재시작 |

Deployment는 보통 `restartPolicy: Always`(허용되는 유일한 값)를 써서 애플리케이션을 계속 실행하고, Job은 주로 `restartPolicy: OnFailure`나 `restartPolicy: Never`를 씁니다. 아래는 `Never` 예시로, 종료 코드 1로 실패해도 재시작하지 않고 파드는 Failed 상태로 남습니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: migration-task
spec:
  restartPolicy: Never  # Never restart, regardless of exit code
  containers:
  - name: migrate
    image: busybox:1.28
    command: ['sh', '-c', 'echo "Running migration..."; exit 1']
    # Even with exit code 1 (failure), the container will not restart
    # The Pod will remain in Failed state
```

컨테이너가 반복해서 죽으면 아래 순서로 처리됩니다.

1. 처음 죽으면 `restartPolicy`에 따라 바로 재시작을 시도합니다.
2. 그 뒤로 반복해서 죽으면 재시작 사이에 지수 백오프 지연을 둡니다. 지연은 10초, 20초, 40초처럼 늘어나고 300초(5분)에서 더 늘지 않습니다.
3. 이 백오프 지연이 걸려 있는 상태가 `CrashLoopBackOff`입니다.
4. 컨테이너가 10분 동안 문제없이 실행되면 kubelet이 백오프 타이머를 초기화하고, 그 뒤의 장애는 첫 장애로 취급합니다.

![CrashLoopBackOff](images/09_crashloop-backoff.svg)

이 재시작은 같은 노드의 같은 파드 안에서 컨테이너를 새로 띄우는 것에 한정됩니다. `CrashLoopBackOff`의 원인으로는 애플리케이션 오류, 설정 오류, 메모리·CPU 부족, 프로브 실패 등이 있고, 원인을 찾을 때는 `kubectl logs <name-of-pod>`로 로그를, `kubectl describe pod <name-of-pod>`로 이벤트를 먼저 봅니다.

## 파드 condition

PodStatus에는 파드가 통과했거나 통과하지 못한 PodCondition 배열이 있습니다. kubelet이 관리하는 주요 condition은 아래와 같습니다.

- `PodScheduled`: 파드가 노드에 스케줄링되었습니다.
- `PodReadyToStartContainers`: 파드 샌드박스가 만들어지고 네트워크 설정, 스토리지 볼륨 마운트, (요청했다면) 동적 자원 할당까지 끝났습니다.
- `Initialized`: init 컨테이너가 모두 성공적으로 끝났습니다.
- `ContainersReady`: 파드의 모든 컨테이너가 준비되었습니다.
- `Ready`: 파드가 요청을 처리할 수 있어서, 매칭되는 모든 Service의 로드 밸런싱 풀에 더해져야 합니다.
- `DisruptionTarget`: 선점, 축출, 가비지 컬렉션 같은 중단으로 곧 종료될 파드입니다.

이 밖에 리사이즈와 관련된 condition도 있고, condition마다 `type`, `status`("True", "False", "Unknown"), `reason`, `message` 같은 필드가 있습니다.

이 condition들은 순서대로 채워집니다. 파드가 노드에 스케줄링되면 kubelet이 파드를 받아들이고(admit) 필요한 볼륨을 마운트한 뒤, CRI로 컨테이너 런타임과 함께 런타임 샌드박스를 만들고 네트워크를 설정합니다. 이것이 끝나면 `PodReadyToStartContainers`가 `True`가 되고, 이미지 받기와 컨테이너 생성은 그 뒤에 일어납니다. init 컨테이너가 있는 파드는 init 컨테이너가 성공적으로 끝난 뒤 `Initialized`가 `True`가 되고, init 컨테이너가 없으면 샌드박스 생성 전에 `Initialized`를 `True`로 정합니다.

![파드 condition](images/10_pod-conditions.svg)

`readinessGates`로 준비 판단에 쓸 condition을 더하면, 파드는 모든 컨테이너가 준비되고 그 condition이 모두 `True`일 때만 준비된 것으로 판단됩니다. 컨테이너가 준비되었는지는 kubelet이 주기적으로 실행하는 프로브로도 판단하는데, 프로브는 이 연재의 12편에서 따로 정리하겠습니다.

## 파드 종료

파드는 노드에서 실행되는 프로세스를 나타내므로, `KILL` 신호로 갑자기 멈추지 않고 정리할 기회를 갖고 정상 종료(graceful termination)할 수 있어야 합니다. 삭제를 요청하면 클러스터는 강제 종료가 허용되기 전까지의 유예 기간(grace period)을 기록해 추적하고, kubelet이 정상 종료를 시도합니다.

보통 kubelet은 컨테이너 런타임에 요청해 각 컨테이너의 메인 프로세스에 먼저 TERM(SIGTERM) 신호를 보내고 유예 기간을 기다립니다. 유예 기간이 지나면 남은 프로세스에 KILL 신호를 보내고, 파드를 API 서버에서 삭제합니다. 유예 기간은 기본 30초이고, `--force` 플래그로 파드를 강제로 종료할 수도 있습니다.

![파드 종료](images/11_pod-termination.svg)

그림의 삭제 명령은 앞의 확인 장에서 쓴 것을 예로 든 것입니다. 한편 kubelet을 재시작해도 파드와 컨테이너는 계속 실행됩니다. kubelet을 멈추거나 재시작한다고 kubelet이 그 노드의 파드를 먼저 멈추지는 않으므로, 노드의 파드를 멈추려면 `kubectl drain`을 씁니다.

오늘은 파드가 무엇이고 워크로드 리소스, 파드 템플릿과 어떻게 이어지는지, 그리고 phase, 컨테이너 상태, 재시작 정책, condition, 종료로 이어지는 파드의 생명주기에 대해 정리하였습니다. 파드는 한 번 노드에 묶이면 그 노드를 떠나지 않고, 문제가 생기면 컨트롤러가 만든 새 파드로 바뀐다는 점을 기억해 두면 이후 워크로드 리소스를 이해하기 쉬울 것 같습니다.

다음 글에서는 ReplicaSet과 Deployment가 파드를 어떻게 지키는지, 자가 치유를 중심으로 정리하겠습니다.

참고 문서: [Pods](https://kubernetes.io/docs/concepts/workloads/pods/), [Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
