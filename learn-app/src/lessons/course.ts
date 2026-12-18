// 빌드 스크립트(build-series.mjs)가 series/<연재>/course.ts로 덮어쓴다. 이 파일은 기본값이다.
import type { Course } from './types'

export const course: Course = {
  key: 'sample',
  brand: 'flow',
  desc: '흐름 학습',
  categories: [],
}
