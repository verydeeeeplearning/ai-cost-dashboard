import { describe, expect, it } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  BillingCsvParser,
  MAX_BILLING_FILE_BYTES,
  MAX_BILLING_FILE_ROWS,
} from '@/infrastructure/import/billing-csv-parser'

const HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,note'
const encode = (text: string) => new TextEncoder().encode(text)
const parse = (text: string, columnMap?: Record<string, never>) =>
  new BillingCsvParser().parse({ bytes: encode(text), ...(columnMap ? { columnMap } : {}) })

function fileCodes(run: () => unknown): string[] {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(PlatformError)
    const platform = error as PlatformError
    expect(platform.code).toBe('INVALID_IMPORT')
    return platform.fieldErrors.map(({ path, code }) => `${path}:${code}`)
  }
  throw new Error('파일 오류가 발생하지 않았다.')
}

describe('공통 실적 CSV 파서(2C 7-1, Test 7.1)', () => {
  it('BOM·따옴표·값 안의 줄바꿈을 읽고, 실제 파일 줄 번호와 빈 선택 열을 유지한다', () => {
    // Arrange
    const text = [
      `﻿${HEADER}`,
      'org-1,2026-09-01,2026-09-02,cost,r1,reported_cost,12.5,USD,charge,"첫 줄',
      '둘째 줄"',
      'org-1,2026-09-02,2026-09-03,cost,r2,reported_cost,"1,000.25",USD,tax,',
    ].join('\r\n')

    // Act
    const parsed = parse(text)

    // Assert
    expect(parsed.rowErrors).toEqual([])
    expect(parsed.rows.map(({ rowNumber }) => rowNumber)).toEqual([2, 4])
    expect(parsed.rows[0]!.values).toMatchObject({
      externalAccountId: 'org-1',
      sourceRecordId: 'r1',
      note: '첫 줄\r\n둘째 줄',
      quantity: '',
    })
    expect(parsed.rows[1]!.values.amount).toBe('1,000.25')
  })

  it('열 수가 다른 행은 행 오류이고, 다른 행은 계속 읽는다', () => {
    // Act
    const parsed = parse(
      [
        HEADER,
        'org-1,2026-09-01,2026-09-02,cost,r1,reported_cost,1,USD,charge',
        'org-1,2026-09-02,2026-09-03,cost,r2,reported_cost,2,USD,charge,',
      ].join('\n'),
    )

    // Assert
    expect(parsed.rowErrors).toEqual([{ rowNumber: 2, code: 'COLUMN_COUNT' }])
    expect(parsed.rows.map(({ rowNumber }) => rowNumber)).toEqual([3])
  })

  it('개인정보·비밀 값 열은 열 대응과 관계없이 거부하고, 알 수 없는·중복·누락 열도 파일 오류다', () => {
    // Act and Assert
    expect(fileCodes(() => parse(`${HEADER},user_email\n`))).toEqual(['column.11:FORBIDDEN_COLUMN'])
    expect(
      fileCodes(() =>
        new BillingCsvParser().parse({
          bytes: encode(`${HEADER},API Key\nx`),
          columnMap: { 'API Key': 'note' },
        }),
      ),
    ).toEqual(['column.11:FORBIDDEN_COLUMN'])
    expect(fileCodes(() => parse(`${HEADER},project_name\n`))).toEqual(['column.11:UNKNOWN_COLUMN'])
    expect(fileCodes(() => parse(`${HEADER},amount\n`))).toEqual(['amount:DUPLICATE_COLUMN'])
    expect(fileCodes(() => parse('external_account_id,period_start\n'))).toEqual([
      'period_end:MISSING_COLUMN',
      'record_kind:MISSING_COLUMN',
      'source_record_id:MISSING_COLUMN',
    ])
  })

  it('공급업체 CSV의 머리글은 열 대응으로 공통 필드가 된다', () => {
    // Act
    const parsed = new BillingCsvParser().parse({
      bytes: encode(
        'Account,Start,End,Kind,Line ID,Cost Type,Cost (USD),Currency,Item\nacme,2026-09-01,2026-10-01,cost,L1,invoiced_cost,99.9,USD,charge\n',
      ),
      columnMap: {
        account: 'externalAccountId',
        ' Start ': 'periodStart',
        End: 'periodEnd',
        Kind: 'recordKind',
        'Line ID': 'sourceRecordId',
        'Cost Type': 'costKind',
        'Cost (USD)': 'amount',
        Currency: 'currency',
        Item: 'component',
      },
    })

    // Assert
    expect(parsed.rows[0]!.values).toMatchObject({
      externalAccountId: 'acme',
      periodEnd: '2026-10-01',
      costKind: 'invoiced_cost',
      amount: '99.9',
    })
  })

  it('2MiB 초과, 5,000행 초과, UTF-8이 아닌 파일, 빈 파일, 닫히지 않은 따옴표는 파일 전체를 거부한다', () => {
    // Arrange
    const row = 'org-1,2026-09-01,2026-09-02,cost,r,reported_cost,1,USD,charge,'
    const tooMany = [HEADER, ...Array.from({ length: MAX_BILLING_FILE_ROWS + 1 }, () => row)]

    // Act and Assert
    expect(
      fileCodes(() =>
        new BillingCsvParser().parse({ bytes: new Uint8Array(MAX_BILLING_FILE_BYTES + 1) }),
      ),
    ).toEqual(['file:FILE_TOO_LARGE'])
    expect(fileCodes(() => parse(tooMany.join('\n')))).toEqual(['file:TOO_MANY_ROWS'])
    expect(
      fileCodes(() => new BillingCsvParser().parse({ bytes: new Uint8Array([0xff, 0xfe, 0x41]) })),
    ).toEqual(['file:INVALID_ENCODING'])
    expect(fileCodes(() => parse('\n \n'))).toEqual(['file:EMPTY_FILE'])
    expect(fileCodes(() => parse(`${HEADER}\n`))).toEqual(['file:EMPTY_FILE'])
    expect(fileCodes(() => parse(`${HEADER}\n${row}"open`))).toEqual(['row.2:UNTERMINATED_QUOTE'])
  })
})
