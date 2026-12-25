import type { Category, Lesson } from './types'

/** 실습 트랙 카테고리인지. 쿠버네티스 실습은 'lab', 나머지는 '<기술>-lab'이다. */
export const isLabCategory = (c: Category) => c === 'lab' || c.endsWith('-lab')

/** 레슨 데이터의 참조 오류를 찾는다. 개발 중 콘솔 경고와 검증 스크립트에서 쓴다. */
export function validateLesson(lesson: Lesson): string[] {
  const errors: string[] = []
  const nodeIds = new Set(lesson.nodes.map((n) => n.id))
  const edgeIds = new Set(lesson.edges.map((e) => e.id))
  const where = (s: string) => `[${lesson.id}] ${s}`

  for (const e of lesson.edges) {
    if (!nodeIds.has(e.from)) errors.push(where(`edge ${e.id}: from "${e.from}" 없음`))
    if (!nodeIds.has(e.to)) errors.push(where(`edge ${e.id}: to "${e.to}" 없음`))
  }
  for (const n of lesson.nodes) {
    if (n.x < 0 || n.x > 1000 || n.y < 0 || n.y > 600) errors.push(where(`node ${n.id}: 캔버스 밖 (${n.x}, ${n.y})`))
  }
  const checkPatches = (ctx: string, p?: { nodes?: Record<string, unknown>; edges?: Record<string, unknown> }) => {
    for (const id of Object.keys(p?.nodes ?? {})) if (!nodeIds.has(id)) errors.push(where(`${ctx}: node "${id}" 없음`))
    for (const id of Object.keys(p?.edges ?? {})) if (!edgeIds.has(id)) errors.push(where(`${ctx}: edge "${id}" 없음`))
  }
  if (lesson.steps.length < 4) errors.push(where(`단계가 ${lesson.steps.length}개 (최소 4개)`))
  if (!lesson.intro?.problem || !lesson.intro.why?.length || !lesson.intro.goals?.length) errors.push(where('intro(problem, why, goals) 비어 있음'))
  if (isLabCategory(lesson.category)) {
    if (!lesson.lab?.prerequisites.length) errors.push(where('lab.prerequisites 비어 있음'))
    if (!lesson.section) errors.push(where('section 없음'))
    if (!lesson.steps.some((s) => s.lab)) errors.push(where('실습 카드(step.lab)가 있는 단계가 없음'))
  }
  const sources = new Map((lesson.sources ?? []).map((c) => [c.id, c.code.split('\n').length]))
  for (const s of lesson.steps) {
    if (s.source) {
      const n = sources.get(s.source.id)
      if (n === undefined) errors.push(where(`step ${s.id}: source "${s.source.id}" 없음`))
      else for (const [a, b] of s.source.lines ?? []) if (a < 1 || b < a || b > n) errors.push(where(`step ${s.id}: 줄 범위 ${a}-${b}가 코드(${n}줄) 밖`))
    }
    if (s.lab) {
      if (!s.lab.commands.length) errors.push(where(`step ${s.id} lab: 명령 0개`))
      for (const c of s.lab.commands) {
        if (!c.cmd.trim()) errors.push(where(`step ${s.id} lab: 빈 명령`))
        if (/^\s*\$ /m.test(c.cmd)) errors.push(where(`step ${s.id} lab: 명령에 프롬프트 기호($) 있음`))
      }
      for (const f of s.lab.files ?? []) if (!f.path || !f.content.trim()) errors.push(where(`step ${s.id} lab: 파일 경로나 내용 비어 있음`))
    }
    checkPatches(`step ${s.id} enter`, s.enter)
    for (const ev of s.events) {
      if (!nodeIds.has(ev.from)) errors.push(where(`event ${ev.id}: from "${ev.from}" 없음`))
      if (!nodeIds.has(ev.to)) errors.push(where(`event ${ev.id}: to "${ev.to}" 없음`))
      checkPatches(`event ${ev.id} apply`, ev.apply)
    }
  }
  return errors
}
