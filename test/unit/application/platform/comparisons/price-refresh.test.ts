import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ENGINE_VERSION } from '@/application/engine-version'
import { comparisonBasisOf } from '@/application/platform/calculation/comparison-basis'
import { ForkWithNewPrices } from '@/application/platform/use-cases/scenarios/fork-with-new-prices'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { Decimal } from '@/domain/value-objects/decimal'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
} from '../../../../support/application'
import { createProjectFakes } from '../../../../support/platform-project-fakes'

const hasher = new Sha256Hasher()
const baseRelease = syntheticRelease()
/** 가격 버전만 다른 새 공개 버전이다. */
const priceRelease = syntheticRelease({ releaseId: 'synthetic-release-2', title: '새 가격' })
/** 환율도 함께 바뀐 새 공개 버전이다. */
const fxRelease = syntheticRelease({
  releaseId: 'synthetic-release-fx',
  title: '새 가격과 환율',
  exchangeRates: [{ ...baseRelease.exchangeRates[0]!, rate: Decimal.parse('1500') }],
})

const references = (publicReleaseId: string) => ({
  publicReleaseId,
  contractReleaseId: null,
  contractPolicy: 'public_only' as const,
  valuationDate: '2026-09-30',
  exchangeRateRevisionId: null,
  throughputSelections: [],
})

async function basisOf(input: ScenarioInput) {
  const referenceData = new FakeReferenceDataRepository(baseRelease, priceRelease, fxRelease)
  const prepared = await prepareScenario(input, {
    referenceData,
    hasher,
    benchmarks: { get: async () => null } as never,
    candidates: { get: async () => null } as never,
  })
  return comparisonBasisOf(prepared, reportOf(prepared), hasher)
}

describe('비교 기준의 가격·비가격 분리(3-4)', () => {
  it('형식 5의 공개 가격 버전만 바꾸면 비가격 fingerprint와 수요 fingerprint가 같다', async () => {
    // Arrange
    const before = syntheticScenario({
      schemaVersion: 5,
      references: references('synthetic-release'),
    })
    const after = {
      ...before,
      releaseId: 'synthetic-release-2',
      references: references('synthetic-release-2'),
    }

    // Act
    const [left, right] = await Promise.all([basisOf(before), basisOf(after)])

    // Assert
    expect(right.assumptionHash).toBe(left.assumptionHash)
    expect(right.demandHash).toBe(left.demandHash)
  })

  it.each([
    ['사용자 환율', { displayCurrency: 'KRW', exchangeRate: '1500' }],
    [
      '기간별 직원 수',
      {
        periods: [
          { periodId: 'Y1', employees: '2000' },
          { periodId: 'Y2', employees: '1500' },
        ],
      },
    ],
  ] as const)('%s이 바뀌면 비가격 fingerprint와 수요 fingerprint가 다르다', async (_, change) => {
    // Arrange
    const before = syntheticScenario({ displayCurrency: 'KRW' })

    // Act
    const [left, right] = await Promise.all([
      basisOf(before),
      basisOf({ ...before, ...change } as ScenarioInput),
    ])

    // Assert
    expect(right.assumptionHash).not.toBe(left.assumptionHash)
    expect(right.demandHash).not.toBe(left.demandHash)
  })

  it('기준정보 환율이 바뀐 새 버전은 가격 외에 비가격 fingerprint도 달라진다', async () => {
    // Arrange
    const before = syntheticScenario({ displayCurrency: 'KRW' })

    // Act
    const [left, right] = await Promise.all([
      basisOf(before),
      basisOf({ ...before, releaseId: 'synthetic-release-fx' }),
    ])

    // Assert
    expect(right.assumptionHash).not.toBe(left.assumptionHash)
  })

  it('선택 조합만 바꾸면 수요 fingerprint는 같고 비가격 fingerprint는 다르다', async () => {
    // Arrange
    const before = syntheticScenario()
    const after = { ...before, selection: { ...before.selection, analysis: 'api-balanced' } }

    // Act
    const [left, right] = await Promise.all([basisOf(before), basisOf(after)])

    // Assert
    expect(right.assumptionHash).not.toBe(left.assumptionHash)
    expect(right.demandHash).toBe(left.demandHash)
  })
})

/** 조직 계약 가격 버전이다. 시험 저장소에는 범위 구분이 없으므로 공개 버전과 같은 저장소에 둔다. */
const contractReleases = ['contract-release', 'contract-release-2'].map((releaseId) =>
  syntheticRelease({ releaseId, title: releaseId }),
)

async function setup(input: ScenarioInput = syntheticScenario()) {
  const f = createProjectFakes(
    ['admin'],
    [baseRelease, priceRelease, fxRelease, ...contractReleases],
  )
  const scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input }, tx, null), tx),
  )
  const forkWithNewPrices = new ForkWithNewPrices({
    unitOfWork: f.unitOfWork,
    ids: f.ids,
    writer: f.writer,
    hasher: f.hasher,
    timer: { nowMs: () => 0 },
    benchmarks: f.benchmarks,
    candidates: f.candidates,
  })
  return { ...f, saved, forkWithNewPrices }
}

describe('가격 갱신 복제(UC24, 3-4)', () => {
  it('원본의 수요·환율·성능·범위를 유지하고 가격 버전만 바꾼 복제를 저장하며, 변경 종류는 price_refresh다', async () => {
    // Arrange
    const f = await setup()

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '새 가격 반영',
      publicReleaseId: 'synthetic-release-2',
    })

    // Assert
    expect(result.scenario.forkedFrom).toMatchObject({ purpose: 'price_refresh' })
    expect(result.revision.input).toEqual({
      ...(f.saved.revision.input as ScenarioInput),
      releaseId: 'synthetic-release-2',
    })
    expect(result.comparison).toEqual({
      kind: 'price_refresh',
      dimensions: ['price'],
      sourceRunId: f.saved.run.id,
      engineBaselineRunId: null,
      baselineRunId: f.saved.run.id,
      targetRunId: result.run.id,
      issues: [],
    })
    expect(f.identity.auditEvents.map((event) => event.action)).toContain('scenario.forked')
  })

  it('형식 5 시나리오는 공개·계약 가격 ID만 바꾸고 평가일·환율 개정·성능 선택을 유지한다', async () => {
    // Arrange
    const input = syntheticScenario({
      schemaVersion: 5,
      references: references('synthetic-release'),
    })
    const f = await setup(input)

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '새 가격 반영',
      publicReleaseId: 'synthetic-release-2',
    })

    // Assert
    expect(result.revision.input).toEqual({
      ...(f.saved.revision.input as ScenarioInput),
      releaseId: 'synthetic-release-2',
      references: references('synthetic-release-2'),
    })
    expect(result.comparison.kind).toBe('price_refresh')
  })

  it('새 버전의 환율도 바뀌면 mixed_change와 NON_PRICE_CHANGE를 반환하고, 가격 효과로 표시하지 않는다', async () => {
    // Arrange
    const f = await setup(syntheticScenario({ displayCurrency: 'KRW' }))

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '새 가격과 환율',
      publicReleaseId: 'synthetic-release-fx',
    })

    // Assert
    expect(result.comparison.kind).toBe('mixed_change')
    expect(result.comparison.dimensions).toEqual(['price', 'assumption'])
    expect(result.comparison.issues).toContainEqual({
      code: 'NON_PRICE_CHANGE',
      details: { dimensions: ['assumption'] },
    })
  })

  it('원본 실행의 엔진이 현재 엔진과 다르면, 원본 조건의 현재 엔진 비교 기준 실행을 만들고 가격 차이는 비교 기준과 비교한다', async () => {
    // Arrange
    const f = await setup()
    f.state.runs = f.state.runs.map((run) => ({
      ...run,
      engineVersion: '2025-01-legacy',
      calculationKey: 'run-legacy',
      comparisonBasis: null,
    }))

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '새 가격 반영',
      publicReleaseId: 'synthetic-release-2',
    })

    // Assert
    const engineBaseline = f.state.runs.find(
      (run) => run.id === result.comparison.engineBaselineRunId,
    )
    expect(engineBaseline).toMatchObject({
      revisionId: f.saved.revision.id,
      engineVersion: ENGINE_VERSION,
      catalogReleaseId: 'synthetic-release',
    })
    expect(result.comparison).toMatchObject({
      kind: 'price_refresh',
      sourceRunId: f.saved.run.id,
      baselineRunId: result.comparison.engineBaselineRunId,
      issues: [],
    })
  })

  it('같은 가격 버전이나 없는 버전으로는 복제하지 않는다', async () => {
    // Arrange
    const f = await setup()

    // Act and Assert
    await expect(
      f.forkWithNewPrices.execute(f.context, {
        sourceRevisionId: f.saved.revision.id,
        name: '같은 버전',
        publicReleaseId: 'synthetic-release',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.state.scenarios).toHaveLength(1)
  })

  it('형식 5의 계약 시나리오는 새 계약 버전을 계산 버전으로 사용하고, 계약 정책을 유지한다', async () => {
    // Arrange
    const input = syntheticScenario({
      schemaVersion: 5,
      releaseId: 'contract-release',
      references: {
        ...references('synthetic-release'),
        contractReleaseId: 'contract-release',
        contractPolicy: 'contract_then_public',
      },
    })
    const f = await setup(input)

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '새 계약 가격',
      publicReleaseId: 'synthetic-release-2',
      contractReleaseId: 'contract-release-2',
    })

    // Assert
    expect(result.revision.input).toMatchObject({
      releaseId: 'contract-release-2',
      references: {
        publicReleaseId: 'synthetic-release-2',
        contractReleaseId: 'contract-release-2',
        contractPolicy: 'contract_then_public',
      },
    })
    expect(result.comparison.kind).toBe('price_refresh')
  })

  it('참조 선택이 없는 시나리오에는 계약 가격을 지정할 수 없다', async () => {
    // Arrange
    const f = await setup()

    // Act and Assert
    await expect(
      f.forkWithNewPrices.execute(f.context, {
        sourceRevisionId: f.saved.revision.id,
        name: '계약 지정',
        publicReleaseId: 'synthetic-release-2',
        contractReleaseId: 'contract-release-2',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('다른 프로젝트로 복제할 수 있고, 원본의 완료 실행이 없으면 현재 엔진의 비교 기준 실행을 만든다', async () => {
    // Arrange
    const f = await setup()
    const target = f.seedProject()
    f.state.runs = f.state.runs.map((run) => ({
      ...run,
      status: 'failed' as const,
      calculationKey: 'run-failed',
    }))

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '다른 프로젝트',
      publicReleaseId: 'synthetic-release-2',
      targetProjectId: target.id,
    })

    // Assert
    expect(result.scenario.projectId).toBe(target.id)
    expect(result.comparison).toMatchObject({
      kind: 'price_refresh',
      sourceRunId: null,
      baselineRunId: result.comparison.engineBaselineRunId,
    })
    expect(result.comparison.engineBaselineRunId).not.toBeNull()
  })

  it('manifest에 공개 버전이 없는 이전 실행은 계산 버전을 공개 버전으로 본다', async () => {
    // Arrange
    const f = await setup()
    f.state.runs = f.state.runs.map((run) => ({ ...run, manifest: null }))

    // Act
    const result = await f.forkWithNewPrices.execute(f.context, {
      sourceRevisionId: f.saved.revision.id,
      name: '이전 실행',
      publicReleaseId: 'synthetic-release-2',
    })

    // Assert
    expect(result.comparison).toMatchObject({
      kind: 'price_refresh',
      dimensions: ['price'],
      engineBaselineRunId: null,
    })
  })
})
