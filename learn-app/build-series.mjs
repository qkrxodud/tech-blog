// 블로그 연재 하나의 흐름 학습 앱을 빌드해 ../learn/<연재>/app/에 넣는다.
// 앱 화면은 인프라 흐름 공부(learn/infra, ~/work/flow)와 같고, 레슨만 연재마다 series/<연재>/에 둔다.
//   node learn-app/build-series.mjs gc
// series/<연재>/course.ts와 series/<연재>/<카테고리>/*.ts를 src/lessons/로 잠깐 복사해 검증·타입 검사·빌드하고,
// 끝나면 복사한 것을 지운다. 레슨 목록(id·카테고리·순서·제목)은 ../learn/<연재>/lessons.json에 적는다(build.js가 글과 짝지을 때 쓴다).
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const APP = import.meta.dirname
const key = process.argv[2]
const SRC = join(APP, 'series', key ?? '')
if (!key || !existsSync(join(SRC, 'course.ts'))) {
  console.error('사용법: node learn-app/build-series.mjs <연재> (series/<연재>/course.ts가 있어야 함)')
  process.exit(1)
}
const LESSONS = join(APP, 'src', 'lessons')
const DEST = join(APP, '..', 'learn', key)
const defaultCourse = readFileSync(join(LESSONS, 'course.ts'), 'utf8')
const cats = readdirSync(SRC, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
const run = (cmd) => execSync(cmd, { cwd: APP, stdio: 'inherit' })
try {
  cpSync(join(SRC, 'course.ts'), join(LESSONS, 'course.ts'))
  for (const c of cats) cpSync(join(SRC, c), join(LESSONS, c), { recursive: true })
  run('node scripts/validate-lessons.ts')
  run('npx tsc -b')
  const out = mkdtempSync(join(tmpdir(), 'learn-app-'))
  run(`npx vite build --base=./ --outDir "${out}" --emptyOutDir`)
  rmSync(join(DEST, 'app'), { recursive: true, force: true })
  mkdirSync(DEST, { recursive: true })
  cpSync(out, join(DEST, 'app'), { recursive: true })
  rmSync(out, { recursive: true, force: true })
  const list = []
  for (const c of cats) for (const f of readdirSync(join(SRC, c)).filter((f) => f.endsWith('.ts')).sort()) {
    const { id, category, order, title } = (await import(pathToFileURL(join(LESSONS, c, f)).href)).default
    list.push({ id, category, order, title })
  }
  writeFileSync(join(DEST, 'lessons.json'), JSON.stringify(list, null, 1) + '\n')
  console.log(`learn/${key}/app/ ← series/${key}, 레슨 ${list.length}개`)
} finally {
  for (const c of cats) rmSync(join(LESSONS, c), { recursive: true, force: true })
  writeFileSync(join(LESSONS, 'course.ts'), defaultCourse)
}
