import { useEffect, useRef, useState } from 'react'
import type { NodeItem } from '../lessons/types'

type Shown = NodeItem & { phase: 'stay' | 'enter' | 'exit' }

const EXIT_MS = 180

// items가 바뀌면 새 칩은 짧게 들어오고, 빠진 칩은 잠깐 남아 사라진다.
// 처음 그릴 때는 전환 없이 바로 보인다.
export function ChipList({ items, partition }: { items: NodeItem[]; partition?: boolean }) {
  const [shown, setShown] = useState<Shown[]>(() => items.map((i) => ({ ...i, phase: 'stay' })))
  const prevRef = useRef(items)

  useEffect(() => {
    if (prevRef.current === items) return
    prevRef.current = items
    const nextIds = new Set(items.map((i) => i.id))
    setShown((cur) => {
      const curIds = new Set(cur.filter((c) => c.phase !== 'exit').map((c) => c.id))
      const merged: Shown[] = items.map((i) => ({ ...i, phase: curIds.has(i.id) ? 'stay' : 'enter' }))
      // 빠진 칩은 원래 자리 근처(앞 칩 뒤)에 끼워 둔다
      cur.forEach((c, idx) => {
        if (nextIds.has(c.id) || c.phase === 'exit') return
        const before = cur.slice(0, idx).reverse().find((p) => nextIds.has(p.id))
        const at = before ? merged.findIndex((m) => m.id === before.id) + 1 : 0
        merged.splice(at, 0, { ...c, phase: 'exit' })
      })
      return merged
    })
    const t = window.setTimeout(() => setShown((cur) => cur.filter((c) => c.phase !== 'exit')), EXIT_MS)
    return () => window.clearTimeout(t)
  }, [items])

  if (shown.length === 0) return null
  return (
    <ul className={partition ? 'chips chips-log' : 'chips'}>
      {shown.map((c) => (
        <li key={c.id} title={c.label} className={`chip tone-${c.tone ?? 'default'} chip-${c.phase}`}>
          {c.label}
        </li>
      ))}
    </ul>
  )
}
