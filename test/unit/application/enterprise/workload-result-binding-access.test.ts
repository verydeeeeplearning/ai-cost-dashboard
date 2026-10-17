import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { requireWorkloadResultBindingAccess } from '@/application/enterprise/workload-result-binding-access'
import { hashWorkloadResultTarget } from '@/application/enterprise/registered-workload-result'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'
import type { RequestContext } from '@/application/platform/request-context'
import type { WorkloadResultBinding } from '@/domain/enterprise/workload-result-binding'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import {
  measurementDataset,
  measurementDefinition,
  measurementRequirement,
  outcomeRow,
} from '../../../support/enterprise-measurements'

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const hasher = { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') }
async function setup() {
  const dataset = { ...measurementDataset([outcomeRow()]) }
  dataset.payloadHash = await enterpriseRevisionHash(dataset, hasher)
  const scope = { organizationId: dataset.organizationId, dataMode: dataset.dataMode }
  const sourceContext = { ...scope, scope: 'organization' as const }
  const target = {
    configurationKey: 'config-1',
    configurationHash: 'b'.repeat(64),
    packRevisionId: 'rubric/1',
    packHash: 'c'.repeat(64),
    cohortId: dataset.cohort.cohortId,
    split: null,
    holdout: null,
  }
  let rights: EnterpriseSourceRightsRevision = {
    id: uid(41),
    entityId: uid(42),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'd'.repeat(64),
    createdAt: dataset.createdAt,
    createdBy: dataset.createdBy,
    sourceKind: 'telemetry',
    sourceRevisionId: uid(40),
    checkedAt: dataset.createdAt,
    evidenceLocation: 'document:terms/1',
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
  const binding: WorkloadResultBinding = {
    ...scope,
    format: 'workload-result-binding',
    version: 1,
    definitionRevisionId: measurementDefinition.id,
    definitionHash: measurementDefinition.payloadHash,
    requirementRevisionId: measurementRequirement.id,
    requirementHash: measurementRequirement.payloadHash,
    serviceId: dataset.serviceId,
    period: dataset.period,
    populationId: dataset.populationId,
    unit: 'item',
    result: { kind: 'dataset', revisionId: dataset.id, payloadHash: dataset.payloadHash },
    sourceHash: dataset.sourceHash,
    sourceRevisionId: uid(40),
    sourceContext,
    target,
    targetHash: await hashWorkloadResultTarget(hasher, target),
    metadataHash: null,
    rightsRevisionId: rights.id,
    rightsHash: rights.payloadHash,
    sourceStateRevisionId: uid(43),
    checkedAt: dataset.createdAt,
    applicability: 'unknown',
    reasonCodes: ['RESULT_METADATA_UNAVAILABLE'],
  }
  let denied = false
  const requireReadAccess = vi.fn(
    async (request: { references?: readonly { dataKind?: string }[] }) => {
      if (denied && request.references?.some((ref) => ref.dataKind === 'measurement'))
        throw new PlatformError('FORBIDDEN')
    },
  )
  const getDatasetRevision = vi.fn(async () => dataset)
  const requireCurrentRights = vi.fn(async () => rights)
  const tx = {
    currentAccess: { requireReadAccess },
    measurements: {
      getDatasetRevision,
      getImport: vi.fn(async () => ({
        id: dataset.sourceImportId,
        sourceRevisionId: uid(40),
        sourceHash: dataset.sourceHash,
      })),
    },
    evidence: {
      getSourceRevision: vi.fn(async () => ({
        id: uid(40),
        context: sourceContext,
        sourceKind: 'telemetry',
      })),
      requireCurrentRights,
    },
  } as unknown as EnterpriseReadPorts
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(44),
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: 'binding-access',
    now: new Date(dataset.createdAt),
  }
  return {
    tx,
    context,
    scope,
    binding,
    requireReadAccess,
    getDatasetRevision,
    requireCurrentRights,
    revokeRole: () => {
      denied = true
    },
    setRights: (change: Partial<EnterpriseSourceRightsRevision>) => {
      rights = { ...rights, ...change }
    },
  }
}

describe('등록 결과의 현재 접근 경계', () => {
  it('내부 dataset 파생값에도 measurement 권한을 적용하고 현재 역할 회수를 다시 확인합니다', async () => {
    const f = await setup()
    expect(
      await requireWorkloadResultBindingAccess(
        f.tx,
        f.context,
        f.scope,
        [f.binding],
        'read',
        hasher,
      ),
    ).toEqual([
      { kind: 'organization', organizationId: f.scope.organizationId, dataKind: 'measurement' },
    ])
    f.revokeRole()
    await expect(
      requireWorkloadResultBindingAccess(f.tx, f.context, f.scope, [f.binding], 'read', hasher),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.getDatasetRevision).toHaveBeenCalledOnce()
  })
  it('처리 권리 회수는 새 처리를 막지만 허용된 과거 읽기와 구분합니다', async () => {
    const f = await setup()
    f.setRights({
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'denied',
        internal_report: 'allowed',
        external_report: 'denied',
        redistribute: 'denied',
      },
    })
    await expect(
      requireWorkloadResultBindingAccess(f.tx, f.context, f.scope, [f.binding], 'read', hasher),
    ).resolves.toHaveLength(1)
    await expect(
      requireWorkloadResultBindingAccess(f.tx, f.context, f.scope, [f.binding], 'process', hasher),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    f.setRights({ validUntil: f.context.now.toISOString() })
    await expect(
      requireWorkloadResultBindingAccess(f.tx, f.context, f.scope, [f.binding], 'read', hasher),
    ).rejects.toThrow()
  })
  it('다른 scope·public 은닉·metadata 고정 hash 위조를 거부합니다', async () => {
    const f = await setup()
    for (const change of [
      { organizationId: uid(999) },
      { sourceContext: { scope: 'public' as const } },
      { metadataHash: 'f'.repeat(64) },
    ])
      await expect(
        requireWorkloadResultBindingAccess(
          f.tx,
          f.context,
          f.scope,
          [{ ...f.binding, ...change }],
          'read',
          hasher,
        ),
      ).rejects.toThrow()
  })
  it('합성 fact의 billing 분류와 조직 invoice evidence를 public 참조로 숨기지 않습니다', async () => {
    const f = await setup()
    const factBinding: WorkloadResultBinding = {
      ...f.binding,
      sourceHash: 'e'.repeat(64),
      result: {
        kind: 'fact',
        revisionId: uid(90),
        payloadHash: 'e'.repeat(64),
        sourceId: 'ci-feed',
        sourceRecordKey: 'bill-1',
        sourceRevision: 'feed/1',
      },
    }
    f.setRights({ sourceKind: 'synthetic_fixture' })
    const tx = {
      ...f.tx,
      facts: {
        getFact: vi.fn(async () => ({
          id: uid(90),
          fact: {
            ...f.scope,
            kind: 'billing',
            sourceKind: 'synthetic_fixture',
            payloadHash: 'e'.repeat(64),
          },
        })),
      },
      evidence: {
        ...f.tx.evidence,
        getSourceRevision: vi.fn(async () => ({
          id: uid(40),
          context: f.binding.sourceContext,
          sourceKind: 'synthetic_fixture',
        })),
      },
    } as unknown as EnterpriseReadPorts
    expect(
      await requireWorkloadResultBindingAccess(
        tx,
        f.context,
        f.scope,
        [factBinding],
        'read',
        hasher,
      ),
    ).toEqual([
      { kind: 'organization', organizationId: f.scope.organizationId, dataKind: 'billing' },
    ])
    f.setRights({ sourceKind: 'organization_invoice' })
    const evidenceBinding: WorkloadResultBinding = {
      ...f.binding,
      sourceHash: 'e'.repeat(64),
      result: { kind: 'evidence', revisionId: uid(91), payloadHash: 'e'.repeat(64) },
    }
    const evidenceTx = {
      ...f.tx,
      evidence: {
        ...f.tx.evidence,
        getSourceRevision: vi.fn(async () => ({
          id: uid(40),
          context: f.binding.sourceContext,
          sourceKind: 'organization_invoice',
        })),
        getEvidence: vi.fn(async () => ({
          context: f.binding.sourceContext,
          sourceRevisionId: uid(40),
          payloadHash: 'e'.repeat(64),
          provenance: { sourceKind: 'organization_invoice', syntheticDependency: false },
        })),
      },
    } as unknown as EnterpriseReadPorts
    expect(
      await requireWorkloadResultBindingAccess(
        evidenceTx,
        f.context,
        f.scope,
        [evidenceBinding],
        'read',
        hasher,
      ),
    ).toEqual([
      { kind: 'organization', organizationId: f.scope.organizationId, dataKind: 'billing' },
    ])
  })
  it('실제 안건 read consumer도 binding 권한을 확인하며 구형 대안에는 새 필드를 넣지 않습니다', async () => {
    const f = await setup()
    const old = {
      ...makeAlternative(10),
      ...f.scope,
      period: f.binding.period,
      components: [],
      evidence: [],
      requirementRevisionId: f.binding.requirementRevisionId,
      outcomeDefinitionRevisionId: f.binding.definitionRevisionId,
      outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_NOT_FIXED' },
      qualityRatio: null,
      costCoverage: 'unknown' as const,
      missingCostFields: ['cost'],
    }
    let alternative = { ...old, workloadResultBindings: [f.binding] }
    const revision = {
      ...caseRevision,
      ...f.scope,
      id: old.caseRevisionId,
      period: f.binding.period,
      baselineAlternativeRevisionId: old.id,
      alternativeRevisionIds: [old.id],
      targets: [
        {
          ...f.scope,
          type: 'service' as const,
          serviceId: f.binding.serviceId,
          serviceRevisionId: uid(75),
        },
      ],
    }
    const tx = {
      ...f.tx,
      cases: {
        getById: vi.fn(async () => ({ id: revision.entityId, currentRevisionId: revision.id })),
        getRevision: vi.fn(async () => revision),
        listAlternativeRevisions: vi.fn(async () => [alternative]),
      },
      evaluations: { getCurrentDecisionRecord: vi.fn(async () => null) },
    } as unknown as EnterpriseReadPorts
    const unitOfWork = {
      readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => work(tx),
    } as unknown as EnterpriseUnitOfWork
    const service = new EnterpriseDecisions({
      unitOfWork,
      hasher,
      ids: { next: () => uid(99) },
      capabilities: enterpriseCapabilities(),
    })
    const input = { scope: f.scope, caseId: revision.entityId }
    expect((await service.read(f.context, input)).alternatives[0]).toHaveProperty(
      'workloadResultBindings',
    )
    f.revokeRole()
    await expect(service.read(f.context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    alternative = old as typeof alternative
    expect((await service.read(f.context, input)).alternatives[0]).not.toHaveProperty(
      'workloadResultBindings',
    )
  })
})
