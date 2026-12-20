---
title: "네임스페이스와 RBAC"
tags: ["Kubernetes", "Namespace", "RBAC", "Role", "ClusterRole", "kubectl"]
summary: "쿠버네티스 공식 문서를 따라 네임스페이스로 리소스 이름의 범위를 나누는 방법과, 요청이 인증을 거쳐 Role·ClusterRole·RoleBinding·ClusterRoleBinding으로 인가되는 RBAC의 동작을 정리합니다."
---

이전에 [오토스케일링: HPA와 metrics-server](../k8s-hpa/)에 대해 작성하였습니다. 이번 글에서는 쿠버네티스 공식 문서의 [Namespaces](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/)와 [Using RBAC Authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) 페이지를 읽으며 클러스터를 네임스페이스로 나누고 누가 무엇을 할 수 있는지 정하는 방법을 정리하겠습니다. 인가 흐름과 `kubectl auth can-i`는 [Authorization](https://kubernetes.io/docs/reference/access-authn-authz/authorization/) 페이지에서 옮겼습니다.

다루는 내용은 아래와 같습니다.

- 네임스페이스: 쓰임, 초기 네임스페이스, DNS 이름, 네임스페이스에 속하지 않는 리소스
- 요청이 인증과 인가를 거치는 흐름
- RBAC의 네 오브젝트: Role, ClusterRole, RoleBinding, ClusterRoleBinding
- 리소스와 주체(subject)를 가리키는 방법
- 기본 ClusterRole과 권한 상승 방지
- `kubectl auth can-i`로 권한 확인하기

## 네임스페이스는 이름의 범위를 나눈다

쿠버네티스에서 네임스페이스(namespace)는 한 클러스터 안에서 리소스 묶음을 격리하는 방법입니다. 리소스 이름은 한 네임스페이스 안에서만 겹치지 않으면 되고, 네임스페이스가 다르면 같은 이름을 써도 됩니다. 이 범위는 Deployment, Service 같은 네임스페이스 오브젝트에만 적용되고, StorageClass, Node, PersistentVolume 같은 클러스터 범위 오브젝트에는 적용되지 않습니다.

![네임스페이스 — 같은 이름은 네임스페이스마다 따로 쓸 수 있고, 클러스터 범위 오브젝트는 네임스페이스 밖에 있다](images/01_namespace-scope.svg)

그림에서 두 네임스페이스에 같은 이름의 Service가 하나씩 있지만 부딪히지 않습니다. 네임스페이스와 Service 이름은 예시입니다.

### 언제 여러 네임스페이스를 쓰는가

네임스페이스는 여러 팀이나 프로젝트에 걸쳐 사용자가 많은 환경을 위한 기능입니다. 사용자가 몇 명에서 수십 명 정도인 클러스터라면 네임스페이스를 만들거나 신경 쓸 필요가 없고, 네임스페이스가 주는 기능이 필요해질 때 쓰면 됩니다.

- 네임스페이스는 이름의 범위를 제공합니다.
- 네임스페이스는 서로 중첩할 수 없고, 쿠버네티스 리소스 하나는 한 네임스페이스에만 속합니다.
- [리소스 쿼터](https://kubernetes.io/docs/concepts/policy/resource-quotas/)로 클러스터 자원을 여러 사용자에게 나누는 단위가 됩니다.

같은 소프트웨어의 다른 버전처럼 조금씩 다른 리소스는 네임스페이스를 나누지 않고 레이블로 구분합니다. 프로덕션 클러스터에서는 `default` 대신 다른 네임스페이스를 만들어 쓰는 것을 권합니다.

## 초기 네임스페이스

쿠버네티스는 네 개의 초기 네임스페이스를 가지고 시작합니다.

- `default`: 네임스페이스를 먼저 만들지 않고도 새 클러스터를 바로 쓸 수 있도록 들어 있는 네임스페이스입니다.
- `kube-node-lease`: 노드마다 연결된 [Lease](https://kubernetes.io/docs/concepts/architecture/leases/) 오브젝트를 담습니다. 노드 리스 덕분에 kubelet이 하트비트를 보내고, 컨트롤 플레인이 노드 장애를 감지할 수 있습니다.
- `kube-public`: 인증받지 않은 클라이언트를 포함해 모든 클라이언트가 읽을 수 있는 네임스페이스입니다. 클러스터 전체에 공개해야 하는 리소스를 위해 주로 클러스터용으로 남겨 두며, 공개라는 성격은 관례일 뿐 요구사항은 아닙니다.
- `kube-system`: 쿠버네티스 시스템이 만든 오브젝트를 위한 네임스페이스입니다.

![초기 네임스페이스 — default, kube-node-lease, kube-public, kube-system](images/02_initial-namespaces.svg)

[클러스터 구성 요소](../k8s-cluster-components/) 글에서 컨트롤 플레인 정적 파드와 coredns를 조회한 곳이 `kube-system`이었습니다. `kube-` 접두사는 쿠버네티스 시스템 네임스페이스용으로 예약되어 있으므로, 이 접두사로 네임스페이스를 만들지 않도록 합니다.

## 네임스페이스 다루기

클러스터에 있는 네임스페이스는 아래 명령으로 조회합니다.

```bash
kubectl get namespace
```

```text
NAME              STATUS   AGE
default           Active   1d
kube-node-lease   Active   1d
kube-public       Active   1d
kube-system       Active   1d
```

요청 하나에 네임스페이스를 정할 때는 `--namespace` 플래그를 씁니다.

```bash
kubectl run nginx --image=nginx --namespace=<insert-namespace-name-here>
kubectl get pods --namespace=<insert-namespace-name-here>
```

매번 플래그를 붙이지 않고, 그 컨텍스트에서 이후 실행하는 모든 kubectl 명령에 쓸 네임스페이스를 저장해 둘 수도 있습니다.

```bash
kubectl config set-context --current --namespace=<insert-namespace-name-here>
# Validate it
kubectl config view --minify | grep namespace:
```

네임스페이스를 만들고 지우는 방법은 [관리자 가이드 문서](https://kubernetes.io/docs/tasks/administer-cluster/namespaces)에 있습니다.

## 네임스페이스와 DNS

[Service](https://kubernetes.io/docs/concepts/services-networking/service/)를 만들면 그에 맞는 [DNS 항목](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/)이 함께 만들어집니다. 형식은 `<service-name>.<namespace-name>.svc.cluster.local`이고, 컨테이너가 `<service-name>`만 쓰면 같은 네임스페이스의 Service로 풀리고, [서비스](../k8s-service/) 글의 DNS 절에서 본 것처럼 `<service-name>.<namespace-name>`으로 쓰면 그 네임스페이스의 Service로 풀립니다. 그래서 Development, Staging, Production 같은 여러 네임스페이스에 같은 설정을 쓸 수 있고, 다른 네임스페이스의 Service에 닿으려면 FQDN(fully qualified domain name)을 씁니다.

![네임스페이스와 DNS — 짧은 이름은 같은 네임스페이스의 Service로, FQDN은 다른 네임스페이스의 Service로 풀린다](images/03_namespace-dns.svg)

첫 번째 봉투는 짧은 이름 `web`이 같은 네임스페이스로, 두 번째 봉투는 FQDN으로 다른 네임스페이스에 닿는 길입니다. `web`, `dev`, `prod`는 아래 실습의 예시 이름입니다.

이 때문에 네임스페이스 이름은 유효한 [RFC 1123 DNS 레이블](https://kubernetes.io/docs/concepts/overview/working-with-objects/names/#dns-label-names)이어야 합니다.

또한 [공개 최상위 도메인(TLD)](https://data.iana.org/TLD/tlds-alpha-by-domain.txt)과 같은 이름의 네임스페이스를 만들면, 그 안의 Service가 공개 DNS 레코드와 겹치는 짧은 이름을 갖게 됩니다. 그러면 [끝에 점(trailing dot)](https://datatracker.ietf.org/doc/html/rfc1034#page-8) 없이 DNS를 조회하는 모든 워크로드가 공개 DNS 대신 그 Service로 보내집니다. 네임스페이스 생성 권한은 신뢰할 수 있는 사용자에게만 주고, 필요하면 [어드미션 웹훅](https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/) 같은 장치로 TLD 이름의 생성을 막습니다.

## 네임스페이스에 속하지 않는 리소스

파드, Service, Deployment 같은 대부분의 쿠버네티스 리소스는 어떤 네임스페이스에 속합니다. 하지만 네임스페이스 리소스 자체는 네임스페이스에 속하지 않고, [Node](https://kubernetes.io/docs/concepts/architecture/nodes/)나 [PersistentVolume](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) 같은 저수준 리소스도 어떤 네임스페이스에도 속하지 않습니다. 어떤 리소스가 네임스페이스에 속하는지는 아래 명령으로 확인합니다.

```bash
# In a namespace
kubectl api-resources --namespaced=true

# Not in a namespace
kubectl api-resources --namespaced=false
```

또한 컨트롤 플레인은 모든 네임스페이스에 바꿀 수 없는 레이블 `kubernetes.io/metadata.name`을 붙이고, 그 값은 네임스페이스 이름입니다. 이 자동 레이블은 쿠버네티스 v1.22부터 stable입니다.

## dev와 prod 네임스페이스로 확인하기

kind로 만든 클러스터(Kubernetes v1.37.0)에서 네임스페이스 두 개를 만들고 같은 매니페스트를 양쪽에 띄우면 아래와 같습니다. 처음 조회하면 초기 네임스페이스 네 개에 kind가 만든 `local-path-storage`가 더 보입니다. `namespaces.yaml`에는 Namespace `dev`와 `prod`를 적었습니다.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: dev
---
apiVersion: v1
kind: Namespace
metadata:
  name: prod
```

```text
$ kubectl get namespaces
NAME                 STATUS   AGE
default              Active   2d
kube-node-lease      Active   2d
kube-public          Active   2d
kube-system          Active   2d
local-path-storage   Active   2d

$ kubectl apply -f namespaces.yaml
namespace/dev created
namespace/prod created
```

`web.yaml`은 네임스페이스를 적지 않은 Deployment와 Service `web`이고, 컨테이너는 Downward API로 받은 자기 네임스페이스 이름으로 인사말을 돌려줍니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: echo
        image: hashicorp/http-echo:1.0
        env:
        - name: POD_NAMESPACE
          valueFrom:
            fieldRef:
              fieldPath: metadata.namespace
        args: ["-text=hello from $(POD_NAMESPACE)"]
        ports:
        - containerPort: 5678
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 5678
```

같은 파일을 `-n`으로 네임스페이스만 바꿔 두 번 적용해도 이름 충돌 없이 각각 만들어집니다.

```text
$ kubectl apply -f web.yaml -n dev
deployment.apps/web created
service/web created

$ kubectl apply -f web.yaml -n prod
deployment.apps/web created
service/web created

$ kubectl get pods -A -l app=web
NAMESPACE   NAME                   READY   STATUS    RESTARTS   AGE
dev         web-6d9f7c8b5d-4xk2p   1/1     Running   0          25s
prod        web-6d9f7c8b5d-q8mzt   1/1     Running   0          22s
```

dev 네임스페이스에 curl 파드를 잠깐 띄워 세 이름을 차례로 불러 보면 아래와 같습니다.

```text
$ kubectl run tmp -n dev --rm -it --restart=Never --image=curlimages/curl:8.24.0 -- sh -c 'curl -s web; curl -s web.prod; curl -s web.prod.svc.cluster.local'
hello from dev
hello from prod
hello from prod
pod "tmp" deleted from dev namespace
```

짧은 이름 `web`은 dev로, `web.prod`와 FQDN `web.prod.svc.cluster.local`은 prod로 풀렸습니다. 네임스페이스는 이름의 범위를 나눌 뿐이라 다른 네임스페이스로 가는 요청도 막히지 않았습니다.

한편 RBAC는 이런 파드 사이 트래픽이 아니라, 쿠버네티스 API 요청을 누가 할 수 있는지를 정합니다.

## API 요청은 인증을 거쳐 인가된다

RBAC를 보기 전에 요청이 어디서 인가되는지 짚고 가겠습니다. 인가는 인증(authentication) 다음에 일어납니다. 보통 클라이언트는 인증(로그인)되어 있어야 하지만, 쿠버네티스는 경우에 따라 익명 요청도 허용합니다.

1. 인증: 인증 모듈이 요청을 보낸 사용자의 이름(user)과 그 사용자가 속한 그룹(group) 목록을 만듭니다.
2. 인가: API 서버 안에서 요청의 속성(사용자, 그룹, 동사, 리소스, 네임스페이스, API 그룹 등)을 모든 정책과 대조해 허용하거나 거부합니다.
3. 어드미션: 특정 오브젝트의 특정 필드에 따른 제어는 어드미션 컨트롤러가 맡고, 인가가 허용한 요청에만 이어집니다.

![API 요청의 인증과 인가 — 인증이 사용자와 그룹을 정하고, 인가 모듈이 차례로 판단하고, 허용된 요청만 어드미션으로 넘어간다](images/04_request-authn-authz.svg)

인가 모듈이 여럿이면 차례로 확인하고, 어느 하나가 허용이나 거부를 내리면 그 결정을 바로 돌려줍니다. 모든 모듈이 의견 없음(no opinion)이면 거부되고 API 서버는 HTTP 403(Forbidden)으로 응답합니다. 즉 접근은 기본적으로 거부됩니다.

인가에서 보는 동사는 HTTP 메서드에서 정해집니다.

| HTTP 동사 | 요청 동사 |
|---|---|
| `POST` | create |
| `GET`, `HEAD` | get(개별 리소스), list(컬렉션), watch(개별 리소스나 컬렉션 감시) |
| `PUT` | update |
| `PATCH` | patch |
| `DELETE` | delete(개별 리소스), deletecollection(컬렉션) |

RBAC는 이 인가 단계의 모드 중 하나로, `rbac.authorization.k8s.io` API 그룹으로 인가 결정을 내리고 쿠버네티스 API로 정책을 동적으로 설정하게 해 줍니다. 켜려면 API 서버를 RBAC 인가자가 든 `--authorization-config` 파일로 시작하거나 `--authorization-mode`에 `RBAC`를 넣습니다.

```bash
kube-apiserver --authorization-mode=...,RBAC --other-options --more-options
```

## Role과 ClusterRole

RBAC API는 Role, ClusterRole, RoleBinding, ClusterRoleBinding 네 종류의 오브젝트를 선언합니다. 다른 쿠버네티스 오브젝트처럼 kubectl로 조회하고 수정할 수 있습니다.

Role이나 ClusterRole은 권한 집합을 나타내는 규칙(rules)을 담습니다. 권한은 더해지기만 하고, 거부(deny) 규칙은 없습니다. Role은 언제나 특정 네임스페이스 안의 권한을 정하므로 만들 때 속할 네임스페이스를 지정해야 합니다. 반면 ClusterRole은 네임스페이스에 속하지 않는 리소스입니다. 쿠버네티스 오브젝트는 네임스페이스에 속하거나 속하지 않거나 둘 중 하나여야 해서 이름이 둘로 나뉘었습니다.

ClusterRole은 아래 세 가지로 쓸 수 있습니다.

1. 네임스페이스 리소스에 대한 권한을 정의하고, 개별 네임스페이스 안에서 부여
2. 네임스페이스 리소스에 대한 권한을 정의하고, 모든 네임스페이스에 걸쳐 부여
3. 클러스터 범위 리소스에 대한 권한을 정의

![Role과 ClusterRole — Role은 한 네임스페이스 안, ClusterRole은 네임스페이스 밖에서 세 가지로 쓰인다](images/05_role-clusterrole.svg)

네임스페이스 안에서 롤을 정의하려면 Role을, 클러스터 전체에 걸쳐 정의하려면 ClusterRole을 씁니다. 아래는 `default` 네임스페이스에서 파드 읽기 권한을 주는 Role입니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: pod-reader
rules:
- apiGroups: [""] # "" indicates the core API group
  resources: ["pods"]
  verbs: ["get", "watch", "list"]
```

ClusterRole로도 Role과 같은 권한을 줄 수 있고, 클러스터 범위이므로 노드 같은 클러스터 범위 리소스, `/healthz` 같은 비리소스 엔드포인트, 모든 네임스페이스의 파드(예: `kubectl get pods --all-namespaces`)에 대한 접근도 줄 수 있습니다. 아래 ClusterRole은 어떻게 바인딩하느냐에 따라 특정 네임스페이스나 모든 네임스페이스의 Secret 읽기 권한을 줍니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  # "namespace" omitted since ClusterRoles are not namespaced
  name: secret-reader
rules:
- apiGroups: [""]
  #
  # at the HTTP level, the name of the resource for accessing Secret
  # objects is "secrets"
  resources: ["secrets"]
  verbs: ["get", "watch", "list"]
```

Role과 ClusterRole의 이름은 유효한 [path segment name](https://kubernetes.io/docs/concepts/overview/working-with-objects/names#path-segment-names)이어야 합니다.

## RoleBinding과 ClusterRoleBinding

롤 바인딩은 롤에 정의한 권한을 사용자나 사용자 집합에 부여합니다. 바인딩은 주체(subjects) 목록과 부여할 롤에 대한 참조(`roleRef`)를 담습니다. RoleBinding은 특정 네임스페이스 안에서, ClusterRoleBinding은 클러스터 전체에 권한을 줍니다.

RoleBinding은 같은 네임스페이스의 Role을 참조하거나, ClusterRole을 참조해 RoleBinding의 네임스페이스에 묶을 수 있습니다. 모든 네임스페이스에 묶으려면 ClusterRoleBinding을 씁니다.

먼저 `default`에서 사용자 jane에게 pod-reader Role을 주는 RoleBinding입니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
# This role binding allows "jane" to read pods in the "default" namespace.
# You need to already have a Role named "pod-reader" in that namespace.
kind: RoleBinding
metadata:
  name: read-pods
  namespace: default
subjects:
# You can specify more than one "subject"
- kind: User
  name: jane # "name" is case sensitive
  apiGroup: rbac.authorization.k8s.io
roleRef:
  # "roleRef" specifies the binding to a Role / ClusterRole
  kind: Role #this must be Role or ClusterRole
  name: pod-reader # this must match the name of the Role or ClusterRole you wish to bind to
  apiGroup: rbac.authorization.k8s.io
```

다음은 ClusterRole을 참조하는 RoleBinding입니다. RoleBinding의 네임스페이스가 `development`이므로 dave는 `development`의 Secret만 읽을 수 있습니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
# This role binding allows "dave" to read secrets in the "development" namespace.
# You need to already have a ClusterRole named "secret-reader".
kind: RoleBinding
metadata:
  name: read-secrets
  #
  # The namespace of the RoleBinding determines where the permissions are granted.
  # This only grants permissions within the "development" namespace.
  namespace: development
subjects:
- kind: User
  name: dave # Name is case sensitive
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: secret-reader
  apiGroup: rbac.authorization.k8s.io
```

마지막은 manager 그룹에 모든 네임스페이스의 Secret 읽기를 주는 ClusterRoleBinding입니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
# This cluster role binding allows anyone in the "manager" group to read secrets in any namespace.
kind: ClusterRoleBinding
metadata:
  name: read-secrets-global
subjects:
- kind: Group
  name: manager # Name is case sensitive
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: secret-reader
  apiGroup: rbac.authorization.k8s.io
```

![바인딩의 범위 — 같은 secret-reader라도 RoleBinding이면 그 네임스페이스에만, ClusterRoleBinding이면 모든 네임스페이스에 권한이 생긴다](images/06_binding-scope.svg)

dave와 manager는 같은 secret-reader를 받지만 바인딩 종류에 따라 닿는 범위가 다릅니다. ClusterRole을 RoleBinding으로 참조하면 공통 롤을 한 번 정의해 여러 네임스페이스에서 재사용할 수 있습니다.

### 바인딩으로 요청이 인가되는 흐름

jane이 `default`에서 파드를 조회하는 요청을 앞의 인증·인가 흐름에 대입하면 아래 그림과 같습니다.

![RBAC 인가 판단 — jane의 파드 조회는 read-pods와 pod-reader로 허용되고, Secret 조회는 허용하는 규칙이 없어 403으로 거부된다](images/07_rbac-decision.svg)

1. 인증 단계에서 요청의 사용자가 jane으로 정해집니다.
2. RBAC 인가가 jane을 주체로 가진 바인딩을 찾습니다. `default`의 RoleBinding read-pods가 jane을 Role pod-reader에 묶고 있습니다.
3. pod-reader의 규칙에 `pods`에 대한 get, watch, list가 있으므로 요청이 허용됩니다.

두 번째 봉투는 jane이 `default`의 Secret을 조회하는 요청입니다. 허용하는 규칙이 없고 다른 인가 모듈도 허용하지 않으면, 기본 거부에 따라 403이 돌아옵니다.

### roleRef는 바꿀 수 없다

바인딩을 만든 뒤에는 참조하는 Role이나 ClusterRole을 바꿀 수 없습니다. `roleRef`를 바꾸려고 하면 검증 오류가 나고, 바꾸려면 바인딩 오브젝트를 지우고 새로 만들어야 합니다. 이렇게 제한하는 이유는 두 가지입니다.

1. 바인딩의 `update` 권한을 주어도 받은 사람은 주체 목록만 관리하고, 부여되는 롤은 바꿀 수 없습니다.
2. 다른 롤을 묶는 바인딩은 근본적으로 다른 바인딩입니다. 지우고 다시 만들게 해서, 기존 주체 모두에게 새 롤을 주는 것이 맞는지 확인하지 않고 `roleRef`만 바뀌는 일을 막습니다.

![roleRef는 바꿀 수 없다 — 주체 목록은 고칠 수 있지만, 다른 롤을 묶으려면 바인딩을 지우고 새로 만든다](images/08_roleref-immutable.svg)

`kubectl auth reconcile` 명령은 롤을 바꿔야 하면 바인딩을 지우고 다시 만드는 일까지 처리합니다.

## 리소스를 가리키는 방법

RBAC는 API 엔드포인트 URL에 나오는 이름 그대로 리소스를 가리킵니다. Pod라면 `pods`입니다. 파드 로그처럼 하위 리소스(subresource)가 있는 API도 있는데, 파드 로그 요청은 아래와 같습니다.

```text
GET /api/v1/namespaces/{namespace}/pods/{name}/log
```

여기서 `pods`는 네임스페이스 리소스이고 `log`는 `pods`의 하위 리소스입니다. RBAC 롤에서는 리소스와 하위 리소스를 슬래시(`/`)로 구분해 씁니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: pod-and-pod-logs-reader
rules:
- apiGroups: [""]
  resources: ["pods", "pods/log"]
  verbs: ["get", "list"]
```

`resourceNames` 목록으로 특정 인스턴스만 허용할 수도 있습니다. 아래 Role은 이름이 `my-configmap`인 ConfigMap에 대해서만 `get`과 `update`를 허용합니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: default
  name: configmap-updater
rules:
- apiGroups: [""]
  #
  # at the HTTP level, the name of the resource for accessing ConfigMap
  # objects is "configmaps"
  resources: ["configmaps"]
  resourceNames: ["my-configmap"]
  verbs: ["update", "get"]
```

![리소스를 가리키는 규칙 — 하위 리소스는 슬래시로, 특정 인스턴스는 resourceNames로 좁힌다](images/09_resource-rules.svg)

다만 deletecollection과 최상위 create는 이름으로 제한할 수 없습니다. create는 인가 시점에 새 오브젝트의 이름을 모를 수 있기 때문입니다.

와일드카드 `*`도 쓸 수 있지만, 새 리소스나 동사가 생기면 자동으로 허용되므로 최소 권한 원칙에 따라 구체적으로 적는 것이 좋습니다.

## 주체를 가리키는 방법

바인딩은 롤을 주체에 묶고, 주체는 그룹, 사용자, ServiceAccount 중 하나입니다.

- 사용자 이름은 "alice", "bob@example.com", 숫자 ID 같은 문자열입니다. 원하는 형식이 나오도록 [인증 모듈](https://kubernetes.io/docs/reference/access-authn-authz/authentication/)을 설정하는 것은 클러스터 관리자의 몫입니다.
- 그룹 정보도 인증 모듈이 주는 문자열입니다.
- `system:` 접두사는 쿠버네티스 시스템용으로 예약되어 있습니다.
- [ServiceAccount](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/)의 사용자 이름은 `system:serviceaccount:`(단수)로, 그룹 이름은 `system:serviceaccounts:`(복수)로 시작합니다.

![바인딩의 주체 — 사용자, 그룹, ServiceAccount와 system: 접두사가 붙는 특별한 그룹](images/10_subjects.svg)

아래는 `subjects` 부분만 옮긴 예로, 사용자, 그룹, `kube-system`의 default ServiceAccount 순서입니다.

```yaml
subjects:
- kind: User
  name: "alice@example.com"
  apiGroup: rbac.authorization.k8s.io
```

```yaml
subjects:
- kind: Group
  name: "frontend-admins"
  apiGroup: rbac.authorization.k8s.io
```

```yaml
subjects:
- kind: ServiceAccount
  name: default
  namespace: kube-system
```

`system:serviceaccounts:qa`는 qa 네임스페이스의 모든 ServiceAccount, `system:serviceaccounts`는 모든 ServiceAccount, `system:authenticated`는 인증된 모든 사용자, `system:unauthenticated`는 인증받지 않은 모든 사용자입니다. 마지막 두 그룹을 함께 적으면 모든 사용자가 됩니다.

```yaml
subjects:
- kind: Group
  name: system:authenticated
  apiGroup: rbac.authorization.k8s.io
- kind: Group
  name: system:unauthenticated
  apiGroup: rbac.authorization.k8s.io
```

## 기본 롤과 롤 바인딩

API 서버는 기본 ClusterRole과 ClusterRoleBinding을 만들어 두고, 모두 `kubernetes.io/bootstrapping=rbac-defaults` 레이블을 붙입니다. `system:` 접두사가 붙은 것은 컨트롤 플레인이 직접 관리하는 리소스여서, 수정하면 클러스터가 동작하지 않을 수 있습니다. API 서버는 시작할 때마다 기본 롤에 빠진 권한과 기본 바인딩에 빠진 주체를 채워 넣습니다(auto-reconciliation). 빼려면 `rbac.authorization.kubernetes.io/autoupdate` 어노테이션을 `false`로 둡니다.

### 사용자용 롤: cluster-admin, admin, edit, view

`system:` 접두사가 없는 기본 ClusterRole은 사용자에게 주기 위한 롤입니다.

| 기본 ClusterRole | 기본 ClusterRoleBinding | 설명 |
|---|---|---|
| cluster-admin | system:masters 그룹 | 모든 리소스에 모든 동작을 허용하는 슈퍼유저 권한. RoleBinding으로 쓰면 그 네임스페이스와 네임스페이스 자체를 완전히 제어 |
| admin | 없음 | 네임스페이스 안 대부분의 리소스를 읽고 쓰며 Role과 RoleBinding도 만듦. 리소스 쿼터와 네임스페이스 자체는 쓰지 못함 |
| edit | 없음 | 대부분의 오브젝트를 읽고 씀. Role과 RoleBinding은 못 봄. Secret 접근과 어떤 ServiceAccount로든 파드 실행이 가능해 그 권한을 얻는 데 쓰일 수 있음 |
| view | 없음 | 대부분의 오브젝트를 읽기만 함. Role, RoleBinding, Secret은 못 봄(Secret은 ServiceAccount 자격 증명으로 이어져 권한 상승이 되므로) |

admin과 edit은 Kubernetes v1.22 이후 만든 클러스터에서 EndpointSlice 쓰기도 허용하지 않습니다.

![사용자용 기본 ClusterRole — view, edit, admin, cluster-admin이 할 수 있는 일과 못 하는 일](images/11_user-facing-roles.svg)

view, edit, admin은 기본 바인딩 없이 준비되어 있어서 필요한 네임스페이스에 RoleBinding으로 묶어 씁니다. 세 롤은 ClusterRole 집계(aggregation)를 써서, 아래 레이블을 붙인 ClusterRole을 만들면 그 규칙(예: 커스텀 리소스)이 더해집니다.

```yaml
metadata:
  labels:
    rbac.authorization.k8s.io/aggregate-to-admin: "true"
    rbac.authorization.k8s.io/aggregate-to-edit: "true"
    rbac.authorization.k8s.io/aggregate-to-view: "true"
```

### ServiceAccount 권한

기본 정책은 `kube-system` 밖의 ServiceAccount에 API discovery 롤 외에는 권한을 주지 않습니다. 가장 안전한 방법은 파드 스펙에 `serviceAccountName`을 적고, 애플리케이션 전용 ServiceAccount에 롤을 주는 것입니다. 아래는 "my-namespace"의 "my-sa"에 view를 묶는 예입니다.

```bash
kubectl create rolebinding my-sa-view \
  --clusterrole=view \
  --serviceaccount=my-namespace:my-sa \
  --namespace=my-namespace
```

`serviceAccountName`을 적지 않은 파드는 "default" ServiceAccount를 쓰므로, default에 준 권한은 그런 파드 모두가 쓰게 됩니다.

## 권한 상승 방지

RBAC API는 롤이나 바인딩을 고쳐 권한을 높이는 것을 막고, API 수준에서 강제하므로 RBAC 인가자를 쓰지 않아도 적용됩니다.

- 롤을 만들거나 고치려면, 그 롤에 담긴 권한을 같은 범위에서 이미 모두 가지고 있거나, `rbac.authorization.k8s.io` API 그룹의 `roles`·`clusterroles`에 대한 `escalate` 동사를 명시적으로 허락받아야 합니다.
- 롤 바인딩을 만들거나 고치려면, 참조하는 롤에 담긴 권한을 같은 범위에서 이미 모두 가지고 있거나, 그 롤에 대한 `bind` 동사를 허락받아야 합니다.

예를 들어 `user-1`이 클러스터 전체에서 Secret을 list할 수 없다면, 그 권한을 담은 ClusterRole을 만들 수도 없고, 그 권한을 주는 롤에 대한 ClusterRoleBinding을 만들 수도 없습니다.

![권한 상승 방지 — 롤과 바인딩은 이미 가진 권한 안에서만, 아니면 escalate나 bind 동사가 있을 때만 만들 수 있다](images/12_escalation-prevention.svg)

아래는 `user-1`이 `user-1-namespace`에서 다른 사용자에게 admin, edit, view를 줄 수 있게, RoleBinding `create`와 세 ClusterRole에 대한 `bind`를 허용하는 예입니다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: role-grantor
rules:
- apiGroups: ["rbac.authorization.k8s.io"]
  resources: ["rolebindings"]
  verbs: ["create"]
- apiGroups: ["rbac.authorization.k8s.io"]
  resources: ["clusterroles"]
  verbs: ["bind"]
  # omit resourceNames to allow binding any ClusterRole
  resourceNames: ["admin","edit","view"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: role-grantor-binding
  namespace: user-1-namespace
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: role-grantor
subjects:
- apiGroup: rbac.authorization.k8s.io
  kind: User
  name: user-1
```

권한 상승 방지 때문에, 처음 롤과 바인딩을 만들 때는 처음 사용자가 아직 가지지 않은 권한을 줘야 하는 문제가 생깁니다. 이때는 기본 바인딩으로 cluster-admin에 묶인 `system:masters` 그룹의 자격 증명을 씁니다.

## 명령으로 만들고 kubectl auth can-i로 확인하기

롤과 바인딩은 kubectl 명령으로도 만들 수 있습니다.

```bash
kubectl create role pod-reader --verb=get --verb=list --verb=watch --resource=pods
kubectl create clusterrole pod-reader --verb=get,list,watch --resource=pods
kubectl create rolebinding bob-admin-binding --clusterrole=admin --user=bob --namespace=acme
kubectl create clusterrolebinding root-cluster-admin-binding --clusterrole=cluster-admin --user=root
```

권한이 의도대로 들어갔는지는 `kubectl auth can-i`로 확인합니다. `SelfSubjectAccessReview` API로 현재 사용자가 그 동작을 할 수 있는지 인가 계층에 묻고, 어떤 인가 모드에서든 동작합니다.

아래 출력은 앞 실습과는 무관한 Authorization 페이지의 예시이고, 네임스페이스 이름 `dev`·`prod`도 앞 실습 클러스터의 것이 아닙니다.

```text
$ kubectl auth can-i create deployments --namespace dev
yes

$ kubectl auth can-i create deployments --namespace prod
no
```

관리자는 사용자 가장(impersonation)과 함께 써서 다른 사용자의 권한을 볼 수 있습니다.

```text
$ kubectl auth can-i list secrets --namespace dev --as dave
no

$ kubectl auth can-i list pods \
    --namespace target \
    --as system:serviceaccount:dev:dev-sa
yes
```

![kubectl auth can-i — SelfSubjectAccessReview로 인가 계층에 묻고 yes나 no를 받는다](images/13_auth-can-i.svg)

`kubectl auth can-i`는 동작을 실행하지 않고 SelfSubjectAccessReview로 인가 결과만 받습니다. 같은 `authorization.k8s.io` API 그룹에는 다른 사용자에 대해 묻는 SubjectAccessReview, 한 네임스페이스에서 할 수 있는 동작 목록을 돌려주는 SelfSubjectRulesReview 등도 있습니다.

오늘은 네임스페이스로 리소스 이름의 범위를 나누는 방법과, API 요청이 인증을 거쳐 RBAC로 인가되는 과정에 대해 정리하였습니다. Role과 ClusterRole이 무엇을 할 수 있는지를 정하고, RoleBinding과 ClusterRoleBinding이 누구에게 어디까지 줄지를 정한다는 점을 나눠서 보면 바인딩 조합이 덜 헷갈리는 것 같습니다. 권한을 주고 나서는 `kubectl auth can-i`로 의도한 범위만 열렸는지 확인하는 습관을 들이면 좋을 것 같습니다.

참고 문서: [Namespaces](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/), [Using RBAC Authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/), [Authorization](https://kubernetes.io/docs/reference/access-authn-authz/authorization/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
