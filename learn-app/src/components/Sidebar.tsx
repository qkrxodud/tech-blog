import { useEffect, useRef, useState } from 'react'
import { categories, course, lessons } from '../lessons'
import type { Category, LessonMeta } from '../lessons/types'
import { lessonHref, OVERVIEW, overviewHref } from '../engine/useHashRoute'

// 펼친 카테고리 목록을 기억한다. 저장소를 못 쓰는 환경(사생활 보호 창 등)에서는 기억만 못 할 뿐 그대로 동작한다.
const STORAGE_KEY = `flow.${course.key}.tocExpanded`

function readExpanded(): Category[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((id): id is Category => categories.some((c) => c.id === id)) : []
  } catch {
    return []
  }
}

function writeExpanded(ids: Category[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // 저장 못 해도 무시한다
  }
}

/** 순서대로 놓인 레슨을 이어지는 section끼리 묶는다. section이 없는 레슨은 소제목 없는 묶음이 된다. */
function bySection(list: LessonMeta[]) {
  const groups: { section?: string; items: LessonMeta[] }[] = []
  for (const l of list) {
    const last = groups[groups.length - 1]
    if (last && last.section === l.section) last.items.push(l)
    else groups.push({ section: l.section, items: [l] })
  }
  return groups
}

// 목차가 길어도 현재 레슨이 보이도록 사이드바(스크롤 컨테이너) 안에서만 맞춘다.
// scrollIntoView는 페이지까지 움직일 수 있어 직접 계산한다.
export function Sidebar({ currentId, open, onNavigate }: { currentId: string; open: boolean; onNavigate?: () => void }) {
  const nav = useRef<HTMLElement>(null)
  const currentCategory = lessons.find((l) => l.id === currentId)?.category
  const [expanded, setExpanded] = useState<Category[]>(() => {
    const saved = readExpanded()
    return currentCategory && !saved.includes(currentCategory) ? [...saved, currentCategory] : saved
  })

  // 다른 카테고리의 레슨으로 옮겨 가면 그 카테고리를 펼친다
  const [prevCategory, setPrevCategory] = useState(currentCategory)
  if (prevCategory !== currentCategory) {
    setPrevCategory(currentCategory)
    if (currentCategory && !expanded.includes(currentCategory)) setExpanded([...expanded, currentCategory])
  }

  useEffect(() => writeExpanded(expanded), [expanded])

  const toggle = (id: Category) => setExpanded((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))

  useEffect(() => {
    const box = nav.current?.parentElement
    const link = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!box || !link || !link.offsetParent) return
    const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const pad = 48
    if (top - pad < box.scrollTop) box.scrollTop = top - pad
    else if (top + link.offsetHeight + pad > box.scrollTop + box.clientHeight) box.scrollTop = top + link.offsetHeight + pad - box.clientHeight
  }, [currentId, open])

  return (
    <nav className="toc" aria-label="레슨 목차" ref={nav}>
      {course.overview && <a className="toc-overview" href={overviewHref()} aria-current={currentId === OVERVIEW ? 'page' : undefined} onClick={onNavigate}>
        <svg className="toc-overview-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1.5 3.5 5.5 2l5 1.5 4-1.5v10.5l-4 1.5-5-1.5-4 1.5z" />
          <path d="M5.5 2v10.5M10.5 3.5V14" />
        </svg>
        <span className="toc-title">전체 지도</span>
      </a>}
      {categories.map((c) => {
        const list = lessons.filter((l) => l.category === c.id)
        const isOpen = expanded.includes(c.id)
        const listId = `toc-${c.id}`
        return (
          <section key={c.id} className="toc-group">
            <h2>
              <button type="button" className="toc-cat" aria-expanded={isOpen} aria-controls={listId} onClick={() => toggle(c.id)}>
                <svg className="toc-chevron" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 4l4 4-4 4" />
                </svg>
                <span className="eyebrow">{c.label}</span>
                <span className="toc-count">{list.length}</span>
              </button>
            </h2>
            <div id={listId} hidden={!isOpen}>
              {list.length === 0 ? (
                <p className="toc-empty">준비 중</p>
              ) : (
                bySection(list).map((g, gi) => (
                  <div key={g.section ?? gi} className={g.section ? 'toc-section' : undefined}>
                    {g.section && <h3 className="toc-section-title">{g.section}</h3>}
                    <ol>
                      {g.items.map((l) => (
                        <li key={l.id}>
                          <a href={lessonHref(l.id)} aria-current={l.id === currentId ? 'page' : undefined} onClick={onNavigate}>
                            <span className="toc-num">{l.order === 0 ? '소개' : String(l.order).padStart(2, '0')}</span>
                            <span className="toc-title">{l.title}</span>
                          </a>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))
              )}
            </div>
          </section>
        )
      })}
    </nav>
  )
}
