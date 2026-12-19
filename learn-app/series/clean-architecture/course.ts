// 만들면서 배우는 클린 아키텍처 연재의 흐름 학습 앱 설정. 레슨은 clean-architecture/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'clean-architecture',
  brand: "만들면서 배우는 클린 아키텍처",
  desc: "아키텍처 흐름 학습",
  categories: [{ id: 'clean-architecture', label: "만들면서 배우는 클린 아키텍처" }],
}
