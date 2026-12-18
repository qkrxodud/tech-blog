import type { Overview } from './types'

/** 전체 지도 데이터의 참조 오류를 찾는다. lessonIds는 실제 레슨 id 목록이다. */
export function validateOverview(data: Overview, lessonIds: Set<string>): string[] {
  const errors: string[] = []
  const where = (s: string) => `[overview] ${s}`
  const zoneIds = new Set(data.zones.map((z) => z.id))
  const nodeIds = new Set<string>()

  for (const n of data.nodes) {
    if (nodeIds.has(n.id)) errors.push(where(`node ${n.id}: id 중복`))
    nodeIds.add(n.id)
    if (!zoneIds.has(n.zone)) errors.push(where(`node ${n.id}: zone "${n.zone}" 없음`))
    if (n.x < 0 || n.x > data.width || n.y < 0 || n.y > data.height) errors.push(where(`node ${n.id}: 캔버스 밖 (${n.x}, ${n.y})`))
    const z = data.zones.find((z) => z.id === n.zone)
    if (z && (n.x < z.x || n.x > z.x + z.w || n.y < z.y || n.y > z.y + z.h)) errors.push(where(`node ${n.id}: 영역 ${z.id} 밖`))
    if (!n.summary) errors.push(where(`node ${n.id}: summary 비어 있음`))
    if (n.lessons.length === 0) errors.push(where(`node ${n.id}: 관련 레슨 없음`))
    for (const id of n.lessons) if (!lessonIds.has(id)) errors.push(where(`node ${n.id}: 레슨 "${id}" 없음`))
  }
  for (const e of data.edges) {
    if (!nodeIds.has(e.from)) errors.push(where(`edge ${e.id}: from "${e.from}" 없음`))
    if (!nodeIds.has(e.to)) errors.push(where(`edge ${e.id}: to "${e.to}" 없음`))
  }
  const pairs = new Set(data.edges.flatMap((e) => [`${e.from}>${e.to}`, `${e.to}>${e.from}`]))
  for (const f of data.flows) {
    if (f.hops.length === 0) errors.push(where(`flow ${f.id}: hop 없음`))
    f.hops.forEach((h, i) => {
      if (!nodeIds.has(h.from)) errors.push(where(`flow ${f.id} hop ${i + 1}: from "${h.from}" 없음`))
      if (!nodeIds.has(h.to)) errors.push(where(`flow ${f.id} hop ${i + 1}: to "${h.to}" 없음`))
      // 패킷이 선 없는 허공을 날지 않도록, 제자리 hop이 아니면 같은 쌍의 엣지가 있어야 한다 (방향 무관)
      if (h.from !== h.to && !pairs.has(`${h.from}>${h.to}`)) errors.push(where(`flow ${f.id} hop ${i + 1}: ${h.from}-${h.to} 엣지 없음`))
    })
  }
  return errors
}
