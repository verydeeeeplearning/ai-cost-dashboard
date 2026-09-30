import { describe, expect, it } from 'vitest'
import {
  MAX_PRICE_FILE_BYTES,
  MAX_PRICE_FILE_ROWS,
  ReferencePriceFileParser,
} from '@/infrastructure/import/reference-price-file-parser'
import { tokenizeCsv } from '@/infrastructure/import/csv-tokenizer'

const HEADER =
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,region,effective_from,source_ref'
const row = (overrides: Partial<Record<string, string>> = {}) => {
  const values: Record<string, string> = {
    provider: 'OpenAI',
    channel: 'native_api',
    model_id: 'gpt-5-4',
    dimension: 'input_token',
    unit_quantity: '1000000',
    rate: '2.50',
    currency: 'USD',
    region: '',
    effective_from: '2026-09-01',
    source_ref: 'https://developers.openai.com/api/docs/pricing',
    ...overrides,
  }
  return HEADER.split(',')
    .map((name) => values[name] ?? '')
    .join(',')
}
const encode = (text: string) => new TextEncoder().encode(text)
const parse = (text: string) =>
  new ReferencePriceFileParser().parse({ format: 'csv', bytes: encode(text) })

describe('공통 CSV 구분', () => {
  it('인용한 쉼표·줄바꿈·이중 따옴표를 값으로 읽고, 각 행의 시작 줄 번호를 기록한다', () => {
    // Act
    const rows = tokenizeCsv('a,b\r\n"x, y","첫 줄\n둘째 줄"\n"따옴표 ""안""",z\n')

    // Assert
    expect(rows).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['x, y', '첫 줄\n둘째 줄'] },
      { line: 4, cells: ['따옴표 "안"', 'z'] },
    ])
  })

  it('닫히지 않은 따옴표는 시작 줄 번호와 함께 구문 오류로 알린다', () => {
    // Act and Assert
    expect(() => tokenizeCsv('a,b\n"열린 값,c\n')).toThrow(
      expect.objectContaining({ code: 'UNTERMINATED_QUOTE', line: 2, record: 2 }),
    )
  })
})

describe('가격 파일 파서(CSV)', () => {
  it('BOM과 빈 행을 무시하고, 여러 줄 값이 있어도 파일의 실제 시작 줄 번호를 행 번호로 사용한다', () => {
    // Arrange
    const text = `﻿${HEADER}\n\n${row()}\n${row({ source_ref: '"공식 가격표\n2026-09 확인"', rate: '0' })}\n${row({ dimension: 'output_token', rate: '10' })}\n`

    // Act
    const parsed = parse(text)

    // Assert
    expect(parsed.rowErrors).toEqual([])
    expect(parsed.rows.map((item) => item.rowNumber)).toEqual([3, 4, 6])
    expect(parsed.rows[1]!.values).toMatchObject({
      rate: '0',
      sourceRef: '공식 가격표\n2026-09 확인',
    })
    expect(parsed.rows[0]!.values).toMatchObject({
      provider: 'OpenAI',
      channel: 'native_api',
      modelId: 'gpt-5-4',
      dimension: 'input_token',
      unitQuantity: '1000000',
      rate: '2.50',
      currency: 'USD',
      region: '',
      effectiveFrom: '2026-09-01',
    })
  })

  it('열 개수가 다른 행은 행 오류로 표시하고, 나머지 행은 읽는다', () => {
    // Act
    const parsed = parse(`${HEADER}\n${row()}\nOpenAI,native_api\n${row({ rate: '3' })}\n`)

    // Assert
    expect(parsed.rows.map((item) => item.rowNumber)).toEqual([2, 4])
    expect(parsed.rowErrors).toEqual([{ rowNumber: 3, code: 'COLUMN_COUNT' }])
  })

  it.each([
    ['필수 열 누락', 'provider,channel,dimension,unit_quantity,rate,currency', 'MISSING_COLUMN'],
    [
      '같은 열 중복',
      'provider,channel,model_id,dimension,unit_quantity,rate,currency,rate',
      'DUPLICATE_COLUMN',
    ],
    [
      '알 수 없는 열',
      'provider,channel,model_id,dimension,unit_quantity,rate,currency,discount',
      'UNKNOWN_COLUMN',
    ],
    [
      '금지 열(이메일)',
      'provider,channel,model_id,dimension,unit_quantity,rate,currency,contact_email',
      'FORBIDDEN_COLUMN',
    ],
    [
      '금지 열(API 키)',
      'provider,channel,model_id,dimension,unit_quantity,rate,currency,api_key',
      'FORBIDDEN_COLUMN',
    ],
  ])('%s는 파일 전체를 거부한다', (_name, header, code) => {
    // Act and Assert
    expect(() => parse(`${header}\n`)).toThrow(
      expect.objectContaining({
        code: 'INVALID_IMPORT',
        fieldErrors: expect.arrayContaining([expect.objectContaining({ code })]),
      }),
    )
  })

  it('금지 열의 값은 오류 정보에 포함하지 않는다', () => {
    // Act
    let details = ''
    try {
      parse(
        'provider,channel,model_id,dimension,unit_quantity,rate,currency,api_key\nA,b,c,input_token,1,1,USD,sk-secret-value\n',
      )
    } catch (error) {
      details = JSON.stringify(error)
    }

    // Assert
    expect(details).toContain('FORBIDDEN_COLUMN')
    expect(details).not.toContain('sk-secret-value')
  })

  it(`${MAX_PRICE_FILE_BYTES}바이트(2MiB)를 넘는 파일과 ${MAX_PRICE_FILE_ROWS}행을 넘는 파일을 거부한다`, () => {
    // Arrange
    const tooLarge = new Uint8Array(MAX_PRICE_FILE_BYTES + 1).fill(0x61)
    const tooManyRows = `${HEADER}\n${Array.from({ length: MAX_PRICE_FILE_ROWS + 1 }, () => row()).join('\n')}\n`
    const limitRows = `${HEADER}\n${Array.from({ length: MAX_PRICE_FILE_ROWS }, () => row()).join('\n')}\n`

    // Act and Assert
    expect(() => new ReferencePriceFileParser().parse({ format: 'csv', bytes: tooLarge })).toThrow(
      expect.objectContaining({
        fieldErrors: [expect.objectContaining({ code: 'FILE_TOO_LARGE' })],
      }),
    )
    expect(() => parse(tooManyRows)).toThrow(
      expect.objectContaining({
        fieldErrors: [expect.objectContaining({ code: 'TOO_MANY_ROWS' })],
      }),
    )
    expect(parse(limitRows).rows).toHaveLength(MAX_PRICE_FILE_ROWS)
  })

  it('UTF-8이 아닌 바이트와 머리글이 없는 파일을 거부한다', () => {
    // Act and Assert
    expect(() =>
      new ReferencePriceFileParser().parse({
        format: 'csv',
        bytes: Uint8Array.from([0xff, 0xfe, 0x00]),
      }),
    ).toThrow(
      expect.objectContaining({
        fieldErrors: [expect.objectContaining({ code: 'INVALID_ENCODING' })],
      }),
    )
    expect(() => parse('\n\n')).toThrow(
      expect.objectContaining({ fieldErrors: [expect.objectContaining({ code: 'EMPTY_FILE' })] }),
    )
  })
})

describe('가격 파일 파서(JSON)', () => {
  it('형식 버전 1의 prices 배열을 읽고, 항목 순서를 행 번호로 사용한다', () => {
    // Arrange
    const document = {
      formatVersion: 1,
      prices: [
        {
          provider: 'Anthropic',
          channel: 'native_api',
          modelId: 'claude-sonnet-4-6',
          dimension: 'output_token',
          unitQuantity: '1000000',
          rate: '15',
          currency: 'USD',
          conditions: { batch: true },
        },
      ],
    }

    // Act
    const parsed = new ReferencePriceFileParser().parse({
      format: 'json',
      bytes: encode(JSON.stringify(document)),
    })

    // Assert
    expect(parsed.rows).toEqual([
      {
        rowNumber: 1,
        values: expect.objectContaining({ modelId: 'claude-sonnet-4-6', batch: 'true' }),
      },
    ])
  })

  it('알 수 없는 필드, 숫자 형식의 가격, 다른 형식 버전은 거부한다', () => {
    // Arrange
    const base = {
      provider: 'A',
      channel: 'native_api',
      modelId: 'm',
      dimension: 'input_token',
      unitQuantity: '1',
      rate: '1',
      currency: 'USD',
    }
    const parseJson = (value: unknown) =>
      new ReferencePriceFileParser().parse({
        format: 'json',
        bytes: encode(JSON.stringify(value)),
      })

    // Act and Assert
    for (const document of [
      { formatVersion: 1, prices: [{ ...base, discount: '10%' }] },
      { formatVersion: 1, prices: [{ ...base, rate: 1 }] },
      { formatVersion: 2, prices: [base] },
      { formatVersion: 1, prices: [{ ...base, apiKey: 'sk-secret' }] },
    ])
      expect(() => parseJson(document)).toThrow(expect.objectContaining({ code: 'INVALID_IMPORT' }))
  })
})
