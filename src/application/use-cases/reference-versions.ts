import type {
  ReferenceVersionChangeDto,
  ReferenceVersionsDto,
} from '@/application/dtos/reference-versions'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { validateScenarioFields } from '@/application/scenario/scenario-validation'
import { scopedReleaseOf } from '@/application/scenario/workload-set'

interface Dependencies {
  readonly referenceData: ReferenceDataRepository
}

/** 선택할 수 있는 기준정보 버전과 새 견적의 기본 버전을 조회한다. 버전 원문은 읽지 않는다. */
export class ListReferenceVersions {
  constructor(private readonly dependencies: Dependencies) {}

  execute(): Promise<Result<ReferenceVersionsDto>> {
    return runUseCase(async () => {
      const { referenceData } = this.dependencies
      const [releases, defaultReleaseId] = await Promise.all([
        referenceData.listReleases(),
        referenceData.getDefaultReleaseId(),
      ])
      return {
        defaultReleaseId,
        versions: releases.map((release) => ({
          releaseId: release.releaseId,
          title: release.title,
          priceAsOf: release.priceAsOf,
          withdrawn: release.withdrawal !== undefined,
          replacementReleaseId: release.withdrawal?.replacementReleaseId ?? null,
        })),
      }
    })
  }
}

/** 공개 버전을 바꾼 시나리오다. 계약 참조가 있으면 계약 선택을 해제하고 공개 가격만 사용한다. */
function withPublicRelease(scenario: ScenarioInput, releaseId: string): ScenarioInput {
  const references = scenario.references
  return {
    ...scenario,
    releaseId,
    ...(references === undefined
      ? {}
      : {
          references: {
            ...references,
            publicReleaseId: releaseId,
            contractReleaseId: null,
            contractPolicy: 'public_only',
          },
        }),
  }
}

/**
 * 시나리오의 기준정보 버전을 바꾼다. 먼저 새 버전을 읽고, 현재 입력을 새 버전으로 검사한다. 검사를 통과하면 입력을
 * 유지하고 버전 ID만 바꾼다. 반면 새 버전에 없는 업무 묶음·업무·배포 방식이 있으면, 대체 항목을 추측하지 않고 새 버전의
 * 기본값으로 만든 시나리오를 확인 요청(reset_required)으로 반환한다. 단가 조건은 버전과 관계없으므로 유지한다.
 */
export class ChangeReferenceVersion {
  constructor(private readonly dependencies: Dependencies) {}

  execute(scenario: ScenarioInput, releaseId: string): Promise<Result<ReferenceVersionChangeDto>> {
    return runUseCase(async () => {
      const release = await this.dependencies.referenceData.getRelease(releaseId)
      const candidate = withPublicRelease(scenario, releaseId)
      const contractCleared = (scenario.references?.contractReleaseId ?? null) !== null
      const scoped = scopeRelease(release, scenario.workloadSetId)
      const issues =
        scoped === undefined
          ? ['workloadSetId']
          : [...new Set(validateScenarioFields(candidate, scoped).map(({ path }) => path))]
      if (issues.length === 0) return { kind: 'kept', scenario: candidate, contractCleared, issues }
      return {
        kind: 'reset_required',
        scenario: {
          ...createDefaultScenario(scopedReleaseOf(release)),
          pricingCondition: scenario.pricingCondition,
        },
        contractCleared,
        issues,
      }
    })
  }
}
