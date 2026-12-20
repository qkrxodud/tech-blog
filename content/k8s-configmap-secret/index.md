---
title: "컨피그맵과 시크릿: 설정 주입과 갱신 전파, 시크릿 보안"
tags: ["Kubernetes", "ConfigMap", "Secret", "etcd", "kubelet"]
summary: "쿠버네티스 공식 문서를 따라 ConfigMap을 환경 변수와 볼륨으로 쓰는 방법과 갱신이 전파되는 차이, immutable, Secret 타입과 base64가 암호화가 아닌 이유, etcd 저장 위험과 대응을 정리합니다."
---

이전에 [인그레스와 Gateway API](../k8s-ingress-gateway/)에 대해 작성하였습니다. 그 글에서는 클러스터 밖의 요청을 안쪽 Service로 보내는 방법을 정리했는데, 이번 글에서는 쿠버네티스 공식 문서의 [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/)와 [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/) 페이지를 읽으며 애플리케이션 설정과 비밀 값을 파드에 넣는 방법을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- ConfigMap 오브젝트와 파드에서 쓰는 네 가지 방법
- 볼륨과 환경 변수로 쓸 때 갱신이 전파되는 차이
- immutable ConfigMap과 Secret
- Secret 타입, 그리고 base64가 암호화가 아닌 이유
- etcd에 저장된 Secret의 위험과 대응

## 설정을 코드와 분리하는 ConfigMap

ConfigMap은 다른 오브젝트가 쓸 설정을 저장하는 API 오브젝트입니다. 애플리케이션 코드와 별도로 설정 데이터를 두고 싶을 때 ConfigMap을 씁니다.

공식 문서의 예는 아래와 같습니다. 내 컴퓨터(개발용)와 클라우드(실제 트래픽 처리)에서 모두 실행하는 애플리케이션이 `DATABASE_HOST`라는 환경 변수를 읽도록 코드를 작성합니다. 로컬에서는 이 변수를 `localhost`로, 클라우드에서는 데이터베이스 컴포넌트를 클러스터에 노출하는 쿠버네티스 Service를 가리키도록 설정합니다. 그러면 클라우드에서 돌던 컨테이너 이미지를 가져와 같은 코드를 로컬에서 그대로 디버깅할 수 있습니다.

![같은 이미지, 다른 설정 — 환경마다 DATABASE_HOST만 바꾼다](images/01_config-separation.svg)

그림처럼 이미지는 하나이고, 환경마다 바뀌는 값만 ConfigMap으로 밖에 둡니다.

주의할 점이 두 가지 있습니다.

- ConfigMap은 비밀 유지나 암호화를 제공하지 않습니다. 기밀 데이터라면 ConfigMap 대신 Secret을 쓰거나 별도의 서드파티 도구를 써야 합니다.
- ConfigMap은 큰 데이터를 담도록 설계되지 않았습니다. 저장하는 데이터는 1 MiB를 넘을 수 없고, 그보다 큰 설정은 볼륨을 마운트하거나 별도의 데이터베이스·파일 서비스를 고려해야 합니다.

## ConfigMap 오브젝트

대부분의 쿠버네티스 오브젝트에는 `spec`이 있지만, ConfigMap에는 `data`와 `binaryData` 필드가 있습니다. 두 필드 모두 키-값 쌍을 받고, 둘 다 선택 사항입니다. `data`는 UTF-8 문자열을, `binaryData`는 base64로 인코딩한 바이너리 데이터를 담습니다.

- ConfigMap 이름은 유효한 DNS 서브도메인 이름이어야 합니다.
- 키는 영숫자, `-`, `_`, `.`로만 이루어져야 하고, `data`의 키와 `binaryData`의 키가 겹치면 안 됩니다.
- v1.19부터 `immutable` 필드를 더해 변경할 수 없는 ConfigMap을 만들 수 있습니다.

파드의 `spec`에서 ConfigMap을 참조해 컨테이너를 설정할 수 있는데, 파드와 ConfigMap은 같은 네임스페이스에 있어야 합니다. 정적 파드(static Pod)의 `spec`은 ConfigMap이나 다른 API 오브젝트를 참조할 수 없습니다.

아래는 값 하나짜리 키와, 설정 파일 조각처럼 생긴 키를 함께 가진 예입니다.

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: game-demo
data:
  # property-like keys; each key maps to a simple value
  player_initial_lives: "3"
  ui_properties_file_name: "user-interface.properties"

  # file-like keys
  game.properties: |
    enemy.types=aliens,monsters
    player.maximum-lives=5
  user-interface.properties: |
    color.good=purple
    color.bad=yellow
    allow.textmode=true
```

아래는 `game-demo`의 값으로 파드를 설정하는 공식 문서의 예제 파드입니다. 속성 같은 키 두 개는 환경 변수로, 파일 같은 키 두 개는 볼륨으로 씁니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: configmap-demo-pod
spec:
  containers:
    - name: demo
      image: alpine
      command: ["sleep", "3600"]
      env:
        # Define the environment variable
        - name: PLAYER_INITIAL_LIVES # Notice that the case is different here
                                     # from the key name in the ConfigMap.
          valueFrom:
            configMapKeyRef:
              name: game-demo           # The ConfigMap this value comes from.
              key: player_initial_lives # The key to fetch.
        - name: UI_PROPERTIES_FILE_NAME
          valueFrom:
            configMapKeyRef:
              name: game-demo
              key: ui_properties_file_name
      volumeMounts:
      - name: config
        mountPath: "/config"
        readOnly: true
  volumes:
  # You set volumes at the Pod level, then mount them into containers inside that Pod
  - name: config
    configMap:
      # Provide the name of the ConfigMap you want to mount.
      name: game-demo
      # An array of keys from the ConfigMap to create as files
      items:
      - key: "game.properties"
        path: "game.properties"
      - key: "user-interface.properties"
        path: "user-interface.properties"
```

ConfigMap 자체는 한 줄짜리 속성 값과 여러 줄짜리 파일 같은 값을 구분하지 않습니다. 중요한 것은 파드와 다른 오브젝트가 그 값을 어떻게 소비하느냐입니다.

이 파드는 `game-demo`를 볼륨으로 정의해 `demo` 컨테이너의 `/config`에 마운트합니다. ConfigMap에는 키가 네 개 있지만 `/config/game.properties`와 `/config/user-interface.properties` 두 파일만 생기는데, 파드 정의의 `volumes` 절에 `items` 배열을 지정했기 때문입니다. `items` 배열을 아예 빼면 ConfigMap의 모든 키가 키와 같은 이름의 파일이 되어 파일 네 개가 생깁니다.

![game-demo의 네 키 — items를 지정하면 파일 두 개, 빼면 파일 네 개](images/02_game-demo-keys.svg)

## 파드에서 ConfigMap을 쓰는 네 가지 방법

ConfigMap으로 파드 안 컨테이너를 설정하는 방법은 네 가지입니다.

1. 컨테이너의 command와 args 안에서
2. 컨테이너의 환경 변수로
3. 읽기 전용 볼륨에 파일로 넣어 애플리케이션이 읽게
4. 파드 안에서 쿠버네티스 API로 ConfigMap을 읽는 코드를 작성해서

앞의 세 방법은 kubelet이 파드의 컨테이너를 시작할 때 ConfigMap의 데이터를 사용합니다. 네 번째 방법은 ConfigMap을 읽는 코드를 직접 작성해야 하지만, 쿠버네티스 API를 직접 쓰기 때문에 ConfigMap이 바뀔 때마다 갱신을 구독해 대응할 수 있고, 다른 네임스페이스의 ConfigMap에도 접근할 수 있습니다.

![ConfigMap을 쓰는 네 가지 방법 — 세 가지는 kubelet이 시작할 때 넣고, 하나는 앱이 API로 읽는다](images/03_four-ways.svg)

첫 번째 봉투는 kubelet이 컨테이너를 시작하며 ConfigMap 값을 command·args, 환경 변수, 볼륨 파일로 넣는 길이고, 두 번째 봉투는 앱 코드가 API 서버에서 ConfigMap을 직접 읽는 길입니다.

ConfigMap은 파드에 직접 드러나지 않고 시스템의 다른 부분이 쓰기도 합니다. 예를 들어 애드온이나 오퍼레이터가 ConfigMap 값을 보고 동작을 바꾸는 경우가 있습니다. 그래도 가장 흔한 쓰임은 같은 네임스페이스의 파드 안 컨테이너를 설정하는 것입니다.

## 볼륨으로 마운트하기

ConfigMap을 파드의 볼륨으로 쓰는 순서는 아래와 같습니다.

1. ConfigMap을 만들거나 기존 것을 씁니다. 여러 파드가 같은 ConfigMap을 참조할 수 있습니다.
2. 파드 정의의 `.spec.volumes[]`에 볼륨을 더하고, `.spec.volumes[].configMap.name`에 ConfigMap 이름을 적습니다.
3. ConfigMap이 필요한 컨테이너마다 `.spec.containers[].volumeMounts[]`를 더합니다. `readOnly = true`로 두고, `mountPath`에는 ConfigMap이 나타날 사용하지 않는 디렉터리를 적습니다.
4. 프로그램이 그 디렉터리에서 파일을 찾도록 이미지나 명령줄을 고칩니다. ConfigMap `data`의 키마다 `mountPath` 아래 파일 이름이 됩니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: mypod
spec:
  containers:
  - name: mypod
    image: redis
    volumeMounts:
    - name: foo
      mountPath: "/etc/foo"
      readOnly: true
  volumes:
  - name: foo
    configMap:
      name: myconfigmap
```

쓰려는 ConfigMap마다 `.spec.volumes`에서 참조해야 합니다. 파드에 컨테이너가 여럿이면 컨테이너마다 `volumeMounts` 블록이 필요하지만, `.spec.volumes`는 ConfigMap 하나당 하나면 됩니다.

![볼륨 마운트 — ConfigMap 하나에 volumes 하나, 컨테이너마다 volumeMounts](images/04_volume-mount.svg)

## 환경 변수로 쓰기

환경 변수로 쓰려면 컨테이너마다 쓰려는 키를 `env[].valueFrom.configMapKeyRef`에 더하고, 프로그램이 그 환경 변수를 읽게 합니다. 아래 ConfigMap은 username과 access_level 두 속성을 담습니다.

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: myconfigmap
data:
  username: k8s-admin
  access_level: "1"
```

```bash
kubectl apply -f myconfigmap.yaml
```

아래 공식 문서의 예제 파드 `env-configmap`은 이 ConfigMap을 `envFrom` 필드로 받아 환경 변수를 모두 찍습니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: env-configmap
spec:
  containers:
    - name: app
      command: ["/bin/sh", "-c", "printenv"]
      image: busybox:latest
      envFrom:
        - configMapRef:
            name: myconfigmap
```

`envFrom`은 그 안에 적힌 소스로 환경 변수를 만들라는 뜻이고, 안쪽의 `configMapRef`는 이름으로 ConfigMap을 가리켜 모든 키-값 쌍을 고릅니다. 파드를 만들고 printenv 결과를 로그로 보면 두 키가 환경 변수로 들어가 있습니다.

```bash
kubectl apply -f env-configmap.yaml
kubectl logs pod/env-configmap
```

```text
...
username: "k8s-admin"
access_level: "1"
...
```

모든 값이 필요하지 않으면 `env.valueFrom`으로 키 하나만 고를 수 있고, 환경 변수 이름을 키와 다르게 지을 수도 있습니다. 아래는 공식 문서가 같은 이름으로 든 다른 예로, `username` 값만 씁니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: env-configmap
spec:
  containers:
  - name: envars-test-container
    image: nginx
    env:
    - name: CONFIGMAP_USERNAME
      valueFrom:
        configMapKeyRef:
          name: myconfigmap
          key: username
```

이 파드에서는 `CONFIGMAP_USERNAME`에 `username` 값이 들어가고, 다른 키는 환경에 복사되지 않습니다.

![envFrom과 valueFrom — 모든 키를 그대로, 또는 키 하나를 다른 이름으로](images/05_env-injection.svg)

파드의 환경 변수 이름에 쓸 수 있는 문자는 제한되어 있습니다. 규칙에 맞지 않는 키는 컨테이너에 전달되지 않지만, 파드는 그대로 시작됩니다.

## 갱신 전파: 볼륨은 바뀌고 환경 변수는 그대로다

볼륨으로 쓰고 있는 ConfigMap을 고치면 마운트된 키도 결국 갱신됩니다. kubelet은 주기적으로 동기화할 때마다 마운트된 ConfigMap이 최신인지 확인하는데, 현재 값은 kubelet의 로컬 캐시에서 가져옵니다.

반면 환경 변수로 쓰는 ConfigMap은 자동으로 갱신되지 않고, 파드를 다시 시작해야 바뀝니다. ConfigMap을 subPath 볼륨 마운트로 쓰는 컨테이너도 갱신을 받지 못합니다.

![갱신 전파 — 볼륨 파일은 kubelet 동기화로 바뀌고, 환경 변수와 subPath는 그대로](images/06_update-propagation.svg)

그림에서 봉투는 고친 ConfigMap이 API 서버와 kubelet의 캐시를 거쳐 볼륨 파일에 닿는 길입니다. 환경 변수와 subPath 파일에는 닿지 않습니다.

캐시 종류는 KubeletConfiguration의 `configMapAndSecretChangeDetectionStrategy` 필드로 정합니다. watch로 전파하는 방식(기본), TTL 기반 방식, 모든 요청을 API 서버로 바로 보내는 방식 중 하나입니다. 그래서 ConfigMap을 고친 순간부터 새 키가 파드에 반영되기까지의 지연은 최대 "kubelet 동기화 주기 + 캐시 전파 지연"이고, 캐시 전파 지연은 방식에 따라 watch 전파 지연, 캐시 TTL, 0이 됩니다.

![캐시 방식별 지연 — 동기화 주기에 watch 전파 지연, TTL, 0이 더해진다](images/07_cache-strategies.svg)

## kind 클러스터에서 갱신 전파 확인하기

이 차이를 kind 클러스터(Kubernetes v1.37.0)에서 확인해 보면 아래와 같습니다. busybox 컨테이너가 5초마다 환경 변수 `APP_MODE`(ConfigMap `app-config`를 `envFrom`으로)와 파일 `/etc/app/greeting.txt`(ConfigMap `app-files`를 볼륨으로)를 찍게 해 두었습니다.

```text
$ kubectl logs deployment/app --tail=2
10:15:03 mode=dev greeting=hello
10:15:08 mode=dev greeting=hello

$ kubectl create configmap app-config --from-literal=APP_MODE=prod --from-literal=LOG_LEVEL=info --dry-run=client -o yaml | kubectl apply -f -
configmap/app-config configured
$ kubectl create configmap app-files --from-file=greeting.txt --dry-run=client -o yaml | kubectl apply -f -
configmap/app-files configured

$ kubectl logs deployment/app --tail=1
10:17:40 mode=dev greeting=hi

$ kubectl rollout restart deployment/app && kubectl rollout status deployment/app
deployment.apps/app restarted
deployment "app" successfully rolled out
$ kubectl logs deployment/app --tail=1
10:18:25 mode=prod greeting=hi
```

두 ConfigMap을 고치고 1~2분 기다리면 파일은 hi로 바뀌지만 환경 변수는 여전히 dev입니다. `kubectl rollout restart`로 파드를 새로 만든 뒤에야 prod가 보입니다.

## immutable ConfigMap

쿠버네티스는 Secret과 ConfigMap 각각을 변경할 수 없게(immutable) 표시하는 기능을 제공하고, v1.21부터 안정 기능입니다. ConfigMap을 많이 쓰는 클러스터(고유한 ConfigMap-파드 마운트가 적어도 수만 개)에서 데이터 변경을 막으면 아래 이점이 있습니다.

- 애플리케이션 장애를 일으킬 수 있는 실수나 원치 않는 갱신을 막습니다.
- immutable로 표시한 ConfigMap에 대한 watch를 닫아 kube-apiserver의 부하를 크게 줄이고, 클러스터 성능을 높입니다.

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  ...
data:
  ...
immutable: true
```

한 번 immutable로 표시하면 되돌릴 수 없고, `data`나 `binaryData`의 내용도 바꿀 수 없습니다. ConfigMap을 지우고 다시 만드는 수밖에 없는데, 기존 파드는 지워진 ConfigMap의 마운트 지점을 유지하므로 파드도 다시 만드는 것이 권장됩니다. 실습 클러스터에서 잠긴 ConfigMap을 고치려 하면 아래처럼 거절됩니다.

```text
The ConfigMap "app-locked" is invalid: data: Forbidden: field is immutable when `immutable` is set
```

![mutable과 immutable — watch를 유지하며 바뀌는 쪽과, 고치기를 거절하고 watch를 닫는 쪽](images/08_immutable.svg)

## Secret: 기밀 데이터를 담는 오브젝트

Secret은 비밀번호, 토큰, 키처럼 적은 양의 민감한 데이터를 담는 오브젝트입니다. ConfigMap과 비슷하지만 기밀 데이터를 담는 데 쓰도록 만들어졌습니다. Secret이 없으면 이런 정보는 파드 명세나 컨테이너 이미지에 들어가게 됩니다.

Secret은 쓰는 파드와 따로 만들 수 있어서 파드를 만들고 보고 고치는 과정에서 데이터가 드러날 위험이 줄고, 쿠버네티스와 애플리케이션은 민감한 데이터를 비휘발성 저장소에 쓰지 않는 것 같은 추가 조치를 할 수 있습니다.

Secret은 아래와 같은 용도로 씁니다. 컨트롤 플레인도 Secret을 쓰는데, 예를 들어 bootstrap token Secret은 노드 등록을 자동화하는 데 쓰입니다.

- 컨테이너의 환경 변수 설정
- 파드에 SSH 키나 비밀번호 같은 자격 증명 제공
- kubelet이 프라이빗 레지스트리에서 컨테이너 이미지를 받을 수 있게 하기

## Secret 타입

Secret을 만들 때 `type` 필드나 그에 맞는 kubectl 플래그로 타입을 정할 수 있습니다. 타입은 Secret 데이터를 프로그램으로 다루기 쉽게 하려는 것이고, 내장 타입마다 수행하는 검증과 제약이 다릅니다.

| 내장 타입 | 용도 |
|---|---|
| `Opaque` | 사용자가 정의한 임의의 데이터 |
| `kubernetes.io/service-account-token` | ServiceAccount 토큰 |
| `kubernetes.io/dockercfg` | 직렬화한 `~/.dockercfg` 파일 |
| `kubernetes.io/dockerconfigjson` | 직렬화한 `~/.docker/config.json` 파일 |
| `kubernetes.io/basic-auth` | 기본 인증 자격 증명 |
| `kubernetes.io/ssh-auth` | SSH 인증 자격 증명 |
| `kubernetes.io/tls` | TLS 클라이언트나 서버용 데이터 |
| `bootstrap.kubernetes.io/token` | 부트스트랩 토큰 데이터 |

`type`에 비어 있지 않은 문자열을 넣으면 직접 정의한 타입이 되고, 빈 문자열은 `Opaque`로 취급합니다. 쿠버네티스는 타입 이름에 제약을 두지 않지만, 내장 타입을 쓰면 그 타입의 요구사항을 모두 지켜야 합니다. 공개용 타입이라면 `cloud-hosting.example.net/cloud-api-credentials`처럼 도메인 이름 뒤에 `/`로 이름을 붙이는 관례를 따릅니다.

![Secret 타입별 필수 키 — 편의용 타입도 API 서버가 키를 확인한다](images/09_secret-types.svg)

타입별로 기억할 점은 아래와 같습니다.

- `Opaque`는 타입을 적지 않았을 때의 기본값입니다. kubectl로 만들 때는 `generic` 하위 명령을 씁니다.
- `kubernetes.io/service-account-token`은 오래 사는 ServiceAccount 자격 증명을 주는 레거시 방식입니다. v1.22 이후에는 `TokenRequest` API로 짧게 살고 자동으로 교체되는 토큰을 받는 방식이 권장됩니다.
- `kubernetes.io/basic-auth`, `kubernetes.io/ssh-auth`, `kubernetes.io/tls`는 편의를 위한 타입이라 `Opaque`로도 만들 수 있습니다. 다만 공개된 타입을 쓰면 다른 사람이 Secret의 목적을 알기 쉽고, 기대하는 키 이름에 대한 관례가 생깁니다.
- TLS Secret에는 `tls.key`와 `tls.crt` 키가 있어야 하지만, API 서버가 각 값을 실제로 검증하지는 않습니다.
- 부트스트랩 토큰 Secret은 보통 `kube-system` 네임스페이스에 `bootstrap-token-<token-id>` 형식의 이름으로 만들고, `token-id`(6자)와 `token-secret`(16자)이 필수입니다.

```bash
kubectl create secret generic empty-secret
kubectl get secret empty-secret
```

```text
NAME           TYPE     DATA   AGE
empty-secret   Opaque   0      2m6s
```

`DATA` 열은 Secret에 저장된 데이터 항목 수이고, `0`은 빈 Secret을 만들었다는 뜻입니다. TLS Secret은 `tls` 하위 명령으로 만들고, 공개 키 인증서는 PEM 인코딩이어야 하며 개인 키와 짝이 맞아야 합니다.

```bash
kubectl create secret tls my-tls-secret \
  --cert=path/to/cert/file \
  --key=path/to/key/file
```

## Secret 데이터와 크기 제한

Secret 설정 파일에는 `data`와 `stringData` 필드를 쓸 수 있고, 둘 다 선택 사항입니다. `data`의 모든 값은 base64로 인코딩한 문자열이어야 하고, base64 변환이 번거로우면 임의의 문자열을 받는 `stringData`를 씁니다. `stringData`의 키-값 쌍은 내부적으로 `data`에 합쳐지고, 같은 키가 양쪽에 있으면 `stringData` 값이 우선합니다. 키 규칙은 ConfigMap과 같습니다. 다만 `stringData`는 server-side apply와 잘 맞지 않습니다.

개별 Secret은 1MiB로 제한됩니다. 아주 큰 Secret이 API 서버와 kubelet의 메모리를 고갈시키지 않게 하려는 것인데, 작은 Secret을 많이 만들어도 메모리가 고갈될 수 있어서 resource quota로 네임스페이스의 Secret 개수를 제한할 수 있습니다.

## base64는 암호화가 아니다

base64는 값을 알아보기 어렵게 할 뿐 비밀로 만들지 않습니다. 공식 문서는 `docker-registry` 하위 명령으로 레지스트리 접근용 Secret을 만든 뒤 값을 디코딩해 보여 줍니다.

```bash
kubectl create secret docker-registry secret-tiger-docker \
  --docker-email=tiger@acme.example \
  --docker-username=tiger \
  --docker-password=pass1234 \
  --docker-server=my-registry.example:5000
```

```bash
kubectl get secret secret-tiger-docker -o jsonpath='{.data.*}' | base64 -d
```

```json
{
  "auths": {
    "my-registry.example:5000": {
      "username": "tiger",
      "password": "pass1234",
      "email": "tiger@acme.example",
      "auth": "dGlnZXI6cGFzczEyMzQ="
    }
  }
}
```

이 명령은 `kubernetes.io/dockerconfigjson` 타입의 Secret을 만듭니다. 디코딩한 결과에 비밀번호가 그대로 있고, `auth` 값도 base64로 인코딩되어 있을 뿐이라 이 Secret을 읽을 수 있는 사람은 누구나 레지스트리 접근 토큰을 알 수 있습니다. 공식 문서는 credential provider로 pull secret을 필요할 때 동적으로 안전하게 제공하는 방법을 권합니다.

실습 클러스터에서도 같은 결과가 나옵니다.

```text
$ kubectl create secret generic db-secret --from-literal=DB_PASSWORD='s3cr3t!'
secret/db-secret created
$ kubectl get secret db-secret -o jsonpath='{.data.DB_PASSWORD}'
czNjcjN0IQ==
$ kubectl get secret db-secret -o jsonpath='{.data.DB_PASSWORD}' | base64 -d
s3cr3t!
```

![base64는 암호화가 아니다 — 인코딩된 값이 그대로 etcd에 저장되고, 읽을 수 있으면 바로 되돌린다](images/10_base64-not-encryption.svg)

그림에서 봉투는 평문 비밀번호가 base64로 바뀌어 기본 설정에서는 암호화 없이 etcd에 저장되고, Secret을 읽을 권한이 있는 사람이 `base64 -d`로 다시 평문을 얻는 길입니다.

## 파드에서 Secret 쓰기

Secret도 ConfigMap처럼 볼륨으로 마운트하거나 환경 변수(`env[].valueFrom.secretKeyRef`)로 넘길 수 있고, 환경 변수 이름 제한도 같습니다. 볼륨의 Secret이 갱신되면 쿠버네티스가 이를 추적해 결과적 일관성(eventually-consistent) 방식으로 볼륨 데이터를 바꿉니다. kubelet의 캐시와 `configMapAndSecretChangeDetectionStrategy`(기본 `Watch`), 지연 계산, subPath 마운트는 갱신을 받지 못한다는 점도 ConfigMap과 같습니다.

Secret 쪽에만 있는 규칙은 아래와 같습니다.

- Secret 볼륨 소스는 참조한 오브젝트가 실제로 Secret 타입인지 검증하므로, Secret을 쓰는 파드보다 Secret을 먼저 만들어야 합니다.
- Secret을 가져올 수 없으면(없거나 API 서버와의 연결이 잠시 끊겨서) kubelet이 파드 실행을 주기적으로 재시도하고, 문제를 담은 Event를 남깁니다.
- Secret은 기본적으로 필수이고, 필수 Secret이 모두 준비되기 전에는 파드의 컨테이너가 하나도 시작하지 않습니다. optional로 표시한 Secret은 없으면 무시합니다. 필수 Secret은 있는데 참조한 키가 없으면 파드는 시작 중에 실패합니다.
- 프라이빗 저장소에서 이미지를 받으려면 파드 수준의 `imagePullSecrets`에 같은 네임스페이스의 Secret을 적고, kubelet이 그 정보로 이미지를 받습니다. ServiceAccount에 `imagePullSecrets`를 걸어 두면 그 ServiceAccount로 만든 파드에 자동으로 붙습니다.
- 정적 파드에서는 ConfigMap과 Secret을 쓸 수 없습니다.
- `immutable: true`도 ConfigMap과 같게 동작하고, 기존의 변경 가능한 Secret을 immutable로 바꿀 수도 있습니다. immutable Secret은 kubelet이 watch를 유지할 필요가 없습니다.

## etcd에 저장된 Secret의 위험

Secret은 기본적으로 API 서버의 저장소인 etcd에 암호화되지 않은 채 저장됩니다. 그래서 Secret에 닿는 길이 여럿 있습니다.

- API에 접근할 수 있는 사람은 누구나 Secret을 조회하거나 고칠 수 있고, etcd에 접근할 수 있는 사람도 마찬가지입니다.
- 네임스페이스에 파드를 만들 권한이 있으면 그 네임스페이스의 모든 Secret을 읽을 수 있습니다. Deployment를 만들 수 있는 것 같은 간접 권한도 포함됩니다.
- Secret에 대한 **list**나 **watch** 권한을 주면, 파드가 명시적으로 참조한 Secret뿐 아니라 그 네임스페이스의 모든 Secret 데이터를 읽을 수 있습니다.
- 노드에서 `privileged: true`로 실행되는 컨테이너는 그 노드에서 쓰이는 모든 Secret에 접근할 수 있습니다.

![Secret에 닿는 길과 대응 — 기본 설정의 etcd와 권한으로 열리는 길, 공식 문서의 네 가지 조치](images/11_secret-access-risk.svg)

공식 문서는 Secret을 안전하게 쓰려면 적어도 아래 조치를 하라고 안내합니다.

1. Secret에 대해 저장 시 암호화(Encryption at Rest)를 켭니다.
2. RBAC 규칙으로 Secret 접근을 최소 권한으로 설정합니다. `cluster-admin` 같은 넓은 역할은 관리 목적이 아니면 주지 않습니다.
3. Secret 접근을 특정 컨테이너로 제한합니다. 예는 아래 노드 절 끝에 있습니다.
4. 외부 Secret 저장소 제공자를 고려합니다.

마운트된 Secret에 대한 접근은 네임스페이스를 나눠 격리하는 것도 방법입니다. RBAC는 14편에서 다시 다룹니다.

## 노드에서 Secret을 다루는 방식

쿠버네티스는 ConfigMap과 비슷하게 동작하는 Secret에 몇 가지 보호를 더합니다.

- Secret은 그 노드의 파드가 필요로 할 때만 노드로 보내집니다.
- kubelet은 파드에 마운트할 Secret 데이터를 `tmpfs`에 복사해 두어, 기밀 데이터가 내구성 있는 저장소에 쓰이지 않게 합니다. Secret을 쓰는 파드가 지워지면 로컬 복사본도 지웁니다.
- 컨테이너는 기본적으로 기본 ServiceAccount와 그에 딸린 Secret에만 접근할 수 있습니다. 다른 Secret은 환경 변수나 볼륨으로 명시해야 합니다.
- 같은 노드에 여러 파드의 Secret이 있어도, 파드가 요청한 Secret만 그 파드의 컨테이너에 보일 수 있어서 다른 파드의 Secret에는 접근할 수 없습니다.

![노드에서의 Secret — 필요한 노드에만 보내고, tmpfs에 두고, 요청한 컨테이너에만 보인다](images/12_secret-on-node.svg)

"Secret 접근을 특정 컨테이너로 제한"하는 예도 공식 문서에 있습니다. HTTP 요청을 받고 복잡한 업무 로직을 처리한 뒤 HMAC으로 메시지에 서명하는 프로그램은, 로직이 복잡한 만큼 원격 파일 읽기 취약점이 있으면 개인 키가 공격자에게 드러날 수 있습니다. 이를 개인 키를 볼 수 없는 frontend 컨테이너와, 개인 키를 보고 frontend의 간단한 서명 요청(예를 들어 localhost 네트워킹)에만 응답하는 signer 컨테이너로 나누면, 공격자는 파일을 읽게 하는 것보다 어려운 일을 애플리케이션 서버에 시켜야 합니다.

오늘은 ConfigMap을 환경 변수와 볼륨으로 쓰는 방법과 갱신이 전파되는 차이, immutable, Secret 타입과 base64가 암호화가 아닌 이유, 그리고 etcd에 저장된 Secret의 위험과 대응에 대해 정리하였습니다. Secret이라는 이름 때문에 값이 보호되어 있다고 생각하기 쉬운데, 기본 설정에서는 base64로 인코딩되어 etcd에 저장될 뿐이라 저장 시 암호화와 RBAC를 함께 챙겨야 할 것 같습니다.

다음 글에서는 PV, PVC, 스토리지클래스로 다루는 퍼시스턴트 볼륨에 대해 정리하겠습니다.

참고 문서: [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/), [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
