// 레슨 데이터 계약. 레슨 파일은 이 타입만 import 하고, 화면 코드는 이 타입만 읽는다.
// 좌표계: 다이어그램은 1000 x 600 캔버스다. 노드의 x, y는 노드 중심 좌표다.

// 'lab'은 쿠버네티스 실습. 나머지 실습 트랙은 '<기술>-lab'이다.
// 블로그 연재마다 카테고리가 다르다(series/<연재>/course.ts). 실습 트랙은 '<기술>-lab' 또는 'lab'이다.
export type Category = string

export type NodeKind =
  // 공통
  | 'client' // CLI, 사용자, 외부 요청자
  | 'host' // 도커 호스트, 서버
  | 'file' // Dockerfile, compose.yaml 같은 파일
  // 도커
  | 'daemon'
  | 'image'
  | 'container'
  | 'volume'
  | 'network'
  | 'registry'
  // 카프카
  | 'producer'
  | 'broker'
  | 'topic'
  | 'partition'
  | 'consumer'
  | 'group'
  | 'controller' // 카프카 KRaft 컨트롤러, k8s 컨트롤러 매니저
  // 쿠버네티스
  | 'apiserver' // kube-apiserver
  | 'etcd'
  | 'scheduler'
  | 'node' // 워커 노드 (영역으로 쓰려면 h를 크게)
  | 'kubelet'
  | 'pod'
  | 'workload' // Deployment, ReplicaSet, StatefulSet, HPA 같은 오브젝트
  | 'service'
  | 'ingress'
  | 'config' // ConfigMap, Secret
  | 'storage' // PV, PVC, StorageClass
  // Nginx
  | 'proxy' // nginx 마스터/워커, 리버스 프록시, 로드밸런서
  | 'cache' // 프록시 캐시, 브라우저 캐시
  // CI/CD
  | 'git' // Git 저장소, 매니페스트 저장소
  | 'pipeline' // CI 러너, 잡, 스테이지
  | 'repository' // Nexus 같은 아티팩트 저장소 (hosted/proxy/group), Helm 차트 저장소
  // 실습
  | 'monitor' // Prometheus, Grafana, metrics-server 같은 수집·조회 도구
  // JVM·GC (블로그 GC 챌린지 연재)
  | 'thread' // 애플리케이션 스레드, mutator
  | 'gc' // GC 스레드, 컬렉터
  | 'memory' // 힙, 세대, Metaspace 같은 메모리 영역
  | 'region' // Eden·Survivor·Old·G1 region·TLAB 같은 작은 영역
  | 'cpu' // CPU, 실행 엔진, JIT
  | 'code' // 클래스, 바이트코드, 클래스로더
  | 'os' // 운영체제, 커널, 페이지 테이블
  // 스프링·JPA·웹·검색 (블로그 연재)
  | 'browser' // 웹 브라우저, HTTP 클라이언트
  | 'app' // 애플리케이션 서버 코드: 컨트롤러, 서비스, 서블릿, 어댑터
  | 'bean' // 스프링 컨테이너가 관리하는 빈, 설정 클래스
  | 'db' // 관계형 DB, H2, 테이블
  | 'entity' // 엔티티, 영속성 컨텍스트, 1차 캐시, 프록시
  | 'index' // Elasticsearch 인덱스·샤드·역색인, 도큐먼트

export type NodeStatus =
  | 'idle'
  | 'active' // 지금 일하는 중 (강조)
  | 'running'
  | 'stopped'
  | 'removed' // 흐리게, 점선 테두리
  | 'error' // 장애
  | 'leader'
  | 'follower'
  | 'hidden' // 그리지 않는다

export type ItemTone = 'default' | 'new' | 'cached' | 'committed' | 'expired' | 'warn'

/** 노드 안에 쌓이는 칩. 이미지 레이어, 파티션의 메시지(오프셋), 볼륨의 파일 등. */
export interface NodeItem {
  id: string
  label: string
  tone?: ItemTone
}

export interface DiagramNode {
  id: string
  label: string
  kind: NodeKind
  x: number
  y: number
  /** 기본 크기 대신 쓸 너비/높이 (캔버스 단위). 칩을 많이 담는 노드에 쓴다. */
  w?: number
  h?: number
  /** 노드 아래 작은 보조 텍스트 (예: "nginx:1.27", "port 80") */
  sublabel?: string
  /** 처음 상태. 생략하면 idle. */
  status?: NodeStatus
  items?: NodeItem[]
}

export interface DiagramEdge {
  id: string
  from: string
  to: string
  label?: string
  /** 점선: 논리적 연결, 실선: 실제 연결 */
  dashed?: boolean
  hidden?: boolean
}

/** 노드 상태 패치. 지정한 필드만 덮어쓴다. items는 통째로 교체한다. */
export interface NodePatch {
  label?: string
  sublabel?: string
  status?: NodeStatus
  items?: NodeItem[]
}

export interface EdgePatch {
  hidden?: boolean
  dashed?: boolean
  label?: string
}

export type EventKind =
  | 'command' // 사용자 명령
  | 'request'
  | 'response'
  | 'data' // 데이터/레이어/파일 이동
  | 'message' // 카프카 메시지
  | 'ack'
  | 'replicate'
  | 'control' // 상태 변화, 조정 신호 (리밸런스, 리더 선출)
  | 'error'

/**
 * 이벤트 하나 = 애니메이션 한 박자 = 이벤트 흐름 표의 한 행.
 * from과 to가 다르면 패킷이 from에서 to로 이동한다. 같으면 그 노드에서 제자리 펄스.
 * 패킷이 도착하는 순간 apply가 적용된다.
 */
export interface FlowEvent {
  id: string
  /** 표에 보이는 시간 문자열. 예: "0.00s", "T+120ms", "D+7" */
  time: string
  from: string
  to: string
  kind: EventKind
  /** 패킷 위에 붙는 짧은 라벨 (예: "msg#3", "layer 2") */
  label: string
  /** 표의 설명 열 (한 문장) */
  description: string
  apply?: {
    nodes?: Record<string, NodePatch>
    edges?: Record<string, EdgePatch>
  }
}

/** 실습 명령 하나. 사용자가 자기 터미널에 그대로 붙여 넣어 실행한다. */
export interface LabCommand {
  /** 셸 명령. 여러 줄이면 그대로 여러 줄로 보여 준다. 프롬프트 기호($)는 넣지 않는다. */
  cmd: string
  /** 이 명령이 무엇을 하는지 한 줄 (선택) */
  note?: string
  /** 예상 출력 예시 (선택). 이름 해시·시간처럼 매번 다른 값은 그대로 두되 실제 형식과 같아야 한다. */
  output?: string
}

/** 실습에서 만들어 둘 파일. 명령보다 먼저 보여 준다. */
export interface LabFile {
  /** 실습 폴더 기준 경로. 예: "pod.yaml", "chart/values.yaml" */
  path: string
  lang?: 'yaml' | 'bash' | 'dockerfile' | 'json' | 'text'
  content: string
}

/** 단계의 실습 카드. 이 단계의 다이어그램이 보여 주는 일을 내 PC에서 직접 일으키는 명령이다. */
export interface StepLab {
  files?: LabFile[]
  commands: LabCommand[]
  /** 잘 됐는지 확인하는 방법 한 줄 (선택). 예: "STATUS가 Running이면 성공" */
  check?: string
}

export interface Step {
  id: string
  title: string
  /** STEP DETAILS 패널 본문. 문단 배열. */
  detail: string[]
  /** 이 단계에서 직접 쳐 볼 명령이나 설정 (선택) */
  code?: string
  /** 짚어 둘 한 줄 (선택). "주의", "핵심" 같은 강조 박스로 그린다. */
  note?: string
  /** 실습 카드 (선택). lab 카테고리 레슨에서 쓴다. 있으면 code 대신 이것을 그린다. */
  lab?: StepLab
  /** 흐름도 옆 코드 패널에 띄울 코드 (선택). lesson.sources의 id, 강조할 줄 범위(1부터, 양끝 포함),
   *  패널 머리에 보일 "왜 이 줄인가" 한 문장(설명에서 가져온다) */
  source?: { id: string; lines?: [number, number][]; caption?: string }
  /** 단계가 시작될 때 먼저 적용되는 패치 (애니메이션 없이) */
  enter?: {
    nodes?: Record<string, NodePatch>
    edges?: Record<string, EdgePatch>
  }
  events: FlowEvent[]
}

/**
 * 재생 전에 보여 주는 소개 화면(LESSON INTRO). 이 개념이 왜 만들어졌는지부터 말한다.
 * problem: 이것이 없을 때 겪는 문제 (한두 문장)
 * why: 그래서 이것이 어떻게 문제를 푸는지 (문단 1–3개)
 * goals: 이 레슨의 애니메이션에서 보게 될 것 (3–5개, 짧게)
 */
export interface LessonIntro {
  problem: string
  why: string[]
  goals: string[]
}

export interface LessonSummary {
  points: string[]
  commands?: string[]
}

/** 실습 레슨의 준비와 정리 (lab 카테고리) */
export interface LessonLab {
  /** 시작 전에 갖춰야 할 것. 예: "Docker Desktop 4.x에서 Kubernetes 켜기", "이전 장의 web Deployment" */
  prerequisites: string[]
  /** 이 장에서 만든 것을 지우는 명령 (선택) */
  cleanup?: string[]
}

/** 흐름도 옆에 띄우는 코드 한 덩어리. 글(content/<id>/index.md)의 코드 블록을 그대로 옮긴다. */
export interface CodeSource {
  id: string
  /** 패널 머리에 보이는 이름. 예: "Payment 엔티티 (출발 구조)" */
  title: string
  lang?: string
  code: string
}

export interface Lesson {
  id: string // 예: "docker-image-container"
  category: Category
  order: number // 카테고리 안 순서. 0은 카테고리 소개 레슨("왜 도커인가" 등)
  title: string
  /** 목차와 헤더에 쓰는 한 줄 설명 */
  subtitle: string
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  intro: LessonIntro
  steps: Step[]
  summary: LessonSummary
  /** 요약 화면에 "더 깊이 보기"로 보여 줄 관련 레슨 id (선택). 흐름 상세 레슨이 개별 주제 레슨을 가리킬 때 쓴다. */
  related?: string[]
  /** 흐름 상세 레슨이 전체 지도의 어느 흐름을 펼친 것인지 (선택). overview 흐름 id. */
  overviewFlow?: string
  /** 목차 안 소제목 (선택). 같은 카테고리에서 section이 같은 레슨끼리 묶어 보여 준다. 예: "Part1. 핵심 오브젝트" */
  section?: string
  /** 실습 준비·정리 (실습 카테고리에서 필수) */
  lab?: LessonLab
  /** 단계별 코드 패널에 쓰는 코드 (선택). 있으면 흐름도 옆에 코드 패널이 생긴다. */
  sources?: CodeSource[]
}

/** 연재 하나의 학습 앱 설정 (series/<연재>/course.ts) */
export interface Course {
  key: string
  /** 사이드바 맨 위 이름과 탭 제목 끝 */
  brand: string
  /** 이름 옆 한 줄 설명 */
  desc: string
  categories: { id: Category; label: string }[]
  /** 전체 지도(#/overview)가 있는 앱인지. 블로그 연재 앱은 없다. */
  overview?: boolean
}

/** 목차와 라우팅에 쓰는 레슨 메타데이터. 빌드 시점에 추출해 처음부터 들고 있고, 본문은 레슨별 청크로 따로 불러온다. */
export type LessonMeta = Pick<Lesson, 'id' | 'category' | 'order' | 'title' | 'subtitle' | 'overviewFlow' | 'section'>
