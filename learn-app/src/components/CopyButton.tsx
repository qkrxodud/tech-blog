import { useEffect, useRef, useState } from 'react'

type CopyState = 'idle' | 'done' | 'failed'

const RESET_MS = 1600

async function writeClipboard(text: string) {
  if (!navigator.clipboard?.writeText) throw new Error('clipboard API 없음')
  await navigator.clipboard.writeText(text)
}

// 명령과 파일 내용을 한 번에 복사한다. 권한이 없거나 http 같은 환경에서 실패하면 조용히 넘어가지 않고 알린다.
export function CopyButton({ text, label = '복사' }: { text: string; label?: string }) {
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    window.clearTimeout(timer.current)
    try {
      await writeClipboard(text)
      setState('done')
    } catch {
      setState('failed')
    }
    timer.current = window.setTimeout(() => setState('idle'), RESET_MS)
  }

  return (
    <button type="button" className={`copy-btn is-${state}`} onClick={copy} aria-label={`${label}: 클립보드에 복사`}>
      <span aria-live="polite">{state === 'done' ? '복사됨' : state === 'failed' ? '복사 실패' : label}</span>
    </button>
  )
}
