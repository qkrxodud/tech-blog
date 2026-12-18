import { Inline } from './Inline'
import type { Lesson } from '../lessons/types'
import { Icon } from './icons'

// 재생 전 다이어그램 자리에 보이는 소개. Summary와 짝을 이룬다.
export function Intro({ lesson, onStart }: { lesson: Lesson; onStart: () => void }) {
  const { problem, why, goals } = lesson.intro
  return (
    <div className="summary intro" role="region" aria-labelledby="intro-title">
      <p className="eyebrow">LESSON INTRO</p>
      <h2 id="intro-title" className="summary-title">
        {lesson.title}
      </h2>
      <section className="intro-block">
        <h3 className="summary-sub">이것이 없으면</h3>
        <p className="intro-problem"><Inline text={problem} /></p>
      </section>
      {why.length > 0 && (
        <section className="intro-block">
          <h3 className="summary-sub">왜 만들어졌나</h3>
          {why.map((p, i) => (
            <p key={i} className="prose">
              <Inline text={p} />
            </p>
          ))}
        </section>
      )}
      {lesson.lab && lesson.lab.prerequisites.length > 0 && (
        <section className="intro-block">
          <h3 className="summary-sub">준비물</h3>
          <ul className="prereq">
            {lesson.lab.prerequisites.map((p, i) => (
              <li key={i} className="prose">
                <Inline text={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {goals.length > 0 && (
        <section className="intro-block">
          <h3 className="summary-sub">이 레슨에서 볼 것</h3>
          <ol className="summary-points">
            {goals.map((g, i) => (
              <li key={i} className="prose">
                <Inline text={g} />
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="summary-actions">
        <button type="button" className="btn btn-primary" onClick={onStart}>
          <Icon name="play" />
          <span>레슨 시작</span>
        </button>
      </div>
    </div>
  )
}
