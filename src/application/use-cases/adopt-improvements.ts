import {
  scenarioSchemaVersionOf,
  type ScenarioInput,
  type ImprovementProposal,
  type ImprovementPreview,
  type AdoptImprovementsRequest,
} from '@/application/dtos/scenario-input'
import { ApplicationError, type Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import {
  assessAdoptedImprovements,
  improvementPreviewOf,
} from '@/application/scenario/adopted-improvements'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { evaluateMix } from '@/application/scenario/mix-evaluation'

export type {
  ImprovementProposal,
  ImprovementPreview,
  AdoptImprovementsRequest,
} from '@/application/dtos/scenario-input'

/** 최종 규칙을 원본에 기록한다. 변환한 수요나 클라이언트 금액은 저장하지 않는다. */
export class AdoptImprovements {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  preview(
    input: ScenarioInput,
    proposal: ImprovementProposal,
  ): Promise<Result<ImprovementPreview>> {
    return runUseCase(() => this.previewOf(input, proposal))
  }

  execute(input: ScenarioInput, request: AdoptImprovementsRequest): Promise<Result<ScenarioInput>> {
    return runUseCase(async () => {
      const preview = await this.previewOf(input, request)
      if (request.inputHash !== preview.inputHash || request.previewHash !== preview.previewHash) {
        throw new ApplicationError(
          'INVALID_SCENARIO',
          '입력이나 규칙이 바뀌었다. 개선안을 다시 계산한다.',
          [
            {
              path: 'previewHash',
              code: 'STALE_IMPROVEMENT_PREVIEW',
              message: '현재 입력과 미리보기의 근거가 다르다.',
            },
          ],
        )
      }
      const { adoptedImprovements, ...original } = input
      void adoptedImprovements
      const changed = {
        ...original,
        ...(Object.keys(preview.rules).length === 0 ? {} : { adoptedImprovements: preview.rules }),
      }
      const finalInput = { ...changed, schemaVersion: scenarioSchemaVersionOf(changed) }
      if (request.mode === 'adopt') {
        const prepared = await prepareScenario(finalInput, this.dependencies)
        const evaluated = evaluateMix(prepared.model, finalInput.selection, 'selected')
        if (evaluated.cumulative.status !== 'calculated') {
          const cost = evaluated.cumulative
          throw new ApplicationError(
            'INVALID_SCENARIO',
            '개선안의 가격·측정·적용 조건을 확인한 뒤 채택한다.',
            [
              {
                path: 'adoptedImprovements',
                code: cost.reasonCode,
                message:
                  cost.status === 'unknown'
                    ? cost.missingFields.join(', ')
                    : '현재 조건에 적용할 수 없다.',
              },
            ],
          )
        }
      }
      return deepFreeze(structuredClone(finalInput))
    })
  }

  private async previewOf(
    input: ScenarioInput,
    proposal: ImprovementProposal,
  ): Promise<ImprovementPreview> {
    // 원본의 참조·선택과 최종 규칙을 검사하고 채택 근거를 고정한다.
    const { adoptedImprovements, ...original } = input
    void adoptedImprovements
    const prepared = await prepareScenario(
      { ...original, schemaVersion: scenarioSchemaVersionOf(original) },
      this.dependencies,
    )
    assessAdoptedImprovements(
      { ...input, adoptedImprovements: proposal.rules },
      prepared.release,
      prepared.model.options,
    )
    return improvementPreviewOf(input, proposal, this.dependencies.hasher)
  }
}
