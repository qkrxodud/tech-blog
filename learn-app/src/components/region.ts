import type { DiagramNode } from '../lessons/types'

/** 다른 노드를 둘러싸는 큰 영역(호스트, 네트워크, 컨슈머 그룹, 워커 노드)인지 */
export function isRegion(n: DiagramNode): boolean {
  return (n.kind === 'host' || n.kind === 'network' || n.kind === 'group' || n.kind === 'node') && (n.h ?? 0) >= 160
}

/**
 * 선과 패킷이 닿는 점. 보통 노드는 중심이고(노드가 선 끝을 덮는다),
 * 영역은 속이 비어 있어 중심까지 가면 허공에서 끝나 보이므로 상대 쪽을 향한 테두리 점을 쓴다.
 */
export function anchor(n: DiagramNode, toward: { x: number; y: number }): { x: number; y: number } {
  if (!isRegion(n)) return { x: n.x, y: n.y }
  const hw = (n.w ?? 160) / 2
  const hh = (n.h ?? 0) / 2
  const dx = toward.x - n.x
  const dy = toward.y - n.y
  // 상대가 영역 안에 있으면 테두리까지 갈 필요가 없다
  if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) return { x: toward.x, y: toward.y }
  const t = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy))
  return { x: n.x + dx * t, y: n.y + dy * t }
}
