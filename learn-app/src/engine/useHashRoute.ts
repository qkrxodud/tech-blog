import { useSyncExternalStore } from 'react'

// URL 해시(#/docker-image-container)에서 레슨 id를 읽는다.
function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

function read(): string {
  return decodeURIComponent(window.location.hash.replace(/^#\/?/, ''))
}

export function useHashRoute(): string {
  return useSyncExternalStore(subscribe, read, () => '')
}

export function lessonHref(id: string): string {
  return `#/${id}`
}

export const OVERVIEW = 'overview'

/** 전체 지도 주소. node나 lesson을 주면 그 노드가 골라진 채로 열린다. */
export function overviewHref(params: { node?: string | null; flow?: string | null; lesson?: string | null } = {}): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v)
  const s = q.toString()
  return `#/${OVERVIEW}${s ? `?${s}` : ''}`
}

/** 해시 경로를 경로와 쿼리로 나눈다. "overview?node=pods" → ["overview", "node=pods"] */
export function splitRoute(route: string): [string, string] {
  const i = route.indexOf('?')
  return i < 0 ? [route, ''] : [route.slice(0, i), route.slice(i + 1)]
}
