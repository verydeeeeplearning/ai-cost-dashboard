export const PIPELINE_POLICY_VERSION = 'reference-pipeline/1'

export type ReferenceDataKind = 'catalog' | 'model_performance' | 'fx' | 'economic' | 'terms'
export interface SourcePipelinePolicy {
  readonly sourceKey: string
  readonly researchGroupId: string | null
  readonly kind: ReferenceDataKind
  readonly intervalDays: number
  readonly nextReleaseAt: string | null
  readonly extraction: 'connector' | 'verified_extractor' | 'change_notice'
  readonly autoPublish: boolean
  readonly rights: {
    readonly store: boolean
    readonly publish: boolean
    readonly redistribute: boolean
    readonly offline: boolean
    readonly requiresCurrentCheck: boolean
    readonly evidence: string | null
    readonly checkedAt: string | null
    readonly validUntil: string | null
  }
  readonly fields: readonly string[]
  readonly consumers: readonly string[]
  readonly holdReason: string | null
}

export function pipelineRightsAllowed(policy: SourcePipelinePolicy, now: string): boolean {
  const rights = policy.rights
  return (
    policy.holdReason === null &&
    rights.store &&
    rights.publish &&
    rights.evidence !== null &&
    rights.checkedAt !== null &&
    Date.parse(rights.checkedAt) <= Date.parse(now) &&
    (rights.validUntil === null || Date.parse(rights.validUntil) > Date.parse(now))
  )
}

export function pipelineFreshness(
  policy: {
    readonly lastCheckedAt: string | null
    readonly intervalDays: number
    readonly nextReleaseAt: string | null
  },
  now: string,
) {
  if (policy.lastCheckedAt === null) return { status: 'never_checked' as const, nextCheckAt: null }
  const checked = Date.parse(policy.lastCheckedAt)
  const release = policy.nextReleaseAt === null ? Infinity : Date.parse(policy.nextReleaseAt)
  const due =
    Number.isFinite(release) && release > checked
      ? release
      : checked + policy.intervalDays * 86_400_000
  return {
    status: Date.parse(now) >= due ? ('delayed' as const) : ('current' as const),
    nextCheckAt: new Date(due).toISOString(),
  }
}

/** 일일 예약은 완료 시각 뒤 24시간이 아닌 UTC 실행 날짜를 기준으로 합니다. */
export function pipelineCollectionDue(
  policy: Parameters<typeof pipelineFreshness>[0],
  now: string,
): boolean {
  if (policy.lastCheckedAt === null) return true
  const checked = Date.parse(policy.lastCheckedAt),
    time = Date.parse(now)
  const release = policy.nextReleaseAt === null ? NaN : Date.parse(policy.nextReleaseAt)
  if (release > checked) return time >= release
  return Math.floor(time / 86_400_000) - Math.floor(checked / 86_400_000) >= policy.intervalDays
}

export function retryDisposition(
  code: string | null,
  consecutiveFailures: number,
): 'resume' | 'next_schedule' | 'held' {
  if (code === null || code === 'TIME_BUDGET_EXCEEDED' || code === 'PIPELINE_TIME_BUDGET')
    return 'resume'
  if (consecutiveFailures >= 3) return 'held'
  return [
    'SOURCE_TIMEOUT',
    'SOURCE_RATE_LIMITED',
    'SOURCE_NETWORK_ERROR',
    'SOURCE_HTTP_ERROR',
    'SOURCE_UNEXPECTED_ERROR',
    'PUBLICATION_CONFLICT',
    'PIPELINE_STORAGE_ERROR',
  ].includes(code)
    ? 'next_schedule'
    : 'held'
}

/** 대량 변경 검사는 후보를 자동/수동 묶음으로 나누기 전에 실행합니다. */
export function assessPipelineRun(input: {
  readonly complete: boolean
  readonly previousCount: number
  readonly currentCount: number
  readonly automaticCount: number
  readonly rightsAllowed: boolean
}): string[] {
  const reasons: string[] = []
  if (!input.complete) reasons.push('COLLECTION_INCOMPLETE')
  if (!input.rightsAllowed) reasons.push('RIGHTS_UNCONFIRMED')
  if (input.currentCount === 0) reasons.push('EMPTY_RESPONSE')
  else if (input.previousCount > 0 && input.currentCount * 2 <= input.previousCount)
    reasons.push('ROW_DROP')
  if (input.currentCount > 0 && input.automaticCount * 5 > input.currentCount)
    reasons.push('BULK_CHANGE')
  return reasons
}
