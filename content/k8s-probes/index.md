---
title: "프로브: liveness, readiness, startup"
tags: ["Kubernetes", "Probe", "livenessProbe", "readinessProbe", "startupProbe", "kubelet"]
summary: "쿠버네티스 공식 문서를 따라 세 가지 프로브가 실패했을 때 kubelet이 하는 일과 exec·httpGet·tcpSocket·grpc 점검 방식, 설정 필드, 레디니스 실패로 엔드포인트에서 빠지는 흐름을 정리합니다."
---

이전에 [퍼시스턴트 볼륨: PV, PVC, 스토리지클래스](../k8s-pv-pvc/)에 대해 작성하였습니다. 이번 글에서는 쿠버네티스 공식 문서의 [Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#container-probes) 페이지 중 Container probes 절, [Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/) 페이지, [Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) 페이지를 읽으며, 컨테이너의 상태를 주기적으로 확인하는 프로브를 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 프로브의 세 종류와 각각 실패했을 때 kubelet이 하는 일
- 점검 방식: exec, httpGet, tcpSocket, grpc
- 설정 필드: initialDelaySeconds, periodSeconds, failureThreshold 등
- 스타트업 프로브로 느리게 시작하는 컨테이너 보호하기
- 레디니스 프로브가 실패하면 서비스 엔드포인트에서 빠지는 흐름

## 프로브는 kubelet이 주기적으로 하는 진단

쿠버네티스에서는 프로브(probe)를 정의해 파드 안 컨테이너의 상태를 계속 모니터링할 수 있습니다. 프로브는 kubelet이 컨테이너에 대해 주기적으로 수행하는 진단이고, 진단할 때 kubelet은 컨테이너 안에서 코드를 실행하거나 네트워크 요청을 보냅니다. 쿠버네티스는 이 결과에 따라 정상이 아닌 컨테이너를 재시작하거나, 준비되지 않은 컨테이너로 트래픽을 보내지 않습니다.

kubelet은 실행 중인 컨테이너에 대해 세 종류의 프로브를 선택적으로 수행하고 그 결과에 반응합니다. 세 프로브는 쓰임새가 다르고, 실패했을 때 kubelet이 하는 일도 다릅니다.

![세 가지 프로브 — 무엇을 확인하고, 실패하면 kubelet이 무엇을 하는가](images/01_three-probes.svg)

그림의 오른쪽 열처럼 스타트업·라이브니스 실패는 재시작으로, 레디니스 실패는 트래픽에서 빠지는 것으로 이어집니다.

### 스타트업 프로브

스타트업 프로브(startup probe)는 컨테이너 안의 애플리케이션이 시작되었는지 확인합니다. 스타트업 프로브를 설정하면 쿠버네티스는 이 프로브가 성공할 때까지 라이브니스와 레디니스 프로브를 실행하지 않고, 그동안 애플리케이션이 초기화를 마칠 시간을 줍니다.

주기적으로 실행되는 라이브니스·레디니스 프로브와 달리 스타트업 프로브는 시작할 때만 실행됩니다. 스타트업 프로브가 실패하면 kubelet은 컨테이너를 종료하고, 컨테이너는 [재시작 정책(restart policy)](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#restart-policy)을 따릅니다.

![프로브가 실행되는 순서 — 스타트업 프로브가 성공한 뒤에 라이브니스와 레디니스 프로브가 각각 돈다](images/02_probe-order.svg)

그림처럼 스타트업 프로브가 성공하면 라이브니스와 레디니스 프로브가 각자 주기적으로 돕니다. 라이브니스와 레디니스 프로브는 서로의 성공에 기대지 않습니다.

### 라이브니스 프로브

라이브니스 프로브(liveness probe)는 컨테이너를 언제 재시작할지 결정합니다. 예를 들어 애플리케이션이 실행 중이지만 더 진행하지 못하는 교착 상태(deadlock)를 잡을 수 있고, 이런 상태의 컨테이너를 재시작하면 버그가 있더라도 애플리케이션의 가용성을 높일 수 있습니다.

컨테이너가 설정한 허용 횟수보다 많이 라이브니스 프로브에 실패하면 kubelet은 그 컨테이너를 재시작합니다. 라이브니스 프로브는 레디니스 프로브가 성공하기를 기다리지 않으므로, 라이브니스 프로브 실행 전에 기다리고 싶다면 `initialDelaySeconds`를 정하거나 스타트업 프로브를 씁니다.

다만 라이브니스 프로브는 교착 상태처럼 정말 회복할 수 없는 실패만 가리키도록 신중히 설정해야 합니다. 잘못 구현하면 고부하에서 컨테이너가 재시작되고, 요청이 실패하고, 남은 파드에 부하가 몰리는 연쇄 장애로 이어질 수 있습니다.

### 레디니스 프로브

레디니스 프로브(readiness probe)는 컨테이너가 트래픽을 받을 준비가 되었는지 결정합니다. 네트워크 연결 맺기, 파일 읽기, 캐시 데우기처럼 시간이 걸리는 초기 작업을 기다릴 때 쓸모가 있고, 일시적인 장애나 과부하에서 회복할 때처럼 생명주기 후반에도 쓸 수 있습니다.

레디니스 프로브가 실패 상태를 반환하면 EndpointSlice 컨트롤러가 그 파드와 매칭되는 모든 Service의 EndpointSlice에서 파드의 IP 주소를 제거합니다. 레디니스 프로브는 컨테이너의 생명주기 내내 실행되며, 실패한 뒤의 흐름은 뒤의 레디니스 프로브 장에서 그림으로 봅니다.

## 점검 방식: exec, httpGet, tcpSocket, grpc

프로브가 컨테이너를 점검하는 방식은 `exec`, `httpGet`, `tcpSocket`, `grpc` 네 가지이고, 프로브마다 이 중 정확히 하나를 정의해야 합니다. 방식별 성공 기준은 아래 그림과 같고, `tcpSocket`은 연결이 열린 직후 컨테이너가 바로 닫아도 정상으로 봅니다.

![점검 방식 네 가지 — kubelet이 무엇을 하고, 무엇을 성공으로 보는가](images/03_probe-mechanisms.svg)

아래에서는 공식 문서의 예제를 따라 방식별로 라이브니스 프로브를 정의해 봅니다.

### exec: 명령의 종료 코드로 판단

오래 실행된 애플리케이션이 재시작 말고는 회복하지 못하는 상태를 잡는 것이 라이브니스 프로브입니다. 첫 예제는 `registry.k8s.io/busybox:1.27.2` 이미지로 컨테이너 하나를 띄우는 파드 `liveness-exec`입니다.

설정 파일에서 `periodSeconds`는 kubelet이 라이브니스 프로브를 5초마다 수행하라는 뜻이고, `initialDelaySeconds`는 첫 프로브 전에 5초를 기다리라는 뜻입니다. kubelet은 대상 컨테이너에서 `cat /tmp/healthy` 명령을 실행해 프로브를 수행합니다. 명령이 성공해 0을 반환하면 컨테이너가 살아 있고 정상이라고 보고, 0이 아닌 값을 반환하면 컨테이너를 종료하고 재시작합니다. `exec`는 실행할 때마다 프로세스를 여러 개 만들기 때문에, 파드 밀도가 높고 간격이 짧은 클러스터에서는 노드 CPU에 부담이 될 수 있습니다.

컨테이너는 시작할 때 아래 명령을 실행합니다.

```bash
/bin/sh -c "touch /tmp/healthy; sleep 30; rm -f /tmp/healthy; sleep 600"
```

컨테이너가 뜬 뒤 처음 30초 동안은 `/tmp/healthy` 파일이 있으므로 `cat /tmp/healthy`가 성공 코드를 반환하고, 30초가 지나면 실패 코드를 반환합니다.

![liveness-exec 타임라인 — 30초 뒤 파일이 지워지면 프로브가 연속으로 실패하고 kubelet이 컨테이너를 재시작한다](images/04_liveness-exec.svg)

파드를 만들고 30초 안에 이벤트를 보면 아직 실패한 프로브가 없습니다.

```bash
kubectl apply -f https://k8s.io/examples/pods/probe/exec-liveness.yaml
kubectl describe pod liveness-exec
```

```text
Type    Reason     Age   From               Message
----    ------     ----  ----               -------
Normal  Scheduled  11s   default-scheduler  Successfully assigned default/liveness-exec to node01
Normal  Pulling    9s    kubelet, node01    Pulling image "registry.k8s.io/busybox:1.27.2"
Normal  Pulled     7s    kubelet, node01    Successfully pulled image "registry.k8s.io/busybox:1.27.2"
Normal  Created    7s    kubelet, node01    Created container liveness
Normal  Started    7s    kubelet, node01    Started container liveness
```

35초가 지난 뒤 다시 보면, 출력 아래쪽에 라이브니스 프로브가 실패했고 컨테이너를 종료한 뒤 다시 만든다는 메시지가 있습니다.

```text
Type     Reason     Age                From               Message
----     ------     ----               ----               -------
Normal   Scheduled  57s                default-scheduler  Successfully assigned default/liveness-exec to node01
Normal   Pulling    55s                kubelet, node01    Pulling image "registry.k8s.io/busybox:1.27.2"
Normal   Pulled     53s                kubelet, node01    Successfully pulled image "registry.k8s.io/busybox:1.27.2"
Normal   Created    53s                kubelet, node01    Created container liveness
Normal   Started    53s                kubelet, node01    Started container liveness
Warning  Unhealthy  10s (x3 over 20s)  kubelet, node01    Liveness probe failed: cat: can't open '/tmp/healthy': No such file or directory
Normal   Killing    10s                kubelet, node01    Container liveness failed liveness probe, will be restarted
```

30초를 더 기다려 `kubectl get pod liveness-exec`로 보면 `RESTARTS`가 늘어 있습니다. `RESTARTS`는 실패한 컨테이너가 다시 실행 상태로 돌아오는 즉시 늘어납니다.

```text
NAME            READY     STATUS    RESTARTS   AGE
liveness-exec   1/1       Running   1          1m
```

### httpGet: 응답 코드로 판단

두 번째 예제는 `registry.k8s.io/e2e-test-images/agnhost` 이미지로 띄우는 파드 `liveness-http`입니다. kubelet은 3초마다 라이브니스 프로브를 수행하고 첫 프로브 전에 3초를 기다립니다. 프로브는 컨테이너 안에서 8080 포트로 수신하는 서버에 HTTP GET 요청을 보내는 방식이고, 서버의 `/healthz` 핸들러가 성공 코드를 반환하면 정상, 실패 코드를 반환하면 kubelet이 컨테이너를 종료하고 재시작합니다. 200 이상 400 미만의 코드는 성공이고, 그 밖의 코드는 실패입니다.

예제 서버의 `/healthz` 핸들러는 컨테이너가 뜬 뒤 처음 10초 동안은 200을, 그 뒤로는 500을 반환합니다.

```go
http.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
    duration := time.Now().Sub(started)
    if duration.Seconds() > 10 {
        w.WriteHeader(500)
        w.Write([]byte(fmt.Sprintf("error: %v", duration.Seconds())))
    } else {
        w.WriteHeader(200)
        w.Write([]byte("ok"))
    }
})
```

![httpGet 프로브 — 응답 코드 200 이상 400 미만만 성공이고, 10초 뒤의 500은 실패다](images/05_http-status.svg)

kubelet은 컨테이너가 시작되고 3초 뒤부터 검사하므로 처음 몇 번은 성공하지만, 10초가 지나면 실패하고 컨테이너를 종료한 뒤 재시작합니다. v1.13 이후 릴리스에서는 로컬 HTTP 프록시 환경 변수가 HTTP 라이브니스 프로브에 영향을 주지 않습니다.

kubelet은 기본적으로 HTTP/1.1 요청을 보냅니다. 헬스 엔드포인트를 HTTP/2 cleartext(h2c)로만 제공한다면 `httpGet`에 `protocol` 필드를 넣고 `HTTP2`로 지정합니다. 이 기능은 `kube-apiserver`와 `kubelet` 양쪽에 `H2CContainerProbe` 기능 게이트가 켜져 있어야 하고(v1.38부터 기본으로 켜짐), 기능 게이트가 꺼진 kubelet은 `protocol` 필드를 무시하고 HTTP/1.1로 검사합니다.

### tcpSocket: 연결이 되는지로 판단

세 번째 방식은 TCP 소켓입니다. kubelet은 지정한 포트로 컨테이너에 소켓을 열어 보고, 연결이 맺어지면 정상, 맺어지지 않으면 실패로 봅니다. TCP 검사 설정은 HTTP 검사와 꽤 비슷합니다.

예제 파드 `goproxy`는 레디니스와 라이브니스 프로브를 함께 씁니다. kubelet은 컨테이너가 시작되고 15초 뒤 첫 라이브니스 프로브로 `goproxy` 컨테이너의 8080 포트에 연결을 시도하고, 이후 10초마다 검사합니다. 레디니스 프로브도 15초 뒤 같은 포트로 연결을 시도합니다.

![tcpSocket 프로브 — goproxy의 8080 포트 하나를 두 프로브가 검사하고, 결과에 따라 하는 일이 다르다](images/06_tcp-liveness-readiness.svg)

같은 포트를 검사해도, 그림처럼 라이브니스 실패는 재시작으로, 레디니스 실패는 unready 표시로 이어집니다.

```bash
kubectl apply -f https://k8s.io/examples/pods/probe/tcp-liveness-readiness.yaml
kubectl describe pod goproxy
```

### grpc: gRPC 헬스 체크 프로토콜

애플리케이션이 [gRPC Health Checking Protocol](https://github.com/grpc/grpc/blob/master/doc/health-checking.md)을 구현했다면 이것으로 라이브니스를 검사할 수 있고, 레디니스와 스타트업 프로브도 같은 방식으로 설정할 수 있습니다. gRPC 프로브는 v1.27부터 stable이고, 공식 문서 예제에서는 etcd 파드 `etcd-with-grpc`에 gRPC 라이브니스 프로브를 설정합니다.

```bash
kubectl apply -f https://k8s.io/examples/pods/probe/grpc-liveness.yaml
kubectl describe pod etcd-with-grpc
```

gRPC 프로브를 쓸 때 알아 둘 점은 아래와 같습니다.

- `port`를 꼭 지정합니다. `service` 필드를 `liveness`나 `readiness`로 주면 한 엔드포인트로 프로브 종류를 구분할 수 있고, 이름을 직접 정하면 `myservice-liveness`처럼 잇기를 권장합니다.
- 프로브는 파드 IP 주소나 호스트 이름으로 실행되므로, gRPC 엔드포인트가 파드 IP 주소에서 수신하도록 설정합니다.
- 기본적으로 평문(plaintext)으로 연결합니다.
- 내장 프로브에는 오류 코드가 없고, 모든 오류를 프로브 실패로 봅니다.
- `ExecProbeTimeout` 기능 게이트가 `false`이면 grpc-health-probe는 `timeoutSeconds` 설정(기본 1초)을 지키지 않지만, 내장 프로브는 타임아웃이 나면 실패합니다.

gRPC를 TLS로만 제공한다면 `grpc`에 `mode` 필드를 넣고 `TLS`로 지정합니다. 이 경우 kubelet은 `InsecureSkipVerify`로 연결해 서버 인증서를 검증하지 않으며, HTTPS 프로브와 같은 동작입니다. `GRPCContainerProbeTLS` 기능 게이트가 필요하고 v1.38부터 기본으로 켜져 있습니다.

### 이름 붙인 포트 쓰기

HTTP와 TCP 프로브에는 이름 붙인 포트(named port)를 쓸 수 있습니다. gRPC 프로브는 이름 붙인 포트를 지원하지 않습니다.

```yaml
ports:
- name: liveness-port
  containerPort: 8080

livenessProbe:
  httpGet:
    path: /healthz
    port: liveness-port
```

## 프로브 설정 필드

프로브에는 스타트업, 라이브니스, 레디니스 검사의 동작을 더 정확하게 제어하는 필드들이 있습니다.

- `initialDelaySeconds`: 컨테이너가 시작된 뒤 프로브가 시작되기 전까지의 초 수입니다. 스타트업 프로브가 정의되어 있으면 그것이 성공할 때까지 라이브니스·레디니스 프로브의 지연은 시작되지 않습니다. 기본값 0, 최솟값 0입니다.
- `periodSeconds`: 프로브를 수행하는 간격(초)입니다. 기본값 10, 최솟값 1입니다. 컨테이너가 Ready가 아닌 동안에는 파드를 더 빨리 준비 상태로 만들기 위해 레디니스 프로브가 이 간격이 아닌 시점에 실행될 수 있습니다.
- `timeoutSeconds`: 프로브가 시간 초과되는 초 수입니다. 기본값 1, 최솟값 1입니다.
- `successThreshold`: 실패 뒤 프로브가 성공으로 간주되기 위한 최소 연속 성공 횟수입니다. 기본값 1이고, 라이브니스·스타트업 프로브는 1이어야 합니다.
- `failureThreshold`: 프로브가 이 횟수만큼 연속으로 실패하면 쿠버네티스는 검사 전체가 실패했다고 봅니다. 기본값 3, 최솟값 1입니다.
- `terminationGracePeriodSeconds`: 실패한 컨테이너의 종료를 시작한 뒤 컨테이너 런타임이 강제로 중지하기까지 kubelet이 기다리는 유예 기간입니다. 기본값은 파드 수준 값을 물려받고(지정하지 않으면 30초), 최솟값은 1입니다.

![프로브 설정 필드 — 첫 프로브까지의 지연, 간격, 타임아웃, 연속 실패 횟수](images/07_probe-fields.svg)

kubelet은 프로브를 실행할 때마다 결과를 `Success`, `Failure`, `Unknown` 중 하나로 보고, `Unknown`이면 아무 조치 없이 다시 검사합니다. 프로브를 정의하지 않은 컨테이너는 항상 `Success`로 보고, 레디니스 프로브는 첫 지연이 끝나기 전에는 `Failure`로 봅니다.

`failureThreshold`만큼 실패한 뒤의 동작은 프로브 종류마다 다릅니다. 스타트업·라이브니스 프로브는 컨테이너를 정상이 아닌 것으로 보고 재시작을 일으키며, 이때 kubelet은 `terminationGracePeriodSeconds`를 지킵니다. 레디니스 프로브는 실패한 컨테이너를 계속 실행하고 프로브도 계속 돌리면서, 파드의 `Ready` 조건을 `false`로 설정합니다. 레디니스 프로브를 잘못 구현하면 컨테이너의 프로세스 수가 계속 늘어 리소스 부족으로 이어질 수 있으니 주의합니다.

프로브 수준 `terminationGracePeriodSeconds`는 v1.28부터 stable이고, 파드 수준 값과 함께 설정되면 프로브 수준 값을 씁니다. 레디니스 프로브에는 설정할 수 없고 API 서버가 거부합니다.

HTTP 프로브는 `httpGet`에서 아래 필드를 추가로 설정할 수 있습니다.

- `host`: 연결할 호스트 이름이고 기본값은 파드 IP입니다. 대신 `httpHeaders`에서 Host를 설정하는 것이 좋습니다.
- `scheme`: HTTP 또는 HTTPS이고 기본값은 HTTP입니다. HTTPS면 kubelet은 인증서 검증을 건너뜁니다.
- `path`: 접근할 경로이고 기본값은 `/`입니다.
- `httpHeaders`: 요청에 넣을 사용자 정의 헤더입니다. kubelet이 기본으로 보내는 `User-Agent`(`kube-probe/` 뒤에 kubelet 버전)와 `Accept`(`*/*`)도 여기서 바꾸거나 빈 값으로 지울 수 있습니다.
- `port`: 컨테이너에서 접근할 포트의 이름이나 번호이고, 번호는 1부터 65535 사이입니다.

kubelet은 응답 본문이 10KiB를 넘으면 읽기를 멈추고 성공 여부는 상태 코드로만 정하므로, 본문이 작은 전용 헬스 체크 엔드포인트를 쓰는 것이 좋습니다. TCP 프로브는 kubelet이 파드가 아니라 노드에서 연결을 맺기 때문에 `host`에 서비스 이름을 쓸 수 없습니다.

## 스타트업 프로브로 느리게 시작하는 컨테이너 보호하기

첫 초기화에 시간이 더 필요한 애플리케이션이 있습니다. 이런 경우 라이브니스 프로브를 둔 이유인 교착 상태에 대한 빠른 대응을 해치지 않으면서 파라미터를 정하기가 까다롭습니다. 공식 문서의 해법은 같은 명령, HTTP, TCP 검사로 스타트업 프로브를 두고, `failureThreshold * periodSeconds`를 최악의 시작 시간을 덮을 만큼 길게 잡는 것입니다.

앞의 이름 붙인 포트 예제는 아래처럼 바뀝니다.

```yaml
ports:
- name: liveness-port
  containerPort: 8080

livenessProbe:
  httpGet:
    path: /healthz
    port: liveness-port
  failureThreshold: 1
  periodSeconds: 10

startupProbe:
  httpGet:
    path: /healthz
    port: liveness-port
  failureThreshold: 30
  periodSeconds: 10
```

![스타트업 프로브 — 최대 300초 안에 한 번 성공하면 라이브니스가 넘겨받고, 끝내 실패하면 종료된다](images/08_startup-window.svg)

스타트업 프로브 덕분에 애플리케이션은 시작을 마칠 시간을 최대 5분(30 * 10 = 300s) 얻습니다. 스타트업 프로브가 한 번 성공하면 그때부터 라이브니스 프로브가 넘겨받아 교착 상태에 빠르게 대응합니다. 스타트업 프로브가 끝내 성공하지 못하면 컨테이너는 300초 뒤 종료되고 파드의 `restartPolicy`를 따릅니다.

## 레디니스 프로브: 트래픽에서 잠시 빼기

애플리케이션이 일시적으로 트래픽을 처리하지 못할 때가 있습니다. 시작하면서 큰 데이터나 설정 파일을 읽어야 하거나, 시작한 뒤 외부 서비스에 의존하는 경우입니다. 이때 애플리케이션을 죽이고 싶지는 않지만 요청을 보내고 싶지도 않은데, 이런 상황을 감지하고 완화하는 것이 레디니스 프로브입니다. 준비되지 않았다고 보고하는 컨테이너가 있는 파드는 쿠버네티스 Service로 트래픽을 받지 않습니다.

레디니스 프로브는 라이브니스 프로브와 설정이 같고, `livenessProbe` 필드 대신 `readinessProbe` 필드를 쓴다는 점만 다릅니다. HTTP와 TCP 레디니스 프로브 설정도 라이브니스 프로브와 같습니다.

```yaml
readinessProbe:
  exec:
    command:
    - /bin/cat
    - /tmp/healthy
  initialDelaySeconds: 5
  periodSeconds: 5
```

레디니스 프로브를 실행하기 전에 기다리고 싶을 때도 `initialDelaySeconds`나 `startupProbe`를 씁니다. 레디니스 프로브가 실패한 뒤 트래픽에서 빠지기까지의 흐름은 아래와 같습니다.

![레디니스 실패 흐름 — 컨테이너는 그대로 두고 Ready 조건이 false가 되어 트래픽 대상에서 빠진다](images/09_readiness-endpoints.svg)

1. kubelet이 레디니스 프로브를 수행하고, `failureThreshold`만큼 연속으로 실패합니다.
2. kubelet은 컨테이너를 재시작하지 않고 계속 실행하면서 파드의 `Ready` 조건을 `false`로 설정합니다.
3. EndpointSlice 컨트롤러가 파드와 매칭되는 모든 Service의 EndpointSlice에서 파드의 IP 주소를 제거합니다.
4. Service의 트래픽은 준비된 다른 파드로만 갑니다.

둘을 같은 컨테이너에 함께 쓰면 준비되지 않은 컨테이너로 트래픽이 가지 않게 하면서, 실패한 컨테이너는 재시작되게 할 수 있습니다. Service와 EndpointSlice 자체는 [서비스: ClusterIP, EndpointSlice, kube-proxy](../k8s-service/)에서 다뤘습니다.

## 언제 어떤 프로브를 쓰나

개념 문서 Liveness, Readiness, and Startup Probes는 프로브마다 쓰는 경우를 아래처럼 정리합니다.

- 스타트업 프로브: 시작이 `initialDelaySeconds + failureThreshold × periodSeconds`보다 오래 걸리는 컨테이너에 씁니다. 앞 장의 예처럼 라이브니스 프로브와 같은 엔드포인트를 검사하게 두고 `failureThreshold`만 넉넉히 올리면, 라이브니스 프로브의 기본값은 바꾸지 않아도 됩니다.
- 라이브니스 프로브: 문제가 생기면 프로세스가 스스로 죽는 컨테이너라면 꼭 필요하지 않고, kubelet이 `restartPolicy`대로 처리합니다. 프로브 실패 시 재시작하려면 라이브니스 프로브를 두고 `restartPolicy`를 `Always`나 `OnFailure`로 지정합니다. 레디니스와 같은 가벼운 HTTP 엔드포인트를 쓰되 `failureThreshold`를 더 높게 잡는 방식이 흔하고, 그러면 강제로 종료되기 전에 한동안 not-ready로 보입니다.
- 레디니스 프로브: 프로브가 성공한 뒤에만 트래픽을 보내고 싶을 때 씁니다. 레디니스 프로브가 있으면 파드는 트래픽 없이 시작하고 프로브가 성공한 뒤부터 트래픽을 받습니다. 유지보수를 위해 컨테이너가 스스로 트래픽에서 빠지게 할 때도 쓰고, 백엔드 서비스에 강하게 의존한다면 라이브니스는 앱 자체만, 레디니스는 필요한 백엔드까지 확인하게 나눌 수 있습니다.

![언제 어떤 프로브를 쓰나 — 시작이 느린가, 멈추면 재시작해야 하나, 준비된 뒤에만 트래픽을 받아야 하나](images/11_when-to-use.svg)

시작할 때 큰 데이터나 설정, 마이그레이션을 처리하는 컨테이너는 스타트업 프로브를 고려하되, 실패한 앱과 아직 시작 데이터를 처리 중인 앱을 구분하고 싶다면 레디니스 프로브가 더 맞을 수 있습니다.

## 레디니스 실패로 엔드포인트가 ready=false가 되는 것 확인하기

kind 클러스터(Kubernetes v1.37.0)에서 레디니스와 라이브니스 프로브를 둔 Deployment를 띄우고 일부러 실패를 일으키면 아래와 같습니다. 시작할 때 nginx가 내주는 `ready.html`과 `live.html` 파일을 만들고, 두 프로브가 이 파일을 5초마다 요청해 3번 연속 실패하면 실패로 봅니다.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: web
        image: nginx:1.30-alpine
        command: ["sh", "-c", "echo ok > /usr/share/nginx/html/ready.html && echo ok > /usr/share/nginx/html/live.html && exec nginx -g 'daemon off;'"]
        ports:
        - containerPort: 80
        readinessProbe:
          httpGet:
            path: /ready.html
            port: 80
          periodSeconds: 5
          failureThreshold: 3
        livenessProbe:
          httpGet:
            path: /live.html
            port: 80
          periodSeconds: 5
          failureThreshold: 3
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
```

배포가 끝나면 두 파드가 `1/1`이고, EndpointSlice의 두 엔드포인트가 모두 `ready=true`입니다.

```text
$ kubectl apply -f web.yaml && kubectl rollout status deployment/web
deployment.apps/web created
service/web created
deployment "web" successfully rolled out

$ kubectl get endpointslices -l kubernetes.io/service-name=web -o jsonpath='{range .items[*].endpoints[*]}{.addresses[0]} ready={.conditions.ready}{"\n"}{end}'
10.244.1.7 ready=true
10.244.2.4 ready=true
```

첫째 파드의 `ready.html`을 지우면 레디니스 프로브가 404를 받습니다. 20초 뒤 보면 그 파드는 `0/1`이 되고 엔드포인트는 `ready=false`로 바뀌지만, `RESTARTS`는 0 그대로입니다.

```text
$ POD=$(kubectl get pod -l app=web -o jsonpath='{.items[0].metadata.name}') && echo $POD
web-7b9c6d5f8b-2xkqj

$ kubectl exec $POD -- rm /usr/share/nginx/html/ready.html && sleep 20 && kubectl get pods -l app=web
NAME                   READY   STATUS    RESTARTS   AGE
web-7b9c6d5f8b-2xkqj   0/1     Running   0          2m
web-7b9c6d5f8b-v4n7m   1/1     Running   0          2m

$ kubectl get endpointslices -l kubernetes.io/service-name=web -o jsonpath='{range .items[*].endpoints[*]}{.addresses[0]} ready={.conditions.ready}{"\n"}{end}'
10.244.1.7 ready=false
10.244.2.4 ready=true
```

이 클러스터에서는 엔드포인트가 목록에 남은 채 `ready`만 `false`로 바뀌었습니다. [서비스](../k8s-service/) 글의 엔드포인트 상태 절에서 본 것처럼 파드의 `Ready`가 `false`면 엔드포인트도 `ready=false`가 되어 트래픽 대상에서 빠집니다. 파일을 다시 만들면 프로브가 성공해 `1/1`로 돌아옵니다. 반대로 `live.html`을 지우면 라이브니스 프로브가 실패해 컨테이너가 재시작되고, 이벤트에 `Unhealthy`와 `Killing`이 남습니다. 새 컨테이너는 시작 명령이 `live.html`을 다시 만들므로 프로브가 다시 성공합니다.

```text
$ kubectl exec $POD -- rm /usr/share/nginx/html/live.html && sleep 25 && kubectl get pods -l app=web
NAME                   READY   STATUS    RESTARTS      AGE
web-7b9c6d5f8b-2xkqj   1/1     Running   1 (8s ago)    4m
web-7b9c6d5f8b-v4n7m   1/1     Running   0             4m

$ kubectl describe pod $POD | grep -E "Unhealthy|Killing"
  Warning  Unhealthy  30s (x3 over 40s)  kubelet  Liveness probe failed: HTTP probe failed with statuscode: 404
  Normal   Killing    30s                kubelet  Container web failed liveness probe, will be restarted
```

![실습 결과 — 같은 파드에서 레디니스 실패는 트래픽에서만 빠지고, 라이브니스 실패는 재시작으로 이어진다](images/10_lab-compare.svg)

같은 파드에서도 두 실패의 결과가 다른 것을 확인할 수 있습니다.

오늘은 쿠버네티스의 스타트업, 라이브니스, 레디니스 프로브가 각각 무엇을 확인하고 실패하면 kubelet이 무엇을 하는지, 그리고 점검 방식과 설정 필드, 레디니스 실패가 엔드포인트에 미치는 흐름에 대해 정리하였습니다. 세 프로브가 점검 방식은 같고 실패했을 때의 동작만 다르기 때문에, 프로브를 넣을 때는 실패하면 재시작할지 트래픽에서만 뺄지를 먼저 정해 두면 좋을 것 같습니다.

다음 글에서는 HPA와 metrics-server로 파드 수를 자동으로 늘리고 줄이는 오토스케일링을 정리하겠습니다.

참고 문서: [Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/), [Pod Lifecycle — Container probes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#container-probes), [Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
