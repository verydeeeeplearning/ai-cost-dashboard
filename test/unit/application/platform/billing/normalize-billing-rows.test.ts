import { describe, expect, it } from 'vitest'
import { normalizeBillingRows } from '@/application/platform/billing/normalize-billing-rows'
import {
  BILLING_FILE_FIELDS,
  type BillingFileField,
  type RawBillingRow,
} from '@/application/platform/ports/billing-file-parser'

function row(rowNumber: number, values: Partial<Record<BillingFileField, string>>): RawBillingRow {
  const empty = Object.fromEntries(BILLING_FILE_FIELDS.map((field) => [field, ''])) as Record<
    BillingFileField,
    string
  >
  return {
    rowNumber,
    values: {
      ...empty,
      externalAccountId: 'org-acme',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-02',
      recordKind: 'cost',
      sourceRecordId: `r${rowNumber}`,
      costKind: 'reported_cost',
      amount: '12.50',
      currency: 'USD',
      component: 'charge',
      ...values,
    },
  }
}

describe('실적 행의 정규화(2C 7-1, Task 7.2)', () => {
  it('비용 행은 10진 금액을 정규 표기로 바꾸고, 사용량 필드는 null이며, 선택 열의 참·거짓을 읽는다', () => {
    // Act
    const { records, fileIssues } = normalizeBillingRows([
      row(2, { amount: '12.50', taxIncluded: 'false', creditsIncluded: 'TRUE', modelId: 'gpt-5' }),
    ])

    // Assert
    expect(fileIssues).toEqual([])
    expect(records[0]).toMatchObject({
      rowNumber: 2,
      recordKey: 'org-acme|cost|reported_cost|2026-09-01|2026-09-02|r2',
      recordKind: 'cost',
      costKind: 'reported_cost',
      component: 'charge',
      grain: 'day',
      amount: '12.5',
      currency: 'USD',
      quantity: null,
      unit: null,
      modelId: 'gpt-5',
      taxIncluded: false,
      creditsIncluded: true,
      finalized: null,
      issues: [],
    })
  })

  it('사용량 행은 수량과 단위만 가지며, 비어 있는 금액을 0으로 채우지 않는다', () => {
    // Act
    const { records } = normalizeBillingRows([
      row(2, {
        recordKind: 'usage',
        costKind: '',
        amount: '',
        currency: '',
        component: '',
        quantity: '1200000.0',
        unit: 'input_tokens',
      }),
    ])

    // Assert
    expect(records[0]).toMatchObject({
      recordKey: 'org-acme|usage||2026-09-01|2026-09-02|r2',
      amount: null,
      currency: null,
      costKind: null,
      quantity: '1200000',
      unit: 'input_tokens',
      issues: [],
    })
  })

  it('계정·원본 행 ID가 없거나 참·거짓 값이 틀리면 행 문제이고, 같은 중복 키의 두 번째 행은 DUPLICATE_RECORD다', () => {
    // Act
    const { records } = normalizeBillingRows([
      row(2, { externalAccountId: '', sourceRecordId: '' }),
      row(3, { finalized: 'yes' }),
      row(4, { sourceRecordId: 'r3' }),
    ])

    // Assert
    expect(records.map(({ issues }) => issues.map(({ code }) => code))).toEqual([
      ['ACCOUNT_REQUIRED', 'SOURCE_RECORD_ID_REQUIRED'],
      ['BOOLEAN_INVALID'],
      ['DUPLICATE_RECORD'],
    ])
  })

  it('키 원문이나 이메일로 보이는 값은 저장하지 않고 SECRET_VALUE 행 문제로 표시한다', () => {
    // Act
    const { records } = normalizeBillingRows([
      row(2, { note: 'key sk-proj-AbCdEfGhIjKlMnOpQrStUv' }),
      row(3, { dimension: 'owner@example.com' }),
      row(4, { workspaceId: 'sk-ant-admin01-abcdefghijklmnop' }),
    ])

    // Assert
    expect(records.map(({ issues }) => issues)).toEqual([
      [{ field: 'note', code: 'SECRET_VALUE' }],
      [{ field: 'dimension', code: 'SECRET_VALUE' }],
      [{ field: 'workspace_id', code: 'SECRET_VALUE' }],
    ])
    expect(
      records.map(({ note, dimension, workspaceId }) => [note, dimension, workspaceId]),
    ).toEqual([
      [null, null, null],
      [null, null, null],
      [null, null, null],
    ])
  })

  it('한 파일에 계정·레코드 종류·비용 종류·집계 단위·통화가 섞이면 파일 문제다', () => {
    // Act
    const { fileIssues } = normalizeBillingRows([
      row(2, {}),
      row(3, { externalAccountId: 'org-other' }),
      row(4, {
        recordKind: 'usage',
        costKind: '',
        amount: '',
        currency: '',
        component: '',
        quantity: '1',
        unit: 'requests',
      }),
      row(5, { costKind: 'invoiced_cost', periodEnd: '2026-10-01', currency: 'EUR' }),
    ])

    // Assert
    expect(fileIssues.map(({ code }) => code)).toEqual([
      'FILE_MIXED_ACCOUNT',
      'FILE_MIXED_RECORD_KIND',
      'FILE_MIXED_COST_KIND',
      'FILE_MIXED_GRAIN',
      'FILE_MIXED_CURRENCY',
    ])
  })
})
