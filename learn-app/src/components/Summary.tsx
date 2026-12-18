import { Inline } from './Inline'
import type { Lesson, LessonMeta } from '../lessons/types'
import { categories, findLesson } from '../lessons'
import { lessonHref } from '../engine/useHashRoute'
import { CopyButton } from './CopyButton'
import { Icon } from './icons'

export function Summary({ lesson, next, onReplay }: { lesson: Lesson; next?: LessonMeta; onReplay: () => void }) {
  return (
    <div className="summary" role="region" aria-labelledby="summary-title">
      <p className="eyebrow">LESSON SUMMARY</p>
      <h2 id="summary-title" className="summary-title">
        {lesson.title} 정리
      </h2>
      <ol className="summary-points">
        {lesson.summary.points.map((p, i) => (
          <li key={i} className="prose">
            <Inline text={p} />
          </li>
        ))}
      </ol>
      {lesson.summary.commands && lesson.summary.commands.length > 0 && (
        <>
          <h3 className="summary-sub">다시 보는 명령</h3>
          <pre className="code">
            <code>{lesson.summary.commands.join('\n')}</code>
          </pre>
        </>
      )}
      {lesson.lab?.cleanup && lesson.lab.cleanup.length > 0 && (
        <>
          <div className="lab-cmd-head">
            <h3 className="summary-sub">정리</h3>
            <CopyButton text={lesson.lab.cleanup.join('\n')} />
          </div>
          <pre className="code lab-cleanup">
            <code>{lesson.lab.cleanup.join('\n')}</code>
          </pre>
        </>
      )}
      {lesson.related && lesson.related.length > 0 && (
        <>
          <h3 className="summary-sub">더 깊이 보기</h3>
          <ul className="related">
            {lesson.related.map((id) => {
              const l = findLesson(id)
              return (
                <li key={id}>
                  <a href={lessonHref(id)}>
                    <span className="related-cat">{categories.find((c) => c.id === l?.category)?.label}</span>
                    <span className="related-title">{l?.title ?? id}</span>
                    <Icon name="arrow" />
                  </a>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <div className="summary-actions">
        <button type="button" className="btn" onClick={onReplay}>
          <Icon name="replay" />
          <span>처음부터 다시</span>
        </button>
        {next && (
          <a className="btn btn-primary" href={lessonHref(next.id)}>
            <span>다음 레슨: {next.title}</span>
            <Icon name="arrow" />
          </a>
        )}
      </div>
    </div>
  )
}
