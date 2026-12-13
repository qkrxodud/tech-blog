---
title: "CI/CD 파이프라인과 Argo CD 배포 흐름"
tags: ["CI/CD", "GitHub Actions", "Nexus", "배포 전략", "GitOps", "Argo CD"]
summary: "push 한 번이 CI 빌드·테스트와 Nexus 저장소를 지나, 롤링·블루-그린·카나리 배포와 GitOps·Argo CD 동기화·자가 치유·롤백을 거쳐 운영에 나가기까지의 흐름을 단계별 흐름도로 정리합니다."
---

이전에 [Nginx 요청 처리 흐름](../infra-flow-nginx/)에 대해 작성하였습니다. 앞의 글들에서는 컨테이너와 메시지, 클러스터, 웹 서버가 요청을 어떻게 주고받는지 따라가 보았는데, 이번에는 그 위에 올라가는 코드가 어떤 길을 거쳐 운영까지 나가는지 정리하도록 하겠습니다.

다룰 순서는 아래와 같습니다.

- 왜 CI/CD가 필요한가
- CI 파이프라인, 빌드 캐시와 아티팩트
- Nexus 저장소 구조, 버전 정책과 Docker 이미지
- 롤링, 블루-그린, 카나리 배포 전략
- GitOps의 push 방식과 pull 방식, Argo CD의 동기화·자가 치유·롤백
- 코드 push부터 롤링 업데이트까지 전체 파이프라인

## 왜 CI/CD인가

CI/CD가 없던 때에는 각자 몇 주씩 따로 개발한 코드를 한꺼번에 합쳤기 때문에 충돌과 버그가 몰려서 터졌습니다. 배포도 사람이 명령을 하나씩 치며 했기 때문에, 한 줄만 빠뜨려도 장애가 났습니다.

익스트림 프로그래밍(XP)은 이 문제를 줄이기 위해 지속적 통합(CI)을 실천으로 내세웠습니다. 하루에도 여러 번 메인 브랜치에 합치고, 합칠 때마다 자동으로 빌드하고 테스트하는 방식입니다. 변경이 작으니 깨지더라도 원인을 바로 찾을 수 있습니다.

지속적 전달(CD)은 통과한 결과물을 언제든 배포할 수 있는 상태로 자동으로 밀어 올립니다. 배포가 정해진 절차를 따르는 버튼 하나가 되면 자주 내보내도 부담이 적습니다. 모아서 합치고 손으로 배포하던 방식이 작게 자주 자동으로 내보내는 방식으로 바뀐 것인데, 그 차이를 다섯 단계로 나눠 보겠습니다.

### 통합 지옥

두 개발자가 각자 브랜치에서 3주씩 작업하면, 그동안 서로의 변경을 보지 못합니다. 아래 그림에서 A는 결제 화면을, B는 같은 모듈의 주문 로직을 고치고 있습니다.

![개발자 A와 B가 3주 동안 각자 작업한 뒤 A가 먼저 main에 합치고, B가 합치려 하자 충돌 47건이 나는 흐름](images/01_integration-hell.svg)

릴리스 직전에 한꺼번에 합치면 같은 파일을 서로 다르게 고친 충돌이 쏟아집니다. 그림에서 B는 충돌 47건을 만나고, 풀고 나서도 빌드가 깨집니다. 충돌을 풀더라도 합친 코드가 함께 돌아가는지는 아무도 확인하지 않은 상태입니다.

### 손으로 하는 배포

배포도 비슷합니다. 운영 담당이 위키의 배포 문서를 보며 서버에 접속해 파일을 올리고, 설정을 고치고, 프로세스를 재시작합니다.

![운영 담당이 금요일 밤 app.jar를 복사하고 설정 수정을 빠뜨린 채 재시작해 기동에 실패하고, 새벽까지 손으로 롤백하는 흐름](images/02_manual-deploy.svg)

절차가 사람 기억에 달려 있어 매번 조금씩 다릅니다. 그림에서는 설정 파일 수정 단계를 빠뜨린 채 재시작했고, 새 버전이 새 설정 키를 찾지 못해 기동에 실패하였습니다. 한 단계를 빠뜨리면 장애가 나고 되돌리는 절차도 손으로 해야 하기 때문에, 배포는 드물고 부담스러운 일이 됩니다.

### 작게 자주 통합하기

CI를 도입하면 하루에도 여러 번 작은 변경을 main에 합칩니다. 합칠 때마다 파이프라인이 자동으로 빌드하고 테스트합니다.

![개발자 A가 30줄짜리 변경을 push하면 저장소가 웹훅으로 파이프라인에 알리고, 빌드와 테스트 결과가 6분 만에 돌아오는 흐름](images/03_small-frequent-ci.svg)

변경이 작으니 깨져도 무엇 때문인지 바로 알 수 있고, 결과는 몇 분 안에 개발자에게 돌아옵니다. 그림에서는 30줄짜리 변경의 결과가 6분 만에 A에게 돌아왔습니다.

### 스테이징까지 자동으로

테스트를 통과한 결과물은 사람이 손대지 않고 스테이징 환경에 배포됩니다. 배포 절차는 파이프라인 코드로 적혀 있기 때문에 매번 똑같습니다.

![파이프라인이 결과물 a1b2c3d를 스테이징에 배포해 스모크 테스트를 하고, 11시 30분 B의 12줄 변경도 같은 길을 타 7분 뒤 e4f5a6b가 스테이징에 반영되는 흐름](images/04_auto-staging.svg)

스테이징에서 스모크 테스트까지 통과하면, 그 결과물은 언제든 운영에 내보낼 수 있는 상태가 됩니다. B의 12줄짜리 변경도 같은 길을 타서 7분 뒤 스테이징에 반영됩니다.

### 운영 배포는 버튼 하나

지속적 전달(Continuous Delivery)은 운영 배포 직전에 사람의 승인을 둡니다. 지속적 배포(Continuous Deployment)는 승인 없이 운영까지 자동으로 갑니다.

어느 쪽이든 운영에 나가는 것은 스테이징에서 검증한 바로 그 결과물입니다. 문제가 생기면 이전 결과물로 같은 절차를 다시 돌려 되돌립니다.

![운영 담당이 14시에 승인하면 파이프라인이 스테이징에서 검증한 e4f5a6b를 운영 서버에 배포하고 헬스 체크를 통과하기까지 4분이 걸리는 흐름](images/05_prod-approval.svg)

그림처럼 평일 오후에 승인 한 번이면 4분 만에 배포가 끝납니다. 작은 변경을 자주 내보낼수록 한 번의 배포가 짊어지는 위험도 작아집니다.

정리하면 아래와 같습니다.

- 오래 떨어져 있던 브랜치를 한꺼번에 합치면 충돌과 버그가 몰립니다.
- CI는 작은 변경을 자주 합치고, 합칠 때마다 자동으로 빌드하고 테스트합니다.
- CD는 통과한 결과물을 같은 절차로 스테이징과 운영에 내보냅니다.
- 지속적 전달은 운영 배포에 승인을 두고, 지속적 배포는 운영까지 자동으로 갑니다.

작은 변경을 브랜치로 올리고 PR의 체크를 보는 명령은 아래와 같습니다.

```bash
git switch -c feature/small-change
git push origin feature/small-change
gh pr create --fill
gh pr checks
```

## 1. CI 파이프라인

테스트를 돌릴지 말지가 개발자 각자에게 달려 있으면, 바쁠 때 건너뛴 변경이 main을 깨뜨립니다. "내 PC에서는 됐다"는 말도 확인할 길이 없습니다.

CI 파이프라인은 저장소 이벤트를 받아, 깨끗한 러너에서 매번 같은 순서로 체크아웃, 빌드, 테스트를 돌립니다. 절차는 저장소 안의 파일로 적혀 있어 코드와 함께 리뷰됩니다. 결과는 PR에 상태 체크로 붙고, 필수 체크가 실패하면 머지가 막히기 때문에 main에는 검증을 통과한 변경만 들어갑니다.

이번 절에서는 push 한 번이 빌드와 테스트를 거쳐 아티팩트가 되거나, 머지를 막는 과정을 따라가 보겠습니다.

### push와 트리거

개발자가 브랜치를 push하고 PR을 열면, 저장소는 이 이벤트를 CI 쪽에 알립니다. Jenkins 같은 외부 CI 서버는 저장소가 보내는 웹훅(HTTP POST)으로 이벤트를 받고, GitHub Actions는 같은 이벤트를 GitHub 안에서 받아 워크플로를 시작합니다.

CI는 워크플로 파일의 `on:` 조건과 이벤트를 맞춰 보고 돌릴 잡을 고릅니다. 예제의 워크플로 파일은 아래와 같습니다.

```yaml
# .github/workflows/ci.yml
on:
  pull_request:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: 21 }
      - run: ./gradlew build
```

![개발자가 feature/login을 push하고 PR #42를 열면 저장소가 pull_request 이벤트를 CI 서버에 보내고, CI가 on: 조건과 맞춰 build 잡을 큐에 넣는 흐름](images/06_ci-trigger.svg)

그림에서 PR #42가 열리자 저장소가 `pull_request` 이벤트를 보내고, CI는 `ci.yml`의 `on: pull_request`와 맞으므로 build 잡을 큐에 넣습니다.

### 러너가 잡을 받아 체크아웃

잡은 러너에서 돕니다. GitHub 호스티드 러너는 잡마다 새 가상 머신을 띄우고 끝나면 버리기 때문에, 이전 실행의 찌꺼기가 결과에 섞이지 않습니다. 첫 스텝은 체크아웃이고, 러너는 이벤트가 가리키는 바로 그 커밋을 받아 옵니다.

### 빌드

러너는 워크플로에 적힌 대로 JDK를 설치하고 빌드 명령을 실행합니다. 개발자 PC가 아니라 매번 같은 환경에서 돕니다. 컴파일이 실패하면 여기서 잡이 끝나고 뒤 스텝은 실행되지 않습니다.

![CI 서버가 build 잡을 빈 러너에 배정하고, 러너가 커밋 a1b2c3d를 체크아웃한 뒤 Temurin JDK 21을 설치하고 ./gradlew build로 컴파일하는 흐름](images/07_ci-checkout-build.svg)

체크아웃부터 빌드까지 같은 러너 안에서 차례로 일어납니다. 그림에서는 8초에 잡이 배정되고, 1분 20초쯤 의존성을 받고 컴파일을 마칩니다.

### 테스트 실패와 머지 차단

테스트 하나가 실패하면 명령이 0이 아닌 종료 코드를 내고, 잡은 실패로 끝납니다. CI는 결과를 커밋 상태 체크로 저장소에 보내고, PR에는 빨간 X가 붙습니다.

브랜치 보호 규칙에서 이 체크를 필수(required status check)로 정해 두면, 실패한 PR은 머지 버튼이 막힙니다.

![LoginServiceTest가 실패해 러너가 종료 코드 1로 끝나고, CI 서버가 a1b2c3d에 실패 상태를 붙여 개발자가 실패 로그 링크를 받는 흐름](images/08_ci-test-fail.svg)

여기서 짚어 둘 점은 머지를 막는 것이 CI가 아니라 저장소의 브랜치 보호 규칙이라는 것입니다. CI는 결과만 보고합니다.

### 고치고 다시

개발자가 테스트를 고쳐 같은 브랜치에 push하면, PR에 새 커밋이 올라가고 파이프라인이 처음부터 다시 돕니다. 모든 필수 체크가 통과하면 PR이 초록불이 되고 머지할 수 있습니다.

![개발자가 수정 커밋 9f8e7d6을 push하면 synchronize 이벤트로 새 러너에서 같은 잡이 다시 돌고, 테스트가 통과해 PR에 초록 체크가 붙는 흐름](images/09_ci-fix-rerun.svg)

이때 저장소가 보내는 이벤트는 `synchronize`이고, 잡은 새 러너에서 다시 돕니다.

### 아티팩트 생성

통과한 빌드의 결과물(jar, 컨테이너 이미지 등)은 아티팩트로 올려 둡니다. 다음 단계의 배포는 소스를 다시 빌드하지 않고 이 결과물을 가져다 씁니다.

GitHub Actions의 upload-artifact는 실행 기록에 파일을 붙입니다. 보관 기간은 기본 90일이며 저장소 설정으로 바꿀 수 있습니다. 오래 보관하고 여러 환경에 배포할 결과물은 Nexus 같은 아티팩트 저장소에 올립니다.

```yaml
      - uses: actions/upload-artifact@v4
        with:
          name: app
          path: build/libs/*.jar
```

![러너가 app-1.4.2.jar를 아티팩트로 올리고 성공을 보고한 뒤 반납되며, 아티팩트는 커밋 9f8e7d6과 실행 번호에 묶이는 흐름](images/10_ci-artifact.svg)

아티팩트는 이를 만든 커밋 9f8e7d6과 실행 번호에 묶여 추적됩니다.

정리하면 아래와 같습니다.

- 저장소 이벤트가 웹훅(또는 내장 트리거)으로 CI를 깨우고, CI는 워크플로 파일의 조건에 맞는 잡을 고릅니다.
- 러너는 깨끗한 환경에서 체크아웃, 빌드, 테스트를 매번 같은 순서로 돌립니다.
- 실패는 PR 상태 체크로 보고되고, 브랜치 보호 규칙이 머지를 막습니다.
- 통과한 빌드의 결과물은 아티팩트로 남아 배포 단계에서 그대로 쓰입니다.

워크플로와 실행 결과를 확인하는 명령은 아래와 같습니다.

```bash
gh workflow list
gh run list --branch feature/login
gh run view --log-failed
gh pr checks 42
```

## 2. 빌드 캐시와 아티팩트

러너는 매번 빈 상태로 시작하기 때문에, 실행마다 같은 의존성을 인터넷에서 몇 분씩 다시 받습니다. 또 환경마다 소스를 다시 빌드하면 스테이징에서 검증한 것과 운영에 나간 것이 같다는 보장이 없습니다.

빌드 캐시는 lockfile의 해시를 키로 의존성 디렉터리를 저장해 둡니다. lockfile이 그대로면 키가 같아 캐시를 바로 풀고, 바뀌면 새로 받아 새 키로 저장합니다.

아티팩트는 빌드를 한 번만 하고, 그 결과물을 버전과 커밋 SHA로 태깅해 저장소에 둡니다. dev, 스테이징, 운영은 같은 결과물을 차례로 받아 갑니다(build once, deploy many). 의존성은 캐시로 빨리 받고, 한 번 만든 결과물을 모든 환경에 그대로 올리는 과정을 순서대로 보겠습니다.

### 첫 실행: 캐시 MISS

캐시 키는 운영체제와 lockfile 해시를 이어서 만듭니다. lockfile에는 설치될 의존성의 정확한 버전이 적혀 있으므로, 해시가 같으면 받을 파일도 같습니다.

처음에는 그 키로 저장된 캐시가 없습니다(MISS). 의존성을 원격에서 모두 받고, 잡이 끝날 때 그 디렉터리를 같은 키로 저장합니다.

```yaml
- uses: actions/cache@v4
  with:
    path: ~/.npm
    key: npm-${{ runner.os }}-${{ hashFiles('package-lock.json') }}
- run: npm ci
```

![러너가 package-lock.json 해시로 키 npm-Linux-9f3c를 만들어 캐시를 찾지만 MISS가 나고, npm ci에 3분 10초가 걸린 뒤 ~/.npm을 같은 키로 저장하는 흐름](images/11_cache-miss.svg)

그림에서 첫 실행은 의존성을 레지스트리에서 모두 받느라 `npm ci`에만 3분 10초가 걸립니다.

### 다음 실행: 캐시 HIT

다음 커밋에서 소스는 바뀌었지만 lockfile은 그대로입니다. 키가 같으므로 저장된 캐시를 풀어 씁니다(HIT).

![lockfile이 같아 같은 키 npm-Linux-9f3c로 찾으면 캐시가 HIT로 ~/.npm을 내려 주고, npm ci가 25초 만에 끝나는 흐름](images/12_cache-hit.svg)

캐시를 푼 뒤에는 로컬 캐시에서 설치하므로 `npm ci`가 25초 만에 끝납니다.

의존성을 추가하거나 버전을 올려 lockfile이 바뀌면 키가 달라져 다시 MISS가 됩니다. restore-keys로 접두어가 같은 가장 최근 캐시를 대신 풀어 차이만 받게 할 수도 있습니다.

주의할 점은 캐시가 빌드를 빠르게 할 뿐 결과를 바꾸면 안 된다는 것입니다. 캐시가 없어도 같은 결과가 나와야 합니다.

### 한 번 빌드하고 태깅

테스트를 통과하면 컨테이너 이미지를 한 번만 빌드해 저장소에 올립니다. 태그는 사람이 읽는 버전 `1.4.2`와, 어떤 커밋에서 나왔는지 보여 주는 `sha-9f8e7d6` 두 개를 붙입니다.

태그는 옮겨 붙일 수 있는 이름입니다. 내용을 정확히 가리키는 것은 이미지 다이제스트(`sha256:…`)이므로, 배포는 다이제스트로 고정하는 편이 안전합니다.

```bash
docker build -t nexus.example.com:8083/web:1.4.2 .
docker tag nexus.example.com:8083/web:1.4.2 nexus.example.com:8083/web:sha-9f8e7d6
docker push --all-tags nexus.example.com:8083/web
```

### dev에 배포

파이프라인은 방금 올린 다이제스트를 dev 환경에 배포합니다. 환경마다 다른 값(DB 주소, 기능 플래그)은 이미지에 굽지 않고, 배포할 때 환경 변수나 설정으로 넣습니다.

![러너가 커밋 9f8e7d6에서 이미지를 한 번 빌드해 두 태그로 올리고, dev가 다이제스트 7f3a를 받아 실행한 뒤 통합 테스트가 통과하는 흐름](images/13_build-once-dev.svg)

그림에서 저장소에 올라간 두 태그는 같은 다이제스트를 가리키고, dev는 그 다이제스트 `7f3a`를 받아 dev 설정으로 통합 테스트를 통과합니다.

### 같은 결과물을 승격

스테이징과 운영도 다시 빌드하지 않고, dev에서 검증한 바로 그 다이제스트를 받아 갑니다. 이것을 승격(promotion)이라고 합니다.

![이미지 저장소의 같은 다이제스트 7f3a를 10분에 스테이징이, 1시간에 운영이 받아 e2e 테스트와 헬스 체크를 통과하고 세 환경이 같은 바이트를 실행하는 흐름](images/14_promotion.svg)

환경마다 다시 빌드하면 그 사이에 베이스 이미지나 의존성이 바뀌어, 테스트한 것과 다른 결과물이 운영에 나갈 수 있습니다. 승격을 하면 세 환경 모두 같은 바이트를 실행하고, 운영에서 돌고 있는 것이 어느 커밋인지도 태그 `sha-9f8e7d6`으로 바로 거슬러 올라갈 수 있습니다.

정리하면 아래와 같습니다.

- 캐시 키를 lockfile 해시로 만들면, 의존성이 그대로일 때 HIT로 설치 시간을 크게 줄입니다.
- 캐시는 속도만 바꾸고 결과는 바꾸지 않아야 합니다.
- 결과물은 한 번만 빌드하고 버전과 커밋 SHA로 태깅합니다. 내용은 다이제스트가 고정합니다.
- 같은 다이제스트를 dev → 스테이징 → 운영으로 승격하고, 환경별 값은 배포 시점에 넣습니다.

캐시와 이미지를 확인하는 명령은 아래와 같습니다.

```bash
gh cache list
docker buildx imagetools inspect nexus.example.com:8083/web:1.4.2
docker pull nexus.example.com:8083/web@sha256:<digest>
```

## 3. Nexus 저장소 구조

빌드마다 Maven Central이나 npmjs에서 의존성을 직접 받으면 느리고, 외부 장애가 곧 빌드 장애가 됩니다. 사내 라이브러리를 올려 둘 곳도 따로 필요합니다.

Nexus Repository는 사내 아티팩트 저장소입니다. 우리가 만든 산출물은 hosted 저장소에 올리고, 외부 저장소는 proxy 저장소로 한 번 받아 캐시합니다. group 저장소는 여러 저장소를 순서대로 묶어 URL 하나로 보여 줍니다. 빌드 도구는 그 URL 하나만 알면 사내 것과 외부 것을 모두 받을 수 있습니다.

세 저장소가 의존성과 산출물을 나눠 맡는 구조는 아래와 같습니다.

![빌드 잡은 maven-public group에 읽기를 요청하고 group이 1번 멤버 maven-releases, 2번 멤버 maven-central proxy를 차례로 찾으며, proxy는 Maven Central에서 받아 캐시하고, 배포 잡은 maven-releases hosted에 직접 올리는 구조](images/15_nexus-structure.svg)

### hosted: 우리가 올린 것

hosted 저장소는 우리 팀이 만든 산출물을 올려 두는 곳입니다. 사내 공통 라이브러리, 서비스 jar 같은 것이 여기에 쌓입니다.

`mvn deploy`는 pom.xml의 distributionManagement에 적힌 hosted 저장소 URL로 jar와 pom을 HTTP PUT으로 올립니다. 인증 정보는 settings.xml의 같은 id 항목에서 가져옵니다.

```xml
<!-- pom.xml -->
<distributionManagement>
  <repository>
    <id>nexus</id>
    <url>https://nexus.example.com/repository/maven-releases/</url>
  </repository>
</distributionManagement>
```

![CI 배포 잡이 common-lib 1.0.0을 빌드해 jar와 pom을 maven-releases에 PUT으로 올리고 201 Created를 받는 흐름](images/16_hosted-deploy.svg)

### proxy: 첫 요청은 원격에서

proxy 저장소는 Maven Central 같은 원격 저장소의 캐시입니다. 처음 요청된 파일은 원격에서 받아 저장한 뒤 돌려줍니다.

빌드는 maven-public(group)에 요청합니다. group은 멤버를 순서대로 찾고, 사내 hosted에 없으면 proxy로 넘어갑니다.

![빌드가 guava 33.0.0-jre를 maven-public에 요청하면 1번 멤버 maven-releases에는 없고, 2번 멤버 maven-central이 캐시 MISS로 Maven Central에서 받아 저장한 뒤 330ms에 빌드로 돌려주는 흐름](images/17_proxy-first.svg)

그림에서 원격까지 다녀오는 데 T+320ms가 걸리고, group은 T+330ms에 파일을 빌드로 돌려줍니다. 원격에도 없다는 404 응답도 잠시 캐시하는데(negative cache), 같은 없는 파일을 반복해서 원격에 묻지 않기 위해서입니다.

### 다음 요청은 Nexus가 바로

같은 파일을 다시 요청하면 proxy 저장소가 캐시에서 바로 돌려줍니다. 원격까지 가지 않으니 빠르고, 원격이 잠시 끊겨도 캐시된 것은 계속 받을 수 있습니다.

![한 시간 뒤 다른 빌드가 같은 guava를 요청하면 maven-central이 캐시 HIT로 원격에 묻지 않고 수 밀리초 만에 파일을 돌려주는 흐름](images/18_proxy-hit.svg)

릴리스 버전 파일은 바뀌지 않으므로 계속 캐시해 둡니다. maven-metadata.xml 같은 메타데이터는 정해진 시간(Maximum metadata age)이 지나면 원격에 다시 확인합니다. 덕분에 빌드 서버 수십 대가 같은 의존성을 받아도 원격 트래픽은 처음 한 번뿐입니다.

### group: URL 하나로

group 저장소는 멤버 저장소를 순서대로 묶습니다. 요청이 오면 위에서부터 찾아 처음 찾은 것을 돌려줍니다.

빌드 도구에는 group URL 하나만 등록합니다. settings.xml의 mirror로 모든 요청을 maven-public으로 보내면, 사내 라이브러리와 외부 의존성을 같은 길로 받습니다. npm도 같은 구조로, npm-hosted와 npm-proxy를 npm-group으로 묶고 .npmrc의 registry를 npm-group으로 둡니다.

```xml
<!-- ~/.m2/settings.xml -->
<mirrors>
  <mirror>
    <id>nexus</id>
    <mirrorOf>*</mirrorOf>
    <url>https://nexus.example.com/repository/maven-public/</url>
  </mirror>
</mirrors>

# .npmrc
registry=https://nexus.example.com/repository/npm-group/
```

![빌드가 사내 라이브러리 common-lib 1.0.0을 같은 maven-public URL로 요청하면 1번 멤버 maven-releases에서 찾아 다음 멤버는 보지 않고 돌려주는 흐름](images/19_group-order.svg)

1번 멤버에서 찾았으므로 다음 멤버는 보지 않습니다. 빌드 입장에서는 파일이 어느 저장소에서 왔는지 몰라도 됩니다.

### 배포는 hosted로

Maven의 group 저장소는 읽기 전용입니다. 산출물은 group이 아니라 hosted 저장소 URL로 배포합니다. hosted에 올라간 새 버전은 group의 멤버이므로, 따로 설정하지 않아도 group URL에서 바로 보입니다.

![배포 URL을 maven-public으로 잘못 적어 PUT 1.1.0이 거절되고, maven-releases로 고쳐 올린 뒤 빌드가 group URL로 1.1.0을 받는 흐름](images/20_deploy-to-hosted.svg)

읽기는 group URL, 쓰기는 hosted URL입니다. 그림처럼 둘을 헷갈리면 배포가 거절됩니다.

정리하면 아래와 같습니다.

- hosted 저장소에는 우리가 만든 산출물을 올립니다.
- proxy 저장소는 원격 저장소의 캐시입니다. 첫 요청만 원격에 가고, 이후는 Nexus가 바로 응답합니다.
- group 저장소는 멤버를 순서대로 찾아 URL 하나로 보여 줍니다.
- 빌드 도구는 group URL로 읽고, 배포는 hosted URL로 합니다.

관련 명령은 아래와 같습니다.

```bash
mvn deploy
mvn -s settings.xml dependency:resolve
npm config set registry https://nexus.example.com/repository/npm-group/
npm publish --registry https://nexus.example.com/repository/npm-hosted/
```

## 4. Nexus 버전 정책과 Docker

같은 버전 번호로 내용이 다른 산출물을 다시 올릴 수 있으면, 어제 배포한 1.2.0과 오늘 받은 1.2.0이 다를 수 있습니다. 그렇다고 개발 중 빌드까지 매번 새 번호를 붙이면 번거롭습니다.

그래서 Maven은 개발 중 버전(SNAPSHOT)과 확정 버전(release)을 나눕니다. Nexus는 SNAPSHOT 저장소에서는 다시 올리기를 허용하고, release 저장소에서는 같은 버전 재배포를 거부해 버전을 불변으로 지킵니다.

Nexus는 Docker 이미지도 같은 방식으로 hosted 저장소에 보관합니다. 쌓이기만 하는 산출물은 정리 정책과 정리 작업으로 지웁니다.

### SNAPSHOT은 다시 올린다

버전이 `-SNAPSHOT`으로 끝나면 개발 중 버전이고, 버전 정책이 Snapshot인 maven-snapshots 저장소로 배포됩니다.

Maven은 SNAPSHOT을 올릴 때마다 `1.2.0-20261213.101500-1`처럼 시각과 빌드 번호를 붙인 고유한 파일로 저장하고, maven-metadata.xml에 최신 빌드를 기록합니다. 1.2.0-SNAPSHOT에 의존하는 쪽은 메타데이터를 보고 가장 최근 빌드를 받습니다. maven-snapshots의 기본 배포 정책은 Allow redeploy입니다.

```xml
<!-- pom.xml -->
<version>1.2.0-SNAPSHOT</version>
<distributionManagement>
  <snapshotRepository>
    <id>nexus</id>
    <url>https://nexus.example.com/repository/maven-snapshots/</url>
  </snapshotRepository>
</distributionManagement>
```

![10시 15분 첫 빌드가 1.2.0-20261213.101500-1로 저장되고, 12시 15분 같은 버전을 다시 올리면 빌드 번호 2가 붙고 metadata의 최신 빌드가 -2로 바뀌는 흐름](images/21_snapshot-redeploy.svg)

같은 버전으로 다시 배포하면 빌드 번호 2가 붙어 저장되고, 이제 1.2.0-SNAPSHOT을 받는 쪽은 -2를 받습니다.

### release는 불변이다

SNAPSHOT이 없는 버전은 확정 버전이고, 버전 정책이 Release인 maven-releases 저장소로 배포됩니다. 이 저장소는 SNAPSHOT 버전을 받지 않습니다.

maven-releases의 기본 배포 정책은 Disable redeploy입니다. 이미 있는 1.2.0을 다시 올리면 400 Bad Request로 거절합니다.

![15시에 1.2.0을 처음 올리면 201 Created로 저장되고, 15시 30분 수정한 코드를 같은 1.2.0으로 다시 올리면 Disable redeploy 정책으로 400 거부되는 흐름](images/22_release-immutable.svg)

고칠 것이 있으면 1.2.1처럼 새 버전을 냅니다. 그래서 1.2.0이라는 이름은 언제 받아도 같은 파일을 가리킵니다. 운영에 배포한 버전을 나중에 그대로 재현할 수 있어야 하는데, 불변 버전이 그 전제가 됩니다.

### Docker hosted 저장소에 로그인

Nexus의 Docker hosted 저장소는 docker CLI가 붙을 수 있는 레지스트리입니다. 저장소에 전용 HTTP(S) 커넥터 포트(예: 8083)를 열거나, 앞단 리버스 프록시로 경로를 나눠 연결합니다.

`docker login`이 동작하려면 Security → Realms에서 Docker Bearer Token Realm을 활성화해야 합니다. TLS 없이 HTTP 포트로 붙으면 Docker 데몬의 insecure-registries에 그 주소를 등록해야 하고, 운영에서는 TLS를 씁니다.

```bash
docker login nexus.example.com:8083
docker tag shop:1.2.0 nexus.example.com:8083/shop:1.2.0
```

### docker push

push는 레이어 blob을 먼저 올리고, 마지막에 그 레이어 목록을 담은 매니페스트를 태그 이름으로 올립니다. 레지스트리에 이미 있는 레이어는 다시 올리지 않으므로, 베이스 이미지가 같으면 바뀐 레이어만 전송됩니다.

```bash
docker push nexus.example.com:8083/shop:1.2.0
```

![CI 러너의 docker CLI가 Nexus 계정으로 로그인해 토큰을 받고 태그를 단 뒤, 레이어 3개 중 없는 1개만 blob으로 올리고 매니페스트를 1.2.0으로 올려 digest를 받는 흐름](images/23_docker-login-push.svg)

그림에서 레이어 3개 중 2개는 이미 있어서 1개만 올라갑니다. Docker hosted 저장소에도 배포 정책이 있는데, 릴리스 태그를 불변으로 두려면 Disable redeploy나, latest 태그만 덮어쓰기를 허용하는 옵션을 씁니다.

### 정리 정책

SNAPSHOT 빌드와 이미지는 지우지 않으면 끝없이 쌓입니다. 정리 정책(cleanup policy)은 게시 후 경과일, 마지막 다운로드 후 경과일, 릴리스 유형 같은 조건으로 지울 대상을 정합니다. 조건의 UI 이름은 Nexus 3 버전에 따라 다릅니다.

정책은 저장소에 연결하고, 예약 작업 "Admin - Cleanup repositories using their associated policies"가 돌 때 조건에 맞는 컴포넌트를 지웁니다.

```text
# 정리 정책 예
이름: snapshots-14d
형식: maven2
조건: 게시 후 14일 경과 · 릴리스 유형 = 프리릴리스(SNAPSHOT)
# 조건의 UI 이름은 Nexus 3 버전에 따라 다르다
```

지운다고 디스크가 바로 비지는 않습니다. "Admin - Compact blob store" 작업이 blob을 실제로 지웁니다. Docker는 "Docker - Delete unused manifests and images" 작업으로 남은 레이어를 정리합니다.

![14일째 정리 작업이 14일 지난 SNAPSHOT 빌드와 오래 내려받지 않은 shop:1.0.0을 정책 조건으로 지우고, Compact blob store가 지운 blob을 실제로 지워 디스크를 돌려받는 흐름](images/24_cleanup.svg)

정리하면 아래와 같습니다.

- SNAPSHOT 저장소는 같은 버전을 다시 올리며, 빌드마다 시각과 번호가 붙은 파일로 저장합니다.
- release 저장소는 Disable redeploy가 기본이라 같은 버전 재배포를 거부합니다. 버전이 불변이 됩니다.
- Docker hosted 저장소는 커넥터 포트와 Docker Bearer Token Realm을 설정한 뒤 docker login과 push로 씁니다.
- 정리 정책과 정리 작업이 오래된 산출물을 지우고, Compact blob store가 디스크를 돌려받습니다.

관련 명령은 아래와 같습니다.

```bash
mvn deploy
docker login nexus.example.com:8083
docker tag shop:1.2.0 nexus.example.com:8083/shop:1.2.0
docker push nexus.example.com:8083/shop:1.2.0
```

## 5. 배포 전략

모든 서버를 한꺼번에 내리고 새 버전을 올리면 그동안 서비스가 멈춥니다. 새 버전에 버그가 있으면 모든 사용자가 동시에 겪게 됩니다.

배포 전략은 트래픽을 옛 버전에서 새 버전으로 어떤 순서와 비율로 옮길지 정합니다. 다운타임, 추가로 드는 자원, 되돌리는 속도, 문제를 겪는 사용자 수가 전략마다 다릅니다. 롤링은 인스턴스를 하나씩 바꾸고, 블루-그린은 새 환경을 통째로 준비해 한 번에 스위치하고, 카나리는 일부 트래픽으로 먼저 시험해 지표를 보며 넓힙니다.

### 롤링: 하나씩 교체

인스턴스를 하나씩 로드밸런서에서 빼고, 새 버전으로 바꾸고, 준비되면 다시 넣습니다. 나머지 인스턴스가 그동안 트래픽을 받기 때문에 다운타임이 없습니다.

추가 자원이 거의 들지 않습니다. 대신 전환하는 동안 v1과 v2가 함께 응답하므로 두 버전이 공존할 수 있어야 하고, 되돌릴 때도 다시 하나씩 바꿔야 합니다.

쿠버네티스 Deployment의 기본 전략이 롤링이며, maxUnavailable과 maxSurge로 한 번에 몇 개씩 바꿀지 정합니다. Deployment 자체는 [쿠버네티스 알아보기](../kubernetes-intro/)와 [쿠버네티스가 동작하는 흐름](../infra-flow-kubernetes/)에서 정리하였습니다.

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxUnavailable: 1
    maxSurge: 0
```

![CD 파이프라인이 app-1을 로드밸런서에서 빼고 v2로 바꿔 다시 넣은 뒤, 같은 방식으로 app-2와 app-3를 차례로 바꾸는 흐름](images/25_rolling.svg)

그림에서 app-1이 다시 트래픽을 받는 30초부터 app-3까지 바뀌는 90초 사이에는 v1과 v2가 함께 응답합니다.

### 블루-그린: 옆에 새 환경 준비

지금 트래픽을 받는 v1 환경을 블루라고 합니다. 그 옆에 같은 규모의 v2 환경(그린)을 통째로 띄웁니다. 그린은 아직 사용자 트래픽을 받지 않고, 내부 주소로 스모크 테스트를 돌려 운영과 같은 조건에서 미리 확인합니다.

### 스위치 한 번

로드밸런서의 대상을 블루에서 그린으로 한 번에 바꾸면, 모든 새 요청이 v2로 갑니다. v1과 v2가 섞여 응답하는 구간이 거의 없습니다.

블루는 지우지 않고 그대로 둡니다. 문제가 생기면 되돌아갈 자리입니다.

![CD 파이프라인이 그린 환경에 v2를 3개 띄워 내부 주소로 스모크 테스트를 통과시킨 뒤, 5분에 로드밸런서 대상을 그린으로 바꿔 사용자 요청이 모두 그린으로 가는 흐름](images/26_bluegreen-switch.svg)

그림에서 스모크 테스트를 하는 3분까지 사용자는 여전히 블루만 씁니다. 다만 블루와 그린이 같은 DB를 쓰면, 스키마 변경은 두 버전이 모두 견딜 수 있게 나눠서 해야 합니다.

### 즉시 롤백

전환 뒤 오류율이 오르면 로드밸런서 대상을 다시 블루로 돌립니다. 블루가 그대로 떠 있으므로 몇 초면 끝납니다.

![8분에 그린에서 5xx가 늘자 CD 파이프라인이 로드밸런서 대상을 블루로 되돌리고, 몇 초 만에 요청이 다시 v1인 app-2로 가는 흐름](images/27_bluegreen-rollback.svg)

대가는 자원입니다. 전환하는 동안 두 환경을 함께 띄워야 하므로 평소의 두 배가 듭니다.

### 카나리: 5%만 먼저

새 버전을 작은 규모로 띄우고 트래픽의 5%만 보냅니다. 문제가 있어도 사용자의 5%만 겪습니다.

파이프라인은 그동안 카나리의 오류율과 지연 시간을 기존 버전과 비교합니다. Argo Rollouts나 Flagger 같은 도구가 가중치 조정과 지표 분석을 자동으로 합니다.

```yaml
steps:
  - setWeight: 5
  - pause: { duration: 10m }
  - setWeight: 50
  - pause: { duration: 10m }
  - setWeight: 100
```

![CD 파이프라인이 카나리에 v2를 띄우고 가중치를 5%로 바꾸면 스무 요청 중 하나꼴로 v2가 받고, 10분 동안 오류율과 p99 지연이 v1과 차이 없는지 보는 흐름](images/28_canary-5.svg)

그림에서는 스무 요청 중 하나꼴로 v2가 받고, 10분 동안 오류율과 p99 지연이 v1과 차이가 없습니다.

### 50%를 거쳐 100%로

지표가 괜찮으면 50%로 넓혀 다시 지켜봅니다. 트래픽이 커져야 드러나는 문제를 여기서 잡습니다. 마지막에 100%로 올리고 옛 버전을 내립니다.

![12분에 가중치를 50%로 올려 지표를 보고, 23분에 100%로 올린 뒤 25분에 트래픽이 없는 v1 인스턴스를 내리는 흐름](images/29_canary-50-100.svg)

전환 속도는 느리지만, 문제를 겪는 사용자 수를 가장 작게 유지할 수 있습니다.

### 지표가 나쁘면 되돌린다

다음 배포 v3의 카나리에서 오류율이 기준을 넘었다고 해 보겠습니다. 분석이 실패하면 가중치를 0으로 돌리고 배포를 중단합니다.

사람이 대시보드를 보다가 결정하지 않아도 됩니다. 기준(예: 오류율 1% 초과)을 미리 정해 두면 파이프라인이 자동으로 되돌립니다.

![v3 카나리에 5%를 보낸 지 3분 만에 오류율이 2.3%로 기준 1%를 넘자, 파이프라인이 가중치를 0%로 돌리고 카나리를 내리는 흐름](images/30_canary-abort.svg)

영향받은 사용자는 3분 동안의 5%뿐입니다. 카나리는 비교할 지표가 있어야 의미가 있으므로, 오류율과 지연 시간 같은 지표를 버전별로 나눠 볼 수 있어야 합니다.

세 전략을 나란히 놓으면 아래와 같습니다.

![롤링, 블루-그린, 카나리를 교체 방식, 추가 자원, 되돌리기, 문제를 겪는 사용자 기준으로 나란히 비교한 그림](images/31_strategy-compare.svg)

정리하면 아래와 같습니다.

- 롤링은 인스턴스를 하나씩 바꿉니다. 추가 자원은 적지만 두 버전이 공존하고 되돌리기가 느립니다.
- 블루-그린은 새 환경을 통째로 준비해 한 번에 스위치합니다. 롤백이 즉시지만 자원이 두 배 듭니다.
- 카나리는 일부 트래픽으로 먼저 시험하고 지표를 보며 넓힙니다. 문제를 겪는 사용자가 가장 적습니다.
- 어떤 전략이든 두 버전이 함께 도는 순간이 있으므로 DB 스키마와 API는 하위 호환을 지킵니다.

관련 명령은 아래와 같습니다.

```bash
kubectl rollout status deployment/web
kubectl rollout undo deployment/web
kubectl argo rollouts get rollout web --watch
kubectl argo rollouts abort web
```

## 6. GitOps: push와 pull

배포 스크립트가 클러스터를 직접 바꾸면, 지금 클러스터에 무엇이 떠 있는지는 클러스터에 물어봐야만 알 수 있습니다. 누가 손으로 고친 것도, 언제 무엇을 배포했는지도 흩어집니다.

GitOps는 원하는 상태를 Git 저장소에 선언으로 적어 두고, 클러스터를 그 상태에 맞추는 방식입니다. Git이 단일 진실 공급원이 되고, 커밋 이력이 곧 배포 이력이 됩니다.

맞추는 쪽이 누구냐에 따라 두 방식으로 나뉩니다. push 방식은 CI가 클러스터 자격 증명을 들고 kubectl로 밀어 넣고, pull 방식은 클러스터 안의 에이전트가 Git을 읽어 와 스스로 맞춥니다.

![push 방식은 클러스터 밖 CI 러너가 kubeconfig로 API 서버에 들어가 적용하고, pull 방식은 클러스터 안 GitOps 에이전트가 Git을 읽어 와 안에서 적용하는 차이를 나란히 비교한 그림](images/32_push-vs-pull.svg)

### push 방식: CI가 직접 배포한다

개발자가 매니페스트를 고쳐 커밋하면 CI 파이프라인이 돌고, 마지막 단계에서 `kubectl apply`로 클러스터에 적용합니다.

이렇게 하려면 CI 러너가 클러스터 API 서버에 접속할 kubeconfig나 토큰을 가지고 있어야 합니다. 배포 대상 클러스터가 늘면 자격 증명도 늘어납니다.

```bash
# CI 잡의 마지막 단계
kubectl apply -f k8s/
```

![개발자가 이미지를 v2로 바꾼 매니페스트를 push하면 웹훅으로 CI가 시작되고, 40초에 CI 러너가 kubeconfig로 API 서버에 kubectl apply를 보내 Deployment가 v2로 바뀌는 흐름](images/33_push-deploy.svg)

### push 방식의 한계

CI는 클러스터 밖에 있으므로 클러스터 쪽에서 들어오는 연결을 열어 주어야 하고, CI가 털리면 클러스터 쓰기 권한도 함께 털립니다.

또 push 방식은 파이프라인이 돌 때만 클러스터를 맞춥니다. 그 사이 누가 kubectl로 replicas를 바꾸면 Git에는 3, 클러스터에는 5가 남아도 아무도 알아채지 못합니다.

![CI 러너가 클러스터 쓰기 권한을 계속 들고 있는 상태에서, 두 시간 뒤 누군가 Git을 거치지 않고 replicas를 5로 바꿔도 Git에는 3이 그대로 남는 흐름](images/34_push-drift.svg)

이렇게 Git에 적힌 상태와 실제 상태가 어긋나는 것을 드리프트라고 합니다.

### pull 방식: 에이전트가 Git을 끌어온다

pull 방식에서는 클러스터 안에 Argo CD나 Flux 같은 GitOps 에이전트를 둡니다. 에이전트는 주기적으로, 또는 웹훅을 받아 Git을 읽고 클러스터를 그 상태로 맞춥니다.

CI는 이제 매니페스트 저장소에 커밋만 합니다. 클러스터 자격 증명은 클러스터 밖으로 나가지 않고, 에이전트는 Git 읽기 권한만 있으면 됩니다. 연결 방향도 클러스터에서 Git으로 나가는 쪽이라, 외부에서 클러스터 API로 들어오는 경로를 열 필요가 없습니다.

![개발자가 이미지를 v3로 바꾸는 커밋을 push하면 에이전트가 git fetch로 c3 매니페스트를 받아 원하는 상태 v3와 실제 상태 v2를 비교하고, 클러스터 안에서 API 서버에 적용하는 흐름](images/35_pull-deploy.svg)

### 에이전트는 드리프트도 본다

에이전트는 배포할 때만 일하는 것이 아니라 Git과 클러스터를 계속 비교합니다. 그래서 손으로 바꾼 replicas 5도 어긋남으로 드러납니다.

자동 되돌리기를 켜 두면 에이전트가 Git 상태로 다시 맞추고, 켜 두지 않으면 어긋났다는 표시만 남깁니다. Argo CD에서는 이것을 selfHeal이라고 부릅니다.

![누군가 replicas를 5로 바꾸면 에이전트가 watch로 라이브 변경을 감지해 Git과 다르다고 판정하고, 자동 되돌리기가 켜져 있으면 Git에 적힌 3으로 되돌리는 흐름](images/36_pull-drift.svg)

### 커밋 이력이 곧 배포 이력

pull 방식에서 클러스터를 바꾸는 유일한 길은 Git 커밋입니다. 그래서 git log가 곧 "언제, 누가, 무엇을 배포했나"의 기록이 되고, 리뷰와 승인도 풀 리퀘스트로 합니다.

v3에 문제가 있으면 c3를 되돌리는 커밋을 만듭니다. 에이전트는 이것을 새 원하는 상태로 보고 v2로 맞춥니다. 롤백도 배포와 같은 길을 지나는 것입니다.

```bash
git revert c3
git push
```

![개발자가 c3를 되돌리는 커밋 c4를 push하면 에이전트가 c4를 가져와 이미지를 v2로 되돌려 적용하고, 클러스터가 Git의 최신 커밋과 다시 같아지는 흐름](images/37_revert-rollback.svg)

c3도 이력에 그대로 남습니다. push와 pull은 배포를 누가 실행하느냐의 차이이고, 어느 쪽이든 Git에 원하는 상태를 적는다는 점은 같습니다.

정리하면 아래와 같습니다.

- GitOps에서는 Git에 선언한 상태가 단일 진실 공급원이고, 커밋 이력이 곧 배포 이력입니다.
- push 방식은 CI가 클러스터 자격 증명을 들고 kubectl로 배포하며, 파이프라인이 돌 때만 클러스터를 맞춥니다.
- pull 방식은 클러스터 안 에이전트가 Git을 읽어 맞추므로 자격 증명이 클러스터 밖으로 나가지 않습니다.
- 에이전트는 Git과 클러스터를 계속 비교해 드리프트를 찾고, 롤백은 git revert 커밋으로 합니다.

관련 명령은 아래와 같습니다.

```bash
kubectl apply -f k8s/
git revert <commit>
git log --oneline
```

## 7. Argo CD 동기화

Git에 원하는 상태를 적어 두어도, 누군가 그것을 읽어 클러스터와 비교하고 맞춰 주지 않으면 아무 일도 일어나지 않습니다. 어느 저장소의 어느 경로를 어느 클러스터에 맞출지도 정해야 합니다.

Argo CD는 쿠버네티스 안에서 도는 GitOps 에이전트입니다. Application이라는 리소스에 "이 저장소, 이 경로, 이 리비전을 저 클러스터의 저 네임스페이스에" 하고 적으면 그 짝을 계속 맞춥니다.

역할은 나뉘어 있습니다. repo-server는 Git을 받아 Helm이나 Kustomize로 최종 매니페스트를 만들고, 애플리케이션 컨트롤러는 그것을 라이브 상태와 비교해 동기화 상태를 판정하고 적용합니다. Application이 가리키는 Git 매니페스트를 렌더링하고, 라이브 상태와 비교해 OutOfSync를 판정한 뒤, Sync로 맞추는 순서로 보겠습니다.

### Application을 정의한다

Application은 Argo CD의 커스텀 리소스입니다. source에는 Git 저장소 주소(repoURL), 저장소 안 경로(path), 따라갈 브랜치나 태그나 커밋(targetRevision)을 적습니다. destination에는 배포할 클러스터와 네임스페이스를 적습니다.

```yaml
spec:
  source:
    repoURL: https://git.example.com/deploy-config.git
    path: apps/web
    targetRevision: main
  destination:
    server: https://kubernetes.default.svc
    namespace: web
```

애플리케이션 컨트롤러는 Application 리소스를 watch하고 있다가 새 Application을 처리 대상에 넣습니다.

### repo-server가 매니페스트를 만든다

컨트롤러는 Git을 직접 읽지 않고, repo-server에 "이 저장소의 이 경로를 이 리비전으로 렌더링해 달라"고 요청합니다.

repo-server는 저장소를 받아 targetRevision을 커밋 SHA로 풉니다. 경로에 kustomization.yaml이 있으면 Kustomize로, Chart.yaml이 있으면 helm template으로, 아니면 YAML 그대로 최종 매니페스트를 만듭니다. 결과는 커밋 SHA를 키로 캐시하므로, 같은 커밋이면 다시 렌더링하지 않습니다.

![Application을 만들면 컨트롤러가 watch로 감지해 repo-server에 apps/web@main 렌더링을 요청하고, repo-server가 main이 가리키는 c1을 받아 kustomize build로 매니페스트를 만들어 돌려주는 흐름](images/38_app-render.svg)

### 라이브 상태와 비교한다

컨트롤러는 대상 클러스터의 리소스를 watch로 캐시해 두고, 원하는 상태와 필드 단위로 비교합니다. 하나라도 다르면 동기화 상태(sync status)는 OutOfSync가 됩니다. 예제에서 Git의 c1은 이미지 1.27, replicas 3인데 클러스터는 1.26, 2개입니다.

동기화 상태와 별도로 건강 상태(health status)도 봅니다. 지금 파드는 잘 돌고 있으므로 Healthy입니다. 둘은 서로 다른 질문입니다.

![Git의 c1은 이미지 1.27과 replicas 3, 클러스터는 1.26과 2개라 동기화 상태는 OutOfSync이지만 파드는 잘 돌고 있어 건강 상태는 Healthy인 것을 나란히 보여 주는 그림](images/39_sync-vs-health.svg)

### Sync로 적용한다

UI의 SYNC 버튼이나 `argocd app sync` 명령은 argocd-server를 거쳐 Application에 동기화 작업을 기록하고, 컨트롤러가 그 작업을 실행합니다.

컨트롤러는 kubectl apply와 같은 방식으로 매니페스트를 적용합니다. Deployment가 바뀌었으므로 롤링 업데이트가 시작되고, 그동안 건강 상태는 Progressing입니다. 새 파드가 모두 Ready가 되면 Synced · Healthy가 됩니다.

```bash
argocd app sync web
argocd app get web
```

![컨트롤러가 라이브 상태를 읽어 OutOfSync로 판정한 뒤, 사용자가 Sync를 요청하면 argocd-server가 동기화 작업을 기록하고 컨트롤러가 적용해 Deployment가 1.27·3개로 바뀌고 20초에 Ready 3/3이 되는 흐름](images/40_sync-apply.svg)

### 변경 감지: 폴링과 웹훅

새 커밋이 생겨도 Argo CD가 바로 아는 것은 아닙니다. 컨트롤러는 기본적으로 약 3분(`timeout.reconciliation` 180s)마다 각 Application을 새로 고쳐 Git을 다시 확인합니다.

이 지연을 없애려면 Git 서버에서 argocd-server의 `/api/webhook`으로 웹훅을 보내게 합니다. 웹훅을 받으면 해당 저장소를 쓰는 Application을 즉시 새로 고칩니다.

![이미지를 1.28로 바꾸는 커밋 c2가 들어오면 Git 서버가 argocd-server로 웹훅을 보내고, 컨트롤러가 즉시 새로 고쳐 c2로 다시 렌더링을 요청해 1초 만에 OutOfSync가 되는 흐름](images/41_webhook-refresh.svg)

새로 고침은 비교만 합니다. 자동 동기화(`syncPolicy.automated`)를 켜 두지 않았다면 OutOfSync 표시만 하고 Sync는 사람이 누릅니다. 웹훅이 없으면 최대 약 3분 뒤에야 알아채는데, 반대로 폴링은 웹훅이 빠져도 결국 따라잡게 해 주는 안전망입니다. 그래서 웹훅을 쓰더라도 폴링은 남겨 둡니다.

정리하면 아래와 같습니다.

- Application은 source(repoURL, path, targetRevision)와 destination(클러스터, 네임스페이스)의 짝을 정합니다.
- repo-server는 Git을 받아 Helm, Kustomize, YAML로 최종 매니페스트를 만들고 커밋 SHA로 캐시합니다.
- 애플리케이션 컨트롤러는 원하는 상태와 라이브 상태를 비교해 Synced나 OutOfSync를 판정하고, 건강 상태는 따로 봅니다.
- Sync는 매니페스트를 apply하고, 변경 감지는 약 3분 폴링이 기본이며 웹훅으로 즉시 새로 고칠 수 있습니다.

관련 명령은 아래와 같습니다.

```bash
argocd app create web --repo <url> --path apps/web --dest-server <server> --dest-namespace web
argocd app sync web
argocd app get web
argocd app diff web
```

## 8. Argo CD 자가 치유와 롤백

장애 중에 누군가 kubectl로 replicas를 늘리거나 설정을 고치면 클러스터는 Git과 다른 상태가 됩니다. Git에서 지운 리소스가 클러스터에 남아 있기도 하고, 되돌릴 때 무엇이 기준인지도 흐려집니다.

Argo CD의 자동 동기화에는 두 가지 선택지가 더 있습니다. selfHeal은 라이브 상태가 Git과 달라지면 Git 쪽으로 되돌리고, prune은 Git에서 사라진 리소스를 클러스터에서도 지웁니다. 이 둘을 켜면 클러스터를 바꾸는 길이 Git 하나로 좁아지기 때문에, 롤백도 Git에서 되돌리는 커밋을 만드는 것이 정석입니다.

### 드리프트가 생긴다

운영자가 트래픽에 놀라 `kubectl scale`로 replicas를 5로 늘렸다고 해 보겠습니다. 클러스터는 바로 바뀌지만 Git에는 여전히 3이 적혀 있습니다.

```bash
kubectl scale deployment/web --replicas=5
```

컨트롤러는 클러스터 리소스를 watch하고 있으므로 이 변경을 곧바로 알아채고 Application을 OutOfSync로 표시합니다. 라이브 변경은 3분 폴링을 기다리지 않습니다.

### selfHeal이 되돌린다

`syncPolicy.automated`만 켜면 Git이 바뀔 때 자동으로 Sync합니다. 하지만 라이브 쪽만 바뀐 드리프트는 되돌리지 않고, 그것을 하는 것이 selfHeal입니다.

selfHeal이 켜져 있으면 컨트롤러는 OutOfSync를 보자마자 Git 상태로 다시 Sync합니다. replicas는 3으로 돌아가고, 손으로 바꾼 값은 남지 않습니다.

```yaml
syncPolicy:
  automated:
    selfHeal: true
    prune: true
```

![운영자가 replicas를 5로 바꾸면 컨트롤러가 watch로 받아 OutOfSync로 판정하고, 5초에 selfHeal이 Git에 적힌 replicas 3을 다시 적용해 파드 2개가 종료되는 흐름](images/42_drift-selfheal.svg)

정말 replicas를 늘려야 한다면 Git의 값을 바꾸는 커밋을 합니다. HPA가 replicas를 관리한다면 매니페스트에서 replicas를 빼 둡니다.

### prune이 지운 리소스를 정리한다

더 쓰지 않는 ConfigMap web-legacy를 Git에서 지웠다고 해 보겠습니다. Sync는 기본적으로 Git에 있는 것을 적용할 뿐, Git에 없는 것을 지우지는 않습니다.

prune이 꺼져 있으면 이 리소스는 클러스터에 남고 Application은 계속 OutOfSync로 보입니다. prune을 켜 두면 컨트롤러가 Sync 때 이것을 삭제합니다.

![운영자가 ConfigMap web-legacy를 지우는 커밋 c6을 push하면 컨트롤러가 3분 안에 새 커밋을 가져와 남은 ConfigMap을 프루닝 대상으로 보고, prune이 켜져 있어 API 서버에 삭제를 보내는 흐름](images/43_prune.svg)

Argo CD가 지우는 대상은 자신이 관리한다고 표시해 둔 리소스뿐입니다. 다른 경로로 만든 리소스는 건드리지 않습니다.

### 롤백은 git revert로

이미지를 1.28로 올리는 커밋 c7이 자동 동기화로 배포됐는데, 새 파드가 계속 죽어 건강 상태가 Degraded가 됐다고 해 보겠습니다.

정석은 c7을 되돌리는 커밋을 만드는 것입니다. Argo CD는 이것을 새 원하는 상태로 받아 Sync하고, 1.27로 돌아갑니다.

```bash
git revert c7
git push
```

![커밋 c7이 자동 동기화로 적용된 뒤 새 파드가 CrashLoop로 Degraded가 되고, 운영자가 되돌리는 커밋 c8을 push하자 자동 동기화가 1.27로 되돌려 110초에 Synced·Healthy로 돌아오는 흐름](images/44_revert-rollback.svg)

이렇게 하면 Git과 클러스터가 계속 같고, "언제 무엇을 왜 되돌렸나"도 커밋으로 남습니다. 자동 동기화와 selfHeal을 끌 필요도 없습니다.

### UI 롤백은 자동 동기화를 끈다

Argo CD UI의 HISTORY AND ROLLBACK이나 `argocd app rollback`은 예전에 Sync했던 리비전을 다시 적용합니다. 그런데 자동 동기화가 켜진 Application에서는 이 롤백을 할 수 없습니다. 켜져 있으면 곧바로 Git HEAD로 다시 맞춰 버리기 때문입니다.

그래서 UI 롤백을 하려면 자동 동기화를 먼저 꺼야 하고, 롤백 뒤 Application은 Git HEAD와 다른 OutOfSync 상태로 남습니다. 자동 동기화를 다시 켜는 순간 문제의 커밋이 다시 배포됩니다.

```bash
argocd app set web --sync-policy none
argocd app rollback web <history-id>
```

![운영자가 자동 동기화를 끄고 Sync 이력의 c8로 롤백하면 파드는 1.27로 돌아와 Healthy가 되지만, Git HEAD는 c9이라 OutOfSync로 남는 흐름](images/45_ui-rollback.svg)

그림에서 Git HEAD는 여전히 c9이라, 자동 동기화를 다시 켜면 1.29가 다시 배포됩니다. UI 롤백은 급할 때 쓰는 임시 조치이고, 끝나면 Git에 되돌리는 커밋을 만들고 자동 동기화를 다시 켭니다.

정리하면 아래와 같습니다.

- kubectl로 바꾼 라이브 상태는 컨트롤러가 watch로 바로 알아채 OutOfSync로 표시합니다.
- automated만으로는 Git 변경만 자동 Sync하고, 라이브 드리프트를 되돌리려면 selfHeal이 필요합니다.
- Sync는 기본적으로 Git에서 지운 리소스를 남겨 두며, prune을 켜야 함께 삭제합니다.
- 롤백의 정석은 git revert 커밋입니다. UI 롤백은 자동 동기화를 꺼야 하고 Git과 어긋난 상태를 남깁니다.

관련 명령은 아래와 같습니다.

```bash
argocd app set web --self-heal --auto-prune
git revert <commit>
argocd app history web
argocd app rollback web <history-id>
```

## 9. 전체 파이프라인

빌드, 이미지 저장, 배포를 각각 손으로 하면, 어느 커밋이 어느 이미지가 되어 지금 클러스터에서 돌고 있는지가 이어지지 않습니다. 단계 사이에서 사람이 실수할 자리도 생깁니다.

마지막으로 앞에서 본 내용을 한 번에 이어 보겠습니다. CI는 코드를 검증하고 불변 이미지를 만들어 Nexus에 올린 뒤, 매니페스트 저장소의 이미지 태그를 바꾸는 커밋까지만 하고 클러스터에는 손대지 않습니다. Argo CD는 매니페스트 저장소를 보고 있다가 그 커밋을 받아 Sync하고, 쿠버네티스는 롤링 업데이트로 파드를 교체합니다.

![코드 push가 CI 빌드·테스트, Nexus 이미지 push, 매니페스트 태그 커밋, Argo CD Sync, 롤링 업데이트까지 이어지고, CI의 권한은 매니페스트 저장소 쓰기에서 끝나는 전체 흐름](images/46_full-overview.svg)

### 코드를 push한다

개발자가 기능 브랜치를 main에 병합하면 앱 저장소에 커밋 a1b2c3d가 생깁니다. 저장소는 웹훅으로 CI에 알리고, CI는 그 커밋을 체크아웃해 파이프라인을 시작합니다. 이후 모든 산출물에는 이 커밋 SHA가 붙습니다.

### CI가 빌드하고 테스트한다

CI 러너는 의존성을 받고 테스트를 돌립니다. 테스트가 하나라도 실패하면 파이프라인은 여기서 멈추고 이미지는 만들어지지 않습니다.

통과하면 Dockerfile로 이미지를 빌드하고 커밋 SHA를 태그로 붙입니다. latest 같은 움직이는 태그 대신 바뀌지 않는 태그를 써야 어떤 코드가 배포됐는지 추적할 수 있습니다.

```bash
npm ci && npm test
docker build -t nexus.example.com/web:a1b2c3d .
```

### Nexus에 이미지를 올린다

CI는 Nexus의 docker-hosted 저장소에 로그인해 이미지를 push합니다. 레지스트리에 이미 있는 레이어는 다시 올리지 않습니다.

Nexus는 매니페스트를 저장하고 다이제스트를 돌려줍니다. 같은 태그를 덮어쓰지 못하게 재배포 금지 정책을 걸어 두면 태그와 이미지 내용이 항상 일대일로 묶입니다.

```bash
docker push nexus.example.com/web:a1b2c3d
```

### 매니페스트의 태그를 바꾼다

CI의 마지막 일은 매니페스트 저장소에서 이미지 태그를 a1b2c3d로 바꾸는 커밋을 만드는 것입니다. Kustomize라면 `kustomize edit set image`로 한 줄을 고칩니다.

CI가 쓰는 권한은 매니페스트 저장소 쓰기뿐이고, 클러스터 자격 증명은 CI에 없습니다. 운영 환경이라면 이 커밋을 풀 리퀘스트로 만들어 승인을 거치게 할 수도 있습니다.

```bash
cd apps/web
kustomize edit set image web=nexus.example.com/web:a1b2c3d
git commit -am "web: a1b2c3d" && git push
```

![개발자의 push로 커밋 a1b2c3d가 생기면 웹훅으로 CI가 시작돼 테스트와 docker build를 하고, Nexus에 push해 digest를 받은 뒤 매니페스트 저장소에 태그 커밋을 push하고 86초에 끝나는 흐름](images/47_full-ci.svg)

그림에서 86초에 파이프라인이 끝날 때까지 CI는 클러스터에 접속하지 않았습니다.

### Argo CD가 감지하고 Sync한다

Argo CD는 매니페스트 저장소의 웹훅을 받거나, 늦어도 약 3분 주기의 새로 고침에서 새 커밋을 발견합니다. 렌더링한 원하는 상태의 이미지는 a1b2c3d, 클러스터는 9f8e7d6이므로 OutOfSync가 되고, 자동 동기화가 켜져 있으면 곧바로 Deployment를 적용합니다.

### 롤링 업데이트 후 Healthy

Deployment는 새 ReplicaSet을 만들어 파드를 하나씩 교체합니다. 새 파드가 뜨는 노드의 kubelet은 Nexus에서 web:a1b2c3d 이미지를 pull합니다. 새 파드가 readiness 검사를 통과하면 옛 파드를 줄이고, 모두 바뀌면 Argo CD의 건강 상태가 Healthy가 됩니다.

![웹훅을 받은 Argo CD가 매니페스트 저장소를 다시 읽어 OutOfSync로 판정하고 Deployment를 적용하면, 새 파드가 Nexus에서 web:a1b2c3d를 받아 Ready가 되고 교체를 반복해 111초에 Synced·Healthy가 되는 흐름](images/48_full-cd.svg)

이제 커밋 a1b2c3d에서 이미지 web:a1b2c3d, 매니페스트 커밋, Argo CD Sync 이력까지 한 줄로 따라갈 수 있습니다. 커밋 SHA 하나가 코드, 이미지 태그, 배포 이력을 잇는 셈입니다. 되돌릴 때는 매니페스트 저장소의 태그 커밋을 revert합니다. 이미지는 Nexus에 그대로 남아 있으므로 다시 빌드할 필요가 없습니다.

정리하면 아래와 같습니다.

- 코드 push가 웹훅으로 CI를 시작하고, 이후 모든 산출물에 커밋 SHA가 붙습니다.
- CI는 테스트를 통과한 코드만 이미지로 빌드해 Nexus Docker 저장소에 불변 태그로 올립니다.
- CI는 매니페스트 저장소의 이미지 태그를 바꾸는 커밋까지만 하고, 클러스터 자격 증명을 갖지 않습니다.
- Argo CD가 그 커밋을 감지해 Sync하고, 쿠버네티스가 롤링 업데이트로 교체하면 Synced · Healthy가 됩니다.

전체 흐름에서 쓰는 명령은 아래와 같습니다.

```bash
docker build -t nexus.example.com/web:<sha> .
docker push nexus.example.com/web:<sha>
kustomize edit set image web=nexus.example.com/web:<sha>
argocd app get web
```

## 마무리

오늘은 push 한 번이 CI에서 빌드·테스트를 거쳐 아티팩트와 이미지가 되고, Nexus에 저장된 뒤 배포 전략과 GitOps, Argo CD를 지나 운영에 나가기까지의 흐름을 정리하였습니다. 단계마다 도구는 다르지만, 한 번 만든 결과물을 바꾸지 않고 같은 절차로 내보내며 그 기록을 커밋 SHA로 잇는다는 점이 계속 반복되는 것 같습니다.
