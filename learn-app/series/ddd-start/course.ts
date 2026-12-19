// 도메인 주도 개발 시작하기 연재의 흐름 학습 앱 설정. 레슨은 ddd-start/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'ddd-start',
  brand: "도메인 주도 개발 시작하기",
  desc: "DDD 흐름 학습",
  categories: [{ id: 'ddd-start', label: "도메인 주도 개발 시작하기" }],
}
