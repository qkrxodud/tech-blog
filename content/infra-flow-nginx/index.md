---
title: "Nginx 요청 처리 흐름"
tags: ["Nginx", "리버스 프록시", "로드 밸런싱", "TLS", "캐시"]
summary: "Nginx가 이벤트 루프로 연결을 처리하는 구조와 reload, server·location 매칭, 정적 파일과 캐시 헤더, 리버스 프록시, 로드 밸런싱, TLS 종료, 요청 제한, 프록시 캐시를 요청이 흐르는 순서대로 정리합니다."
---

이전에 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에 대해 작성하였습니다. 그 글에서는 파드가 만들어지는 과정부터 Deployment, Service, Ingress, HPA까지 클러스터 안에서 워크로드와 요청이 어떻게 흘러가는지 정리하였습니다. 오늘은 서비스 맨 앞단에 자주 놓이는 Nginx가 요청을 어떻게 받아서 처리하는지 정리하도록 하겠습니다.

Nginx가 왜 이벤트 기반으로 만들어졌는지부터 살펴보고, 마스터와 워커 구조, server·location 매칭, 정적 파일과 캐시 헤더, 리버스 프록시, 로드 밸런싱, TLS 종료, 요청 제한, 프록시 캐시 순서로 정리하겠습니다. 각 절에는 요청이 누구에게서 누구에게로 가는지 흐름도를 함께 두었습니다.

## 왜 Nginx인가

동시 접속이 수천을 넘으면 연결마다 스레드나 프로세스를 하나씩 붙이는 웹 서버는 메모리와 CPU가 바닥납니다. 대부분의 연결은 그저 기다리는 중인데도 그렇습니다.

2000년 무렵에는 한 서버에서 동시 연결 1만 개를 처리하는 문제를 C10K라고 불렀습니다. 연결마다 실행 흐름을 하나씩 두는 방식으로는 스레드 생성 비용과 문맥 교환 비용을 감당할 수 없었습니다.

Nginx는 소수의 워커 프로세스가 각자 논블로킹 이벤트 루프를 돕니다. 커널(epoll, kqueue)이 읽고 쓸 준비가 된 소켓만 알려 주면, 워커 하나가 수천 개의 연결을 번갈아 처리합니다. 같은 구조로 정적 파일 서빙, 리버스 프록시, 로드 밸런싱을 한 프로세스에서 하기 때문에 서비스 맨 앞단에 자주 놓입니다.

### 연결마다 스레드 하나

전통적인 서버는 연결이 들어오면 스레드나 프로세스를 하나 붙입니다. 그 스레드는 요청을 읽고, 응답을 쓰고, 다음 요청을 기다리는 동안 계속 붙어 있습니다. 접속이 수백 개일 때는 코드가 단순하고 잘 동작합니다. 요청마다 스레드를 만드는 방식과 쓰레드 풀의 차이는 [웹 애플리케이션 이해](../spring-mvc-web-app/)에서도 정리한 적이 있습니다.

### 동시 접속 1만에서 무너진다

접속이 1만 개가 되면 스레드도 1만 개입니다. 스레드마다 스택 메모리가 잡히고, 커널은 1만 개의 실행 흐름을 번갈아 돌리느라 문맥 교환에 CPU를 씁니다. 그런데 대부분의 연결은 느린 네트워크에서 다음 바이트를 기다리는 중입니다. 일은 하지 않으면서 자원만 붙잡고 있는 셈입니다.

연결 100개일 때와 1만 개일 때 스레드 서버가 어떻게 되는지 그리면 아래와 같습니다.

![연결 100개는 스레드 100개로 200 OK를 돌려주지만, 연결 1만 개에서는 스레드 1만 개의 문맥 교환에 CPU를 쓰다가 메모리가 모자라 2.5초에 타임아웃이 나는 흐름](images/01_thread-server-collapse.svg)

연결이 많다는 것과 일이 많다는 것은 다릅니다. 기다리는 연결에 실행 흐름을 하나씩 줄 필요는 없습니다.

### 이벤트 루프로 처리

Nginx는 CPU 코어 수만큼의 워커 프로세스만 띄웁니다. 각 워커는 소켓을 논블로킹으로 열고 이벤트 루프를 돕니다.

워커는 epoll(리눅스)이나 kqueue(BSD) 같은 커널 기능에 "읽거나 쓸 준비가 된 소켓"을 묻습니다. 준비된 소켓만 조금씩 처리하고 다시 묻습니다. 기다리는 연결은 메모리 몇 KB만 차지합니다. 설정은 아래와 같습니다.

```nginx
worker_processes auto;
events {
    worker_connections 8192;
}
```

같은 1만 개의 연결이 Nginx로 들어오면 아래와 같이 처리됩니다.

![연결 1만 개가 Nginx로 들어오면 워커가 epoll_wait로 준비된 소켓 목록만 받아 처리하고, 스레드 2개가 아닌 워커 2개로 1만 연결에 200 OK를 보내는 흐름](images/02_event-loop-worker.svg)

1만 개의 연결에 1만 개의 스레드를 붙이지 않고, 워커 2개가 준비된 소켓만 골라 응답합니다.

### 한 곳에서 여러 역할

같은 이벤트 루프가 디스크의 정적 파일을 보내고, 동적 요청은 뒤의 앱 서버로 넘깁니다. 앱 서버가 여러 대면 요청을 나눠 보내는 로드 밸런서 역할도 합니다. 웹 서버, 리버스 프록시, 로드 밸런서가 아래처럼 한 설정 파일에 모입니다.

```nginx
server {
    listen 80;
    location /static/ { root /var/www; }
    location / { proxy_pass http://app; }
}
upstream app {
    server 10.0.0.11:8080;
    server 10.0.0.12:8080;
}
```

정적 파일 요청과 동적 요청 두 개가 들어왔을 때의 흐름은 아래와 같습니다.

![Nginx가 /static/app.css는 디스크에서 바로 읽어 보내고, /orders 요청은 app 서버 1과 app 서버 2로 나눠 넘긴 뒤 app 서버 1의 200 OK를 클라이언트에 돌려주는 흐름](images/03_one-nginx-many-roles.svg)

다만 워커 안에서 오래 막히는 작업을 하면 그 워커의 모든 연결이 함께 멈춥니다. 무거운 계산은 뒤의 앱 서버에 맡깁니다.

정리하면 아래와 같습니다.

- 연결마다 스레드를 붙이는 방식은 동시 접속이 많아지면 메모리와 문맥 교환 비용으로 무너집니다.
- Nginx는 소수의 워커가 epoll 같은 이벤트 알림으로 준비된 소켓만 처리합니다.
- 기다리는 연결은 적은 메모리만 차지해 워커 하나가 수천 연결을 맡습니다.
- 정적 파일 서빙, 리버스 프록시, 로드 밸런싱을 한 Nginx가 함께 합니다.

버전과 설정, 떠 있는 프로세스는 아래 명령으로 확인합니다.

```bash
nginx -V
nginx -t
ps -ef | grep nginx
```

## 1. 요청 처리 구조

설정을 바꿀 때마다 웹 서버를 내렸다 올리면 그 순간 처리 중이던 요청이 끊깁니다. 접속이 많은 서비스에서는 몇 초의 중단도 오류 수천 건이 됩니다.

Nginx는 역할을 둘로 나눕니다. 마스터 프로세스는 설정을 읽고 포트를 열고 워커를 관리합니다. 실제 요청은 워커 프로세스들이 처리합니다. 이 구조 덕분에 설정을 다시 읽을 때 새 워커를 먼저 띄우고, 옛 워커는 하던 요청을 마친 뒤 내려가게 할 수 있습니다. 연결을 끊지 않고 설정이 바뀝니다.

### 마스터가 설정을 읽는다

nginx를 실행하면 마스터 프로세스가 먼저 뜹니다. 마스터는 보통 root 권한으로 돌기 때문에 1024 아래 포트도 열 수 있습니다. 마스터는 nginx.conf를 읽고 검사한 뒤 listen에 적힌 포트를 엽니다. 요청은 직접 처리하지 않습니다.

```bash
sudo nginx
```

### 워커를 띄운다

`worker_processes auto`는 CPU 코어 수만큼 워커를 띄우라는 뜻입니다. 이 서버는 코어가 2개라 워커도 2개입니다. 워커는 user 지시어에 적은 일반 사용자 권한으로 돌고, 마스터가 연 듣기 소켓을 물려받아 연결을 직접 accept합니다.

```nginx
user nginx;
worker_processes auto;
```

nginx를 실행해서 워커가 준비를 마칠 때까지의 흐름은 아래와 같습니다.

![nginx 명령으로 root 권한의 마스터가 시작되어 nginx.conf와 include한 파일을 읽고 80 포트를 연 뒤, 워커 1과 워커 2를 fork하고 워커가 권한을 낮춰 ready를 알리는 흐름](images/04_master-start-workers.svg)

마스터는 설정을 읽고 포트를 여는 데까지만 하고, 연결을 받는 일은 일반 사용자 권한의 워커가 맡습니다.

### 워커의 이벤트 루프

워커는 소켓을 논블로킹으로 다루고 epoll_wait로 준비된 소켓만 받아 처리합니다. 한 요청이 디스크나 백엔드를 기다려도 다른 연결을 계속 처리합니다. 워커 하나가 동시에 열 수 있는 연결 수는 worker_connections로 정하는데, 여기에는 백엔드로 여는 연결도 포함됩니다.

```nginx
events {
    worker_connections 4096;
}
```

접속 6,000개가 워커 두 개로 나뉘어 들어오면 아래와 같습니다.

![연결 3,000개씩 워커 1과 워커 2에 들어오고, 워커 1이 epoll_wait로 읽을 데이터가 도착한 소켓만 골라 처리한 뒤 15ms에 200 OK를 보내고 다시 이벤트를 기다리는 흐름](images/05_worker-event-loop.svg)

### 설정 수정과 검사

설정을 바꾸면 먼저 `nginx -t`로 검사합니다. 별도 프로세스가 설정 파일을 읽어 문법과 참조를 확인하고 결과만 알려 줍니다. 돌고 있는 마스터와 워커는 건드리지 않습니다.

```bash
sudo nginx -t
```

### reload로 새 워커 띄우기

`nginx -s reload`는 마스터에 SIGHUP을 보냅니다. 마스터는 설정을 다시 읽고 검사합니다. 설정이 올바르면 새 설정으로 새 워커를 띄우고, 옛 워커에게 우아한 종료를 지시합니다. 옛 워커는 새 연결을 더 받지 않습니다.

```bash
sudo nginx -s reload
```

검사부터 새 워커를 띄우기까지의 흐름은 아래와 같습니다.

![nginx -t가 바뀐 설정을 검사해 test is successful을 받고, reload가 마스터에 SIGHUP을 보내면 마스터가 새 설정을 읽어 워커 3과 워커 4를 fork한 뒤 옛 워커 1, 2에 우아한 종료를 알리는 흐름](images/06_config-test-reload.svg)

새 설정에 오류가 있으면 마스터는 오류를 기록하고 옛 워커로 계속 서비스합니다.

### reload로 옛 워커 내리기

새 연결은 새 워커가 받습니다. 옛 워커는 진행 중인 요청의 응답을 끝까지 보낸 뒤 연결을 닫습니다. 처리할 연결이 남지 않은 옛 워커는 스스로 종료합니다. 클라이언트 입장에서는 끊긴 요청이 하나도 없습니다.

```bash
ps -ef | grep "nginx: worker"
```

![10ms에 새로 들어온 연결은 새 워커 3이 받고, 옛 워커 1은 1.2초에 진행 중이던 요청의 마지막 응답을 보낸 뒤 1.3초에 종료되는 흐름](images/07_old-worker-exit.svg)

새 연결과 진행 중인 연결이 서로 다른 워커에서 처리되기 때문에, 설정을 바꾸는 동안에도 끊기는 요청이 없습니다.

정리하면 아래와 같습니다.

- 마스터는 설정을 읽고 포트를 열고 워커를 관리합니다. 요청은 워커가 처리합니다.
- `worker_processes auto`는 CPU 코어 수만큼 워커를 띄웁니다.
- 워커 하나가 이벤트 루프로 worker_connections만큼의 연결을 맡습니다.
- `nginx -s reload`는 새 워커를 띄우고 옛 워커를 요청을 마친 뒤 내려 무중단으로 설정을 바꿉니다.

```bash
nginx -t
nginx -s reload
nginx -s quit
ps -ef | grep nginx
```

## 2. server·location 매칭

한 서버에서 도메인 여러 개와 경로 수십 개를 처리하다 보면, 요청이 기대와 다른 블록으로 들어가는 일이 생깁니다. 규칙을 모르면 설정을 고쳐도 왜 안 되는지 알 수 없습니다.

Nginx는 요청 하나를 두 단계로 배정합니다. 먼저 listen과 server_name으로 어느 server 블록(가상 호스트)이 받을지 고릅니다. 다음으로 그 안에서 URI에 맞는 location 블록을 고릅니다. location 선택은 설정에 적힌 순서가 아니라 정해진 우선순위를 따릅니다. 정확 일치, `^~` 접두사, 정규식, 가장 긴 접두사의 순서를 알면 결과를 예측할 수 있습니다.

### listen으로 후보 추리기

연결이 들어온 주소와 포트를 보고, 그 주소와 포트를 listen하는 server 블록만 후보로 남깁니다. 여기서는 세 블록 모두 listen 80이라 셋 다 후보입니다. 443으로 들어온 요청이었다면 listen 443 블록만 후보가 됩니다.

```nginx
server { listen 80; server_name example.com; ... }
server { listen 80; server_name *.example.com; ... }
server { listen 80 default_server; server_name _; ... }
```

### server_name으로 고르기

후보 중에서 Host 헤더와 server_name을 비교합니다. 비교 순서는 정확한 이름, `*`로 시작하는 가장 긴 와일드카드, `*`로 끝나는 가장 긴 와일드카드, 설정 순서상 첫 번째로 맞는 정규식입니다. example.com은 server 1의 이름과 정확히 같으므로 server 1이 받고, 이제 server 1 안에서 URI `/`에 맞는 location을 찾습니다.

### 와일드카드와 default_server

Host가 api.example.com이면 정확히 맞는 이름이 없습니다. `*.example.com` 와일드카드가 맞으므로 server 2가 받습니다.

IP 주소로 직접 접속하면 Host가 어떤 server_name과도 맞지 않습니다. 이때는 그 포트의 default_server가 받습니다. default_server를 지정하지 않으면 그 포트의 첫 번째 server 블록이 기본이 됩니다.

세 가지 Host로 요청이 들어왔을 때 어느 server 블록이 받는지 그리면 아래와 같습니다.

![80 포트로 들어온 요청은 server 블록 세 개가 후보가 되고, Host: example.com은 정확히 일치하는 server 1, api.example.com은 와일드카드인 server 2, IP 주소로 접속한 요청은 default_server인 server 3이 받는 흐름](images/08_server-block-select.svg)

모르는 Host로 들어온 요청을 거절하려면 default_server 블록에서 `return 444;`로 연결을 닫습니다.

### location — 정확 일치

`location = /`는 URI가 정확히 `/`일 때만 맞습니다. 정확 일치가 맞으면 Nginx는 즉시 검색을 멈춥니다. 자주 들어오는 경로를 `=`로 적어 두면 정규식 검사까지 가지 않아 조금 빠릅니다. 아래 location 목록으로 이어서 살펴보겠습니다.

```nginx
location = / { ... }
location ^~ /static/ { ... }
location ~ \.php$ { ... }
location ~* \.(png|jpg)$ { ... }
location /api/ { ... }
location / { ... }
```

### location — ^~ 접두사

정확 일치가 없으면 접두사 location을 모두 비교해 가장 긴 것을 기억합니다. `/static/logo.png`에는 `/`와 `^~ /static/`이 맞고, 더 긴 `^~ /static/`이 기억됩니다.

기억된 가장 긴 접두사에 `^~`가 붙어 있으면 정규식 검사를 건너뛰고 그것을 고릅니다. 그래서 `~* \.(png|jpg)$`가 맞더라도 쓰이지 않습니다.

### location — 정규식과 가장 긴 접두사

가장 긴 접두사에 `^~`가 없으면 정규식 location을 설정에 적힌 순서대로 검사하고, 처음 맞는 정규식이 이깁니다. `~`는 대소문자를 구분하고 `~*`는 구분하지 않습니다.

`/api/report.php`는 가장 긴 접두사가 `/api/`이지만 `~ \.php$`가 맞아 정규식 블록이 받습니다. `/api/users`는 맞는 정규식이 없어 기억해 둔 `/api/`가 받습니다.

위 location 목록에서 네 URI가 각각 어느 블록으로 가는지 판단 순서대로 그리면 아래와 같습니다.

![location 선택 순서 — 정확 일치가 맞으면 바로 고르고, 아니면 가장 긴 접두사를 기억한 뒤 ^~가 붙어 있으면 그것을 고르고, 없으면 정규식을 순서대로 보다가 맞는 것이 없을 때 기억한 접두사를 쓴다. /는 = /, /static/logo.png는 ^~ /static/, /api/report.php는 ~ \.php$, /api/users는 /api/로 간다](images/09_location-priority.svg)

정규식끼리는 순서가 중요하기 때문에 더 구체적인 정규식을 위에 둡니다.

정리하면 아래와 같습니다.

- listen 주소와 포트로 후보를 추리고, Host 헤더를 server_name과 비교해 server 블록을 고릅니다.
- server_name은 정확한 이름, 앞 와일드카드, 뒤 와일드카드, 정규식 순서로 비교합니다. 없으면 default_server가 받습니다.
- location은 `=` 정확 일치가 맞으면 바로 끝납니다.
- 가장 긴 접두사에 `^~`가 있으면 정규식을 건너뜁니다. 없으면 정규식을 순서대로 보고, 맞는 것이 없을 때 가장 긴 접두사를 씁니다.

```bash
nginx -T
curl -H "Host: api.example.com" http://localhost/
nginx -s reload
```

## 3. 정적 파일과 캐시 헤더

정적 파일을 앱 서버가 매번 읽어 보내면 앱의 일꾼이 파일 전송에 묶입니다. 브라우저도 이미 가진 파일을 페이지를 열 때마다 다시 받습니다.

Nginx는 URI를 디스크 경로로 바꿔 파일을 직접 보냅니다. sendfile을 쓰면 커널이 파일을 소켓으로 바로 복사해 사용자 공간을 거치지 않습니다. 응답에 Cache-Control, ETag 같은 캐시 헤더를 붙이면 브라우저가 파일을 저장해 두고 재사용합니다. 기한이 지나면 바뀌었는지만 묻고, 그대로면 본문 없이 304를 받습니다.

### root — URI를 그대로 붙인다

root는 URI 전체를 root 경로 뒤에 붙여 파일 경로를 만듭니다. `root /var/www`에서 `/assets/app.3f9a.js`를 요청하면 `/var/www/assets/app.3f9a.js`를 찾습니다.

```nginx
server {
    listen 80;
    root /var/www;
}
```

### sendfile과 캐시 헤더

`sendfile on`이면 Nginx는 sendfile() 시스템 콜로 커널에 "이 파일을 이 소켓으로 보내라"고만 합니다. 커널이 페이지 캐시에서 소켓으로 바로 복사하기 때문에 사용자 공간 복사가 없습니다.

Nginx는 정적 파일 응답에 Last-Modified와 ETag를 기본으로 붙입니다. ETag는 파일의 수정 시각과 크기로 만듭니다. 해시가 붙은 파일명은 내용이 바뀌면 이름도 바뀌므로 오래 캐시해도 안전합니다.

```nginx
sendfile on;

location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}
```

자바스크립트 파일 하나를 처음 요청했을 때의 흐름은 아래와 같습니다.

![브라우저가 /assets/app.3f9a.js를 요청하면 Nginx가 /var/www 뒤에 URI를 붙여 파일을 열고, sendfile()로 커널에 전송을 맡겨 페이지 캐시에서 200과 Cache-Control, ETag, Last-Modified 헤더가 나가고 브라우저가 1년 동안 신선한 것으로 저장하는 흐름](images/10_root-sendfile.svg)

Nginx가 파일 내용을 직접 읽어 옮기지 않고, 파일과 소켓만 넘기면 커널이 페이지 캐시에서 바로 보냅니다.

### max-age 안에서는 요청하지 않는다

Cache-Control max-age 기간 안에서는 브라우저가 서버에 아무것도 묻지 않고 캐시에서 바로 꺼내 씁니다. 네트워크 요청이 아예 없으므로 가장 빠르고, Nginx 로그에도 남지 않습니다.

### ETag 재검증과 304

index.html은 배포마다 바뀌므로 `Cache-Control: no-cache`를 줍니다. no-cache는 저장하지 말라는 뜻이 아니라, 쓰기 전에 매번 서버에 확인하라는 뜻입니다. 브라우저는 저장해 둔 ETag를 If-None-Match에 담아 보내고, 파일이 그대로면 Nginx는 본문 없이 304 Not Modified만 보냅니다.

```nginx
location = /index.html {
    add_header Cache-Control "no-cache";
}
```

max-age가 남은 파일과 no-cache인 index.html을 다시 쓸 때를 함께 그리면 아래와 같습니다.

![app.3f9a.js는 max-age가 남아 서버에 묻지 않고 브라우저 캐시를 쓰고, index.html은 저장한 ETag를 If-None-Match에 담아 묻자 Nginx가 stat()으로 현재 ETag를 계산해 본문 없이 304를 보내고 브라우저가 캐시의 index.html을 그대로 쓰는 흐름](images/11_browser-cache-304.svg)

위쪽은 Nginx까지 요청이 가지 않고, 아래쪽은 요청은 가지만 본문 없이 304만 돌아옵니다.

### alias — location 부분을 바꾼다

alias는 location에 맞은 부분을 alias 경로로 바꿉니다. `location /img/`에 `alias /data/pics/`면 `/img/a.png`가 `/data/pics/a.png`가 됩니다. 같은 자리에 `root /data/pics`를 쓰면 URI 전체가 붙어 `/data/pics/img/a.png`를 찾습니다.

```nginx
location /img/ {
    alias /data/pics/;
}
```

같은 `/img/a.png` 요청이 root와 alias에서 어느 경로가 되는지 비교하면 아래와 같습니다.

![같은 /img/a.png 요청에 root /data/pics는 URI 전체를 붙여 /data/pics/img/a.png를 찾고, alias /data/pics/는 location에 맞은 /img/를 바꿔 /data/pics/a.png를 열어 200 OK로 이미지를 보내는 비교](images/12_root-vs-alias.svg)

location 끝에 `/`가 있으면 alias 끝에도 `/`를 맞춰 씁니다. 하나만 빠지면 경로가 어긋납니다.

### try_files로 SPA 처리

SPA는 `/users/42` 같은 경로를 브라우저에서 처리하기 때문에 디스크에는 그런 파일이 없습니다. try_files는 적힌 순서대로 파일이 있는지 확인합니다. `$uri` 파일도 `$uri/` 디렉터리도 없으면 마지막 인자 `/index.html`로 내부 리다이렉트합니다.

```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

새로 고침으로 `/users/42`를 직접 요청하면 아래와 같이 처리됩니다.

![새로 고침으로 /users/42를 요청하면 Nginx가 /var/www/users/42 파일과 /var/www/users/42/ 디렉터리를 차례로 찾고, 둘 다 없어 마지막 인자 /index.html로 내부 리다이렉트해 200 index.html을 보내는 흐름](images/13_try-files-spa.svg)

index.html을 받은 앱이 `/users/42` 화면을 그립니다.

정리하면 아래와 같습니다.

- root는 URI 전체를 경로 뒤에 붙이고, alias는 location에 맞은 부분을 바꿉니다.
- try_files는 파일과 디렉터리를 차례로 찾고, 없으면 마지막 인자로 넘깁니다.
- sendfile은 커널이 파일을 소켓으로 바로 보내게 해 복사를 줄입니다.
- max-age 안에서는 요청이 없고, 기한이 지나면 ETag로 재검증해 304를 받습니다.

```bash
curl -I http://localhost/assets/app.3f9a.js
curl -I -H 'If-None-Match: "6f1a2b-1c4"' http://localhost/index.html
nginx -t
```

## 4. 리버스 프록시

앱 서버를 인터넷에 바로 열면 TLS, 정적 파일, 느린 클라이언트 처리까지 앱이 다 떠안습니다. 앱 서버를 바꾸거나 늘릴 때마다 클라이언트가 알아야 할 주소도 바뀝니다.

리버스 프록시는 클라이언트 앞에서 요청을 받아 뒤의 앱 서버(업스트림)로 대신 보냅니다. 클라이언트는 프록시 주소 하나만 압니다. 대신 앱 입장에서는 모든 요청이 프록시에서 온 것처럼 보이기 때문에, 원래 클라이언트 주소와 Host를 헤더로 넘겨줘야 합니다. 업스트림이 죽거나 느릴 때 프록시가 어떤 오류를 내는지도 알아야 합니다.

### proxy_pass 기본 동작

`proxy_pass http://app:8080;`은 이 location의 요청을 app:8080으로 보내라는 뜻입니다. Nginx가 업스트림에 새 HTTP 요청을 만듭니다.

헤더를 따로 정하지 않으면 Host는 업스트림 이름인 app:8080으로 바뀝니다. 업스트림과는 HTTP/1.0으로 말하고 응답이 끝나면 연결을 닫습니다. 앱이 보는 접속 주소는 클라이언트가 아니라 Nginx의 주소입니다.

```nginx
location / {
    proxy_pass http://app:8080;
}
```

![Host: shop.example.com으로 들어온 GET /orders를 Nginx가 app:8080에 새 연결을 열어 Host: app:8080, HTTP/1.0으로 보내고, 앱의 200 OK를 받은 뒤 연결을 닫고 클라이언트에 전달하는 흐름](images/14_proxy-pass-default.svg)

앱 쪽에서 보면 Host도 접속 주소도 원래 요청과 다릅니다.

### 원래 정보를 헤더로 전달

`proxy_set_header Host $host`로 클라이언트가 보낸 원래 Host를 넘깁니다. 앱이 도메인별로 동작하거나 리다이렉트 주소를 만들 때 필요합니다.

X-Real-IP와 X-Forwarded-For에는 클라이언트 주소를 넣습니다. `$proxy_add_x_forwarded_for`는 받은 X-Forwarded-For 뒤에 `$remote_addr`를 덧붙입니다. X-Forwarded-Proto는 원래 요청이 http인지 https인지 알려 줍니다.

```nginx
location / {
    proxy_pass http://app:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

같은 요청이 헤더 네 개를 달고 가면 아래와 같습니다.

![같은 GET /orders를 Nginx가 Host, X-Real-IP, X-Forwarded-For, X-Forwarded-Proto 네 헤더에 원래 Host와 클라이언트 주소 203.0.113.7, 스킴을 담아 app에 보내고, 앱이 원래 클라이언트 주소를 로그에 남긴 뒤 200 OK로 응답하는 흐름](images/15_proxy-set-header.svg)

X-Forwarded-For는 클라이언트가 위조할 수 있습니다. 앱은 신뢰하는 프록시가 덧붙인 값만 믿어야 합니다.

### 업스트림이 죽으면 502

앱 프로세스가 죽어 8080 포트에 아무도 없으면 연결이 거부됩니다. Nginx는 업스트림에서 올바른 응답을 받지 못했다는 뜻으로 502 Bad Gateway를 돌려줍니다. 연결 자체가 proxy_connect_timeout(기본 60초) 안에 맺어지지 않으면 504가 됩니다.

![앱 프로세스가 죽어 8080 포트가 닫힌 뒤 GET /orders가 들어오면 Nginx의 connect()가 ECONNREFUSED로 거부되어 error.log에 connect() failed가 남고 클라이언트는 502 Bad Gateway를 받는 흐름](images/16_upstream-502.svg)

### 응답이 느리면 504

앱은 살아 있지만 DB를 기다리느라 응답이 오지 않는 경우입니다. proxy_read_timeout(기본 60초)은 업스트림에서 연속한 두 번의 읽기 사이에 기다리는 시간입니다. 이 시간이 지나도록 아무 데이터도 오지 않으면 Nginx는 업스트림 연결을 닫고 504 Gateway Timeout을 돌려줍니다.

```nginx
proxy_connect_timeout 5s;
proxy_read_timeout 60s;
```

![무거운 GET /report를 앱에 넘기자 앱이 DB에 몇 분 걸리는 집계 쿼리를 보내고 기다리는 동안, 60초 동안 응답 데이터가 오지 않아 Nginx가 업스트림 연결을 닫고 504 Gateway Timeout을 돌려주는 흐름](images/17_upstream-504.svg)

연결이 거부되면 502가 되고, 연결이나 응답 데이터를 기다리다 시간이 지나면 504가 됩니다. 타임아웃을 무작정 늘리면 느린 요청이 워커 연결을 오래 붙잡습니다. 오래 걸리는 작업은 비동기로 바꾸는 편이 낫습니다.

### keepalive로 연결 재사용

기본 설정에서는 요청마다 업스트림 연결을 새로 열고 닫습니다. 요청이 많으면 TCP 핸드셰이크 비용과 TIME_WAIT 소켓이 쌓입니다.

upstream 블록에 keepalive를 주면 워커마다 그 수만큼 유휴 연결을 남겨 두고 다음 요청에 재사용합니다. HTTP/1.1과 빈 Connection 헤더가 함께 필요합니다.

```nginx
upstream app {
    server app:8080;
    keepalive 16;
}
location / {
    proxy_pass http://app;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
}
```

요청 두 개가 연달아 올 때 연결이 어떻게 재사용되는지 그리면 아래와 같습니다.

![첫 GET /orders는 업스트림 연결을 새로 열어 HTTP/1.1로 보내고 응답 뒤 연결을 유휴 풀에 넣으며, 다음 GET /cart는 핸드셰이크 없이 유휴 연결 #1로 바로 보내고 응답 뒤 연결이 다시 유휴 풀로 돌아가는 흐름](images/18_upstream-keepalive.svg)

정리하면 아래와 같습니다.

- proxy_pass는 요청을 업스트림으로 넘깁니다. 기본 Host는 업스트림 이름이 됩니다.
- Host, X-Real-IP, X-Forwarded-For, X-Forwarded-Proto로 원래 요청 정보를 앱에 전달합니다.
- 업스트림 연결 실패는 502, 응답 시간 초과는 504가 됩니다.
- upstream keepalive와 `proxy_http_version 1.1`, 빈 Connection 헤더로 연결을 재사용합니다.

```bash
curl -i http://shop.example.com/orders
tail -f /var/log/nginx/error.log
nginx -t && nginx -s reload
```

## 5. 로드 밸런싱

앱 서버 한 대로는 몰리는 요청을 다 받지 못합니다. 서버를 늘려도 앞에서 요청을 나눠 줄 곳이 없으면 클라이언트가 어느 서버로 갈지 알 수 없습니다.

nginx는 upstream 블록에 서버 여러 대를 묶고, proxy_pass로 그 묶음에 요청을 보냅니다. 클라이언트는 nginx 주소 하나만 압니다. 분배 방식은 기본 라운드 로빈에 weight, least_conn, ip_hash를 골라 씁니다. 오픈소스 nginx는 실제 요청이 실패하는 것을 보고 서버를 잠시 빼는 패시브 헬스체크를 합니다.

### upstream과 라운드 로빈

upstream 블록에 이름을 붙이고 서버를 나열합니다. `proxy_pass http://app`은 이 묶음으로 요청을 보냅니다. 분배 방식을 적지 않으면 라운드 로빈이고, 요청이 올 때마다 다음 서버로 차례대로 보냅니다.

```nginx
upstream app {
    server app1:8080;
    server app2:8080;
    server app3:8080;
}

server {
    listen 80;
    location / {
        proxy_pass http://app;
    }
}
```

### weight로 비율 조정

weight는 서버가 받을 몫의 비율이고 기본값은 1입니다. 성능이 좋은 서버에 큰 값을 줍니다. weight가 3, 1, 1이면 요청 5개 중 3개가 app1로 갑니다. nginx는 한 서버에 몰아서 보내지 않고 사이사이 섞어 보냅니다.

```nginx
upstream app {
    server app1:8080 weight=3;
    server app2:8080;
    server app3:8080;
}
```

라운드 로빈과 weight=3일 때 요청이 어느 서버로 가는지 나란히 놓으면 아래와 같습니다.

![라운드 로빈은 요청 4개를 app1, app2, app3 순서로 보내고 네 번째에서 다시 app1로 돌아가며, weight 3:1:1은 요청 5개를 app1, app2, app1, app3, app1 순서로 섞어 다섯 개 중 세 개를 app1에 보내는 비교](images/19_round-robin-weight.svg)

### least_conn

라운드 로빈은 요청마다 걸리는 시간을 보지 않습니다. 오래 걸리는 요청이 한 서버에 쌓여도 같은 몫을 계속 보냅니다. least_conn은 지금 처리 중인 연결이 가장 적은 서버를 고릅니다. weight가 있으면 연결 수를 weight로 나눈 값을 비교합니다.

```nginx
upstream app {
    least_conn;
    server app1:8080;
    server app2:8080;
    server app3:8080;
}
```

### ip_hash로 같은 서버에 붙이기

ip_hash는 클라이언트 IP의 해시로 서버를 정합니다. 같은 IP는 서버 목록이 바뀌지 않는 한 늘 같은 서버로 갑니다. 세션을 서버 메모리에 두는 앱에서 씁니다. IPv4는 앞 세 옥텟만 해시하므로 같은 /24 대역의 클라이언트는 같은 서버로 몰립니다.

```nginx
upstream app {
    ip_hash;
    server app1:8080;
    server app2:8080;
    server app3:8080;
}
```

least_conn과 ip_hash가 서버를 고르는 기준을 비교하면 아래와 같습니다.

![least_conn은 활성 연결 수 3, 1, 0을 비교해 GET /report를 가장 적은 app3로 보내고, ip_hash는 203.0.113.7의 앞 세 옥텟 해시로 app2를 정해 로그인과 5초 뒤 GET /mypage를 모두 app2로 보내 세션을 그대로 쓰는 비교](images/20_least-conn-ip-hash.svg)

많은 사용자가 같은 NAT나 프록시 뒤에 있으면 ip_hash는 한 서버로 쏠립니다. 가능하면 세션을 Redis 같은 공유 저장소로 옮깁니다.

### 실패한 서버 잠시 빼기

max_fails는 fail_timeout 동안 허용할 실패 횟수입니다. 실패가 이 횟수에 닿으면 그 서버를 fail_timeout 동안 고르지 않습니다. 기본값은 `max_fails=1`, `fail_timeout=10s`입니다.

연결 오류나 타임아웃이 나면 proxy_next_upstream 기본값(error timeout)에 따라 같은 요청을 다음 서버로 다시 보냅니다. 그래서 클라이언트는 실패를 보지 않습니다.

```nginx
upstream app {
    server app1:8080;
    server app2:8080 max_fails=3 fail_timeout=30s;
    server app3:8080;
}
```

![라운드 로빈 차례인 app2에 연결이 거부되자 30초 안의 세 번째 실패라 app2를 30초 동안 빼고, 같은 요청을 다음 서버 app3로 다시 보내 200을 받아 클라이언트는 200만 받는 흐름](images/21_passive-fail.svg)

### 실제 요청으로 복귀 확인

fail_timeout이 지나면 nginx는 실제 클라이언트 요청 하나를 app2에 다시 보내 봅니다. 성공하면 app2가 순번에 돌아옵니다. 오픈소스 nginx에는 주기적으로 서버를 찔러 보는 능동 헬스체크(health_check)가 없고, 그것은 상용 NGINX Plus 기능입니다.

![app2가 20초에 다시 올라오고, fail_timeout 30초가 지난 뒤 들어온 실제 요청을 nginx가 app2에 시험 삼아 보내 200을 받으면 app2가 다시 분배 대상이 되는 흐름](images/22_passive-recover.svg)

패시브 헬스체크는 실제 요청이 실패해야 알아챕니다. 장애 감지가 중요하면 외부 모니터링이나 능동 검사를 함께 씁니다.

정리하면 아래와 같습니다.

- upstream으로 서버를 묶고 proxy_pass로 그 묶음에 보냅니다. 기본 분배는 라운드 로빈입니다.
- weight는 비율을, least_conn은 활성 연결 수를, ip_hash는 클라이언트 IP를 기준으로 고릅니다.
- 실패하면 다음 서버로 다시 보내고, max_fails에 닿은 서버는 fail_timeout 동안 뺍니다.
- 오픈소스 nginx의 헬스체크는 실제 요청 결과를 보는 패시브 방식입니다.

```text
upstream app { server app1:8080 weight=3; ... }
least_conn;
ip_hash;
server app2:8080 max_fails=3 fail_timeout=30s;
nginx -t && nginx -s reload
```

## 6. TLS 종료

앱 서버마다 인증서를 설치하고 갱신하면 관리할 곳이 서버 수만큼 늘어납니다. 암호화 처리도 앱마다 따로 맡아야 합니다.

TLS 종료는 맨 앞의 nginx 한 곳에서 HTTPS 연결을 받고 복호화하는 구성입니다. 인증서와 TLS 설정이 한 곳에 모입니다. nginx 뒤의 앱은 내부 네트워크에서 평문 HTTP만 다루고, 원래 요청이 HTTPS였다는 사실은 X-Forwarded-Proto 헤더로 전합니다.

### 80에서 443으로 리다이렉트

주소창에 example.com만 치면 브라우저는 보통 `http://`로 80 포트에 접속합니다. 80 포트 server 블록은 요청을 처리하지 않고 301로 같은 주소의 `https://`를 알려 주고, 브라우저는 그 주소로 다시 접속합니다.

```nginx
server {
    listen 80;
    server_name example.com;
    return 301 https://$host$request_uri;
}
```

Strict-Transport-Security 헤더(HSTS)를 보내면 브라우저가 다음부터 처음부터 https로 접속합니다.

### TLS 핸드셰이크

TLS 1.3에서 브라우저는 ClientHello에 지원하는 암호군, 키 교환 값, 접속할 이름(SNI), 쓰고 싶은 프로토콜(ALPN)을 담습니다. nginx는 SNI로 server 블록과 인증서를 고릅니다. ServerHello로 키 교환을 마치고, 이후 메시지는 암호화해 인증서와 서명을 보냅니다.

브라우저는 인증서가 신뢰하는 루트 CA까지 이어지는지, 이름이 example.com과 맞는지, 기간이 유효한지 검증합니다. 한 번 왕복으로 핸드셰이크가 끝납니다.

```nginx
server {
    listen 443 ssl;
    server_name example.com;
    ssl_certificate     /etc/nginx/tls/fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
}
```

301 리다이렉트부터 핸드셰이크가 끝날 때까지의 흐름은 아래와 같습니다.

![브라우저가 80 포트로 보낸 평문 요청에 nginx가 301로 https://example.com/을 알려 주고, 이어서 SNI example.com과 ALPN h2를 담은 ClientHello에 nginx가 SNI에 맞는 인증서를 골라 ServerHello, 인증서 체인, 서명, Finished를 보내면 브라우저가 체인과 이름, 유효 기간을 검증하고 Finished로 핸드셰이크를 마치는 흐름](images/23_https-redirect-handshake.svg)

### HTTP/2로 요청 보내기

ALPN으로 h2가 합의되면 같은 TLS 연결 위에서 HTTP/2를 씁니다. 브라우저들은 HTTP/2를 TLS 위에서만 씁니다. HTTP/2는 요청마다 스트림 번호를 붙여 연결 하나에 여러 요청과 응답을 섞어 보냅니다. 앞 응답이 늦어도 뒤 요청이 막히지 않습니다.

```nginx
server {
    listen 443 ssl;
    http2 on;
    # ...
}
```

`http2 on` 지시어는 nginx 1.25.1부터 씁니다. 이전 버전은 `listen 443 ssl http2`로 적습니다.

![한 TLS 연결 위에서 브라우저가 HTML을 스트림 1로, app.js와 style.css를 스트림 3과 5로 동시에 보내고, 먼저 준비된 스트림 5 응답이 먼저, 스트림 3 응답이 뒤이어 같은 연결로 가는 흐름](images/24_http2-streams.svg)

### 복호화하고 평문으로 전달

nginx가 TLS를 풀어 HTTP 요청을 꺼내고, proxy_pass로 백엔드에 평문 HTTP로 보냅니다. 앱은 TLS를 몰라도 됩니다. 다만 앱이 리다이렉트 URL이나 쿠키 Secure 속성을 정하려면 원래 스킴을 알아야 하므로, X-Forwarded-Proto로 https였음을 알립니다.

```nginx
location / {
    proxy_pass http://app:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

![nginx가 스트림 1의 요청을 복호화해 GET /을 꺼내고 X-Forwarded-Proto: https를 붙여 평문 HTTP/1.1로 app에 보낸 뒤, 앱의 평문 200 응답을 암호화해 HTTP/2 스트림 1로 브라우저에 보내는 흐름](images/25_tls-termination.svg)

암호화 구간은 브라우저와 nginx 사이까지이고, nginx와 앱 사이는 평문입니다. nginx와 앱 사이가 신뢰할 수 없는 네트워크라면 `proxy_pass https://`로 다시 암호화합니다.

### 인증서 갱신과 reload

Let's Encrypt 인증서는 유효 기간이 90일입니다. certbot 같은 도구가 만료 전에 새 인증서를 받아 같은 경로에 둡니다. nginx는 인증서를 시작할 때와 reload할 때 읽습니다. `nginx -s reload`를 하면 새 워커가 새 인증서로 연결을 받고, 기존 워커는 하던 요청을 마치고 내려갑니다.

```bash
certbot renew
nginx -t && nginx -s reload
```

![60일째에 certbot renew가 만료 30일 전 새 인증서를 받아 파일을 바꾸고, reload로 새 워커가 새 인증서를 읽어 연결이 끊기지 않으며, 새로 맺는 ClientHello부터 새 인증서를 받는 흐름](images/26_cert-renew-reload.svg)

정리하면 아래와 같습니다.

- TLS 종료는 nginx 한 곳에서 HTTPS를 받고 복호화하는 구성입니다.
- 80 포트는 301로 443에 넘기고, 443 server 블록에 인증서와 개인키를 둡니다.
- TLS 1.3 핸드셰이크는 한 번 왕복으로 끝나고, ALPN으로 HTTP/2를 고릅니다.
- 백엔드에는 평문으로 보내고 X-Forwarded-Proto로 원래 스킴을 알립니다.
- 인증서를 바꾼 뒤 `nginx -s reload`로 무중단 반영합니다.

```bash
nginx -t
nginx -s reload
certbot renew
openssl s_client -connect example.com:443 -servername example.com
```

## 7. 요청 제한

봇 하나가 로그인 API를 초당 수백 번 두드리면 앱과 DB가 그 요청을 처리하느라 정상 사용자까지 느려집니다.

nginx의 limit_req는 키(보통 클라이언트 IP)마다 요청 속도를 잽니다. 정한 속도를 넘는 요청은 앱에 닿기 전에 nginx에서 거절합니다. 속도는 누출 버킷 방식으로 재고, burst로 순간적인 몰림을 얼마나 받아 줄지, nodelay로 받아 준 요청을 기다리게 할지 정합니다.

### zone과 rate 정하기

limit_req_zone은 http 블록에 둡니다. 키 `$binary_remote_addr`는 클라이언트 IP를 이진값으로 써서 상태 하나의 크기를 줄입니다.

`zone=api:10m`은 상태를 담을 공유 메모리 10MB입니다. 1MB에 상태 약 1만 6천 개가 들어가므로 IP 약 16만 개를 추적하고, 모든 워커가 이 메모리를 함께 봅니다. `rate=10r/s`는 100ms마다 요청 하나를 허용한다는 뜻이고, nginx는 밀리초 단위로 잽니다.

```nginx
http {
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;

    server {
        location /api/ {
            limit_req zone=api;
            proxy_pass http://app;
        }
    }
}
```

### burst 없이 초과하면

burst를 주지 않으면 대기열이 없습니다. 직전 요청 뒤 100ms가 지나지 않은 요청은 바로 거절됩니다. 거절 응답의 기본 상태 코드는 503 Service Unavailable이고, 거절된 요청은 error 로그에 limiting requests로 남습니다.

1초에 한 번쯤 요청하는 사용자와, 10ms 간격으로 요청하는 봇을 함께 그리면 아래와 같습니다.

![사용자의 GET /api는 zone에서 지난 요청 시각을 보고 속도 안이라 앱까지 가서 200을 받고, 봇은 첫 요청만 앱으로 가고 10ms와 20ms에 온 요청 두 개는 100ms가 지나지 않아 503으로 바로 거절되는 흐름](images/27_limit-req-rate.svg)

사용자는 제한을 느끼지 못하고, 봇만 속도를 넘은 만큼 거절됩니다.

### burst로 대기열 두기

`burst=5`는 속도를 넘은 요청을 5개까지 대기열에 넣습니다. 대기열의 요청은 rate에 맞춰 100ms마다 하나씩 앱으로 나갑니다. 대기열마저 차면 그 뒤 요청은 거절합니다. 순간적인 몰림은 받아 주되, 앱이 받는 속도는 10r/s를 넘지 않습니다.

```nginx
location /api/ {
    limit_req zone=api burst=5;
    proxy_pass http://app;
}
```

대기열의 마지막 요청은 500ms를 기다립니다. 응답 지연이 문제라면 nodelay를 씁니다.

### nodelay로 기다리지 않기

nodelay를 주면 burst 안의 요청을 기다리게 하지 않고 바로 보냅니다. 대신 쓴 burst 칸은 rate에 맞춰 100ms마다 하나씩만 비워집니다. 그래서 몰림 직후 이어진 요청은 칸이 빌 때까지 거절되고, 평균 속도는 여전히 10r/s로 묶입니다.

```nginx
location /api/ {
    limit_req zone=api burst=5 nodelay;
    proxy_pass http://app;
}
```

봇이 요청 8개를 한꺼번에 보냈을 때 burst만 준 경우와 nodelay까지 준 경우를 시간 축에 나란히 놓으면 아래와 같습니다.

![요청 8개가 한꺼번에 오면 burst=5는 1개를 바로 보내고 5개를 대기열에 넣어 100ms마다 하나씩 500ms까지 내보내며 2개를 503으로 거절하고, burst=5 nodelay는 6개를 1ms에 바로 보내고 2개를 거절한 뒤 50ms에 온 9번째도 칸이 비지 않아 거절하고 100ms에 칸 하나가 비는 시간 축 비교](images/28_burst-nodelay-timeline.svg)

요청 8개 중 앱으로 가는 것은 두 경우 모두 6개이고, 거절되는 것은 2개입니다. 차이는 대기열에 들어간 요청이 기다리는지, 바로 나가는 대신 칸이 천천히 비는지입니다.

### 429로 바꾸고 다른 IP 확인

503은 서버 장애처럼 보입니다. `limit_req_status 429`를 주면 요청이 너무 많다는 뜻의 429 Too Many Requests로 응답합니다. 상태는 키마다 따로이기 때문에, 봇이 거절되는 동안에도 다른 IP의 사용자는 자기 몫 안에서 정상 응답을 받습니다.

```nginx
location /api/ {
    limit_req zone=api burst=5 nodelay;
    limit_req_status 429;
    proxy_pass http://app;
}
```

![몫을 다 쓴 봇의 요청은 429 Too Many Requests로 거절되고, 같은 순간 사용자의 GET /api는 사용자 IP의 상태가 비어 있어 바로 앱으로 통과해 200을 받는 흐름](images/29_limit-req-429.svg)

많은 사용자가 같은 NAT 뒤에 있으면 IP 하나를 함께 쓰므로 몫도 함께 나눕니다.

정리하면 아래와 같습니다.

- limit_req_zone은 키마다 요청 속도 상태를 공유 메모리에 두고, limit_req로 location에 적용합니다.
- rate를 넘는 요청은 burst가 없으면 바로, 있으면 대기열이 찬 뒤 거절됩니다.
- burst는 몰림을 대기열로 받아 rate에 맞춰 내보내고, nodelay는 기다리지 않고 보내되 칸은 rate에 맞춰 비웁니다.
- 거절 코드는 기본 503이고 limit_req_status로 429로 바꿉니다.

```nginx
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
limit_req zone=api burst=5 nodelay;
limit_req_status 429;
limit_req_dry_run on;
```

## 8. 프록시 캐시

모든 사용자가 같은 상품 목록을 보는데, 요청마다 앱이 DB를 조회해 같은 응답을 다시 만듭니다. 트래픽이 몰리면 앱이 먼저 지칩니다.

nginx의 프록시 캐시는 백엔드 응답을 디스크에 저장하고, 같은 키의 요청이 오면 백엔드에 가지 않고 저장본으로 답합니다. 얼마나 오래 쓸지는 proxy_cache_valid와 백엔드의 Cache-Control로 정합니다. 백엔드가 죽었을 때 만료된 저장본이라도 내보내게 할 수도 있습니다.

### 캐시 영역과 키

proxy_cache_path는 응답을 저장할 디렉터리와 키를 담을 공유 메모리(keys_zone)를 정합니다. 키 영역 1MB에 키 약 8천 개가 들어갑니다. 캐시 키 기본값은 `$scheme$proxy_host$request_uri`이고, nginx는 키의 MD5 해시를 파일 이름으로 써서 응답을 저장합니다. 첫 요청이 오면 키로 캐시를 찾고, 없으면 MISS입니다.

```nginx
proxy_cache_path /var/cache/nginx levels=1:2
    keys_zone=app_cache:10m max_size=1g
    inactive=60m use_temp_path=off;

location / {
    proxy_cache app_cache;
    proxy_cache_valid 200 10m;
    add_header X-Cache-Status $upstream_cache_status;
    proxy_pass http://app;
}
```

### MISS — 백엔드에서 받아 저장

MISS면 요청을 백엔드로 보냅니다. 받은 응답을 클라이언트에 보내면서 캐시 파일로도 씁니다. `proxy_cache_valid 200 10m`은 200 응답을 10분 동안 쓰라는 뜻입니다. 백엔드가 Cache-Control이나 Expires를 보내면 그 값이 우선합니다.

첫 요청이 MISS로 처리되는 흐름은 아래와 같습니다.

![GET /products가 들어오면 nginx가 http + app + /products 키를 공유 메모리에서 찾아 MISS가 되고, 백엔드에 요청해 앱이 DB를 조회한 120ms 만에 200을 받은 뒤 캐시 파일로 저장하며 10분짜리 유효 기간을 달고 X-Cache-Status: MISS로 응답하는 흐름](images/30_cache-miss.svg)

Set-Cookie가 붙은 응답과 `Cache-Control: private`, `no-store` 응답은 기본적으로 캐시하지 않습니다.

### HIT — nginx가 바로 응답

유효 기간 안에 같은 키의 요청이 오면 백엔드에 가지 않고, nginx가 캐시 파일을 읽어 바로 보냅니다. 앱은 이 요청을 아예 모르고, 응답 시간은 백엔드 처리 시간만큼 줄어듭니다.

### 만료와 갱신

10분이 지나면 저장본은 만료됩니다. 만료된 키로 요청이 오면 백엔드에서 새로 받아 저장본을 바꾸고, 상태는 EXPIRED입니다. `inactive=60m`은 유효 기간과 별개입니다. 60분 동안 한 번도 쓰이지 않은 저장본은 만료 여부와 상관없이 지웁니다.

2분 뒤와 11분 뒤에 같은 주소로 요청이 오면 아래와 같습니다.

![2분 뒤 같은 GET /products는 유효 기간 안의 저장본이 있어 HIT로 백엔드를 거치지 않고 수 ms 만에 응답하고, 11분 뒤 요청은 저장본이 10분이 지나 만료되어 백엔드에서 새 응답을 받아 저장본을 바꾸고 유효 기간을 다시 10분으로 단 뒤 X-Cache-Status: EXPIRED로 응답하는 흐름](images/31_cache-hit-expired.svg)

### 백엔드 장애와 stale 응답

proxy_cache_use_stale은 백엔드가 오류를 내거나 응답하지 않을 때 만료된 저장본을 대신 보내게 합니다. 사용자는 조금 오래된 페이지라도 봅니다. updating을 함께 주고 proxy_cache_background_update를 켜면, 만료된 저장본을 바로 보내면서 갱신은 뒤에서 합니다.

```nginx
location / {
    proxy_cache app_cache;
    proxy_cache_valid 200 10m;
    proxy_cache_use_stale error timeout updating
        http_502 http_504;
    proxy_cache_background_update on;
    proxy_pass http://app;
}
```

![25분 뒤 저장본이 만료된 상태에서 GET /products가 오자 nginx가 백엔드에 새 응답을 요청하지만 502로 연결이 실패하고, 설정에 따라 만료된 저장본을 꺼내 오류 대신 X-Cache-Status: STALE로 200을 보내는 흐름](images/32_cache-stale.svg)

다만 캐시는 장애를 감추기도 합니다. X-Cache-Status와 로그로 STALE 응답이 늘어나는지 지켜봐야 합니다.

정리하면 아래와 같습니다.

- proxy_cache_path로 저장 디렉터리와 키 영역을 만들고, proxy_cache로 location에 켭니다.
- 캐시 키 기본값은 `$scheme$proxy_host$request_uri`입니다.
- 첫 요청은 MISS, 유효 기간 안의 요청은 HIT, 만료 뒤 요청은 EXPIRED입니다.
- proxy_cache_valid보다 백엔드의 Cache-Control이 우선합니다.
- proxy_cache_use_stale은 백엔드 장애 때 만료된 저장본을 STALE로 보냅니다.

```nginx
proxy_cache_path /var/cache/nginx keys_zone=app_cache:10m ...;
proxy_cache_valid 200 10m;
proxy_cache_use_stale error timeout updating;
add_header X-Cache-Status $upstream_cache_status;
```

## 마무리

오늘은 Nginx가 이벤트 루프로 연결을 처리하는 구조와 reload로 무중단 반영하는 과정, server·location 매칭, 정적 파일과 캐시 헤더, 리버스 프록시, 로드 밸런싱, TLS 종료, 요청 제한, 프록시 캐시에 대해 정리하였습니다. 기능이 많아 보이지만 결국 요청 하나가 어느 블록에 배정되고, 어디로 넘겨지고, 무엇으로 돌아오는지를 따라가면 설정 하나하나의 의미를 이해하기 쉬운 것 같습니다.
