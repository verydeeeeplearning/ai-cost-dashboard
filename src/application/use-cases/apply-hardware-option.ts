import type {
  AppliedHardwareOptionDto,
  ApplyHardwareRequest,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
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
 * 검사한 뒤 적용한 대안의 이름과 함께 반환하며, 조합·전환 지점·요약은 반환한 시나리오로 다시 계산한다.
 */
export class ApplyHardwareOption {
  constructor(private readonly dependencies: CompareHardwareDependencies) {}

  execute(
    input: ScenarioInput,
    request: ApplyHardwareRequest,
  ): Promise<Result<AppliedHardwareOptionDto>> {
    return runUseCase(async () => {
      const compared = await new CompareHardware(this.dependencies).execute(input, request.settings)
      if (!compared.ok) {
        const { code, message, issues } = compared.error
        throw new ApplicationError(code, message, issues)
      }
      const release = await this.dependencies.referenceData.getRelease(input.releaseId)
      const applied = appliedHardwareOf(input, compared.value, request.hardwareId)
      const scenario = withHardwareOption(
        input,
        applied,
        release.options.map(({ id }) => id),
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
      })
    })
  }
}
