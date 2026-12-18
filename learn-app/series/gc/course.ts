// GC 챌린지 연재의 흐름 학습 앱 설정. 레슨은 gc/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'gc',
  brand: 'GC 챌린지',
  desc: 'JVM·GC 흐름 학습',
  categories: [{ id: 'gc', label: 'GC 챌린지' }],
}
