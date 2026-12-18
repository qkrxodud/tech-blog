// vite.config.ts의 lessonMeta 플러그인이 만드는 가상 모듈
declare module 'virtual:lesson-meta' {
  import type { LessonMeta } from './types'
  /** file은 index.ts의 import.meta.glob 키와 같은 './카테고리/파일.ts' 경로다. */
  const metas: (LessonMeta & { file: string })[]
  export default metas
}
