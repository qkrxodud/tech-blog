---
title: "kubectl apply에서 파드가 뜨기까지: 선언형과 조정 루프"
tags: ["Kubernetes", "kubectl", "쿠버네티스 오브젝트", "선언형", "컨트롤러"]
summary: "쿠버네티스 공식 문서를 따라 오브젝트의 spec과 status, 매니페스트와 필수 필드, kubectl의 세 가지 오브젝트 관리 방식, 의도한 상태를 맞춰 가는 컨트롤러의 조정 루프를 정리하고 kubectl apply로 파드가 뜨는 과정을 확인합니다."
---

이전에 [클러스터 구성 요소: 컨트롤 플레인과 노드](../k8s-cluster-components/)에 대해 작성하였습니다. 그 글에서는 클러스터를 이루는 컴포넌트를 하나씩 살펴봤고, 이번 글에서는 쿠버네티스 공식 문서의 [Objects In Kubernetes](https://kubernetes.io/docs/concepts/overview/working-with-objects/), [Kubernetes Object Management](https://kubernetes.io/docs/concepts/overview/working-with-objects/object-management/), [Controllers](https://kubernetes.io/docs/concepts/architecture/controller/) 페이지를 읽습니다. `kubectl apply`로 보낸 매니페스트가 어떻게 클러스터의 의도한 상태가 되고, 컨트롤러가 그 상태를 어떻게 맞춰 가는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 쿠버네티스 오브젝트와 spec·status
- 매니페스트와 필수 필드, 서버 측 필드 검증
- 오브젝트 관리 방식: 명령형 커맨드, 명령형 오브젝트 구성, 선언형 오브젝트 구성
- 컨트롤러와 컨트롤 루프
- kubectl apply부터 파드 실행까지 확인하기

## 쿠버네티스 오브젝트는 의도의 기록이다

쿠버네티스 오브젝트는 쿠버네티스 시스템 안에 영속적으로 남는 엔티티이고, 쿠버네티스는 이 엔티티로 클러스터의 상태를 나타냅니다. 구체적으로는 아래와 같은 것을 기술할 수 있습니다.

- 어떤 컨테이너화된 애플리케이션이 (어느 노드에서) 실행 중인지
- 그 애플리케이션이 쓸 수 있는 리소스
- 재시작 정책, 업그레이드, 장애 허용 같은 애플리케이션 동작에 관한 정책

공식 문서는 오브젝트를 "의도의 기록(record of intent)"이라고 부릅니다. 오브젝트를 만들면 쿠버네티스 시스템은 그 오브젝트가 존재하도록 계속 일합니다. 오브젝트를 만드는 것은 클러스터의 워크로드가 어떤 모습이기를 원하는지 쿠버네티스에 알려 주는 일이고, 이것이 클러스터의 의도한 상태(desired state)입니다.

오브젝트를 만들고, 고치고, 지우려면 쿠버네티스 API를 써야 합니다. `kubectl` 명령줄 도구를 쓰면 CLI가 필요한 API 호출을 대신 해 주고, 직접 만든 프로그램에서는 [클라이언트 라이브러리](https://kubernetes.io/docs/reference/using-api/client-libraries/)로 쿠버네티스 API를 쓸 수 있습니다.

![쿠버네티스 오브젝트 — kubectl과 클라이언트 라이브러리가 쿠버네티스 API로 오브젝트를 만들고, 오브젝트는 의도한 상태로 남는다](images/01_object-record-of-intent.svg)

그림처럼 어느 쪽이든 쿠버네티스 API를 거쳐 오브젝트를 만들고, 오브젝트는 의도의 기록으로 남습니다.

### spec과 status

거의 모든 쿠버네티스 오브젝트에는 오브젝트의 구성을 다루는 두 개의 중첩 필드, `spec`과 `status`가 있습니다. `spec`이 있는 오브젝트는 만들 때 이 필드를 채워서 리소스가 갖기를 원하는 특성, 즉 의도한 상태를 기술해야 합니다.

`status`는 오브젝트의 현재 상태(current state)를 나타내고, 쿠버네티스 시스템과 그 컴포넌트가 채우고 갱신합니다. 쿠버네티스 컨트롤 플레인은 모든 오브젝트의 실제 상태가 사용자가 준 의도한 상태와 맞도록 끊임없이, 능동적으로 관리합니다.

예를 들어 Deployment는 클러스터에서 실행되는 애플리케이션을 나타낼 수 있는 오브젝트입니다. Deployment를 만들 때 `spec`에 애플리케이션 복제본 세 개가 실행되기를 원한다고 적을 수 있습니다. 쿠버네티스 시스템은 Deployment의 spec을 읽고 애플리케이션 인스턴스 세 개를 시작하며, spec에 맞게 status를 갱신합니다. 그중 하나가 실패하면(status가 바뀌면) 쿠버네티스 시스템은 spec과 status의 차이에 대응해 바로잡는데, 이 경우에는 대체 인스턴스를 시작합니다.

![spec과 status — 인스턴스 하나가 실패하면 spec과 status의 차이를 보고 대체 인스턴스를 시작한다](images/02_spec-status.svg)

그림은 인스턴스 하나가 실패해 status가 바뀌고, 대체 인스턴스가 시작되어 다시 spec과 맞춰지는 흐름입니다. spec, status, metadata에 대한 자세한 내용은 [Kubernetes API Conventions](https://git.k8s.io/community/contributors/devel/sig-architecture/api-conventions.md)에 있습니다.

## 매니페스트로 오브젝트 기술하기

오브젝트를 만들 때는 의도한 상태를 기술하는 spec과 이름 같은 기본 정보를 함께 줘야 합니다. 쿠버네티스 API로 오브젝트를 만들 때는(직접이든 `kubectl`을 통해서든) API 요청 본문에 이 정보가 JSON으로 들어 있어야 합니다.

보통은 매니페스트(manifest)라는 파일로 `kubectl`에 이 정보를 줍니다. 관례상 매니페스트는 YAML로 쓰고, JSON을 써도 됩니다. `kubectl` 같은 도구는 HTTP로 API 요청을 보낼 때 매니페스트의 정보를 JSON이나 다른 지원되는 직렬화 형식으로 바꿉니다.

아래는 Deployment에 필요한 필드와 spec을 보여 주는 예시 매니페스트입니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx-deployment
spec:
  selector:
    matchLabels:
      app: nginx
  replicas: 2 # tells deployment to run 2 pods matching the template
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

이런 매니페스트로 Deployment를 만드는 방법 하나는 [`kubectl apply`](https://kubernetes.io/docs/reference/generated/kubectl/kubectl-commands#apply) 명령에 `.yaml` 파일을 인자로 넘기는 것입니다.

```bash
kubectl apply -f https://k8s.io/examples/application/deployment.yaml
```

출력은 아래와 비슷합니다.

```text
deployment.apps/nginx-deployment created
```

![매니페스트가 API 요청이 되기까지 — kubectl이 YAML을 JSON으로 바꿔 HTTP 요청 본문에 담아 보낸다](images/03_manifest-to-api.svg)

오브젝트가 만들어지면 그림 끝의 `deployment.apps/nginx-deployment created`가 돌아옵니다.

### 필수 필드

만들려는 오브젝트의 매니페스트(YAML 또는 JSON 파일)에는 아래 필드 값을 채워야 합니다.

- `apiVersion`: 이 오브젝트를 만들 때 쓰는 쿠버네티스 API 버전
- `kind`: 만들려는 오브젝트의 종류
- `metadata`: 오브젝트를 고유하게 식별하는 데이터. `name` 문자열, `UID`, 선택 사항인 `namespace`가 들어갑니다.
- `spec`: 오브젝트에 원하는 상태

![필수 필드 — nginx-deployment 매니페스트를 apiVersion, kind, metadata, spec으로 나눠 본다](images/04_required-fields.svg)

그림은 위 nginx-deployment 매니페스트를 네 필드로 나눠 본 것입니다. `spec`의 정확한 형식은 오브젝트마다 다르고, 그 오브젝트에 맞는 중첩 필드를 담습니다. 만들 수 있는 모든 오브젝트의 spec 형식은 [Kubernetes API Reference](https://kubernetes.io/docs/reference/kubernetes-api/)에서 찾을 수 있습니다.

예를 들어 Pod API 레퍼런스의 [`spec` 필드](https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/pod-v1/#PodSpec)는 파드와 그 의도한 상태(파드 안 컨테이너마다의 컨테이너 이미지 이름 등)를 지정합니다. StatefulSet API의 [`spec` 필드](https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/stateful-set-v1/#StatefulSetSpec)는 StatefulSet과 그 의도한 상태를 지정하고, 그 안에 파드 오브젝트의 [템플릿](https://kubernetes.io/docs/concepts/workloads/pods/#pod-templates)이 들어 있습니다. 이 템플릿은 StatefulSet 컨트롤러가 StatefulSet 명세를 충족하려고 만들 파드를 기술합니다.

오브젝트 종류마다 `.status`도 다를 수 있고, 각 종류의 `.status` 구조와 내용 역시 API 레퍼런스 페이지에 있습니다. YAML 구성 파일을 쓰는 방법은 [Kubernetes Configuration Best Practices](https://kubernetes.io/blog/2025/11/25/configuration-good-practices/)에 더 있습니다.

### 서버 측 필드 검증

쿠버네티스 v1.25부터 API 서버는 오브젝트에서 알 수 없는 필드나 중복된 필드를 찾아내는 서버 측 [필드 검증](https://kubernetes.io/docs/reference/using-api/api-concepts/#field-validation)을 제공합니다. `kubectl --validate`의 모든 기능을 서버 쪽에서 제공하는 것입니다.

`kubectl`은 `--validate` 플래그로 필드 검증 수준을 정합니다. `ignore`, `warn`, `strict` 값을 받고, `true`(`strict`와 같음)와 `false`(`ignore`와 같음)도 받습니다. `kubectl`의 기본값은 `--validate=true`입니다.

- `Strict`: 엄격한 필드 검증으로, 검증에 실패하면 오류가 납니다.
- `Warn`: 필드 검증은 하지만, 요청을 실패시키지 않고 오류를 경고로 보여 줍니다.
- `Ignore`: 서버 측 필드 검증을 하지 않습니다.

![서버 측 필드 검증 — 알 수 없는 필드가 든 요청을 Strict, Warn, Ignore가 어떻게 다루는가](images/05_field-validation.svg)

그림은 알 수 없는 필드가 든 같은 요청을 세 수준이 다루는 모습입니다. `kubectl`이 필드 검증을 지원하는 API 서버에 연결할 수 없으면 클라이언트 측 검증으로 돌아갑니다. 쿠버네티스 1.27 이후 버전은 항상 필드 검증을 제공하고, 그보다 오래된 클러스터라면 해당 버전의 문서를 확인해야 합니다.

## 오브젝트를 관리하는 세 가지 방법

`kubectl`은 쿠버네티스 오브젝트를 만들고 관리하는 여러 방법을 지원합니다. 공식 문서가 먼저 경고하는 것은 한 오브젝트는 한 가지 방법으로만 관리해야 한다는 점입니다. 같은 오브젝트에 여러 방법을 섞어 쓰면 동작이 정의되지 않습니다(undefined behavior). 오브젝트를 kubectl로 관리하는 자세한 방법은 [Kubectl book](https://kubectl.docs.kubernetes.io)에 있습니다.

| 관리 방법 | 다루는 대상 | 권장 환경 | 지원하는 작성자 | 학습 곡선 |
|---|---|---|---|---|
| 명령형 커맨드 | 라이브 오브젝트 | 개발 프로젝트 | 1+ | 가장 낮음 |
| 명령형 오브젝트 구성 | 개별 파일 | 프로덕션 프로젝트 | 1 | 보통 |
| 선언형 오브젝트 구성 | 파일 디렉터리 | 프로덕션 프로젝트 | 1+ | 가장 높음 |

![오브젝트 관리 방법 세 가지 — kubectl에 무엇을 넘기고, 동작은 누가 정하는가](images/06_management-techniques.svg)

그림처럼 세 방법은 kubectl에 무엇을 넘기는지, 동작을 누가 정하는지가 다릅니다.

### 명령형 커맨드

명령형 커맨드(imperative commands)를 쓰면 사용자가 클러스터의 라이브 오브젝트를 직접 다룹니다. 사용자는 `kubectl` 명령에 인자나 플래그로 동작을 줍니다. 처음 시작하거나 클러스터에서 일회성 작업을 할 때 권장하는 방법이고, 라이브 오브젝트를 직접 다루기 때문에 이전 구성의 이력이 남지 않습니다.

아래는 Deployment 오브젝트를 만들어 nginx 컨테이너 인스턴스를 실행하는 예입니다.

```bash
kubectl create deployment nginx --image nginx
```

오브젝트 구성 방식과 비교한 장단점은 아래와 같습니다.

- 장점: 명령이 하나의 동작 단어로 표현되고, 한 단계만으로 클러스터를 바꿀 수 있습니다.
- 단점: 변경 리뷰 절차와 연동되지 않고, 변경에 대한 감사 기록(audit trail)이 남지 않습니다. 라이브 상태 말고는 기록의 출처가 없고, 새 오브젝트를 만들 템플릿도 되지 않습니다.

### 명령형 오브젝트 구성

명령형 오브젝트 구성(imperative object configuration)에서는 kubectl 명령에 동작(create, replace 등), 선택 플래그, 그리고 최소 하나의 파일 이름을 지정합니다. 지정한 파일에는 YAML이나 JSON 형식으로 오브젝트의 전체 정의가 들어 있어야 합니다. 오브젝트 정의는 [API 레퍼런스](https://kubernetes.io/docs/reference/kubernetes-api/)에서 자세히 볼 수 있습니다.

구성 파일에 정의된 오브젝트를 만듭니다.

```bash
kubectl create -f nginx.yaml
```

두 구성 파일에 정의된 오브젝트를 지웁니다.

```bash
kubectl delete -f nginx.yaml -f redis.yaml
```

라이브 구성을 덮어써서 구성 파일에 정의된 오브젝트를 업데이트합니다.

```bash
kubectl replace -f nginx.yaml
```

여기서 주의할 것은 명령형 `replace` 명령이 기존 spec을 새로 준 spec으로 바꾸면서, 구성 파일에 없는 오브젝트 변경을 모두 버린다는 점입니다. 그래서 spec이 구성 파일과 별개로 갱신되는 리소스 종류에는 이 방식을 쓰면 안 됩니다. 예를 들어 `LoadBalancer` 타입 Service는 클러스터가 구성과 별개로 `externalIPs` 필드를 갱신합니다.

명령형 커맨드와 비교한 장단점은 아래와 같습니다.

- 장점: 오브젝트 구성을 Git 같은 소스 관리 시스템에 저장할 수 있고, push 전 변경 리뷰나 감사 기록 같은 절차와 연동할 수 있으며, 새 오브젝트를 만들 템플릿이 됩니다.
- 단점: 오브젝트 스키마를 기본적으로 이해해야 하고, YAML 파일을 쓰는 단계가 더 필요합니다.

선언형 오브젝트 구성과 비교한 장단점은 아래와 같습니다.

- 장점: 동작이 더 단순해서 이해하기 쉽고, 쿠버네티스 1.5 버전 기준으로 더 성숙했습니다.
- 단점: 디렉터리가 아니라 파일에서 가장 잘 동작합니다. 라이브 오브젝트에 한 변경은 구성 파일에 반영해 두지 않으면 다음 replace 때 사라집니다.

### 선언형 오브젝트 구성

선언형 오브젝트 구성(declarative object configuration)에서는 사용자가 로컬에 저장된 오브젝트 구성 파일을 다루지만, 파일에 어떤 동작을 할지는 정하지 않습니다. 만들기, 업데이트, 지우기 동작은 `kubectl`이 오브젝트마다 자동으로 알아냅니다. 그래서 오브젝트마다 필요한 동작이 다를 수 있는 디렉터리 단위로 작업할 수 있습니다.

선언형 오브젝트 구성은 다른 작성자가 한 변경을, 그 변경이 구성 파일에 병합되지 않았더라도 유지합니다. 오브젝트 구성 전체를 바꾸는 `replace` API 동작 대신, 관찰된 차이만 쓰는 `patch` API 동작을 쓰기 때문입니다.

![replace와 patch — 구성 파일에 없는 변경을 replace는 버리고, apply의 patch는 남긴다](images/07_replace-vs-patch.svg)

그림 위쪽의 `replace`는 클러스터가 따로 갱신한 `externalIPs`를 지우고, 아래쪽 `apply`는 차이만 `patch`로 써서 그 값을 남깁니다.

아래는 `configs` 디렉터리의 모든 오브젝트 구성 파일을 처리해 라이브 오브젝트를 만들거나 patch하는 예입니다. 먼저 `diff`로 어떤 변경이 생길지 본 뒤 apply할 수 있습니다.

```bash
kubectl diff -f configs/
kubectl apply -f configs/
```

디렉터리를 재귀적으로 처리하려면 아래와 같이 합니다.

```bash
kubectl diff -R -f configs/
kubectl apply -R -f configs/
```

명령형 오브젝트 구성과 비교한 장단점은 아래와 같습니다.

- 장점: 라이브 오브젝트에 직접 한 변경이 구성 파일에 병합되지 않아도 유지됩니다. 디렉터리 단위 작업과, 오브젝트마다 동작 종류(create, patch, delete)를 자동으로 알아내는 일을 더 잘 지원합니다.
- 단점: 결과가 예상과 다를 때 디버깅하고 이해하기 어렵습니다. diff를 이용한 부분 업데이트는 복잡한 병합·패치 동작을 만듭니다.

## 컨트롤러와 컨트롤 루프

로봇공학과 자동화에서 컨트롤 루프(control loop)는 시스템의 상태를 조절하는, 끝나지 않는 루프입니다. 이 글 제목의 조정 루프가 이 컨트롤 루프입니다. 공식 문서는 실내 온도 조절기를 예로 듭니다. 온도를 설정하는 것은 온도 조절기에 의도한 상태를 알려 주는 것이고, 실제 실내 온도가 현재 상태입니다. 온도 조절기는 장비를 켜거나 꺼서 현재 상태를 의도한 상태에 가깝게 만듭니다.

쿠버네티스에서 컨트롤러는 클러스터의 상태를 지켜보다가 필요한 곳에 변경을 만들거나 요청하는 컨트롤 루프입니다. 컨트롤러마다 현재 클러스터 상태를 의도한 상태에 더 가깝게 옮기려고 합니다.

![컨트롤 루프 — 현재 상태를 보고, 의도한 상태와 비교하고, 차이를 줄이는 변경을 만든다](images/08_control-loop.svg)

그림의 봉투는 관찰, 비교, 변경의 세 단계를 끝없이 돕니다. 온도 조절기라면 장비를 켜거나 끄는 일이고, 쿠버네티스 컨트롤러라면 API 서버에 변경을 요청하는 일입니다.

### 컨트롤러 패턴

컨트롤러는 최소 하나의 쿠버네티스 리소스 종류를 추적합니다. 이 오브젝트들에는 의도한 상태를 나타내는 spec 필드가 있고, 그 리소스의 컨트롤러가 현재 상태를 의도한 상태에 가깝게 만드는 책임을 집니다. 컨트롤러가 직접 동작을 수행할 수도 있지만, 쿠버네티스에서는 보통 API 서버에 메시지를 보내 유용한 부수 효과를 일으킵니다.

### API 서버를 통한 제어

Job 컨트롤러는 쿠버네티스에 내장된 컨트롤러의 예입니다. 내장 컨트롤러는 클러스터 API 서버와 상호작용해 상태를 관리합니다. Job은 파드 하나 또는 여러 개를 실행해 작업을 수행하고 멈추는 쿠버네티스 리소스입니다. 파드 오브젝트는 스케줄되고 나면 kubelet의 의도한 상태 일부가 됩니다.

Job 컨트롤러는 새 작업을 보면, 클러스터 어딘가에서 노드들의 kubelet이 작업을 끝내기에 맞는 수의 파드를 실행하고 있도록 합니다. Job 컨트롤러는 파드나 컨테이너를 직접 실행하지 않고, API 서버에 파드를 만들거나 지우라고 알립니다. 그러면 컨트롤 플레인의 다른 컴포넌트가 새 정보(스케줄하고 실행할 새 파드가 있다는 것)에 따라 움직이고, 결국 작업이 끝납니다.

새 Job을 만들면 의도한 상태는 그 Job이 완료되는 것입니다. Job 컨트롤러는 작업을 하는 파드를 만들어 현재 상태를 의도한 상태에 가깝게 만듭니다. 컨트롤러는 자신을 구성하는 오브젝트도 갱신합니다. Job의 작업이 끝나면 Job 컨트롤러가 그 Job 오브젝트를 `Finished`로 표시합니다. 공식 문서는 이를 방이 설정한 온도에 도달했음을 알리려고 불을 끄는 온도 조절기에 빗댑니다.

![API 서버를 통한 제어 — Job 컨트롤러는 API 서버에 파드를 만들라고 알리고, 스케줄러와 kubelet이 실행한 뒤 Job을 Finished로 표시한다](images/09_job-controller.svg)

그림에서 Job 컨트롤러는 API 서버하고만 이야기하고, 파드를 노드에 배정하고 실행하는 일은 이전 글에서 본 kube-scheduler와 kubelet이 맡습니다.

### 직접 제어

Job과 달리 클러스터 밖의 것을 바꿔야 하는 컨트롤러도 있습니다. 예를 들어 클러스터에 노드가 충분하도록 하는 컨트롤 루프라면, 필요할 때 새 노드를 준비하려고 현재 클러스터 밖의 무언가가 필요합니다. 외부 상태와 상호작용하는 컨트롤러는 API 서버에서 의도한 상태를 찾고, 외부 시스템과 직접 통신해 현재 상태를 거기에 가깝게 맞춥니다. 실제로 클러스터의 노드를 수평 확장하는 [컨트롤러](https://github.com/kubernetes/autoscaler/)가 있습니다.

여기서 중요한 점은 컨트롤러가 의도한 상태를 이루려고 변경을 만든 뒤, 현재 상태를 클러스터의 API 서버에 다시 보고한다는 것입니다. 다른 컨트롤 루프는 그 보고된 데이터를 관찰해 자기 동작을 할 수 있습니다.

![직접 제어 — 컨트롤러가 API 서버에서 의도한 상태를 읽고, 외부 시스템을 바꾼 뒤 현재 상태를 보고한다](images/10_direct-control.svg)

온도 조절기 예로 보면, 방이 아주 추울 때 다른 컨트롤러가 동파 방지 히터를 켤 수도 있습니다. 쿠버네티스 클러스터에서는 컨트롤 플레인이 [쿠버네티스를 확장](https://kubernetes.io/docs/concepts/extend-kubernetes/)하는 방식으로 IP 주소 관리 도구, 스토리지 서비스, 클라우드 공급자 API 같은 서비스와 간접적으로 함께 일합니다.

### 의도한 상태와 현재 상태

쿠버네티스는 시스템을 클라우드 네이티브 관점으로 보고, 끊임없는 변화를 다룰 수 있습니다. 작업이 진행되고 컨트롤 루프가 장애를 자동으로 고치면서 클러스터는 언제든 바뀔 수 있습니다. 그래서 클러스터는 안정된 상태에 끝내 도달하지 않을 수도 있습니다. 클러스터의 컨트롤러가 실행 중이고 유용한 변경을 만들 수 있는 한, 전체 상태가 안정적인지는 중요하지 않습니다.

### 설계

쿠버네티스는 설계 원칙으로, 클러스터 상태의 특정 측면을 하나씩 관리하는 컨트롤러를 많이 씁니다. 보통 한 컨트롤 루프(컨트롤러)는 한 종류의 리소스를 의도한 상태로 쓰고, 그 상태를 이루려고 다른 종류의 리소스를 관리합니다. 예를 들어 Job 컨트롤러는 Job 오브젝트(새 작업을 찾으려고)와 파드 오브젝트(Job을 실행하고, 작업이 끝났는지 보려고)를 추적합니다. 이때 Job은 다른 무언가가 만들고, Job 컨트롤러는 파드를 만듭니다.

서로 얽힌 하나의 거대한 컨트롤 루프 묶음보다 단순한 컨트롤러 여러 개를 두는 편이 낫습니다. 컨트롤러는 실패할 수 있고, 쿠버네티스는 그것을 감안하도록 설계되었습니다.

같은 종류의 오브젝트를 만들거나 갱신하는 컨트롤러가 여럿일 수도 있습니다. 쿠버네티스 컨트롤러는 자신을 제어하는 리소스에 연결된 리소스에만 주의를 기울입니다. 예를 들어 Deployment와 Job은 둘 다 파드를 만들지만, Job 컨트롤러는 Deployment가 만든 파드를 지우지 않습니다. 컨트롤러가 그 파드들을 구분할 수 있는 정보(레이블)가 있기 때문입니다.

![같은 파드를 만드는 두 컨트롤러 — 레이블로 자기 파드만 본다](images/11_controllers-labels.svg)

그림에서 Deployment 컨트롤러와 Job 컨트롤러는 모두 파드를 만들지만, 각자 레이블로 연결된 자기 파드만 봅니다. 그림의 레이블 값과 파드 수는 예시입니다.

### 컨트롤러를 실행하는 방법

쿠버네티스에는 kube-controller-manager 안에서 실행되는 내장 컨트롤러 묶음이 있고, 이들이 중요한 핵심 동작을 제공합니다. Deployment 컨트롤러와 Job 컨트롤러가 쿠버네티스에 포함된 내장 컨트롤러의 예입니다. 쿠버네티스는 복원력 있는 컨트롤 플레인을 실행할 수 있게 해 주어서, 내장 컨트롤러 중 하나가 실패해도 컨트롤 플레인의 다른 부분이 그 일을 이어받습니다.

컨트롤 플레인 밖에서 실행되면서 쿠버네티스를 확장하는 컨트롤러도 있고, 원하면 새 컨트롤러를 직접 작성할 수도 있습니다. 직접 만든 컨트롤러는 파드 묶음으로 실행하거나 쿠버네티스 밖에서 실행할 수 있고, 어느 쪽이 맞는지는 그 컨트롤러가 하는 일에 달려 있습니다. 컨트롤러를 직접 작성하려면 [Kubernetes extension patterns](https://kubernetes.io/docs/concepts/extend-kubernetes/#extension-patterns)와 [sample-controller](https://github.com/kubernetes/sample-controller) 저장소를 참고할 수 있습니다.

## kubectl apply부터 파드 실행까지 확인하기

Docker Desktop 단일 노드 클러스터에서 파드 하나를 apply해 보면, 지금까지 정리한 흐름을 명령 출력으로 확인할 수 있습니다. 여기서는 컨트롤러를 거치지 않는 파드를 직접 apply합니다. 앞의 nginx-deployment처럼 Deployment가 파드를 만드는 길은 디플로이먼트를 다루는 글에서 보겠습니다. 아래는 nginx 컨테이너 하나를 실행하는 pod.yaml입니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.30
      ports:
        - containerPort: 80
```

```text
$ kubectl apply -f pod.yaml
pod/web created

$ kubectl get pods
NAME   READY   STATUS              RESTARTS   AGE
web    0/1     ContainerCreating   0          3s
```

`pod/web created`는 API 서버가 파드 오브젝트를 받았다는 뜻입니다. 바로 조회하면 컨테이너가 아직 이미지를 받는 중이라 READY가 `0/1`일 수 있습니다.

```text
$ kubectl describe pod web
...
Events:
  Type    Reason     Age   From               Message
  ----    ------     ----  ----               -------
  Normal  Scheduled  45s   default-scheduler  Successfully assigned default/web to docker-desktop
  Normal  Pulling    44s   kubelet            Pulling image "nginx:1.30"
  Normal  Pulled     38s   kubelet            Successfully pulled image "nginx:1.30" in 6.2s (6.2s including waiting). Image size: 72395241 bytes.
  Normal  Created    38s   kubelet            Container created
  Normal  Started    38s   kubelet            Container started

$ kubectl get pods -o wide
NAME   READY   STATUS    RESTARTS   AGE   IP          NODE             NOMINATED NODE   READINESS GATES
web    1/1     Running   0          40s   10.1.0.12   docker-desktop   <none>           <none>
```

![kubectl apply에서 파드가 뜨기까지 — API 서버가 파드를 저장하고, 스케줄러가 노드를 배정하고, kubelet이 이미지를 받아 컨테이너를 시작한다](images/12_apply-to-pod-events.svg)

Events를 보면 default-scheduler가 파드를 docker-desktop 노드에 배정(Scheduled)한 뒤, 그 노드의 kubelet이 이미지를 받고(Pulling, Pulled) 컨테이너를 만들어 시작(Created, Started)합니다. 스케줄된 파드 오브젝트가 kubelet의 의도한 상태가 되는 순서입니다. 파드의 상태와 생명주기는 다음 글에서 자세히 다룹니다.

이번에는 pod.yaml의 레이블에 `tier: front` 한 줄을 더한 뒤 diff로 바뀔 내용을 보고 다시 apply하면 아래와 같습니다.

```text
$ kubectl diff -f pod.yaml
diff -u -N /tmp/LIVE-1234567890/v1.Pod.default.web /tmp/MERGED-0987654321/v1.Pod.default.web
--- /tmp/LIVE-1234567890/v1.Pod.default.web
+++ /tmp/MERGED-0987654321/v1.Pod.default.web
@@ -6,6 +6,7 @@
   creationTimestamp: "2026-12-18T05:12:40Z"
   labels:
     app: web
+    tier: front
   name: web
   namespace: default

$ kubectl apply -f pod.yaml
pod/web configured
```

`kubectl diff`는 파일을 지금 클러스터에 있는 라이브 오브젝트와 비교해 차이를 보여 줍니다. 다시 apply하면 이번에는 `created`가 아니라 `configured`가 나옵니다. 같은 apply 명령이 처음에는 만들기로, 두 번째에는 업데이트로 동작했습니다. kubectl이 오브젝트마다 동작을 알아낸 결과입니다.

오늘은 `kubectl apply`로 보낸 매니페스트가 쿠버네티스 오브젝트, 즉 의도한 상태로 기록되는 과정과 오브젝트를 관리하는 세 가지 방법, 그리고 컨트롤러가 컨트롤 루프로 현재 상태를 의도한 상태에 맞춰 가는 방식에 대해 정리하였습니다. 컴포넌트들이 API 서버에 기록된 상태를 보고 각자 움직인다는 점을 기억해 두면, 파드가 기대대로 뜨지 않을 때 어느 단계를 볼지 정하기 수월할 것 같습니다.

다음 글에서는 가장 작은 실행 단위인 파드와 그 생명주기에 대해 정리하겠습니다.

참고 문서: [Objects In Kubernetes](https://kubernetes.io/docs/concepts/overview/working-with-objects/), [Kubernetes Object Management](https://kubernetes.io/docs/concepts/overview/working-with-objects/object-management/), [Controllers](https://kubernetes.io/docs/concepts/architecture/controller/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
