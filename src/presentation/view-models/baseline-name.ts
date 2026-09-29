import type { BaselineDto } from '@/application/dtos/common'
import { COPY } from '@/presentation/copy'

/**
 * 기준안의 표시 이름이다. 예를 들어 모든 업무가 Closed API이면, 'Closed API 전면 사용', 모든 업무가 같은 대안이면,
 * '<대안 이름> 전면 사용', 나머지 경우는 '지정한 기준안'이다. 기준안 정보가 없는 저장 자료는 '기준안'으로 표시한다.
 */
export function baselineName(
  baseline: BaselineDto | undefined,
  optionName: (optionId: string) => string,
): string {
  const copy = COPY.baseline
  if (baseline === undefined) {
    return copy.generic
  }
  const [only] = baseline.optionIds
  switch (baseline.kind) {
    case 'closed_api_all':
      return copy.closedApiAll
    case 'single_option':
      return only === undefined ? copy.generic : copy.singleOption(optionName(only))
    case 'custom':
      return copy.custom
  }
}
