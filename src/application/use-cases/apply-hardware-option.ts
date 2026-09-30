import type {
  AppliedHardwareOptionDto,
  ApplyHardwareRequest,
  HardwareComparisonSettings,
  HardwareComparisonViewDto,
} from '@/application/dtos/hardware-comparison-view'
import type { RentalPricingCondition, ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, type Result } from '@/application/errors'
import { appliedHardwareOf, withHardwareOption } from '@/application/hardware/hardware-option-input'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { prepareScenario, runUseCase } from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import { CompareHardware, type CompareHardwareDependencies } from './compare-hardware'

export type { AppliedHardwareOptionDto, ApplyHardwareRequest }

/**
 * GPU 하드웨어 비교 화면의 하드웨어 1종을 대상 업무에 적용한다. 비교 화면과 같은 조작 값으로 비교를 다시 계산해 곡선,
 * 운영점, 가격, 임대 단위를 정하고, 형식 4의 하드웨어 대안으로 시나리오에 추가한다. 결과 시나리오의 계산 규칙을 다시
 * 검사한 뒤 적용한 대안의 이름, 저장한 운영점과 함께 반환하며, 조합·전환 지점·요약은 반환한 시나리오로 다시 계산한다.
 */
export class ApplyHardwareOption {
  constructor(private readonly dependencies: CompareHardwareDependencies) {}

  execute(
    input: ScenarioInput,
    request: ApplyHardwareRequest,
  ): Promise<Result<AppliedHardwareOptionDto>> {
    return runUseCase(async () => {
      const view = await this.compareForApply(input, request.settings)
      const release = await this.dependencies.referenceData.getRelease(input.releaseId)
      const applied = appliedHardwareOf(input, view, request.hardwareId)
      const scenario = withHardwareOption(
        input,
        applied,
        release.options.map(({ id }) => id),
        release.gpuSizing.utilization.value.toString(),
      )
      const { model } = await prepareScenario(scenario, this.dependencies)
      const optionId = required(scenario.selection[applied.workloadId], 'selection')
      return deepFreeze({
        scenario,
        optionId,
        optionName: required(
          model.options.find(({ id }) => id === optionId),
          `options.${optionId}`,
        ).name,
        workloadId: applied.workloadId,
        operatingPoint: applied.curve.operatingPoint,
        operatingPointSource: view.operatingPointSource,
        ...pricingConditionMismatchOf(applied.conditions.price.pricingCondition, input),
      })
    })
  }

  /**
   * 적용할 곡선과 운영점을 정하는 비교 결과다. 시나리오 계산은 응답 속도 목표가 있는 업무에서 목표 응답 속도를 운영점으로
   * 사용하므로, 대상 업무에 목표가 있으면, 화면에서 정한 운영점을 제거하고, 목표 응답 속도로 다시 비교한다. 따라서
   * 적용한 곡선과 운영점이 시나리오 계산과 같다.
   */
  private async compareForApply(
    input: ScenarioInput,
    settings: HardwareComparisonSettings,
  ): Promise<HardwareComparisonViewDto> {
    const view = await this.compare(input, settings)
    const target = view.workloads.find(({ id }) => id === view.workloadId)?.responseTarget
    if (target === undefined || view.operatingPointSource === 'workload_target') {
      return view
    }
    const { operatingPoint: _screenPoint, ...rest } = settings
    void _screenPoint
    return this.compare(input, { ...rest, workloadId: view.workloadId })
  }

  private async compare(
    input: ScenarioInput,
    settings: HardwareComparisonSettings,
  ): Promise<HardwareComparisonViewDto> {
    const compared = await new CompareHardware(this.dependencies).execute(input, settings)
    if (!compared.ok) {
      const { code, message, issues } = compared.error
      throw new ApplicationError(code, message, issues)
    }
    return compared.value
  }
}

/**
 * 가격의 단가 조건과 시나리오의 단가 조건이 다르면, 단가 조건 2개를 반환한다. 예를 들어 공개 온디맨드 가격을 1년 예약
 * 시나리오에 적용하면, 추천 조합과 절감 기회는 적용한 대안을 후보로 사용하지 않으므로, 화면이 사실을 알린다.
 */
function pricingConditionMismatchOf(
  price: RentalPricingCondition,
  input: ScenarioInput,
): Pick<AppliedHardwareOptionDto, 'pricingConditionMismatch'> {
  return price === input.pricingCondition
    ? {}
    : { pricingConditionMismatch: { price, scenario: input.pricingCondition } }
}
