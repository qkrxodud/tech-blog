// 새 연재 흐름 앱의 뼈대를 만든다: learn-app/series/<key>/course.ts와 learn/<key>/index.html(글↔흐름도 전환 막대 + 앱 iframe).
//   node learn-app/make-series.mjs <key> "<연재 이름>" "<한 줄 설명>"
// key는 data/series-slugs.json의 연재 slug와 같다(연재 글 목록 주소 series/<key>/).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [key, name, desc] = process.argv.slice(2)
if (!key || !name) { console.error('사용법: node learn-app/make-series.mjs <key> "<연재 이름>" "<한 줄 설명>"'); process.exit(1) }
const APP = import.meta.dirname
const dir = join(APP, 'series', key)
mkdirSync(join(dir, key), { recursive: true })
if (!existsSync(join(dir, 'course.ts'))) writeFileSync(join(dir, 'course.ts'), `// ${name} 연재의 흐름 학습 앱 설정. 레슨은 ${key}/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: '${key}',
  brand: ${JSON.stringify(name)},
  desc: ${JSON.stringify(desc || '흐름 학습')},
  categories: [{ id: '${key}', label: ${JSON.stringify(name)} }],
}
`)
const tpl = readFileSync(join(APP, '..', 'learn', 'gc', 'index.html'), 'utf8')
const page = tpl
  .replaceAll('learn/gc/app/', `learn/${key}/app/`)
  .replaceAll('GC 챌린지 연재를 스레드와 메모리 영역 사이로 할당·이동·마킹이 움직이는 흐름도로 따라가는 학습 페이지', `${name} 연재를 요청과 데이터가 움직이는 흐름도로 따라가는 학습 페이지`)
  .replaceAll('series/gc-challenge/', `series/${key}/`)
  .replaceAll('GC 챌린지', name)
mkdirSync(join(APP, '..', 'learn', key), { recursive: true })
writeFileSync(join(APP, '..', 'learn', key, 'index.html'), page)
console.log(`series/${key}/course.ts, learn/${key}/index.html`)
