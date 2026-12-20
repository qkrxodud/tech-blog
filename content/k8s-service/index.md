---
title: "서비스: ClusterIP, EndpointSlice, kube-proxy"
tags: ["Kubernetes", "Service", "EndpointSlice", "kube-proxy", "DNS"]
summary: "쿠버네티스 공식 문서를 따라 Service의 정의와 셀렉터, 서비스 타입, EndpointSlice, kube-proxy가 가상 IP를 구현하는 방식, DNS로 서비스를 찾는 방법을 정리합니다."
---

이전에 [스케줄링: requests·limits, 어피니티, 테인트](../k8s-scheduling/)에 대해 작성하였습니다. 그 글에서는 파드가 어느 노드에 놓이는지를 정리했는데, 이번 글에서는 쿠버네티스 공식 문서의 [Service](https://kubernetes.io/docs/concepts/services-networking/service/), [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/), [Virtual IPs and Service Proxies](https://kubernetes.io/docs/reference/networking/virtual-ips/) 페이지를 읽으며 이렇게 놓인 파드들을 네트워크에서 어떻게 찾아 부르는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Service가 필요한 이유와 정의하는 방법: 셀렉터, `port`와 `targetPort`
- 셀렉터 없는 Service와 EndpointSlice
- 서비스 타입: ClusterIP, NodePort, LoadBalancer, ExternalName
- kube-proxy가 가상 IP를 구현하는 방식과 프록시 모드
- 환경 변수와 DNS로 서비스 찾기, 헤드리스 Service

## 파드 IP는 계속 바뀐다

Deployment로 앱을 실행하면 Deployment는 파드를 동적으로 만들고 없앱니다. 파드는 클러스터의 의도한 상태에 맞춰 생겼다가 사라지는 일시적인 리소스라서, 지금 몇 개의 파드가 정상으로 돌고 있는지, 그 파드들의 이름이 무엇인지도 미리 알 수 없습니다.

파드마다 자기 IP 주소를 받지만, 한 Deployment가 돌리는 파드의 집합은 조금 뒤에 다른 집합이 되어 있을 수 있습니다. 그래서 어떤 파드 묶음(백엔드)이 다른 파드(프런트엔드)에게 기능을 제공할 때, 프런트엔드가 어느 IP로 연결해야 하는지 알아내고 계속 따라가기 어렵다는 문제가 생깁니다.

![파드 IP를 직접 부를 때와 Service로 부를 때 — 파드가 바뀌어도 Service 주소는 그대로다](images/01_why-service.svg)

Service는 이 문제를 풀기 위한 API입니다. Service 오브젝트는 엔드포인트(보통 파드)의 논리적인 집합과, 그 파드들에 어떻게 접근하게 할지에 대한 정책을 정의합니다. 공식 문서의 예는 복제본 3개로 도는 상태 없는 이미지 처리 백엔드입니다. 세 복제본은 서로 바꿔 써도 되기 때문에 프런트엔드는 어느 백엔드를 쓰는지 신경 쓰지 않고, 백엔드 집합이 바뀌어도 알 필요가 없습니다.

Service의 핵심 목표는 기존 애플리케이션을 낯선 서비스 디스커버리 방식에 맞춰 고치지 않아도 되게 하는 것입니다. 쿠버네티스 API를 쓸 수 있는 앱은 API 서버에서 Service에 맞는 EndpointSlice를 조회하면 되고, 그렇지 않은 앱을 위해서는 앱과 백엔드 파드 사이에 네트워크 포트나 로드 밸런서를 두는 방법을 제공합니다.

## Service 정의하기

Service도 파드나 컨피그맵처럼 오브젝트이고, 보통 `kubectl`로 만들고 조회하고 고칩니다. 예를 들어 TCP 9376 포트로 요청을 받고 `app.kubernetes.io/name=MyApp` 레이블이 붙은 파드들이 있다면, 아래처럼 Service를 정의할 수 있습니다(공식 예제 `service/simple-service.yaml`).

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-service
spec:
  selector:
    app.kubernetes.io/name: MyApp
  ports:
    - protocol: TCP
      port: 80
      targetPort: 9376
```

이 매니페스트를 적용하면 기본 타입인 ClusterIP의 `my-service`가 만들어지고, `app.kubernetes.io/name: MyApp` 레이블이 붙은 모든 파드의 TCP 9376 포트를 대상으로 삼습니다. 쿠버네티스는 이 Service에 가상 IP 메커니즘이 쓰는 IP 주소(cluster IP)를 하나 할당합니다.

![Service 정의 — 셀렉터로 파드를 고르고, port 80으로 받은 요청을 targetPort 9376으로 보낸다](images/02_selector-ports.svg)

그림처럼 Service의 컨트롤러는 셀렉터에 맞는 파드를 계속 살피며, 그 결과를 Service의 EndpointSlice에 반영합니다. 레이블이 맞지 않는 파드는 대상에 들어가지 않습니다. `port`로 받은 요청은 어떤 `targetPort`로도 보낼 수 있고, `targetPort`를 적지 않으면 `port`와 같은 값이 됩니다. Service 이름은 RFC 1123 레이블 이름 규칙을 따라야 합니다.

### 포트 이름으로 연결하기

파드의 포트 정의에는 이름을 붙일 수 있고, Service의 `targetPort`에서 그 이름을 가리킬 수 있습니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: nginx-service
spec:
  selector:
    app.kubernetes.io/name: proxy
  ports:
  - name: name-of-service-port
    protocol: TCP
    port: 80
    targetPort: http-web-svc

---
apiVersion: v1
kind: Pod
metadata:
  name: nginx
  labels:
    app.kubernetes.io/name: proxy
spec:
  containers:
  - name: nginx
    image: nginx:stable
    ports:
      - containerPort: 80
        name: http-web-svc
```

이렇게 하면 같은 이름으로 서로 다른 포트 번호를 여는 파드가 섞여 있어도 동작합니다. 다음 버전의 백엔드에서 파드가 여는 포트 번호를 바꿔도 클라이언트는 깨지지 않습니다. Service의 기본 프로토콜은 TCP이고, 포트를 여러 개 열 때는 헷갈리지 않도록 모든 포트에 이름을 붙여야 합니다.

## 셀렉터 없는 Service

Service는 보통 셀렉터로 파드를 가리키지만, 셀렉터 없이 EndpointSlice와 함께 쓰면 클러스터 밖에서 도는 백엔드도 가리킬 수 있습니다. 공식 문서가 드는 경우는 아래와 같습니다.

- 프로덕션에서는 외부 데이터베이스 클러스터를 쓰고, 테스트 환경에서는 자체 데이터베이스를 쓰고 싶을 때
- 다른 네임스페이스나 다른 클러스터의 Service를 가리키고 싶을 때
- 워크로드를 쿠버네티스로 옮기는 중이라 백엔드 일부만 쿠버네티스에서 돌 때

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-service
spec:
  ports:
    - name: http
      protocol: TCP
      port: 80
      targetPort: 9376
```

셀렉터가 없으니 EndpointSlice가 자동으로 만들어지지 않습니다. 대신 EndpointSlice를 직접 만들어 Service를 실제 주소와 포트에 연결합니다.

```yaml
apiVersion: discovery.k8s.io/v1
kind: EndpointSlice
metadata:
  name: my-service-1 # by convention, use the name of the Service
                     # as a prefix for the name of the EndpointSlice
  labels:
    # You should set the "kubernetes.io/service-name" label.
    # Set its value to match the name of the Service
    kubernetes.io/service-name: my-service
addressType: IPv4
ports:
  - name: http # should match with the name of the service port defined above
    appProtocol: http
    protocol: TCP
    port: 9376
endpoints:
  - addresses:
      - "10.4.5.6"
  - addresses:
      - "10.1.2.3"
```

![셀렉터 없는 Service — 직접 만든 EndpointSlice가 kubernetes.io/service-name 레이블로 Service와 이어진다](images/03_no-selector.svg)

EndpointSlice와 Service를 잇는 것은 `kubernetes.io/service-name` 레이블입니다. 접근 방법은 셀렉터가 있을 때와 같아서, 이 예에서는 트래픽이 10.1.2.3 또는 10.4.5.6의 9376 포트 중 하나로 갑니다. 엔드포인트 IP로 루프백이나 링크 로컬 주소, 다른 Service의 cluster IP는 쓸 수 없습니다. kube-proxy가 가상 IP를 목적지로 지원하지 않기 때문입니다.

## EndpointSlice

EndpointSlice는 Service 뒤에 있는 네트워크 엔드포인트의 일부(slice)를 나타내는 오브젝트입니다. 컨트롤 플레인은 셀렉터가 있는 Service마다 EndpointSlice를 자동으로 만들고, 여기에 셀렉터에 맞는 모든 파드를 담습니다. 아래는 `example` Service가 소유한 EndpointSlice 예입니다.

```yaml
apiVersion: discovery.k8s.io/v1
kind: EndpointSlice
metadata:
  name: example-abc
  labels:
    kubernetes.io/service-name: example
addressType: IPv4
ports:
  - name: http
    protocol: TCP
    port: 80
endpoints:
  - addresses:
      - "10.1.2.3"
    conditions:
      ready: true
    hostname: pod-1
    nodeName: node-1
    zone: us-west2-a
```

EndpointSlice는 kube-proxy가 내부 트래픽을 어디로 보낼지 정할 때 기준(source of truth)으로 삼는 오브젝트입니다. 대부분 엔드포인트 슬라이스 컨트롤러가 만들고 관리하며, 이 컨트롤러는 관리하는 EndpointSlice에 `endpointslice.kubernetes.io/managed-by: endpointslice-controller.k8s.io` 레이블을 붙입니다. 또 EndpointSlice는 보통 자기가 엔드포인트를 추적하는 Service에 소유되고, 소유자 참조와 `kubernetes.io/service-name` 레이블로 이를 나타냅니다.

![EndpointSlice가 갱신되는 흐름 — 파드 변화가 컨트롤러를 거쳐 EndpointSlice에 반영되고, 모든 노드의 kube-proxy에 전달된다](images/04_endpointslice-flow.svg)

1. 셀렉터에 맞는 파드 집합이 바뀝니다.
2. 엔드포인트 슬라이스 컨트롤러가 이를 보고 EndpointSlice를 고칩니다.
3. 각 노드의 kube-proxy가 EndpointSlice를 watch하다가 변경을 받아 노드의 규칙에 반영합니다.

기본적으로 EndpointSlice 하나에는 엔드포인트를 100개까지 담고, kube-controller-manager의 `--max-endpoints-per-slice` 플래그로 최대 1000까지 늘릴 수 있습니다. 기존 EndpointSlice가 모두 100개 이상 차 있을 때 엔드포인트를 더해야 하면 새 EndpointSlice를 만듭니다. IPv4와 IPv6를 모두 쓰는 Service에는 주소 타입별로 EndpointSlice가 최소 두 개 있습니다.

### 엔드포인트 상태

EndpointSlice는 엔드포인트마다 `serving`, `terminating`, `ready` 세 가지 상태를 저장합니다.

![엔드포인트 상태 — serving, terminating, ready](images/05_conditions.svg)

- `serving`: 엔드포인트가 지금 응답하고 있어 트래픽 대상이 되어야 한다는 뜻입니다. 파드라면 파드의 `Ready` 상태와 같습니다.
- `terminating`: 엔드포인트가 종료 중이라는 뜻입니다. 파드가 처음 삭제될 때, 즉 삭제 타임스탬프를 받은 시점에 설정되고 보통 컨테이너가 끝나기 전입니다.
- `ready`: "`serving`이면서 `terminating`이 아님"을 줄여 확인하는 상태입니다.

서비스 프록시는 보통 `terminating` 엔드포인트를 무시하지만, 모든 엔드포인트가 `terminating`이면 `serving`이면서 `terminating`인 엔드포인트로 트래픽을 보낼 수 있습니다. 파드를 롤링 업데이트하는 동안 Service 트래픽을 잃지 않기 위해서입니다. 파드가 준비되었는지를 판단하는 프로브는 12편에서 다룹니다.

### EndpointSlice를 나누는 방식

컨트롤 플레인은 EndpointSlice를 최대한 꽉 채우려 하지만 적극적으로 재배치하지는 않습니다. 순서는 아래와 같습니다.

1. 기존 EndpointSlice를 돌며 더는 필요 없는 엔드포인트를 지우고 바뀐 엔드포인트를 고칩니다.
2. 1단계에서 고친 EndpointSlice에 새 엔드포인트를 채웁니다.
3. 그래도 남은 새 엔드포인트는 고치지 않았던 EndpointSlice에 넣거나 새 EndpointSlice를 만듭니다.

![EndpointSlice 분배 — 새 엔드포인트 10개를 기존 두 슬라이스에 나눠 넣는 대신 새 슬라이스 하나를 만든다](images/06_slice-distribution.svg)

3단계는 꽉 찬 분배보다 EndpointSlice 갱신 횟수를 줄이는 쪽을 택합니다. 공식 문서의 예처럼 새 엔드포인트가 10개이고 기존 EndpointSlice 두 개에 5개씩 자리가 있으면, 두 개를 고치는 대신 새 EndpointSlice 하나를 만듭니다. 모든 노드의 kube-proxy가 EndpointSlice를 watch하므로, 변경 하나하나가 클러스터의 모든 노드로 전달되어 비용이 크기 때문입니다.

변경이 watch 캐시에 도착하는 시점이 달라서 한 엔드포인트가 잠시 여러 EndpointSlice에 함께 보일 수도 있습니다. 그래서 EndpointSlice API를 쓰는 클라이언트는 Service에 딸린 EndpointSlice를 모두 돌며 중복을 지운 목록을 만들어야 합니다. 예전 Endpoints API는 v1.33부터 폐기 예정(deprecated)입니다. 듀얼 스택을 지원하지 않고, 엔드포인트가 너무 많으면 목록을 잘라 내기 때문에 모든 클라이언트가 EndpointSlice API를 쓰도록 권장합니다.

## 서비스 타입

프런트엔드처럼 클러스터 밖에서 접근해야 하는 부분이 있으면 `type` 필드로 Service의 종류를 정합니다.

- `ClusterIP`: 클러스터 내부 IP로 Service를 노출합니다. 클러스터 안에서만 접근할 수 있고, `type`을 적지 않으면 이 값이 기본입니다. 밖으로 노출하려면 인그레스나 Gateway를 씁니다.
- `NodePort`: 각 노드 IP의 고정 포트(NodePort)로 Service를 노출합니다. 이를 위해 ClusterIP 타입과 똑같이 cluster IP도 할당합니다.
- `LoadBalancer`: 외부 로드 밸런서로 Service를 노출합니다. 쿠버네티스가 로드 밸런서를 직접 제공하지는 않아서, 직접 준비하거나 클라우드 공급자와 연동해야 합니다.
- `ExternalName`: Service를 `externalName` 필드의 값(예: `api.foo.bar.example`)에 대응시킵니다. 클러스터 DNS가 그 호스트 이름으로 `CNAME` 레코드를 돌려주고, 프록시는 전혀 설정하지 않습니다.

![서비스 타입 — LoadBalancer는 NodePort 위에, NodePort는 ClusterIP 위에 쌓이고 ExternalName은 DNS만 쓴다](images/07_service-types.svg)

`type` 필드는 그림처럼 한 단계가 앞 단계에 기능을 더하는 중첩 구조로 설계되었습니다. 다만 로드 밸런서의 NodePort 할당을 끄고 LoadBalancer Service를 정의하는 예외가 있습니다.

### ClusterIP와 NodePort

ClusterIP는 클러스터가 이 용도로 예약해 둔 IP 주소 풀에서 주소를 할당합니다. `.spec.clusterIP`에 직접 IP를 적을 수도 있는데, 이 값은 API 서버에 설정된 `service-cluster-ip-range` CIDR 범위 안의 주소여야 하고, 잘못된 값을 넣으면 API 서버가 422 HTTP 상태 코드를 돌려줍니다. 두 Service가 같은 IP를 고르는 충돌을 막기 위해, 쿠버네티스는 이 범위 안에서 Service마다 고유한 IP를 할당합니다.

`type`을 `NodePort`로 정하면 컨트롤 플레인이 `--service-node-port-range` 플래그로 정한 범위(기본 30000-32767)에서 포트를 하나 할당하고, 모든 노드가 같은 포트 번호를 Service로 프록시합니다. 할당된 포트는 `.spec.ports[*].nodePort`에 나타납니다. 아래처럼 `nodePort`를 직접 정할 수도 있습니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-service
spec:
  type: NodePort
  selector:
    app.kubernetes.io/name: MyApp
  ports:
    - port: 80
      # By default and for convenience, the `targetPort` is set to
      # the same value as the `port` field.
      targetPort: 80
      # Optional field
      # By default and for convenience, the Kubernetes control plane
      # will allocate a port from a range (default: 30000-32767)
      nodePort: 30007
```

포트를 직접 정하면 충돌은 직접 챙겨야 합니다. 이를 줄이기 위해 기본 범위는 정적 대역(30000-30085)과 동적 대역(30086-32767)으로 나뉘고, 자동 할당은 동적 대역을 먼저 씁니다. 직접 고를 때는 정적 대역에서 고르면 충돌 위험이 낮습니다.

### LoadBalancer와 ExternalName

외부 로드 밸런서를 지원하는 클라우드 공급자에서 `type`을 `LoadBalancer`로 정하면 Service용 로드 밸런서가 프로비저닝됩니다. 로드 밸런서는 비동기로 만들어지고, 만들어진 정보는 `.status.loadBalancer`에 기록됩니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-service
spec:
  selector:
    app.kubernetes.io/name: MyApp
  ports:
    - protocol: TCP
      port: 80
      targetPort: 9376
  clusterIP: 10.0.171.239
  type: LoadBalancer
status:
  loadBalancer:
    ingress:
    - ip: 192.0.2.127
```

![LoadBalancer Service로 들어오는 트래픽 — 외부 로드 밸런서에서 노드 포트를 거쳐 백엔드 파드로](images/08_loadbalancer-flow.svg)

쿠버네티스는 보통 NodePort 타입을 요청한 것과 같은 변경부터 하고, 이어서 cloud-controller-manager가 외부 로드 밸런서를 그 노드 포트로 트래픽을 보내도록 설정합니다. 그림처럼 로드 밸런서에서 온 트래픽은 노드 포트를 거쳐 백엔드 파드로 가고, 어떻게 부하를 나눌지는 클라우드 공급자가 정합니다. 그림의 kube-proxy 규칙이 노드에서 하는 일은 바로 다음 절에서 봅니다.

ExternalName은 셀렉터 대신 DNS 이름에 Service를 대응시킵니다. 아래 정의는 `prod` 네임스페이스의 `my-service`를 `my.database.example.com`에 대응시킵니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-service
  namespace: prod
spec:
  type: ExternalName
  externalName: my.database.example.com
```

`my-service.prod.svc.cluster.local`을 조회하면 클러스터 DNS가 `my.database.example.com` 값의 `CNAME` 레코드를 돌려줍니다. 프록시나 포워딩이 아니라 DNS 수준에서 방향이 바뀌는 것입니다. 다만 클라이언트가 쓰는 호스트 이름과 실제 이름이 달라서, HTTP의 `Host:` 헤더나 TLS 인증서처럼 호스트 이름을 쓰는 프로토콜에서는 문제가 생길 수 있습니다.

## kube-proxy가 가상 IP를 구현하는 방식

클러스터의 모든 노드에서는 kube-proxy가 돕니다(대체 컴포넌트를 직접 배포한 경우는 제외). kube-proxy는 ExternalName을 뺀 Service의 가상 IP 메커니즘을 구현합니다. 각 kube-proxy는 컨트롤 플레인에서 Service와 EndpointSlice가 추가되고 삭제되는 것을 watch하고, Service마다 노드가 그 Service의 `clusterIP`와 `port`로 가는 트래픽을 가로채 엔드포인트 중 하나로 보내도록 설정합니다. 컨트롤 루프가 노드의 규칙을 API 서버의 Service와 EndpointSlice 상태에 맞춰 계속 동기화합니다.

파드 IP는 실제로 특정 목적지로 라우팅되지만, Service IP에는 응답하는 호스트가 하나도 없습니다. kube-proxy가 iptables 같은 패킷 처리 로직으로 가상(virtual) IP를 정의하고, 이 주소로 온 연결을 투명하게 적절한 엔드포인트로 보냅니다. Service의 환경 변수와 DNS도 이 가상 IP와 포트로 채워집니다.

### iptables 모드의 예

공식 문서는 앞의 이미지 처리 백엔드로 iptables 모드의 흐름을 설명합니다. 백엔드 Service를 만들면 컨트롤 플레인이 가상 IP(예: 10.0.0.1)를 할당하고, Service 포트는 1234라고 가정합니다. 클러스터의 모든 kube-proxy가 새 Service가 생긴 것을 봅니다.

![iptables 모드 — 가상 IP로 온 연결이 Service별 규칙과 엔드포인트별 규칙을 거쳐 DNAT로 백엔드 파드에 닿는다](images/09_iptables-flow.svg)

1. kube-proxy가 새 Service를 보고, 가상 IP에서 Service별 규칙으로 넘기는 iptables 규칙을 설치합니다.
2. Service별 규칙은 백엔드 엔드포인트마다의 규칙으로 이어집니다.
3. 엔드포인트별 규칙이 목적지 NAT(DNAT)로 트래픽을 백엔드로 보냅니다.

클라이언트가 가상 IP로 연결하면 이 규칙이 동작합니다. 세션 어피니티에 따라, 또는 무작위로 백엔드를 하나 고르고, 클라이언트 IP는 바꾸지 않은 채 패킷을 백엔드로 보냅니다. NodePort나 로드 밸런서로 들어온 트래픽도 같은 흐름을 따르지만, 이때는 클라이언트 IP가 바뀝니다.

### 왜 DNS 라운드 로빈이 아닌가

A 레코드를 여러 개 두고 DNS 라운드 로빈으로 나누면 되지 않느냐는 질문에, 공식 문서는 프록시를 쓰는 이유를 아래와 같이 듭니다.

- DNS 구현이 레코드 TTL을 지키지 않고 만료된 조회 결과를 캐시해 온 오랜 역사가 있습니다.
- 어떤 앱은 DNS 조회를 한 번만 하고 결과를 무기한 캐시합니다.
- 앱과 라이브러리가 제대로 다시 조회하더라도, TTL이 낮거나 0이면 DNS에 걸리는 부하가 커져 관리하기 어렵습니다.

### 프록시 모드

kube-proxy는 설정에 따라 다른 모드로 시작합니다. 리눅스 노드에서 쓸 수 있는 모드는 세 가지입니다.

![kube-proxy 프록시 모드 — iptables, ipvs, nftables](images/10_proxy-modes.svg)

- `iptables`: 커널 netfilter의 iptables API로 패킷 전달 규칙을 설정합니다. 엔드포인트마다 규칙을 설치하고, 기본으로 백엔드 파드를 무작위로 고릅니다. 지금 버전의 기본값입니다.
- `ipvs`: 커널 IPVS와 iptables API로 규칙을 만들고, 해시 테이블을 쓰며 커널 공간에서 동작합니다. `rr`, `lc`, `sh` 같은 여러 분배 방식을 고를 수 있습니다. v1.35부터 폐기 예정이고, v1.40부터 기본으로 꺼지며 v1.43에서 완전히 없어집니다. IPVS API가 Service API와 잘 맞지 않아 모든 경계 사례를 구현하지 못했기 때문입니다.
- `nftables`: iptables API의 후속인 nftables API로 규칙을 설정하며, 커널 5.13 이상이 필요합니다. 엔드포인트 변경을 iptables 모드보다 빠르고 효율적으로 처리하고, iptables와 ipvs를 대체하는 모드로 권장됩니다.

모드를 명시하지 않으면 권장 기본값을 쓰는데, 앞으로 기본값이 `nftables`로 바뀔 예정입니다. 업그레이드하면서 프록시 백엔드가 뜻밖에 바뀌지 않도록 kube-proxy 설정에 모드를 명시해 두라고 공식 문서는 권합니다. nftables 모드에서는 NodePort Service가 기본으로 노드의 기본(primary) IP에서만 열리는 등 iptables 모드와 조금 다르게 동작하는 부분이 있습니다. 윈도우 노드에서는 `kernelspace` 모드 하나만 쓸 수 있습니다.

### 세션 어피니티

특정 클라이언트의 연결을 매번 같은 파드로 보내려면 `.spec.sessionAffinity`를 `ClientIP`로 정합니다(기본값은 `None`). 최대 유지 시간은 `.spec.sessionAffinityConfig.clientIP.timeoutSeconds`로 정하고 기본값은 10800초, 즉 3시간입니다.

## 서비스 찾기: 환경 변수와 DNS

클러스터 안의 클라이언트가 Service를 찾는 방법은 환경 변수와 DNS 두 가지입니다.

파드가 노드에서 실행될 때 kubelet은 활성 Service마다 `{SVCNAME}_SERVICE_HOST`, `{SVCNAME}_SERVICE_PORT` 환경 변수를 넣습니다. Service 이름은 대문자로 바뀌고 대시는 밑줄이 됩니다. TCP 6379 포트를 열고 cluster IP 10.0.0.11을 받은 `redis-primary` Service라면 아래 변수가 생깁니다.

```bash
REDIS_PRIMARY_SERVICE_HOST=10.0.0.11
REDIS_PRIMARY_SERVICE_PORT=6379
REDIS_PRIMARY_PORT=tcp://10.0.0.11:6379
REDIS_PRIMARY_PORT_6379_TCP=tcp://10.0.0.11:6379
REDIS_PRIMARY_PORT_6379_TCP_PROTO=tcp
REDIS_PRIMARY_PORT_6379_TCP_PORT=6379
REDIS_PRIMARY_PORT_6379_TCP_ADDR=10.0.0.11
```

이 방법을 쓰면 Service를 클라이언트 파드보다 먼저 만들어야 합니다. 그렇지 않으면 클라이언트 파드에 환경 변수가 채워지지 않습니다. DNS만 쓴다면 이 순서를 신경 쓰지 않아도 됩니다.

DNS는 애드온으로 설치하며, 거의 항상 설치해 두어야 합니다. CoreDNS 같은 클러스터 DNS 서버는 쿠버네티스 API에서 새 Service를 watch하고 Service마다 DNS 레코드를 만듭니다.

![DNS로 Service 찾기 — 이름을 cluster IP로 풀고, 그 주소로 온 연결을 kube-proxy 규칙이 파드로 보낸다](images/11_dns-lookup.svg)

`my-ns` 네임스페이스의 `my-service`라면 `my-service.my-ns` DNS 레코드가 만들어집니다. 같은 네임스페이스의 파드는 `my-service`로, 다른 네임스페이스의 파드는 `my-service.my-ns`로 조회하고, 이 이름은 Service의 cluster IP로 풀립니다. 이름이 지정된 포트에는 SRV 레코드도 지원해서, `http`라는 TCP 포트가 있으면 `_http._tcp.my-service.my-ns`를 조회해 포트 번호와 IP를 함께 알 수 있습니다. ExternalName Service에 접근하는 방법은 DNS뿐입니다.

### 헤드리스 Service

로드 밸런싱과 단일 Service IP가 필요 없으면 `.spec.clusterIP`에 `"None"`을 적어 헤드리스 Service를 만듭니다. 헤드리스 Service에는 cluster IP가 할당되지 않고 kube-proxy도 처리하지 않습니다.

![ClusterIP Service와 헤드리스 Service의 DNS 응답 — cluster IP 하나와 파드 IP들](images/12_headless.svg)

셀렉터가 있으면 컨트롤 플레인이 EndpointSlice를 만들고, DNS가 Service 뒤의 파드를 직접 가리키는 A 또는 AAAA 레코드를 돌려줍니다. 클라이언트는 원하는 파드에 직접 연결할 수 있습니다.

## 실습: Service를 만들고 이름으로 부르기

Docker Desktop의 쿠버네티스에서 Deployment `whoami`로 traefik/whoami 파드 3개를 띄운 뒤(`app: whoami` 레이블), 아래 Service를 만들어 지금까지 정리한 흐름을 확인해 보겠습니다. whoami는 응답에 자기 파드 이름(Hostname)을 찍는 작은 웹 서버입니다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: whoami
spec:
  selector:
    app: whoami
  ports:
    - port: 80
      targetPort: 80
```

```text
$ kubectl get pods -l app=whoami -o wide
NAME                      READY   STATUS    RESTARTS   AGE   IP          NODE             NOMINATED NODE   READINESS GATES
whoami-6d9c7b8f5c-2kq7x   1/1     Running   0          15s   10.1.0.20   docker-desktop   <none>           <none>
whoami-6d9c7b8f5c-8mdzc   1/1     Running   0          15s   10.1.0.21   docker-desktop   <none>           <none>
whoami-6d9c7b8f5c-r5wfb   1/1     Running   0          15s   10.1.0.22   docker-desktop   <none>           <none>

$ kubectl apply -f service.yaml
service/whoami created

$ kubectl get service
NAME         TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)   AGE
kubernetes   ClusterIP   10.96.0.1       <none>        443/TCP   2d
whoami       ClusterIP   10.108.27.135   <none>        80/TCP    5s

$ kubectl get endpointslices -l kubernetes.io/service-name=whoami
NAME           ADDRESSTYPE   PORTS   ENDPOINTS                         AGE
whoami-8kz2d   IPv4          80      10.1.0.20,10.1.0.21,10.1.0.22   30s
```

`whoami`는 타입을 적지 않아 ClusterIP가 되었고, EndpointSlice에는 파드 세 개의 IP가 담겼습니다. `kubernetes`는 API 서버용 기본 Service입니다. 이제 busybox 파드에서 이름으로 불러 봅니다.

```text
$ kubectl run tmp --image=busybox:1.38 --restart=Never -- sleep 3600
pod/tmp created

$ kubectl exec tmp -- nslookup whoami.default.svc.cluster.local
Server:		10.96.0.10
Address:	10.96.0.10:53

Name:	whoami.default.svc.cluster.local
Address: 10.108.27.135

$ for i in 1 2 3 4 5 6; do kubectl exec tmp -- wget -qO- http://whoami | grep Hostname; done
Hostname: whoami-6d9c7b8f5c-8mdzc
Hostname: whoami-6d9c7b8f5c-2kq7x
Hostname: whoami-6d9c7b8f5c-2kq7x
Hostname: whoami-6d9c7b8f5c-r5wfb
Hostname: whoami-6d9c7b8f5c-8mdzc
Hostname: whoami-6d9c7b8f5c-r5wfb
```

클러스터 DNS(10.96.0.10)가 `whoami.default.svc.cluster.local`을 cluster IP 10.108.27.135로 풀었고, 같은 주소로 여섯 번 부르자 같은 파드가 연달아 응답하기도 했지만 세 파드가 모두 두 번씩 응답했습니다. iptables 모드가 연결마다 백엔드를 무작위로 고르기 때문입니다. 파드를 4개로 늘리면 EndpointSlice가 따라 바뀌고 Service 주소는 그대로입니다.

```text
$ kubectl scale deployment whoami --replicas=4
deployment.apps/whoami scaled

$ kubectl get endpointslices -l kubernetes.io/service-name=whoami
NAME           ADDRESSTYPE   PORTS   ENDPOINTS                                   AGE
whoami-8kz2d   IPv4          80      10.1.0.20,10.1.0.21,10.1.0.22 + 1 more...   3m
```

오늘은 쿠버네티스 Service의 정의와 셀렉터, 서비스 타입, EndpointSlice, kube-proxy가 가상 IP를 구현하는 방식, 그리고 DNS로 서비스를 찾는 방법에 대해 정리하였습니다. Service IP에는 실제로 응답하는 호스트가 없고 노드마다 깔린 규칙이 연결을 파드로 돌려준다는 점을 알고 나니, 파드가 바뀌어도 Service 주소가 그대로인 구조가 조금 더 분명하게 보이는 것 같습니다.

다음 글에서는 인그레스와 Gateway API를 정리하겠습니다.

참고 문서: [Service](https://kubernetes.io/docs/concepts/services-networking/service/), [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/), [Virtual IPs and Service Proxies](https://kubernetes.io/docs/reference/networking/virtual-ips/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
