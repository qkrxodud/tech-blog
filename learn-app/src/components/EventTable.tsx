import { Inline } from './Inline'
import { useEffect, useMemo, useRef } from 'react'
import type { Lesson } from '../lessons/types'
import { eventEndpointLabels } from '../engine/state'
import { EVENT_KIND_LABEL } from './labels'

interface Props {
  lesson: Lesson
  step: number
  /** 하이라이트할 행 (현재 단계 기준). 없으면 -1. */
  active: number
  /** 이 번호보다 앞 행은 지난 이벤트로 흐리게 */
  pastBefore: number
}

export function EventTable({ lesson, step, active, pastBefore }: Props) {
  const s = lesson.steps[step]
  // 노드 이름은 레슨 중에 바뀔 수 있으니 각 이벤트가 일어나는 시점의 이름을 쓴다
  const names = useMemo(() => eventEndpointLabels(lesson, step), [lesson, step])
  const scroller = useRef<HTMLDivElement>(null)

  // 현재 행이 보이게 표 안에서만 스크롤한다 (scrollIntoView는 페이지까지 움직인다)
  useEffect(() => {
    const box = scroller.current
    const row = box?.querySelector<HTMLElement>('[data-active="true"]')
    if (!box || !row) return
    const top = row.offsetTop - box.offsetTop
    const head = box.querySelector('thead')?.getBoundingClientRect().height ?? 0
    if (top - head < box.scrollTop) box.scrollTop = top - head
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight
  }, [active, step])

  return (
    <section className="panel events" aria-labelledby="events-title">
      <div className="panel-head">
        <h2 id="events-title" className="eyebrow">
          이벤트 흐름
        </h2>
        <span className="events-step">
          단계 {step + 1} · {s.title}
        </span>
      </div>
      <div className="events-scroll" ref={scroller}>
        <table className="event-table">
          <thead>
            <tr>
              <th scope="col" className="c-time">시간</th>
              <th scope="col" className="c-from">출발</th>
              <th scope="col" className="c-to">도착</th>
              <th scope="col" className="c-kind">종류</th>
              <th scope="col" className="c-desc">설명</th>
            </tr>
          </thead>
          <tbody>
            {s.events.map((ev, i) => (
              <tr
                key={ev.id}
                data-active={i === active}
                className={i === active ? 'is-active' : i < pastBefore ? 'is-past' : undefined}
                aria-current={i === active ? 'step' : undefined}
              >
                <td className="c-time">{ev.time}</td>
                <td className="c-from">{names[i].from}</td>
                <td className="c-to">{names[i].to}</td>
                <td className="c-kind">
                  <span className={`kind-tag ev-${ev.kind}`}>{EVENT_KIND_LABEL[ev.kind]}</span>
                </td>
                <td className="c-desc"><Inline text={ev.description} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
