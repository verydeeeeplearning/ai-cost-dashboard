import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ResolveSupplyChainAnalysisJob } from '@/application/enterprise/use-cases/resolve-supply-chain-analysis-job'
import { resolveRegisteredWorkloadResult } from '@/application/enterprise/registered-workload-result'
import { requireWorkloadResultBindingAccess } from '@/application/enterprise/workload-result-binding-access'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { WorkloadResultMetadata } from '@/domain/enterprise/workload-result-binding'
import type { EnterpriseSourceStateRevision } from '@/domain/enterprise/evidence-source'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { RequestContext } from '@/application/platform/request-context'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'
import {
  measurementDataset,
  measurementDefinition,
  measurementRequirement,
  outcomeRow,
} from '../../../support/enterprise-measurements'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture() {
  const scope = { organizationId: caseRevision.organizationId, dataMode: caseRevision.dataMode }
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(81),
      verifiedEmail: null,
      memberships: [{ organizationId: scope.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: uid(82),
    now: new Date('2026-11-02T00:00:00Z'),
  }
  const definition = {
    ...measurementDefinition,
    ...scope,
    id: uid(20),
    serviceId: uid(1),
    period: caseRevision.period,
    reworkDeadline: caseRevision.period.end,
  }
  definition.payloadHash = await enterpriseRevisionHash(definition, hasher)
  const requirement = {
    ...measurementRequirement,
    ...scope,
    id: uid(21),
    serviceId: uid(1),
    definitionRevisionId: definition.id,
    period: definition.period,
  }
  requirement.payloadHash = await enterpriseRevisionHash(requirement, hasher)
  const metadata: WorkloadResultMetadata = {
    format: 'registered-workload-result-metadata',
    version: 1,
    sourceHash: 'a'.repeat(64),
    configurationKey: 'registered-config-1',
    configurationHash: 'b'.repeat(64),
    packRevisionId: 'registered-pack/1',
    packHash: 'c'.repeat(64),
    cohortId: 'cohort-1',
    split: null,
    holdout: null,
    sampleMethod: 'full_population',
    sampleCount: '1',
    missingCount: '0',
    languages: [],
    capabilities: [],
    contextTokens: null,
    maximumE2eMs: '1000',
    qualityScoreThreshold: '0.9',
    basis: 'synthetic',
  }
  const dataset = {
    ...measurementDataset([
      outcomeRow({
        serviceId: uid(1),
        definitionRevisionId: definition.id,
        period: definition.period,
        occurredAt: '2026-09-30T00:00:00Z',
      }),
    ]),
    ...scope,
    serviceId: uid(1),
    definitionRevisionId: definition.id,
    period: definition.period,
    datumBasis: 'assumed' as const,
    provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
    workloadResultMetadata: metadata,
    cohort: {
      cohortId: 'cohort-1',
      basis: 'cohort_complete' as const,
      closed: true,
      observedUntil: definition.period.end,
      expectedPopulationCount: '1',
    },
  }
  dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
  const sourceContext = { ...scope, scope: 'organization' as const }
  let pastRights: EnterpriseSourceRightsRevision = {
    id: uid(301),
    entityId: uid(302),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: dataset.createdAt,
    createdBy: uid(81),
    sourceKind: 'synthetic_fixture',
    sourceRevisionId: uid(300),
    checkedAt: dataset.createdAt,
    evidenceLocation: 'document:synthetic-terms/1',
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: [],
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
  }
  pastRights = { ...pastRights, payloadHash: await enterpriseRevisionHash(pastRights, hasher) }
  let pastState: EnterpriseSourceStateRevision = {
    id: uid(303),
    entityId: uid(304),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: dataset.createdAt,
    createdBy: uid(81),
    context: sourceContext,
    sourceRevisionId: uid(300),
    state: 'available',
    replacementRevisionId: null,
    reasonCode: 'SYNTHETIC_AVAILABLE',
  }
  pastState = { ...pastState, payloadHash: await enterpriseRevisionHash(pastState, hasher) }
  const sourceImport = {
    id: dataset.sourceImportId,
    sourceHash: dataset.sourceHash,
    sourceRevisionId: uid(300),
    workloadResultMetadata: metadata,
  }
  const packet = await resolveRegisteredWorkloadResult(hasher, {
    scope,
    definition,
    requirement,
    target: metadata,
    resolved: {
      kind: 'dataset',
      dataset,
      sourceImport,
      currentRights: pastRights,
      currentSourceState: 'available',
      sourceStateRevisionId: pastState.id,
    },
    at: dataset.createdAt,
  })
  if (!packet.binding) throw new Error('합성 등록 결과 binding fixture가 필요합니다.')
  const binding = packet.binding
  const alternatives = await Promise.all(
    [makeAlternative(6), makeAlternative(8)].map(async (value) => {
      const row = { ...value, workloadResultBindings: [binding] }
      return { ...row, payloadHash: await enterpriseRevisionHash(alternativeToDto(row), hasher) }
    }),
  )
  const revision = {
    ...caseRevision,
    payloadHash: await enterpriseRevisionHash(caseRevision, hasher),
  }
  let currentRights = pastRights
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => {}) },
    measurements: {
      getOutcomeDefinition: vi.fn(async () => definition),
      getRequirement: vi.fn(async () => requirement),
      getDatasetRevision: vi.fn(async () => dataset),
      getImport: vi.fn(async () => sourceImport),
    },
    evidence: {
      getSourceRevision: vi.fn(async () => ({
        id: uid(300),
        context: sourceContext,
        sourceKind: 'synthetic_fixture',
      })),
      getSourceControl: vi.fn(async () => ({
        context: sourceContext,
        sourceRevisionId: uid(300),
        currentStateRevisionId: pastState.id,
        state: 'available',
      })),
      getSourceState: vi.fn(async () => pastState),
      getRightsRevision: vi.fn(async () => pastRights),
      requireCurrentRights: vi.fn(async () => currentRights),
    },
  } as unknown as EnterpriseReadPorts
  const identity = {
    id: revision.entityId,
    ...scope,
    currentRevisionId: revision.id,
    generation: 1,
    archivedAt: null,
    createdAt: revision.createdAt,
    updatedAt: revision.createdAt,
    createdBy: revision.createdBy,
  }
  const decisions = {
    loadDraftInSnapshot: async (c, _selection, ports, purpose) => {
      await requireWorkloadResultBindingAccess(
        ports,
        c,
        scope,
        alternatives.flatMap((v) => v.workloadResultBindings),
        purpose,
        hasher,
      )
      return { identity, revision, alternatives }
    },
  } satisfies Pick<EnterpriseDecisions, 'loadDraftInSnapshot'>
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => work(tx),
  } as unknown as EnterpriseUnitOfWork
  const resolver = new ResolveSupplyChainAnalysisJob({
    unitOfWork,
    hasher,
    decisions,
    engineArtifactHash: 'd'.repeat(64),
  })
  const fixed = await createSupplyChainDraftInput(
    hasher,
    {
      contractVersion: 'token-supply-chain/1',
      caseRevision: revision,
      alternatives,
      evidence: [],
      publicEvidence: [],
      observationCosts: [],
      registeredResults: alternatives.map((v) => ({ alternativeRevisionId: v.id, packet })),
      capacity: null,
      contractCash: null,
    },
    { engineArtifactHash: 'd'.repeat(64), scenarioIds: [], scenarioSelection: 'explicit' },
  )
  return {
    fixed,
    context,
    tx,
    resolver,
    advanceCase: () => {
      identity.currentRevisionId = uid(999)
    },
    revoke: async (use: 'process' | 'internal_report') => {
      const value: EnterpriseSourceRightsRevision = {
        ...pastRights,
        id: uid(305),
        revisionNo: 2,
        parentRevisionId: pastRights.id,
        createdAt: context.now.toISOString(),
        checkedAt: context.now.toISOString(),
        permissions: { ...pastRights.permissions, [use]: 'denied' },
      }
      currentRights = { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
    },
  }
}

describe('고정된 등록 결과 원값의 현재 열람과 재현', () => {
  it('hash를 다시 만든 packet 수치도 같은 실제 dataset 원값과 다르면 거부합니다', async () => {
    const f = await fixture()
    const altered = {
      ...f.fixed,
      canonicalInput: {
        ...f.fixed.canonicalInput,
        registeredResults: f.fixed.canonicalInput.registeredResults.map((row) => ({
          ...row,
          packet: {
            ...row.packet,
            counts: { evaluated: '4', jointPassed: '2', missing: '0' },
            quality: {
              status: 'calculated' as const,
              value: '0.5',
              metric: 'joint_quality_slo_pass_rate' as const,
              scope: 'measured_subset' as const,
              confidence: 'assumed' as const,
            },
          },
        })),
      },
    }
    expect(await hasher.sha256Hex(canonicalJson(altered))).not.toBe(
      await hasher.sha256Hex(canonicalJson(f.fixed)),
    )
    await expect(f.resolver.requireAccess(f.context, altered, f.tx, 'read')).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('현재 process 회수는 새 처리만 막고 당시 허용된 결과의 현재 read·report는 유지합니다', async () => {
    const f = await fixture()
    await f.revoke('process')
    await expect(
      f.resolver.requireAccess(f.context, f.fixed, f.tx, 'read'),
    ).resolves.toBeUndefined()
    await expect(
      f.resolver.requireAccess(f.context, f.fixed, f.tx, 'process'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('당시 권리가 허용됐어도 현재 파생 보고 회수는 새 packet 열람을 허용하지 않습니다', async () => {
    const f = await fixture()
    await f.revoke('internal_report')
    await expect(f.resolver.requireAccess(f.context, f.fixed, f.tx, 'read')).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
  })
  it('이전 선택의 역사 head는 대체 시 접근할 수 있지만 새 분석의 현재 head 조건은 유지합니다', async () => {
    const f = await fixture()
    f.advanceCase()
    await expect(
      f.resolver.requireStoredEvaluationAccess(f.context, f.fixed, f.tx, 'process'),
    ).resolves.toBeUndefined()
    await expect(
      f.resolver.requireAccess(f.context, f.fixed, f.tx, 'process'),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
  })
  it('과거 head를 허용하는 내부 선택 접근도 현재 process 회수를 우회하지 않습니다', async () => {
    const f = await fixture()
    f.advanceCase()
    await f.revoke('process')
    await expect(
      f.resolver.requireStoredEvaluationAccess(f.context, f.fixed, f.tx, 'process'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
})
