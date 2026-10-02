import type { ProjectCurrency, ProjectStatus } from '@/domain/platform/projects/project'
import type { ForkPurpose, ScenarioStatus } from '@/domain/platform/projects/scenario'
import type { RevisionSource } from '@/domain/platform/projects/revision'
import type { ResultDocumentDto } from '@/application/dtos/result-document'

export interface CursorPage<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

export interface StoredProject {
  readonly id: string
  readonly organizationId: string
  readonly name: string
  readonly purpose: string
  readonly client: string
  readonly defaultCurrency: ProjectCurrency
  readonly status: ProjectStatus
  readonly createdBy: string
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly archivedBy: string | null
  readonly archivedAt: Date | null
}

export interface ProjectRepository {
  insert(project: StoredProject): Promise<void>
  update(project: StoredProject): Promise<void>
  findInOrganizations(id: string, organizationIds: readonly string[]): Promise<StoredProject | null>
  listByOrganization(
    organizationId: string,
    status: ProjectStatus | 'all',
    limit: number,
    cursor?: string | null,
  ): Promise<CursorPage<StoredProject>>
  listInOrganizations(
    organizationIds: readonly string[],
    status: ProjectStatus | 'all',
    limit: number,
    cursor?: string | null,
  ): Promise<CursorPage<StoredProject>>
  lockForUpdate(organizationId: string, id: string): Promise<StoredProject | null>
  countByOrganization(organizationId: string): Promise<number>
}

export interface StoredScenario {
  readonly id: string
  readonly organizationId: string
  readonly projectId: string
  readonly name: string
  readonly status: ScenarioStatus
  readonly latestRevisionId: string | null
  readonly latestRevisionNumber: number
  readonly forkedFromRevisionId: string | null
  readonly forkPurpose: ForkPurpose | null
  readonly createdBy: string
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly archivedBy: string | null
  readonly archivedAt: Date | null
}

export interface ScenarioRepository {
  insert(scenario: StoredScenario): Promise<void>
  update(scenario: StoredScenario): Promise<void>
  setLatestRevision(
    organizationId: string,
    scenarioId: string,
    expectedRevisionId: string | null,
    latestRevisionId: string,
    latestRevisionNumber: number,
    updatedAt?: Date,
  ): Promise<boolean>
  findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredScenario | null>
  findActiveByName(
    organizationId: string,
    projectId: string,
    name: string,
  ): Promise<StoredScenario | null>
  listByProject(
    organizationId: string,
    projectId: string,
    status: ScenarioStatus | 'all',
    limit: number,
    cursor?: string | null,
    purpose?: ForkPurpose,
  ): Promise<CursorPage<StoredScenario>>
  lockForUpdate(organizationId: string, id: string): Promise<StoredScenario | null>
  countByProject(
    organizationId: string,
    projectId: string,
    status?: ScenarioStatus,
  ): Promise<number>
}

export interface StoredRevision {
  readonly id: string
  readonly organizationId: string
  readonly scenarioId: string
  readonly number: number
  readonly parentRevisionId: string | null
  readonly input: unknown
  readonly inputSchemaVersion: number
  readonly inputHash: string
  readonly inputSizeBytes: number
  readonly referenceReleaseId: string
  readonly note: string
  readonly assumptions: unknown
  readonly source: RevisionSource
  readonly createdBy: string
  readonly createdAt: Date
  readonly requestId: string
}

export interface RevisionRepository {
  findInProjectByInputHash(
    organizationId: string,
    projectId: string,
    inputHash: string,
  ): Promise<{ readonly scenarioId: string; readonly revisionId: string } | null>
  insert(revision: StoredRevision): Promise<void>
  findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredRevision | null>
  listByScenario(
    organizationId: string,
    scenarioId: string,
    limit: number,
    cursor?: string | null,
  ): Promise<CursorPage<StoredRevision>>
  countCreatedBySince(userId: string, since: Date): Promise<number>
  countByScenario(organizationId: string, scenarioId: string): Promise<number>
}

export interface StoredRun {
  readonly id: string
  readonly organizationId: string
  readonly revisionId: string
  readonly calculationKey: string | null
  readonly status: 'queued' | 'running' | 'completed' | 'failed'
  readonly completeness: 'complete' | 'incomplete' | null
  readonly resultDocument: ResultDocumentDto | null
  readonly createdAt: Date
  readonly manifest: unknown
  readonly engineVersion: string
  readonly engineArtifactHash: string
  readonly catalogReleaseId: string
  readonly inputHash: string | null
  readonly resultSchemaVersion: number | null
  readonly resultHash: string | null
  readonly resultSummary: unknown | null
  readonly comparisonBasis: unknown | null
  readonly resultSizeBytes: number | null
  readonly failureCode: string | null
  readonly durationMs: number
  readonly requestedBy: string
  readonly requestId: string
}

export type RunInsert = StoredRun

export interface RunRepository {
  insert(run: RunInsert): Promise<void>
  findInOrganizations(id: string, organizationIds: readonly string[]): Promise<StoredRun | null>
  findCompletedByKey(
    organizationId: string,
    revisionId: string,
    calculationKey: string,
  ): Promise<StoredRun | null>
  listByRevision(organizationId: string, revisionId: string): Promise<readonly StoredRun[]>
  listFailures(
    organizationId: string,
    limit: number,
    cursor?: string | null,
  ): Promise<CursorPage<StoredRun>>
}
