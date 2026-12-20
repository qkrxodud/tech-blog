---
title: "클러스터 구성 요소: 컨트롤 플레인과 노드"
tags: ["Kubernetes", "컨트롤 플레인", "kube-apiserver", "etcd", "kubelet", "애드온"]
summary: "쿠버네티스 공식 문서를 따라 클러스터를 이루는 컨트롤 플레인 컴포넌트와 노드 컴포넌트, 애드온, 그리고 이 구성 요소들을 배포하고 배치하는 여러 방식을 정리합니다."
---

이전에 [쿠버네티스는 무엇인가: 탄생 배경과 하는 일, 하지 않는 일](../k8s-what-is/)에 대해 작성하였습니다. 그 글에서는 쿠버네티스가 무엇이고 어떤 배경에서 탄생했는지를 정리했는데, 이번 글에서는 쿠버네티스 공식 문서의 [Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/)와 [Cluster Architecture](https://kubernetes.io/docs/concepts/architecture/) 페이지를 읽으며 클러스터를 이루는 구성 요소를 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 클러스터의 구조: 컨트롤 플레인과 워커 노드
- 컨트롤 플레인 컴포넌트: kube-apiserver, etcd, kube-scheduler, kube-controller-manager, cloud-controller-manager
- 노드 컴포넌트: kubelet, kube-proxy, 컨테이너 런타임
- 애드온: DNS, Web UI, 컨테이너 리소스 모니터링, 클러스터 수준 로깅, 네트워크 플러그인
- 아키텍처 변형: 컨트롤 플레인 배포 방식, 워크로드 배치, 관리 도구, 확장

## 클러스터는 컨트롤 플레인과 노드로 이루어진다

쿠버네티스 클러스터는 컨트롤 플레인과, 노드라고 부르는 워커 머신들의 집합으로 구성됩니다. 노드는 컨테이너화된 애플리케이션을 실행하고, 모든 클러스터는 파드를 실행하기 위해 최소 하나의 워커 노드가 필요합니다.

- 워커 노드: 애플리케이션 워크로드를 이루는 파드를 호스팅합니다.
- 컨트롤 플레인: 클러스터 안의 워커 노드와 파드를 관리합니다.

프로덕션 환경에서는 보통 컨트롤 플레인을 여러 대의 컴퓨터에 걸쳐 실행하고, 클러스터도 여러 노드를 실행해서 장애 허용성(fault-tolerance)과 고가용성(high availability)을 확보합니다.

![클러스터 구성 요소 — 컨트롤 플레인과 노드, 노드마다 kubelet·kube-proxy·컨테이너 런타임](images/01_cluster-components.svg)

그림은 공식 문서가 예시로 드는 참조 아키텍처를 옮긴 것입니다. 실제로 컴포넌트가 어디에 어떻게 놓이는지는 클러스터 설정과 요구사항에 따라 달라지고, 그림의 노드 수도 예시입니다.

그림에서는 노드마다 kube-proxy가 돌고 있습니다. 클러스터 네트워크에서 Service API와 관련 동작을 쓸 수 있으려면 노드마다 네트워크 프록시 컴포넌트가 필요하기 때문입니다. kube-proxy가 선택 사항인 이유는 뒤의 노드 컴포넌트 절에서 보겠습니다.

## 컨트롤 플레인 컴포넌트

컨트롤 플레인 컴포넌트는 클러스터 전체의 상태를 관리합니다. 스케줄링처럼 클러스터에 대한 전역적인 결정을 내리고, 클러스터에서 일어나는 이벤트를 감지해 대응합니다. 예를 들어 Deployment의 `replicas` 필드가 충족되지 않으면 새 파드를 시작합니다.

이런 일을 하는 컴포넌트들이 서로 어떻게 이어져 있는지 그리면 아래와 같습니다.

![컴포넌트는 모두 API 서버와 이어진다 — 컨트롤러, 스케줄러, kubelet이 API 서버를 거치고, 데이터는 etcd에 저장된다](images/02_control-plane-flow.svg)

그림에서 컨트롤러, 스케줄러, kubelet은 모두 API 서버와 선이 이어져 있습니다. API 서버가 컨트롤 플레인의 앞단(front end)이고, 클러스터의 데이터는 그 뒤의 etcd에 저장되기 때문입니다. 컨트롤러는 kube-controller-manager 안에서 돌고, kube-scheduler는 노드가 정해지지 않은 파드를 watch해 노드를 고르며, 노드의 kubelet은 파드의 컨테이너가 실행되도록 컨테이너 런타임에 맡깁니다. kubectl apply로 만든 파드가 이 컴포넌트들을 차례로 거쳐 실행되는 흐름은 다음 글에서 확인하겠습니다.

컨트롤 플레인 컴포넌트는 클러스터 안의 어떤 머신에서도 실행할 수 있습니다. 다만 단순하게 하기 위해 설치 스크립트는 보통 모든 컨트롤 플레인 컴포넌트를 같은 머신에서 시작하고, 그 머신에서는 사용자 컨테이너를 실행하지 않습니다. 여러 머신에 걸쳐 컨트롤 플레인을 실행하는 설정 예는 [Creating Highly Available clusters with kubeadm](https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/high-availability/)에 있습니다.

kind로 노드 세 대짜리 클러스터를 만들어 확인해 보면 아래와 같습니다.

```text
$ kubectl get nodes
NAME                STATUS   ROLES           AGE    VERSION
lab-control-plane   Ready    control-plane   4m2s   v1.37.0
lab-worker          Ready    <none>          3m47s  v1.37.0
lab-worker2         Ready    <none>          3m47s  v1.37.0

$ kubectl describe node lab-control-plane | grep Taints
Taints:             node-role.kubernetes.io/control-plane:NoSchedule
```

ROLES가 control-plane인 노드가 컨트롤 플레인 컴포넌트가 도는 머신이고, `<none>`인 두 대가 워커 노드입니다. control-plane 노드에는 `NoSchedule` taint가 붙어 있어서 일반 파드는 워커 노드에만 배치됩니다. taint(테인트)는 노드가 파드를 밀어내게 하는 표시로, 스케줄링을 다루는 글에서 자세히 정리하겠습니다.

### kube-apiserver

API 서버는 쿠버네티스 HTTP API를 노출하는 핵심 컴포넌트 서버이고, 컨트롤 플레인의 앞단입니다.

쿠버네티스 API 서버의 주된 구현이 kube-apiserver입니다. kube-apiserver는 수평 확장하도록 설계되어 있어서, 인스턴스를 더 배포하는 방식으로 확장합니다. kube-apiserver 인스턴스를 여러 개 띄우고 그 사이에 트래픽을 나눠 보낼 수 있습니다.

### etcd

etcd는 일관성(consistent)과 고가용성(highly-available)을 갖춘 키-값 저장소로, API 서버의 모든 데이터, 즉 쿠버네티스의 모든 클러스터 데이터를 저장하는 뒷단 저장소(backing store)입니다.

클러스터가 etcd를 저장소로 쓴다면 데이터를 [백업](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/#backing-up-an-etcd-cluster)할 계획을 세워 두어야 합니다. etcd에 대한 자세한 내용은 [etcd 공식 문서](https://etcd.io/docs/)에 있습니다.

![kube-apiserver와 etcd — 여러 인스턴스로 트래픽을 나누고, 데이터는 etcd에 저장한다](images/03_apiserver-etcd.svg)

그림은 kube-apiserver 인스턴스 여러 개가 트래픽을 나눠 받고, 받은 데이터를 모두 같은 etcd에 저장하는 모습입니다. 인스턴스 개수는 예시입니다.

### kube-scheduler

kube-scheduler는 새로 만들어졌지만 아직 노드가 배정되지 않은 파드를 watch하고, 그 파드를 실행할 노드를 고르는 컨트롤 플레인 컴포넌트입니다. 스케줄링을 결정할 때 고려하는 요소는 아래와 같습니다.

- 개별 및 전체 리소스 요구사항
- 하드웨어·소프트웨어·정책 제약
- affinity와 anti-affinity 명세
- 데이터 지역성(data locality)
- 워크로드 사이의 간섭
- 데드라인

![kube-scheduler — 노드가 없는 파드를 찾아 요소를 따져 보고 노드를 고른다](images/04_scheduler.svg)

그림에서 노드가 정해지지 않은 파드는 스케줄러를 거쳐 노드 하나에 배정됩니다. 어느 노드가 고를 만한지는 위 요소들로 판단하며, 그림의 노드 수와 고른 노드는 예시입니다.

### kube-controller-manager

kube-controller-manager는 컨트롤러 프로세스를 실행하는 컨트롤 플레인 컴포넌트입니다. 컨트롤러들이 쿠버네티스 API의 동작을 구현합니다. 논리적으로는 컨트롤러마다 별개의 프로세스이지만, 복잡도를 줄이기 위해 모두 하나의 바이너리로 컴파일해서 하나의 프로세스로 실행합니다.

컨트롤러에는 여러 종류가 있고, 몇 가지 예는 아래와 같습니다.

- Node controller: 노드가 다운되었을 때 이를 알아차리고 대응합니다.
- Job controller: 일회성 작업을 나타내는 Job 오브젝트를 watch하고, 그 작업을 끝까지 실행할 파드를 만듭니다.
- EndpointSlice controller: EndpointSlice 오브젝트를 채워서 Service와 파드 사이를 이어 줍니다.
- ServiceAccount controller: 새 네임스페이스에 기본 ServiceAccount를 만듭니다.

위 목록이 전부는 아닙니다.

![kube-controller-manager — 여러 컨트롤러를 한 프로세스로 실행하고, Job controller는 Job을 보고 파드를 만든다](images/05_controller-manager.svg)

그림은 네 컨트롤러가 kube-controller-manager라는 프로세스 하나 안에서 돌고, 그중 Job controller가 Job 오브젝트를 보고 파드를 만드는 흐름입니다.

### cloud-controller-manager

cloud-controller-manager는 클라우드에 특화된 제어 로직을 담은 컨트롤 플레인 컴포넌트이고, 선택 사항입니다. 클러스터를 클라우드 공급자의 API에 연결해 주고, 클라우드 플랫폼과 상호작용하는 컴포넌트를 클러스터와만 상호작용하는 컴포넌트에서 분리합니다. 쿠버네티스와 클라우드 인프라 사이의 연동 로직을 떼어 냈기 때문에, 클라우드 공급자는 쿠버네티스 프로젝트와 다른 속도로 기능을 출시할 수 있습니다.

cloud-controller-manager는 클라우드 공급자에 특화된 컨트롤러만 실행합니다. 쿠버네티스를 온프레미스 환경이나 개인 PC의 학습 환경에서 실행한다면 클러스터에 cloud-controller-manager가 없습니다.

kube-controller-manager와 마찬가지로, 논리적으로 독립된 여러 컨트롤 루프를 하나의 바이너리로 묶어 하나의 프로세스로 실행합니다. 성능을 높이거나 장애를 견디기 위해 수평 확장(복제본을 둘 이상 실행)할 수 있습니다.

클라우드 공급자 의존성을 가질 수 있는 컨트롤러는 아래와 같습니다.

- Node controller: 노드가 응답을 멈춘 뒤 클라우드에서 그 노드가 삭제되었는지 클라우드 공급자에게 확인합니다.
- Route controller: 클라우드 인프라에 라우트를 설정합니다.
- Service controller: 클라우드 공급자의 로드 밸런서를 생성, 수정, 삭제합니다.

![cloud-controller-manager — 클라우드 공급자 API와 이어지는 컨트롤러만 따로 떼어 낸다](images/06_cloud-controller-manager.svg)

그림의 왼쪽은 클라우드에서 실행하는 클러스터로, cloud-controller-manager가 클라우드 공급자 API와 클러스터 사이에 있습니다. 오른쪽처럼 온프레미스나 개인 PC에서 실행하는 클러스터에는 이 컴포넌트가 없습니다.

## 노드 컴포넌트

노드 컴포넌트는 모든 노드에서 실행되며, 실행 중인 파드를 유지하고 쿠버네티스 런타임 환경을 제공합니다.

### kubelet

kubelet은 클러스터의 각 노드에서 실행되는 에이전트로, 파드 안에서 컨테이너가 실행되고 있도록 보장합니다. kubelet은 여러 경로로 전달받은 PodSpec들을 가지고, 그 PodSpec에 적힌 컨테이너가 실행 중이고 정상(healthy)인지 확인합니다. 쿠버네티스가 만들지 않은 컨테이너는 관리하지 않습니다.

### kube-proxy (선택 사항)

kube-proxy는 클러스터의 각 노드에서 실행되는 네트워크 프록시로, 쿠버네티스 Service 개념의 일부를 구현합니다. kube-proxy는 노드에 네트워크 규칙을 유지하고, 이 규칙 덕분에 클러스터 안이나 밖의 네트워크 세션에서 파드로 통신할 수 있습니다.

운영체제에 패킷 필터링 계층이 있고 쓸 수 있으면 kube-proxy는 그것을 사용하고, 그렇지 않으면 트래픽을 직접 전달합니다. Service에 대한 패킷 전달을 스스로 구현해 kube-proxy와 같은 동작을 제공하는 네트워크 플러그인을 쓴다면, 클러스터의 노드에서 kube-proxy를 실행하지 않아도 됩니다.

### 컨테이너 런타임

컨테이너 런타임은 쿠버네티스가 컨테이너를 실행할 수 있게 해 주는 기본 컴포넌트로, 쿠버네티스 환경 안에서 컨테이너의 실행과 생명주기를 관리합니다. 쿠버네티스는 containerd, CRI-O 같은 컨테이너 런타임과 그 밖의 Kubernetes CRI(Container Runtime Interface) 구현을 지원합니다. 자세한 내용은 [Container Runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/) 문서에 있습니다.

![노드 컴포넌트 — kubelet이 PodSpec대로 컨테이너를 띄우고, kube-proxy의 규칙이 트래픽을 파드로 보낸다](images/07_node-components.svg)

그림의 첫 번째 봉투는 PodSpec이 kubelet을 거쳐 컨테이너 런타임에서 컨테이너로 실행되는 길이고, 두 번째 봉투는 클러스터 안팎의 트래픽이 kube-proxy가 유지하는 네트워크 규칙을 따라 파드에 닿는 길입니다.

노드가 어떤 컨테이너 런타임을 쓰는지는 `kubectl get nodes -o wide`의 CONTAINER-RUNTIME 열에서 볼 수 있습니다. Docker Desktop에서 켠 단일 노드 클러스터는 아래와 같습니다.

```text
$ kubectl get nodes -o wide
NAME             STATUS   ROLES           AGE   VERSION   INTERNAL-IP    EXTERNAL-IP   OS-IMAGE         KERNEL-VERSION     CONTAINER-RUNTIME
docker-desktop   Ready    control-plane   2m    v1.36.1   192.168.65.3   <none>        Docker Desktop   6.10.14-linuxkit   containerd://2.4.3
```

클러스터에 따라 노드마다 추가 소프트웨어가 필요할 수도 있습니다. 예를 들어 리눅스 노드에서는 로컬 컴포넌트를 감독하기 위해 [systemd](https://systemd.io/)를 함께 실행할 수 있습니다.

## 애드온

애드온은 쿠버네티스의 기능을 확장합니다. DaemonSet, Deployment 같은 쿠버네티스 리소스를 사용해서 클러스터 기능을 구현하고, 클러스터 수준의 기능을 제공하기 때문에 애드온의 네임스페이스 리소스는 `kube-system` 네임스페이스에 속합니다. 아래는 그중 일부이고, 더 많은 목록은 [Addons](https://kubernetes.io/docs/concepts/cluster-administration/addons/) 문서에 있습니다.

### DNS

다른 애드온은 꼭 필요하지 않지만, 많은 예제가 [클러스터 DNS](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/)에 의존하기 때문에 모든 쿠버네티스 클러스터에는 클러스터 DNS가 있어야 합니다.

클러스터 DNS는 환경에 있는 다른 DNS 서버와 별도로 동작하는 DNS 서버로, 쿠버네티스 Service에 대한 DNS 레코드를 제공합니다. 쿠버네티스가 시작한 컨테이너는 자동으로 이 DNS 서버를 DNS 검색에 포함합니다.

### Web UI (Dashboard)

[Dashboard](https://kubernetes.io/docs/tasks/access-application-cluster/web-ui-dashboard/)는 쿠버네티스 클러스터를 위한 범용 웹 기반 UI입니다. 사용자는 이 UI로 클러스터에서 실행 중인 애플리케이션과 클러스터 자체를 관리하고 문제를 해결할 수 있습니다.

### 컨테이너 리소스 모니터링

[컨테이너 리소스 모니터링](https://kubernetes.io/docs/tasks/debug/debug-cluster/resource-usage-monitoring/)은 컨테이너에 대한 일반적인 시계열 메트릭을 중앙 데이터베이스에 기록하고, 그 데이터를 살펴볼 수 있는 UI를 제공합니다.

### 클러스터 수준 로깅

[클러스터 수준 로깅](https://kubernetes.io/docs/concepts/cluster-administration/logging/) 메커니즘은 컨테이너 로그를 검색·탐색 인터페이스를 갖춘 중앙 로그 저장소에 저장하는 역할을 합니다.

### 네트워크 플러그인

[네트워크 플러그인](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins)은 컨테이너 네트워크 인터페이스(CNI) 명세를 구현하는 소프트웨어 컴포넌트입니다. 파드에 IP 주소를 할당하고, 파드끼리 클러스터 안에서 통신할 수 있게 하는 역할을 합니다.

![애드온 — 쿠버네티스 리소스로 클러스터 기능을 구현하고 kube-system 네임스페이스에 놓인다](images/08_addons.svg)

그림처럼 애드온은 모두 쿠버네티스 리소스로 배포되어 `kube-system` 네임스페이스에 모입니다. 이 중 DNS는 모든 클러스터에 있어야 하는 애드온입니다.

## kube-system에서 구성 요소 확인하기

앞에서 본 Docker Desktop 클러스터(Kubeadm 방식)에서 `kube-system` 네임스페이스의 파드를 조회하면 지금까지 정리한 구성 요소 일부를 직접 볼 수 있습니다.

```text
$ kubectl get pods -n kube-system
NAME                                     READY   STATUS    RESTARTS   AGE
coredns-7c65d6cfc9-4xk8p                 1/1     Running   0          3m
coredns-7c65d6cfc9-m2qzt                 1/1     Running   0          3m
etcd-docker-desktop                      1/1     Running   0          3m
kube-apiserver-docker-desktop            1/1     Running   0          3m
kube-controller-manager-docker-desktop   1/1     Running   0          3m
kube-proxy-8hd2l                         1/1     Running   0          3m
kube-scheduler-docker-desktop            1/1     Running   0          3m
storage-provisioner                      1/1     Running   0          3m
vpnkit-controller                        1/1     Running   0          3m
```

- `etcd-`, `kube-apiserver-`, `kube-controller-manager-`, `kube-scheduler-`로 시작하는 네 파드가 컨트롤 플레인 컴포넌트입니다. 이름 끝에 `-docker-desktop`이 붙은 것은 kubelet이 직접 띄운 정적 파드(static Pod)입니다.
- `coredns`는 클러스터 DNS 애드온이고, `kube-proxy`는 노드 컴포넌트입니다.
- `storage-provisioner`와 `vpnkit-controller`는 Docker Desktop이 더한 파드로, 버전에 따라 이름이 다르거나 보이지 않을 수 있습니다.

로컬 학습 환경이라 cloud-controller-manager는 목록에 없습니다.

## 아키텍처 변형

쿠버네티스의 핵심 컴포넌트는 일관되게 유지되지만, 이를 배포하고 관리하는 방식은 다양합니다. 작은 개발 환경부터 대규모 프로덕션 배포까지 필요에 맞게 구조를 바꿀 수 있고, 이런 변형을 이해해 두어야 운영 요구사항에 맞는 클러스터를 설계하고 유지할 수 있습니다.

### 컨트롤 플레인 배포 방식

컨트롤 플레인 컴포넌트는 아래와 같은 방식으로 배포할 수 있습니다.

- 전통적인 배포: 컨트롤 플레인 컴포넌트를 전용 머신이나 VM에서 직접 실행하고, 보통 systemd 서비스로 관리합니다.
- 정적 파드(Static Pods): 컨트롤 플레인 컴포넌트를 정적 파드로 배포하고, 특정 노드의 kubelet이 관리합니다. kubeadm 같은 도구가 흔히 쓰는 방식입니다.
- 셀프 호스팅(Self-hosted): 컨트롤 플레인을 쿠버네티스 클러스터 안의 파드로 실행하고, Deployment, StatefulSet 같은 쿠버네티스 기본 요소로 관리합니다.
- 매니지드 쿠버네티스 서비스: 클라우드 공급자가 컨트롤 플레인을 추상화해서, 서비스의 일부로 컴포넌트를 관리해 줍니다.

![컨트롤 플레인 배포 방식 — 누가 컨트롤 플레인 컴포넌트를 띄우고 관리하는가](images/09_control-plane-deployment.svg)

네 방식의 차이는 컨트롤 플레인 컴포넌트를 누가 띄우고 관리하느냐입니다. 앞에서 본 `kube-system` 목록의 `-docker-desktop` 파드들이 정적 파드 방식의 예입니다.

### 워크로드 배치

컨트롤 플레인 컴포넌트를 포함한 워크로드를 어디에 둘지는 클러스터 크기, 성능 요구사항, 운영 정책에 따라 달라집니다.

- 작은 클러스터나 개발용 클러스터에서는 컨트롤 플레인 컴포넌트와 사용자 워크로드가 같은 노드에서 실행되기도 합니다.
- 큰 프로덕션 클러스터에서는 보통 컨트롤 플레인 컴포넌트 전용 노드를 두어 사용자 워크로드와 분리합니다.
- 일부 조직은 중요한 애드온이나 모니터링 도구를 컨트롤 플레인 노드에서 실행합니다.

![워크로드 배치 — 작은 클러스터는 한 노드에 함께, 큰 클러스터는 컨트롤 플레인 전용 노드로 분리](images/10_workload-placement.svg)

앞에서 본 Docker Desktop 클러스터는 노드 하나가 컨트롤 플레인이면서 일반 파드도 받는 왼쪽 구성에 가깝고, kind로 만든 세 노드 클러스터는 control-plane 노드에 일반 파드를 두지 않는 오른쪽 구성에 가깝습니다.

### 클러스터 관리 도구

kubeadm, kops, Kubespray 같은 도구는 클러스터를 배포하고 관리하는 방법이 서로 다르고, 컴포넌트를 배치하고 관리하는 방식도 도구마다 다릅니다.

### 커스터마이징과 확장성

쿠버네티스 아키텍처는 아래와 같이 많은 부분을 바꿀 수 있습니다.

- 커스텀 스케줄러를 배포해서 기본 쿠버네티스 스케줄러와 함께 동작하게 하거나 완전히 대체할 수 있습니다.
- API 서버는 CustomResourceDefinitions와 API Aggregation으로 확장할 수 있습니다.
- 클라우드 공급자는 cloud-controller-manager를 사용해 쿠버네티스와 깊게 통합할 수 있습니다.

이런 유연성 덕분에 조직은 운영 복잡도, 성능, 관리 부담 같은 요소 사이에서 균형을 잡으며 클러스터를 필요에 맞게 조정할 수 있습니다.

오늘은 쿠버네티스 클러스터를 이루는 컨트롤 플레인 컴포넌트와 노드 컴포넌트, 애드온, 그리고 이 구성 요소들을 배포하고 배치하는 여러 방식에 대해 정리하였습니다. 컴포넌트 수가 많지만 대부분 API 서버를 중심으로 이어져 있어서, 각 컴포넌트가 API 서버를 통해 무엇을 보고 무엇을 바꾸는지를 기억해 두면 이후 내용을 따라가기 쉬울 것 같습니다.

다음 글에서는 kubectl apply에서 파드가 뜨기까지의 흐름을 정리하겠습니다.

참고 문서: [Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/), [Cluster Architecture](https://kubernetes.io/docs/concepts/architecture/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
