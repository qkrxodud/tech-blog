---
title: "오토스케일링: HPA와 metrics-server"
tags: ["Kubernetes", "HPA", "오토스케일링", "metrics-server", "컨트롤러"]
summary: "쿠버네티스 공식 문서를 따라 HPA 제어 루프가 metrics API에서 메트릭을 읽어 원하는 레플리카 수를 계산하는 방법과 안정화 창·behavior 설정, php-apache 부하 실험을 정리합니다."
---

이전에 [프로브: liveness, readiness, startup](../k8s-probes/)에 대해 작성하였습니다. 그 글에서는 kubelet이 컨테이너 상태를 확인하는 프로브를 다뤘는데, 이번 글에서는 쿠버네티스 공식 문서의 [Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)과 [HorizontalPodAutoscaler Walkthrough](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/) 페이지를 읽으며 HPA가 레플리카 수를 정하는 방법을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- HPA가 하는 일과 제어 루프
- metrics API와 metrics-server
- 원하는 레플리카 수 계산식과 준비 안 된 파드·빠진 메트릭 처리
- 파드 준비 상태와 CPU 메트릭
- 안정화 창과 `behavior` 필드
- 롤링 업데이트와 replicas 필드
- 워크스루: php-apache로 부하 실험

## HPA는 파드 수를 늘리고 줄인다

HorizontalPodAutoscaler(HPA)는 Deployment나 StatefulSet 같은 워크로드 리소스를 자동으로 갱신해서, 수요에 맞게 용량을 조정하는 것을 목표로 합니다.

수평 확장(horizontal scaling)은 부하가 늘었을 때 파드를 더 배포하는 방식입니다. 이미 실행 중인 파드에 메모리나 CPU 같은 리소스를 더 할당하는 수직 확장(vertical scaling)과는 다릅니다. 부하가 줄었고 파드 수가 설정한 최솟값보다 많으면, HPA는 워크로드 리소스에 다시 줄이라고 지시합니다.

![수평 확장과 수직 확장 — HPA는 파드 수를 바꾸고, 파드의 리소스를 키우지는 않는다](images/01_horizontal-vs-vertical.svg)

DaemonSet처럼 스케일할 수 없는 오브젝트에는 HPA가 적용되지 않습니다.

HPA는 쿠버네티스 API 리소스와 컨트롤러로 구현되어 있고, 리소스가 컨트롤러의 동작을 정합니다. 컨트롤 플레인의 HPA 컨트롤러는 평균 CPU·메모리 사용률이나 커스텀 메트릭 같은 관측값에 맞춰 대상의 원하는 규모를 주기적으로 조정합니다.

## HPA는 주기적으로 도는 제어 루프다

쿠버네티스는 HPA를 계속 도는 프로세스가 아니라 간헐적으로 실행되는 제어 루프로 구현합니다. 간격은 kube-controller-manager의 `--horizontal-pod-autoscaler-sync-period` 파라미터로 정하고, 기본값은 15초입니다.

주기마다 컨트롤러 매니저는 아래 순서로 움직입니다.

![HPA 제어 루프 — 대상과 파드를 찾고, metrics API에서 메트릭을 받아 비율을 계산하고, scale 서브리소스로 replicas를 바꾼다](images/02_hpa-control-loop.svg)

1. 주기가 돌아오면 각 HPA 정의에 적힌 메트릭으로 리소스 사용량을 조회합니다.
2. `scaleTargetRef`로 대상 리소스를 찾습니다.
3. 대상 리소스의 `.spec.selector` 레이블로 파드를 고릅니다.
4. 파드별 리소스 메트릭은 resource metrics API에서, 그 밖의 메트릭은 custom metrics API에서 가져옵니다.
5. 현재 메트릭과 목표 메트릭의 비율로 원하는 레플리카 수를 계산합니다.
6. Deployment, StatefulSet처럼 스케일을 지원하는 워크로드 리소스의 `scale` 서브리소스로 레플리카 수를 바꿉니다.

`scale` 서브리소스는 레플리카 수를 동적으로 설정하고 현재 상태를 확인할 수 있는 인터페이스입니다. HPA가 Deployment의 레플리카 수를 바꾸면, [레플리카셋과 디플로이먼트: 자가 치유](../k8s-replicaset-deployment/)에서 본 것처럼 Deployment가 ReplicaSet의 규모를 바꾸고 ReplicaSet이 파드 수를 맞춥니다.

### 메트릭 종류에 따라 값을 구하는 방법

메트릭 종류마다 비율을 구하는 방식이 조금씩 다릅니다.

- 파드별 리소스 메트릭(CPU 등): HPA가 대상으로 삼는 파드마다 resource metrics API에서 메트릭을 가져옵니다. 목표 사용률(utilization)이 설정되어 있으면 각 파드의 리소스 request 대비 백분율로 사용률을 계산하고, 원시 값(raw value)이 설정되어 있으면 그 값을 그대로 씁니다. 그다음 대상 파드 전체의 평균을 내서 비율을 만듭니다.
- 파드별 커스텀 메트릭: 리소스 메트릭과 비슷하게 동작하지만 사용률이 아니라 원시 값으로만 계산합니다.
- 오브젝트 메트릭과 외부(external) 메트릭: 해당 오브젝트를 설명하는 메트릭 하나를 가져와 목표값과 비교합니다. `autoscaling/v2`에서는 비교하기 전에 이 값을 파드 수로 나눌 수도 있습니다.

사용률 계산에 쓰는 request는 `spec.resources.requests`에 파드 수준 request가 있으면 그 값이고, 없으면 파드의 일반 컨테이너와 사이드카 컨테이너 request를 더한 값입니다.

![CPU 사용률 계산 — 파드 request 대비 사용량을 구하고 대상 파드 전체의 평균을 낸다](images/03_utilization.svg)

파드 수준 request가 없고 일반·사이드카 컨테이너 중 하나라도 해당 리소스 request가 없으면, 그 파드의 사용률은 정의되지 않고 HPA는 그 메트릭으로는 아무 조치도 하지 않습니다. 또한 모든 컨테이너의 사용량을 더해서 보기 때문에, 컨테이너 하나만 사용량이 높고 파드 전체로는 허용 범위 안이면 HPA가 확장하지 않을 수 있습니다.

## metrics API와 metrics-server

HPA는 보통 집계(aggregated) API인 `metrics.k8s.io`, `custom.metrics.k8s.io`, `external.metrics.k8s.io`에서 메트릭을 가져옵니다. 이를 위해 클러스터 관리자가 아래를 갖춰 두어야 합니다.

- [API 집계 계층(aggregation layer)](https://kubernetes.io/docs/tasks/extend-kubernetes/configure-aggregation-layer/)이 켜져 있어야 합니다.
- 리소스 메트릭용 `metrics.k8s.io` API가 등록되어 있어야 합니다. 보통 클러스터 애드온으로 띄우는 [metrics-server](https://github.com/kubernetes-sigs/metrics-server)가 제공합니다.
- 커스텀 메트릭용 `custom.metrics.k8s.io` API는 메트릭 솔루션 업체가 제공하는 어댑터 API 서버가 제공합니다.
- 외부 메트릭용 `external.metrics.k8s.io` API는 위의 커스텀 메트릭 어댑터가 함께 제공할 수 있습니다.

HPA는 현재 리소스 메트릭으로 `metrics.k8s.io/v1beta1` API를 지원하고, `metrics.k8s.io/v1`은 아직 지원하지 않습니다.

metrics-server는 따로 띄워야 하는 애드온입니다. 클러스터의 kubelet들에서 리소스 메트릭을 모으고, APIService로 메트릭 값을 나타내는 새 리소스 종류를 더해서 쿠버네티스 API로 노출합니다.

![메트릭 파이프라인 — metrics-server가 kubelet에서 모은 값을 APIService로 노출하고, HPA 컨트롤러가 API 서버를 거쳐 읽는다](images/04_metrics-pipeline.svg)

그림의 아래쪽처럼 커스텀·외부 메트릭은 metrics-server가 아니라 어댑터 API 서버가 제공합니다.

### metrics-server 설치 확인하기

워크스루를 따라 하려면 metrics-server가 배포된 클러스터가 필요합니다. minikube에서는 아래 명령으로 켭니다.

```bash
minikube addons enable metrics-server
```

kind 클러스터(Kubernetes v1.37.0)에서는 Helm 차트로 설치할 수 있습니다. kind의 kubelet 인증서는 자체 서명이라 실습용으로 `--kubelet-insecure-tls`를 더했고, 운영 클러스터에서는 쓰지 않습니다.

```text
$ helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
$ helm repo update
$ helm install metrics-server metrics-server/metrics-server --version 3.14.0 -n kube-system --set 'args={--kubelet-insecure-tls}'
$ kubectl -n kube-system rollout status deployment/metrics-server
deployment "metrics-server" successfully rolled out

$ kubectl get apiservice v1beta1.metrics.k8s.io
NAME                     SERVICE                      AVAILABLE   AGE
v1beta1.metrics.k8s.io   kube-system/metrics-server   True        40s

$ kubectl top nodes
NAME                CPU(cores)   CPU(%)   MEMORY(bytes)   MEMORY(%)
lab-control-plane   190m         2%       780Mi           10%
lab-worker          45m          0%       310Mi           4%
lab-worker2         40m          0%       295Mi           3%
```

APIService `v1beta1.metrics.k8s.io`의 AVAILABLE이 True이면 API 서버가 `metrics.k8s.io` 요청을 metrics-server로 넘길 수 있는 상태입니다. `kubectl top`도 이 API를 읽고, 사용량 값은 환경마다 다릅니다.

## 원하는 레플리카 수 계산식

가장 기본적으로 HPA 컨트롤러는 목표 메트릭 값과 현재 메트릭 값의 비율로 동작합니다.

```text
desiredReplicas = ceil[ currentReplicas × ( currentMetricValue / desiredMetricValue ) ]
```

예를 들어 현재 메트릭 값이 `200m`이고 목표값이 `100m`이면 200.0 ÷ 100.0 = 2.0이므로 레플리카 수가 두 배가 됩니다. 현재 값이 `50m`이면 50.0 ÷ 100.0 = 0.5이므로 절반으로 줄입니다. 비율이 1.0에 충분히 가까우면, 즉 설정 가능한 허용 오차(tolerance, 기본 0.1) 안이면 컨트롤 플레인은 스케일 동작을 건너뜁니다.

![원하는 레플리카 수 계산식 — 비율이 2.0이면 두 배, 0.5면 절반, 허용 오차 안이면 그대로](images/05_replica-formula.svg)

`targetAverageValue`나 `targetAverageUtilization`을 지정하면 `currentMetricValue`는 HPA의 스케일 대상에 속한 모든 파드의 메트릭 평균입니다. 그림의 마지막 줄은 뒤에서 볼 워크스루 값을 식에 넣은 것으로, 레플리카 1개에서 CPU가 목표 50%의 305%까지 오르면 ceil(1 × 305 ÷ 50) = ceil(6.1) = 7이 됩니다.

### 준비 안 된 파드와 빠진 메트릭

허용 오차를 확인하고 최종 값을 정하기 전에, 컨트롤 플레인은 빠진 메트릭이 있는지와 [`Ready`](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-conditions) 상태인 파드가 몇 개인지도 따집니다.

- 파드별 리소스 메트릭에서는 삭제 타임스탬프가 설정된 파드(종료되는 중인 파드)를 무시하고, 실패한 파드는 버립니다.
- 외부·오브젝트 메트릭에서는 Running이면서 Ready인 파드 수로 레플리카 수를 셉니다. 종료 중이어도 아직 Ready인 파드는 이 수에 들어갑니다.
- 메트릭이 빠진 파드는 따로 두었다가 최종 스케일 양을 조정할 때 씁니다.
- CPU로 스케일할 때 아직 준비되지 않은 파드(초기화 중이거나 비정상일 수 있음), 또는 최근 메트릭 지점이 준비되기 전에 찍힌 파드도 따로 둡니다.

기본 비율은 따로 두거나 버린 파드를 뺀 나머지 파드로 계산합니다.

![준비 안 된 파드와 빠진 메트릭 — 따로 둔 파드를 보수적인 값으로 다시 넣어 계산하고, 방향이 뒤집히면 조정하지 않는다](images/06_not-ready-missing.svg)

빠진 메트릭이 있었다면 평균을 더 보수적으로 다시 계산합니다. 축소일 때는 그 파드들이 목표값의 100%를, 확장일 때는 0%를 쓰고 있다고 가정해서 스케일 폭을 줄입니다. 또 준비 안 된 파드가 있었고, 빠진 메트릭과 준비 안 된 파드를 빼고 보면 확장할 상황이었다면, 준비 안 된 파드가 목표 메트릭의 0%를 쓴다고 가정해 확장 폭을 한 번 더 줄입니다.

이렇게 다시 계산한 비율이 스케일 방향을 뒤집거나 허용 오차 안에 들어오면 아무 조치도 하지 않고, 그렇지 않으면 새 비율로 파드 수를 정합니다. 다만 HPA status에 보고되는 평균 사용률은 새 비율을 썼더라도 준비 안 된 파드와 빠진 메트릭을 반영하기 전의 원래 값입니다.

### 여러 메트릭과 마지막 권고 기록

HPA에 메트릭을 여러 개 지정하면 메트릭마다 이 계산을 하고, 그중 가장 큰 레플리카 수를 고릅니다. 이 값이 설정한 최댓값보다 크지 않아야 합니다.

![여러 메트릭 — 메트릭마다 레플리카 수를 계산해 가장 큰 값을 고르고, 메트릭을 못 가져왔을 때는 확장만 한다](images/07_multiple-metrics.svg)

그림의 `packets-per-second`(Pods)와 `requests-per-second`(Object)는 공식 워크스루에 나오는 예시 메트릭 이름이고, 레플리카 수는 예시입니다. 메트릭 중 하나라도 레플리카 수로 바꿀 수 없고(metrics API에서 가져오다 오류가 난 경우 등) 가져온 메트릭들이 축소를 제안하면 스케일을 건너뜁니다. 반대로 하나 이상의 메트릭이 현재보다 큰 `desiredReplicas`를 내면 확장은 할 수 있습니다.

마지막으로 HPA가 대상을 스케일하기 직전에 스케일 권고값을 기록합니다. 컨트롤러는 설정한 창(기본 5분) 안의 권고값을 모두 보고 그중 가장 큰 값을 고르므로 축소는 천천히 일어납니다. 이 창은 뒤의 안정화 창 절에서 자세히 봅니다.

## 파드 준비 상태와 CPU 메트릭

HPA 컨트롤러에는 파드가 시작될 때 CPU 메트릭을 어떻게 모을지에 영향을 주는 커맨드라인 옵션이 두 개 있습니다. 두 옵션 모두 클러스터 전체에만 설정할 수 있습니다.

- `--horizontal-pod-autoscaler-cpu-initialization-period`(기본 5분): 파드가 시작된 뒤 이 시간 동안은 CPU 사용량을 무시합니다. 파드가 `Ready`이고 메트릭 샘플이 전부 `Ready`인 동안 찍힌 경우만 예외입니다. Java 애플리케이션의 워밍업처럼 초기화 중에 높게 나오는 CPU 사용량을 빼려는 옵션입니다.
- `--horizontal-pod-autoscaler-initial-readiness-delay`(기본 30초): 이 짧은 시간 동안은 지금 `Unready`인 파드를, 앞서 잠깐 `Ready`가 된 적이 있어도 초기화 중으로 봅니다. 시작하면서 `Ready`와 `Unready`를 빠르게 오가는 파드를 빼려는 옵션입니다.

![파드 시작 뒤 두 창 — 30초 동안은 Unready를 초기화 중으로 보고, 5분 동안은 Ready에서 찍힌 CPU 샘플만 쓴다](images/08_readiness-window.svg)

공식 문서는 CPU 사용량이 높은 구간이 지날 때까지 통과하지 않는 `startupProbe`를 두거나, `readinessProbe`가 `initialDelaySeconds`로 CPU 급등이 가라앉은 뒤에만 `Ready`를 보고하게 하라고 권합니다. 가능하면 `--horizontal-pod-autoscaler-cpu-initialization-period`도 시작에 걸리는 시간을 덮도록 맞춥니다.

## behavior로 확장·축소 속도 조절하기

HPA로 레플리카 수를 관리하다 보면 평가하는 메트릭이 계속 바뀌어서 레플리카 수가 자주 출렁일 수 있습니다. 이를 thrashing 또는 flapping이라고 부르며, 사이버네틱스의 히스테리시스(hysteresis) 개념과 비슷합니다.

`autoscaling/v2` API의 `behavior` 필드 아래에 `scaleUp`, `scaleDown`을 두면 확장과 축소 동작을 따로 설정할 수 있습니다. 스케일링 정책(policy)으로는 레플리카가 바뀌는 속도를 제한하고, flapping을 막는 설정으로는 레플리카 수를 완만하게 만드는 안정화 창(stabilization window)과 작은 메트릭 변동을 무시하는 허용 오차(tolerance)가 있습니다.

### 스케일링 정책

`behavior`에는 정책을 하나 이상 지정할 수 있고, 여러 개를 지정하면 기본으로 가장 많은 변화를 허용하는 정책이 선택됩니다. 아래는 축소 정책 예입니다.

```yaml
behavior:
  scaleDown:
    policies:
    - type: Pods
      value: 4
      periodSeconds: 60
    - type: Percent
      value: 10
      periodSeconds: 60
```

`periodSeconds`는 정책이 성립해야 하는 과거 시간의 길이이고, 최댓값은 1800(30분)입니다. 첫 번째 정책(Pods)은 1분에 최대 4개까지, 두 번째 정책(Percent)은 1분에 현재 레플리카의 최대 10%까지 줄일 수 있게 합니다.

![스케일링 정책 — 레플리카가 40개보다 많으면 Percent 정책이, 40개 이하면 Pods 정책이 더 많이 줄인다](images/09_scaling-policies.svg)

가장 많은 변화를 허용하는 정책이 선택되므로 Percent 정책은 레플리카가 40개보다 많을 때만 쓰이고, 40개 이하에서는 Pods 정책이 적용됩니다. 레플리카가 80개이고 10개로 줄여야 한다면 첫 단계에서 8개를 줄입니다. 다음 반복에서 레플리카가 72개이면 10%는 7.2개인데 올림해서 8개를 줄입니다. 루프마다 현재 레플리카 수를 기준으로 바꿀 파드 수를 다시 계산하고, 40개 밑으로 내려가면 Pods 정책으로 한 번에 4개씩 줄입니다.

방향별 `selectPolicy`로 선택 방식을 바꿀 수 있습니다. `Min`은 레플리카 수 변화가 가장 작은 정책을 고르고, `Disabled`는 그 방향의 스케일링을 완전히 끕니다.

### 안정화 창

안정화 창은 메트릭이 계속 출렁일 때 레플리카 수의 flapping을 막습니다. 알고리즘은 이 창으로 이전의 원하는 상태를 추정해 규모가 불필요하게 바뀌지 않게 합니다.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300
```

메트릭이 축소를 가리키면 알고리즘은 앞서 계산한 원하는 상태들을 보고 지정한 구간에서 가장 큰 값을 씁니다. 위 예에서는 지난 5분 동안의 원하는 상태를 모두 봅니다.

![안정화 창 — 지금 계산값이 작아도 지난 300초 동안의 권고값 중 가장 큰 값을 따른다](images/10_stabilization-window.svg)

이 방식은 이동 최댓값(rolling maximum)에 가깝고, 파드를 지웠다가 잠시 뒤 같은 파드를 다시 만드는 일을 막아 줍니다.

### 허용 오차

`tolerance` 필드는 `HPAConfigurableTolerance` 기능 게이트로 제공되는 필드로, 메트릭 변동의 문턱값입니다. 이 값보다 작은 변화에는 스케일하지 않게 합니다. 예를 들어 목표 메모리 사용량이 100MiB이고 확장 허용 오차가 5%이면, 메모리 사용량이 105MiB를 넘을 때만 확장을 고려합니다.

```yaml
behavior:
  scaleUp:
    tolerance: 0.05 # 5% tolerance for scale up
```

이 필드를 설정하지 않으면 클러스터 전체 기본값 10%가 적용됩니다. 기본값은 kube-controller-manager의 `--horizontal-pod-autoscaler-tolerance` 인자로 확장·축소 모두 바꿀 수 있고, 쿠버네티스 API로는 바꿀 수 없습니다.

### 기본 behavior

모든 필드를 지정할 필요는 없고, 바꿀 값만 적으면 기본값과 합쳐집니다. 기본값은 기존 HPA 알고리즘의 동작과 같습니다.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300
    policies:
    - type: Percent
      value: 100
      periodSeconds: 15
  scaleUp:
    stabilizationWindowSeconds: 0
    policies:
    - type: Percent
      value: 100
      periodSeconds: 15
    - type: Pods
      value: 4
      periodSeconds: 15
    selectPolicy: Max
```

![기본 behavior — 축소는 300초 안정화 창을 거치고, 확장은 안정화 창 없이 바로 일어난다](images/11_default-behavior.svg)

축소의 안정화 창은 300초(또는 `--horizontal-pod-autoscaler-downscale-stabilization` 값)이고, 정책은 현재 레플리카의 100%까지 줄일 수 있는 하나뿐이라 최소 레플리카 수까지 줄어들 수 있습니다. 확장에는 안정화 창이 없어 바로 확장하고, 15초마다 최대 4개 또는 현재 레플리카의 100%까지 더합니다.

### behavior 설정 예

축소 안정화 창을 1분으로 바꾸려면 아래처럼 적습니다.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 60
```

축소 속도를 1분에 10%로 제한하면서 1분에 5개보다 많이 지우지 않게 하려면, 고정 크기 5의 정책을 더하고 `selectPolicy`를 `Min`으로 둡니다.

```yaml
behavior:
  scaleDown:
    policies:
    - type: Percent
      value: 10
      periodSeconds: 60
    - type: Pods
      value: 5
      periodSeconds: 60
    selectPolicy: Min
```

축소를 아예 막으려면 `selectPolicy`를 `Disabled`로 둡니다.

```yaml
behavior:
  scaleDown:
    selectPolicy: Disabled
```

## 롤링 업데이트와 replicas 필드

Deployment에 오토스케일링을 설정하면 HPA 하나를 Deployment 하나에 묶고, HPA는 Deployment의 `replicas` 필드를 관리합니다. 롤링 업데이트 중이나 끝난 뒤에 하위 ReplicaSet들의 `replicas` 합을 알맞게 맞추는 것은 deployment 컨트롤러가 맡습니다. 롤링 업데이트 자체는 [롤링 업데이트와 롤백](../k8s-rolling-update/)에서 다뤘습니다.

HPA를 켜면 매니페스트에서 `spec.replicas` 값을 빼는 것이 권장됩니다. 남겨 두면 `kubectl apply -f deployment.yaml`을 할 때마다 파드 수가 그 값으로 돌아가 thrashing이나 flapping이 생길 수 있습니다.

다만 `spec.replicas`를 빼면 이 키의 기본값이 1이라 파드 1개를 빼고 모두 종료되는 일이 한 번 생길 수 있습니다. 클라이언트 사이드 apply라면 `kubectl apply edit-last-applied deployment/<deployment_name>`으로 먼저 `spec.replicas`를 지운 뒤 매니페스트에서 지우면 피할 수 있습니다.

## 워크스루: php-apache로 부하 실험

워크스루는 PHP 코드를 실행하는 Apache httpd 웹 앱으로 HPA를 켜 봅니다. 먼저 `hpa-example` 이미지를 쓰는 Deployment를 띄우고 Service로 노출합니다.

```text
$ kubectl apply -f https://k8s.io/examples/application/php-apache.yaml
deployment.apps/php-apache created
service/php-apache created
```

다음으로 `kubectl autoscale`로 php-apache Deployment의 파드를 1개에서 10개 사이로 유지하는 HPA를 만듭니다. HPA 컨트롤러는 모든 파드의 평균 CPU 사용률을 50%로 유지하도록 Deployment를 갱신해 레플리카를 늘리고 줄입니다. 파드마다 200 밀리코어를 요청하므로 평균 CPU 사용량 100 밀리코어가 목표입니다.

```text
$ kubectl autoscale deployment php-apache --cpu=50% --min=1 --max=10
horizontalpodautoscaler.autoscaling/php-apache autoscaled

$ kubectl get hpa
NAME         REFERENCE                     TARGET    MINPODS   MAXPODS   REPLICAS   AGE
php-apache   Deployment/php-apache/scale   0% / 50%  1         10        1          18s
```

서버에 요청을 보내는 클라이언트가 없으므로 현재 CPU 사용률은 0%입니다. TARGET 열은 Deployment가 관리하는 모든 파드의 평균입니다.

이제 다른 터미널에서 php-apache 서비스에 무한 루프로 요청을 보내는 클라이언트 파드를 띄우고, HPA를 지켜봅니다.

```bash
kubectl run -i --tty load-generator --rm --image=busybox:1.28 --restart=Never -- /bin/sh -c "while sleep 0.01; do wget -q -O- http://php-apache; done"
```

```text
$ kubectl get hpa php-apache --watch
NAME         REFERENCE                     TARGET      MINPODS   MAXPODS   REPLICAS   AGE
php-apache   Deployment/php-apache/scale   305% / 50%  1         10        1          3m
php-apache   Deployment/php-apache/scale   305% / 50%  1         10        7          3m

$ kubectl get deployment php-apache
NAME         READY   UP-TO-DATE   AVAILABLE   AGE
php-apache   7/7      7           7           19m
```

1분쯤 지나면 CPU 사용량이 request의 305%까지 오르고, Deployment가 레플리카 7개로 늘어납니다. 부하의 양을 조절하지 않으므로 안정되는 데 몇 분이 걸릴 수 있고 최종 레플리카 수가 이 예와 다를 수 있습니다.

![php-apache 부하 실험 — 부하가 오르면 CPU 305%에서 레플리카 7개로, 부하를 멈추면 다시 1개로](images/12_php-apache-experiment.svg)

부하를 멈추려면 `busybox` 파드를 띄운 터미널에서 `<Ctrl> + C`를 누릅니다. 1분쯤 뒤 다시 확인하면 아래와 같습니다.

```text
$ kubectl get hpa php-apache --watch
NAME         REFERENCE                     TARGET       MINPODS   MAXPODS   REPLICAS   AGE
php-apache   Deployment/php-apache/scale   0% / 50%     1         10        1          11m

$ kubectl get deployment php-apache
NAME         READY   UP-TO-DATE   AVAILABLE   AGE
php-apache   1/1     1            1           27m
```

CPU 사용률이 0으로 떨어지자 HPA가 레플리카 수를 다시 1개로 줄였습니다. 레플리카 자동 조정에는 몇 분이 걸릴 수 있습니다.

### autoscaling/v2 형태로 보기

만든 HPA를 `autoscaling/v2` 형태의 YAML로 받아 보면 아래와 같습니다. `kubectl autoscale` 대신 이런 매니페스트를 `kubectl create -f`로 만들어 선언적으로 HPA를 만들 수도 있습니다.

```bash
kubectl get hpa php-apache -o yaml > /tmp/hpa-v2.yaml
```

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: php-apache
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: php-apache
  minReplicas: 1
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 50
status:
  observedGeneration: 1
  lastScaleTime: <some-time>
  currentReplicas: 1
  desiredReplicas: 1
  currentMetrics:
  - type: Resource
    resource:
      name: cpu
      current:
        averageUtilization: 0
        averageValue: 0
```

`targetCPUUtilizationPercentage` 필드가 `metrics` 배열로 바뀌었습니다. CPU 말고 기본으로 지원하는 리소스 메트릭은 `memory`뿐이고, `type: Pods`, `type: Object`, `type: External` 블록을 더하면 앞에서 본 것처럼 메트릭마다 계산해 가장 큰 값을 고릅니다.

`kubectl describe hpa`의 Conditions에서는 `AbleToScale`(스케일을 가져오고 갱신할 수 있는지), `ScalingActive`(원하는 규모를 계산할 수 있는지, False면 보통 메트릭 문제), `ScalingLimited`(최솟값·최댓값에 막혔는지)를 볼 수 있습니다.

오늘은 HPA가 metrics API에서 메트릭을 읽어 원하는 레플리카 수를 계산하는 제어 루프와 metrics-server, 준비 안 된 파드와 빠진 메트릭을 다루는 방식, 안정화 창과 `behavior` 설정, 그리고 php-apache 부하 실험에 대해 정리하였습니다. 계산식 자체는 단순하지만 준비 안 된 파드를 보수적으로 넣고 축소에 안정화 창을 두는 등 레플리카 수가 출렁이지 않게 하는 장치가 여러 겹이라, 실제로 HPA가 느리게 줄어드는 것처럼 보일 때는 이 설정들부터 확인해 보면 좋을 것 같습니다.

다음 글에서는 네임스페이스와 RBAC에 대해 정리하겠습니다.

참고 문서: [Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/), [HorizontalPodAutoscaler Walkthrough](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
