import { PlatformDomainError } from '@/domain/platform/platform-error'

export type ScenarioStatus = 'active' | 'archived'
export type ForkPurpose = 'copy' | 'experiment' | 'price_refresh'

export interface Scenario {
  readonly id: string
  readonly organizationId: string
  readonly projectId: string
  readonly name: string
  readonly status: ScenarioStatus
  readonly latestRevisionId: string
  readonly latestRevisionNumber: number
  readonly forkedFrom: {
    readonly scenarioId: string
    readonly revisionId: string
    readonly purpose: ForkPurpose
  } | null
}

export interface LatestRevisionInfo {
  readonly id: string
  readonly number: number
  readonly savedBy: string
  readonly savedAt: string
}

/** 유스케이스가 409 응답을 만들 때 필요한 최신 개정 정보를 보존한다. */
export class RevisionConflictError extends PlatformDomainError {
  readonly latest: LatestRevisionInfo

  constructor(latest: LatestRevisionInfo) {
    super('REVISION_CONFLICT', '다른 사용자가 먼저 개정본을 저장했다.')
    this.name = 'RevisionConflictError'
    this.latest = latest
  }
}

export function normalizeScenarioName(name: string): string {
  const normalized = name.trim()
  if (normalized.length < 1 || normalized.length > 100) {
    throw new PlatformDomainError('VALIDATION_FAILED', '시나리오 이름은 1~100자여야 한다.')
  }
  return normalized
}

/** 같은 프로젝트의 활성 시나리오만 이름 중복에 포함한다. */
export function ensureUniqueScenarioName(
  scenarios: readonly Pick<Scenario, 'id' | 'projectId' | 'name' | 'status'>[],
  projectId: string,
  name: string,
  excludeId?: string,
): void {
  const normalized = normalizeScenarioName(name)
  if (
    scenarios.some(
      (scenario) =>
        scenario.projectId === projectId &&
        scenario.status === 'active' &&
        scenario.id !== excludeId &&
        scenario.name === normalized,
    )
  ) {
    throw new PlatformDomainError('SCENARIO_NAME_TAKEN', '같은 이름의 활성 시나리오가 있다.')
  }
}

export function assertScenarioWritable(scenario: { readonly status: ScenarioStatus }): void {
  if (scenario.status === 'archived') {
    throw new PlatformDomainError('SCENARIO_ARCHIVED', '보관한 시나리오에는 저장할 수 없다.')
  }
}

/** 편집 시작 때 받은 개정 ID가 지금의 최신 개정 ID와 같아야 한다. */
export function assertExpectedRevision(
  expectedRevisionId: string,
  latest: LatestRevisionInfo,
): void {
  if (expectedRevisionId !== latest.id) {
    throw new RevisionConflictError(latest)
  }
}

/** 가격 갱신 복제는 원본과 다른 기준정보 릴리스를 지정해야 한다. */
export function assertForkPurpose(
  purpose: ForkPurpose,
  sourceReleaseId: string,
  targetReleaseId: string,
): void {
  if (purpose === 'price_refresh' && sourceReleaseId === targetReleaseId) {
    throw new PlatformDomainError('VALIDATION_FAILED', '가격 갱신에는 다른 기준정보가 필요하다.')
  }
}
