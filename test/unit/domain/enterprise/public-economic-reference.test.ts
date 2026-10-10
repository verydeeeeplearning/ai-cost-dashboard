import { describe, expect, it } from 'vitest'
import {
  assessPublicEconomicReference,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'

const at = '2026-10-10T00:00:00.000Z'
const period = {
  start: '2026-10-01T00:00:00.000Z',
  end: '2026-11-01T00:00:00.000Z',
  timeZone: 'Asia/Seoul',
}
const sourceRevisionId = '00000000-0000-4000-8000-000000000101'
const metadata: PublicEconomicReferenceMetadata = {
  kind: 'korean_electricity',
  revisionId: 'fixture-tariff-v1',
  itemId: 'high-voltage-a',
  sourceRevisionId,
  sourceKind: 'official_price',
  publisher: '계산 시험용 공급자',
  sourceLocation: 'https://example.test/tariff',
  timestamps: { retrievedAt: at, publishedAt: '2026-09-25', observedAt: null },
  effectivePeriod: { ...period, start: '2026-09-01T00:00:00.000Z' },
  sourcePeriod: null,
  normalizedHash: 'a'.repeat(64),
  rawBytesHash: 'b'.repeat(64),
  parserVersion: 'tariff-test/1',
  unit: 'KRW_per_kWh',
  currency: 'KRW',
  syntheticDependency: false,
  conditions: {
    country: 'KR',
    contractType: 'general',
    voltage: 'high-a',
    tariffOption: 'I',
    season: 'autumn',
    timeBand: 'off_peak',
  },
  coverage: 'partial',
  missingScope: ['기본요금과 부가 항목은 별도 참조가 필요합니다.'],
}
const rights: EnterpriseSourceRightsRevision = {
  id: '00000000-0000-4000-8000-000000000102',
  entityId: '00000000-0000-4000-8000-000000000103',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'c'.repeat(64),
  createdAt: '2026-09-01T00:00:00.000Z',
  createdBy: '00000000-0000-4000-8000-000000000104',
  sourceKind: 'official_price',
  sourceRevisionId,
  checkedAt: '2026-09-01T00:00:00.000Z',
  evidenceLocation: 'https://example.test/fixture-permission',
  validFrom: null,
  validUntil: null,
  attribution: '산술 시험 fixture',
  restrictions: [],
  permissions: {
    read: 'allowed',
    store: 'allowed',
    process: 'allowed',
    internal_report: 'allowed',
    external_report: 'denied',
    redistribute: 'denied',
  },
}
const request = {
  purpose: 'cost_estimate' as const,
  period,
  expectedUnit: 'KRW_per_kWh',
  expectedCurrency: 'KRW',
  conditions: { country: 'KR', voltage: 'high-a' },
  temporalPolicy: 'effective_period' as const,
  use: 'internal_report' as const,
}
const current = { at, state: 'available' as const, rights }

describe('공개 경제 자료의 적용 조건', () => {
  it('같은 조건의 공개 요금은 추정에만 적용하고 부분 범위를 보존한다', () => {
    const result = assessPublicEconomicReference(metadata, request, current)
    expect(result).toMatchObject({
      status: 'usable_estimate',
      canEstimate: true,
      customerFactsConfirmed: false,
      automaticPublicationAllowed: false,
      coverage: 'partial',
    })
    expect(result.missingScope).toEqual(metadata.missingScope)
  })
  it('오늘 조회한 과거 요금은 효력 밖 기간에 적용하지 않는다', () => {
    const result = assessPublicEconomicReference(
      {
        ...metadata,
        effectivePeriod: {
          ...period,
          start: '2024-01-01T00:00:00.000Z',
          end: '2025-01-01T00:00:00.000Z',
        },
      },
      request,
      current,
    )
    expect(result).toMatchObject({ status: 'reference_only', canEstimate: false })
    expect(result.reasons).toContain('OUTSIDE_EFFECTIVE_PERIOD')
  })
  it('전기요금의 계약·전압·시간대 누락을 임의 기본값으로 채우지 않는다', () => {
    for (const field of ['contractType', 'voltage', 'timeBand']) {
      const result = assessPublicEconomicReference(
        { ...metadata, conditions: { ...metadata.conditions, [field]: null } },
        request,
        current,
      )
      expect(result.canEstimate).toBe(false)
      expect(result.missingConditions).toContain(field)
    }
  })
  it('해외 운영 조건·다른 단위·다른 통화를 국내 요금으로 조용히 바꾸지 않는다', () => {
    const result = assessPublicEconomicReference(
      metadata,
      {
        ...request,
        expectedUnit: 'USD_per_gpu_hour',
        expectedCurrency: 'USD',
        conditions: { country: 'US' },
      },
      current,
    )
    expect(result.reasons).toEqual(
      expect.arrayContaining(['UNIT_MISMATCH', 'CURRENCY_MISMATCH', 'CONDITION_MISMATCH']),
    )
    expect(result.canEstimate).toBe(false)
  })
  it('권리가 없거나 철회되면 계산을 허용하지 않고 과거 metadata를 변경하지 않는다', () => {
    const before = JSON.stringify(metadata)
    expect(
      assessPublicEconomicReference(metadata, request, { ...current, rights: null }).reasons,
    ).toContain('RIGHTS_UNCONFIRMED')
    expect(
      assessPublicEconomicReference(metadata, request, { ...current, state: 'withdrawn' }).status,
    ).toBe('unavailable')
    expect(JSON.stringify(metadata)).toBe(before)
  })
  it('다른 원천의 권리와 현재 만료된 권리를 재사용하지 않는다', () => {
    expect(
      assessPublicEconomicReference(metadata, request, {
        ...current,
        rights: { ...rights, sourceRevisionId: 'another-source' },
      }).reasons,
    ).toContain('RIGHTS_BINDING_MISMATCH')
    expect(
      assessPublicEconomicReference(metadata, request, {
        ...current,
        rights: { ...rights, validUntil: at },
      }).canEstimate,
    ).toBe(false)
    expect(
      assessPublicEconomicReference(metadata, { ...request, use: 'external_report' }, current)
        .canEstimate,
    ).toBe(false)
  })
  it('전기요금의 효력은 snapshot 가정으로 우회하지 못한다', () => {
    const result = assessPublicEconomicReference(
      { ...metadata, effectivePeriod: null },
      { ...request, temporalPolicy: 'snapshot_reference' },
      current,
    )
    expect(result.reasons).toContain('EFFECTIVE_PERIOD_UNCONFIRMED')
  })
  it('벤치마크를 고객 품질이나 공급 가용성으로 채택하지 않는다', () => {
    for (const purpose of ['customer_quality', 'provider_availability'] as const) {
      expect(
        assessPublicEconomicReference(
          { ...metadata, kind: 'benchmark', sourceKind: 'public_benchmark' },
          { ...request, purpose },
          { ...current, rights: { ...rights, sourceKind: 'public_benchmark' } },
        ).reasons,
      ).toContain('PURPOSE_NOT_SUPPORTED')
    }
  })
  it('누락 자료는 0으로 바꾸지 않고 미확보 상태를 반환한다', () => {
    expect(assessPublicEconomicReference(null, request, current)).toMatchObject({
      status: 'unavailable',
      canEstimate: false,
      reasons: ['REFERENCE_NOT_FOUND'],
    })
  })
  it('잘못된 날짜·변동 별칭·합성 자료를 공개 고정 참조로 받지 않는다', () => {
    for (const value of [
      { ...metadata, revisionId: 'latest' },
      { ...metadata, timestamps: { ...metadata.timestamps, publishedAt: '2026-02-30' } },
      { ...metadata, syntheticDependency: true },
      { ...metadata, values: { hiddenAmount: '100' } },
      { ...metadata, timestamps: {} },
    ])
      expect(() =>
        assessPublicEconomicReference(value as PublicEconomicReferenceMetadata, request, current),
      ).toThrow()
  })
  it('대체된 고정 출처는 유효 기간과 현재 권리가 맞으면 경고와 함께 재사용한다', () => {
    const result = assessPublicEconomicReference(metadata, request, {
      ...current,
      state: 'superseded',
    })
    expect(result.canEstimate).toBe(true)
    expect(result.warnings).toContain('SOURCE_SUPERSEDED')
  })
})
