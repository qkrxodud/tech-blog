import { Inline } from './Inline'
import type { Lesson } from '../lessons/types'
import { LabCard } from './LabCard'

export function StepDetails({ lesson, step, summary, intro }: { lesson: Lesson; step: number; summary: boolean; intro: boolean }) {
  const s = lesson.steps[step]
  if (intro) {
    return (
      <aside className="panel details" aria-labelledby="details-title">
        <div className="panel-head">
          <h2 className="eyebrow">STEP DETAILS</h2>
          <span className="details-count">개요</span>
        </div>
        <div className="details-body" key={`${lesson.id}-intro`}>
          <h3 id="details-title" className="details-title details-title-first">
            레슨 개요
          </h3>
          <p className="prose"><Inline text={lesson.subtitle} /></p>
          <ol className="outline">
            {lesson.steps.map((st, i) => (
              <li key={st.id}>
                <span className="outline-num">{i + 1}</span>
                {st.title}
              </li>
            ))}
          </ol>
        </div>
      </aside>
    )
  }
  return (
    <aside className="panel details" aria-labelledby="details-title">
      <div className="panel-head">
        <h2 className="eyebrow">STEP DETAILS</h2>
        <span className="details-count">
          {summary ? '완료' : `${step + 1} / ${lesson.steps.length}`}
        </span>
      </div>
      <div className="details-body" key={`${lesson.id}-${s.id}`}>
        <p className="details-step">단계 {step + 1}</p>
        <h3 id="details-title" className="details-title">
          {s.title}
        </h3>
        {s.detail.map((p, i) => (
          <p key={i} className="prose">
            <Inline text={p} />
          </p>
        ))}
        {s.lab ? (
          <LabCard lab={s.lab} />
        ) : s.code && (
          <pre className="code">
            <code>{s.code}</code>
          </pre>
        )}
        {s.note && (
          <div className="note">
            <span className="note-label">핵심</span>
            <p><Inline text={s.note} /></p>
          </div>
        )}
      </div>
    </aside>
  )
}
