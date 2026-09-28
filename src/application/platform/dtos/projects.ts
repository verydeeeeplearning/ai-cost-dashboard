import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioInputChange } from '@/domain/platform/projects/scenario-input-diff'
import type { ProjectCurrency, ProjectStatus } from '@/domain/platform/projects/project'
import type { ForkPurpose, ScenarioStatus } from '@/domain/platform/projects/scenario'
import type { RevisionAssumptions, RevisionSource } from '@/domain/platform/projects/revision'
import type { ResultSummary } from '@/application/platform/calculation/result-summary'

export interface ProjectUserRef {
  readonly id: string
  readonly displayName: string | null
  readonly isDeleted?: boolean
}

export interface RunSummaryDto {
  readonly id: string
  readonly calculationKey: string | null
  readonly status: 'queued' | 'running' | 'completed' | 'failed'
  readonly completeness: 'complete' | 'incomplete' | null
  readonly engineVersion: string
  readonly catalogReleaseId: string
  readonly failureCode: string | null
  readonly summary: ResultSummary | null
  readonly createdAt: string
}

export interface ProjectDto {
  readonly id: string
  readonly organizationId: string
  readonly name: string
  readonly purpose: string
  readonly client: string
  readonly defaultCurrency: ProjectCurrency
  readonly status: ProjectStatus
  readonly createdBy: ProjectUserRef
  readonly createdAt: string
  readonly updatedAt: string
  readonly archivedAt: string | null
  readonly scenarioCount: { readonly active: number; readonly archived: number }
  readonly currentBaseline: {
    readonly id: string
    readonly scenarioId: string
    readonly cumulative: string
    readonly currency: string
    readonly approvedAt: string
  } | null
}

export interface RevisionSummaryDto {
  readonly id: string
  readonly number: number
  readonly note: string
  readonly source: RevisionSource
  readonly createdBy: ProjectUserRef
  readonly createdAt: string
  readonly inputHash: string
  readonly referenceReleaseId: string
  readonly run: RunSummaryDto | null
}

export interface ScenarioDto {
  readonly id: string
  readonly projectId: string
  readonly name: string
  readonly status: ScenarioStatus
  readonly forkedFrom: {
    readonly scenarioId: string
    readonly revisionId: string
    readonly purpose: ForkPurpose
  } | null
  readonly latestRevision: RevisionSummaryDto
  readonly isBaselineScenario: boolean
  readonly createdAt: string
  readonly archivedAt: string | null
}

export interface RevisionDetailDto extends RevisionSummaryDto {
  readonly scenarioId: string
  readonly projectId: string
  readonly parentRevisionId: string | null
  readonly input: ScenarioInput
  readonly inputSchemaVersion: number
  readonly assumptions: RevisionAssumptions
  readonly runs: readonly RunSummaryDto[]
  readonly changes: readonly ScenarioInputChange[]
  readonly scenario: { readonly id: string; readonly name: string; readonly status: ScenarioStatus }
  readonly project: { readonly id: string; readonly name: string; readonly status: ProjectStatus }
}

export interface SaveResultDto {
  readonly scenario: ScenarioDto
  readonly revision: RevisionDetailDto
  readonly run: RunSummaryDto
  readonly unchanged: boolean
  readonly matchesClient: boolean | null
}
