import { describe, expect, it } from 'vitest'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { decisionFxReferenceFromPublicReference } from '@/application/enterprise/mappers/decision-fx-reference'
import { convertDecisionCosts } from '@/domain/enterprise/decision-currency-conversion'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { costPeriod } from '../../../support/labor-and-fx'
describe('Main의 고정 환율 참조 재사용', () => {
  it('실제 번들의 날짜·정규화 hash·원문 단위를 보존해 10 USD를 환산합니다', async () => {
    const raw = await new BundledEnterprisePublicEvidenceReader().readFixed({
      kind: 'exchange_rate',
      revisionId: '2026-06-workbook',
      currency: 'KRW',
    })
    if (!raw) throw new Error('고정 참조 없음')
    const reference = decisionFxReferenceFromPublicReference(raw)
    expect(reference).toMatchObject({
      id: '2026-06-workbook:KRW',
      contentHash: raw.normalizedHash,
      asOf: '2026-09-25',
      from: 'USD',
      to: 'KRW',
      baseUnits: '1',
      quoteAmount: '1355.05',
      syntheticDependency: false,
    })
    const result = convertDecisionCosts({
      reportingCurrency: 'KRW',
      asOf: '2026-09-25',
      period: costPeriod,
      references: [reference],
      syntheticDependency: true,
      lines: [
        {
          id: 'fixed-usd',
          currency: 'USD',
          cost: calculatedCost(Money.of(Decimal.parse('10'), 'USD')),
        },
      ],
    })
    expect(result.amount).toBe('13550.5')
    expect(raw.rights).toBe('unconfirmed')
  })
  it('다른 자료군과 누락·다른 단위의 자료를 환율로 취급하지 않습니다', async () => {
    const raw = await new BundledEnterprisePublicEvidenceReader().readFixed({
      kind: 'exchange_rate',
      revisionId: '2026-06-workbook',
      currency: 'KRW',
    })
    if (!raw) throw new Error('고정 참조 없음')
    expect(() => decisionFxReferenceFromPublicReference({ ...raw, kind: 'gpu_price' })).toThrow()
    expect(() =>
      decisionFxReferenceFromPublicReference({
        ...raw,
        conditions: { ...raw.conditions, unit: 'USD_per_GPU_hour' },
      }),
    ).toThrow()
    expect(() => decisionFxReferenceFromPublicReference({ ...raw, values: {} })).toThrow()
  })
})
