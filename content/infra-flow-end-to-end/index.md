---
title: "주문 서비스 하나로 잇는 인프라 흐름"
tags: ["Kubernetes", "Kafka", "Nginx", "Argo CD", "GitOps", "CI/CD"]
summary: "주문 서비스 하나를 놓고 요청이 응답이 되기까지, 그리고 배포·주문 이벤트·트래픽 확장·노드 장애·설정 변경·롤백이 Nginx, 쿠버네티스, 카프카, Argo CD를 어떤 순서로 지나는지 정리합니다."
---

이전에 [도커가 동작하는 흐름](../infra-flow-docker/), [카프카가 동작하는 흐름](../infra-flow-kafka/), [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/), [Nginx 요청 처리 흐름](../infra-flow-nginx/), [CI/CD 파이프라인과 Argo CD 배포 흐름](../infra-flow-cicd/)에 대해 작성하였습니다. 다섯 편에 걸쳐 기술을 하나씩 따로 정리하다 보니, 주문 버튼을 눌렀을 때 요청이 어디서 어디로 넘어가는지, 배포 한 번이 어떤 도구들을 거치는지는 한 줄로 이어지지 않았습니다.

오늘은 연재의 마지막으로, 주문 서비스 하나를 놓고 앞의 조각들이 실제로 어떻게 이어지는지 정리하도록 하겠습니다. 다루는 흐름을 요약하자면 아래와 같습니다.

1. 요청 하나의 일생 — 주문 요청이 DNS, Nginx, Ingress, 파드, DB, 카프카를 지나 응답으로 돌아오기까지
2. 배포 흐름 — PR 머지부터 CI, Nexus, Argo CD, 롤링 업데이트를 거쳐 새 파드가 트래픽을 받기까지
3. 주문 이벤트의 일생 — send()에서 복제, acks, 두 컨슈머 그룹의 poll과 커밋, 컨슈머 랙까지
4. 트래픽이 몰릴 때 — HPA가 파드를 늘리고, 컨슈머를 늘려 리밸런스로 파티션을 다시 나누기까지
5. 장애와 자가 복구 — 워커 노드 하나가 죽었을 때 쿠버네티스, Nginx, 카프카가 장애를 흡수하는 과정
6. 설정 변경 — ConfigMap 값 하나를 바꾸는 PR이 실행 중인 파드에 닿기까지
7. 롤백 흐름 — 배포 직후 5xx가 늘었을 때 git revert로 이전 ReplicaSet까지 되돌리기까지

![요청이 지나는 길과 변경이 지나는 길을 나눠 그린 주문 서비스 지도](images/01_service-map.svg)

위쪽 길은 사용자의 요청이 지나가는 길이고, 아래쪽 길은 코드와 설정을 바꿀 때 지나가는 길입니다. 요청, 이벤트, 확장, 장애 흐름은 위쪽에서, 배포, 설정 변경, 롤백 흐름은 아래쪽에서 일어납니다.

## 1. 요청 하나의 일생

주문 버튼을 누르면 0.1초 뒤에 "주문 완료"가 뜹니다. 그 사이 요청은 여러 기술을 지나는데, 기술마다 따로 배우면 요청이 어디서 어디로 넘어가는지 한 줄로 이어지지 않습니다.

이번 절에서는 `POST /api/orders` 요청 하나를 처음부터 끝까지 따라가 보겠습니다. DNS 조회, TCP와 TLS 연결, Nginx의 location 매칭, Ingress 규칙, 파드 선택, DB 저장, 카프카 발행, 응답까지 순서대로 보고, 구간마다 걸리는 시간도 함께 적었습니다. 어느 구간이 느린지 알아야 장애와 지연을 어디서 찾을지 알 수 있기 때문입니다. 전체는 약 108ms가 걸립니다.

### DNS 조회

브라우저는 먼저 shop.example.com의 IP를 알아야 합니다. 브라우저 캐시와 OS 캐시를 확인하고, 없으면 DNS 리졸버(8.8.8.8)에 묻습니다.

리졸버가 돌려준 A 레코드는 외부 로드밸런서의 공인 IP입니다. TTL 동안은 다시 묻지 않으므로 다음 요청은 이 구간을 건너뜁니다.

```bash
dig +short shop.example.com
# 203.0.113.10
```

### TCP와 TLS 핸드셰이크

외부 LB는 L4 로드밸런서입니다. TLS를 풀지 않고 TCP 연결을 여러 Nginx 중 하나로 그대로 넘깁니다. 그래서 핸드셰이크의 상대는 Nginx입니다.

TCP 3-way 핸드셰이크에 왕복 1번, TLS 1.3 핸드셰이크에 왕복 1번이 듭니다. 브라우저는 TLS Finished와 함께 첫 HTTP 요청을 보냅니다. 여기서는 브라우저와 Nginx 사이 왕복을 22ms로 잡았고, 요청이 Nginx에 닿기까지 DNS를 포함해 76ms가 걸립니다.

![DNS 조회 뒤 TCP 핸드셰이크와 TLS 1.3 핸드셰이크를 거쳐 65ms에 암호화한 주문 요청을 보내는 흐름](images/02_dns-tcp-tls.svg)

그림에서 3번까지가 DNS 조회, 4~6번이 TCP 연결, 7~9번이 TLS 연결입니다. 6번의 SYN-ACK는 LB를 거쳐 돌아오지만, 연결의 상대는 처음부터 Nginx입니다. 연결을 맺는 데 드는 왕복 2번은 첫 요청에만 듭니다. keep-alive로 연결을 다시 쓰면 다음 요청은 바로 보냅니다.

### Nginx: location 매칭과 캐시

연결을 받은 워커가 요청을 복호화합니다. Host 헤더 shop.example.com으로 server 블록을 고르고, 경로 /api/orders로 location을 고릅니다.

이 location에는 `proxy_cache`가 켜져 있습니다. 하지만 `proxy_cache_methods`의 기본값은 GET과 HEAD라서 POST는 캐시를 찾지도 저장하지도 않습니다. 상품 목록 같은 GET 응답만 캐시에서 나갑니다.

캐시를 건너뛴 요청은 `proxy_pass`로 클러스터의 Ingress 컨트롤러에 넘깁니다. 이때 upstream keepalive로 미리 열어 둔 연결을 다시 씁니다. 설정은 아래와 같습니다.

```nginx
upstream k8s_ingress {
    server 10.0.0.21:80;
    server 10.0.0.22:80;
    keepalive 32;
}

server {
    listen 443 ssl;
    http2 on;
    server_name shop.example.com;

    location /api/ {
        proxy_cache api_cache;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For
            $proxy_add_x_forwarded_for;
        proxy_pass http://k8s_ingress;
    }
}
```

### Ingress 규칙과 파드 선택

Ingress 컨트롤러는 Ingress 규칙의 host와 path로 백엔드 Service를 찾습니다. shop.example.com의 /api는 order-api Service입니다.

ingress-nginx는 Service의 ClusterIP로 보내지 않습니다. watch로 미리 받아 둔 EndpointSlice에서 준비된 파드 IP를 골라 바로 보냅니다. 고르는 방식은 기본이 라운드 로빈입니다.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  ingressClassName: nginx
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: order-api
                port:
                  number: 80
```

Nginx에서 파드까지 요청이 넘어가는 순서를 그리면 아래와 같습니다.

![Nginx가 location을 고르고 POST라 캐시를 건너뛴 뒤 Ingress 컨트롤러가 EndpointSlice에서 고른 파드 IP로 바로 보내는 흐름](images/03_nginx-ingress-pod.svg)

2번에서 요청은 캐시에 닿지 않고, 3번부터는 TLS가 풀린 평문 HTTP/1.1로 클러스터 안을 지나갑니다. 5번의 엔드포인트 목록은 요청이 올 때 묻는 것이 아니라 미리 받아 둔 것이라서 6번이 바로 이어집니다.

클러스터 안의 다른 파드가 Service 이름으로 부를 때는 길이 다릅니다. 그때는 각 노드의 kube-proxy가 만든 iptables나 IPVS 규칙이 ClusterIP를 파드 IP로 바꿉니다.

![바깥에서 Ingress로 들어온 요청은 EndpointSlice의 파드 IP로 바로 가고, 클러스터 안 호출은 ClusterIP를 거쳐 kube-proxy 규칙으로 파드 IP가 되는 두 길](images/04_ingress-vs-clusterip.svg)

### 앱 처리와 DB 저장

파드 안의 order-api 컨테이너가 요청을 받아 본문을 검증하고 주문을 DB에 저장합니다.

DB는 StatefulSet 파드 postgres-0이고, order-api는 Service 이름 postgres로 접속합니다. 커밋하면 PostgreSQL이 WAL을 디스크에 쓰고 fsync합니다. 그 디스크는 PVC data-postgres-0에 묶인 PV입니다. 파드가 다른 노드에서 다시 떠도 같은 PV가 붙으므로 주문 데이터는 남습니다.

### 주문 이벤트 발행

주문이 저장되면 order-api가 orders 토픽에 OrderCreated 이벤트를 보냅니다. 결제, 재고, 알림 서비스가 이 이벤트를 각자 읽습니다.

프로듀서는 `acks=all`입니다. 리더는 ISR에 있는 팔로워가 모두 메시지를 복제한 뒤에 확인을 보냅니다. `min.insync.replicas=2`이므로 ISR이 1개로 줄면 쓰기를 거절합니다.

```properties
acks=all
enable.idempotence=true
# 토픽 설정
min.insync.replicas=2
```

![order-api 파드가 주문을 검증해 postgres-0에 커밋한 뒤 카프카 리더에 OrderCreated를 보내고 ISR 3개 복제 뒤 확인을 받는 흐름](images/05_db-kafka.svg)

그림의 3번에서 커밋이 확정되는 자리는 PVC로 마운트한 볼륨입니다. 6번에서 팔로워 두 개가 복제를 마쳐야 7번의 확인이 옵니다. 다만 DB 커밋(4번)과 카프카 발행(7번)은 하나의 트랜잭션이 아닙니다. 둘 중 하나만 성공하는 경우를 막으려면 아웃박스 패턴을 사용합니다.

### 응답이 돌아가는 길

응답은 요청이 온 연결을 거꾸로 탑니다. 파드에서 Ingress 컨트롤러, Nginx, LB를 지나 브라우저로 갑니다.

Nginx는 백엔드가 붙인 X-Powered-By 같은 헤더를 숨기고, HSTS 같은 보안 헤더를 붙입니다. 응답은 `Cache-Control: no-store`이고 POST이므로 캐시에 저장하지 않습니다. 마지막으로 응답을 TLS로 암호화해 HTTP/2 스트림으로 보냅니다. 버튼을 누른 지 약 108ms 만에 주문 완료가 뜹니다.

```nginx
location /api/ {
    proxy_hide_header X-Powered-By;
    add_header Strict-Transport-Security
        "max-age=31536000" always;
    proxy_pass http://k8s_ingress;
}
```

![파드의 201 응답이 Ingress 컨트롤러와 Nginx를 지나며 헤더가 정리되고 암호화되어 LB를 거쳐 108ms에 브라우저에 닿는 흐름](images/06_response-path.svg)

### 정리

108ms를 구간별로 나누면 아래와 같습니다. 첫 요청에서는 연결을 맺는 구간이 가장 길고, 클러스터 안의 처리는 그보다 짧습니다.

![108ms를 DNS, TCP·TLS, Nginx, Ingress, 앱과 DB, 카프카, 응답 구간으로 나눈 시간 막대](images/07_latency-bar.svg)

- 첫 요청은 DNS 조회 1번, TCP 왕복 1번, TLS 1.3 왕복 1번을 거친 뒤에야 HTTP 요청을 보냅니다.
- L4 LB는 연결만 넘기고, TLS 종료와 location 매칭은 Nginx가 합니다.
- `proxy_cache`는 기본적으로 GET과 HEAD만 저장합니다. POST 주문 요청은 캐시를 건너뜁니다.
- ingress-nginx는 EndpointSlice의 파드 IP로 바로 보냅니다. ClusterIP와 kube-proxy는 클러스터 안 호출에 쓰입니다.
- DB는 PVC에 묶인 볼륨에 커밋하고, 카프카는 `acks=all`로 ISR 복제 뒤에 확인합니다.
- 응답은 같은 연결을 거꾸로 돌아가며 Nginx가 헤더를 정리하고 다시 암호화합니다.

각 구간을 직접 확인할 때는 아래 명령을 사용합니다.

```bash
dig +short shop.example.com
curl -w "%{time_connect} %{time_appconnect} %{time_total}\n" -o /dev/null -s https://shop.example.com/
kubectl get endpointslices -l kubernetes.io/service-name=order-api
kubectl get ingress shop
```

TLS 종료, server·location 매칭, 리버스 프록시, 프록시 캐시는 [Nginx 요청 처리 흐름](../infra-flow-nginx/)에서, Ingress, Service, PV와 PVC는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서, acks=0 / 1 / all은 [카프카가 동작하는 흐름](../infra-flow-kafka/)에서 자세히 정리하였습니다.

## 2. 배포 흐름

배포는 한 도구의 일이 아닙니다. 커밋 하나가 빌드, 이미지 저장소, Git, 클러스터 컨트롤러, 노드를 차례로 거쳐야 새 버전이 트래픽을 받습니다. 어디서 멈췄는지 모르면 배포가 왜 끝나지 않는지도 알 수 없습니다.

이번 절에서는 주제별로 따로 본 조각을 한 줄로 이어 보겠습니다. CI는 테스트한 코드를 불변 이미지로 만들어 Nexus에 올리고, 매니페스트의 태그만 바꿉니다. Argo CD는 그 커밋을 보고 클러스터에 적용하고, 쿠버네티스는 새 ReplicaSet으로 파드를 하나씩 바꿉니다. 새 파드는 readiness를 통과해야 트래픽을 받고, 옛 파드는 정해진 절차로 조용히 끝납니다.

### PR 머지가 CI를 깨운다

리뷰를 통과한 PR이 main에 머지되면 앱 저장소에 커밋 a1b2c3d가 생깁니다. 저장소는 웹훅으로 CI에 push 이벤트를 보내고, CI 러너는 그 커밋을 체크아웃합니다. 이후 만들어지는 이미지 태그와 매니페스트 커밋에는 모두 이 SHA가 붙어, 어떤 코드가 배포됐는지 끝까지 따라갈 수 있습니다.

### 캐시로 줄이고, 테스트하고, 빌드한다

의존성은 lockfile 해시를 키로 저장해 둔 캐시에서 복원합니다. lockfile이 바뀌지 않았으면 캐시 HIT이라 내려받기를 건너뜁니다.

테스트가 하나라도 실패하면 파이프라인은 여기서 멈추고 이미지는 만들어지지 않습니다. 통과하면 docker build로 이미지를 만듭니다. Dockerfile에서 의존성 레이어를 소스보다 먼저 두었기 때문에 의존성 레이어도 레이어 캐시로 재사용됩니다.

```bash
npm ci && npm test
docker build -t nexus.example.com/web:a1b2c3d .
```

### Nexus에 올리고 태그를 커밋한다

docker push는 레이어마다 레지스트리에 이미 있는지 먼저 묻습니다. base와 deps 레이어는 이미 있으므로 건너뛰고, 바뀐 앱 레이어 하나만 올립니다.

마지막으로 CI는 매니페스트 저장소에서 이미지 태그를 a1b2c3d로 바꾸는 커밋을 push합니다. CI가 가진 것은 이 저장소의 쓰기 권한뿐이고, 클러스터 자격 증명은 없습니다.

```bash
docker push nexus.example.com/web:a1b2c3d
kustomize edit set image web=nexus.example.com/web:a1b2c3d
```

PR 머지부터 태그 커밋까지 62초를 그리면 아래와 같습니다.

![PR 머지가 웹훅으로 CI를 깨우고, 캐시 복원과 테스트, 빌드를 거쳐 Nexus에 앱 레이어만 올린 뒤 매니페스트 태그를 커밋하는 흐름](images/08_ci-to-nexus.svg)

그림의 7번에서 base·deps 레이어를 건너뛰고 8번에서 앱 레이어만 올라갑니다. 10번의 커밋이 CI가 하는 마지막 일이고, 이 뒤로는 클러스터 쪽에서 당겨 가는 흐름입니다.

빌드, push, 그리고 뒤에서 볼 노드의 pull까지 같은 레이어 단위로 움직입니다. 바뀐 앱 레이어만 새로 만들고, 새로 올리고, 새로 받습니다.

![빌드에서는 base·deps 레이어를 캐시로 쓰고 앱 레이어만 새로 만들며, push에서는 이미 있는 레이어를 건너뛰고, 노드 pull에서는 없던 앱 레이어만 받는 세 단계](images/09_layer-reuse.svg)

### Argo CD가 감지하고 비교한다

Argo CD는 매니페스트 저장소의 웹훅을 받으면 바로, 웹훅이 없으면 약 3분 주기의 새로 고침에서 새 커밋을 알아챕니다. 새 커밋으로 렌더링한 원하는 상태와 클러스터의 라이브 상태를 비교하면 Deployment의 이미지만 다릅니다. 그래서 OutOfSync가 됩니다.

### apply와 새 ReplicaSet

자동 동기화가 Deployment를 적용하면 파드 템플릿의 이미지가 바뀝니다. Deployment 컨트롤러는 새 템플릿으로 ReplicaSet v2를 만들고 replicas를 하나 늘립니다.

ReplicaSet 컨트롤러가 파드를 만들면, 스케줄러가 아직 노드가 없는 그 파드를 보고 자원이 맞는 노드에 배정(bind)합니다.

![매니페스트 저장소 웹훅을 받은 Argo CD가 새 커밋을 가져와 이미지만 다르다고 판정하고 apply하면, 컨트롤러 매니저가 ReplicaSet v2를 만들고 스케줄러가 새 파드를 노드 2에 배정하는 흐름](images/10_argocd-to-schedule.svg)

그림의 4번 apply 이후로 Argo CD는 직접 파드를 만들지 않습니다. API 서버에 원하는 상태를 적어 두면, 컨트롤러 매니저와 스케줄러가 각자 watch로 변경을 받아 자기 몫을 합니다.

### 이미지 pull, readiness, 엔드포인트

노드 2의 kubelet이 자기에게 배정된 파드를 보고 컨테이너 런타임(containerd)에 이미지를 요청합니다. 노드에 없는 레이어만 Nexus에서 받습니다.

컨테이너가 떠도 readiness 프로브를 통과하기 전에는 트래픽을 받지 않습니다. 통과하면 EndpointSlice에 들어가 Service가 이 파드로도 요청을 보냅니다.

![노드 2 kubelet이 새 파드를 받아 Nexus에서 앱 레이어만 받고 컨테이너를 띄운 뒤, readiness 성공 후 EndpointSlice에 들어가는 흐름](images/11_pull-ready-endpoint.svg)

4번에서 컨테이너가 시작된 뒤 5번 readiness 성공까지 5초 동안은, 파드가 떠 있어도 요청이 오지 않습니다. 6번에서 엔드포인트에 들어간 뒤부터 트래픽을 받습니다.

### 옛 파드는 조용히 끝난다

새 파드가 Ready가 되면 Deployment 컨트롤러가 v1을 하나 줄입니다. 지워질 파드는 Terminating이 되어 곧바로 엔드포인트에서 빠집니다.

동시에 kubelet은 preStop 훅을 실행하고, 끝나면 컨테이너에 SIGTERM을 보냅니다. 앱은 받던 요청을 마저 처리하고 종료합니다. `terminationGracePeriodSeconds`(기본 30초) 안에 끝나지 않으면 SIGKILL로 강제 종료됩니다.

preStop에서 몇 초 기다리는 이유는 엔드포인트 제거가 모든 노드와 프록시에 퍼지는 데 시간이 걸리기 때문입니다. 그 사이에 오는 요청을 놓치지 않기 위해서입니다.

```yaml
lifecycle:
  preStop:
    exec:
      command: ["sleep", "5"]
terminationGracePeriodSeconds: 30
```

![v1을 하나 줄여 Terminating이 된 파드가 엔드포인트에서 빠지고, preStop 5초 동안 제거가 퍼진 뒤 SIGTERM으로 끝나며, 같은 교체를 반복해 v2가 3개가 되는 흐름](images/12_old-pod-termination.svg)

이 "하나 늘리고, Ready 확인하고, 하나 줄이기"를 v2가 3개, v1이 0개가 될 때까지 반복합니다.

![v1 3개, v2 0개에서 시작해 v2를 하나 늘리고 Ready가 되면 v1을 하나 줄이는 교체를 세 번 반복해 v1 0개, v2 3개가 되는 과정](images/13_rolling-cycle.svg)

### 정리

- 커밋 SHA 하나가 이미지 태그, 매니페스트 커밋, Argo CD Sync 이력을 한 줄로 잇습니다.
- CI는 의존성 캐시와 레이어 캐시로 빌드를 줄이고, Nexus에는 없는 레이어만 올린 뒤 매니페스트 태그만 커밋합니다.
- Argo CD가 새 커밋을 감지해 diff하고 apply하면, Deployment 컨트롤러가 새 ReplicaSet을 만들고 스케줄러와 kubelet이 파드를 띄웁니다.
- 새 파드는 readiness를 통과해야 엔드포인트에 들어가고, 옛 파드는 엔드포인트에서 빠진 뒤 preStop, SIGTERM 순서로 끝납니다.

```bash
docker push nexus.example.com/web:<sha>
argocd app get web
kubectl rollout status deployment/web
kubectl get endpointslices -l kubernetes.io/service-name=web
```

CI 파이프라인, 빌드 캐시와 아티팩트, Nexus 버전 정책과 Docker, Argo CD 동기화는 [CI/CD 파이프라인과 Argo CD 배포 흐름](../infra-flow-cicd/)에서, 롤링 업데이트와 롤백, 스케줄링과 리소스, 프로브는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서, 멀티스테이지 빌드는 [도커가 동작하는 흐름](../infra-flow-docker/)에서 정리하였습니다. API 서버, 컨트롤러, 스케줄러, kubelet의 역할은 [쿠버네티스 알아보기](../kubernetes-intro/)에서도 다루었습니다.

## 3. 주문 이벤트의 일생

주문 하나가 저장되면 알림 발송과 매출 집계가 뒤따라야 합니다. 주문 API가 두 서비스를 직접 부르면, 어느 한쪽이 느리거나 죽을 때 주문 응답까지 늦어지고 실패한 호출을 다시 보낼 방법도 마땅치 않습니다.

그래서 주문 API는 "주문이 생성됐다"는 이벤트를 카프카 토픽 orders에 한 번 쓰고 끝냅니다. 알림과 분석은 각자의 컨슈머 그룹으로 같은 로그를 자기 속도로 읽습니다. 이번 절에서는 레코드 하나가 프로듀서의 배치 버퍼, 리더와 팔로워 브로커, 두 컨슈머 그룹, 커밋 저장소를 거치는 길을 밀리초 단위로 따라가 보겠습니다.

### send()와 파티션 결정

주문 API가 주문을 저장하고 `send()`를 부릅니다. 프로듀서는 키와 값을 직렬화한 뒤 파티셔너로 보낼 파티션을 정합니다.

키가 있으면 키 바이트의 murmur2 해시를 파티션 수로 나눈 나머지가 파티션이 됩니다. 같은 주문 번호는 늘 같은 파티션으로 가므로 그 주문의 이벤트 순서가 지켜집니다. 여기서는 키 o-1042가 orders-0으로 갑니다.

`send()`는 네트워크로 바로 보내지 않습니다. 레코드를 파티션별 배치 버퍼(RecordAccumulator)에 넣고 곧바로 돌아옵니다. 실제 전송은 별도의 Sender 스레드가 합니다.

```java
producer.send(new ProducerRecord<>("orders", "o-1042", orderJson), callback);
```

### linger.ms 동안 배치로 모은다

배치는 `batch.size`(기본 16384바이트)가 차거나, 첫 레코드가 들어온 뒤 `linger.ms`가 지나면 보낼 준비가 됩니다. `linger.ms` 기본값은 카프카 4.0부터 5ms입니다.

그 몇 밀리초 동안 같은 파티션으로 가는 레코드가 한 배치에 모입니다. 요청 수가 줄고 압축 효율이 올라가는 대신 지연이 조금 늘어납니다. Sender 스레드는 준비된 배치를 리더 브로커별로 묶어 브로커당 Produce 요청 하나로 보냅니다.

```properties
linger.ms=5          # 4.0부터 기본값
batch.size=16384
compression.type=lz4
```

![주문 o-1042와 o-1047은 murmur2 해시 나머지가 0이라 orders-0 배치에, o-1043은 orders-2 배치에 모이고, linger.ms 5ms가 지나 orders-0 배치가 리더 브로커 1로 가는 흐름](images/14_partition-batch.svg)

그림의 4번까지가 `send()` 한 번이 하는 일이고, 여기서 호출은 이미 돌아왔습니다. 7번에서 5ms가 지나 배치가 닫히면, 8번에서 Sender 스레드가 두 레코드를 한 번에 보냅니다. orders-2 배치는 그 파티션의 리더에게 따로 갑니다.

### 리더에 쓰고 팔로워가 복제한다

리더 브로커 1이 배치를 로그 끝에 붙여 오프셋 1041, 1042를 매깁니다. 이때 로그 끝(LEO)은 1043이 됩니다.

팔로워는 리더에게 Fetch 요청을 계속 보내 둡니다. 새 데이터가 없으면 요청은 리더에서 잠시 기다리다가, 데이터가 들어오면 바로 응답을 받습니다.

팔로워가 다음 Fetch에 "1043부터 달라"고 적어 보내면, 리더는 그 팔로워가 1042까지 받았음을 압니다. ISR의 모든 복제본이 받은 위치까지 하이 워터마크(HW)가 전진합니다.

![배치 버퍼가 리더 브로커 1에 Produce를 보내 1041과 1042가 쓰이고, 기다리던 두 팔로워의 Fetch에 응답한 뒤 두 팔로워가 1043부터 요청해 HW가 1043으로 오르는 흐름](images/15_replicate-hw.svg)

3·4번에서 팔로워가 레코드를 받았다고 HW가 바로 오르지는 않습니다. 5·6번에서 팔로워가 다음 위치를 요청해야 리더가 받은 위치를 알 수 있고, 그래서 7번에서야 HW가 오릅니다.

### acks=all 응답

`acks=all`이면 리더는 ISR의 모든 복제본이 레코드를 가진 뒤, 곧 HW가 그 레코드를 넘은 뒤에 성공을 응답합니다. 카프카 3.0부터 `acks=all`이 기본값입니다.

`min.insync.replicas=2`이면 ISR이 2보다 줄었을 때 리더는 쓰기를 거절합니다(NotEnoughReplicas). 응답받은 레코드는 브로커 하나가 죽어도 남습니다.

이 주문 API는 콜백에서 성공을 확인한 뒤 사용자에게 201을 돌려줍니다. 이벤트를 잃지 않는 대신 응답에 복제 시간만큼이 더해집니다.

```properties
acks=all                # 3.0부터 기본값
min.insync.replicas=2   # 토픽 설정
```

리더의 로그와 두 위치(LEO, HW)를 그리면 아래와 같습니다. 컨슈머가 읽을 수 있는 범위도 HW로 정해지므로, 뒤의 컨슈머 단계에서도 이 그림을 그대로 사용합니다.

![리더 로그의 오프셋 1041과 1042가 쓰였을 때 LEO는 1043이고, ISR이 모두 받으면 HW가 1043이 되어 acks=all 응답이 가고 컨슈머도 HW 아래만 읽는다는 그림](images/16_leo-hw-log.svg)

![리더가 첫 오프셋 1041과 함께 성공을 응답하면 Sender 스레드가 콜백을 부르고 주문 API가 사용자 앱에 201을 돌려주는 흐름](images/17_ack-callback.svg)

### 재시도해도 한 번만 쓰인다

다음 주문 o-1050을 보낸 직후 연결이 끊긴다고 해 보겠습니다. 리더는 이미 기록했지만 프로듀서는 응답을 받지 못해 같은 배치를 다시 보냅니다.

멱등 프로듀서는 시작할 때 프로듀서 ID(PID)를 받고, 파티션마다 배치에 시퀀스 번호를 붙입니다. 리더는 PID별로 최근 배치의 시퀀스를 기억해, 이미 쓴 시퀀스가 다시 오면 로그에 붙이지 않고 처음 쓴 오프셋으로 성공을 응답합니다.

카프카 3.0부터 `enable.idempotence=true`가 기본값입니다. 순서를 지키려면 `max.in.flight.requests.per.connection`이 5 이하여야 합니다.

![PID 4001 시퀀스 7로 보낸 o-1050이 오프셋 1043에 쓰인 뒤 연결이 끊기고, 100ms 뒤 같은 시퀀스로 재시도하자 리더가 중복을 알아보고 로그에 다시 붙이지 않은 채 1043으로 성공을 응답하는 흐름](images/18_idempotent-retry.svg)

주황 봉투가 재시도입니다. 5번에서 리더가 같은 PID, 같은 시퀀스를 알아보기 때문에, 로그에는 o-1050이 한 건만 남습니다. 다만 멱등성은 한 프로듀서 세션 안의 재시도 중복만 막습니다. 여러 파티션에 걸친 원자적 쓰기는 트랜잭션이 맡습니다.

### 두 그룹이 각자 poll 한다

알림과 분석은 서로 다른 컨슈머 그룹입니다. 그룹마다 orders-0을 맡은 컨슈머가 있고, 각자 자기 위치(fetch offset)부터 읽습니다. 한 그룹이 읽어도 다른 그룹의 위치는 그대로입니다.

컨슈머는 하이 워터마크 아래의 레코드만 받습니다. 아직 ISR 전체에 복제되지 않은 레코드는 리더가 죽으면 사라질 수 있어서 보여 주지 않습니다.

알림 그룹은 거의 따라와 있어 3건을 받고, 분석 그룹은 1012부터라 32건을 한 번에 받습니다. `poll()`이 돌려주는 최대 건수는 `max.poll.records`(기본 500)입니다.

### 오프셋 커밋과 컨슈머 랙

처리를 마친 컨슈머는 다음에 읽을 오프셋 1044를 커밋합니다. 커밋은 그룹 코디네이터 브로커가 내부 토픽 __consumer_offsets에 기록합니다. 컨슈머가 재시작하거나 파티션이 다른 컨슈머로 넘어가면 이 값부터 다시 읽습니다.

![알림 컨슈머는 1041부터 3건을, 분석 컨슈머는 1012부터 32건을 받아 각자 푸시 발송과 매출 집계를 마친 뒤 둘 다 다음 오프셋 1044를 커밋하는 흐름](images/19_two-groups-poll-commit.svg)

두 그룹은 같은 브로커에 다른 위치를 묻고(1·3번), 각자 처리한 뒤 따로 커밋합니다(6·8번). 처리한 뒤에 커밋하므로, 커밋 직전에 죽으면 같은 레코드를 다시 처리합니다(at-least-once). 그래서 푸시 발송처럼 부수 효과가 있는 처리는 주문 번호로 중복을 걸러야 합니다.

점심시간에 주문이 몰려 1초에 1200건이 같은 길로 쓰이고 복제되어 로그 끝이 2244까지 늘어난다고 해 보겠습니다. 컨슈머 랙은 파티션의 로그 끝 오프셋에서 그룹의 커밋 오프셋을 뺀 값입니다. 알림 그룹은 바로 따라 읽고 2244를 커밋해 랙이 0이지만, 분석 그룹의 커밋은 1044에 머물러 1200건 뒤처집니다.

```bash
kafka-consumer-groups.sh --bootstrap-server b1:9092 --describe --group analytics
# orders-0  CURRENT-OFFSET 1044
#           LOG-END-OFFSET 2244  LAG 1200
```

![로그 끝 2244에서 알림 그룹 커밋 2244를 빼면 랙 0, 분석 그룹 커밋 1044를 빼면 랙 1200이라는 막대 그림](images/20_consumer-lag.svg)

랙이 계속 커지면 처리 속도가 유입 속도보다 느린 것입니다. 컨슈머를 늘리는 이야기는 다음 절인 트래픽이 몰릴 때에서 이어집니다.

### 정리

- 키가 있는 레코드는 murmur2 해시로 파티션이 정해지고, 파티션별 배치에 `linger.ms` 동안 모였다가 리더 브로커로 갑니다.
- 팔로워가 fetch로 복제하면 하이 워터마크가 전진하고, `acks=all` 응답은 그 뒤에 갑니다. 컨슈머도 하이 워터마크 아래만 읽습니다.
- 멱등 프로듀서는 PID와 시퀀스 번호로 재시도가 만든 중복을 브로커에서 걸러 냅니다.
- 컨슈머 그룹은 저마다 위치를 가지고 같은 로그를 따로 읽으며, 처리 뒤 다음 오프셋을 __consumer_offsets에 커밋합니다.
- 컨슈머 랙은 로그 끝 오프셋에서 커밋 오프셋을 뺀 값이고, 처리 속도가 유입을 따라가지 못하면 커집니다.

```bash
kafka-topics.sh --bootstrap-server b1:9092 --describe --topic orders
kafka-console-producer.sh --bootstrap-server b1:9092 --topic orders --property parse.key=true --property key.separator=:
kafka-get-offsets.sh --bootstrap-server b1:9092 --topic orders
kafka-consumer-groups.sh --bootstrap-server b1:9092 --describe --group analytics
```

프로듀서 → 토픽 → 컨슈머, 파티션과 오프셋, 배치와 압축, 복제와 ISR, acks=0 / 1 / all, 멱등 프로듀서와 트랜잭션, 컨슈머 그룹과 리밸런싱, 컨슈머 랙은 [카프카가 동작하는 흐름](../infra-flow-kafka/)에서 하나씩 정리하였습니다. 프로듀서, 토픽, 파티션, 컨슈머의 기본 구조는 이전에 쓴 [아파치 카프카의 기본 구조](../kafka-basics/)에도 있습니다.

## 4. 트래픽이 몰릴 때

할인 행사가 시작되면 요청이 몇 분 만에 네 배로 늘어납니다. 파드 수가 고정이면 CPU가 한계에 닿아 응답이 느려지고, 뒤따르는 주문 이벤트도 컨슈머가 처리하지 못해 쌓입니다.

쿠버네티스에서는 HPA가 메트릭을 보고 Deployment의 replicas를 바꾸고, 스케줄러가 새 파드를 노드에 놓고, readiness를 통과한 파드만 Service 엔드포인트에 넣습니다. 노드가 모자라면 Cluster Autoscaler가 노드를 더합니다. 카프카 쪽은 컨슈머 인스턴스를 늘리면 그룹 코디네이터가 리밸런스로 파티션을 다시 나눕니다. 한 파티션은 그룹 안에서 한 컨슈머만 읽으므로 파티션 수가 병렬도의 상한입니다.

### 요청이 몰려 CPU가 오른다

행사가 시작되자 요청이 초당 200건에서 800건으로 늘어납니다. Service는 엔드포인트에 있는 두 파드에 요청을 나눕니다.

web 파드의 CPU requests는 200m입니다. HPA가 보는 사용률은 이 requests 대비 비율이라, 180m을 쓰면 90%입니다.

각 노드의 kubelet은 cAdvisor로 컨테이너 자원 사용량을 잽니다. metrics-server는 기본 15초마다 kubelet의 리소스 메트릭 엔드포인트를 긁어 Metrics API로 내놓습니다.

### HPA가 15초마다 계산한다

HPA 컨트롤러는 kube-controller-manager 안에서 기본 15초마다 돕니다. Metrics API에서 파드 평균 사용률을 읽고 목표와 비교합니다.

원하는 레플리카 수는 ceil(현재 레플리카 수 × 현재 값 / 목표 값)입니다. 여기서는 ceil(2 × 90 / 50) = ceil(3.6) = 4입니다. 비율이 목표의 ±10%(허용 오차) 안이면 바꾸지 않습니다.

HPA는 Deployment의 scale 서브리소스로 replicas를 4로 바꿉니다. Deployment 컨트롤러가 ReplicaSet의 replicas를 고치고, ReplicaSet 컨트롤러가 파드 두 개를 새로 만듭니다. 새 파드는 아직 노드가 정해지지 않았습니다.

```yaml
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: web }
  minReplicas: 2
  maxReplicas: 6
  metrics:
  - type: Resource
    resource:
      name: cpu
      target: { type: Utilization, averageUtilization: 50 }
```

![초당 800건이 web-1과 web-2에 나뉘어 CPU가 90%가 되고, metrics-server가 사용량을 모은 뒤 HPA가 평균 90%를 읽어 4개가 필요하다고 계산하고 replicas를 4로 바꾸는 흐름](images/21_hpa-scale-out.svg)

그림의 4번이 15초 주기로 일어나는 수집이고, 5~7번이 HPA의 한 번의 계산입니다. 8번에서 HPA가 바꾸는 것은 replicas 숫자 하나이고, 파드를 만드는 일은 9번처럼 ReplicaSet 컨트롤러가 합니다.

같은 공식은 이 절의 세 시점에서 서로 다른 결과를 냅니다. 늘릴 때, 늘린 뒤, 줄일 때를 나란히 놓으면 아래와 같습니다.

![HPA 공식이 사용률 90%에서는 4개로 늘리고, 45%에서는 허용 오차 안이라 4개를 유지하고, 20%에서는 2개를 추천하지만 안정화 창 때문에 5분 뒤에 줄이는 세 시점 비교](images/22_hpa-formula.svg)

### 스케줄러 배치와 노드 추가

스케줄러는 파드의 requests를 받아 줄 여유가 있는 노드를 고릅니다. worker-2에 자리가 있어 web-3을 그 노드에 바인딩합니다.

web-4는 남은 노드 어디에도 200m이 남지 않아 `FailedScheduling`(Insufficient cpu)으로 Pending에 머뭅니다.

Cluster Autoscaler는 자원 부족으로 배치되지 못한 파드를 보고, 그 파드가 들어갈 수 있는 노드 그룹을 늘립니다. 클라우드에서 새 VM이 뜨고 노드가 Ready가 되기까지 보통 1–3분이 걸립니다.

여기서 Cluster Autoscaler가 보는 것은 CPU 사용률이 아니라 Pending 파드입니다. requests를 실제보다 작게 적으면 노드가 늘지 않고 파드끼리 자원을 다툽니다.

### readiness 뒤에 부하가 나뉜다

컨테이너가 떴다고 바로 요청을 받지는 않습니다. readiness 프로브가 성공해야 EndpointSlice 컨트롤러가 그 파드를 Service의 엔드포인트에 넣습니다.

web-3은 노드 추가를 기다리는 동안 이미 준비를 마쳤고, web-4는 worker-3에서 이미지를 받고 뜬 뒤에 들어옵니다. 엔드포인트가 넷이 되면 요청이 네 파드에 나뉘어 평균 CPU가 목표 근처인 45%로 내려옵니다. 비율이 허용 오차 안이라 HPA는 더 늘리지 않습니다.

![web-3은 worker-2에 바로 배치되어 30초에 엔드포인트에 들어가고, web-4는 CPU가 모자라 Pending이 되어 Cluster Autoscaler가 worker-3을 더한 뒤 2분 25초에 들어가 평균 45%가 되는 흐름](images/23_schedule-autoscaler.svg)

같은 시각에 만들어진 두 파드가 트래픽을 받기 시작한 시점은 30초와 2분 25초로 2분 가까이 차이 납니다. 그 차이는 대부분 3번에서 6번까지, 노드를 새로 띄우는 시간입니다.

### 줄일 때는 300초를 기다린다

행사가 끝나 요청이 초당 200건으로 돌아오면 사용률이 20%로 떨어집니다. 계산은 ceil(4 × 20 / 50) = 2입니다.

하지만 HPA는 바로 줄이지 않습니다. 축소 안정화 창(기본 300초) 동안 나온 추천값 중 가장 큰 값을 씁니다. 트래픽이 잠깐 줄었다 다시 오를 때 파드가 사라졌다 생기는 출렁임을 막기 위해서입니다.

5분 내내 추천이 2이면 그제야 replicas를 2로 줄입니다. 종료되는 파드는 먼저 엔드포인트에서 빠지고 SIGTERM을 받습니다. 빈 노드는 Cluster Autoscaler가 기본 10분 뒤 회수합니다.

```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300   # 기본값
  scaleUp:
    stabilizationWindowSeconds: 0     # 기본값
```

![20분에 요청이 줄어 20분 15초부터 추천이 2가 되지만 지난 5분의 최댓값 4를 따르다가, 25분 15초에 5분 내내 추천이 2여서 replicas를 2로 줄이고 web-3과 web-4가 종료되는 시간 막대](images/24_scale-in-window.svg)

### 이벤트가 밀려 랙이 쌓인다

같은 시각, 주문 이벤트가 토픽 orders(파티션 3개)에 초당 1200건, 파티션마다 400건씩 들어옵니다. 알림 컨슈머 파드는 둘이고 각자 초당 500건을 처리합니다. notify-1이 P0과 P1을, notify-2가 P2를 맡습니다.

notify-2는 P2를 따라가지만, notify-1은 두 파티션을 250건씩만 처리해 파티션마다 초당 150건씩 밀립니다. 30초 만에 랙이 9000건 쌓입니다. 컨슈머가 외부 API 응답을 기다리느라 CPU는 낮을 수 있어서, CPU 기준 HPA로는 이 상황을 잡지 못합니다.

![파티션마다 초당 400건이 들어올 때 P0과 P1을 함께 맡은 notify-1은 파티션마다 250건만 처리해 초당 150건씩 밀리고, P2만 맡은 notify-2는 따라가 30초 만에 랙이 9000이 되는 그림](images/25_lag-buildup.svg)

그래서 컨슈머는 랙을 기준으로 늘립니다. KEDA의 카프카 스케일러가 기본 30초 간격으로 브로커에서 그룹의 랙을 읽어 외부 메트릭으로 HPA에 넘깁니다. 목표가 파드당 랙 1000이면 ceil(9000 / 1000) = 9가 나옵니다. 다만 KEDA 카프카 스케일러는 기본값(`allowIdleConsumers: false`)에서 레플리카가 파티션 수를 넘지 않게 막습니다. 그래서 결과는 3입니다.

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
spec:
  scaleTargetRef: { name: notify }
  triggers:
  - type: kafka
    metadata:
      consumerGroup: notify
      topic: orders
      bootstrapServers: b1:9092
      lagThreshold: "1000"
```

### 컨슈머를 늘리고 리밸런스

HPA가 Deployment notify를 3으로 늘리고, 새 파드 notify-3이 뜨면서 그룹 notify에 참여합니다. 그룹 코디네이터 브로커가 리밸런스를 시작해 파티션을 다시 나눕니다.

협력적 리밸런스(cooperative-sticky 할당자나 KIP-848 컨슈머 프로토콜)에서는 옮겨야 하는 파티션만 내려놓습니다. notify-1이 P1만 넘기고 P0은 계속 읽습니다. 예전 방식(eager)은 모든 컨슈머가 파티션을 전부 내려놓고 다시 받습니다.

넘겨받은 notify-3은 P1의 마지막 커밋 오프셋부터 이어 읽습니다. 앞 주인이 커밋하지 못한 레코드는 다시 처리될 수 있습니다.

![HPA가 notify를 3으로 늘려 notify-3이 그룹에 참여하면, 코디네이터가 notify-1에게 P1만 내려놓게 하고 P1을 notify-3에 배정해 마지막 커밋 오프셋부터 읽게 하는 흐름](images/26_rebalance.svg)

4번에서 notify-1은 P1의 오프셋을 커밋한 뒤 놓고, P0은 내려놓지 않습니다. 협력적 방식과 eager 방식의 차이는 아래와 같습니다.

![협력적 리밸런스에서는 notify-1이 P1만 넘기고 P0과 notify-2의 P2는 계속 읽지만, eager 방식에서는 모든 컨슈머가 파티션을 전부 내려놓고 다시 받는 비교](images/27_cooperative-vs-eager.svg)

### 파티션 수가 상한이다

이제 파티션마다 컨슈머가 하나씩 붙어 초당 500건을 처리합니다. 유입 400건을 앞질러 랙이 파티션마다 초당 100건씩 줄고, 1분 남짓 뒤 0이 됩니다.

레플리카를 4로 올려도 처리량은 늘지 않습니다. 예를 들어 minReplicaCount를 4로 올려 notify-4가 그룹에 참여하면 리밸런스가 일어나지만, 파티션 셋이 이미 한 컨슈머씩 배정되어 있어 notify-4에 줄 파티션이 없습니다. 한 파티션은 그룹 안에서 한 컨슈머만 읽기 때문입니다.

병렬도를 더 올리려면 파티션 수를 늘려야 합니다. 다만 파티션 수가 바뀌면 키 해시의 나머지가 달라져, 같은 키의 새 레코드가 다른 파티션으로 갑니다. 그래서 파티션 수는 처음부터 넉넉히 잡습니다.

```bash
kafka-consumer-groups.sh --bootstrap-server b1:9092 --describe --group notify --members
kafka-topics.sh --bootstrap-server b1:9092 --alter --topic orders --partitions 6
```

![파티션 P0, P1, P2에 notify-1부터 notify-3이 하나씩 붙어 랙이 1분 50초에 0이 되고, 넷째 컨슈머 notify-4는 그룹에 참여해도 배정받을 파티션이 없어 노는 그림](images/28_partition-cap.svg)

컨슈머 그룹의 병렬도 상한은 파티션 수입니다. 컨슈머를 파티션보다 많이 두면 남는 컨슈머는 장애에 대비한 대기 인원일 뿐입니다.

### 정리

- HPA는 15초마다 ceil(현재 레플리카 수 × 현재 값 / 목표 값)으로 원하는 수를 계산해 Deployment의 replicas를 바꿉니다. CPU 사용률은 requests 대비 비율입니다.
- 자원이 모자라 배치되지 못한 파드는 Pending이 되고, Cluster Autoscaler가 그 파드를 보고 노드를 더합니다.
- 새 파드는 readiness를 통과한 뒤에야 엔드포인트에 들어가 요청을 받습니다.
- 스케일 인은 축소 안정화 창(기본 300초) 동안의 가장 큰 추천값을 따라 늦게 일어납니다.
- 컨슈머는 랙을 기준으로 늘리고, 늘어나면 리밸런스로 파티션이 다시 나뉩니다. 파티션 수가 그룹 병렬도의 상한입니다.

```bash
kubectl get hpa web --watch
kubectl top pods -l app=web
kubectl get pods --field-selector=status.phase=Pending
kubectl get endpointslices -l kubernetes.io/service-name=web
kafka-consumer-groups.sh --bootstrap-server b1:9092 --describe --group notify
```

HPA, 스케줄링과 리소스, 프로브, Service, Deployment와 자가 치유는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서, 컨슈머 그룹과 리밸런싱, 컨슈머 랙, 파티션과 오프셋은 [카프카가 동작하는 흐름](../infra-flow-kafka/)에서 정리하였습니다.

## 5. 장애와 자가 복구

서버는 언젠가 죽습니다. 전원이 나가거나 커널이 멈추면 그 위의 파드도 함께 사라집니다. 사람이 알아채고 손으로 옮길 때까지 기다리면 장애가 길어집니다.

쿠버네티스는 노드가 보내는 하트비트가 끊기면 노드를 NotReady로 바꾸고, 그 노드의 파드를 트래픽에서 빼고, 일정 시간 뒤 다른 노드에 다시 만듭니다. 다른 계층도 각자 장애를 흡수합니다. Nginx는 실패한 upstream 서버를 잠시 빼고, 카프카는 죽은 브로커 대신 ISR에서 새 리더를 고릅니다. 이번 절에서는 워커 노드 하나가 죽었을 때 계층마다 이 일이 어떻게, 얼마나 걸려 일어나는지 정리하겠습니다.

### 워커 노드 2가 멈춘다

각 노드의 kubelet은 kube-node-lease 네임스페이스의 Lease 오브젝트를 10초마다 갱신합니다. 이것이 노드의 하트비트입니다.

노드 2의 전원이 나가면 kubelet도 함께 멈춥니다. 파드 api-b와 api-c의 컨테이너도 사라지지만, API 서버에는 아직 Running으로 남아 있습니다. 알려 줄 kubelet이 없기 때문입니다. 노드 컨트롤러는 5초마다(node-monitor-period) 모든 노드의 Lease를 확인합니다.

```bash
kubectl get lease -n kube-node-lease
# NAME    HOLDER  AGE
# node2   node2   ...  (갱신 멈춤)
```

### 유예 기간 뒤 NotReady

node-monitor-grace-period 동안 Lease가 갱신되지 않으면 노드 컨트롤러는 노드의 Ready 조건을 Unknown으로 바꿉니다. `kubectl get nodes`에는 NotReady로 보입니다. 기본값은 40초이고, 쿠버네티스 1.32부터는 50초입니다.

Ready가 False가 아니라 Unknown인 것은 kubelet이 아무 보고도 하지 않았기 때문입니다. 그래서 not-ready가 아니라 `node.kubernetes.io/unreachable:NoExecute` taint를 붙입니다. kubelet이 Ready=False를 보고한 경우에만 not-ready taint가 붙습니다. 이 taint를 견디지 못하는 파드는 노드에서 쫓겨나고, 새 파드도 이 노드에 배치되지 않습니다.

```bash
kubectl get nodes
# NAME    STATUS     ROLES   AGE
# node2   NotReady   <none>  41d

kubectl describe node node2 | grep Taints
# node.kubernetes.io/unreachable:NoExecute
```

![kubelet이 Ready=False를 보고하면 not-ready taint가, 아무 보고 없이 유예 기간이 지나면 Ready=Unknown과 unreachable taint가 붙는 두 갈래](images/29_unknown-vs-false.svg)

### 트래픽에서 제외

노드 컨트롤러는 NotReady 노드에 있는 파드의 Ready 조건도 False로 바꿉니다.

EndpointSlice 컨트롤러는 Ready가 아닌 파드를 지우지 않습니다. 엔드포인트는 남기고 conditions.ready를 false로 바꿉니다. 각 노드의 kube-proxy와 Ingress 컨트롤러는 이 변경을 watch로 받아 api-b와 api-c로 트래픽을 보내지 않습니다.

그 전 40초 동안은 Service가 죽은 파드로도 요청을 보냈습니다. 이 틈은 앞단의 재시도와 타임아웃이 메웁니다.

![노드 2가 멈춘 뒤 Lease 갱신이 오지 않아 40초에 유예가 끝나고, 노드 컨트롤러가 Ready=Unknown과 unreachable taint, 파드 Ready=False를 기록해 43초에 EndpointSlice와 kube-proxy 규칙에서 빠지는 흐름](images/30_node-notready.svg)

그림의 10번까지 와도 파드는 아직 지워지지 않았습니다. 트래픽에서만 빠졌고, 남은 파드 2개가 요청을 모두 받습니다.

### 300초 뒤 축출

파드를 만들 때 DefaultTolerationSeconds 어드미션 플러그인이 not-ready와 unreachable taint에 대한 toleration을 `tolerationSeconds: 300`으로 넣어 둡니다. 그래서 파드는 taint가 붙은 뒤 5분을 버팁니다.

5분 안에 노드가 돌아오면 아무 일도 없습니다. 잠깐 네트워크가 끊긴 것까지 파드를 옮기면 오히려 손해이기 때문입니다.

5분이 지나면 컨트롤러 매니저가 파드를 삭제합니다. kubelet이 응답하지 않으므로 파드는 Terminating으로 남지만, ReplicaSet은 삭제 중인 파드를 개수에 세지 않습니다.

```yaml
tolerations:
  - key: node.kubernetes.io/unreachable
    operator: Exists
    effect: NoExecute
    tolerationSeconds: 300
```

빠른 이동이 필요하면 파드 스펙에 `tolerationSeconds`를 더 짧게 적습니다.

### 새 파드를 만들고 배치

ReplicaSet 컨트롤러는 부족한 2개만큼 새 파드를 만듭니다. 새 파드는 nodeName이 비어 있는 Pending 상태입니다.

스케줄러는 필터 단계에서 unreachable taint가 붙은 노드 2를 뺍니다. 남은 노드 1과 3에 점수를 매기고, 같은 Deployment 파드가 고르게 퍼지도록 하나씩 배치합니다.

### 컨테이너 시작과 복구

노드 1과 3의 kubelet이 자기 노드에 묶인 파드를 보고 컨테이너를 띄웁니다. `imagePullPolicy`가 IfNotPresent이고 이미지가 노드에 이미 있으면 pull 없이 몇 초 만에 뜹니다. 없으면 레지스트리에서 받는 시간이 더해집니다.

readinessProbe가 성공하면 파드가 Ready가 되고 엔드포인트에 들어갑니다. 파드 4개가 다시 요청을 받습니다. 장애부터 여기까지 약 6분이 걸렸습니다.

```bash
kubectl get pods -o wide -l app=order-api
# api-a  Running      node1
# api-b  Terminating  node2
# api-c  Terminating  node2
# api-d  Running      node3
# api-e  Running      node1
# api-f  Running      node3
```

![taint가 붙은 지 300초가 지나 api-b와 api-c가 삭제되고, ReplicaSet이 활성 2개를 보고 api-e와 api-f를 만들어 스케줄러가 노드 2를 빼고 노드 1과 3에 배치한 뒤 5분 50초에 엔드포인트에 들어가는 흐름](images/31_evict-recreate.svg)

그림에서 1번부터 6번까지는 같은 5분 42초 안에 일어납니다. 오래 걸리는 것은 축출 전의 300초 기다림이고, 축출 뒤 새 파드가 Ready가 되기까지는 8초입니다. 삭제 중인 api-b와 api-c는 엔드포인트에 terminating 조건으로 남습니다.

### 같은 장애, Nginx는 몇 초

클러스터 앞의 Nginx는 노드들의 NodePort를 upstream으로 둡니다. 노드 2가 죽은 직후부터 node2:30080 연결이 실패합니다.

Nginx의 수동 헬스 체크는 실제 요청의 실패를 셉니다. `fail_timeout` 10초 안에 3번 실패하면 그 서버를 10초 동안 뺍니다. 10초 뒤 요청 하나로 다시 시험해 보고, 또 실패하면 다시 뺍니다.

실패한 요청은 `proxy_next_upstream`에 따라 다음 서버로 다시 보냅니다. 다만 POST 같은 비멱등 요청은 기본적으로 다시 보내지 않습니다.

```nginx
upstream k8s_nodes {
    server node1:30080 max_fails=3 fail_timeout=10s;
    server node2:30080 max_fails=3 fail_timeout=10s;
    server node3:30080 max_fails=3 fail_timeout=10s;
}

location / {
    proxy_connect_timeout 2s;
    proxy_next_upstream error timeout;
    proxy_pass http://k8s_nodes;
}
```

![라운드 로빈 차례가 된 node2로 보낸 GET이 2초 만에 시간 초과로 실패해 node3로 다시 보내지고, 10초 안에 3번 실패한 node2가 10초 동안 빠졌다가 17초에 다시 시험받는 흐름](images/32_nginx-max-fails.svg)

그림의 3번처럼 GET이라서 다음 서버로 다시 보낼 수 있습니다. 여기서 `proxy_connect_timeout`의 기본값은 60초입니다. 죽은 서버는 RST도 보내지 않으므로 짧게 잡아야 실패를 빨리 셀 수 있습니다.

### 같은 원리, 카프카 리더 교체

이번에는 카프카 브로커 b1이 죽었다고 해 보겠습니다. b1은 파티션 orders-0의 리더입니다. 프로듀서와 컨슈머는 리더하고만 통신하므로 이 파티션의 읽기와 쓰기가 멈춥니다.

KRaft 컨트롤러는 브로커 하트비트가 `broker.session.timeout.ms`(기본 9초) 동안 오지 않으면 b1을 펜싱합니다. 그리고 ISR에 남은 b2를 새 리더로 고르고 리더 에포크를 올립니다.

`acks=all`로 쓴 메시지는 ISR 모두에 복제된 뒤 확인됐으므로 b2에도 있습니다. 프로듀서는 오류를 받으면 메타데이터를 새로 받아 b2로 재시도합니다.

```properties
# 브로커 설정
unclean.leader.election.enable=false

kafka-topics.sh --describe --topic orders \
  --bootstrap-server b2:9092
# Partition: 0  Leader: 2  Isr: 2,3
```

![리더 b1이 멈춰 orders-0 쓰기가 실패하고, 9초 동안 하트비트가 없자 KRaft 컨트롤러가 b1을 펜싱해 ISR에서 빼고 b2를 새 리더로 고른 뒤 프로듀서가 메타데이터를 새로 받아 b2에 다시 쓰는 흐름](images/33_kafka-leader-failover.svg)

세 계층 모두 실패를 감지하고, 후보에서 빼고, 남은 쪽으로 넘깁니다. 다른 것은 감지 시간입니다. Nginx 몇 초, 카프카 약 9초, 쿠버네티스 엔드포인트 40초, 파드 재생성 약 6분입니다.

![같은 장애를 Nginx는 몇 초, 카프카는 약 9초, 쿠버네티스 엔드포인트는 40초, 파드 재생성은 약 6분 만에 흡수한다는 감지 시간 비교](images/34_detection-times.svg)

### 정리

- kubelet은 Lease를 10초마다 갱신합니다. node-monitor-grace-period(기본 40초, 1.32부터 50초) 동안 끊기면 노드가 NotReady가 됩니다.
- NotReady 노드의 파드는 Ready=False가 되고, EndpointSlice에는 ready=false로 남아 트래픽을 받지 않습니다. 파드가 지워진 것은 아닙니다.
- 기본 toleration 300초가 지나면 파드가 축출되고, ReplicaSet이 부족분을 만들어 스케줄러가 남은 노드에 배치합니다.
- Nginx는 `max_fails`와 `fail_timeout`으로 실패한 upstream을 몇 초 만에 빼고, 멱등 요청은 다음 서버로 다시 보냅니다.
- 카프카는 브로커 세션이 끊기면 ISR에서 새 리더를 고릅니다. `acks=all`로 쓴 메시지는 잃지 않습니다.
- 계층마다 감지 시간이 다르므로, 짧은 계층이 긴 계층의 틈을 메웁니다.

```bash
kubectl get nodes
kubectl describe node node2
kubectl get pods -o wide -l app=order-api
kubectl get endpointslices -l kubernetes.io/service-name=order-api
kafka-topics.sh --describe --topic orders --bootstrap-server b2:9092
```

Deployment와 자가 치유, 스케줄링과 리소스, 프로브, Service는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서, 로드 밸런싱은 [Nginx 요청 처리 흐름](../infra-flow-nginx/)에서, 복제와 ISR은 [카프카가 동작하는 흐름](../infra-flow-kafka/)에서, 재시작 정책과 헬스체크는 [도커가 동작하는 흐름](../infra-flow-docker/)에서 정리하였습니다.

## 6. 설정 변경

로그 레벨을 info에서 debug로 바꾸려고 ConfigMap을 고쳤는데, 어떤 파드는 바로 바뀌고 어떤 파드는 그대로인 경우가 있습니다. 설정이 언제 어디까지 반영되는지 모르면 고쳤다고 믿고 엉뚱한 곳을 보게 됩니다.

GitOps에서는 설정도 매니페스트 저장소의 코드입니다. PR이 머지되면 Argo CD가 클러스터의 ConfigMap을 바꿉니다. 여기까지는 이미지 배포와 같습니다. 그다음이 다릅니다. ConfigMap을 환경 변수로 읽는 파드는 재시작 전까지 옛 값을 쓰고, 볼륨으로 마운트한 파드는 잠시 뒤 파일이 바뀌고, subPath로 마운트한 파일은 바뀌지 않습니다. 그래서 파드 템플릿에 설정의 체크섬을 annotation으로 넣습니다. 설정이 바뀌면 템플릿이 바뀌고, Deployment가 롤링 업데이트로 파드를 새로 띄웁니다.

### PR로 설정을 바꾼다

설정은 매니페스트 저장소에 ConfigMap YAML로 있습니다. 클러스터에서 `kubectl edit`로 고치지 않고, 저장소에서 고쳐 PR을 엽니다.

리뷰어는 diff로 무엇이 바뀌는지 봅니다. 머지되면 main 브랜치가 원하는 상태가 됩니다. 누가 언제 왜 바꿨는지는 커밋 기록에 남습니다.

```diff
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
-  LOG_LEVEL: info
+  LOG_LEVEL: debug
```

### Argo CD가 ConfigMap을 맞춘다

Argo CD는 기본 3분마다 저장소를 확인합니다. 웹훅을 걸어 두면 머지 직후 바로 압니다. 저장소와 클러스터가 다르면 앱 상태가 OutOfSync가 됩니다.

자동 Sync가 켜져 있으면 Argo CD가 바뀐 매니페스트를 API 서버에 적용합니다. ConfigMap app-config의 LOG_LEVEL이 debug가 됩니다.

Argo CD가 하는 일은 여기까지입니다. ConfigMap 오브젝트를 바꿀 뿐, 그것을 쓰는 파드를 재시작하지 않습니다.

```bash
argocd app get shop
# Sync Status:   OutOfSync from main (a91c)
# Health Status: Healthy

argocd app sync shop
```

![개발자가 LOG_LEVEL을 바꾸는 PR을 열어 리뷰 승인 뒤 머지하면, 매니페스트 저장소 웹훅을 받은 Argo CD가 diff를 보고 apply해 etcd의 app-config가 debug로 바뀌는 흐름](images/35_config-pr-sync.svg)

그림의 마지막 7번에서 바뀐 것은 API 서버에 저장된 ConfigMap 오브젝트뿐입니다. 실행 중인 파드가 이 값을 언제 보게 되는지는 파드가 ConfigMap을 어떻게 읽느냐에 달려 있습니다.

### env로 읽는 파드는 그대로

환경 변수는 컨테이너 프로세스가 시작될 때 한 번 정해집니다. 쿠버네티스는 실행 중인 프로세스의 환경 변수를 바꿀 방법이 없습니다. 그래서 api 파드는 ConfigMap이 바뀐 뒤에도 LOG_LEVEL=info로 돕니다. 파드를 다시 만들어야 새 값을 읽습니다.

```yaml
env:
  - name: LOG_LEVEL
    valueFrom:
      configMapKeyRef:
        name: app-config
        key: LOG_LEVEL
```

`kubectl get configmap`에는 debug가 보이는데 앱 로그는 info로 남습니다. 이 차이가 설정 변경에서 가장 흔한 혼란입니다.

### 볼륨은 늦게 바뀌고 subPath는 안 바뀐다

ConfigMap을 볼륨으로 마운트하면 키마다 파일이 생깁니다. kubelet은 주기적인 동기화(기본 1분) 때 ConfigMap이 바뀐 것을 보고 파일을 새로 씁니다. 그래서 몇십 초에서 1분 남짓 늦게 바뀝니다.

파일은 새 디렉터리에 쓴 뒤 ..data 심볼릭 링크를 바꿔 한 번에 교체합니다. 앱이 파일을 다시 읽어야 새 값을 씁니다.

subPath로 파일 하나만 마운트하면 심볼릭 링크 교체를 따라가지 못합니다. batch 파드의 파일은 계속 info입니다.

```yaml
volumeMounts:
  # worker: 디렉터리째 마운트, 갱신됨
  - name: config
    mountPath: /etc/config
  # batch: subPath, 갱신 안 됨
  - name: config
    mountPath: /etc/app/LOG_LEVEL
    subPath: LOG_LEVEL
```

같은 ConfigMap을 세 파드가 세 방식으로 읽을 때의 결과는 아래와 같습니다.

![ConfigMap이 debug로 바뀐 뒤 env로 읽는 api 파드는 info 그대로, 볼륨으로 마운트한 worker 파드는 kubelet 동기화 뒤 debug, subPath로 마운트한 batch 파드는 info로 남는 비교](images/36_env-volume-subpath.svg)

![kubelet이 주기 동기화에서 변경을 보고 worker 파드에는 새 파일을 쓰고 ..data 링크를 바꾸지만 subPath로 마운트한 batch 파드의 파일은 갱신하지 않고, worker가 파일을 다시 읽어 debug를 쓰는 흐름](images/37_kubelet-sync-data-link.svg)

worker 파드에서도 2번의 링크 교체만으로 끝나지 않습니다. 4번처럼 앱이 파일 변경을 감지해 다시 읽어야 새 로그 레벨을 씁니다.

### 체크섬 annotation으로 재시작

파드 템플릿의 annotation에 ConfigMap 내용의 해시를 넣어 두었다면 결과가 달라집니다. 설정이 바뀌면 해시가 바뀌고, 같은 커밋에서 파드 템플릿도 바뀝니다.

Deployment는 템플릿이 바뀌면 새 ReplicaSet을 만들어 롤링 업데이트를 합니다. 이미지가 같아도 파드가 새로 뜨고, 새 파드는 시작할 때 새 값을 읽습니다. `imagePullPolicy`가 IfNotPresent이고 이미지가 노드에 있으면 pull 없이 바로 뜹니다.

Helm은 템플릿에서 sha256sum으로 이 체크섬 annotation을 만듭니다. Kustomize의 configMapGenerator는 방식이 다릅니다. annotation 대신 ConfigMap 이름에 app-config-5k2h9t 같은 해시 접미사를 붙이고, 파드 템플릿의 참조도 그 이름으로 바꿉니다. 참조가 바뀌니 역시 롤링 업데이트가 일어납니다.

```yaml
spec:
  template:
    metadata:
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
```

![Helm은 ConfigMap 내용의 sha256sum을 checksum/config annotation에 넣고, Kustomize는 ConfigMap 이름에 해시 접미사를 붙여 참조를 바꾸는데, 두 방식 모두 파드 템플릿이 바뀌어 롤링 업데이트가 일어나는 비교](images/38_helm-vs-kustomize.svg)

### 새 파드가 새 값으로 뜬다

새 ReplicaSet의 파드가 하나씩 뜨고, readiness가 통과하면 옛 파드가 하나씩 내려갑니다. `maxUnavailable`과 `maxSurge`가 속도를 정합니다.

새 파드는 시작할 때 환경 변수를 읽으므로 LOG_LEVEL=debug로 돕니다. 롤링 업데이트이므로 요청은 끊기지 않습니다.

![같은 커밋을 렌더링하니 파드 템플릿 annotation이 9c1e…로 바뀌어 있어 Argo CD가 ConfigMap과 함께 Deployment를 적용하고, 롤링 업데이트로 새 파드가 LOG_LEVEL=debug로 떠 Ready가 되는 흐름](images/39_checksum-rollout.svg)

체크섬이 없다면 `kubectl rollout restart deployment/api`로 손으로 재시작해야 합니다. GitOps에서는 저장소에 남지 않는 이 방법보다 체크섬이 낫습니다.

### Secret도 같은 흐름

Secret도 ConfigMap과 똑같이 반영됩니다. 환경 변수는 재시작 전까지 그대로이고, 볼륨 마운트는 kubelet 동기화 뒤 바뀌고, subPath는 바뀌지 않습니다.

다른 점은 저장소에 평문을 둘 수 없다는 것입니다. Sealed Secrets나 SOPS로 암호화해 두거나, External Secrets Operator가 외부 비밀 저장소에서 가져오게 합니다.

비밀번호를 바꿀 때도 체크섬 annotation으로 파드를 다시 띄웁니다. 새 값을 다 쓰기 전까지 DB가 옛 비밀번호도 받아 주어야 끊기지 않습니다.

```yaml
spec:
  template:
    metadata:
      annotations:
        checksum/config: 9c1e…
        checksum/secret: 7b40…
```

![Argo CD가 복호화한 새 Secret과 checksum/secret이 바뀐 Deployment를 적용하면 롤링 업데이트가 다시 시작되어 새 파드가 DB_PASSWORD=v2로 뜨고, 그동안 DB는 옛 비밀번호도 받아 주는 흐름](images/40_secret-rotation.svg)

### 정리

- 설정 변경도 PR, 머지, Argo CD Sync를 거칩니다. Argo CD는 ConfigMap을 바꿀 뿐 파드를 재시작하지 않습니다.
- 환경 변수로 읽는 값은 컨테이너가 다시 시작될 때까지 바뀌지 않습니다.
- 볼륨으로 마운트한 파일은 kubelet 동기화 뒤 바뀝니다. subPath로 마운트한 파일은 바뀌지 않습니다.
- Helm은 체크섬 annotation으로, Kustomize는 이름 해시 접미사로 파드 템플릿을 바꿔 롤링 업데이트를 일으킵니다.
- Secret도 같은 규칙을 따르고, 저장소에는 암호화해 둡니다.

```bash
argocd app get shop
argocd app sync shop
kubectl rollout restart deployment/api
kubectl exec deploy/api -- printenv LOG_LEVEL
```

ConfigMap과 Secret, 롤링 업데이트와 롤백, apply가 파드가 되기까지는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서, GitOps: push와 pull, Argo CD 동기화, Argo CD 자가 치유와 롤백은 [CI/CD 파이프라인과 Argo CD 배포 흐름](../infra-flow-cicd/)에서 정리하였습니다.

## 7. 롤백 흐름

배포가 끝나자마자 오류가 늘면 원인을 찾기 전에 사용자 피해부터 멈춰야 합니다. 그런데 손에 잡히는 대로 되돌리면 Git과 클러스터가 어긋나, 잠시 뒤 자동 동기화가 문제 버전을 다시 배포하기도 합니다.

GitOps에서 클러스터를 바꾸는 길은 Git 하나입니다. 그래서 롤백도 배포와 같은 길로 합니다. 이미지 태그를 바꾼 커밋을 git revert하면 Argo CD가 그 커밋을 새 원하는 상태로 받아 적용합니다. 쿠버네티스는 replicas 0으로 남겨 둔 이전 ReplicaSet을 다시 늘리고 문제 ReplicaSet을 줄입니다. 이전 이미지는 노드에 남아 있는 경우가 많아 복구가 빠릅니다.

### 배포 직후 5xx가 늘어난다

a1b2c3d 배포가 끝나고 몇 분 뒤, v2 파드가 일부 요청에 500을 돌려주기 시작합니다. readiness 프로브는 /healthz/ready만 보므로 파드는 여전히 Ready입니다.

모니터링이 Service 뒤 파드들의 응답 코드를 모아 5xx 비율이 0.1%에서 8%로 오른 것을 보고 알림을 보냅니다. readiness 통과는 "요청을 받을 수 있다"는 뜻일 뿐, 새 버전이 올바르게 동작한다는 뜻은 아닙니다.

### 고칠까, 되돌릴까

오류가 배포 시각과 맞물리고 v2 파드에서만 난다면 새 버전이 원인일 가능성이 높습니다. 이때는 원인을 찾기보다 먼저 되돌려 피해를 멈추는 편이 낫습니다.

되돌리는 데 드는 시간은 이미지가 이미 있어서 몇십 초입니다. 수정 커밋을 만들어 CI를 다시 도는 것보다 훨씬 빠릅니다.

![주문 요청이 v2 파드에서 500으로 끝나고, 3분 뒤 모니터링이 5xx 8%를 보고 당번 개발자에게 알리면, 개발자가 대시보드에서 배포 직후 v2에서만 나는 오류임을 확인하고 롤백을 결정하는 흐름](images/41_5xx-alert-decide.svg)

그림의 6번에서 확인하는 것은 두 가지입니다. 오류가 a1b2c3d 배포 직후부터 시작됐는지, v2 파드에서만 나는지입니다. 둘 다 맞으면 7번에서 원인 분석은 뒤로 미루고 롤백부터 합니다.

### 매니페스트를 git revert한다

이미지 태그를 a1b2c3d로 바꾼 커밋 c9를 git revert하면 태그를 9f8e7d6으로 되돌리는 새 커밋 c10이 생깁니다. c9도 이력에 그대로 남습니다.

Argo CD는 웹훅이나 주기 새로 고침으로 c10을 가져오고, 원하는 상태가 바뀌었으니 OutOfSync로 판정합니다.

```bash
git revert c9
git push
```

### Argo CD가 Sync한다

자동 동기화가 Deployment를 적용하면 파드 템플릿의 이미지가 9f8e7d6으로 돌아갑니다.

템플릿이 이전 리비전과 같아져 템플릿 해시도 v1과 같습니다. 그래서 Deployment 컨트롤러는 새 ReplicaSet을 만들지 않고 replicas 0으로 남아 있던 v1을 다시 씁니다.

![개발자가 c9를 되돌리는 c10을 push하면 Argo CD가 웹훅을 받아 c10을 가져와 OutOfSync로 판정하고 apply하며, 컨트롤러 매니저가 템플릿 해시가 v1과 같아 v1 ReplicaSet을 다시 늘리기로 하는 흐름](images/42_revert-sync.svg)

![커밋 c9 위에 c9를 되돌린 c10이 쌓여 이미지가 9f8e7d6으로 돌아가고, 템플릿 해시가 v1과 같아 새 ReplicaSet 없이 replicas 0으로 남아 있던 v1을 다시 쓰는 그림](images/43_revert-history-hash.svg)

c10은 c9를 지우는 커밋이 아니라 c9 위에 쌓이는 새 커밋입니다. Deployment 쪽에서도 새 ReplicaSet이 생기지 않고, 배포 때 0으로 줄여 둔 v1이 다시 쓰입니다.

### v1을 늘리고 v2를 줄인다

교체 방식은 배포 때와 같습니다. v1을 하나 늘리고, 새 파드가 Ready가 되면 v2를 하나 줄입니다. 이전 이미지가 노드에 남아 있으면 pull 없이 바로 뜹니다. v2 파드가 하나씩 엔드포인트에서 빠지면서 500을 받는 요청의 비율도 함께 줄어듭니다.

### 오류율이 정상으로 돌아온다

모든 요청이 v1 파드로 가면서 5xx 비율이 배포 전 수준으로 돌아옵니다. Argo CD는 Synced · Healthy가 됩니다.

Git에는 c9와 그것을 되돌린 c10이 모두 남아 있습니다. 문제를 고친 뒤에는 새 이미지로 다시 배포하면 됩니다.

![컨트롤러 매니저가 v1을 하나 늘려 캐시된 이미지로 몇 초 만에 엔드포인트에 넣고 v2를 하나 줄이는 교체를 반복해 v1 3개가 되면, 주문 요청이 v1에서 201로 처리되고 10분에 5xx가 0.1%로 돌아오는 흐름](images/44_scale-back-recover.svg)

### 다른 롤백 방법과 비교

Argo CD UI의 롤백(argocd app rollback)은 예전에 Sync했던 리비전을 다시 적용합니다. 하지만 자동 동기화가 켜진 앱에서는 거부되므로 먼저 자동 동기화를 꺼야 하고, 롤백 뒤에도 Git HEAD와 달라 OutOfSync로 남습니다.

kubectl rollout undo는 클러스터의 Deployment만 이전 리비전으로 바꿉니다. Git은 여전히 a1b2c3d이므로 드리프트가 생기고, selfHeal이 켜져 있으면 Argo CD가 곧바로 Git 상태, 즉 문제 버전으로 다시 되돌립니다.

둘 다 급할 때 쓸 수는 있지만 결국 Git을 고쳐야 끝납니다. 처음부터 git revert를 하면 배포와 같은 길로, 기록을 남기며 되돌릴 수 있습니다.

```bash
# 비교: 쓰지 않는 쪽이 낫다
argocd app set web --sync-policy none && argocd app rollback web <id>
kubectl rollout undo deployment/web
```

![git revert는 Git과 클러스터가 함께 9f8e7d6으로 돌아가고, Argo CD UI 롤백은 자동 동기화를 꺼야 하며 OutOfSync로 남고, kubectl rollout undo는 클러스터만 바뀌어 selfHeal이 문제 버전으로 다시 되돌리는 세 방법 비교](images/45_rollback-methods.svg)

GitOps에서 롤백의 정석은 git revert입니다. 다른 방법은 Git과 클러스터를 어긋나게 만듭니다.

### 정리

- 배포 직후 5xx가 늘면 readiness와 상관없이 새 버전을 의심하고, 원인 분석보다 롤백을 먼저 합니다.
- GitOps 롤백은 이미지 태그 커밋을 git revert하는 것입니다. Argo CD가 그 커밋을 받아 Sync합니다.
- 템플릿이 이전 리비전과 같아지면 Deployment는 replicas 0으로 남은 이전 ReplicaSet을 다시 늘리고, 캐시된 이미지 덕분에 빠르게 복구됩니다.
- UI 롤백은 자동 동기화를 꺼야 하고, kubectl rollout undo는 드리프트를 만들어 selfHeal이 되돌립니다.

```bash
git revert <commit> && git push
argocd app get web
kubectl rollout status deployment/web
kubectl get rs -l app=web
```

Argo CD 자가 치유와 롤백, GitOps: push와 pull, Argo CD 동기화, 배포 전략은 [CI/CD 파이프라인과 Argo CD 배포 흐름](../infra-flow-cicd/)에서, 롤링 업데이트와 롤백, Service, 프로브는 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서 정리하였습니다.

## 마무리

오늘은 주문 서비스 하나를 놓고 요청 하나의 일생, 배포, 주문 이벤트, 트래픽 확장, 장애와 자가 복구, 설정 변경, 롤백까지 일곱 가지 흐름을 정리하였습니다. 기술을 하나씩 정리할 때는 각자의 동작만 보였는데, 한 서비스 위에 올려 놓고 보니 readiness, EndpointSlice, ISR, Git 커밋처럼 같은 개념이 여러 흐름에서 반복해서 등장한다는 것을 알 수 있었습니다.

특히 장애 흐름에서 계층마다 감지 시간이 몇 초에서 몇 분까지 다르다는 점과, 롤백도 배포와 같은 길로 해야 Git과 클러스터가 어긋나지 않는다는 점이 기억에 남습니다. 이번 글로 인프라 흐름 공부 연재를 마치고, 앞으로 각 흐름에서 궁금한 부분이 생기면 해당 편을 다시 찾아보면서 보완하려고 합니다.
