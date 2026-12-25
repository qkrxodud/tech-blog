// 연재 레슨을 빌드 없이 검사한다(여러 세션이 동시에 돌려도 안전 — src/를 건드리지 않음).
//   node learn-app/check-series.mjs gc [파일 이름 일부…]
// 참조 오류(validate.ts)와, 설명·이벤트·소개·요약에 나온 `코드`와 두 자리 이상 숫자가 글(content/<id>/index.md)에 있는지 본다.
// 코드 패널(sources)의 코드는 글의 코드 블록 하나와 글자 그대로 같아야 한다.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateLesson } from './src/lessons/validate.ts'

const key = process.argv[2]
const only = process.argv.slice(3)
const SRC = join(import.meta.dirname, 'series', key ?? '')
const CONTENT = join(import.meta.dirname, '..', 'content')
let errors = 0
for (const cat of readdirSync(SRC, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  for (const f of readdirSync(join(SRC, cat)).filter((f) => f.endsWith('.ts')).sort()) {
    if (only.length && !only.some((o) => f.includes(o))) continue
    const L = (await import(pathToFileURL(join(SRC, cat, f)).href)).default
    const errs = validateLesson(L)
    const post = join(CONTENT, L.id, 'index.md')
    if (existsSync(post)) {
      const md = readFileSync(post, 'utf8')
      const flat = md.replace(/\s+/g, ' ')
      const blocks = [...md.matchAll(/^```[^\n]*\n([\s\S]*?)\n```$/gm)].map((m) => m[1])
      for (const c of L.sources ?? []) if (!blocks.includes(c.code)) errs.push(`[${L.id}] 코드 패널 "${c.id}"가 글의 코드 블록과 다름`)
      const texts = [L.subtitle, L.intro.problem, ...L.intro.why, ...L.intro.goals, ...L.summary.points, ...(L.summary.commands ?? [])]
      for (const s of L.steps) {
        texts.push(s.title, ...s.detail, s.note ?? '', s.code ?? '', s.source?.caption ?? '')
        for (const e of s.events) texts.push(e.label, e.description)
      }
      for (const t of texts) {
        for (const c of t.match(/`([^`]+)`/g) ?? []) if (!flat.includes(c.slice(1, -1))) errs.push(`[${L.id}] 글에 없는 코드: ${c}`)
        for (const n of t.replace(/`[^`]+`/g, '').match(/\d+(?:[.,]\d+)*/g) ?? []) if (n.length >= 2 && !flat.includes(n)) errs.push(`[${L.id}] 글에 없는 숫자: ${n} (「${t.slice(0, 40)}」)`)
      }
    } else errs.push(`[${L.id}] 글 없음: content/${L.id}/index.md`)
    errors += errs.length
    if (errs.length) errs.forEach((e) => console.log('  ' + e))
    else console.log(`ok  ${cat}/${f}  (${L.steps.length} steps)`)
  }
}
console.log(`\n오류 ${errors}`)
process.exit(errors ? 1 : 0)
