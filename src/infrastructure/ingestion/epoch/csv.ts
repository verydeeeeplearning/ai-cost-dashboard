// RFC 4180 형식의 CSV를 읽는다. 따옴표 안의 쉼표, 줄바꿈, 이중 따옴표('""')를 필드 값으로 읽고, CRLF와 LF 줄바꿈을
// 모두 허용한다. 마지막 줄바꿈 뒤의 빈 줄은 행으로 만들지 않는다.

/** CSV 문자열을 행과 필드의 2차원 배열로 바꾼다. 닫히지 않은 따옴표는 오류로 거부한다. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index += 2
        continue
      }
      if (char === '"') {
        quoted = false
      } else {
        field += char
      }
      index += 1
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      if (char === '\r' && text[index + 1] === '\n') {
        index += 1
      }
    } else {
      field += char
    }
    index += 1
  }
  if (quoted) {
    throw new Error('CSV의 따옴표가 닫히지 않았다.')
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/**
 * 첫 행을 열 이름으로 사용해 나머지 행을 열 이름별 객체로 바꾼다. 열 수가 머리글과 다른 행은 행 번호(머리글이
 * 1번째 행)를 포함한 오류로 거부한다.
 */
export function parseCsvRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text)
  if (header === undefined) {
    return []
  }
  return rows.map((row, index) => {
    if (row.length !== header.length) {
      throw new Error(
        `CSV의 ${index + 2}번째 행의 열 수(${row.length})가 머리글의 열 수(${header.length})와 다르다.`,
      )
    }
    return Object.fromEntries(header.map((name, column) => [name, row[column] ?? '']))
  })
}
