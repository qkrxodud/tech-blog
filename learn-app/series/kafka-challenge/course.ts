// Kafka 챌린지 연재의 흐름 학습 앱 설정. 레슨은 kafka-challenge/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'kafka-challenge',
  brand: "Kafka 챌린지",
  desc: "카프카 흐름 학습",
  categories: [{ id: 'kafka-challenge', label: "Kafka 챌린지" }],
}
