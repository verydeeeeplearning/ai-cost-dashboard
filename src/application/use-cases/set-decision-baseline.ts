import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, type Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { prepareDecisionDraft, type DecisionDraft } from '@/application/scenario/decision-draft'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { scopeRelease } from '@/application/reference-data/scope-release'

/** 사용자가 최초 기준 설정을 확인한 뒤에만 현재 선택을 독립 복사하고 전체 입력을 검증한다. */
export class SetDecisionBaseline {
  constructor(private readonly dependencies: ScenarioDependencies) {}
  execute(draft: DecisionDraft): Promise<Result<ScenarioInput>> {
    return runUseCase(async () => {
      if (draft.baselineSelection !== null)
        throw new ApplicationError('INVALID_SCENARIO', '최초 기준 조합이 이미 설정되었다.', [
          { path: 'baselineSelection', code: 'ALREADY_SET', message: '기존 기준 조합을 유지한다' },
        ])
      const release =
        draft.workloadSetId === null
          ? undefined
          : scopeRelease(
              await this.dependencies.referenceData.getRelease(draft.releaseId),
              draft.workloadSetId,
            )
      if (release === undefined)
        throw new ApplicationError('INVALID_SCENARIO', '견적 방식을 확인한다.', [
          {
            path: 'workloadSetId',
            code: 'MISSING',
            message: '현재 기준자료의 견적 방식을 선택한다',
          },
        ])
      const prepared = prepareDecisionDraft(
        { ...draft, baselineSelection: { ...draft.selection } },
        release,
      )
      if (prepared.status !== 'ready')
        throw new ApplicationError(
          'INVALID_SCENARIO',
          '필수 수요·단가 조건·업무별 선택을 확인한 뒤 기준 조합을 설정한다.',
          prepared.issues.length > 0
            ? prepared.issues
            : [{ path: 'pricingCondition', code: 'MISSING', message: '단가 조건을 선택한다' }],
        )
      await prepareScenario(prepared.input, this.dependencies)
      return deepFreeze(structuredClone(prepared.input))
    })
  }
}
