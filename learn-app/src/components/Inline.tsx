import type { ReactNode } from 'react'

// 블로그 연재 레슨은 설명에 `코드`와 **굵게**를 쓴다(글에서 옮긴 문장). 그 둘만 그린다.
export function Inline({ text }: { text: string }) {
  const out: ReactNode[] = []
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push(m[1] !== undefined ? <code key={m.index} className="inline-code">{m[1]}</code> : <strong key={m.index}>{m[2]}</strong>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <>{out}</>
}
