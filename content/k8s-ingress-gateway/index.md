---
title: "인그레스와 Gateway API"
tags: ["Kubernetes", "Ingress", "Gateway API", "HTTPRoute", "TLS"]
summary: "쿠버네티스 공식 문서를 따라 Ingress 리소스와 인그레스 컨트롤러, 규칙과 경로 타입, IngressClass, TLS를 정리하고, Ingress의 뒤를 잇는 Gateway API의 GatewayClass·Gateway·HTTPRoute와 역할 분리를 정리합니다."
---

이전에 [서비스: ClusterIP, EndpointSlice, kube-proxy](../k8s-service/)에 대해 작성하였습니다. 그 글에서는 파드 묶음 앞에 고정된 주소를 두는 Service를 정리했는데, 이번 글에서는 쿠버네티스 공식 문서의 [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/)와 [Gateway API](https://kubernetes.io/docs/concepts/services-networking/gateway/) 페이지를 읽으며 클러스터 밖의 HTTP 요청을 안쪽 Service로 보내는 두 가지 방법을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- Ingress 리소스와 인그레스 컨트롤러, 규칙과 경로 타입
- IngressClass, 팬아웃, 이름 기반 가상 호스팅, TLS
- Gateway API의 GatewayClass, Gateway, HTTPRoute와 역할 분리

## Ingress API는 동결되었다

Ingress 페이지 맨 위의 안내문에 따르면 쿠버네티스 프로젝트는 Ingress 대신 [Gateway API](https://gateway-api.sigs.k8s.io/)를 권장하고, Ingress API는 동결(frozen)되었습니다. 동결의 뜻은 아래 두 가지입니다.

- Ingress API는 GA 상태로 GA API의 [안정성 보장](https://kubernetes.io/docs/reference/using-api/deprecation-policy/#deprecating-parts-of-the-api)을 받고, 쿠버네티스 프로젝트는 Ingress를 제거할 계획이 없습니다.
- Ingress API는 더 이상 개발되지 않고, 앞으로 바뀌거나 갱신되지 않습니다.

글의 앞부분은 Kubernetes v1.19부터 stable인 Ingress를, 뒷부분은 Gateway API를 정리합니다.

## Ingress란

Ingress는 클러스터 밖에서 안쪽 Service로 가는 HTTP와 HTTPS 경로를 노출하고, 트래픽을 어디로 보낼지는 Ingress 리소스의 규칙이 정합니다. 아래는 모든 트래픽을 하나의 Service로 보내는 단순한 예입니다.

![Ingress — 클라이언트의 요청이 Ingress가 관리하는 로드 밸런서를 지나 라우팅 규칙에 따라 Service와 파드로 간다](images/01_ingress-overview.svg)

Ingress는 아래와 같은 일을 하도록 설정할 수 있습니다.

- Service에 외부에서 접근할 수 있는 URL 주기
- 트래픽 로드 밸런싱
- SSL/TLS 종료
- 이름 기반 가상 호스팅

Ingress는 임의의 포트나 프로토콜을 노출하지 않습니다. HTTP와 HTTPS가 아닌 서비스는 보통 `Service.Type=NodePort`나 `Service.Type=LoadBalancer`로 노출합니다.

## 인그레스 컨트롤러가 있어야 한다

Ingress 규칙을 실제로 적용하는 것은 [인그레스 컨트롤러](https://kubernetes.io/docs/concepts/services-networking/ingress-controllers/)입니다. 컨트롤러가 없으면 Ingress 리소스만 만들어서는 아무 효과가 없습니다. 컨트롤러는 보통 로드 밸런서를 설정하지만, 에지 라우터(클러스터의 방화벽 정책을 적용하는 라우터)나 별도의 프런트엔드를 설정해 트래픽을 처리하기도 합니다.

![인그레스 컨트롤러 — Ingress 리소스만 저장하면 아무 일도 일어나지 않고, 컨트롤러가 있어야 로드 밸런서가 설정된다](images/02_controller-required.svg)

인그레스 컨트롤러는 여러 종류 중에서 고를 수 있습니다. 이상적으로는 모두 참조 명세에 맞아야 하지만 실제로는 조금씩 다르게 동작하므로, 고른 컨트롤러의 문서에서 주의 사항을 확인해야 합니다.

## Ingress 리소스

최소한의 Ingress 리소스 예는 아래와 같습니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: minimal-ingress
spec:
  ingressClassName: nginx-example
  rules:
  - http:
      paths:
      - path: /testpath
        pathType: Prefix
        backend:
          service:
            name: test
            port:
              number: 80
```

Ingress에는 `apiVersion`, `kind`, `metadata`, `spec` 필드가 필요하고, 이름은 유효한 DNS 서브도메인 이름이어야 합니다. 인그레스 컨트롤러는 어노테이션으로 동작을 설정하는 경우가 많고, 어떤 어노테이션을 받는지는 컨트롤러마다 다릅니다.

`spec`에는 로드 밸런서나 프록시 서버를 설정하는 데 필요한 정보가 모두 들어 있고, 가장 중요한 것은 들어오는 요청과 맞춰 보는 규칙 목록입니다. 규칙은 HTTP(S) 트래픽용만 지원합니다. `ingressClassName`을 생략하면 기본 IngressClass가 정의되어 있어야 하고, IngressClass 없이 동작하는 컨트롤러를 쓰더라도 기본 IngressClass를 정의해 두기를 권장합니다.

### 규칙

HTTP 규칙 하나에는 아래 정보가 들어 있습니다.

- 선택 사항인 호스트: 위 예처럼 정하지 않으면 지정한 IP 주소로 들어오는 모든 HTTP 트래픽에 적용되고, `foo.bar.com`처럼 주면 그 호스트에만 적용됩니다.
- 경로 목록: `/testpath` 같은 경로마다 `service.name`과 `service.port.name` 또는 `service.port.number`로 정한 백엔드가 붙습니다. 호스트와 경로가 모두 맞아야 그 Service로 갑니다.
- 백엔드: Service 이름과 포트의 조합이거나, CRD로 정의한 커스텀 리소스 백엔드입니다.

![Ingress 규칙 — 호스트와 경로가 모두 맞으면 그 백엔드로, 맞는 규칙이 없으면 기본 백엔드로 간다](images/03_rule-matching.svg)

### 기본 백엔드

규칙이 없는 Ingress는 모든 트래픽을 `.spec.defaultBackend` 하나로 보내고, `.spec.rules`가 없으면 `.spec.defaultBackend`는 반드시 있어야 합니다. 다만 `defaultBackend`는 관례적으로 인그레스 컨트롤러의 설정 옵션이라 Ingress 리소스에는 적지 않는 경우가 많습니다. 호스트나 경로가 하나도 맞지 않는 요청은 기본 백엔드로 가고, 기본 백엔드가 없으면 처리 방식은 컨트롤러가 정합니다.

### 리소스 백엔드

`Resource` 백엔드는 같은 네임스페이스의 다른 쿠버네티스 리소스를 가리키는 ObjectRef로, Service와 함께 지정하면 검증에 실패합니다. 정적 자산을 담은 오브젝트 스토리지로 보낼 때 흔히 씁니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ingress-resource-backend
spec:
  defaultBackend:
    resource:
      apiGroup: k8s.example.com
      kind: StorageBucket
      name: static-assets
  rules:
    - http:
        paths:
          - path: /icons
            pathType: ImplementationSpecific
            backend:
              resource:
                apiGroup: k8s.example.com
                kind: StorageBucket
                name: icon-assets
```

위 Ingress를 만든 뒤 `kubectl describe`로 보면 Default backend에 `StorageBucket` `static-assets`가, `/icons` 경로의 백엔드에 `icon-assets`가 Service 대신 표시됩니다.

## 경로 타입

Ingress의 경로마다 경로 타입(`pathType`)이 있어야 하고, 명시하지 않은 경로는 검증에 실패합니다. 지원하는 경로 타입은 세 가지입니다.

- `ImplementationSpecific`: 어떻게 맞출지 IngressClass가 정합니다. 구현에 따라 별도의 타입으로 다루거나 `Prefix`, `Exact`와 똑같이 다룰 수 있습니다.
- `Exact`: URL 경로가 정확히 같아야 맞고, 대소문자를 구분합니다.
- `Prefix`: `/`로 나눈 URL 경로의 접두사로 맞춥니다. 대소문자를 구분하고, 경로를 `/`로 나눈 조각(element) 단위로 비교합니다. 요청 경로의 앞쪽 조각들이 규칙 경로의 조각들과 하나씩 같으면 맞습니다.

`Prefix`에서 규칙 경로의 마지막 조각이 요청 경로 마지막 조각의 일부 문자열일 뿐이면 맞지 않습니다. 예를 들어 `/foo/bar`는 `/foo/bar/baz`와는 맞지만 `/foo/barbaz`와는 맞지 않습니다.

![경로 타입 — Prefix는 조각 단위로, Exact는 경로 전체를 비교한다](images/04_path-types.svg)

공식 문서의 예시 표에서 위의 그림과 아래 "여러 경로가 맞을 때" 그림에 나오지 않는 행만 옮기면 아래와 같습니다.

| 타입 | 경로 | 요청 경로 | 맞는가 |
|---|---|---|---|
| Prefix | `/` | (모든 경로) | 예 |
| Exact | `/foo/` | `/foo` | 아니오 |
| Prefix | `/foo` | `/foo`, `/foo/` | 예 |
| Prefix | `/foo/` | `/foo`, `/foo/` | 예 |
| Prefix | `/aaa/bbb/` | `/aaa/bbb` | 예, 끝의 슬래시를 무시 |
| Prefix | `/aaa` | `/ccc` | 아니오, 기본 백엔드를 씀 |

### 여러 경로가 맞을 때

한 Ingress 안에서 여러 경로가 요청과 맞을 수 있습니다. 그때는 가장 긴 경로가 먼저이고, 길이까지 같으면 `Prefix`보다 `Exact` 경로가 우선합니다.

![여러 경로가 맞을 때 — 가장 긴 경로가 먼저이고, 길이가 같으면 Exact가 우선한다](images/05_multiple-matches.svg)

## 호스트 이름 와일드카드

호스트는 `foo.bar.com`처럼 정확히 맞추거나 `*.foo.com`처럼 와일드카드로 쓸 수 있습니다. 정확히 맞추려면 HTTP `host` 헤더가 `host` 필드와 같아야 하고, 와일드카드는 `host` 헤더가 와일드카드 규칙의 접미사와 같아야 맞습니다.

| 호스트 | host 헤더 | 맞는가 |
|---|---|---|
| `*.foo.com` | `bar.foo.com` | 공통 접미사로 맞음 |
| `*.foo.com` | `baz.bar.foo.com` | 맞지 않음, 와일드카드는 DNS 레이블 하나만 대신함 |
| `*.foo.com` | `foo.com` | 맞지 않음, 와일드카드는 DNS 레이블 하나만 대신함 |

![호스트 와일드카드 — *.foo.com의 *는 DNS 레이블 하나만 대신한다](images/06_wildcard-host.svg)

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ingress-wildcard-host
spec:
  rules:
  - host: "foo.bar.com"
    http:
      paths:
      - pathType: Prefix
        path: "/bar"
        backend:
          service:
            name: service1
            port:
              number: 80
  - host: "*.foo.com"
    http:
      paths:
      - pathType: Prefix
        path: "/foo"
        backend:
          service:
            name: service2
            port:
              number: 80
```

## IngressClass

Ingress는 서로 다른 컨트롤러가 서로 다른 설정으로 구현할 수 있어서, Ingress마다 클래스를 지정해야 합니다. 클래스는 IngressClass 리소스를 가리키고, IngressClass에는 그 클래스를 구현할 컨트롤러의 이름을 포함한 추가 설정이 들어 있습니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: IngressClass
metadata:
  name: external-lb
spec:
  controller: example.com/ingress-controller
  parameters:
    apiGroup: k8s.example.com
    kind: IngressParameters
    name: external-lb
```

`.spec.parameters` 필드는 그 클래스의 설정을 담은 다른 리소스를 가리키고, 어떤 파라미터를 쓸지는 `.spec.controller`의 컨트롤러에 따라 다릅니다.

### 파라미터의 범위

- Cluster: 기본값입니다. `.spec.parameters.scope`를 비우거나 `Cluster`로 정하면 클러스터 범위 리소스를 가리킵니다. 공식 문서의 예는 `scope: Cluster`로 클러스터 범위의 `ClusterIngressParameter` 리소스를 가리킵니다.
- Namespace: v1.23부터 stable입니다. `scope`를 `Namespace`로 정하고 파라미터가 있는 네임스페이스를 `namespace` 필드에 적습니다. 아래가 그 예입니다.

```yaml
---
apiVersion: networking.k8s.io/v1
kind: IngressClass
metadata:
  name: external-lb-2
spec:
  controller: example.com/ingress-controller
  parameters:
    # The parameters for this IngressClass are specified in an
    # IngressParameter (API group k8s.example.com) named "external-config",
    # that's in the "external-configuration" namespace.
    scope: Namespace
    apiGroup: k8s.example.com
    kind: IngressParameter
    namespace: external-configuration
    name: external-config
```

네임스페이스 범위 파라미터를 쓰면 클러스터 운영자가 로드 밸런서 설정 같은 워크로드 설정의 통제권을 넘겨줄 수 있습니다. 클러스터 범위 파라미터라면 설정이 바뀔 때마다 운영자 팀이 승인하거나, 애플리케이션 팀이 고칠 수 있게 RBAC 같은 접근 제어를 따로 정의해야 합니다. IngressClass API 자체는 언제나 클러스터 범위입니다.

![IngressClass — Ingress가 클래스를 가리키고, 클래스가 컨트롤러와 파라미터를 가리킨다](images/07_ingressclass.svg)

### 지원 중단된 어노테이션

Kubernetes 1.18에 IngressClass와 `ingressClassName` 필드가 추가되기 전에는 `kubernetes.io/ingress.class` 어노테이션으로 클래스를 지정했습니다. 어노테이션은 보통 컨트롤러 이름을 가리켰고, 이를 대체한 필드는 컨트롤러 이름을 포함한 설정을 담은 IngressClass 리소스를 가리킨다는 점이 다릅니다.

### 기본 IngressClass

IngressClass 리소스에 `ingressclass.kubernetes.io/is-default-class` 어노테이션을 `true`로 달면 그 클래스가 클러스터의 기본 클래스가 됩니다. 이후 `ingressClassName` 없이 만든 Ingress에는 이 기본 IngressClass가 지정됩니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: IngressClass
metadata:
  labels:
    app.kubernetes.io/component: controller
  name: example-class
  annotations:
    ingressclass.kubernetes.io/is-default-class: "true"
spec:
  controller: k8s.io/example-class
```

기본으로 표시된 IngressClass가 둘 이상이면, 어드미션 컨트롤러가 `ingressClassName` 없는 새 Ingress 오브젝트의 생성을 막습니다. 클러스터에서 기본으로 표시된 IngressClass를 하나 이하로 두면 해결됩니다.

![기본 IngressClass — 기본 클래스가 하나면 지정되고, 둘이면 어드미션 컨트롤러가 생성을 막는다](images/08_default-ingressclass.svg)

## Ingress의 유형

### 단일 Service로 보내는 Ingress

하나의 Service는 `Service.Type=LoadBalancer`나 `Service.Type=NodePort`로도 노출할 수 있고, Ingress로 할 때는 규칙 없이 기본 백엔드만 지정합니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: test-ingress
spec:
  defaultBackend:
    service:
      name: test
      port:
        number: 80
```

`kubectl apply -f`로 만든 뒤 상태를 보면 아래와 같습니다.

```text
$ kubectl get ingress test-ingress
NAME           CLASS         HOSTS   ADDRESS         PORTS   AGE
test-ingress   external-lb   *       203.0.113.123   80      59s
```

`203.0.113.123`은 인그레스 컨트롤러가 할당한 IP입니다. 할당에는 1~2분이 걸릴 수 있고, 그동안 주소는 `<pending>`으로 보이는 경우가 많습니다.

### 단순 팬아웃

팬아웃(fanout) 구성은 요청한 HTTP URI에 따라 하나의 IP 주소로 들어온 트래픽을 둘 이상의 Service로 보냅니다. Ingress를 쓰면 로드 밸런서 수를 최소로 유지할 수 있습니다.

![단순 팬아웃 — foo.bar.com의 /foo는 service1:4200으로, /bar는 service2:8080으로 간다](images/09_simple-fanout.svg)

그림의 구성에는 아래와 같은 Ingress가 필요합니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: simple-fanout-example
spec:
  rules:
  - host: foo.bar.com
    http:
      paths:
      - path: /foo
        pathType: Prefix
        backend:
          service:
            name: service1
            port:
              number: 4200
      - path: /bar
        pathType: Prefix
        backend:
          service:
            name: service2
            port:
              number: 8080
```

`kubectl apply -f`로 만든 뒤 확인하면 아래와 같습니다.

```text
$ kubectl describe ingress simple-fanout-example
Name:             simple-fanout-example
Namespace:        default
Address:          178.91.123.132
Default backend:  default-http-backend:80 (10.8.2.3:8080)
Rules:
  Host         Path  Backends
  ----         ----  --------
  foo.bar.com
               /foo   service1:4200 (10.8.0.90:4200)
               /bar   service2:8080 (10.8.0.91:8080)
Events:
  Type     Reason  Age                From                     Message
  ----     ------  ----               ----                     -------
  Normal   ADD     22s                loadbalancer-controller  default/test
```

Service(`service1`, `service2`)가 있으면 인그레스 컨트롤러가 구현별 로드 밸런서를 프로비저닝하고, 그 주소가 Address 필드에 보입니다. 컨트롤러에 따라 default-http-backend Service를 따로 만들어야 할 수도 있습니다.

### 이름 기반 가상 호스팅

이름 기반 가상 호스트는 같은 IP 주소로 들어온 HTTP 트래픽을 여러 호스트 이름으로 나눠 보냅니다. 아래 Ingress는 로드 밸런서에 [Host 헤더](https://tools.ietf.org/html/rfc7230#section-5.4)를 기준으로 요청을 보내라고 알려 줍니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: name-virtual-host-ingress
spec:
  rules:
  - host: foo.bar.com
    http:
      paths:
      - pathType: Prefix
        path: "/"
        backend:
          service:
            name: service1
            port:
              number: 80
  - host: bar.foo.com
    http:
      paths:
      - pathType: Prefix
        path: "/"
        backend:
          service:
            name: service2
            port:
              number: 80
```

호스트를 정하지 않은 규칙은 인그레스 컨트롤러의 IP 주소로 오는 모든 웹 트래픽과 맞습니다. 아래 Ingress는 `first.bar.com`으로 온 요청을 `service1`로, `second.bar.com`은 `service2`로, Host 헤더가 둘 다 아닌 요청은 `service3`으로 보냅니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: name-virtual-host-ingress-no-third-host
spec:
  rules:
  - host: first.bar.com
    http:
      paths:
      - pathType: Prefix
        path: "/"
        backend:
          service:
            name: service1
            port:
              number: 80
  - host: second.bar.com
    http:
      paths:
      - pathType: Prefix
        path: "/"
        backend:
          service:
            name: service2
            port:
              number: 80
  - http:
      paths:
      - pathType: Prefix
        path: "/"
        backend:
          service:
            name: service3
            port:
              number: 80
```

![이름 기반 가상 호스팅 — 같은 IP로 들어와도 Host 헤더에 따라 service1, service2로 나뉘고, 호스트가 없는 규칙이 나머지를 받는다](images/10_name-virtual-host.svg)

## TLS

TLS 개인 키와 인증서를 담은 Secret을 지정하면 Ingress를 보호할 수 있습니다. Ingress는 TLS 포트로 443 하나만 지원하고 TLS 종료를 인그레스 지점에서 한다고 가정하므로, Service와 파드까지는 평문입니다. 서로 다른 호스트를 적으면 컨트롤러가 SNI를 지원하는 경우 호스트 이름에 따라 같은 포트에서 나눠 처리합니다. Secret에는 `tls.crt`, `tls.key` 키가 있어야 합니다.

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: testsecret-tls
  namespace: default
data:
  tls.crt: base64 encoded cert
  tls.key: base64 encoded key
type: kubernetes.io/tls
```

이 Secret을 Ingress에서 참조하면 인그레스 컨트롤러가 클라이언트에서 로드 밸런서까지의 채널을 TLS로 보호합니다. Secret의 인증서는 `https-example.foo.com`을 CN(FQDN)으로 가져야 합니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: tls-example-ingress
spec:
  tls:
  - hosts:
      - https-example.foo.com
    secretName: testsecret-tls
  rules:
  - host: https-example.foo.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: service1
            port:
              number: 80
```

![TLS — 클라이언트와 로드 밸런서 사이는 443 TLS, 인그레스 지점에서 종료한 뒤 Service와 파드까지는 평문이다](images/11_tls-termination.svg)

기본 규칙에는 가능한 모든 서브도메인의 인증서가 필요하므로 TLS가 동작하지 않습니다. 그래서 `tls` 절의 `hosts`는 `rules` 절의 `host`와 명시적으로 맞아야 합니다. 컨트롤러마다 지원하는 TLS 기능에도 차이가 있습니다.

## 로드 밸런싱

로드 밸런싱 알고리즘 같은 정책은 인그레스 컨트롤러가 모든 Ingress에 똑같이 적용합니다. 세션 유지 같은 고급 기능은 아직 Ingress로 노출되지 않고, Service에 쓰는 로드 밸런서로 대신 얻을 수 있습니다. 헬스 체크도 Ingress로 직접 노출되지 않지만 readiness 프로브로 같은 결과를 얻을 수 있습니다(프로브는 12편에서 다룹니다).

## Ingress 수정하기

기존 Ingress에 새 호스트를 더하려면 리소스를 편집합니다. 예로 드는 Ingress `test`에는 지금 `foo.bar.com`의 `/foo`를 `service1:80`으로 보내는 규칙 하나만 있습니다.

`kubectl edit ingress test`를 실행하면 기존 설정이 YAML로 편집기에 열리고, 여기에 새 호스트를 더합니다.

```yaml
spec:
  rules:
  - host: foo.bar.com
    http:
      paths:
      - backend:
          service:
            name: service1
            port:
              number: 80
        path: /foo
        pathType: Prefix
  - host: bar.baz.com
    http:
      paths:
      - backend:
          service:
            name: service2
            port:
              number: 80
        path: /foo
        pathType: Prefix
..
```

저장하면 kubectl이 API 서버의 리소스를 갱신하고, 이 갱신을 받은 인그레스 컨트롤러가 로드 밸런서를 다시 설정합니다.

![Ingress 수정 — kubectl edit로 저장한 변경이 API 서버를 거쳐 인그레스 컨트롤러에 닿고, 로드 밸런서가 다시 설정된다](images/12_ingress-update.svg)

```text
$ kubectl describe ingress test
Name:             test
Namespace:        default
Address:          178.91.123.132
Default backend:  default-http-backend:80 (10.8.2.3:8080)
Rules:
  Host         Path  Backends
  ----         ----  --------
  foo.bar.com
               /foo   service1:80 (10.8.0.90:80)
  bar.baz.com
               /foo   service2:80 (10.8.0.91:80)
Events:
  Type     Reason  Age                From                     Message
  ----     ------  ----               ----                     -------
  Normal   ADD     45s                loadbalancer-controller  default/test
```

고친 Ingress YAML 파일로 `kubectl replace -f`를 실행해도 같은 결과를 얻습니다.

## kind에서 Traefik으로 확인하기

인그레스 컨트롤러로 Traefik을 설치한 kind 클러스터에서 규칙을 확인해 보면 아래와 같습니다. 실습은 Ingress와 Gateway API를 모두 지원하는 Traefik으로 했습니다. kind 설정의 포트 매핑(extraPortMappings)으로 맥의 80번 포트를 control-plane 노드의 80번에 이어 두고, Traefik을 hostPort로 그 노드의 80번에 띄웠습니다. 그래서 맥에서 `localhost`로 보낸 요청이 Traefik에 닿습니다. foo와 bar는 자기 이름만 응답하는 앱과 그 앞의 Service입니다.

```text
$ kubectl get ingressclass
NAME      CONTROLLER                      PARAMETERS   AGE
traefik   traefik.io/ingress-controller   <none>       45s
```

IngressClass `traefik`의 CONTROLLER 열에 컨트롤러 이름이 보입니다. 이 클래스로 `/foo`는 foo로, `/bar`는 bar로 보내는 Ingress를 만듭니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: demo
  namespace: ingress-lab
spec:
  ingressClassName: traefik
  rules:
  - http:
      paths:
      - path: /foo
        pathType: Prefix
        backend:
          service:
            name: foo
            port:
              number: 80
      - path: /bar
        pathType: Prefix
        backend:
          service:
            name: bar
            port:
              number: 80
```

```text
$ kubectl apply -f ingress-path.yaml
ingress.networking.k8s.io/demo created

$ kubectl get ingress -n ingress-lab
NAME   CLASS     HOSTS   ADDRESS   PORTS   AGE
demo   traefik   *                 80      10s

$ curl -s http://localhost/foo
foo
$ curl -s http://localhost/bar
bar
$ curl -s http://localhost/foo/abc
foo
$ curl -s http://localhost/foobar
404 page not found
```

`/foo/abc`는 `/foo`의 하위 경로라 foo로 가고, `/foobar`는 조각 단위로 비교하면 `/foo`와 맞지 않아 404가 돌아옵니다. 경로 타입 그림에서 본 `/foo/barbaz`의 경우와 같습니다.

같은 클래스로 `foo.lab.local`은 Service foo로, `bar.lab.local`은 Service bar로 보내는 규칙 두 개(경로는 둘 다 `/`, `Prefix`)를 담은 Ingress `demo-host`를 하나 더 만들면, 같은 `localhost:80`으로 보내도 Host 헤더만으로 갈 곳이 나뉩니다.

```text
$ curl -s -H 'Host: foo.lab.local' http://localhost/
foo
$ curl -s -H 'Host: bar.lab.local' http://localhost/
bar
```

## Gateway API

Gateway API는 동적 인프라 프로비저닝과 고급 트래픽 라우팅을 제공하는 API 종류(kind)들을 담은 애드온입니다. 확장할 수 있고 역할 중심이며 프로토콜을 이해하는 설정 방식으로 네트워크 서비스를 노출합니다.

### 설계 원칙

Gateway API는 아래 원칙으로 설계되었습니다.

- 역할 중심(Role-oriented): 쿠버네티스 서비스 네트워킹을 관리하는 조직의 역할을 본떠 종류를 나눴습니다.
- 이식성(Portable): 명세가 커스텀 리소스로 정의되어 있고 많은 구현이 지원합니다.
- 표현력(Expressive): 헤더 기반 매칭, 트래픽 가중치처럼 Ingress에서는 커스텀 어노테이션으로만 가능했던 기능을 지원합니다.
- 확장성(Extensible): API의 여러 계층에 커스텀 리소스를 연결해 알맞은 자리에서 세밀하게 바꿀 수 있습니다.

역할 중심 원칙이 말하는 역할은 아래 세 가지입니다.

- 인프라 공급자: 여러 격리된 클러스터가 여러 테넌트를 서비스할 수 있게 하는 인프라를 관리합니다(예: 클라우드 공급자).
- 클러스터 운영자: 클러스터를 관리하고 정책, 네트워크 접근, 애플리케이션 권한 등을 신경 씁니다.
- 애플리케이션 개발자: 애플리케이션을 관리하고 애플리케이션 수준 설정과 Service 구성을 신경 씁니다.

![Gateway API의 역할 분리 — 세 역할이 각자 신경 쓰는 일과 맞닿는 리소스](images/13_gateway-roles.svg)

공식 문서는 리소스와 역할을 하나씩 짝짓지는 않습니다. 그림의 짝은 역할이 신경 쓰는 일과 리소스 설명을 이어 본 예시입니다.

### 리소스 모델

Gateway API에는 stable API 종류가 네 가지 있습니다.

- GatewayClass: 공통 설정을 가진 게이트웨이들의 집합으로, 그 클래스를 구현하는 컨트롤러가 관리합니다.
- Gateway: 클라우드 로드 밸런서 같은 트래픽 처리 인프라의 인스턴스입니다.
- HTTPRoute: Gateway 리스너에서 백엔드 엔드포인트(보통 Service)로 트래픽을 보내는 HTTP 전용 규칙입니다.
- GRPCRoute: 같은 일을 하는 gRPC 전용 규칙입니다.

Gateway는 정확히 하나의 GatewayClass와 연결되고, GatewayClass는 그 Gateway를 관리할 게이트웨이 컨트롤러를 나타냅니다. Gateway에는 HTTPRoute 같은 라우트가 하나 이상 연결되고, Gateway는 자기 `listeners`에 붙을 라우트를 거를 수 있어서 라우트와 양방향 신뢰 모델을 이룹니다.

![리소스 모델 — GatewayClass, Gateway, HTTPRoute가 서로를 가리키고, Gateway가 붙을 라우트를 거른다](images/14_gateway-resources.svg)

### GatewayClass

Gateway는 자기를 구현하는 컨트롤러 이름을 담은 GatewayClass를 참조해야 합니다.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: example-class
spec:
  controllerName: example.com/gateway-controller
```

컨트롤러 이름이 `example.com/gateway-controller`인 구현이 이 클래스와 이 클래스의 Gateway를 관리합니다.

### Gateway

Gateway는 트래픽 처리 인프라의 인스턴스로, Service 같은 백엔드를 위해 필터링, 분산, 분할 같은 처리를 할 네트워크 엔드포인트를 정의합니다. 클라우드 로드 밸런서일 수도 있고 클러스터 안의 프록시 서버일 수도 있습니다.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: example-gateway
  namespace: example-namespace
spec:
  gatewayClassName: example-class
  listeners:
  - name: http
    protocol: HTTP
    port: 80
    hostname: "www.example.com"
    allowedRoutes:
      namespaces:
        from: Same
```

이 예는 80번 포트에서 HTTP 트래픽을 받습니다. `addresses` 필드가 없으므로 구현의 컨트롤러가 주소나 호스트 이름을 할당하고, 이 주소가 라우트의 백엔드로 가는 트래픽의 엔드포인트가 됩니다. HTTPS/TLS 리스너 설정은 [Gateway API TLS Guide](https://gateway-api.sigs.k8s.io/guides/tls/)에 있습니다.

기본적으로 Gateway는 같은 네임스페이스의 라우트만 받습니다. 다른 네임스페이스의 라우트를 받으려면 `allowedRoutes`를 설정해야 합니다.

### HTTPRoute

HTTPRoute는 Gateway 리스너에서 백엔드로 가는 HTTP 요청의 라우팅 동작을 정합니다. Service 백엔드는 구현에 따라 Service IP나 EndpointSlice로 나타내고, 새 HTTPRoute를 만들면 로드 밸런서나 프록시 서버에 라우트가 더 설정될 수 있습니다.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: example-httproute
spec:
  parentRefs:
  - name: example-gateway
  hostnames:
  - "www.example.com"
  rules:
  - matches:
    - path:
        type: PathPrefix
        value: /login
    backendRefs:
    - name: example-svc
      port: 8080
```

이 예에서는 Gateway `example-gateway`로 들어온 HTTP 트래픽 중 Host 헤더가 `www.example.com`이고 요청 경로가 `/login`인 것이 Service `example-svc`의 `8080` 포트로 갑니다.

### GRPCRoute

GRPCRoute는 gRPC 요청에 대해 같은 일을 하고, 이를 지원하는 Gateway는 HTTP/1 업그레이드 없이 HTTP/2를 지원해야 합니다.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GRPCRoute
metadata:
  name: example-grpcroute
spec:
  parentRefs:
  - name: example-gateway
  hostnames:
  - "svc.example.com"
  rules:
  - backendRefs:
    - name: example-svc
      port: 50051
```

이 예는 Gateway `example-gateway`에서 호스트가 `svc.example.com`인 gRPC 트래픽을 같은 네임스페이스의 Service `example-svc` `50051` 포트로 보냅니다. `matches`에 `com.example.User` 서비스의 `Login` 메서드처럼 특정 gRPC 메서드를 적어 그 요청만 맞출 수도 있습니다.

### 요청 흐름

Gateway가 리버스 프록시로 구현되었을 때, Gateway와 HTTPRoute로 HTTP 트래픽을 Service로 보내는 흐름은 아래와 같습니다.

1. 클라이언트가 `http://www.example.com` URL로 보낼 HTTP 요청을 준비합니다.
2. 클라이언트의 DNS 리졸버가 목적지 이름을 조회해 Gateway에 연결된 하나 이상의 IP 주소를 알아냅니다.
3. 클라이언트가 Gateway IP로 요청을 보내고, 리버스 프록시가 Host 헤더로 Gateway와 연결된 HTTPRoute에서 만든 설정을 찾습니다.
4. 선택적으로, 리버스 프록시가 HTTPRoute의 매칭 규칙에 따라 요청 헤더나 경로로 맞춥니다.
5. 선택적으로, 리버스 프록시가 HTTPRoute의 필터 규칙에 따라 헤더를 더하거나 빼는 식으로 요청을 고칩니다.
6. 마지막으로 리버스 프록시가 요청을 하나 이상의 백엔드로 전달합니다.

![Gateway API 요청 흐름 — DNS로 Gateway IP를 알아내고, 리버스 프록시가 Host 헤더·매칭·필터를 거쳐 백엔드로 보낸다](images/15_gateway-request-flow.svg)

## Ingress에서 Gateway API로 옮기기

Gateway API는 Ingress API의 후속입니다. 다만 Ingress 종류를 포함하지 않기 때문에, 기존 Ingress 리소스를 Gateway API 리소스로 한 번 변환해야 합니다. 자세한 방법은 [ingress migration](https://gateway-api.sigs.k8s.io/guides/getting-started/migrating-from-ingress) 가이드에 있습니다.

Gateway API 리소스는 쿠버네티스가 기본으로 구현하지 않습니다. 명세는 커스텀 리소스로 정의되어 있고 여러 [구현](https://gateway-api.sigs.k8s.io/implementations/)이 지원하므로, Gateway API CRD를 [설치](https://gateway-api.sigs.k8s.io/guides/#installing-gateway-api)하거나 고른 구현의 설치 안내를 따라야 합니다. 설치한 뒤에는 [Getting Started](https://gateway-api.sigs.k8s.io/guides/) 가이드로 시작할 수 있습니다.

![Ingress와 Gateway API — 하나의 리소스에 규칙을 담고 동결된 Ingress와, 역할별 리소스로 나뉘고 CRD로 설치하는 Gateway API](images/16_ingress-vs-gateway.svg)

오늘은 Ingress 리소스와 인그레스 컨트롤러, 규칙과 경로 타입, IngressClass, TLS, 그리고 Ingress의 뒤를 잇는 Gateway API의 리소스 모델과 역할 분리에 대해 정리하였습니다. Ingress는 규칙만 적고 실제 일은 컨트롤러가 한다는 점이 Gateway API에서도 이어지는 것 같고, 새로 설계하는 서비스라면 공식 문서의 권장대로 Gateway API를 먼저 검토해 보려고 합니다.

다음 글에서는 컨피그맵과 시크릿에 대해 정리하겠습니다.

참고 문서: [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/), [Gateway API](https://kubernetes.io/docs/concepts/services-networking/gateway/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
