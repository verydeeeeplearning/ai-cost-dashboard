import type { DeploymentOption } from '@/domain/entities/deployment-option'

/**
 * 기준안 이름의 종류다. closed_api_all은 모든 업무가 Closed API 대안을 사용하고, single_option은 모든 업무가 같은
 * 대안을 사용하며, custom은 그 밖의 조합이다.
 */
export const BASELINE_KINDS = Object.freeze(['closed_api_all', 'single_option', 'custom'] as const)

export type BaselineKind = (typeof BASELINE_KINDS)[number]

export interface BaselineIdentity {
  readonly kind: BaselineKind
  /** 기준안이 사용하는 대안 ID다. 중복을 제거하고, 업무 순서를 따른다. */
  readonly optionIds: readonly string[]
}

/**
 * 기준안의 이름 종류를 정한다. 입력은 업무 순서의 기준안 대안이다. 모든 대안이 Closed API이면, 대안이 같아도,
 * closed_api_all로 정한다. 비교 기준이 Closed API 전면 사용이라는 사실이 대안 이름보다 결정에 중요하기 때문이다.
 */
export function identifyBaseline(options: readonly DeploymentOption[]): BaselineIdentity {
  const optionIds = Object.freeze([...new Set(options.map(({ id }) => id))])
  const closedApiOnly =
    options.length > 0 &&
    options.every((option) => option.kind === 'api' && option.channel === 'closed')
  const kind: BaselineKind = closedApiOnly
    ? 'closed_api_all'
    : optionIds.length === 1
      ? 'single_option'
      : 'custom'
  return Object.freeze({ kind, optionIds })
}
