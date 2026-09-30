/** CSV 행 하나다. line은 행이 시작하는 파일의 줄 번호(1부터)이며, 인용한 값의 줄바꿈도 센다. */
export interface CsvRecord {
  readonly line: number
  readonly cells: readonly string[]
}

/** 닫히지 않은 따옴표처럼, 이후 행을 구분할 수 없는 CSV 구문 오류다. line은 파일 줄 번호, record는 CSV 행 순서다. */
export class CsvSyntaxError extends Error {
  readonly code = 'UNTERMINATED_QUOTE'
  constructor(
    readonly line: number,
    readonly record: number,
  ) {
    super(`${line}행에서 시작한 따옴표가 닫히지 않았다.`)
    this.name = 'CsvSyntaxError'
  }
}

/** 파일 앞의 UTF-8 BOM을 지운다. */
export function stripBom(text: string): string {
  return text.startsWith('﻿') ? text.slice(1) : text
}

/** 모든 칸이 공백이면 빈 행이다. */
export function isBlankRow(cells: readonly string[]): boolean {
  return cells.every((cell) => cell.trim() === '')
}

/**
 * CSV 문자열을 행과 칸으로 나눈다(RFC 4180). 따옴표로 감싼 칸은 쉼표, 줄바꿈(CRLF, LF, CR), 이중 따옴표("")를 값으로
 * 읽는다. 닫히지 않은 따옴표가 있으면 이후 행을 구분할 수 없으므로 CsvSyntaxError를 던진다.
 */
export function tokenizeCsv(text: string): CsvRecord[] {
  const records: CsvRecord[] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let start = 1
  let index = 0
  const endRow = () => {
    row.push(cell)
    records.push({ line: start, cells: row })
    row = []
    cell = ''
  }
  while (index < text.length) {
    const char = text.charAt(index)
    if (quoted) {
      if (char === '"' && text.charAt(index + 1) === '"') {
        cell += '"'
        index += 2
        continue
      }
      if (char === '"') {
        quoted = false
      } else {
        if (char === '\n' || (char === '\r' && text.charAt(index + 1) !== '\n')) line += 1
        cell += char
      }
      index += 1
      continue
    }
    if (char === '"' && cell === '') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\r' || char === '\n') {
      endRow()
      if (char === '\r' && text.charAt(index + 1) === '\n') index += 1
      line += 1
      start = line
    } else {
      cell += char
    }
    index += 1
  }
  if (quoted) throw new CsvSyntaxError(start, records.length + 1)
  if (cell !== '' || row.length > 0) endRow()
  return records
}
