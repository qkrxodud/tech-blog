import type { ReactNode } from 'react'
import type { NodeKind } from '../lessons/types'

// 노드 종류 아이콘. 16px 격자, 선 아이콘.
// 새 종류가 생겨도 화면이 깨지지 않게 Partial로 두고, 없는 종류는 기본 아이콘을 쓴다.
const paths: Partial<Record<NodeKind, ReactNode>> = {
  client: (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
      <path d="M4.5 6.5 6.5 8l-2 1.5M8 10h3" />
    </>
  ),
  host: (
    <>
      <rect x="2" y="2" width="12" height="5" rx="1.2" />
      <rect x="2" y="9" width="12" height="5" rx="1.2" />
      <path d="M4.5 4.5h1M4.5 11.5h1" />
    </>
  ),
  file: (
    <>
      <path d="M4 1.5h5l3.5 3.5v9.5H4z" />
      <path d="M9 1.5V5h3.5M6 8.5h4M6 11h4" />
    </>
  ),
  daemon: (
    <>
      <path d="M8 1.5 13.6 4.75v6.5L8 14.5l-5.6-3.25v-6.5z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  image: (
    <>
      <path d="M8 2 14 5 8 8 2 5z" />
      <path d="M2 8l6 3 6-3M2 11l6 3 6-3" />
    </>
  ),
  container: (
    <>
      <path d="M8 1.5 14 4.5v7L8 14.5 2 11.5v-7z" />
      <path d="M2 4.5 8 7.5l6-3M8 7.5v7" />
    </>
  ),
  volume: (
    <>
      <ellipse cx="8" cy="4" rx="5.5" ry="2" />
      <path d="M2.5 4v8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V4M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2" />
    </>
  ),
  network: (
    <>
      <circle cx="8" cy="3.5" r="2" />
      <circle cx="3.5" cy="12.5" r="2" />
      <circle cx="12.5" cy="12.5" r="2" />
      <path d="M7 5.3 4.5 10.7M9 5.3l2.5 5.4M5.5 12.5h5" />
    </>
  ),
  registry: (
    <>
      <path d="M4.5 12.5a3 3 0 0 1-.4-5.97A4 4 0 0 1 11.9 6a3.25 3.25 0 0 1 .1 6.5z" />
      <path d="M8 7.5v4M6.5 10 8 11.5 9.5 10" />
    </>
  ),
  producer: (
    <>
      <rect x="1.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M8 8l6-6M10 2h4v4" />
    </>
  ),
  broker: (
    <>
      <rect x="2.5" y="1.5" width="11" height="13" rx="1.5" />
      <path d="M2.5 6h11M2.5 10.5h11M5 3.8h1M5 8.2h1M5 12.6h1" />
    </>
  ),
  topic: (
    <>
      <path d="M2 4h12M2 8h12M2 12h8" />
    </>
  ),
  partition: (
    <>
      <rect x="1.5" y="4.5" width="13" height="7" rx="1" />
      <path d="M5 4.5v7M8.5 4.5v7M12 4.5v7" />
    </>
  ),
  consumer: (
    <>
      <rect x="6.5" y="2.5" width="8" height="8" rx="1.5" />
      <path d="M8 8 2 14M2 10v4h4" />
    </>
  ),
  group: (
    <>
      <circle cx="5.5" cy="5.5" r="2.3" />
      <circle cx="11" cy="6.5" r="1.9" />
      <path d="M1.5 13.5c.4-2.4 2-3.7 4-3.7s3.6 1.3 4 3.7M10 10c1.9-.2 3.6.8 4.2 3.2" />
    </>
  ),
  controller: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.5v2.3M8 12.2v2.3M1.5 8h2.3M12.2 8h2.3M3.4 3.4l1.6 1.6M11 11l1.6 1.6M3.4 12.6 5 11M11 5l1.6-1.6" />
    </>
  ),
  apiserver: (
    <>
      <circle cx="8" cy="8" r="2.5" />
      <circle cx="8" cy="2" r="1" />
      <circle cx="8" cy="14" r="1" />
      <circle cx="2" cy="8" r="1" />
      <circle cx="14" cy="8" r="1" />
      <path d="M8 3v2.5M8 10.5V13M3 8h2.5M10.5 8H13" />
    </>
  ),
  etcd: (
    <>
      <ellipse cx="8" cy="3.5" rx="5" ry="1.8" />
      <path d="M3 3.5v9c0 1 2.2 1.8 5 1.8s5-.8 5-1.8v-9M3 6.5c0 1 2.2 1.8 5 1.8s5-.8 5-1.8M3 9.5c0 1 2.2 1.8 5 1.8s5-.8 5-1.8" />
    </>
  ),
  scheduler: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </>
  ),
  node: (
    <>
      <rect x="2" y="2" width="12" height="12" rx="1.5" />
      <rect x="5.5" y="5.5" width="5" height="5" rx=".8" />
    </>
  ),
  kubelet: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="1.5" />
      <path d="M8 2.5v4M8 9.5v4M3.2 5.2l3.5 2M9.3 8.8l3.5 2M3.2 10.8l3.5-2M9.3 7.2l3.5-2" />
    </>
  ),
  pod: (
    <>
      <path d="M8 1.5 13.6 4.75v6.5L8 14.5l-5.6-3.25v-6.5z" />
      <path d="M8 1.5v6.5M2.4 4.75 8 8l5.6-3.25" />
    </>
  ),
  workload: (
    <>
      <rect x="1.5" y="5.5" width="9" height="9" rx="1.2" />
      <path d="M4 3.5V3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-.5" />
    </>
  ),
  service: (
    <>
      <circle cx="3" cy="8" r="1.6" />
      <circle cx="13" cy="3" r="1.6" />
      <circle cx="13" cy="8" r="1.6" />
      <circle cx="13" cy="13" r="1.6" />
      <path d="M4.6 8h6.8M4.4 7.2l7.2-3.6M4.4 8.8l7.2 3.6" />
    </>
  ),
  ingress: (
    <>
      <path d="M9 2h4.5v12H9" />
      <path d="M1.5 8h8M6.5 5l3 3-3 3" />
    </>
  ),
  config: (
    <>
      <path d="M2 4h12M2 8h12M2 12h12" />
      <circle cx="5" cy="4" r="1.5" fill="var(--bg, #0d0f13)" />
      <circle cx="10.5" cy="8" r="1.5" fill="var(--bg, #0d0f13)" />
      <circle cx="7" cy="12" r="1.5" fill="var(--bg, #0d0f13)" />
    </>
  ),
  storage: (
    <>
      <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
      <path d="M4.5 8h4" />
      <circle cx="11.5" cy="8" r=".8" fill="currentColor" />
    </>
  ),
  proxy: (
    <>
      <path d="M1.5 8h4" />
      <rect x="5.5" y="5" width="5" height="6" rx="1" />
      <path d="M10.5 8l3-4.5M10.5 8h3.5M10.5 8l3 4.5" />
    </>
  ),
  cache: (
    <>
      <path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" />
    </>
  ),
  git: (
    <>
      <circle cx="4" cy="3.5" r="1.6" />
      <circle cx="4" cy="12.5" r="1.6" />
      <circle cx="12" cy="6" r="1.6" />
      <path d="M4 5.1v5.8M12 7.6c0 2.4-2 3-6.4 4.1" />
    </>
  ),
  pipeline: (
    <>
      <circle cx="2.8" cy="8" r="1.6" />
      <circle cx="8" cy="8" r="1.6" />
      <circle cx="13.2" cy="8" r="1.6" />
      <path d="M4.4 8h2M9.6 8h2" />
    </>
  ),
  monitor: (
    <>
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <path d="M4 9l2.5-3 2 2L12 4.5M6 14h4M8 11.5V14" />
    </>
  ),
  repository: (
    <>
      <path d="M8 1.5 14 4.5v7L8 14.5l-6-3v-7z" />
      <path d="M2 4.5 8 7.5l6-3M8 7.5v7" />
      <path d="M5 3l6 3" />
    </>
  ),
  // JVM·GC
  thread: (
    <>
      <path d="M2 4h9M2 8h12M2 12h7" />
      <path d="M12 2.5 14.5 4 12 5.5" />
    </>
  ),
  gc: (
    <>
      <path d="M3 4.5h10l-1 9.5H4z" />
      <path d="M2 4.5h12M6 2h4M6.5 7v4.5M9.5 7v4.5" />
    </>
  ),
  memory: (
    <>
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.2" />
      <path d="M5 3.5v9M8 3.5v9M11 3.5v9" />
    </>
  ),
  region: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </>
  ),
  cpu: (
    <>
      <rect x="4" y="4" width="8" height="8" rx="1" />
      <path d="M6 1.5V4M10 1.5V4M6 12v2.5M10 12v2.5M1.5 6H4M1.5 10H4M12 6h2.5M12 10h2.5" />
    </>
  ),
  code: (
    <>
      <path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4" />
    </>
  ),
  browser: (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <path d="M1.5 5.5h13M4 4h.01M6 4h.01" />
    </>
  ),
  app: (
    <>
      <path d="M2 3.5h12v9H2z" />
      <path d="M5 7l1.5 1.5L5 10M8 10h3" />
    </>
  ),
  bean: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M6 5.5c2 1 2 4 0 5M10 5.5c-2 1-2 4 0 5" />
    </>
  ),
  db: (
    <>
      <ellipse cx="8" cy="3.5" rx="5.5" ry="2" />
      <path d="M2.5 3.5v9c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2v-9M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2" />
    </>
  ),
  entity: (
    <>
      <rect x="2" y="2" width="12" height="12" rx="1.5" />
      <path d="M2 6h12M6 6v8" />
    </>
  ),
  index: (
    <>
      <path d="M3 2.5h10v11H3z" />
      <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
      <circle cx="11.5" cy="11.5" r="2" />
    </>
  ),
  os: (
    <>
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.2" />
      <path d="M5.5 14h5M8 11.5V14" />
    </>
  ),
}

export function KindIcon({ kind }: { kind: NodeKind }) {
  return (
    <svg className="kind-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      {paths[kind] ?? <rect x="2.5" y="2.5" width="11" height="11" rx="2" />}
    </svg>
  )
}

export function Icon({ name }: { name: 'play' | 'pause' | 'prev' | 'next' | 'menu' | 'close' | 'replay' | 'arrow' }) {
  const d: Record<typeof name, ReactNode> = {
    play: <path d="M5 3.5v9l7.5-4.5z" fill="currentColor" stroke="none" />,
    pause: (
      <>
        <rect x="4" y="3.5" width="2.6" height="9" rx=".6" fill="currentColor" stroke="none" />
        <rect x="9.4" y="3.5" width="2.6" height="9" rx=".6" fill="currentColor" stroke="none" />
      </>
    ),
    prev: <path d="M4 3.5v9M12 3.5 6.5 8l5.5 4.5z" />,
    next: <path d="M12 3.5v9M4 3.5 9.5 8 4 12.5z" />,
    menu: <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />,
    close: <path d="m4 4 8 8M12 4l-8 8" />,
    replay: <path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5v3h3" />,
    arrow: <path d="M3 8h10M9 4l4 4-4 4" />,
  }
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {d[name]}
    </svg>
  )
}
