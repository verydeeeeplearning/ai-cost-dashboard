import type {
  ProjectRepository,
  ScenarioRepository,
  RevisionRepository,
  RunRepository,
  StoredProject,
  StoredScenario,
  StoredRevision,
  RunInsert,
  CursorPage,
} from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { FakeReferenceDataRepository, syntheticScenario } from './application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from './benchmarks'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import type {
  PublicLinkRepository,
  StoredPublicLink,
} from '@/application/platform/ports/public-links'
import { createIdentityFakes } from './platform-identity-fakes'
import type {
  BudgetBaselineRepository,
  StoredBudgetBaseline,
} from '@/application/platform/ports/budget-baselines'
import type {
  ComparisonRepository,
  StoredComparison,
  StoredComparisonRun,
} from '@/application/platform/ports/comparisons'

export const PROJECT_USER = '00000000-0000-4000-8000-000000000101'
export const PROJECT_ORG = '00000000-0000-4000-8000-000000000201'
export const PROJECT_OTHER_ORG = '00000000-0000-4000-8000-000000000202'
export const PROJECT_NOW = new Date('2026-09-28T00:00:00.000Z')

interface ProjectFakeState {
  projects: StoredProject[]
  scenarios: StoredScenario[]
  revisions: StoredRevision[]
  runs: RunInsert[]
  baselines: StoredBudgetBaseline[]
  publicLinks: StoredPublicLink[]
  comparisons: { comparison: StoredComparison; runs: readonly StoredComparisonRun[] }[]
}

function page<T extends { readonly id: string; readonly updatedAt: Date }>(
  rows: readonly T[],
  limit: number,
  cursor?: string | null,
): CursorPage<T> {
  const key: readonly [string, string] | null = cursor
    ? JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    : null
  const ordered = [...rows]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id))
    .filter(
      (row) =>
        key === null ||
        row.updatedAt.toISOString() < key[0] ||
        (row.updatedAt.toISOString() === key[0] && row.id < key[1]),
    )
  const items = ordered.slice(0, limit)
  const last = items.at(-1)
  return {
    items,
    nextCursor:
      ordered.length > limit && last
        ? Buffer.from(JSON.stringify([last.updatedAt.toISOString(), last.id])).toString('base64url')
        : null,
  }
}

/** 신원 저장소와 프로젝트 저장소의 초안을 함께 확정하는 단위 테스트 도구다. */
export function createProjectFakes(
  roles: readonly OrganizationRole[] = ['admin'],
  release?: ScopedRelease | readonly ScopedRelease[],
) {
  const identity = createIdentityFakes()
  identity.state.users.push({
    id: PROJECT_USER,
    clerkUserId: 'clerk-project-user',
    email: 'owner@example.com',
    displayName: '작성자',
    profileSyncedAt: PROJECT_NOW,
    deletedAt: null,
  })
  identity.state.organizations.push({
    id: PROJECT_ORG,
    name: '계획 조직',
    kind: 'personal',
    createdBy: PROJECT_USER,
    createdAt: PROJECT_NOW,
  })
  identity.state.memberships.push({
    organizationId: PROJECT_ORG,
    userId: PROJECT_USER,
    roles,
    status: 'active',
    joinedAt: PROJECT_NOW,
  })
  identity.state.usage.push({
    organizationId: PROJECT_ORG,
    revisionCount: 0,
    storedBytes: 0,
    updatedAt: PROJECT_NOW,
  })
  const state: ProjectFakeState = {
    projects: [],
    scenarios: [],
    revisions: [],
    runs: [],
    baselines: [],
    comparisons: [],
    publicLinks: [],
  }
  const switches = { failRunInsert: false, failLatestUpdate: false, failBaselineInsert: false }
  let sequence = 1000
  const ids = { next: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}` }
  const releases: readonly ScopedRelease[] =
    release === undefined ? [] : Array.isArray(release) ? release : [release as ScopedRelease]
  const referenceData = new FakeReferenceDataRepository(...releases)
  const hasher = new Sha256Hasher()
  // 하드웨어 대안(형식 4)의 벤치마크 자료다. 서버 계산도 브라우저와 같은 스냅숏으로 계산한다.
  const benchmarks = new FakeBenchmarkRepository(comparisonSnapshot())
  const candidates = new FakeSelfHostCandidateRepository()
  const unitOfWork: UnitOfWork<ProjectTransactionalPorts> = {
    run: async (work) =>
      identity.unitOfWork.run(async (identityTx) => {
        const draft = structuredClone(state)
        const projects: ProjectRepository = {
          insert: async (row) => {
            draft.projects.push(row)
          },
          update: async (row) => {
            draft.projects = draft.projects.map((current) =>
              current.id === row.id && current.organizationId === row.organizationId
                ? row
                : current,
            )
          },
          findInOrganizations: async (id, organizations) =>
            draft.projects.find(
              (row) => row.id === id && organizations.includes(row.organizationId),
            ) ?? null,
          lockForUpdate: async (org, id) =>
            draft.projects.find((row) => row.id === id && row.organizationId === org) ?? null,
          listByOrganization: async (org, status, limit, cursor) =>
            page(
              draft.projects.filter(
                (row) => row.organizationId === org && (status === 'all' || row.status === status),
              ),
              limit,
              cursor,
            ),
          listInOrganizations: async (organizations, status, limit, cursor) =>
            page(
              draft.projects.filter(
                (row) =>
                  organizations.includes(row.organizationId) &&
                  (status === 'all' || row.status === status),
              ),
              limit,
              cursor,
            ),
          countByOrganization: async (org) =>
            draft.projects.filter((row) => row.organizationId === org).length,
        }
        const scenarios: ScenarioRepository = {
          insert: async (row) => {
            draft.scenarios.push(row)
          },
          update: async (row) => {
            draft.scenarios = draft.scenarios.map((current) =>
              current.id === row.id && current.organizationId === row.organizationId
                ? row
                : current,
            )
          },
          findInOrganizations: async (id, organizations) =>
            draft.scenarios.find(
              (row) => row.id === id && organizations.includes(row.organizationId),
            ) ?? null,
          lockForUpdate: async (org, id) =>
            draft.scenarios.find((row) => row.id === id && row.organizationId === org) ?? null,
          findActiveByName: async (org, projectId, name) =>
            draft.scenarios.find(
              (row) =>
                row.organizationId === org &&
                row.projectId === projectId &&
                row.status === 'active' &&
                row.name === name,
            ) ?? null,
          listByProject: async (org, projectId, status, limit, cursor, purpose) =>
            page(
              draft.scenarios.filter(
                (row) =>
                  row.organizationId === org &&
                  row.projectId === projectId &&
                  (status === 'all' || row.status === status) &&
                  (purpose === undefined || row.forkPurpose === purpose),
              ),
              limit,
              cursor,
            ),
          countByProject: async (org, projectId, status) =>
            draft.scenarios.filter(
              (row) =>
                row.organizationId === org &&
                row.projectId === projectId &&
                (status === undefined || row.status === status),
            ).length,
          setLatestRevision: async (org, id, expected, revisionId, number, now) => {
            if (switches.failLatestUpdate) return false
            const row = draft.scenarios.find(
              (item) =>
                item.organizationId === org &&
                item.id === id &&
                item.latestRevisionId === expected &&
                item.status === 'active',
            )
            if (!row) return false
            draft.scenarios = draft.scenarios.map((item) =>
              item === row
                ? {
                    ...row,
                    latestRevisionId: revisionId,
                    latestRevisionNumber: number,
                    updatedAt: now ?? PROJECT_NOW,
                  }
                : item,
            )
            return true
          },
        }
        const revisions: RevisionRepository = {
          findInProjectByInputHash: async (org, project, hash) => {
            const revision = draft.revisions.find(
              (row) =>
                row.organizationId === org &&
                row.inputHash === hash &&
                draft.scenarios.some(
                  (scene) => scene.id === row.scenarioId && scene.projectId === project,
                ),
            )
            return revision ? { scenarioId: revision.scenarioId, revisionId: revision.id } : null
          },
          insert: async (row) => {
            draft.revisions.push(row)
          },
          findInOrganizations: async (id, organizations) =>
            draft.revisions.find(
              (row) => row.id === id && organizations.includes(row.organizationId),
            ) ?? null,
          countByScenario: async (org, id) =>
            draft.revisions.filter((row) => row.organizationId === org && row.scenarioId === id)
              .length,
          countCreatedBySince: async (userId, since) =>
            draft.revisions.filter((row) => row.createdBy === userId && row.createdAt >= since)
              .length,
          listByScenario: async (org, id, limit, cursor) => {
            const before: number | null = cursor
              ? JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))[0]
              : null
            const rows = draft.revisions
              .filter(
                (row) =>
                  row.organizationId === org &&
                  row.scenarioId === id &&
                  (before === null || row.number < before),
              )
              .sort((a, b) => b.number - a.number)
            const items = rows.slice(0, limit)
            const last = items.at(-1)
            return {
              items,
              nextCursor:
                rows.length > limit && last
                  ? Buffer.from(JSON.stringify([last.number])).toString('base64url')
                  : null,
            }
          },
        }
        const runs: RunRepository = {
          listFailures: async (org, limit, cursor) =>
            page(
              draft.runs
                .filter((run) => run.organizationId === org && run.status === 'failed')
                .map((run) => ({ ...run, updatedAt: run.createdAt })),
              limit,
              cursor,
            ),
          insert: async (row) => {
            if (switches.failRunInsert) throw new Error('실행 저장 실패')
            draft.runs.push(row)
          },
          findInOrganizations: async (id, organizations) =>
            draft.runs.find((row) => row.id === id && organizations.includes(row.organizationId)) ??
            null,
          findCompletedByKey: async (org, revisionId, key) =>
            draft.runs.find(
              (row) =>
                row.organizationId === org &&
                row.revisionId === revisionId &&
                row.calculationKey === key &&
                row.status === 'completed',
            ) ?? null,
          listByRevision: async (org, revisionId) =>
            draft.runs
              .filter((row) => row.organizationId === org && row.revisionId === revisionId)
              .sort(
                (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
              ),
        }
        const comparisons: ComparisonRepository = {
          insert: async (comparison, rows) => {
            draft.comparisons.push({ comparison, runs: rows })
          },
          findInOrganizations: async (id, organizations) =>
            draft.comparisons.find(
              ({ comparison }) =>
                comparison.id === id && organizations.includes(comparison.organizationId),
            ) ?? null,
          listByProject: async (org, projectId, query) => ({
            items: draft.comparisons
              .filter(
                ({ comparison }) =>
                  comparison.organizationId === org &&
                  comparison.projectId === projectId &&
                  (query.kind === undefined || comparison.kind === query.kind),
              )
              .slice(0, query.limit)
              .map(({ comparison, runs: rows }) => ({ ...comparison, runCount: rows.length })),
            nextCursor: null,
          }),
        }
        const baselines: BudgetBaselineRepository = {
          insert: async (row) => {
            if (switches.failBaselineInsert) throw new Error('승인 예산 저장 실패')
            draft.baselines.push(row)
          },
          updateTransition: async (row) => {
            const index = draft.baselines.findIndex(
              (item) =>
                item.id === row.id &&
                item.organizationId === row.organizationId &&
                item.status === 'approved',
            )
            if (index < 0) return false
            draft.baselines[index] = row
            return true
          },
          findInOrganizations: async (id, orgs) =>
            draft.baselines.find((row) => row.id === id && orgs.includes(row.organizationId)) ??
            null,
          findCurrent: async (org, project) =>
            draft.baselines.find(
              (row) =>
                row.organizationId === org &&
                row.projectId === project &&
                row.status === 'approved',
            ) ?? null,
          listByProject: async (org, project, limit = 200) =>
            draft.baselines
              .filter((row) => row.organizationId === org && row.projectId === project)
              .sort(
                (a, b) =>
                  b.approvedAt.getTime() - a.approvedAt.getTime() || b.id.localeCompare(a.id),
              )
              .slice(0, limit),
        }
        const publicLinks: PublicLinkRepository = {
          insert: async (row) => {
            draft.publicLinks.push(row)
          },
          revoke: async (row) => {
            const index = draft.publicLinks.findIndex(
              (link) =>
                link.id === row.id &&
                link.organizationId === row.organizationId &&
                link.revokedAt === null,
            )
            if (index < 0) return false
            draft.publicLinks[index] = row
            return true
          },
          findInOrganizations: async (id, orgs) =>
            draft.publicLinks.find((row) => row.id === id && orgs.includes(row.organizationId)) ??
            null,
          findActiveByHash: async (hash) =>
            draft.publicLinks.find((row) => row.tokenHash === hash && row.revokedAt === null) ??
            null,
          countActive: async (org, revision) =>
            draft.publicLinks.filter(
              (row) =>
                row.organizationId === org && row.revisionId === revision && row.revokedAt === null,
            ).length,
          listByRevision: async (org, revision) =>
            draft.publicLinks.filter(
              (row) => row.organizationId === org && row.revisionId === revision,
            ),
          listByOrganization: async (org, status, limit, cursor) =>
            page(
              draft.publicLinks
                .filter(
                  (row) =>
                    row.organizationId === org &&
                    (status === 'all' || (status === 'active') === (row.revokedAt === null)),
                )
                .map((row) => ({ ...row, updatedAt: row.createdAt })),
              limit,
              cursor,
            ),
        }
        const tx = {
          ...identityTx,
          projects,
          scenarios,
          revisions,
          runs,
          baselines,
          publicLinks,
          comparisons,
          referenceData,
          catalogMetadata: {
            get: async (releaseId: string) => ({
              releaseId,
              scope: 'public' as const,
              status: 'published' as const,
              contentHash: 'a'.repeat(64),
              loadedAt: PROJECT_NOW.toISOString(),
            }),
          },
        }
        const result = await work(tx)
        Object.assign(state, draft)
        return result
      }),
  }
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: PROJECT_USER,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: PROJECT_ORG, roles }],
      platformRoles: [],
    },
    requestId: 'request-project',
    now: PROJECT_NOW,
  }
  const writer = new RevisionWriter({
    parser: new ScenarioInputParserAdapter(),
    hasher,
    ids,
    timer: { nowMs: () => 0 },
    benchmarks,
    candidates,
  })
  function seedProject(): StoredProject {
    const row: StoredProject = {
      id: ids.next(),
      organizationId: PROJECT_ORG,
      name: '도입 계획',
      purpose: '',
      client: '',
      defaultCurrency: 'USD',
      status: 'active',
      createdBy: PROJECT_USER,
      createdAt: PROJECT_NOW,
      updatedAt: PROJECT_NOW,
      archivedBy: null,
      archivedAt: null,
    }
    state.projects.push(row)
    return row
  }
  function seedScenario(project = seedProject()): StoredScenario {
    const row: StoredScenario = {
      id: ids.next(),
      organizationId: PROJECT_ORG,
      projectId: project.id,
      name: '기본 계획',
      status: 'active',
      latestRevisionId: null,
      latestRevisionNumber: 0,
      forkedFromRevisionId: null,
      forkPurpose: null,
      createdBy: PROJECT_USER,
      createdAt: PROJECT_NOW,
      updatedAt: PROJECT_NOW,
      archivedBy: null,
      archivedAt: null,
    }
    state.scenarios.push(row)
    return row
  }
  return {
    state,
    identity: identity.state,
    switches,
    unitOfWork,
    writer,
    context,
    ids,
    hasher,
    benchmarks,
    candidates,
    seedProject,
    seedScenario,
    input: syntheticScenario,
  }
}
