// 코드 패널용 작은 색칠기. 글에 나오는 Java·SQL만 다룬다(그 밖의 언어와 text는 색 없이).
// 줄 단위로 자르되, 여러 줄 블록 주석은 다음 줄로 상태를 넘긴다.
export type TokenKind = 'k' | 's' | 'c' | 'a' | 'n' | 't' | ''
export type Token = { kind: TokenKind; text: string }

const JAVA = new Set(
  'public private protected static final abstract class interface enum record extends implements new return if else for while do switch case default break continue throw throws try catch finally void this super null true false import package boolean int long double float char byte short var instanceof synchronized'.split(' '),
)
const SQL = new Set(
  'create table if not exists primary key unique index null default auto_increment bigint int varchar decimal timestamp datetime select from where insert into values update set delete and or on references foreign constraint alter add'.split(' '),
)

// 주석 | 문자열 | 애노테이션 | 숫자 | 단어. 한 줄 주석은 Java가 //, SQL이 --
const tail = /("(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?)|(@[A-Za-z_]\w*)|(\b\d[\d_.]*\b)|([A-Za-z_]\w*)/.source
const RE_JAVA = new RegExp(`(\\/\\/.*|\\/\\*.*?(?:\\*\\/|$))|${tail}`, 'g')
const RE_SQL = new RegExp(`(--.*|\\/\\*.*?(?:\\*\\/|$))|${tail}`, 'g')

export function highlight(code: string, lang?: string): Token[][] {
  const lines = code.split('\n')
  const sql = lang === 'sql'
  if (lang !== 'java' && !sql) return lines.map((l) => [{ kind: '', text: l }])
  let inBlock = false
  return lines.map((line) => {
    const out: Token[] = []
    let rest = line
    if (inBlock) {
      const end = line.indexOf('*/')
      if (end < 0) return [{ kind: 'c', text: line }]
      out.push({ kind: 'c', text: line.slice(0, end + 2) })
      rest = line.slice(end + 2)
      inBlock = false
    }
    let last = 0
    for (const m of rest.matchAll(sql ? RE_SQL : RE_JAVA)) {
      const i = m.index ?? 0
      if (i > last) out.push({ kind: '', text: rest.slice(last, i) })
      const [all, comment, str, ann, num, word] = m
      if (comment) {
        out.push({ kind: 'c', text: comment })
        if (comment.startsWith('/*') && !comment.endsWith('*/')) inBlock = true
      } else if (str) out.push({ kind: 's', text: str })
      else if (ann) out.push({ kind: sql ? '' : 'a', text: ann })
      else if (num) out.push({ kind: 'n', text: num })
      else if (word) {
        const kw = sql ? SQL.has(word.toLowerCase()) : JAVA.has(word)
        out.push({ kind: kw ? 'k' : !sql && /^[A-Z][a-z]/.test(word) ? 't' : '', text: word })
      } else out.push({ kind: '', text: all })
      last = i + all.length
    }
    if (last < rest.length) out.push({ kind: '', text: rest.slice(last) })
    return out
  })
}
