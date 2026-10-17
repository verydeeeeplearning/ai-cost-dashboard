import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionAnalysisJobReader } from '@/application/enterprise/ports/decision-analysis-jobs'
import { describe, expect, it, vi } from 'vitest'
import { ResolveSupplyChainAnalysisJob } from '@/application/enterprise/use-cases/resolve-supply-chain-analysis-job'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import type { DecisionAnalysisJobRevision } from '@/domain/enterprise/analysis-job'
import { decisionAnalysisJobRevisionSchema } from '@/infrastructure/persistence/decision-analysis-job-schema'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture() {
  const revision = {
    ...caseRevision,
    payloadHash: await enterpriseRevisionHash(caseRevision, hasher),
  }
  const alternatives = await Promise.all(
    [makeAlternative(6), makeAlternative(8)].map(async (value) => ({
      ...value,
      payloadHash: await enterpriseRevisionHash(alternativeToDto(value), hasher),
    })),
  )
  const definition = {
    ...measurementDefinition,
    id: uid(20),
    organizationId: revision.organizationId,
    dataMode: revision.dataMode,
    serviceId: uid(1),
    period: revision.period,
  }
  definition.payloadHash = await enterpriseRevisionHash(definition, hasher)
  const requirement = {
    ...measurementRequirement,
    id: uid(21),
    definitionRevisionId: definition.id,
    organizationId: revision.organizationId,
    dataMode: revision.dataMode,
    serviceId: uid(1),
    period: revision.period,
  }
  requirement.payloadHash = await enterpriseRevisionHash(requirement, hasher)
  let denied = false
  const getRequirement = vi.fn(async () => requirement)
  const tx = {
    currentAccess: {
      requireReadAccess: vi.fn(
        async (
          request: Parameters<EnterpriseReadPorts['currentAccess']['requireReadAccess']>[0],
        ) => {
          if (
            denied &&
            request.references?.some(
              (ref) => ref.kind === 'organization' && ref.dataKind === 'measurement',
            )
          )
            throw new PlatformError('FORBIDDEN')
        },
      ),
    },
    measurements: { getOutcomeDefinition: vi.fn(async () => definition), getRequirement },
  } as unknown as EnterpriseReadPorts
  const identity = {
    id: revision.entityId,
    organizationId: revision.organizationId,
    dataMode: revision.dataMode,
    currentRevisionId: revision.id,
    generation: 1,
    archivedAt: null,
    createdAt: revision.createdAt,
    updatedAt: revision.createdAt,
    createdBy: revision.createdBy,
  }
  const decisions = {
    loadDraftInSnapshot: vi.fn(async () => ({ identity, revision, alternatives })),
  } as ConstructorParameters<typeof ResolveSupplyChainAnalysisJob>[0]['decisions']
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => work(tx),
  } as EnterpriseUnitOfWork
  const resolver = new ResolveSupplyChainAnalysisJob({
    unitOfWork,
    hasher,
    decisions,
    engineArtifactHash: 'd'.repeat(64),
  })
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(81),
      verifiedEmail: null,
      memberships: [{ organizationId: revision.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: uid(82),
    now: new Date('2026-10-13T00:00:00Z'),
  }
  const input = {
    scope: { organizationId: revision.organizationId, dataMode: revision.dataMode },
    contractVersion: 'token-supply-chain/1' as const,
    commandId: uid(80),
    caseId: revision.entityId,
    expectedCaseRevisionId: revision.id,
    expectedCostBasis: 'period_cost' as const,
    analysisKind: 'supply_chain_comparison' as const,
  }
  return {
    resolver,
    context,
    input,
    tx,
    getRequirement,
    deps: { unitOfWork, hasher, decisions, engineArtifactHash: 'd'.repeat(64) },
    deny: () => {
      denied = true
    },
  }
}

describe('초안 요구 원천의 현재 measurement 접근', () => {
  it('요구 원값을 읽기 전에 기존 measurement 열람 권한을 확인합니다', async () => {
    const f = await fixture()
    f.deny()
    await expect(f.resolver.prepare(f.context, f.input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(f.getRequirement).not.toHaveBeenCalled()
  })
  it('고정된 초안의 이후 읽기도 요구 권리 회수를 우회하지 않습니다', async () => {
    const f = await fixture()
    const fixed = await f.resolver.prepare(f.context, f.input)
    f.deny()
    await expect(f.resolver.requireAccess(f.context, fixed, f.tx, 'read')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
})

describe('초안의 기존 등록 공급안 자동 참조', () => {
  async function setup(otherHead = false, noJob = false) {
    const f = await fixture()
    const fixed = await f.resolver.prepare(f.context, { ...f.input, scenarioIds: [] })
    const input = { ...fixed, scenarioIds: [uid(300)], scenarioSelection: 'explicit' as const }
    const unsigned: DecisionAnalysisJobRevision = {
      ...f.input.scope,
      id: uid(901),
      entityId: uid(900),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 2,
      payloadHash: '0'.repeat(64),
      createdAt: f.context.now.toISOString(),
      createdBy: uid(81),
      kind: 'analysis_job',
      caseRevisionId: fixed.caseRevisionId,
      evaluationRunId: null,
      decisionRecordId: null,
      syntheticDependency: true,
      fields: {
        state: 'queued',
        commandId: uid(902),
        requestedBy: uid(81),
        requestHash: await hasher.sha256Hex(canonicalJson({ input, requestedBy: uid(81) })),
        inputHash: await hasher.sha256Hex(canonicalJson(input)),
        input,
        jobPolicyVersion: 'decision-analysis-jobs/1',
        attempt: 0,
        maxAttempts: 3,
        availableAt: f.context.now.toISOString(),
        leaseOwner: null,
        leaseUntil: null,
        leaseGeneration: 0,
        errorCode: null,
        completionLeaseOwner: null,
        resultRef: null,
      },
    }
    const revision = { ...unsigned, payloadHash: await enterpriseRevisionHash(unsigned, hasher) }
    const latest = vi.fn(
      async (
        _scope: Parameters<DecisionAnalysisJobReader['latest']>[0],
        selection: Parameters<DecisionAnalysisJobReader['latest']>[1],
      ) =>
        noJob || (otherHead && selection.caseRevisionId === fixed.caseRevisionId) ? null : uid(900),
    )
    const getRevision = vi.fn(async () => decisionAnalysisJobRevisionSchema.parse(revision))
    Object.assign(f.tx, {
      analysisJobs: { latest },
      workflow: {
        getById: vi.fn(async () => ({
          id: uid(900),
          ...f.input.scope,
          kind: 'analysis_job',
          generation: 1,
          currentRevisionId: revision.id,
        })),
        getRevision,
      },
    })
    const selected: string[][] = []
    const resolver = new ResolveSupplyChainAnalysisJob({
      ...f.deps,
      hydrator: {
        prepare: async (_context, base, _tx, selection) => {
          selected.push([...selection.scenarioIds])
          return base
        },
        requireAccess: async () => {},
      },
    })
    return { ...f, resolver, latest, selected, getRevision }
  }
  it('omitted는 같은 현재 head의 저장된 IDs만 다시 확인하고 실제 fixed input에 고정합니다', async () => {
    const f = await setup()
    const fixed = await f.resolver.prepare(f.context, f.input)
    expect(f.selected).toEqual([[uid(300)]])
    expect(fixed).toMatchObject({ scenarioIds: [uid(300)], scenarioSelection: 'automatic' })
    expect(f.latest).toHaveBeenCalledWith(f.input.scope, {
      caseId: f.input.caseId,
      caseRevisionId: f.input.expectedCaseRevisionId,
      evaluationRunId: null,
      analysisKind: 'supply_chain_comparison',
    })
  })
  it('명시 []는 저장된 IDs를 사용하지 않고 explicit selector로 고정합니다', async () => {
    const f = await setup()
    const fixed = await f.resolver.prepare(f.context, { ...f.input, scenarioIds: [] })
    expect(f.selected).toEqual([[]])
    expect(f.latest).not.toHaveBeenCalled()
    expect(fixed).toMatchObject({ scenarioIds: [], scenarioSelection: 'explicit' })
  })
  it('다른 head와 저장 job 부재는 자동 공급안을 만들어 넣지 않습니다', async () => {
    for (const flags of [
      [true, false],
      [false, true],
    ] as const) {
      const f = await setup(...flags)
      const fixed = await f.resolver.prepare(f.context, f.input)
      expect(f.selected).toEqual([[]])
      expect(fixed).toMatchObject({ scenarioIds: [], scenarioSelection: 'automatic' })
      expect(f.getRevision).not.toHaveBeenCalled()
    }
  })
})
