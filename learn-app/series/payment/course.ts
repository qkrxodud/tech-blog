// 결제 시스템 챌린지 연재의 흐름 학습 앱 설정. 레슨은 payment/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'payment',
  brand: "결제 시스템 챌린지",
  desc: "결제 흐름 학습",
  categories: [{ id: 'payment', label: "결제 시스템 챌린지" }],
}
