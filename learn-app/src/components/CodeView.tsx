import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Lesson } from '../lessons/types'
import { useReducedMotion } from '../engine/useReducedMotion'
import { highlight } from '../engine/highlight'
import { Inline } from './Inline'

// 흐름도 옆 코드 패널. 단계가 가리키는 코드(lesson.sources)를 띄우고, 그 단계가 실행하는 줄을 강조한다.
// 강조 범위에서 멀리 떨어진 줄은 접어 두고(누르면 펼침), 긴 줄은 들여쓰기를 맞춰 다음 줄로 내린다.
// 단계가 바뀌면 강조한 첫 줄이 보이도록 패널 안에서만 스크롤한다(페이지는 움직이지 않는다).

/** 강조 범위 앞뒤로 남겨 두는 줄 수 */
const CONTEXT = 2
/** 이보다 짧게 끊기는 구간은 접지 않는다(접어 봐야 줄어드는 게 없다) */
const MIN_FOLD = 4

type Row = { n: number } | { from: number; to: number }

function rows(total: number, ranges: [number, number][]): Row[] {
  if (!ranges.length) return Array.from({ length: total }, (_, i) => ({ n: i + 1 }))
  const keep = (n: number) => ranges.some(([a, b]) => n >= a - CONTEXT && n <= b + CONTEXT)
  const out: Row[] = []
  for (let n = 1; n <= total; ) {
    if (keep(n)) {
      out.push({ n: n++ })
      continue
    }
    let to = n
    while (to < total && !keep(to + 1)) to++
    if (to - n + 1 >= MIN_FOLD) out.push({ from: n, to })
    else for (let k = n; k <= to; k++) out.push({ n: k })
    n = to + 1
  }
  return out
}

export function CodeView({ lesson, step, intro, summary }: { lesson: Lesson; step: number; intro: boolean; summary: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useRef(false)
  const reduced = useReducedMotion()
  const s = lesson.steps[step]
  const src = intro || summary ? undefined : lesson.sources?.find((c) => c.id === s.source?.id)
  const ranges = s.source?.lines ?? []
  const lit = (n: number) => ranges.some(([a, b]) => n >= a && n <= b)
  const tokens = useMemo(() => (src ? highlight(src.code, src.lang) : []), [src])
  // 펼친 접힘(시작 줄). 단계가 바뀌면 다시 접는다.
  const [opened, setOpened] = useState<{ step: number; from: number[] }>({ step, from: [] })
  const open = opened.step === step ? opened.from : []
  const list = useMemo(() => {
    const base = rows(tokens.length, ranges)
    return base.flatMap((r): Row[] => ('from' in r && open.includes(r.from) ? Array.from({ length: r.to - r.from + 1 }, (_, i) => ({ n: r.from + i })) : [r]))
  }, [tokens, ranges, open])

  useEffect(() => {
    const box = ref.current
    const first = box?.querySelector<HTMLElement>('.code-line.is-lit')
    if (!box) return
    const top = first ? Math.max(0, first.offsetTop - box.clientHeight / 4) : 0
    // 처음 그릴 때(탭을 막 연 때 포함)는 바로, 그 뒤 단계가 바뀔 때만 부드럽게
    box.scrollTo({ top, behavior: reduced || !shown.current ? 'auto' : 'smooth' })
    shown.current = true
  }, [src, step, reduced])

  return (
    <div className="code-view">
      <div className="code-head">
        <div className="code-head-top">
          <p className="eyebrow">코드</p>
          {src && <p className="code-title">{src.title}</p>}
        </div>
        {src && (
          <p className="code-caption">
            <span className="code-step">단계 {step + 1}</span>
            <strong>{s.title}</strong>
            {s.source?.caption && (
              <span className="code-why">
                <Inline text={s.source.caption} />
              </span>
            )}
          </p>
        )}
      </div>
      {src ? (
        <div className="code-scroll" ref={ref}>
          <pre className="code-src" data-lang={src.lang}>
            <code>
              {list.map((r) => {
                if ('from' in r)
                  return (
                    <button key={`f${r.from}`} type="button" className="code-fold" onClick={() => setOpened({ step, from: [...open, r.from] })}>
                      <span className="code-no" aria-hidden="true">
                        ⋯
                      </span>
                      {r.to - r.from + 1}줄 접힘 ({r.from}–{r.to}) · 펼치기
                    </button>
                  )
                const line = tokens[r.n - 1]
                const indent = line[0]?.text.match(/^ */)?.[0].length ?? 0
                return (
                  <span key={r.n} className={`code-line${lit(r.n) ? ' is-lit' : ''}${ranges.length && !lit(r.n) ? ' is-dim' : ''}`}>
                    <span className="code-no" aria-hidden="true">
                      {r.n}
                    </span>
                    <span className="code-text" style={{ '--ind': indent } as CSSProperties}>
                      {line.map((t, i) => {
                        const text = i === 0 ? t.text.slice(indent) : t.text
                        return t.kind ? (
                          <span key={i} className={`tk-${t.kind}`}>
                            {text}
                          </span>
                        ) : (
                          text
                        )
                      })}
                      {'\n'}
                    </span>
                  </span>
                )
              })}
            </code>
          </pre>
        </div>
      ) : (
        <p className="code-empty">{intro ? '재생을 시작하면 단계마다 그 단계의 코드가 여기에 나옵니다.' : summary ? '요약 화면입니다. 단계를 다시 재생하면 코드가 나옵니다.' : '이 단계에는 코드가 없습니다.'}</p>
      )}
    </div>
  )
}
