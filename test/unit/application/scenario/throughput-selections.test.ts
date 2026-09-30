import { describe, expect, it } from 'vitest'
import type { ScenarioInput, ThroughputSelectionInput } from '@/application/dtos/scenario-input'
import { ApplicationError, valueOrThrow } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { BenchmarkSnapshot } from '@/application/reference-data/benchmark-snapshot'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { Decimal } from '@/domain/value-objects/decimal'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
  createBundledGpuPriceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

const RELEASE_SNAPSHOT = 'release-pub-20260930-0123456789ab'
const referenceData = new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId)
const candidates = createBundledCandidateRepository()
const hasher = new Sha256Hasher()

/** 번들 최신 스냅숏의 곡선에 발행 개정 ID를 붙인 릴리스 스냅숏 저장소다. */
async function releaseRepository(): Promise<BenchmarkRepository> {
  const bundled = await createBundledBenchmarkRepository().getSnapshot()
  const snapshot: BenchmarkSnapshot = {
    ...bundled,
    snapshotId: RELEASE_SNAPSHOT,
    curves: bundled.curves.map((curve, index) => ({
      ...curve,
      revisionId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    })),
  }
  return {
    getSnapshot: async () => snapshot,
    getSummary: async () => {
      throw new Error('사용하지 않는다')
    },
  }
}

/** 전사 기본 시나리오의 리서치 업무에 B200 하드웨어 대안을 적용한 형식 5 시나리오다. */
async function scenarioWith(benchmarks: BenchmarkRepository) {
  const enterprise = createDefaultScenario(
    scopedReleaseOf(parseReferenceRelease(workbookRelease), 'enterprise'),
  )
  const applied = valueOrThrow(
    await new ApplyHardwareOption({
      referenceData,
      hasher,
      benchmarks,
      candidates,
      prices: createBundledGpuPriceRepository(),
    }).execute(enterprise, { hardwareId: 'b200', settings: { workloadId: 'research' } }),
  ).scenario
  const option = applied.hardwareOptions![0]!
  const snapshot = await benchmarks.getSnapshot(option.snapshotId)
  const curve = snapshot.curves.find(({ id }) => id === option.workloads.research!.curveId)!
  const format5 = (selections: readonly ThroughputSelectionInput[]): ScenarioInput => ({
    ...applied,
    schemaVersion: 5,
    references: {
      publicReleaseId: applied.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-09-30',
      exchangeRateRevisionId: null,
      throughputSelections: selections,
    },
  })
  return { format5, optionId: option.optionId, revisionId: curve.revisionId ?? 'unpublished' }
}

async function issuesOf(input: ScenarioInput, benchmarks: BenchmarkRepository) {
  try {
    await prepareScenario(input, { referenceData, hasher, benchmarks, candidates })
    return []
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error
    return error.issues.map(({ path, code }) => ({ path, code }))
  }
}

describe('형식 5 성능 선택과 발행 성능 개정의 연결(2C 5-4)', () => {
  it('하드웨어 대안의 곡선과 같은 발행 개정을 선택하면, 그 대안의 GPU 산정에 선택한 가동률을 적용한다', async () => {
    // Arrange
    const benchmarks = await releaseRepository()
    const { format5, optionId, revisionId } = await scenarioWith(benchmarks)
    const selection = { optionId, workloadId: 'research', revisionId, utilization: '0.3' }

    // Act
    const selected = await prepareScenario(format5([selection]), {
      referenceData,
      hasher,
      benchmarks,
      candidates,
    })
    const unselected = await prepareScenario(format5([]), {
      referenceData,
      hasher,
      benchmarks,
      candidates,
    })

    // Assert
    const measuredOf = (model: typeof selected.model) => {
      const option = model.options.find(({ id }) => id === optionId)!
      return option.kind === 'gpu' ? option.capacity.measured : undefined
    }
    expect(measuredOf(selected.model)?.utilization.equals(Decimal.parse('0.3'))).toBe(true)
    expect(measuredOf(selected.model)?.utilizationSourceRef).toBe(
      `benchmark-revision:${revisionId}`,
    )
    expect(measuredOf(unselected.model)?.utilization.equals(Decimal.parse('0.3'))).toBe(false)
    expect(selected.record.inputHash).not.toBe(unselected.record.inputHash)
  })

  it('하드웨어 대안의 곡선과 다른 개정, 번들 스냅숏 곡선의 선택은 REVISION_MISMATCH다', async () => {
    // Arrange
    const released = await releaseRepository()
    const bundled = createBundledBenchmarkRepository()
    const onRelease = await scenarioWith(released)
    const onBundle = await scenarioWith(bundled)
    const path = (optionId: string) =>
      `references.throughputSelections.${optionId}.research.revisionId`

    // Act
    const other = await issuesOf(
      onRelease.format5([
        {
          optionId: onRelease.optionId,
          workloadId: 'research',
          revisionId: '00000000-0000-4000-8000-999999999999',
          utilization: '0.5',
        },
      ]),
      released,
    )
    const unpublished = await issuesOf(
      onBundle.format5([
        {
          optionId: onBundle.optionId,
          workloadId: 'research',
          revisionId: onRelease.revisionId,
          utilization: '0.5',
        },
      ]),
      bundled,
    )

    // Assert
    expect(other).toEqual([{ path: path(onRelease.optionId), code: 'REVISION_MISMATCH' }])
    expect(unpublished).toEqual([{ path: path(onBundle.optionId), code: 'REVISION_MISMATCH' }])
  })

  it('없는 대안, 곡선이 없는 업무, 같은 대안의 다른 가동률은 선택 오류다', async () => {
    // Arrange
    const benchmarks = await releaseRepository()
    const { format5, optionId, revisionId } = await scenarioWith(benchmarks)
    const base = { revisionId, utilization: '0.5' }

    // Act
    const issues = await issuesOf(
      format5([
        { ...base, optionId: 'missing-option', workloadId: 'research' },
        { ...base, optionId, workloadId: 'coding' },
        { ...base, optionId, workloadId: 'research', utilization: '0.4' },
      ]),
      benchmarks,
    )

    // Assert
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: 'references.throughputSelections.missing-option.research', code: 'UNKNOWN_OPTION' },
        {
          path: `references.throughputSelections.${optionId}.coding`,
          code: 'UNKNOWN_WORKLOAD_CURVE',
        },
        {
          path: `references.throughputSelections.${optionId}.research.utilization`,
          code: 'UTILIZATION_CONFLICT',
        },
      ]),
    )
  })
})

describe('하드웨어 적용과 형식 5 성능 선택(2C 5-6)', () => {
  const apply = (benchmarks: BenchmarkRepository) =>
    new ApplyHardwareOption({
      referenceData,
      hasher,
      benchmarks,
      candidates,
      prices: createBundledGpuPriceRepository(),
    })

  it('형식 5 시나리오에 발행 곡선을 적용하면, 형식 5를 유지하고 적용한 곡선의 개정을 기준정보 가동률로 선택한다', async () => {
    // Arrange
    const benchmarks = await releaseRepository()
    const { format5, optionId } = await scenarioWith(benchmarks)

    // Act
    const applied = valueOrThrow(
      await apply(benchmarks).execute(format5([]), {
        hardwareId: 'b200',
        settings: { workloadId: 'data-analysis' },
      }),
    ).scenario

    // Assert
    const option = applied.hardwareOptions!.find((item) => item.optionId === optionId)!
    const snapshot = await benchmarks.getSnapshot(option.snapshotId)
    const revisionOf = (workloadId: string) =>
      snapshot.curves.find(({ id }) => id === option.workloads[workloadId]!.curveId)!.revisionId
    expect(applied.schemaVersion).toBe(5)
    expect(applied.references?.throughputSelections).toEqual([
      {
        optionId,
        workloadId: 'data-analysis',
        revisionId: revisionOf('data-analysis'),
        utilization: '0.75',
      },
    ])
  })

  it('같은 대안에 이미 선택한 가동률이 있으면 새 업무의 선택도 그 가동률을 사용한다', async () => {
    // Arrange
    const benchmarks = await releaseRepository()
    const { format5, optionId, revisionId } = await scenarioWith(benchmarks)
    const research = { optionId, workloadId: 'research', revisionId, utilization: '0.3' }

    // Act
    const applied = valueOrThrow(
      await apply(benchmarks).execute(format5([research]), {
        hardwareId: 'b200',
        settings: { workloadId: 'data-analysis' },
      }),
    ).scenario

    // Assert
    expect(applied.references?.throughputSelections).toEqual([
      research,
      expect.objectContaining({ optionId, workloadId: 'data-analysis', utilization: '0.3' }),
    ])
  })

  it('같은 대안·업무에 다시 적용하면 선택을 새 곡선의 개정으로 바꾸고, 선택한 가동률을 유지한다', async () => {
    // Arrange
    const benchmarks = await releaseRepository()
    const { format5, optionId, revisionId } = await scenarioWith(benchmarks)
    const research = { optionId, workloadId: 'research', revisionId, utilization: '0.3' }

    // Act
    const applied = valueOrThrow(
      await apply(benchmarks).execute(format5([research]), {
        hardwareId: 'b200',
        settings: { workloadId: 'research' },
      }),
    ).scenario

    // Assert
    expect(applied.references?.throughputSelections).toEqual([research])
  })

  it('번들 스냅숏 곡선은 별도 대안으로 적용하고 성능 선택을 만들지 않으며, 형식 4 시나리오는 형식 4를 유지한다', async () => {
    // Arrange
    const released = await releaseRepository()
    const bundled = createBundledBenchmarkRepository()
    // 발행 스냅숏은 시나리오의 기존 대안에만 쓰고, 새 비교의 최신 스냅숏은 번들 스냅숏이다.
    const mixed: BenchmarkRepository = {
      getSnapshot: (id) =>
        id === RELEASE_SNAPSHOT ? released.getSnapshot(id) : bundled.getSnapshot(id),
      getSummary: (id) => bundled.getSummary(id),
    }
    const { format5, optionId, revisionId } = await scenarioWith(released)
    const research = { optionId, workloadId: 'research', revisionId, utilization: '0.5' }

    // Act
    const onFormat5 = valueOrThrow(
      await apply(mixed).execute(format5([research]), {
        hardwareId: 'b200',
        settings: { workloadId: 'research' },
      }),
    ).scenario
    const onFormat4 = valueOrThrow(
      await apply(mixed).execute(
        { ...format5([]), schemaVersion: 4, references: undefined },
        { hardwareId: 'b200', settings: { workloadId: 'data-analysis' } },
      ),
    ).scenario

    // Assert
    // 스냅숏이 다르면 조건이 다르므로 새 대안이 되고, 기존 대안의 선택은 그 대안의 곡선을 계속 가리킨다.
    const bundledOption = onFormat5.selection.research!
    expect(bundledOption).not.toBe(optionId)
    expect(onFormat5.schemaVersion).toBe(5)
    expect(onFormat5.references?.throughputSelections).toEqual([research])
    expect(onFormat4.schemaVersion).toBe(4)
    expect(onFormat4.references).toBeUndefined()
  })
})
