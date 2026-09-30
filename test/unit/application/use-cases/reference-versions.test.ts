import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import {
  ChangeReferenceVersion,
  ListReferenceVersions,
} from '@/application/use-cases/reference-versions'
import {
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
  taskSetRelease,
} from '../../../support/application'

/** 합성 기준정보와 ID만 다른 새 버전, 업무 묶음이 다른 버전을 함께 둔 저장소다. */
const repository = () =>
  new FakeReferenceDataRepository(
    syntheticRelease({ releaseId: 'synthetic-release-2', title: '합성 기준정보 2' }),
    syntheticRelease(),
    taskSetRelease({
      releaseId: 'task-only-release',
      workloadSets: [taskSetRelease().workloadSet],
    }),
  )

const contractScenario = (): ScenarioInput =>
  syntheticScenario({
    schemaVersion: 5,
    releaseId: 'contract-release',
    references: {
      publicReleaseId: 'synthetic-release',
      contractReleaseId: 'contract-release',
      contractPolicy: 'contract_then_public',
      valuationDate: '2026-09-30',
      exchangeRateRevisionId: null,
      throughputSelections: [],
    },
  })

describe('ListReferenceVersions(3-3)', () => {
  it('선택할 수 있는 버전과 새 견적의 기본 버전, 철회 여부와 대체 버전을 반환한다', async () => {
    // Arrange
    const referenceData: ReferenceDataRepository = {
      getRelease: async () => {
        throw new Error('목록 조회는 원문을 읽지 않는다.')
      },
      getDefaultReleaseId: async () => 'p2',
      listReleases: async () => [
        { releaseId: 'p2', title: '9월 가격', priceAsOf: '2026-09-30' },
        {
          releaseId: 'p1',
          title: '8월 가격',
          priceAsOf: '2026-08-31',
          withdrawal: { replacementReleaseId: 'p2' },
        },
      ],
    }

    // Act
    const result = await new ListReferenceVersions({ referenceData }).execute()

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        defaultReleaseId: 'p2',
        versions: [
          {
            releaseId: 'p2',
            title: '9월 가격',
            priceAsOf: '2026-09-30',
            withdrawn: false,
            replacementReleaseId: null,
          },
          {
            releaseId: 'p1',
            title: '8월 가격',
            priceAsOf: '2026-08-31',
            withdrawn: true,
            replacementReleaseId: 'p2',
          },
        ],
      },
    })
  })

  it('목록을 조회하지 못하면 오류 결과를 반환하고 예외를 던지지 않는다', async () => {
    // Arrange
    const referenceData = new FakeReferenceDataRepository()
    referenceData.listReleases = async () => {
      const { ApplicationError } = await import('@/application/errors')
      throw new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '조회 장애')
    }

    // Act
    const result = await new ListReferenceVersions({ referenceData }).execute()

    // Assert
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.code).toBe('REFERENCE_DATA_UNAVAILABLE')
  })
})

describe('ChangeReferenceVersion(3-3)', () => {
  it('새 버전에 같은 업무 묶음·업무·배포 방식이 있으면 버전 ID만 바꾸고 다른 입력은 그대로 둔다', async () => {
    // Arrange
    const current = syntheticScenario({
      pricingCondition: 'on_demand',
      displayCurrency: 'KRW',
      exchangeRate: '1400',
    })

    // Act
    const result = await new ChangeReferenceVersion({ referenceData: repository() }).execute(
      current,
      'synthetic-release-2',
    )

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        kind: 'kept',
        scenario: { ...current, releaseId: 'synthetic-release-2' },
        contractCleared: false,
        issues: [],
      },
    })
  })

  it('새 버전에 없는 항목이 있으면 입력을 자동으로 바꾸지 않고, 새 버전의 기본값과 사유를 확인 요청으로 반환한다', async () => {
    // Arrange
    const current = syntheticScenario({ pricingCondition: 'on_demand' })

    // Act
    const result = await new ChangeReferenceVersion({ referenceData: repository() }).execute(
      current,
      'task-only-release',
    )

    // Assert
    expect(result.ok).toBe(true)
    const change = result.ok ? result.value : undefined
    expect(change?.kind).toBe('reset_required')
    expect(change?.scenario.releaseId).toBe('task-only-release')
    expect(change?.scenario.workloadSetId).toBe(taskSetRelease().workloadSet.id)
    expect(change?.scenario.pricingCondition).toBe('on_demand')
    expect(change?.issues).toContain('workloadSetId')
  })

  it('계약 참조가 있는 시나리오는 공개 버전을 바꾸면 계약 선택을 해제하고 해제 여부를 알린다', async () => {
    // Act
    const result = await new ChangeReferenceVersion({ referenceData: repository() }).execute(
      contractScenario(),
      'synthetic-release-2',
    )

    // Assert
    expect(result.ok).toBe(true)
    const change = result.ok ? result.value : undefined
    expect(change?.kind).toBe('kept')
    expect(change?.contractCleared).toBe(true)
    expect(change?.scenario.releaseId).toBe('synthetic-release-2')
    expect(change?.scenario.references).toEqual({
      ...contractScenario().references,
      publicReleaseId: 'synthetic-release-2',
      contractReleaseId: null,
      contractPolicy: 'public_only',
    })
  })

  it('없는 버전이면 RELEASE_NOT_FOUND 오류 결과이고 시나리오를 바꾸지 않는다', async () => {
    // Act
    const result = await new ChangeReferenceVersion({ referenceData: repository() }).execute(
      syntheticScenario(),
      'missing-release',
    )

    // Assert
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.code).toBe('RELEASE_NOT_FOUND')
  })
})
