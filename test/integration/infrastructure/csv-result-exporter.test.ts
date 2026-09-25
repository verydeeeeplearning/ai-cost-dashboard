import { describe, expect, it } from 'vitest'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'

const exporter = new CsvResultExporter()

const contentOf = (rows: string[][]) =>
  exporter.exportTable({ columns: ['업무', '금액'], rows }, 'result').content

describe('CsvResultExporter', () => {
  it('UTF-8 BOM으로 시작하고 CRLF로 행을 구분한다', () => {
    // Act
    const file = exporter.exportTable(
      { columns: ['업무', '금액'], rows: [['채팅', '3600']] },
      'ai-cost-run-1',
    )

    // Assert
    expect(file).toEqual({
      fileName: 'ai-cost-run-1.csv',
      mimeType: 'text/csv;charset=utf-8',
      content: '﻿업무,금액\r\n채팅,3600\r\n',
    })
  })

  it('쉼표, 큰따옴표, 줄바꿈이 있는 값은 큰따옴표로 감싸고 큰따옴표를 두 번 쓴다', () => {
    expect(
      contentOf([
        ['a,b', 'say "hi"'],
        ['line\nbreak', ''],
      ]),
    ).toBe('﻿업무,금액\r\n"a,b","say ""hi"""\r\n"line\nbreak",\r\n')
  })

  it.each<[string, string]>([
    ['=SUM(A1:A2)', "'=SUM(A1:A2)"],
    ['+cmd', "'+cmd"],
    ['-cmd', "'-cmd"],
    ['@SUM(1)', "'@SUM(1)"],
    ['\tvalue', "'\tvalue"],
  ])('수식으로 해석될 수 있는 문자열 앞에 작은따옴표를 붙인다: %s', (value, expected) => {
    expect(contentOf([[value, '1']])).toBe(`﻿업무,금액\r\n${expected},1\r\n`)
  })

  it('숫자는 음수와 소수도 그대로 내보낸다', () => {
    expect(
      contentOf([
        ['차이', '-16440'],
        ['비율', '0.861635220126'],
      ]),
    ).toBe('﻿업무,금액\r\n차이,-16440\r\n비율,0.861635220126\r\n')
  })

  it('파일 이름에 사용할 수 없는 문자는 하이픈으로 바꾼다', () => {
    expect(exporter.exportTable({ columns: [], rows: [] }, 'ai cost/2026').fileName).toBe(
      'ai-cost-2026.csv',
    )
  })
})
