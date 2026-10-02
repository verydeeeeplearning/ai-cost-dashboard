import {
  scenarioSchemaVersionOf,
  type ExperimentSettingsInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { ApplicationError, type Result } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { assessAdoptedImprovements } from '@/application/scenario/adopted-improvements'
import {
  normalizeAdoptedImprovements,
  normalizeRevisionInput,
} from '@/application/scenario/normalize-scenario-input'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { engineVersionOf } from '@/application/engine-version'

export interface ImprovementProposal {
  readonly mode: 'adopt' | 'remove'
  readonly rules: ExperimentSettingsInput
}
export interface ImprovementPreview {
  readonly rules: ExperimentSettingsInput
  readonly inputHash: string
  readonly previewHash: string
}
export interface AdoptImprovementsRequest extends ImprovementProposal {
  readonly inputHash: string
  readonly previewHash: string
}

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
      return deepFreeze(
        structuredClone({ ...changed, schemaVersion: scenarioSchemaVersionOf(changed) }),
      )
    })
  }

  private async previewOf(
    input: ScenarioInput,
    proposal: ImprovementProposal,
  ): Promise<ImprovementPreview> {
    // 원본의 참조·선택을 검사한다. 미리보기 금액은 일반 계산을 연결한 뒤 같은 평가에서 만든다.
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
    const rules = normalizeAdoptedImprovements(proposal.rules) ?? {}
    if (
      (proposal.mode === 'adopt' && Object.keys(rules).length === 0) ||
      (proposal.mode === 'remove' && Object.keys(rules).length > 0)
    ) {
      throw new ApplicationError(
        'INVALID_SCENARIO',
        proposal.mode === 'adopt'
          ? '채택할 개선 규칙을 입력한다.'
          : '제거할 때는 빈 최종 규칙을 전달한다.',
      )
    }
    const { experiments, ...basis } = normalizeRevisionInput(input)
    void experiments
    const inputHash = await this.dependencies.hasher.sha256Hex(canonicalJson(basis))
    const finalInput = { ...original, adoptedImprovements: rules }
    const previewHash = await this.dependencies.hasher.sha256Hex(
      canonicalJson({
        inputHash,
        rules,
        mode: proposal.mode,
        engineVersion: engineVersionOf(finalInput),
      }),
    )
    return deepFreeze({ rules, inputHash, previewHash })
  }
}
