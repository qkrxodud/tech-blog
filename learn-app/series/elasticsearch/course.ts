// ElasticSearch 적용기 연재의 흐름 학습 앱 설정. 레슨은 elasticsearch/NN-<글 slug>.ts, id는 글 slug와 같다.
import type { Course } from '../../src/lessons/types'

export const course: Course = {
  key: 'elasticsearch',
  brand: "ElasticSearch 적용기",
  desc: "검색 흐름 학습",
  categories: [{ id: 'elasticsearch', label: "ElasticSearch 적용기" }],
}
