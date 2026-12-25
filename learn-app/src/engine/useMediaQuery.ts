import { useSyncExternalStore } from 'react'

// 미디어 쿼리가 맞는지. 화면 폭에 따라 그리는 구조 자체가 달라질 때 쓴다(CSS만으로 안 되는 경우).
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}
