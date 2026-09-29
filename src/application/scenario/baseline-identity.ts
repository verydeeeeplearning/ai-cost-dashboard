import type { BaselineDto } from '@/application/dtos/common'
import { identifyBaseline } from '@/domain/services/baseline-kind'
import { required } from './required'
import type { ScenarioModel } from './scenario-model'

/** 기준안의 이름 종류와 대안이다. 업무 순서의 기준안 대안으로 정한다. 요약, 조합, 보고서가 같은 값을 사용한다. */
export function baselineIdentityOf(model: ScenarioModel): BaselineDto {
  const { baselineSelection } = model.input
  const identity = identifyBaseline(
    model.workloads.map(({ id }) => {
      const optionId = required(baselineSelection[id], `baselineSelection.${id}`)
      return required(
        model.options.find((option) => option.id === optionId),
        `options.${optionId}`,
      )
    }),
  )
  return { kind: identity.kind, optionIds: [...identity.optionIds] }
}
