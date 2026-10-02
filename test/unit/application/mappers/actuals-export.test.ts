import { describe, expect, it } from 'vitest'
import { actualsExportTable } from '@/application/mappers/actuals-export'
import { ACTUALS_IMPORT_ID, actualsSummary, periodActuals } from '../../../support/actuals'

describe('예산 대비 실적 내려받기 표(2C 7-9, Test 7.25)', () => {
  it('기간 행·합계·미배분 행에 같은 DTO의 금액과 자료 ID·범위·환율·완전성 기준을 기록하고, 자료가 없는 금액은 0이 아닌 빈 칸이다', () => {
    // Arrange
    const summary = actualsSummary({
      budgetCurrency: 'KRW',
      conversionPolicy: {
        budgetAmounts: 'display',
        rate: { from: 'USD', to: 'KRW', rate: '1400', asOf: '2026-09-30' },
      },
      periods: [
        periodActuals({
          converted: '112000',
          budget: '140000',
          difference: '-28000',
          changeRate: '-0.2',
        }),
        periodActuals({
          periodId: 'Y2',
          label: '2년차',
          start: '2026-08-01',
          end: '2026-09-01',
          status: 'partial_data',
          budget: '0',
          actuals: [],
          converted: null,
          difference: null,
          changeRate: null,
          missingDays: 3,
          reasons: ['MISSING_DAYS'],
        }),
      ],
      total: {
        budget: '140000',
        converted: '112000',
        difference: null,
        changeRate: null,
        reasons: ['MISSING_DAYS'],
      },
      completeness: 'partial',
    })

    // Act
    const table = actualsExportTable(summary)

    // Assert
    const column = (name: string) => table.columns.indexOf(name)
    const rows = table.rows
    expect(column('기간')).toBeGreaterThanOrEqual(0)
    expect(rows.map((row) => row[column('기간')])).toEqual(['1년차', '2년차', '합계', '미배분'])
    expect(rows[0]![column('예산')]).toBe('140000')
    expect(rows[0]![column('원통화 실적')]).toBe('USD 80')
    expect(rows[0]![column('환산 실적')]).toBe('112000')
    expect(rows[1]![column('상태')]).toBe('일부 자료')
    expect(rows[1]![column('사유')]).toBe('자료가 없는 날')
    expect(rows[1]![column('환산 실적')]).toBe('')
    expect(rows[1]![column('차이')]).toBe('')
    expect(rows[1]![column('빠진 날')]).toBe('3')
    expect(rows[2]![column('차이')]).toBe('')
    expect(rows[3]![column('원통화 실적')]).toBe('USD 5')
    for (const row of rows) {
      expect(row[column('자료 지문')]).toBe(summary.dataFingerprint)
      expect(row[column('예산 통화')]).toBe('KRW')
      expect(row[column('비용 종류')]).toBe('공급업체 보고 비용')
      expect(row[column('비용 범위')]).toBe('사용 요금, 크레딧 · 예산 전체와 같은 범위')
      expect(row[column('고정 환율')]).toBe('1 USD = 1400 KRW (2026-09-30)')
      expect(row[column('자료 ID')]).toBe(ACTUALS_IMPORT_ID)
      expect(row[column('완전성')]).toBe('일부 자료')
      expect(row[column('기준일')]).toBe('2026-10-01')
    }
  })
})
