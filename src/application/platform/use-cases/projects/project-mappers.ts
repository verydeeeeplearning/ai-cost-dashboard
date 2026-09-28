import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type {
  ProjectDto,
  ProjectUserRef,
  RevisionSummaryDto,
  RevisionDetailDto,
  RunSummaryDto,
  ScenarioDto,
  SaveResultDto,
} from '@/application/platform/dtos/projects'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type {
  StoredProject,
  StoredScenario,
  StoredRevision,
  StoredRun,
} from '@/application/platform/ports/project-repositories'
import type { WrittenRevision } from '@/application/platform/revision-writer'
import type { ResultSummary } from '@/application/platform/calculation/result-summary'
import type { RevisionAssumptions } from '@/domain/platform/projects/revision'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'

export async function projectUserRef(
  tx: ProjectTransactionalPorts,
  id: string,
): Promise<ProjectUserRef> {
  const user = await tx.users.findById(id)
  return {
    id,
    displayName: user?.displayName ?? null,
    isDeleted: user === null || user.deletedAt !== null,
  }
}

export function runSummary(run: StoredRun): RunSummaryDto {
  return {
    id: run.id,
    calculationKey: run.calculationKey,
    status: run.status,
    completeness: run.completeness,
    engineVersion: run.engineVersion,
    catalogReleaseId: run.catalogReleaseId,
    failureCode: run.failureCode,
    summary: run.resultSummary as ResultSummary | null,
    createdAt: run.createdAt.toISOString(),
  }
}

export async function projectDto(
  tx: ProjectTransactionalPorts,
  project: StoredProject,
): Promise<ProjectDto> {
  const baseline = await tx.baselines.findCurrent(project.organizationId, project.id)
  return {
    id: project.id,
    organizationId: project.organizationId,
    name: project.name,
    purpose: project.purpose,
    client: project.client,
    defaultCurrency: project.defaultCurrency,
    status: project.status,
    createdBy: await projectUserRef(tx, project.createdBy),
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    archivedAt: project.archivedAt?.toISOString() ?? null,
    scenarioCount: {
      active: await tx.scenarios.countByProject(project.organizationId, project.id, 'active'),
      archived: await tx.scenarios.countByProject(project.organizationId, project.id, 'archived'),
    },
    currentBaseline: baseline
      ? {
          id: baseline.id,
          scenarioId: baseline.scenarioId,
          cumulative: baseline.snapshot.cumulative,
          currency: baseline.snapshot.calculationCurrency,
          approvedAt: baseline.approvedAt.toISOString(),
        }
      : null,
  }
}

export async function revisionSummary(
  tx: ProjectTransactionalPorts,
  revision: StoredRevision,
): Promise<RevisionSummaryDto> {
  const runs = await tx.runs.listByRevision(revision.organizationId, revision.id)
  return {
    id: revision.id,
    number: revision.number,
    note: revision.note,
    source: revision.source,
    createdBy: await projectUserRef(tx, revision.createdBy),
    createdAt: revision.createdAt.toISOString(),
    inputHash: revision.inputHash,
    referenceReleaseId: revision.referenceReleaseId,
    run: runs[0] === undefined ? null : runSummary(runs[0]),
  }
}

export async function scenarioDto(
  tx: ProjectTransactionalPorts,
  scenario: StoredScenario,
): Promise<ScenarioDto> {
  const revision =
    scenario.latestRevisionId === null
      ? null
      : await tx.revisions.findInOrganizations(scenario.latestRevisionId, [scenario.organizationId])
  if (revision === null) throw new PlatformError('INTEGRITY_VIOLATION')
  const source =
    scenario.forkedFromRevisionId === null
      ? null
      : await tx.revisions.findInOrganizations(scenario.forkedFromRevisionId, [
          scenario.organizationId,
        ])
  return {
    id: scenario.id,
    projectId: scenario.projectId,
    name: scenario.name,
    status: scenario.status,
    forkedFrom:
      source === null || scenario.forkPurpose === null
        ? null
        : { scenarioId: source.scenarioId, revisionId: source.id, purpose: scenario.forkPurpose },
    latestRevision: await revisionSummary(tx, revision),
    isBaselineScenario:
      (await tx.baselines.findCurrent(scenario.organizationId, scenario.projectId))?.scenarioId ===
      scenario.id,
    createdAt: scenario.createdAt.toISOString(),
    archivedAt: scenario.archivedAt?.toISOString() ?? null,
  }
}

export async function revisionDetail(
  tx: ProjectTransactionalPorts,
  revision: StoredRevision,
): Promise<RevisionDetailDto> {
  const scenario = await tx.scenarios.findInOrganizations(revision.scenarioId, [
    revision.organizationId,
  ])
  const project =
    scenario === null
      ? null
      : await tx.projects.findInOrganizations(scenario.projectId, [revision.organizationId])
  if (scenario === null || project === null) throw new PlatformError('INTEGRITY_VIOLATION')
  const parent =
    revision.parentRevisionId === null
      ? null
      : await tx.revisions.findInOrganizations(revision.parentRevisionId, [revision.organizationId])
  const runs = await tx.runs.listByRevision(revision.organizationId, revision.id)
  return {
    ...(await revisionSummary(tx, revision)),
    scenarioId: scenario.id,
    projectId: project.id,
    parentRevisionId: revision.parentRevisionId,
    input: revision.input as ScenarioInput,
    inputSchemaVersion: revision.inputSchemaVersion,
    assumptions: revision.assumptions as RevisionAssumptions,
    runs: runs.map(runSummary),
    changes: parent === null ? [] : diffScenarioInputs(parent.input, revision.input),
    scenario: { id: scenario.id, name: scenario.name, status: scenario.status },
    project: { id: project.id, name: project.name, status: project.status },
  }
}

export async function saveResult(
  tx: ProjectTransactionalPorts,
  saved: WrittenRevision,
  unchanged = false,
): Promise<SaveResultDto> {
  return {
    scenario: await scenarioDto(tx, saved.scenario),
    revision: await revisionDetail(tx, saved.revision),
    run: runSummary(saved.run),
    unchanged,
    matchesClient: saved.matchesClient,
  }
}
