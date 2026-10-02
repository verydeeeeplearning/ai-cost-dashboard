import { describe, expect, it } from 'vitest'
import { comparisonBasisOf } from '@/application/platform/calculation/comparison-basis'
import { comparisonFactsOf } from '@/application/platform/use-cases/comparisons/comparison-mappers'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { changeDimensionsOf, comparabilityIssues } from '@/domain/platform/comparisons/comparison'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../../support/application'
import { input, releaseWithPrices } from '../../../../support/concrete-api'

const hasher = new Sha256Hasher()
async function prepared(scenario = input(), release = releaseWithPrices()) {
  return prepareScenario(scenario, {
    referenceData: new FakeReferenceDataRepository(release),
    hasher,
  })
}
async function basis(scenario = input()) {
  const value = await prepared(scenario)
  return comparisonBasisOf(value, reportOf(value), hasher)
}
async function run(scenario: ScenarioInput) {
  return new CalculateRevision({
    referenceData: new FakeReferenceDataRepository(releaseWithPrices()),
    hasher,
    catalogMetadata: {
      get: async () => ({
        releaseId: scenario.releaseId,
        scope: 'public' as const,
        status: 'published' as const,
        contentHash: 'a'.repeat(64),
        loadedAt: '2026-10-02',
      }),
    },
    timer: { nowMs: () => 0 },
  }).execute({
    id: 'run',
    organizationId: 'org',
    revisionId: 'rev',
    input: scenario,
    requestedBy: 'user',
    requestId: 'request',
    createdAt: new Date('2026-10-02'),
  })
}

describe('비교 근거 2의 수요·모델·가격·가정 분리', () => {
  it('가격 개정만 바꾸면 원본 수요·선택 해시는 같고 가격 해시만 달라진다', async () => {
    const before = await basis()
    const after = await basis(
      input({
        references: {
          ...input().references!,
          vendorPriceSelections: [{ optionId: 'api-alpha-groq', priceRevisionId: 'base-input' }],
        },
      }),
    )
    expect(before).toMatchObject({ basisVersion: 2 })
    expect(after.demandHash).toBe(before.demandHash)
    expect(after.selectionHash).toBe(before.selectionHash)
    expect(after.priceHash).not.toBe(before.priceHash)
    expect(after.assumptionHash).toBe(before.assumptionHash)
  })

  it('계산 ID만 달라도 같은 원본 가격은 가격 변경으로 표시하지 않는다', async () => {
    const before = await basis()
    const after = await basis(
      input({
        apiOptions: [{ id: 'same-price-alias', modelId: 'alpha', sourceOptionId: 'api-balanced' }],
        selection: { ...input().selection, chat: 'same-price-alias' },
        references: {
          ...input().references!,
          vendorPriceSelections: [{ optionId: 'same-price-alias', priceRevisionId: 'groq-input' }],
        },
      }),
    )
    expect(after.priceHash).toBe(before.priceHash)
    expect(after.selectionHash).not.toBe(before.selectionHash)
  })

  it('같은 계산 ID의 모델만 바꿔도 선택 변경이고 원본 수요는 같다', async () => {
    const beforePrepared = await prepared()
    const release = releaseWithPrices()
    const otherRelease = {
      ...release,
      options: release.options.map((row) =>
        row.kind === 'api' && row.priceSelection !== undefined
          ? {
              ...row,
              priceSelection: {
                query: { ...row.priceSelection.query, modelId: 'beta' },
                revisions: row.priceSelection.revisions.map((price) => ({
                  ...price,
                  modelId: 'beta',
                })),
              },
            }
          : row,
      ),
    }
    const afterPrepared = await prepared(
      input({
        apiOptions: [{ id: 'api-alpha-groq', modelId: 'beta', sourceOptionId: 'api-balanced' }],
      }),
      otherRelease,
    )
    const before = await comparisonBasisOf(beforePrepared, reportOf(beforePrepared), hasher)
    const after = await comparisonBasisOf(afterPrepared, reportOf(afterPrepared), hasher)
    expect(after.demandHash).toBe(before.demandHash)
    expect(after.selectionHash).not.toBe(before.selectionHash)
  })

  it('채택 규칙은 원본 수요 해시에서 분리하고 가정 변경으로 기록한다', async () => {
    const value = await prepared()
    const before = await comparisonBasisOf(value, reportOf(value), hasher)
    const withRule = {
      ...value,
      model: {
        ...value.model,
        input: input({
          adoptedImprovements: {
            contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
          },
        }),
      },
    }
    const after = await comparisonBasisOf(withRule, reportOf(value), hasher)
    expect(after.demandHash).toBe(before.demandHash)
    expect(after.assumptionHash).not.toBe(before.assumptionHash)
  })

  it('구형과 신형의 다른 해시 정의를 같은 원본 수요의 가정 변경으로 오인하지 않는다', async () => {
    const legacy = syntheticScenario({ references: input().references, schemaVersion: 5 })
    const before = await run({
      ...legacy,
      references: { ...legacy.references!, vendorPriceSelections: [] },
    })
    const after = await run(
      input({
        references: { ...input().references!, vendorPriceSelections: [] },
        selection: before.resultDocument!.scenario.selection,
        baselineSelection: before.resultDocument!.scenario.baselineSelection,
      }),
    )
    expect(before.status).toBe('completed')
    expect(after.status).toBe('completed')
    const left = comparisonFactsOf(before),
      right = comparisonFactsOf(after)
    expect(changeDimensionsOf(left, right)).toEqual(['engine'])
    expect(comparabilityIssues(left, right)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'DEMAND_CHANGED' })]),
    )
  })
})
