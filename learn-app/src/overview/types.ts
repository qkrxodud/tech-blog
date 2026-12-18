// 전체 지도 데이터 계약. 레슨(Lesson)과는 별개다. 데이터 파일은 이 타입만 import 한다.
// 좌표계: 지도는 1600 x 1000 캔버스다. 노드의 x, y는 중심 좌표이고, 영역은 왼쪽 위 좌표다.
import type { NodeKind } from '../lessons/types'

export type ZoneId = 'dev' | 'edge' | 'cluster' | 'stream'

export interface OverviewZone {
  id: ZoneId
  label: string
  x: number
  y: number
  w: number
  h: number
}

export interface OverviewNode {
  id: string
  label: string
  kind: NodeKind
  zone: ZoneId
  x: number
  y: number
  w?: number
  sublabel?: string
  /** 상세 패널의 한 줄 설명 */
  summary: string
  /** 관련 레슨 id. 앞쪽일수록 대표 레슨이다. */
  lessons: string[]
}

export interface OverviewEdge {
  id: string
  from: string
  to: string
  label?: string
  dashed?: boolean
}

export interface OverviewHop {
  /** from과 to가 같으면 그 노드에서 일어나는 처리(제자리 펄스)다 */
  from: string
  to: string
  label: string
  description: string
}

export interface OverviewFlow {
  id: string
  title: string
  /** 흐름 고르기 버튼에 쓰는 짧은 이름 (없으면 title) */
  short?: string
  description: string
  hops: OverviewHop[]
}

export interface Overview {
  width: number
  height: number
  zones: OverviewZone[]
  nodes: OverviewNode[]
  edges: OverviewEdge[]
  flows: OverviewFlow[]
}
