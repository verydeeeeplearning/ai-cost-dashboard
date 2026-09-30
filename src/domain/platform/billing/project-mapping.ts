import { dayIndexOf, looksLikeSecret } from './billing-values'

/** 매핑할 수 있는 외부 차원이다. OpenAI는 프로젝트, Anthropic은 workspace로 비용을 구분한다. */
export const MAPPING_DIMENSION_TYPES = ['project', 'workspace'] as const
export type MappingDimensionType = (typeof MAPPING_DIMENSION_TYPES)[number]

/** 외부 차원 1개와 조직 프로젝트의 대응이다. 적용 기간은 [validFrom, validUntil)이고, 종료일이 없으면 계속 적용한다. */
export interface ProjectMappingRule {
  readonly id: string
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: MappingDimensionType
  readonly dimensionId: string
  readonly projectId: string
  readonly validFrom: string
  readonly validUntil: string | null
}

/** 배분할 실적 행의 식별 정보다. */
export interface AllocatableLine {
  readonly provider: string
  readonly externalAccountId: string
  readonly periodStart: string
  readonly externalProjectId: string | null
  readonly workspaceId: string | null
}

export interface ProjectMappingIssue {
  readonly path: string
  readonly code: string
}

const PROVIDER = /^[a-z0-9][a-z0-9-]{0,39}$/
/** 정확한 외부 ID만 허용한다. 공백·와일드카드·패턴 문자는 여러 차원을 한 번에 배분할 수 있으므로 거부한다. */
const EXACT_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/

const validOn = (rule: ProjectMappingRule, date: string) =>
  rule.validFrom <= date && (rule.validUntil === null || date < rule.validUntil)

/**
 * 실적 행의 시작일에 유효한 매핑으로 프로젝트를 찾는다. 공급업체·계정·차원 값이 정확히 같아야 하며, 외부 프로젝트
 * 매핑이 workspace 매핑보다 우선한다. 한 행은 프로젝트 1개에만 배분하고, 매핑이 없으면 null(미배분)이다.
 */
export function mappedProjectOf(
  line: AllocatableLine,
  rules: readonly ProjectMappingRule[],
): string | null {
  const find = (type: MappingDimensionType, value: string | null) =>
    value === null || value === ''
      ? undefined
      : rules.find(
          (rule) =>
            rule.dimensionType === type &&
            rule.dimensionId === value &&
            rule.provider === line.provider &&
            rule.externalAccountId === line.externalAccountId &&
            validOn(rule, line.periodStart),
        )
  return (
    (find('project', line.externalProjectId) ?? find('workspace', line.workspaceId))?.projectId ??
    null
  )
}

/** 새 매핑 입력의 문제다. 문제가 없으면 빈 배열이다. */
export function projectMappingIssues(input: {
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: string
  readonly dimensionId: string
  readonly validFrom: string
  readonly validUntil: string | null
}): readonly ProjectMappingIssue[] {
  const issues: ProjectMappingIssue[] = []
  if (!PROVIDER.test(input.provider)) issues.push({ path: 'provider', code: 'PROVIDER_INVALID' })
  if (input.externalAccountId.trim() === '' || input.externalAccountId.length > 200)
    issues.push({ path: 'externalAccountId', code: 'ACCOUNT_REQUIRED' })
  if (!(MAPPING_DIMENSION_TYPES as readonly string[]).includes(input.dimensionType))
    issues.push({ path: 'dimensionType', code: 'DIMENSION_TYPE_INVALID' })
  if (looksLikeSecret(input.dimensionId)) issues.push({ path: 'dimensionId', code: 'SECRET_VALUE' })
  else if (!EXACT_ID.test(input.dimensionId))
    issues.push({ path: 'dimensionId', code: 'DIMENSION_NOT_EXACT' })
  const from = dayIndexOf(input.validFrom)
  const until = input.validUntil === null ? null : dayIndexOf(input.validUntil)
  if (from === null || (input.validUntil !== null && until === null))
    issues.push({ path: 'validFrom', code: 'DATE_INVALID' })
  else if (until !== null && until <= from)
    issues.push({ path: 'validUntil', code: 'PERIOD_INVALID' })
  return issues
}

export type ProjectMappingPlan =
  | {
      readonly ok: true
      readonly close: { readonly id: string; readonly validUntil: string } | null
    }
  | { readonly ok: false; readonly conflictingIds: readonly string[] }

/**
 * 같은 외부 차원의 기존 매핑과 새 매핑의 관계를 정한다. 종료일이 없는 이전 매핑이 새 시작일보다 먼저 시작했으면 그 매핑을
 * 새 시작일에 종료하고, 그 밖에 기간이 겹치는 매핑이 있으면 거부한다. 기존 행은 종료일을 한 번 채우는 것 외에는 바꾸지
 * 않는다.
 */
export function planProjectMapping(
  existing: readonly ProjectMappingRule[],
  input: Omit<ProjectMappingRule, 'id' | 'projectId'>,
): ProjectMappingPlan {
  const same = existing.filter(
    (rule) =>
      rule.provider === input.provider &&
      rule.externalAccountId === input.externalAccountId &&
      rule.dimensionType === input.dimensionType &&
      rule.dimensionId === input.dimensionId,
  )
  const close = same.find((rule) => rule.validUntil === null && rule.validFrom < input.validFrom)
  const end = input.validUntil ?? '9999-12-31'
  const conflicts = same.filter(
    (rule) =>
      rule !== close && rule.validFrom < end && input.validFrom < (rule.validUntil ?? '9999-12-31'),
  )
  if (conflicts.length > 0) return { ok: false, conflictingIds: conflicts.map(({ id }) => id) }
  return { ok: true, close: close ? { id: close.id, validUntil: input.validFrom } : null }
}
