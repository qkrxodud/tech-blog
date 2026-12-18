import { useId, useState } from 'react'
import type { StepLab } from '../lessons/types'
import { CopyButton } from './CopyButton'

// 실습 카드: 만들 파일 → 실행할 명령 → 확인. 실제 실행은 사용자 PC 터미널에서 한다.
// 긴 명령과 YAML은 카드 안에서만 가로로 민다.
export function LabCard({ lab }: { lab: StepLab }) {
  return (
    <section className="lab" aria-label="실습">
      <p className="lab-eyebrow">내 PC에서 실습</p>
      {lab.files && lab.files.length > 0 && <LabFiles files={lab.files} />}
      <ol className="lab-cmds">
        {lab.commands.map((c, i) => (
          <li key={i} className="lab-cmd">
            <div className="lab-cmd-head">
              <p className="lab-note">{c.note}</p>
              <CopyButton text={c.cmd} />
            </div>
            <pre className="code">
              <code>{c.cmd}</code>
            </pre>
            {c.output && (
              <details className="lab-output">
                <summary>예상 출력</summary>
                <pre className="code code-output">
                  <code>{c.output}</code>
                </pre>
              </details>
            )}
          </li>
        ))}
      </ol>
      {lab.check && (
        <div className="lab-check">
          <span className="lab-check-label">확인</span>
          <p>{lab.check}</p>
        </div>
      )}
    </section>
  )
}

function LabFiles({ files }: { files: NonNullable<StepLab['files']> }) {
  const [active, setActive] = useState(0)
  const base = useId()
  const file = files[Math.min(active, files.length - 1)]
  const many = files.length > 1

  return (
    <div className="lab-files">
      {many ? (
        <div className="lab-tabs" role="tablist" aria-label="만들 파일">
          {files.map((f, i) => (
            <button
              key={f.path}
              type="button"
              role="tab"
              id={`${base}-tab-${i}`}
              aria-selected={i === active}
              aria-controls={`${base}-panel`}
              tabIndex={i === active ? 0 : -1}
              className="lab-tab"
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                e.preventDefault()
                const next = (i + (e.key === 'ArrowRight' ? 1 : files.length - 1)) % files.length
                setActive(next)
                document.getElementById(`${base}-tab-${next}`)?.focus()
              }}
            >
              {f.path}
            </button>
          ))}
        </div>
      ) : null}
      <div className="lab-file" id={`${base}-panel`} role={many ? 'tabpanel' : undefined} aria-labelledby={many ? `${base}-tab-${active}` : undefined}>
        <div className="lab-file-head">
          <span className="lab-path">{file.path}</span>
          <CopyButton text={file.content} label="파일 복사" />
        </div>
        <pre className="code lab-file-body">
          <code>{file.content}</code>
        </pre>
      </div>
    </div>
  )
}
