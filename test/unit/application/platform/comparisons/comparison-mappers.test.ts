import { describe, expect, it } from 'vitest'
import type { ResultCostDto } from '@/application/dtos/result-document'
import type { StoredRun } from '@/application/platform/ports/project-repositories'
import {
  comparisonFactsOf,
  costValueOf,
  fingerprintOf,
} from '@/application/platform/use-cases/comparisons/comparison-mappers'

function run(overrides: Partial<StoredRun> = {}): StoredRun {
  return {
    id: 'run-1',
    organizationId: 'org-1',
    revisionId: 'rev-1',
    calculationKey: 'run-0000000000000001',
    status: 'completed',
    completeness: 'complete',
    resultDocument: null,
    createdAt: new Date('2026-09-30T00:00:00Z'),
    manifest: null,
    engineVersion: '1.3.0',
    engineArtifactHash: 'development',
    catalogReleaseId: 'catalog-a',
    inputHash: null,
    resultSchemaVersion: 1,
    resultHash: null,
    resultSummary: null,
    comparisonBasis: null,
    resultSizeBytes: null,
    failureCode: null,
    durationMs: 1,
    requestedBy: 'user-1',
    requestId: 'request-1',
    ...overrides,
  }
}

function cost(overrides: Partial<ResultCostDto>): ResultCostDto {
  return {
    status: 'calculated',
    amount: '10',
    currency: 'USD',
    original: null,
    reasonCode: null,
    missingFields: [],
    knownPartial: null,
    ...overrides,
  }
}

describe('비교 매퍼(3-5)', () => {
  it('manifest가 없는 이전 실행은 계산 버전을 공개 가격 버전으로 사용하고, 계약 가격은 없음으로 본다', () => {
    // Act
    const facts = comparisonFactsOf(run())

    // Assert
    expect(facts.prices).toEqual({
      catalogReleaseId: 'catalog-a',
      publicReleaseId: 'catalog-a',
      contractReleaseId: null,
    })
    expect(facts.basis).toBeNull()
  })

  it('manifest의 공개·계약 가격 버전을 사용한다', () => {
    // Act
    const facts = comparisonFactsOf(
      run({ manifest: { publicReleaseId: 'public-b', contractReleaseId: 'contract-c' } }),
    )

    // Assert
    expect(facts.prices).toEqual({
      catalogReleaseId: 'catalog-a',
      publicReleaseId: 'public-b',
      contractReleaseId: 'contract-c',
    })
  })

  it('비교 기준이 없는 실행의 fingerprint는 가정·수요 해시를 없음으로 기록한다', () => {
    // Act
    const fingerprint = fingerprintOf(run())

    // Assert
    expect(fingerprint).toMatchObject({ assumptionHash: null, demandHash: null, resultHash: null })
  })

  it('수요 해시가 없는 이전 비교 기준은 수요 해시를 없음으로 기록한다', () => {
    // Act
    const fingerprint = fingerprintOf(run({ comparisonBasis: { assumptionHash: 'a'.repeat(64) } }))

    // Assert
    expect(fingerprint).toMatchObject({ assumptionHash: 'a'.repeat(64), demandHash: null })
  })

  it.each([
    [
      '표시 통화로 환산한 금액은 원래 계산 통화 금액을 사용한다',
      cost({ currency: 'KRW', amount: '13500', original: { amount: '10', currency: 'USD' } }),
      { status: 'calculated', amount: '10' },
    ],
    ['계산 통화 금액은 그대로 사용한다', cost({}), { status: 'calculated', amount: '10' }],
    [
      '계산 통화 금액을 찾지 못하면 미산정으로 본다',
      cost({ currency: 'EUR' }),
      { status: 'unknown', reasonCode: 'MISSING_PRICE' },
    ],
    [
      '사유가 없는 미산정은 가격 없음 사유를 사용한다',
      cost({ status: 'unknown', amount: null, currency: null }),
      { status: 'unknown', reasonCode: 'MISSING_PRICE' },
    ],
    [
      '미산정은 사유를 유지한다',
      cost({ status: 'unknown', amount: null, currency: null, reasonCode: 'NO_THROUGHPUT' }),
      { status: 'unknown', reasonCode: 'NO_THROUGHPUT' },
    ],
    [
      '사유가 없는 적용 불가는 가격 없음 사유를 사용한다',
      cost({ status: 'not_applicable', amount: null, currency: null }),
      { status: 'not_applicable', reasonCode: 'MISSING_PRICE' },
    ],
    [
      '적용 불가는 사유를 유지한다',
      cost({
        status: 'not_applicable',
        amount: null,
        currency: null,
        reasonCode: 'ALL_COMPONENTS_NOT_APPLICABLE',
      }),
      { status: 'not_applicable', reasonCode: 'ALL_COMPONENTS_NOT_APPLICABLE' },
    ],
  ] as const)('%s', (_, input, expected) => {
    // Act
    const value = costValueOf(input, 'USD')

    // Assert
    expect(value.status).toBe(expected.status)
    if ('amount' in expected && value.status === 'calculated')
      expect(value.value.amount.toString()).toBe(expected.amount)
    if ('reasonCode' in expected && value.status !== 'calculated')
      expect(value.reasonCode).toBe(expected.reasonCode)
  })
})
