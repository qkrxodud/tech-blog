// 쿠버네티스 챌린지 연재의 흐름 학습 앱 설정. 레슨은 k8s-challenge/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'k8s-challenge',
  brand: "쿠버네티스 챌린지",
  desc: "쿠버네티스 흐름 학습",
  categories: [{ id: 'k8s-challenge', label: "쿠버네티스 챌린지" }],
}
