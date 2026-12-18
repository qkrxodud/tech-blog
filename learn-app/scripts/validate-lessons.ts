// 실행: npm run validate
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateLesson } from '../src/lessons/validate.ts'
import type { Lesson } from '../src/lessons/types.ts'
import { course } from '../src/lessons/course.ts'

const root = join(import.meta.dirname, '../src/lessons')
let failed = 0
const lessonIds = new Set<string>()
const crossRefs: { id: string; related: string[]; overviewFlow?: string }[] = []
for (const cat of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  for (const f of readdirSync(join(root, cat)).filter((f) => f.endsWith('.ts'))) {
    const mod = (await import(pathToFileURL(join(root, cat, f)).href)) as { default: Lesson }
    lessonIds.add(mod.default.id)
    crossRefs.push({ id: mod.default.id, related: mod.default.related ?? [], overviewFlow: mod.default.overviewFlow })
    const errs = validateLesson(mod.default)
    if (errs.length) { failed += errs.length; errs.forEach((e) => console.error(e)) }
    else console.log(`ok  ${cat}/${f}  (${mod.default.steps.length} steps)`)
  }
}
// 레슨 사이 참조: related는 실제 레슨이어야 한다. 전체 지도는 그 지도를 가진 앱(course.overview)만 본다.
for (const r of crossRefs) {
  for (const id of r.related) if (!lessonIds.has(id)) { failed++; console.error(`[${r.id}] related "${id}" 없음`) }
}
if (course.overview) {
  const { default: overview } = await import('../src/overview/data.ts')
  const { validateOverview } = await import('../src/overview/validate.ts')
  const flowIds = new Set(overview.flows.map((f) => f.id))
  for (const r of crossRefs) if (r.overviewFlow && !flowIds.has(r.overviewFlow)) { failed++; console.error(`[${r.id}] overviewFlow "${r.overviewFlow}" 없음`) }
  const overviewErrs = validateOverview(overview, lessonIds)
  if (overviewErrs.length) { failed += overviewErrs.length; overviewErrs.forEach((e) => console.error(e)) }
  else console.log(`ok  overview  (${overview.nodes.length} nodes, ${overview.flows.length} flows)`)
}
process.exit(failed ? 1 : 0)
