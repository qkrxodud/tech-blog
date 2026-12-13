---
title: "도커가 동작하는 흐름"
tags: ["Docker", "컨테이너", "Dockerfile", "Docker Compose", "cgroups", "namespace"]
summary: "도커가 왜 필요한지부터 이미지·컨테이너 수명, 빌드 캐시, 볼륨, 네트워크, Compose, 레지스트리, 격리 원리, 헬스체크, 리소스 제한까지 명령마다 무엇이 오가는지 흐름도로 정리합니다."
---

오늘부터 인프라 구성 요소가 요청과 데이터를 어떻게 주고받는지 흐름으로 따라가며 공부한 내용을 "인프라 흐름 공부" 연재로 정리하려고 합니다. 도커, 카프카, 쿠버네티스, Nginx, CI/CD를 차례로 다루고, 마지막 편에서는 다섯 가지를 한 서비스 위에서 이어 보겠습니다.

첫 글인 오늘은 도커에 대해 정리하도록 하겠습니다. 도커가 왜 만들어졌는지 먼저 살펴보고, 이미지와 컨테이너, Dockerfile 빌드, 볼륨, 네트워크, Docker Compose, 레지스트리, 멀티스테이지 빌드, 격리 원리, 재시작 정책과 헬스체크, 리소스 제한 순서로 명령 하나를 실행했을 때 누가 누구에게 무엇을 보내는지 그림과 함께 정리하겠습니다.

## 왜 도커가 필요한가

같은 코드가 내 노트북에서는 되고 서버에서는 안 되는 경우가 있습니다. 서버마다 설치된 런타임과 라이브러리 버전이 조금씩 다르기 때문입니다.

처음에는 서버마다 사람이 패키지를 맞췄습니다. 서버가 늘수록 설정이 조금씩 어긋났고, 무엇이 다른지 찾는 데 시간이 들었습니다. 가상 머신은 OS까지 통째로 묶어 이 문제를 줄였지만, 대신 이미지가 수 GB로 무겁고 부팅이 느렸습니다.

도커는 커널은 호스트와 함께 쓰고, 앱에 필요한 런타임과 라이브러리, 코드만 이미지로 묶습니다. 도커 엔진만 있으면 어느 서버에서든 같은 이미지로 같은 컨테이너가 뜹니다. 이 흐름을 단계별로 살펴보겠습니다.

### 내 컴퓨터에서는 되는데

앱은 노트북의 Node 22와 OpenSSL 3에서 잘 동작합니다. 그런데 소스만 테스트 서버로 옮기면 그 서버의 Node 18 위에서 실행됩니다. Node 18에 없는 API를 쓰고 있었다면 앱이 시작하자마자 서버에서만 오류가 납니다. 코드는 같고 환경이 다른 것입니다.

### 서버를 손으로 맞추기

운영자가 테스트 서버에 Node 22를 설치해 런타임을 맞춥니다. 그런데 OpenSSL 버전은 그대로라 다른 기능에서 또 문제가 생깁니다.

그 사이 운영 서버는 다른 사람이 Node 20으로 올려 두었습니다. 테스트를 통과한 소스를 운영 서버에 배포하면 또 다른 오류가 납니다. 이렇게 서버마다 설정이 조금씩 어긋나는 것을 구성 표류라고 합니다. 서버가 늘어날수록 손으로 맞추는 비용과 실수도 함께 늘어납니다.

아래 그림은 노트북에서 테스트 서버, 운영 서버로 소스만 옮겼을 때 서버마다 다른 이유로 실패하는 흐름입니다.

![노트북에서 정상 동작하던 소스를 테스트 서버로 옮기면 Node 18이라 실행에 실패하고, Node 22를 손으로 설치한 뒤 운영 서버로 배포하면 운영 서버가 Node 20이라 구성 표류로 또 실패하는 흐름](images/01_env-drift.svg)

D+1에는 런타임 버전 차이로, D+5에는 구성 표류로 실패합니다. 두 번 모두 코드는 바뀌지 않았습니다.

### VM으로 통째로 묶기

노트북 환경을 가상 머신 이미지로 만들면 OS부터 라이브러리까지 그대로 옮길 수 있습니다. 하지만 이미지에 게스트 OS 전체가 들어가 수 GB가 됩니다. 서버마다 앱을 띄우기 전에 게스트 OS부터 부팅해야 하고(예제에서는 40초), 메모리도 OS 몫만큼 더 듭니다.

### 환경을 이미지로 묶기

도커는 Dockerfile로 Node 22, OpenSSL 3, 앱 코드를 이미지 하나로 빌드합니다. 커널은 넣지 않고 호스트의 커널을 함께 씁니다. 두 방식에 무엇이 들어가는지 비교하면 아래와 같습니다.

![VM 이미지는 게스트 OS와 런타임, 앱을 모두 담아 수 GB이고 부팅이 필요하지만, 도커 이미지는 커널을 빼고 Node 22·OpenSSL 3·앱 코드만 담아 수백 MB이며 호스트 커널을 함께 쓰는 것을 나란히 비교한 그림](images/02_vm-vs-image.svg)

빌드한 이미지를 레지스트리에 올려 두면 어느 서버든 같은 이름으로 같은 내용을 받습니다.

```bash
docker build -t registry.example.com/app:1.0 .
docker push registry.example.com/app:1.0
```

### 어디서나 같은 컨테이너

서버에는 도커 엔진만 있으면 됩니다. 서버에 설치된 Node 버전은 더 이상 상관이 없습니다. 테스트 서버와 운영 서버가 같은 이미지를 받아 같은 컨테이너를 띄우므로, 테스트를 통과한 그 이미지가 그대로 운영에 갑니다.

```bash
docker run -d registry.example.com/app:1.0
```

빌드부터 두 서버에서 컨테이너가 뜨기까지의 흐름은 아래와 같습니다.

![노트북에서 docker build로 이미지를 만들고 docker push로 레지스트리에 올린 뒤, 테스트 서버와 운영 서버가 같은 이미지를 pull해 run하고 운영 서버에서 정상 동작하는 흐름](images/03_build-push-run.svg)

다만 커널은 호스트의 것을 쓰기 때문에, 리눅스 이미지는 리눅스 커널 위에서 돕니다.

내용을 정리하면 다음과 같습니다.

- 배포가 깨지는 흔한 원인은 코드가 아니라 서버마다 다른 환경입니다.
- VM은 OS째 묶어 환경을 고정하지만 무겁고 느립니다.
- 도커 이미지는 커널을 뺀 실행 환경과 코드를 묶어 가볍습니다.
- 도커 엔진만 있으면 어느 서버에서든 같은 이미지로 같은 컨테이너가 뜹니다.

```bash
docker build -t app:1.0 .
docker push registry.example.com/app:1.0
docker run -d registry.example.com/app:1.0
```

## 1. 이미지와 컨테이너

이미지 없이 서버마다 직접 설치하면, 서버마다 라이브러리와 설정이 달라서 같은 프로그램도 어디서 띄우느냐에 따라 다르게 동작합니다.

도커는 프로그램과 그 실행 환경을 이미지라는 읽기 전용 묶음으로 만듭니다. 이미지는 어디로 옮겨도 내용이 같습니다. 컨테이너는 이미지를 바탕으로 띄운 실행 단위입니다. 이미지 하나로 컨테이너를 여럿 만들 수 있고, 컨테이너를 지워도 이미지는 남습니다. 이번 절에서는 nginx:1.27 이미지로 web 컨테이너를 만들고, 실행하고, 종료하고, 지우는 과정을 따라가 보겠습니다.

### 컨테이너 생성

이미지는 읽기 전용 레이어의 묶음이고, 그 자체로는 실행되지 않습니다. `docker create`는 이미지 위에 쓰기 가능한 얇은 레이어를 하나 얹어 컨테이너를 만듭니다. 이때는 아직 프로세스가 없습니다.

```bash
docker create --name web nginx:1.27
```

CLI가 데몬 API에 생성을 요청하면, 데몬은 로컬에서 nginx:1.27 이미지를 찾고 이미지 레이어 3개 위에 쓰기 레이어를 얹습니다.

### 컨테이너 실행

`docker start`는 컨테이너 안에서 이미지에 정의된 명령(ENTRYPOINT와 CMD)을 프로세스로 띄웁니다. 데몬은 CMD를 PID 1 프로세스로 실행하고, 이 프로세스가 살아 있는 동안만 컨테이너는 Running 상태입니다.

```bash
docker start web
```

생성과 실행에서 CLI, 데몬, 이미지, 컨테이너 사이에 오가는 것은 아래와 같습니다.

![docker create는 CLI가 데몬에 요청하고 데몬이 nginx:1.27 이미지를 찾아 레이어 3개 위에 쓰기 레이어를 얹어 컨테이너를 만들고, docker start는 데몬이 CMD를 PID 1로 실행해 컨테이너가 running을 보고하는 흐름](images/04_create-start.svg)

### 컨테이너 종료

`docker stop`은 PID 1에 종료 신호를 보내고, 기본 10초 안에 끝나지 않으면 SIGKILL을 보냅니다.

종료 신호는 기본이 SIGTERM입니다. 이미지가 STOPSIGNAL을 정해 두면 그 신호를 씁니다. nginx 공식 이미지는 SIGQUIT로 정해 두어 진행 중인 요청을 마치고 내려갑니다. 그래서 이 예에서는 데몬이 SIGQUIT를 보내고, 프로세스가 exit 0으로 정상 종료되면 컨테이너는 Exited 상태가 됩니다.

종료된 컨테이너는 쓰기 레이어를 그대로 가진 채 남습니다. 지우려면 `docker rm`이 필요합니다. 이미지도 그대로이므로 같은 이미지로 컨테이너를 몇 개든 다시 만들 수 있습니다.

```bash
docker stop web
```

### 컨테이너 삭제

`docker rm`은 종료된 컨테이너와 그 쓰기 레이어를 지웁니다. 컨테이너 안에서 바꾼 파일도 함께 사라집니다. 실행 중인 컨테이너는 지우지 않고 거부하며, `-f`를 주면 SIGKILL로 강제 종료한 뒤 지웁니다.

```bash
docker rm web
```

데몬은 컨테이너 메타데이터와 쓰기 레이어를 지우고, 삭제한 컨테이너 이름(web)을 돌려줍니다. 컨테이너 상태가 바뀌는 순서와 각 상태에서 남아 있는 레이어를 그리면 아래와 같습니다.

![컨테이너가 create로 Created, start로 Running, stop의 SIGQUIT와 exit 0으로 Exited, rm으로 삭제되는 동안 아래의 이미지 레이어 3개는 그대로 남고 쓰기 레이어만 rm에서 사라지는 그림](images/05_container-states.svg)

그래서 남겨야 할 데이터는 쓰기 레이어가 아니라 볼륨에 둡니다. 볼륨은 3절에서 다룹니다.

내용을 정리하면 다음과 같습니다.

- 이미지는 읽기 전용 레이어 묶음이고, 컨테이너는 그 위에 쓰기 레이어를 얹은 실행 단위입니다.
- 컨테이너의 수명은 PID 1 프로세스의 수명과 같습니다.
- 종료된 컨테이너는 지우기 전까지 남아 있고, 이미지는 계속 재사용됩니다.
- `docker rm`은 쓰기 레이어까지 지우고, 이미지는 남습니다.

```bash
docker create --name web nginx:1.27
docker start web
docker stop web
docker rm web
```

## 2. Dockerfile 빌드

이미지를 손으로 만들면 무엇을 어떤 순서로 설치했는지 남지 않고, 다시 만들 때마다 결과가 조금씩 달라집니다.

Dockerfile은 이미지를 만드는 절차를 코드로 적은 파일입니다. 같은 Dockerfile과 같은 파일이면 같은 이미지가 나옵니다. 빌더는 명령마다 레이어를 만들고 캐시하기 때문에, 바뀌지 않은 단계는 다시 실행하지 않아 재빌드가 빠릅니다.

### 빌드 컨텍스트 전송

`docker build`의 마지막 인자 `.`은 빌드 컨텍스트, 즉 빌드에 쓸 파일이 있는 디렉터리입니다. CLI는 `.dockerignore`로 거른 컨텍스트를 빌더인 BuildKit에 넘깁니다. Docker Engine 23부터는 BuildKit이 기본 빌더입니다. BuildKit은 Dockerfile을 읽고 명령 하나하나를 빌드 단계로 만듭니다.

예제로 쓸 Dockerfile은 아래와 같습니다.

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
CMD ["node", "server.js"]
```

`docker build -t app:1.0 .`을 실행했을 때 처음 0.08초 동안 일어나는 일은 다음과 같습니다.

![CLI가 docker build 요청을 BuildKit에 보내고, 빌드 컨텍스트가 .dockerignore로 걸러져 BuildKit에 전송된 뒤, BuildKit이 Dockerfile을 파싱해 명령 6개를 빌드 단계로 만드는 흐름](images/06_build-context.svg)

### 첫 빌드: 레이어 쌓기

FROM이 고른 베이스 이미지가 맨 아래 레이어가 됩니다. 로컬에 없으면 레지스트리에서 받습니다. 그 위로 명령 하나가 끝날 때마다 결과가 레이어로 쌓이며, 파일을 바꾸는 RUN과 COPY는 파일시스템 레이어를 만듭니다.

CMD는 파일을 바꾸지 않습니다. 컨테이너가 시작할 때 실행할 명령을 이미지 설정에 남길 뿐입니다.

```bash
docker build -t app:1.0 .
```

첫 빌드에서 레이어가 쌓이는 순서와 시점은 아래와 같습니다.

![BuildKit이 Docker Hub에서 node:22-alpine을 받아 베이스 레이어로 두고, WORKDIR, COPY package, RUN npm ci, COPY . . 레이어를 차례로 쌓은 뒤 CMD를 설정에 남기고 app:1.0 태그를 붙이는 흐름. RUN npm ci가 3.3초에서 21.4초까지 가장 오래 걸린다](images/07_first-build-layers.svg)

로컬에 없는 node:22-alpine을 받는 데 3초 남짓, 의존성을 설치하는 RUN npm ci에 18초 정도가 걸립니다. 전체 빌드에서 가장 오래 걸리는 단계입니다.

### 소스만 바꾸고 재빌드

BuildKit은 단계마다 캐시 키를 계산합니다. RUN은 명령 문자열과 이전 레이어로, COPY는 복사할 파일의 내용 체크섬으로 키를 만듭니다.

수정된 server.js가 들어간 컨텍스트가 다시 전송되고, server.js만 바뀌었으므로 `COPY package*.json`까지는 키가 같습니다. 그 레이어들은 다시 만들지 않고 캐시를 씁니다. `COPY . .`은 복사할 파일 내용이 달라져 캐시가 깨지고, 그 단계부터 아래는 다시 빌드합니다.

```bash
docker build -t app:1.1 .
```

의존성 설치를 소스 복사보다 위에 두었기 때문에 npm ci를 건너뛰고, 빌드는 0.45초 만에 끝납니다.

### 의존성을 바꾸고 재빌드

package.json이 바뀌면 `COPY package*.json` 단계의 체크섬이 달라집니다. 한 단계에서 캐시가 깨지면 그 아래 단계는 모두 다시 실행됩니다. 레이어는 바로 위 레이어를 바탕으로 만들어지기 때문입니다. 그래서 RUN npm ci도, `COPY . .`도 다시 빌드합니다. RUN npm ci는 명령 문자열이 같아도 바로 위 레이어가 바뀌었기 때문에 다시 실행됩니다.

```bash
docker build -t app:1.2 .
```

두 재빌드에서 단계마다 캐시를 썼는지 비교하면 아래와 같습니다.

![app:1.1은 server.js만 바뀌어 FROM부터 RUN npm ci까지 CACHED이고 COPY . .만 다시 만들어 0.45초에 끝나고, app:1.2는 package.json이 바뀌어 COPY package에서 캐시가 깨져 RUN npm ci와 COPY . .까지 다시 만들어 18.6초가 걸리는 것을 단계별로 비교한 그림](images/08_cache-rebuild.svg)

app:1.2는 의존성 설치 시간만큼 빌드가 길어집니다. 그래서 자주 바뀌는 파일을 복사하는 줄은 Dockerfile 아래쪽에 둡니다.

내용을 정리하면 다음과 같습니다.

- 이미지는 Dockerfile 명령 순서대로 쌓인 레이어의 묶음입니다.
- RUN의 캐시 키는 명령 문자열, COPY의 캐시 키는 복사할 파일의 내용입니다.
- 한 단계에서 캐시가 깨지면 그 아래 단계는 모두 다시 빌드합니다.
- 잘 안 바뀌는 단계를 위에, 자주 바뀌는 단계를 아래에 두면 재빌드가 빨라집니다.

```bash
docker build -t app:1.0 .
docker build --no-cache -t app:1.0 .
docker history app:1.0
```

## 3. 볼륨

컨테이너 안에 쓴 데이터는 컨테이너를 지우면 함께 사라집니다. 이미지를 새 버전으로 바꿔 띄울 때마다 DB 데이터가 날아가는 셈입니다.

볼륨은 컨테이너 밖에서 데몬이 관리하는 저장 공간입니다. 컨테이너에 마운트해 쓰지만 수명은 컨테이너와 따로입니다. 그래서 컨테이너는 쉽게 지우고 다시 만들고, 남겨야 할 데이터만 볼륨에 둡니다.

### 볼륨 생성

기본 local 드라이버는 Linux 호스트의 `/var/lib/docker/volumes/notes/_data` 디렉터리를 볼륨으로 씁니다. CLI가 notes 볼륨 생성을 요청하면 데몬이 호스트에 볼륨 디렉터리를 만들고 볼륨 이름을 돌려줍니다.

```bash
docker volume create notes
```

### 컨테이너가 볼륨에 쓰기

`-v notes:/data`는 notes 볼륨을 컨테이너의 `/data` 경로에 마운트합니다. 컨테이너가 `/data`에 쓰는 파일은 컨테이너의 쓰기 레이어가 아니라 볼륨에 저장됩니다. sh 명령이 끝나면 PID 1이 사라지므로 컨테이너는 바로 Exited 상태가 됩니다.

```bash
docker run --name writer -v notes:/data alpine \
  sh -c 'echo hello > /data/hello.txt'
```

볼륨을 만들고 writer 컨테이너가 파일을 쓰기까지의 흐름은 아래와 같습니다.

![CLI의 volume create로 데몬이 local 드라이버로 notes 볼륨을 만들고, docker run으로 writer 컨테이너를 만들어 notes를 /data에 마운트한 뒤 sh가 hello.txt를 볼륨에 쓰고 exit 0으로 끝나는 흐름](images/09_volume-write.svg)

### 컨테이너 삭제

`docker rm`은 컨테이너와 그 쓰기 레이어를 지웁니다. 쓰기 레이어에만 있던 파일은 함께 사라집니다. 반면 이름 있는 볼륨은 컨테이너를 지워도 남습니다. `docker rm -v`도 이름 없는(익명) 볼륨만 지웁니다. 볼륨을 지우려면 `docker volume rm notes`를 따로 실행해야 합니다.

```bash
docker rm writer
docker volume ls
```

### 새 컨테이너가 같은 데이터 읽기

같은 볼륨을 새 컨테이너에 마운트하면 이전 컨테이너가 쓴 파일을 그대로 볼 수 있습니다. `--rm`을 주면 프로세스가 끝나는 즉시 데몬이 컨테이너를 지우는데, 볼륨은 이때도 남습니다.

```bash
docker run --rm --name reader -v notes:/data alpine cat /data/hello.txt
```

writer를 지운 뒤 reader가 같은 볼륨에서 파일을 읽는 흐름은 아래와 같습니다.

![docker rm으로 writer 컨테이너와 쓰기 레이어가 지워져도 notes 볼륨과 hello.txt는 남고, reader 컨테이너가 같은 볼륨을 /data에 마운트해 hello.txt를 읽어 CLI에 hello를 출력한 뒤 --rm으로 바로 지워지는 흐름](images/10_volume-reuse.svg)

컨테이너는 쓰고 버리고, 남길 데이터는 볼륨에 두는 방식입니다.

내용을 정리하면 다음과 같습니다.

- 볼륨은 데몬이 관리하는 저장 공간이고, 컨테이너와 수명이 따로입니다.
- 컨테이너를 지우면 쓰기 레이어는 사라지지만 이름 있는 볼륨은 남습니다.
- 같은 볼륨을 다른 컨테이너에 마운트하면 같은 데이터를 봅니다.
- 볼륨은 `docker volume rm`으로 직접 지워야 없어집니다.

```bash
docker volume create notes
docker run -v notes:/data alpine ...
docker volume ls
docker volume inspect notes
docker volume rm notes
```

## 4. 네트워크

컨테이너 IP는 다시 띄울 때마다 바뀝니다. 다른 컨테이너의 주소를 IP로 적어 두면 재시작 한 번에 연결이 끊깁니다.

도커 네트워크는 컨테이너들을 같은 가상 네트워크에 묶습니다. 사용자 정의 네트워크에서는 내장 DNS가 컨테이너 이름을 IP로 풀어 줍니다. 외부에 열 서비스만 포트 퍼블리시로 호스트 포트에 연결하고, 나머지는 내부 네트워크 안에 숨깁니다.

### 브리지 네트워크 생성

`docker network create`는 기본 드라이버인 bridge로 네트워크를 만듭니다. 호스트에 리눅스 브리지 인터페이스와 서브넷이 생기고, 데몬이 새 네트워크의 ID를 돌려줍니다. 기본 bridge 네트워크는 172.17.0.0/16을 쓰고, 새 네트워크는 보통 172.18.0.0/16처럼 다음 대역을 받습니다.

```bash
docker network create appnet
```

### 컨테이너를 네트워크에 연결

`--network appnet`으로 실행한 컨테이너는 appnet에 연결되고 그 서브넷의 IP를 받습니다. `-p 8080:3000`은 호스트의 8080 포트를 컨테이너의 3000 포트로 연결하는 규칙을 만듭니다. db에는 `-p`를 주지 않았습니다.

```bash
docker run -d --name db --network appnet \
  -e POSTGRES_PASSWORD=secret postgres:17
docker run -d --name api --network appnet \
  -p 8080:3000 my-api:1.0
```

네트워크를 만들고 두 컨테이너를 연결하는 흐름은 아래와 같습니다.

![CLI의 network create로 데몬이 appnet 브리지를 만들고, run db로 db가 172.18.0.2를, run api로 api가 172.18.0.3을 받으며 api에만 호스트 8080 포트 규칙이 생기는 흐름](images/11_network-attach.svg)

### 내장 DNS로 이름 해석

사용자 정의 네트워크의 컨테이너는 `/etc/resolv.conf`의 네임서버가 127.0.0.11입니다. 데몬이 이 주소에서 내장 DNS를 운영하며, 같은 네트워크에 있는 컨테이너 이름을 그 컨테이너의 IP로 풀어 줍니다.

```bash
docker exec api getent hosts db
```

다만 기본 bridge 네트워크에서는 컨테이너 이름으로 서로를 찾을 수 없습니다. 이름 해석은 사용자 정의 네트워크에서만 됩니다.

### 컨테이너 간 통신

같은 네트워크의 컨테이너끼리는 `-p` 없이 컨테이너 포트로 바로 통신합니다. 패킷은 브리지를 거쳐 172.18.0.3에서 172.18.0.2:5432로 갑니다. 이름 해석부터 쿼리 결과가 돌아오기까지는 아래와 같습니다.

![api 앱 코드가 db의 5432 포트로 접속하려 하면 127.0.0.11의 내장 DNS가 db를 172.18.0.2로 풀어 주고, api가 appnet 브리지를 거쳐 db에 SELECT를 보내 rows를 돌려받는 흐름](images/12_dns-and-talk.svg)

### 포트 퍼블리시로 외부 접근

호스트 밖에서는 컨테이너 IP로 바로 들어올 수 없고, 퍼블리시한 호스트 포트를 거쳐야 합니다. 호스트 8080으로 온 요청은 데몬이 만든 iptables DNAT 규칙에 따라 172.18.0.3:3000으로 넘어갑니다.

```bash
curl http://<호스트 IP>:8080/
```

외부 브라우저의 요청이 api에 닿는 흐름은 아래와 같습니다.

![외부 브라우저가 호스트 8080 포트로 GET을 보내면 DNAT 규칙이 목적지를 api 컨테이너의 3000 포트로 바꾸고, api의 200 OK가 호스트를 거쳐 브라우저로 돌아가며, 퍼블리시하지 않은 db의 5432는 호스트 밖에서 막혀 있는 그림](images/13_port-publish.svg)

db는 퍼블리시하지 않았으므로 호스트 밖에서 5432로 접근할 수 없습니다.

내용을 정리하면 다음과 같습니다.

- 사용자 정의 브리지 네트워크는 연결된 컨테이너에 서브넷 IP를 줍니다.
- 데몬의 내장 DNS(127.0.0.11)가 컨테이너 이름을 IP로 풀어 줍니다. 기본 bridge 네트워크에서는 되지 않습니다.
- 같은 네트워크의 컨테이너끼리는 `-p` 없이 컨테이너 포트로 통신합니다.
- 호스트 밖에서 들어오려면 `-p`로 호스트 포트를 퍼블리시해야 합니다.

```bash
docker network create appnet
docker run -d --name api --network appnet -p 8080:3000 my-api:1.0
docker network inspect appnet
docker network connect appnet <컨테이너>
```

## 5. Docker Compose

서비스가 여러 개면 `docker run` 명령이 길어지고 순서도 지켜야 합니다. 팀원마다 띄우는 방법도 달라집니다.

Docker Compose는 서비스, 네트워크, 볼륨을 compose.yaml 하나에 선언합니다. `docker compose up` 한 번으로 전체를 띄우고 `down`으로 정리합니다. depends_on과 healthcheck로 기동 순서와 준비 조건도 파일에 적어 둡니다.

### compose.yaml 읽기

`docker compose up`은 현재 디렉터리의 compose.yaml을 읽습니다. 프로젝트 이름은 따로 정하지 않으면 디렉터리 이름(shop)이 됩니다. 서비스마다 depends_on을 보고 의존 그래프를 만들며, 의존 대상이 먼저 뜨도록 db → api → web 순서가 나옵니다.

```yaml
services:
  web:
    image: nginx:1.27
    ports: ["8080:80"]
    depends_on: [api]
  api:
    image: my-api:1.0
    environment:
      DATABASE_URL: postgres://postgres:secret@db:5432/postgres
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: secret
    volumes: [dbdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "postgres"]
      interval: 5s
volumes:
  dbdata:
```

### 네트워크와 볼륨 생성

Compose는 컨테이너보다 먼저 프로젝트용 기본 네트워크 shop_default를 만들고, 모든 서비스를 여기에 연결합니다. volumes에 선언한 dbdata는 프로젝트 이름을 붙여 shop_dbdata라는 이름 있는 볼륨으로 만듭니다.

compose.yaml을 읽고 컨테이너를 띄우기 전까지의 준비 과정은 아래와 같습니다.

![docker compose up -d가 compose.yaml을 읽어 서비스 3개와 볼륨 정의를 얻고, depends_on을 따라 db, api, web 순서를 정한 뒤, 엔진 API로 shop_default 네트워크와 shop_dbdata 볼륨을 먼저 만드는 흐름](images/14_compose-plan.svg)

### db 기동과 헬스체크

db는 의존하는 서비스가 없어 가장 먼저 뜨고, 볼륨 shop_dbdata를 데이터 디렉터리에 마운트합니다.

depends_on만 쓰면 Compose는 의존 대상 컨테이너가 시작되기만 기다립니다. `condition: service_healthy`를 주면 healthcheck가 성공할 때까지 기다립니다. 컨테이너가 시작됐다고 DB가 접속을 받을 준비가 된 것은 아니기 때문입니다.

### api와 web 기동

db가 healthy가 되면 api를 띄웁니다. web은 api에 단순 depends_on만 걸었으므로 api 컨테이너가 시작되면 바로 뜹니다. web의 ports 설정에 따라 호스트 8080 포트가 web 컨테이너의 80 포트로 퍼블리시됩니다.

```bash
docker compose up -d
docker compose ps
```

db가 healthy가 될 때까지 api가 기다리고, api가 시작되자마자 web이 뜨는 시간 순서는 아래와 같습니다.

![db가 0.4초에 시작되고 5.4초에 healthcheck의 pg_isready가 성공해 healthy가 되자 Compose가 5.51초에 api를, api가 시작된 직후 5.81초에 web을 시작하고 web이 6.1초에 호스트 8080 포트를 여는 타임라인](images/15_compose-startup.svg)

api는 db가 시작된 0.4초가 아니라 healthy가 확인된 5.5초 뒤에 시작됩니다. web은 api 컨테이너가 시작된 직후 바로 뜹니다.

### 서비스 이름으로 통신

shop_default는 사용자 정의 네트워크입니다. 서비스 이름이 내장 DNS에 등록되어 db라는 이름이 db 컨테이너 IP로 풀립니다. 그래서 api는 DATABASE_URL에 IP 대신 db:5432를 적어 둘 수 있습니다. 6.5초에 api가 서비스 이름 db로 접속하면, 이름이 db 컨테이너 IP로 풀려 연결이 db에 닿고 응답이 api로 돌아옵니다.

정리할 때는 `docker compose down`을 씁니다. down은 컨테이너와 네트워크를 지우고, 볼륨까지 지우려면 `-v`를 붙입니다.

```bash
docker compose down
docker compose down -v
```

두 명령이 지우는 범위를 비교하면 아래와 같습니다.

![docker compose down은 컨테이너 3개와 shop_default 네트워크를 지우고 shop_dbdata 볼륨은 남기며, docker compose down -v는 볼륨까지 지우는 것을 비교한 그림](images/16_compose-down.svg)

내용을 정리하면 다음과 같습니다.

- compose.yaml 하나에 서비스, 네트워크, 볼륨을 선언하고 `docker compose up`으로 한 번에 띄웁니다.
- Compose는 네트워크와 볼륨을 먼저 만들고, depends_on 순서대로 컨테이너를 기동합니다.
- `condition: service_healthy`를 주면 의존 대상의 healthcheck가 성공할 때까지 기다립니다.
- 같은 프로젝트의 서비스는 기본 네트워크에서 서비스 이름으로 서로를 찾습니다.
- `docker compose down`은 볼륨을 남기고, `-v`를 줘야 볼륨까지 지웁니다.

```bash
docker compose up -d
docker compose ps
docker compose logs -f api
docker compose down
docker compose down -v
```

## 6. 레지스트리

빌드한 이미지는 그 호스트에만 있습니다. 서버마다 다시 빌드하면 시간이 들고 결과가 같다는 보장도 없습니다.

레지스트리는 이미지를 저장하고 나눠 주는 서버입니다. 한 번 빌드한 이미지를 push하고, 필요한 호스트가 pull합니다. 레이어는 내용의 다이제스트로 식별되기 때문에 이미 있는 레이어는 다시 주고받지 않습니다. 이번 절에서는 호스트 A의 app:1.0을 registry.example.com에 올리고, app이 없는 호스트 B에서 받는 과정을 살펴보겠습니다.

### 태그 붙이기

이미지 이름은 `[레지스트리 호스트/]저장소[:태그]` 형식입니다. 레지스트리 호스트를 생략하면 Docker Hub(docker.io)로 간주합니다. `docker tag`는 같은 이미지에 이름을 하나 더 붙입니다. 이미지 ID가 같고 레이어는 복사되지 않습니다.

```bash
docker tag app:1.0 registry.example.com/team/app:1.0
```

이름이 어떻게 나뉘고 태그를 붙인 뒤 무엇이 같은지는 아래와 같습니다.

![registry.example.com/team/app:1.0을 레지스트리 호스트, 저장소, 태그로 나누고, docker tag 뒤 app:1.0과 새 이름이 같은 이미지 ID와 같은 레이어를 가리키는 그림](images/17_image-name.svg)

### push: 레이어 존재 확인

사설 레지스트리에 push하려면 먼저 `docker login`으로 인증해야 합니다. 레이어는 내용의 sha256 다이제스트로 식별되며, 데몬은 레이어마다 레지스트리에 같은 다이제스트가 이미 있는지 먼저 묻습니다. 이미 있는 레이어는 올리지 않고, 출력에 `Layer already exists`로 나옵니다.

```bash
docker login registry.example.com
docker push registry.example.com/team/app:1.0
```

### push: 레이어 업로드와 매니페스트

없는 레이어만 압축해 업로드하고, 레지스트리는 받은 내용의 다이제스트를 검증합니다. 레이어를 다 올리면 매니페스트를 올립니다. 매니페스트는 이미지 설정과 레이어 다이제스트 목록을 담은 문서입니다. 태그 1.0은 이 매니페스트를 가리키는 이름이 되고, push가 끝나면 매니페스트 다이제스트가 출력됩니다.

push 한 번에 호스트 A와 레지스트리 사이에서 오가는 요청은 아래와 같습니다.

![호스트 A의 데몬이 레이어 다이제스트 3개를 HEAD로 물어 alpine 베이스는 already exists, 나머지 2개는 404를 받고, node 런타임과 앱 코드 레이어를 업로드한 뒤 매니페스트를 태그 1.0으로 올려 다이제스트를 돌려받는 흐름](images/18_push-layers.svg)

태그는 바꿔 달 수 있지만, 다이제스트는 내용이 같으면 늘 같습니다.

### 다른 호스트에서 pull

pull은 먼저 태그로 매니페스트를 받아 필요한 레이어 목록을 압니다. 호스트 B에 이미 있는 레이어는 받지 않고, 출력에 `Already exists`로 나옵니다. 없는 레이어만 내려받아 풀고, 모두 끝나면 이미지가 호스트 B에 생깁니다.

```bash
docker pull registry.example.com/team/app:1.0
```

호스트 B에서의 흐름은 아래와 같습니다.

![호스트 B의 데몬이 태그 1.0의 매니페스트를 받아 레이어 다이제스트 3개를 확인하고, 이미 있는 alpine 베이스는 건너뛰고 node 런타임과 앱 코드 레이어 2개만 내려받아 Downloaded newer image를 출력하는 흐름](images/19_pull-host-b.svg)

레이어를 다이제스트로 공유하기 때문에 이미 받은 베이스 이미지는 다시 받지 않습니다.

내용을 정리하면 다음과 같습니다.

- 이미지 이름의 앞부분이 어느 레지스트리로 갈지 정합니다. 생략하면 Docker Hub입니다.
- `docker tag`는 같은 이미지에 이름을 더할 뿐 레이어를 복사하지 않습니다.
- push와 pull은 레이어를 다이제스트로 비교해 이미 있는 레이어를 건너뜁니다.
- 태그는 매니페스트를 가리키는 이름이고, 매니페스트가 레이어 목록을 담습니다.

```bash
docker tag app:1.0 registry.example.com/team/app:1.0
docker login registry.example.com
docker push registry.example.com/team/app:1.0
docker pull registry.example.com/team/app:1.0
```

## 7. 멀티스테이지 빌드

컴파일러와 빌드 도구까지 담은 이미지는 수백 MB가 넘습니다. 운영에는 바이너리 하나만 있으면 되는데 배포가 느려지고, 공격에 쓸 수 있는 도구도 함께 실립니다.

예전에는 빌드용 Dockerfile과 실행용 Dockerfile을 따로 두고 스크립트로 결과물을 옮겼습니다. 관리할 파일이 늘고 절차가 복잡했습니다. 멀티스테이지 빌드는 Dockerfile 하나에 FROM을 여러 번 씁니다. 앞 스테이지에서 빌드하고 `COPY --from`으로 필요한 파일만 마지막 스테이지에 가져오며, 최종 이미지에는 마지막 스테이지만 남습니다.

### 스테이지 나누기

FROM이 나올 때마다 새 스테이지가 시작되고, `FROM ... AS builder`는 스테이지에 이름을 붙입니다. BuildKit은 스테이지 사이의 의존 관계를 그래프로 만들어, 최종 이미지에 필요 없는 스테이지는 건너뛰고 서로 독립인 스테이지는 동시에 빌드합니다.

```dockerfile
FROM golang:1.23 AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /out/app .

FROM gcr.io/distroless/static-debian12
COPY --from=builder /out/app /app
ENTRYPOINT ["/app"]
```

### builder에서 컴파일

builder 스테이지는 Go 툴체인이 든 golang:1.23 위에서 의존 모듈을 받고 소스를 컴파일합니다. `CGO_ENABLED=0`으로 빌드하면 C 라이브러리에 링크하지 않는 정적 바이너리가 나오기 때문에, libc가 없는 이미지에서도 실행됩니다.

### 런타임 스테이지 준비

두 번째 FROM은 완전히 새 스테이지입니다. builder에서 만든 파일은 하나도 넘어오지 않습니다. distroless/static 이미지는 셸과 패키지 관리자가 없고, 인증서와 시간대 데이터 같은 최소한의 파일만 담으며 크기는 몇 MB 수준입니다. 이 스테이지는 builder에 의존하지 않으므로 BuildKit이 컴파일과 동시에 베이스 이미지를 받아 둘 수 있습니다.

### COPY --from으로 결과물만 옮기기

`COPY --from=builder`는 builder 스테이지의 파일시스템에서 지정한 경로만 복사합니다. 툴체인, 소스, 모듈 캐시는 따라오지 않습니다. 최종 이미지는 마지막 스테이지이고, builder 스테이지는 이미지로 남지 않고 빌드 캐시에만 남습니다.

두 스테이지가 동시에 진행되다가 `COPY --from`에서 만나는 흐름은 아래와 같습니다.

![BuildKit이 Dockerfile을 builder와 런타임 두 스테이지로 나눈 뒤, builder는 golang 베이스에서 mod download, COPY, go build로 14.8초에 /out/app을 만들고, 런타임 스테이지는 0.9초에 distroless 베이스 준비를 마쳐 기다리다가, COPY --from으로 바이너리 하나만 받아 ENTRYPOINT를 남기고 builder는 캐시에만 남는 흐름](images/20_multistage-flow.svg)

`docker build --target builder`를 쓰면 중간 스테이지까지만 빌드해 디버깅할 수 있습니다.

### 이미지 크기 비교

같은 앱을 golang:1.23 하나로 빌드하고 그대로 실행하면 툴체인과 소스가 이미지에 남아 크기가 900MB 안팎이 됩니다. 멀티스테이지로 만든 이미지는 베이스 몇 MB에 바이너리를 더한 십수 MB 수준입니다. 받는 시간이 짧고, 셸이 없어 침입자가 쓸 도구도 적습니다.

```bash
docker images app
```

![단일 스테이지 이미지는 툴체인과 소스를 모두 담아 약 900MB이고, 멀티스테이지 이미지는 distroless 베이스와 바이너리만 담아 약 12MB인 것을 막대로 비교한 그림](images/21_image-size.svg)

정확한 크기는 앱과 이미지 버전에 따라 다르므로, 줄어드는 비율을 보면 됩니다.

내용을 정리하면 다음과 같습니다.

- FROM마다 새 스테이지가 시작되고, 최종 이미지에는 마지막 스테이지만 남습니다.
- `COPY --from=<스테이지>`로 앞 스테이지의 결과물만 골라 가져옵니다.
- 빌드 도구와 소스가 빠져 이미지가 작아지고 공격 표면도 줄어듭니다.
- BuildKit은 서로 독립인 스테이지를 동시에 빌드합니다.

```bash
docker build -t app:1.0 .
docker build --target builder -t app:build .
docker images app
docker history app:1.0
```

## 8. 격리 원리

한 서버에서 여러 앱을 그냥 띄우면 서로의 프로세스와 포트, 파일이 다 보입니다. 한 앱이 메모리를 다 쓰면 옆 앱까지 같이 죽습니다.

가상 머신은 앱마다 게스트 OS를 통째로 띄워 격리합니다. 확실하지만 OS마다 메모리와 디스크를 쓰고 부팅에 시간이 걸립니다. 리눅스 커널에는 프로세스가 보는 범위를 나누는 namespace와, 쓸 수 있는 자원을 묶는 cgroups가 있습니다. 컨테이너는 이 둘을 조합해 띄운 평범한 프로세스이며, 게스트 OS 없이 호스트 커널을 함께 씁니다.

### 새 namespace에서 프로세스 시작

`docker run`을 하면 dockerd가 containerd를 거쳐 runc를 부릅니다. runc는 `clone()` 시스템 콜에 namespace 플래그를 주어 프로세스를 만듭니다. 만들어진 것은 호스트 커널이 스케줄하는 보통 프로세스이고, 다만 새 namespace 안에 있어 보이는 범위가 다릅니다.

```bash
docker run -d --name web nginx:1.27
docker run -d --name db -e POSTGRES_PASSWORD=secret postgres:17
```

runc가 web과 db를 띄우는 흐름은 아래와 같습니다.

![docker run이 dockerd, containerd를 거쳐 runc에 닿고, runc가 clone()으로 pid·net·mnt·uts namespace를 만들며 nginx를 띄우면 호스트 커널에 PID 4321로, postgres를 띄우면 PID 4410으로 같은 커널에 등록되는 흐름](images/22_clone-namespace.svg)

### PID namespace

PID namespace 안의 첫 프로세스는 PID 1을 받습니다. 컨테이너 안에서는 자기 namespace의 프로세스만 보입니다. 호스트에서는 같은 프로세스가 4321 같은 원래 PID로 보이며, 호스트는 모든 컨테이너의 프로세스를 볼 수 있습니다.

```bash
docker exec web cat /proc/1/comm
ps -ef | grep nginx
```

### net, mnt, uts namespace

net namespace는 네트워크 인터페이스, IP, 포트, 라우팅 테이블을 따로 줍니다. 두 컨테이너가 모두 80 포트를 열어도 부딪히지 않습니다. mnt namespace는 마운트 목록을 따로 주며, 이미지 레이어를 overlayfs로 합친 디렉터리가 컨테이너의 `/`가 됩니다. uts namespace는 호스트 이름을 따로 주고, 기본값은 컨테이너 ID 앞 12자리입니다.

```bash
docker exec web cat /etc/hostname
docker exec web cat /proc/net/route
```

같은 프로세스가 컨테이너 안과 호스트에서 어떻게 다르게 보이는지 정리하면 아래와 같습니다.

![web 안에서는 nginx가 PID 1이고 db 안에서는 postgres가 PID 1이며 서로가 보이지 않지만, 호스트의 ps -ef에서는 두 프로세스가 4321과 4410으로 모두 보이고, 각 컨테이너는 자기만의 eth0과 IP, overlayfs 루트, 컨테이너 ID 앞 12자리 호스트 이름을 받는 그림](images/23_namespace-view.svg)

### cgroups로 자원 제한

namespace는 무엇이 보이는지를 나눌 뿐, 얼마나 쓰는지는 막지 않습니다. 자원 한도는 cgroups가 맡습니다. `--memory`와 `--cpus`를 주면 런타임이 컨테이너의 cgroup 디렉터리에 memory.max, cpu.max 값을 쓰고, 커널이 이 값을 보고 한도를 강제합니다.

```bash
docker update --memory 256m --memory-swap 512m --cpus 0.5 web
```

![runc가 web의 cgroup에 memory.max 256MiB와 cpu.max 50000 100000을 쓰면 커널이 이 값을 보고 web 프로세스에 메모리 한도와 100ms마다 CPU 50ms 한도를 강제하는 흐름](images/24_cgroup-limit.svg)

cpu.max의 50000 100000은 100ms마다 CPU를 50ms까지 쓸 수 있다는 뜻입니다.

### 커널 공유와 VM 비교

컨테이너 안의 프로세스는 시스템 콜을 호스트 커널에 바로 보냅니다. 게스트 OS를 부팅하지 않으니 시작이 빠르고 메모리도 적게 듭니다. VM은 하이퍼바이저 위에서 게스트 커널을 따로 돌립니다. 무겁지만 커널까지 분리되어 격리 경계가 더 두껍습니다.

커널을 함께 쓰므로 리눅스 컨테이너는 리눅스 커널이 있어야 돕니다. Mac과 Windows의 Docker Desktop은 작은 리눅스 VM 안에서 컨테이너를 실행합니다.

![web의 nginx와 db의 postgres가 read, write 시스템 콜을 같은 호스트 커널로 바로 보내는 컨테이너 구조와, 하이퍼바이저 위에서 게스트 커널과 OS를 부팅한 뒤에야 앱이 뜨는 VM 구조를 나란히 비교한 그림](images/25_container-vs-vm.svg)

이 때문에 커널 취약점은 모든 컨테이너에 함께 영향을 줍니다. 그래서 신뢰할 수 없는 코드는 VM이나 gVisor 같은 더 강한 경계로 분리하기도 합니다.

내용을 정리하면 다음과 같습니다.

- 컨테이너는 namespace와 cgroups를 입힌 호스트의 프로세스입니다.
- namespace는 PID, 네트워크, 마운트, 호스트 이름처럼 보이는 범위를 나눕니다.
- cgroups는 메모리와 CPU 같은 자원 사용량을 제한합니다.
- 컨테이너는 호스트 커널을 공유해 가볍고, VM은 커널까지 따로 두어 격리가 더 강합니다.

```bash
docker exec web cat /proc/1/comm
docker inspect --format "{{.State.Pid}}" web
lsns
docker update --cpus 0.5 web
```

## 9. 재시작 정책과 헬스체크

프로세스가 죽으면 컨테이너도 그대로 멈춥니다. 또 프로세스는 살아 있는데 응답을 못 하는 상태는 겉으로 Running이라 아무도 알지 못합니다.

재시작 정책은 컨테이너의 PID 1이 끝났을 때 데몬이 컨테이너를 다시 띄울지 정합니다. 사람이 없어도 단순한 크래시에서는 스스로 돌아옵니다. HEALTHCHECK는 컨테이너 안에서 주기적으로 명령을 돌려 실제로 일하는지 판정합니다. 다만 도커 엔진 혼자서는 unhealthy를 보고 재시작하지 않고, 그 판단은 오케스트레이터가 맡습니다.

### 실행과 starting 상태

HEALTHCHECK가 있는 이미지로 컨테이너를 띄우면 헬스 상태는 starting에서 시작합니다. `--restart unless-stopped`는 PID 1이 끝나면 종료 코드와 상관없이 다시 띄우라는 정책이며, 사용자가 직접 멈춘 경우만 예외입니다.

```dockerfile
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD curl -f http://localhost/ || exit 1

docker run -d --name web --restart unless-stopped my-web:1.0
```

### 헬스체크 통과

데몬은 interval마다 컨테이너 안에서 헬스체크 명령을 실행합니다. 종료 코드 0이면 성공, 1이면 실패입니다. 한 번 성공하면 상태가 healthy가 되고, timeout 안에 끝나지 않아도 실패로 셉니다. 예제에서는 10초에 첫 검사를 실행해 HTTP 200을 받고 healthy가 되며, 이후에도 10초마다 같은 검사를 반복합니다.

```bash
docker inspect --format "{{.State.Health.Status}}" web
```

### 프로세스 종료와 재시작

PID 1이 끝나면 컨테이너는 Exited가 되고, 데몬은 재시작 정책을 보고 다시 띄울지 정합니다. 재시작이 반복되면 간격을 100ms부터 두 배씩 늘려 무한 루프를 막습니다.

앱이 처리하지 못한 예외로 죽으면 컨테이너는 Exited (1)이 됩니다. 사용자가 멈춘 것이 아니므로 unless-stopped 정책의 재시작 대상이고, 데몬은 0.1초 뒤 같은 컨테이너를 다시 시작합니다. 헬스 상태는 starting으로 돌아갔다가 다음 헬스체크가 통과하면 다시 healthy가 됩니다.

헬스 상태와 컨테이너 상태가 바뀌는 길을 한 그림에 모으면 아래와 같습니다.

![헬스 상태가 starting에서 첫 검사 exit 0으로 healthy가 되고, PID 1이 exit 1로 끝나면 unless-stopped 정책으로 0.1초 뒤 재시작되어 starting으로 돌아갔다가 다시 healthy가 되며, 검사가 retries 3번 연속 실패하면 unhealthy가 되는 상태 그림](images/26_health-states.svg)

정책마다 언제 다시 띄우는지 비교하면 아래와 같습니다. no는 재시작하지 않고, on-failure는 종료 코드가 0이 아닐 때만, always와 unless-stopped는 종료 코드와 상관없이 다시 띄웁니다. `docker stop`으로 직접 멈추면 어떤 정책이든 다시 띄우지 않습니다. 데몬이 재시작되면 always는 다시 띄우고, unless-stopped는 멈춘 채로 둡니다.

![재시작 정책 no, on-failure, always, unless-stopped를 행으로, exit 0 종료, exit 1 종료, docker stop, docker stop 뒤 데몬 재시작을 열로 두고 다시 띄우는 칸과 띄우지 않는 칸을 표시한 격자](images/27_restart-policies.svg)

### 응답 없음과 unhealthy

교착 상태처럼 프로세스는 살아 있는데 요청을 처리하지 못하는 경우가 있습니다. PID 1이 끝나지 않으니 재시작 정책은 움직이지 않습니다. 헬스체크가 retries 횟수만큼 연속으로 실패하면 상태가 unhealthy가 됩니다. 예제에서는 10초마다 도는 헬스체크가 매번 timeout 3초를 넘겨 실패하고, 33초에 연속 실패가 retries 3에 닿아 unhealthy가 됩니다.

도커 엔진은 unhealthy 상태를 기록하고 health_status 이벤트를 낼 뿐, 컨테이너를 재시작하지 않습니다. 단독 도커에서 unhealthy는 표시일 뿐이고, 자동으로 바꾸려면 오케스트레이터가 필요합니다.

### 오케스트레이터가 교체

Docker Swarm 같은 오케스트레이터는 헬스 상태를 지켜보다가 unhealthy인 태스크를 멈추고 새 컨테이너로 바꿉니다. 쿠버네티스는 Docker HEALTHCHECK 대신 파드에 정의한 livenessProbe로 같은 일을 합니다. 오케스트레이션이 왜 필요한지는 [컨테이너 오케스트레이션](../container-orchestration/)에, 쿠버네티스의 구조는 [쿠버네티스 알아보기](../kubernetes-intro/)에 정리해 두었습니다.

```bash
docker service create --name web --replicas 1 my-web:1.0
```

교착에서 교체까지의 흐름은 아래와 같습니다.

![web이 교착에 빠져 헬스체크가 세 번 실패하고 33초에 unhealthy가 되어도 데몬은 재시작하지 않고, Swarm 에이전트가 매니저에 보고하면 매니저가 교체를 지시해 데몬이 web을 멈추고 같은 이미지로 교체본을 띄워 43.7초에 healthy가 되는 흐름](images/28_unhealthy-replace.svg)

내용을 정리하면 다음과 같습니다.

- HEALTHCHECK는 starting으로 시작해 성공하면 healthy, retries만큼 연속 실패하면 unhealthy가 됩니다.
- 재시작 정책은 PID 1이 끝났을 때만 동작합니다. on-failure는 0이 아닌 종료 코드에서만 다시 띄웁니다.
- unless-stopped는 사용자가 멈춘 컨테이너를 데몬 재시작 후에도 다시 띄우지 않습니다.
- 도커 엔진은 unhealthy만으로 재시작하지 않고, 교체는 오케스트레이터가 합니다.

```bash
docker run -d --restart unless-stopped my-web:1.0
docker run -d --restart on-failure:5 my-web:1.0
docker inspect --format "{{.State.Health.Status}}" web
docker events --filter event=health_status
```

## 10. 리소스 제한

제한 없는 컨테이너는 호스트의 메모리와 CPU를 원하는 만큼 씁니다. 메모리가 새는 컨테이너 하나가 호스트 전체를 느리게 하거나 다른 프로세스까지 죽게 만듭니다.

도커는 cgroups로 컨테이너마다 자원 한도를 거는데, 한도를 넘었을 때의 결과는 자원마다 다릅니다. 메모리는 빌려 쓸 수 없는 자원이라 한도를 넘으면 커널의 OOM killer가 프로세스를 죽입니다. CPU는 시간을 나눠 쓰는 자원이라 한도를 넘으면 다음 주기까지 기다리게 할 뿐 죽이지 않습니다.

### 한도를 걸고 실행

`--memory 256m`은 cgroup v2의 memory.max에 256MiB를 씁니다. `--memory-swap`을 따로 주지 않으면 호스트에 스왑이 있을 때 같은 양의 스왑을 더 쓸 수 있습니다. `--cpus 1.5`는 cpu.max에 `150000 100000`을 씁니다. 100ms 주기마다 CPU 시간을 150ms까지 쓸 수 있다는 뜻입니다.

```bash
docker run -d --name api --memory 256m my-api:1.0
docker run -d --name worker --cpus 1.5 my-worker:1.0
```

### docker stats로 보기

`docker stats`는 컨테이너마다 CPU 사용률, 메모리 사용량과 한도, 네트워크와 블록 I/O를 실시간으로 보여 줍니다. 값은 데몬이 cgroup의 통계 파일(memory.current, cpu.stat)을 읽어 계산합니다. 한도를 걸지 않은 컨테이너는 메모리 LIMIT에 호스트 전체 메모리가 나옵니다. 예제에서는 api가 한도 256MiB 중 120MiB를, worker가 CPU 20%를 쓰고 있습니다.

```bash
docker stats api worker
```

한도를 걸어 실행하고 stats로 읽어 오는 흐름은 아래와 같습니다.

![run api로 데몬이 api의 cgroup에 memory.max 256M을 쓰고 api를 시작하고, run worker로 cpu.max 150000 100000을 쓰고 worker를 시작한 뒤, stats 요청에 데몬이 cgroup의 memory.current와 cpu.stat을 읽어 api 120MiB / 256MiB, worker CPU 20%를 돌려주는 흐름](images/29_limits-and-stats.svg)

### CPU 스로틀링

worker가 스레드 4개로 계산을 시작해 코어 4개를 쓰려 한다고 하겠습니다. 커널의 CFS 스케줄러는 cpu.max를 보고 100ms 주기마다 150ms까지만 실행시킵니다. 몫을 다 쓴 스레드는 다음 주기가 시작될 때까지 멈추는데, 이것을 스로틀링이라고 합니다. 프로세스는 죽지 않고 느려질 뿐입니다.

```bash
cat /sys/fs/cgroup/system.slice/docker-<ID>.scope/cpu.stat
```

한 주기 안에서 일어나는 일을 시간축에 놓으면 아래와 같습니다.

![100ms 주기에서 worker의 스레드 4개가 동시에 CPU를 써 38ms 만에 이번 주기의 몫 150ms를 다 쓰고, 38ms부터 100ms까지 커널이 worker를 멈췄다가 100ms에 새 주기가 시작되어 다시 실행되는 시간축 그림](images/30_cpu-throttle.svg)

cpu.stat의 nr_throttled와 throttled_usec가 늘어나면 CPU 한도에 걸리고 있다는 뜻입니다.

### 메모리 초과와 OOM killer

api가 메모리를 계속 할당해 256MiB에 닿으면 커널은 먼저 그 cgroup의 페이지 캐시를 회수합니다. 회수해도 모자라면 OOM killer가 cgroup 안의 프로세스를 SIGKILL로 죽입니다. PID 1이 죽으면 컨테이너는 종료 코드 137(128 + 9)로 끝나고, 데몬은 컨테이너 종료와 OOMKilled 표시를 기록합니다. SIGKILL은 잡을 수 없으므로 앱은 정리 작업 없이 바로 끝납니다.

### 원인 확인과 한도 조정

`docker inspect`의 State.OOMKilled가 true면 메모리 한도 때문에 죽은 것입니다. exit 137만으로는 `docker kill`로 죽었는지 OOM인지 구분되지 않습니다. 한도가 실제 사용량보다 작았다면 `docker update`로 늘립니다. 다만 메모리 누수라면 한도를 늘려도 시간만 벌 뿐입니다.

```bash
docker inspect --format "{{.State.OOMKilled}}" api
docker update --memory 512m --memory-swap 1g api
docker start api
```

`--memory`를 올릴 때 이미 정해진 `--memory-swap`보다 커지면 오류가 나기 때문에 둘을 함께 올립니다. OOM으로 죽고 나서 원인을 확인하고 다시 띄우기까지의 흐름은 아래와 같습니다.

![api가 malloc을 계속해 0.4초에 memory.max 256MiB를 넘자 OOM killer가 SIGKILL을 보내 exit 137로 끝나고 데몬이 OOMKilled를 기록하며, inspect로 OOMKilled: true를 확인한 뒤 update로 memory.max를 512M으로 바꾸고 api를 다시 시작하는 흐름](images/31_oom-kill.svg)

내용을 정리하면 다음과 같습니다.

- `--memory`와 `--cpus`는 컨테이너 cgroup의 memory.max와 cpu.max에 기록됩니다.
- 메모리 한도를 넘으면 OOM killer가 SIGKILL로 죽이고 컨테이너는 exit 137로 끝납니다.
- CPU 한도를 넘으면 죽지 않고 다음 주기까지 스로틀링됩니다.
- `docker stats`로 사용량과 한도를, `docker inspect`의 OOMKilled로 OOM 여부를 확인합니다.

```bash
docker run --memory 256m --cpus 1.5 ...
docker stats
docker inspect --format "{{.State.OOMKilled}}" api
docker update --memory 512m --memory-swap 1g api
```

## 마무리

오늘은 도커가 왜 필요한지부터 이미지와 컨테이너, Dockerfile 빌드, 볼륨, 네트워크, Compose, 레지스트리, 멀티스테이지 빌드, 격리 원리, 재시작 정책과 헬스체크, 리소스 제한까지 명령마다 무엇이 오가는지 정리하였습니다. 평소 `docker run` 한 줄로 끝나던 일 뒤에서 데몬과 runc, 커널이 각자 맡은 일을 하고 있다는 점을 순서대로 따라가 볼 수 있었습니다. 다음 글에서는 카프카의 흐름을 정리하려고 합니다.
