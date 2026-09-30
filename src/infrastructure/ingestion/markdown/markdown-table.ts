/** Markdown 표의 행이다. line은 문서의 줄 번호(1부터)다. */
export interface MarkdownRow {
  readonly line: number
  readonly cells: readonly string[]
}

export interface MarkdownTable {
  /** 표 바로 앞에 있는 가장 가까운 제목(#)의 글이다. 제목이 없으면 null이다. */
  readonly heading: string | null
  /** 표 제목보다 높은 수준의 가장 가까운 제목이다. 예를 들어 '## 모델' 아래 '### 등급' 표의 '모델'이다. */
  readonly parentHeading: string | null
  readonly headers: readonly string[]
  readonly rows: readonly MarkdownRow[]
  /** 머리글과 칸 수가 다른 행의 줄 번호다. 행을 추정해 채우지 않는다. */
  readonly brokenRows: readonly number[]
}

const SEPARATOR = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

/** 표 한 줄을 칸으로 나눈다. `\|`는 칸 구분이 아니라 글자 '|'다. */
function cellsOf(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]!
    if (char === '\\' && body[index + 1] === '|') {
      current += '|'
      index += 1
    } else if (char === '|') {
      cells.push(current.trim())
      current = ''
    } else current += char
  }
  cells.push(current.trim())
  return cells
}

/**
 * 문서의 GitHub 형식 Markdown 표를 모두 읽는다(2C 4-4). 머리글 다음 줄이 구분선인 경우만 표로 보고, 칸 수가 다른
 * 행은 brokenRows에 기록한다. 칸의 글은 해석하지 않고 그대로 반환한다.
 */
export function parseMarkdownTables(text: string): readonly MarkdownTable[] {
  const lines = text.split(/\r?\n/)
  const tables: MarkdownTable[] = []
  // 수준별 가장 최근 제목이다. 높은 수준의 제목이 나오면 낮은 수준의 제목을 지운다.
  const headings: (string | undefined)[] = []
  let heading: string | null = null
  let level = 0
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    const title = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (title !== null) {
      level = title[1]!.length
      heading = title[2]!
      headings.length = level
      headings[level - 1] = heading
      continue
    }
    if (!line.trim().startsWith('|') || !SEPARATOR.test(lines[index + 1] ?? '')) continue
    const headers = cellsOf(line)
    const rows: MarkdownRow[] = []
    const brokenRows: number[] = []
    index += 2
    for (; index < lines.length && lines[index]!.trim().startsWith('|'); index += 1) {
      const cells = cellsOf(lines[index]!)
      if (cells.length === headers.length) rows.push({ line: index + 1, cells })
      else brokenRows.push(index + 1)
    }
    index -= 1
    const parentHeading = headings
      .slice(0, Math.max(level - 1, 0))
      .findLast((text) => text !== undefined)
    tables.push({ heading, parentHeading: parentHeading ?? null, headers, rows, brokenRows })
  }
  return tables
}

/** 제목과 머리글이 정확히 같은 첫 표다. 없으면 null이다. */
export function findTable(
  tables: readonly MarkdownTable[],
  heading: string,
  headers: readonly string[],
): MarkdownTable | null {
  return (
    tables.find(
      (table) =>
        table.heading === heading &&
        table.headers.length === headers.length &&
        table.headers.every((header, index) => header === headers[index]),
    ) ?? null
  )
}
