---
title: "퍼시스턴트 볼륨: PV, PVC, 스토리지클래스"
tags: ["Kubernetes", "PersistentVolume", "PersistentVolumeClaim", "StorageClass", "스토리지"]
summary: "쿠버네티스 공식 문서를 따라 PV와 PVC가 프로비저닝, 바인딩, 사용, 반환을 거치는 생명주기와 접근 모드, 스토리지클래스와 volumeBindingMode를 정리합니다."
---

이전에 [컨피그맵과 시크릿: 설정 주입과 갱신 전파, 시크릿 보안](../k8s-configmap-secret/)에 대해 작성하였습니다. 이번 글에서는 쿠버네티스 공식 문서의 [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)와 [Storage Classes](https://kubernetes.io/docs/concepts/storage/storage-classes/) 페이지를 읽으며 파드와 별개의 생명주기를 가지는 저장소를 쿠버네티스가 어떻게 다루는지 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- PV, PVC, 스토리지클래스가 나눠 맡는 일
- 볼륨과 클레임의 생명주기: 프로비저닝(정적·동적), 바인딩, 사용, 반환
- 접근 모드와 클래스로 묶일 PV가 정해지는 규칙
- 스토리지클래스와 volumeBindingMode
- kind 클러스터에서 동적 프로비저닝 확인하기

## PV와 PVC는 제공하는 쪽과 쓰는 쪽을 나눈다

스토리지를 관리하는 일은 컴퓨트 인스턴스를 관리하는 일과 다른 문제입니다. PersistentVolume 서브시스템은 스토리지를 제공하는 방식과 사용하는 방식을 나눠 주는 API를 사용자와 관리자에게 제공하고, 이를 위해 PersistentVolume과 PersistentVolumeClaim이라는 두 API 리소스를 둡니다.

- PersistentVolume(PV): 관리자가 프로비저닝했거나 스토리지클래스로 동적으로 프로비저닝된, 클러스터 안의 스토리지 한 조각입니다. 노드가 클러스터 리소스인 것처럼 PV도 클러스터의 리소스입니다. 볼륨 플러그인이라는 점은 일반 볼륨과 같지만, PV를 쓰는 개별 파드와 상관없는 독립된 생명주기를 가집니다. NFS, iSCSI, 클라우드 공급자 전용 스토리지 같은 구현 세부를 이 오브젝트가 담습니다.
- PersistentVolumeClaim(PVC): 사용자의 스토리지 요청입니다. 파드가 노드 리소스를 소비하듯 PVC는 PV 리소스를 소비합니다. 파드가 CPU와 메모리를 일정량 요청하듯, PVC는 특정 크기와 접근 모드를 요청합니다.

사용자는 문제에 따라 성능 같은 속성이 다른 PV를 필요로 하는 경우가 많습니다. 관리자가 구현을 드러내지 않으면서 크기와 접근 모드 말고도 여러 면에서 다른 PV를 제공하기 위한 리소스가 스토리지클래스(StorageClass)입니다.

![PV와 PVC — 파드가 노드 리소스를 쓰듯 PVC는 PV 리소스를 쓴다](images/01_pv-pvc-roles.svg)

그림의 위쪽은 파드와 노드, 아래쪽은 PVC와 PV의 관계를 나란히 놓은 것입니다. 사용자는 PVC로 크기와 접근 모드만 요청하고, 그 요청을 채울 PV는 관리자가 미리 만들어 두거나 스토리지클래스를 통해 만들어집니다.

## 볼륨과 클레임의 생명주기

PV는 클러스터의 리소스이고, PVC는 그 리소스에 대한 요청이면서 리소스를 찾아가는 교환권(claim check) 역할도 합니다. PV와 PVC 사이는 아래 생명주기를 따릅니다.

![볼륨과 클레임의 생명주기 — 프로비저닝, 바인딩, 사용, 반환](images/02_lifecycle.svg)

1. 프로비저닝: PV가 정적으로 또는 동적으로 준비됩니다.
2. 바인딩: 컨트롤 플레인이 PVC에 맞는 PV를 찾아 묶습니다.
3. 사용: 파드가 PVC를 볼륨으로 마운트합니다.
4. 반환: 사용자가 PVC를 지우면 PV의 반환 정책(reclaim policy)에 따라 볼륨을 처리합니다.

### 프로비저닝: 정적과 동적

PV를 프로비저닝하는 방법은 정적, 동적 두 가지입니다.

- 정적: 클러스터 관리자가 PV를 여러 개 만들어 둡니다. 이 PV들은 실제 스토리지의 세부 정보를 담고 쿠버네티스 API에 존재하며, 클러스터 사용자가 소비할 수 있습니다.
- 동적: 관리자가 만든 정적 PV 중 사용자의 PVC에 맞는 것이 없으면, 클러스터가 그 PVC만을 위한 볼륨을 동적으로 프로비저닝하려고 시도할 수 있습니다. 이 동작은 스토리지클래스를 기반으로 하므로, PVC가 스토리지클래스를 요청해야 하고 관리자는 그 클래스를 미리 만들고 설정해 두어야 합니다.

![정적 프로비저닝과 동적 프로비저닝 — 미리 만들어 둔 PV에서 고르는가, PVC를 보고 PV를 만드는가](images/03_static-dynamic.svg)

그림에서 정적 방식은 관리자가 먼저 만들어 둔 PV 가운데 PVC에 맞는 것이 묶이고, 동적 방식은 PVC가 요청한 클래스를 보고 그때 PV가 만들어집니다. PV 개수와 크기는 예시입니다.

PVC가 클래스를 어떻게 요청하느냐에 따라 동적 프로비저닝이 일어나지 않을 수도 있는데, 그 규칙은 뒤의 "클래스로 묶일 PV가 정해진다"에서 봅니다.

### 바인딩

사용자는 일정 크기와 접근 모드를 지정한 PVC를 만듭니다. 동적 프로비저닝이라면 사용자는 이미 PVC를 만들어 둔 상태입니다. 컨트롤 플레인의 컨트롤 루프는 새 PVC를 watch하다가, 맞는 PV를 찾을 수 있으면 둘을 묶습니다.

- PVC를 위해 동적으로 프로비저닝된 PV라면, 컨트롤 루프는 항상 그 PV를 그 PVC에 묶습니다.
- 그렇지 않으면 사용자는 적어도 요청한 만큼은 받지만, 볼륨이 요청보다 클 수도 있습니다.
- 한번 묶이면 어떤 방식으로 묶였든 바인딩은 배타적입니다. PVC와 PV의 바인딩은 일대일이고, PV와 PVC를 양방향으로 잇는 ClaimRef로 표현됩니다.

맞는 볼륨이 없으면 PVC는 무기한 묶이지 않은 채로 남고, 맞는 볼륨이 생기면 그때 묶입니다. 예를 들어 50Gi PV가 많이 프로비저닝된 클러스터라도 100Gi를 요청하는 PVC와는 맞지 않고, 클러스터에 100Gi PV가 추가되어야 그 PVC가 묶일 수 있습니다.

![바인딩 — 100Gi PVC는 50Gi PV와 맞지 않아 기다리다가, 100Gi PV가 생기면 일대일로 묶인다](images/04_binding.svg)

그림의 봉투는 컨트롤 루프가 100Gi PVC에 맞는 PV를 찾지 못해 기다리다가, 100Gi PV가 추가된 뒤 그 PV와 ClaimRef로 묶는 흐름입니다.

### 사용

파드는 PVC를 볼륨처럼 사용합니다. 클러스터는 PVC를 살펴 묶인 볼륨을 찾고, 그 볼륨을 파드에 마운트합니다. 여러 접근 모드를 지원하는 볼륨이라면 파드에서 PVC를 볼륨으로 쓸 때 원하는 모드를 지정합니다.

PVC가 묶이고 나면, 묶인 PV는 사용자가 필요로 하는 동안 그 사용자의 것입니다. 사용자는 파드의 `volumes` 블록에 `persistentVolumeClaim` 항목을 넣어 PV에 접근합니다. 아래 파드가 쓰는 PVC `myclaim`의 매니페스트는 뒤의 "PV와 PVC 매니페스트"에서 봅니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: mypod
spec:
  containers:
    - name: myfrontend
      image: nginx
      volumeMounts:
      - mountPath: "/var/www/html"
        name: mypd
  volumes:
    - name: mypd
      persistentVolumeClaim:
        claimName: myclaim
```

PVC는 그것을 쓰는 파드와 같은 네임스페이스에 있어야 합니다. 클러스터는 파드의 네임스페이스에서 PVC를 찾아 그 PVC가 가리키는 PV를 가져오고, 볼륨을 호스트에 마운트한 뒤 파드 안으로 마운트합니다.

![PVC를 볼륨으로 쓰기 — 파드의 네임스페이스에서 PVC를 찾고, 묶인 PV를 호스트와 파드에 마운트한다](images/05_claim-as-volume.svg)

그림은 위 매니페스트의 `mypod`가 `myclaim`을 거쳐 묶인 PV를 `/var/www/html`에 마운트하는 순서입니다.

### 사용 중인 스토리지 오브젝트 보호

Storage Object in Use Protection 기능은 파드가 사용 중인 PVC와 PVC에 묶인 PV가 시스템에서 지워지지 않게 합니다. 지워지면 데이터가 사라질 수 있기 때문입니다. 여기서 PVC를 사용 중이라는 것은 그 PVC를 쓰는 파드 오브젝트가 존재한다는 뜻입니다.

- 사용자가 파드가 사용 중인 PVC를 지우면, PVC는 바로 지워지지 않고 어떤 파드도 그 PVC를 쓰지 않을 때까지 삭제가 미뤄집니다.
- 관리자가 PVC에 묶인 PV를 지우면, PV도 바로 지워지지 않고 PVC와의 바인딩이 풀릴 때까지 삭제가 미뤄집니다.

보호 중인 PVC는 상태가 `Terminating`이고 `Finalizers` 목록에 `kubernetes.io/pvc-protection`이 들어 있습니다.

```text
kubectl describe pvc hostpath
Name:          hostpath
Namespace:     default
StorageClass:  example-hostpath
Status:        Terminating
Volume:
Labels:        <none>
Annotations:   volume.beta.kubernetes.io/storage-class=example-hostpath
               volume.beta.kubernetes.io/storage-provisioner=example.com/hostpath
Finalizers:    [kubernetes.io/pvc-protection]
...
```

PV도 마찬가지로 상태가 `Terminating`이고 `Finalizers`에 `kubernetes.io/pv-protection`이 들어 있으면 보호 중입니다.

![사용 중인 PVC 보호 — 지워도 Terminating으로 남았다가, 파드가 사라진 뒤에 지워진다](images/06_in-use-protection.svg)

그림의 봉투는 파드가 쓰는 PVC를 지우는 요청이 파이널라이저 때문에 `Terminating`에서 멈췄다가, 파드가 사라진 뒤에야 PVC가 지워지는 흐름입니다.

### 반환: Retain, Delete, Recycle

사용자가 볼륨을 다 쓰면 API에서 PVC 오브젝트를 지워 리소스를 반환할 수 있습니다. PV의 반환 정책은 PVC가 놓아준 볼륨을 클러스터가 어떻게 처리할지 정합니다. 현재 볼륨은 Retain, Recycle, Delete 중 하나로 처리됩니다.

- Retain: 리소스를 수동으로 반환합니다. PVC가 지워져도 PV는 남아 있고 볼륨은 released 상태로 봅니다. 이전 사용자의 데이터가 남아 있어 아직 다른 PVC가 쓸 수는 없고, 관리자가 PV를 지우고(스토리지 자산은 남습니다) 자산의 데이터를 정리한 뒤 자산을 수동으로 지웁니다.
- Delete: 이 정책을 지원하는 볼륨 플러그인에서는 쿠버네티스의 PV 오브젝트와 외부 인프라의 스토리지 자산을 함께 지웁니다. 동적으로 프로비저닝된 볼륨은 스토리지클래스의 반환 정책을 물려받고, 그 기본값이 `Delete`입니다.
- Recycle: deprecated되었고, 대신 동적 프로비저닝을 쓰는 것이 권장됩니다. 볼륨 플러그인이 지원하면 볼륨에 기본적인 지우기(`rm -rf /thevolume/*`)를 하고 새 PVC가 쓸 수 있게 합니다. 현재 쿠버네티스 버전에서 recycling을 지원하는 볼륨 타입은 `nfs`와 `hostPath`뿐입니다.

![반환 정책 — PVC를 지운 뒤 PV와 스토리지 자산이 어떻게 되는가](images/07_reclaim-policy.svg)

`Delete` 정책인 PV에는 스토리지 백엔드에서 볼륨이 지워진 뒤에야 PV 오브젝트가 지워지도록 파이널라이저가 붙을 수 있습니다. 이 덕분에 PV와 PVC를 어떤 순서로 지우더라도 백엔드의 볼륨이 지워집니다.

### PV의 단계

PV는 아래 단계(phase) 가운데 하나에 있습니다. PV에 묶인 PVC 이름은 `kubectl describe persistentvolume <name>`으로 볼 수 있습니다.

- `Available`: 아직 PVC에 묶이지 않은 자유로운 리소스
- `Bound`: PVC에 묶인 볼륨
- `Released`: PVC는 지워졌지만 클러스터가 아직 스토리지 리소스를 반환하지 않은 상태
- `Failed`: 자동 반환에 실패한 볼륨

![PV의 단계 — Available에서 Bound, Released를 거쳐 반환 정책에 따라 갈린다](images/08_pv-phase.svg)

그림의 봉투는 `Available`인 PV가 PVC에 묶여 `Bound`가 되고, PVC가 지워져 `Released`가 되는 길입니다. 그 뒤는 반환 정책에 따라 PV가 지워지거나 관리자의 수동 정리를 기다리고, 자동 반환에 실패하면 `Failed`가 됩니다.

## PV와 PVC 매니페스트

PV와 PVC는 각각 볼륨과 클레임의 명세(spec)와 상태(status)를 가지고, 이름은 유효한 DNS 서브도메인 이름이어야 합니다. PV 예시는 아래와 같습니다.

```yaml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: pv0003
spec:
  capacity:
    storage: 5Gi
  volumeMode: Filesystem
  accessModes:
    - ReadWriteOnce
  persistentVolumeReclaimPolicy: Recycle
  storageClassName: slow
  mountOptions:
    - hard
    - nfsvers=4.1
  nfs:
    path: /tmp
    server: 172.17.0.2
```

이 PV는 NFS 타입이라 클러스터에 도우미 프로그램 /sbin/mount.nfs가 필요합니다. 주요 필드는 아래와 같습니다.

- `capacity`: PV의 저장 용량입니다. 현재 설정하거나 요청할 수 있는 리소스는 스토리지 크기뿐입니다.
- `volumeMode`: `Filesystem`과 `Block` 두 가지이고, 생략하면 `Filesystem`입니다. `Block`은 파일시스템 없는 raw 블록 디바이스로 전달됩니다.
- `storageClassName`: PV의 클래스입니다. 특정 클래스의 PV는 그 클래스를 요청한 PVC에만 묶이고, `storageClassName`이 없는 PV는 특정 클래스를 요청하지 않은 PVC에만 묶입니다.
- `persistentVolumeReclaimPolicy`: 앞에서 본 반환 정책입니다.
- `nodeAffinity`: 이 볼륨에 접근할 수 있는 노드를 제한합니다. 이 PV를 쓰는 파드는 노드 어피니티로 선택된 노드에만 스케줄링됩니다. `local` 볼륨은 명시해야 합니다.

PVC 예시는 아래와 같습니다.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: myclaim
spec:
  accessModes:
    - ReadWriteOnce
  volumeMode: Filesystem
  resources:
    requests:
      storage: 8Gi
  storageClassName: slow
  selector:
    matchLabels:
      release: "stable"
    matchExpressions:
      - {key: environment, operator: In, values: [dev]}
```

PVC는 접근 모드와 볼륨 모드를 PV와 같은 규칙으로 요청하고, 파드처럼 리소스 양을 요청합니다. 여기서 요청하는 리소스는 스토리지입니다. `volumeName`으로 특정 PV를 지정할 수도 있습니다.

`selector`를 쓰면 레이블이 맞는 볼륨만 PVC에 묶이고, `matchLabels`와 `matchExpressions`의 조건은 모두 AND로 묶입니다. 비어 있지 않은 `selector`가 있는 PVC에는 현재 PV를 동적으로 프로비저닝할 수 없습니다.

### 접근 모드

PV는 리소스 제공자가 지원하는 방식으로 호스트에 마운트됩니다. 제공자마다 가능한 기능이 다르므로, 각 PV의 접근 모드는 그 볼륨이 지원하는 모드로 설정됩니다. 예를 들어 NFS는 여러 클라이언트의 읽기·쓰기를 지원하지만, 특정 NFS PV는 서버에서 읽기 전용으로 export되어 있을 수 있습니다.

| 접근 모드 | CLI 약어 | 의미 |
|---|---|---|
| ReadWriteOnce | RWO | 한 노드에서 읽기·쓰기로 마운트합니다. 같은 노드에서 도는 파드라면 여럿이 접근할 수 있습니다 |
| ReadOnlyMany | ROX | 여러 노드에서 읽기 전용으로 마운트합니다 |
| ReadWriteMany | RWX | 여러 노드에서 읽기·쓰기로 마운트합니다 |
| ReadWriteOncePod | RWOP | 한 파드에서만 읽기·쓰기로 마운트합니다. 클러스터 전체에서 한 파드만 PVC를 읽고 쓰게 할 때 씁니다 |

![접근 모드 — 몇 개의 노드, 몇 개의 파드가 볼륨을 마운트할 수 있는가](images/09_access-modes.svg)

그림은 네 모드에서 볼륨을 마운트할 수 있는 범위를 노드와 파드로 나타낸 것이고, 노드와 파드 수는 예시입니다. 접근 모드를 쓸 때 주의할 점은 아래와 같습니다.

- `ReadWriteOncePod`는 CSI 볼륨과 쿠버네티스 1.22 이상에서만 지원합니다.
- 쿠버네티스는 접근 모드로 PVC와 PV를 매칭하고, 경우에 따라 PV를 마운트할 수 있는 곳도 제한합니다. 하지만 마운트된 뒤의 쓰기 보호는 강제하지 않습니다. ReadOnlyMany로 만든 PV라도 읽기 전용이라는 보장은 없고, ReadWriteOncePod만 실제로 한 파드에만 마운트되도록 제약합니다.
- 볼륨이 여러 모드를 지원하더라도 한 번에 하나의 접근 모드로만 마운트할 수 있습니다.
- PV 바인딩은 배타적이고 PVC는 네임스페이스 오브젝트이므로, "Many" 모드(`ROX`, `RWX`)로 PVC를 마운트하는 것도 한 네임스페이스 안에서만 가능합니다.

### 클래스로 묶일 PV가 정해진다

PVC는 `storageClassName`에 스토리지클래스 이름을 적어 특정 클래스를 요청하고, PVC와 같은 `storageClassName`을 가진 PV만 그 PVC에 묶일 수 있습니다. 클래스를 꼭 요청할 필요는 없는데, 값을 `""`로 둔 것과 아예 적지 않은 것은 다르게 처리됩니다.

- `""`로 둔 PVC: 클래스가 없는 PV를 요청한 것으로 해석되어, 클래스가 없는 PV에만 묶입니다. 스스로 동적 프로비저닝을 끈 것과 같습니다.
- 적지 않은 PVC, `DefaultStorageClass` 어드미션 플러그인이 켜져 있을 때: 관리자가 지정한 기본 스토리지클래스의 PV에만 묶입니다. 기본 클래스는 스토리지클래스에 `storageclass.kubernetes.io/is-default-class` 어노테이션을 `true`로 달아 지정합니다. 기본 클래스를 지정하지 않았다면 플러그인이 꺼진 것처럼 동작합니다.
- 적지 않은 PVC, 플러그인이 꺼져 있을 때: 기본 스토리지클래스라는 개념이 없습니다. 나중에 기본 스토리지클래스가 생기면 이 PVC는 그 클래스로 업데이트될 수 있습니다.

스토리지클래스 기반 동적 프로비저닝을 쓰려면 관리자가 API 서버에서 `DefaultStorageClass` 어드미션 컨트롤러를 켜야 합니다. 예를 들어 API 서버의 `--enable-admission-plugins` 플래그에 쉼표로 나열하는 값 목록에 `DefaultStorageClass`가 들어 있게 하면 됩니다.

![storageClassName에 따라 묶일 수 있는 PV — 이름, 빈 문자열, 적지 않음](images/10_storageclass-name.svg)

## 스토리지클래스

스토리지클래스는 관리자가 제공하는 스토리지의 클래스를 설명하는 방법입니다. 클래스는 서비스 품질 수준이나 백업 정책 등에 대응될 수 있고, 쿠버네티스 자체는 클래스가 무엇을 나타내는지 정하지 않습니다.

스토리지클래스에는 `provisioner`, `parameters`, `reclaimPolicy` 필드가 있고, PVC를 채우기 위해 그 클래스의 PV를 동적으로 프로비저닝할 때 쓰입니다. 이름은 사용자가 클래스를 요청하는 수단입니다. 아래는 Storage Classes 페이지의 스토리지클래스 예시입니다.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: low-latency
  annotations:
    storageclass.kubernetes.io/is-default-class: "false"
provisioner: csi-driver.example-vendor.example
reclaimPolicy: Retain # default value is Delete
allowVolumeExpansion: true
mountOptions:
  - discard # this might enable UNMAP / TRIM at the block storage layer
volumeBindingMode: WaitForFirstConsumer
parameters:
  guaranteedReadWriteLatency: "true" # provider-specific
```

이 클래스 `low-latency`는 기본 클래스가 아니고(`is-default-class: "false"`), 아래 필드를 모두 씁니다. `volumeBindingMode`는 이 절 끝에서 따로 봅니다.

- `provisioner`: PV를 프로비저닝할 때 어떤 볼륨 플러그인을 쓸지 정하는 필수 필드입니다. 쿠버네티스와 함께 배포되는 `kubernetes.io` 접두어의 내부 프로비저너 말고도, 쿠버네티스가 정의한 명세를 따르는 독립 프로그램인 외부 프로비저너를 쓸 수 있습니다. 예를 들어 NFS는 내부 프로비저너가 없어 외부 프로비저너를 씁니다.
- `reclaimPolicy`: 이 클래스로 동적으로 만든 PV가 받을 반환 정책으로, `Delete`나 `Retain`입니다. 지정하지 않으면 `Delete`입니다. 수동으로 만들어 스토리지클래스로 관리하는 PV는 만들 때 지정한 반환 정책을 그대로 가집니다.
- `parameters`: 클래스에 속한 볼륨을 설명하는 값입니다. `provisioner`에 따라 받는 파라미터가 다르고, 생략하면 기본값이 쓰입니다.
- `allowVolumeExpansion`: `true`이면 PVC 오브젝트를 고쳐 더 큰 크기를 요청하는 방식으로 볼륨을 키울 수 있습니다. 새 PV가 만들어지는 것이 아니라 기존 볼륨의 크기가 바뀌고, 줄이는 것은 지원하지 않습니다.
- `mountOptions`: 이 클래스로 동적으로 만든 PV가 받을 마운트 옵션입니다. 검증되지 않으므로 잘못된 옵션이면 마운트가 실패합니다.

![스토리지클래스 — PVC가 클래스 이름으로 요청하면 프로비저너가 클래스의 값으로 PV를 만든다](images/11_storageclass-fields.svg)

그림처럼 PVC는 클래스 이름만 적고, 어떤 플러그인으로 어떤 반환 정책과 마운트 옵션을 가진 PV를 만들지는 스토리지클래스가 정합니다.

스토리지클래스 하나를 클러스터의 기본값으로 표시할 수 있고, `storageClassName`을 지정하지 않은 PVC에는 기본 스토리지클래스가 쓰입니다. 기본값이 둘 이상이면 가장 최근에 만든 기본 클래스를 쓰지만, 기본값은 하나만 두는 것이 좋습니다. 여러 개를 허용하는 것은 매끄러운 마이그레이션을 위해서입니다.

### volumeBindingMode

`volumeBindingMode` 필드는 볼륨 바인딩과 동적 프로비저닝이 언제 일어날지 정합니다. 지정하지 않으면 `Immediate`입니다.

- `Immediate`: PVC가 만들어지면 곧바로 볼륨 바인딩과 동적 프로비저닝이 일어납니다. 토폴로지 제약이 있어 클러스터의 모든 노드에서 접근할 수는 없는 스토리지 백엔드라면, 파드의 스케줄링 요구사항을 모른 채 PV가 묶이거나 프로비저닝됩니다. 그 결과 파드를 스케줄링할 수 없게 될 수 있습니다.
- `WaitForFirstConsumer`: PVC를 쓰는 파드가 만들어질 때까지 PV의 바인딩과 프로비저닝을 미룹니다. PV는 파드의 스케줄링 제약이 정한 토폴로지에 맞게 선택되거나 프로비저닝됩니다. 이 제약에는 리소스 요구사항, 노드 셀렉터, 파드 어피니티와 안티 어피니티, 테인트와 톨러레이션 등이 들어갑니다.

![volumeBindingMode — Immediate는 PVC를 만들자마자, WaitForFirstConsumer는 파드의 노드가 정해진 뒤에 PV를 만든다](images/12_binding-mode.svg)

그림 위쪽은 `Immediate`에서 파드와 상관없이 PV가 먼저 한 토폴로지에 만들어져 파드가 갈 곳이 없어지는 경우이고, 아래쪽은 `WaitForFirstConsumer`에서 파드의 노드가 정해진 뒤 그 토폴로지에 PV가 만들어지는 경우입니다. 영역 이름과 노드 수는 예시입니다.

`WaitForFirstConsumer`는 해당 CSI 드라이버가 지원하는 CSI 볼륨과 `local` 볼륨에서 쓸 수 있습니다. `local` 볼륨은 동적 프로비저닝을 지원하지 않지만, 바인딩을 미뤄 스케줄러가 파드의 스케줄링 제약을 모두 고려해 PV를 고르도록 이 모드의 스토리지클래스를 만들어 둡니다.

`WaitForFirstConsumer`를 쓸 때는 파드 spec에서 `nodeName`으로 노드를 지정하면 안 됩니다. `nodeName`을 쓰면 스케줄러를 건너뛰어 PVC가 `pending` 상태에 머물기 때문입니다. 대신 `kubernetes.io/hostname` 노드 셀렉터를 씁니다. 노드 셀렉터, 어피니티, 테인트 같은 스케줄링 제약 자체는 7편 스케줄링 글에서 다룹니다.

## kind 클러스터에서 확인하기

kind로 만든 클러스터(Kubernetes v1.37.0)에는 rancher.io/local-path 프로비저너와 기본 스토리지클래스 `standard`가 함께 설치됩니다. 이 프로비저너의 디스크는 노드 안의 디렉터리입니다.

```text
$ kubectl get storageclass
NAME                 PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE      ALLOWVOLUMEEXPANSION   AGE
standard (default)   rancher.io/local-path   Delete          WaitForFirstConsumer   false                  2d
```

앞에서 본 필드가 그대로 보입니다. 기본 클래스이고, 반환 정책은 `Delete`, 바인딩 모드는 `WaitForFirstConsumer`입니다. 이 상태에서 `storageClassName`을 적지 않은 1Gi PVC를 만들어 봅니다.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```

```text
$ kubectl apply -f pvc.yaml
persistentvolumeclaim/data created

$ kubectl get pvc data
NAME   STATUS    VOLUME   CAPACITY   ACCESS MODES   STORAGECLASS   VOLUMEATTRIBUTESCLASS   AGE
data   Pending                                      standard       <unset>                 5s

$ kubectl describe pvc data | tail -3
  Type    Reason                Age   From                         Message
  ----    ------                ----  ----                         -------
  Normal  WaitForFirstConsumer  8s    persistentvolume-controller  waiting for first consumer to be created before binding
```

STORAGECLASS에 기본 클래스 `standard`가 채워졌고, 아직 이 PVC를 쓰는 파드가 없어서 `Pending`입니다. 이벤트에서 볼 수 있듯 오류가 아니라 첫 소비자를 기다리는 상태입니다. 이어서 PVC `data`를 `/data`에 마운트하는 파드 `writer`를 만듭니다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: writer
spec:
  containers:
  - name: writer
    image: busybox:1.38
    command: ["sh", "-c"]
    args:
    - echo "saved at $(date +%T) by $(hostname)" >> /data/log.txt; sleep 3600
    volumeMounts:
    - name: data
      mountPath: /data
  volumes:
  - name: data
    persistentVolumeClaim:
      claimName: data
```

```text
$ kubectl apply -f writer.yaml && kubectl wait --for=condition=Ready pod/writer --timeout=90s
pod/writer created
pod/writer condition met

$ kubectl get pvc data
NAME   STATUS   VOLUME                                     CAPACITY   ACCESS MODES   STORAGECLASS   VOLUMEATTRIBUTESCLASS   AGE
data   Bound    pvc-3f1c2a9e-8b7d-4c1e-9a0f-2d6e5b4c3a21   1Gi        RWO            standard       <unset>                 1m

$ kubectl get pv
NAME                                       CAPACITY   ACCESS MODES   RECLAIM POLICY   STATUS   CLAIM          STORAGECLASS   VOLUMEATTRIBUTESCLASS   REASON   AGE
pvc-3f1c2a9e-8b7d-4c1e-9a0f-2d6e5b4c3a21   1Gi        RWO            Delete           Bound    default/data   standard       <unset>                          30s
```

파드가 노드에 배정되자 프로비저너가 그 노드에 디렉터리를 만들고, 그 디렉터리를 가리키는 PV를 만들었습니다. PV 이름은 `pvc-<PVC의 UID>` 꼴이고, 반환 정책 `Delete`는 스토리지클래스에서 물려받은 값입니다. local-path PV에는 그 노드를 가리키는 `nodeAffinity`가 붙어서, 이 PV를 쓰는 파드는 같은 노드에만 스케줄링됩니다.

![kind에서 본 동적 프로비저닝 — PVC는 파드가 생길 때까지 Pending이고, 파드의 노드가 정해진 뒤 PV가 만들어진다](images/13_kind-lab.svg)

그림은 지금까지의 출력을 순서대로 이은 것입니다. 앞에서 본 `WaitForFirstConsumer`의 흐름 그대로, 파드가 노드에 배정된 다음에야 PV가 만들어지고 PVC가 `Bound`가 됩니다.

파드를 지웠다가 다시 만들고, PVC를 지우면 아래와 같습니다.

```text
$ kubectl delete pod writer
pod "writer" deleted from default namespace

$ kubectl apply -f writer.yaml && kubectl wait --for=condition=Ready pod/writer --timeout=90s
pod/writer created
pod/writer condition met

$ kubectl exec writer -- cat /data/log.txt
saved at 10:21:04 by writer
saved at 10:23:47 by writer

$ kubectl delete pod writer && kubectl delete pvc data
pod "writer" deleted from default namespace
persistentvolumeclaim "data" deleted from default namespace

$ sleep 10 && kubectl get pv
No resources found
```

- 파드를 지워도 PVC와 PV는 남아 있어서, 다시 만든 파드가 앞에서 쓴 줄 뒤에 새 줄을 이어 씁니다.
- PVC를 지우기 전에 파드를 먼저 지웠습니다. 파드가 PVC를 쓰는 동안에는 사용 중 보호 때문에 PVC가 바로 지워지지 않습니다.
- 반환 정책이 `Delete`라서 PVC를 지우자 PV도 지워졌고, 프로비저너가 노드의 디렉터리까지 지웁니다. 데이터를 남기려면 PV의 반환 정책을 `Retain`으로 바꿔 둡니다.

오늘은 PV와 PVC가 프로비저닝, 바인딩, 사용, 반환을 거치는 생명주기와 접근 모드, 스토리지클래스와 volumeBindingMode에 대해 정리하였습니다. PVC가 `Pending`에 머물러 있을 때 맞는 PV가 없어서인지, `WaitForFirstConsumer`라서 파드를 기다리는 것인지 구분할 수 있으면 원인을 빨리 찾을 수 있을 것 같습니다.

다음 글에서는 liveness, readiness, startup 프로브에 대해 정리하겠습니다.

참고 문서: [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/), [Storage Classes](https://kubernetes.io/docs/concepts/storage/storage-classes/)

이 글은 쿠버네티스 공식 문서(CC BY 4.0)를 바탕으로 정리했습니다.
