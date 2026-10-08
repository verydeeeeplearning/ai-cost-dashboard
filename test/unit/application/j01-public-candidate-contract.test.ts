import { describe, expect, it } from 'vitest'
import { readJ01PublicCandidates, J01_MODELS, j01Hash } from '../../support/j01-public-candidates'
import {
  priceRevisionOf,
  pricePerQuantity,
  type PriceRevision,
} from '@/domain/platform/catalog/price-revision'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { projectPublicPriceLine } from '@/application/tca/public-price-source'
import { fixture, id } from '../domain/tca/ledger-fixture'

async function prices() {
  const fixed = await readJ01PublicCandidates()
  return fixed.candidates.map((c, index) => {
    const { sourceRef, ...fields } = c.payload
    void sourceRef
    const payload = {
      ...fields,
      logicalKey: c.logicalKey,
      scope: { kind: 'public' as const },
      evidenceIds: [id(980)],
      conversionFxRevisionId: null,
    }
    return priceRevisionOf({
      ...payload,
      id: id(981 + index),
      dimension: fields.dimension as PriceRevision['dimension'],
      contentHash: j01Hash(payload),
    })
  })
}
describe('J01 기존 공개 가격 후보 계약과 미확인 상태', () => {
  it('실제 원문의 두 후보·경유 판매 경로·USD/1토큰 단위와 개정을 보존한다', async () => {
    const values = await prices()
    expect([...new Set(values.map((p) => p.modelId))]).toEqual([...J01_MODELS])
    expect(values.map((p) => pricePerQuantity(p, '1000000').toString())).toEqual([
      '0.15',
      '1.5',
      '3',
      '15',
    ])
    for (const p of values)
      expect(p).toMatchObject({
        provider: 'OpenRouter',
        channel: 'openrouter',
        region: null,
        unitQuantity: '1',
        currency: 'USD',
        effectiveFrom: null,
        effectiveDateStatus: 'unknown',
        market: { vendorChannel: 'aggregator' },
      })
  })
  it('지역 미확인을 서울 exact 가격으로 적용하지 않으며 적용일 미확인도 유지한다', async () => {
    const values = await prices(),
      p = values[0]!
    const query = {
      scope: p.scope,
      modelId: p.modelId,
      optionId: p.optionId,
      provider: p.provider,
      channel: p.channel,
      region: p.region,
      dimension: p.dimension,
      valuationDate: '2026-10-07',
      market: p.market,
    }
    expect(resolvePrice(query, values)).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_EFFECTIVE_DATE_UNKNOWN',
    })
    expect(resolvePrice({ ...query, region: 'ap-northeast-2' }, values)).toEqual({
      status: 'incomplete',
      code: 'PRICE_MISSING',
      candidateIds: [],
    })
    expect(resolvePrice({ ...query, market: { vendorChannel: 'direct' } }, values)).toMatchObject({
      code: 'PRICE_MISSING',
    })
  })
  it('2만 요청×합성 입력2천·출력5백 토큰은 부분금액을 남기고 전체 비용으로 확정하지 않는다', async () => {
    const values = await prices()
    const amounts = ['6', '15', '120', '150']
    for (const [index, p] of values.entries()) {
      const line = projectPublicPriceLine(p, {
        evidence: {
          scope: 'public',
          dataType: 'official_price',
          revisionId: id(990),
          applicabilityRevisionId: id(991),
        },
        quantity: p.dimension === 'input_token' ? '40000000' : '10000000',
        servicePeriod: fixture().boundary.period,
        cashDate: null,
        recognitionPolicy: 'as_reported',
        ownerRole: 'finance',
        scope: { kind: 'unallocated' },
        taxRecoverable: null,
      })
      expect(line.originalAmount.status).toBe('unknown')
      if (line.originalAmount.status !== 'unknown') throw new Error('적용일 미확인 oracle 필요')
      expect(line.originalAmount.reasonCode).toBe('PRICE_EFFECTIVE_DATE_UNCONFIRMED')
      expect(line.originalAmount.knownPartial?.amount.toString()).toBe(amounts[index])
      expect(line.provenance.syntheticDependency).toBe(true)
    }
  })
  it('원문에 명시한 무료0은 보존하고 가변 -1 가격은 후보에서 제외한다', async () => {
    const fixed = await readJ01PublicCandidates()
    expect(
      fixed.page.rows
        .filter((row) => row.values.modelId === 'stealth/space-bunny-alpha')
        .map((row) => row.values.rate),
    ).toEqual(['0', '0'])
    expect(fixed.page.skipped).toContainEqual(expect.objectContaining({ code: 'VARIABLE_PRICE' }))
    expect(fixed.page.rows.some((row) => row.values.modelId === 'typesafe/jev-router')).toBe(false)
  })
})
