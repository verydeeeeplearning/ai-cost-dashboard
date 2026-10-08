import { describe, expect, it } from 'vitest'
import {
  groupPublicApiCandidates,
  publicCandidateDraft,
} from '@/infrastructure/api-client/enterprise-public-price-api-client'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import type { TcaServerLedgerDraft } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
const row = (dimension: 'input_token' | 'output_token', extra = {}) => ({
  price: {
    id: dimension,
    scope: { kind: 'public' as const },
    logicalKey: dimension,
    modelId: 'api-model',
    optionId: 'api-model',
    provider: 'OpenRouter',
    channel: 'aggregator',
    region: null,
    currency: 'USD',
    conditions: {},
    effectiveFrom: null,
    effectiveUntil: null,
    effectiveDateStatus: 'unknown' as const,
    dimension,
    unitQuantity: '1',
    rate: dimension === 'input_token' ? '0.00000015' : '0.0000015',
    evidenceIds: ['raw'],
    conversionFxRevisionId: null,
    contentHash: 'a'.repeat(64),
    ...extra,
  },
  evidence: [
    {
      id: 'raw',
      sourceUrl: 'https://openrouter.ai/api/v1/models',
      observedAt: '2026-10-07T00:00:00Z',
      rawHash: 'b'.repeat(64),
    },
  ],
})
const data = (
  observations = [row('input_token'), row('output_token')],
): PublishedPriceObservationData => ({
  releaseId: 'fixed-release',
  scope: { kind: 'public' },
  observations,
  contentHash: 'c'.repeat(64),
})
const boundary = {
  name: '문의 초안',
  reportingCurrency: 'USD',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  categoryScope: [
    { categoryId: 'model_api', status: 'included', reason: null },
    { categoryId: 'personnel', status: 'included', reason: null },
  ],
  expectedInputs: [],
} as unknown as TcaServerLedgerDraft['boundary']
const refs = [
  {
    priceRevisionId: 'input_token',
    priceHash: 'a'.repeat(64),
    ref: {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: 'e-input',
      applicabilityRevisionId: 'a-input',
    },
  },
  {
    priceRevisionId: 'output_token',
    priceHash: 'a'.repeat(64),
    ref: {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: 'e-output',
      applicabilityRevisionId: 'a-output',
    },
  },
]
describe('고정 공개 API 후보를 같은 조건으로 묶고 가격 payload를 쓰기 요청에서 제외한다', () => {
  it('원문 입력·출력 단위를 정확히 환산하며 지역·적용일 미확인을 유지한다', () => {
    const c = groupPublicApiCandidates(data())[0]!
    expect(c.rates.input_token).toBe('0.15')
    expect(c.rates.output_token).toBe('1.5')
    expect(c.observations.map((o) => o.price.region)).toEqual([null, null])
  })
  it.each([{ region: 'ap-northeast-2' }, { conditions: { batch: true } }, { currency: 'KRW' }])(
    '다른 조건 %j의 출력 가격은 입력 가격과 섞지 않는다',
    (extra) => {
      const groups = groupPublicApiCandidates(
        data([row('input_token'), row('output_token', extra)]),
      )
      expect(groups).toHaveLength(2)
      expect(groups.every((g) => Object.keys(g.rates).length === 1)).toBe(true)
    },
  )
  it('없는 항목과 비발행 버전은 가격0이나 임의 후보로 채우지 않는다', () => {
    expect(groupPublicApiCandidates(data([]))).toEqual([])
    expect(
      groupPublicApiCandidates(data([row('input_token')]))[0]!.rates.output_token,
    ).toBeUndefined()
  })
  it('두 원문 행을 E02 바인딩과 합성 수량으로 저장하고 공수·재시도 필수 누락을 유지한다', () => {
    const candidate = groupPublicApiCandidates(data())[0]!
    const draft = publicCandidateDraft(candidate, boundary, refs, {
      requests: '20000',
      inputTokens: '2000',
      outputTokens: '500',
    })
    expect(draft.lines).toEqual([])
    expect(draft.publicRates?.map((x) => x.quantity)).toEqual(['40000000', '10000000'])
    expect(draft.publicRates?.[0]!.evidence).toEqual(refs[0]!.ref)
    expect(draft.publicRates?.[0]).not.toHaveProperty('rate')
    expect(draft.boundary.expectedInputs).toEqual(
      expect.arrayContaining([
        { key: 'human-review', categoryId: 'personnel', required: true },
        { key: 'retry-usage', categoryId: 'model_api', required: true },
      ]),
    )
    expect(() =>
      publicCandidateDraft(candidate, boundary, [{ ...refs[0]!, priceHash: 'd'.repeat(64) }], {
        requests: '20000',
        inputTokens: '2000',
        outputTokens: '500',
      }),
    ).toThrow()
  })
})
