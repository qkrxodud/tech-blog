import react from '@vitejs/plugin-react'
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const META_ID = 'virtual:lesson-meta'
const RESOLVED_META_ID = '\0' + META_ID

// 레슨 본문은 레슨별 청크로 지연 로딩하고, 목차에 필요한 메타데이터만 빌드 시점에 뽑아
// 가상 모듈로 내보낸다. 레슨 파일은 타입만 import 하므로 Node가 직접 불러올 수 있다
// (scripts/validate-lessons.ts와 같은 방식).
function lessonMeta(): Plugin {
  let lessonsDir = ''

  const lessonFiles = () =>
    readdirSync(lessonsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) =>
        readdirSync(join(lessonsDir, d.name))
          .filter((f) => f.endsWith('.ts'))
          .map((f) => join(lessonsDir, d.name, f)),
      )

  const isLessonFile = (file: string) => {
    const rel = relative(lessonsDir, file)
    return rel.split(sep).length === 2 && rel.endsWith('.ts') && !rel.startsWith('..')
  }

  return {
    name: 'lesson-meta',
    configResolved(config) {
      lessonsDir = join(config.root, 'src/lessons')
    },
    resolveId(id) {
      if (id === META_ID) return RESOLVED_META_ID
    },
    async load(id) {
      if (id !== RESOLVED_META_ID) return
      const metas = []
      const seen = new Map<string, string>()
      for (const file of lessonFiles()) {
        const rel = relative(lessonsDir, file).split(sep).join('/')
        this.addWatchFile(file)
        let lesson
        try {
          // 쿼리로 Node의 모듈 캐시를 피해, dev 서버에서 고친 내용을 다시 읽는다.
          const mod = await import(`${pathToFileURL(file).href}?t=${statSync(file).mtimeMs}`)
          lesson = mod.default
        } catch (err) {
          this.error(`레슨 메타데이터 추출 실패: src/lessons/${rel}\n${(err as Error).message}`)
        }
        const { id: lessonId, category, order, title, subtitle, overviewFlow, section } = lesson ?? {}
        if (typeof lessonId !== 'string' || typeof category !== 'string' || typeof order !== 'number' || typeof title !== 'string' || typeof subtitle !== 'string') {
          this.error(`레슨 메타데이터 추출 실패: src/lessons/${rel}\nexport default 에 id, category, order, title, subtitle이 있어야 한다`)
        }
        if (seen.has(lessonId)) this.error(`레슨 id 중복 "${lessonId}": src/lessons/${seen.get(lessonId)}, src/lessons/${rel}`)
        seen.set(lessonId, rel)
        metas.push({ id: lessonId, category, order, title, subtitle, overviewFlow, section, file: `./${rel}` })
      }
      return `export default ${JSON.stringify(metas)}`
    },
    configureServer(server) {
      // 레슨 파일을 추가·수정·삭제하면 메타 모듈을 버리고 페이지를 다시 불러 목차를 갱신한다.
      const refresh = (file: string) => {
        if (!isLessonFile(file)) return
        const graph = server.environments.client.moduleGraph
        const mod = graph.getModuleById(RESOLVED_META_ID)
        if (mod) graph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', refresh)
      server.watcher.on('change', refresh)
      server.watcher.on('unlink', refresh)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), lessonMeta()],
})
