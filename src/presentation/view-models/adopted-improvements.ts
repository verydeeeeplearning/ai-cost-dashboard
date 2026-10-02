import type { ExperimentSettingsInput } from '@/application/dtos/scenario-input'
import { PRICING_CONDITION_LABELS } from '@/presentation/copy'
import { formatPercent } from './format'

/** 최종 규칙의 표시다. 금액이나 적용 후 수요를 다시 계산하지 않는다. */
export function adoptedImprovementLines(
  rules: ExperimentSettingsInput,
  workloadName: (id: string) => string,
  optionName: (id: string) => string,
): string[] {
  const workload = (ids: readonly string[]) => ids.map(workloadName).join(', ')
  const {
    modelRouting,
    contextReduction,
    promptCaching,
    batchProcessing,
    commitment,
    gpuOperations,
  } = rules
  return [
    ...(modelRouting?.enabled
      ? [
          `${workload(modelRouting.workloadIds)}: 원래 경로 ${formatPercent(modelRouting.topShare)}, 나머지는 ${optionName(modelRouting.routedOptionId)}로 처리한다.`,
        ]
      : []),
    ...(contextReduction?.enabled
      ? [
          `${workload(contextReduction.workloadIds)}: 입력 토큰을 ${formatPercent(contextReduction.reduction)} 줄인다.`,
        ]
      : []),
    ...(promptCaching?.enabled
      ? [
          `${workload(promptCaching.workloadIds)}: 캐시 읽기 ${formatPercent(promptCaching.readShare)}, 쓰기 ${formatPercent(promptCaching.writeShare)}를 적용한다.`,
        ]
      : []),
    ...(batchProcessing?.enabled
      ? [
          `${workload(batchProcessing.workloadIds)}: 요청의 ${formatPercent(batchProcessing.share)}를 배치로 처리한다.`,
        ]
      : []),
    ...(commitment?.enabled && commitment.pricingCondition !== ''
      ? [`약정 조건: ${PRICING_CONDITION_LABELS[commitment.pricingCondition]}.`]
      : []),
    ...(gpuOperations?.enabled
      ? [
          `GPU 운영: ${[...(gpuOperations.utilization === '' ? [] : [`가동률 ${formatPercent(gpuOperations.utilization)}`]), ...(gpuOperations.headroomFactor === '' ? [] : [`여유율 ${gpuOperations.headroomFactor}배`])].join(', ')}.`,
        ]
      : []),
  ]
}
