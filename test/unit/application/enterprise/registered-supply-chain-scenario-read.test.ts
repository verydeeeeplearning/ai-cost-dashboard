import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  RegisteredSupplyChainScenarioResolver,
  type RegisteredSupplyChainScenario,
} from '@/application/enterprise/registered-supply-chain-scenarios'
import { registerSupplyChainScenarioFixture } from '../../../support/registered-supply-chain-scenario-fixture'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  EnterpriseEvidenceSourceRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceRevision,
  EnterpriseApplicabilityRevision,
  EnterpriseSourceControl,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'
import type { RegisteredEndpointPolicy } from '@/application/enterprise/registered-supply-chain-endpoint-policy'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture(endpointPolicy?: RegisteredEndpointPolicy | null) {
  const sources = new Map<string, EnterpriseEvidenceSourceRevision>(),
    rights = new Map<string, EnterpriseSourceRightsRevision>(),
    captures = new Map<string, EnterpriseEvidenceCaptureRevision>(),
    evidences = new Map<string, EnterpriseEvidenceRevision>(),
    applications = new Map<string, EnterpriseApplicabilityRevision>(),
    raw = new Map<string, Uint8Array>(),
    controls = new Map<string, EnterpriseSourceControl>()
  const repository: EnterpriseEvidenceRepository = {
    insertSource: vi.fn(async () => {}),
    getSource: vi.fn(async () => null),
    getSourceRevision: vi.fn(async (_, id) => sources.get(id) ?? null),
    saveSourceRevision: vi.fn(async (_, input) => {
      sources.set(input.revision.id, input.revision)
      return true
    }),
    getSourceControl: vi.fn(async (_, id) => controls.get(id) ?? null),
    getRightsRevision: vi.fn(async (_, id) => rights.get(id) ?? null),
    saveRightsRevision: vi.fn(async (context, input) => {
      rights.set(input.revision.id, input.revision)
      controls.set(input.revision.sourceRevisionId, {
        context,
        sourceRevisionId: input.revision.sourceRevisionId,
        currentRightsRevisionId: input.revision.id,
        rightsGeneration: 1,
        currentStateRevisionId: null,
        stateGeneration: 0,
        state: 'unconfirmed',
      })
      return true
    }),
    getSourceState: vi.fn(async () => null),
    saveSourceState: vi.fn(async (_, input) => {
      const old = controls.get(input.revision.sourceRevisionId)!
      controls.set(input.revision.sourceRevisionId, {
        ...old,
        currentStateRevisionId: input.revision.id,
        stateGeneration: 1,
        state: input.revision.state,
      })
      return true
    }),
    insertCapture: vi.fn(async (value, bytes) => {
      captures.set(value.id, value)
      if (bytes) raw.set(value.id, bytes)
    }),
    getCapture: vi.fn(async (_, id) => captures.get(id) ?? null),
    insertEvidence: vi.fn(async (value) => {
      evidences.set(value.id, value)
    }),
    getEvidence: vi.fn(async (_, id) => evidences.get(id) ?? null),
    insertApplicability: vi.fn(async (value) => {
      applications.set(value.id, value)
    }),
    readCaptureBytes: vi.fn(async (_, id) => raw.get(id) ?? null),
    requireCurrentRights: vi.fn(async (_, id) => {
      const value = rights.get(controls.get(id)!.currentRightsRevisionId!)!
      return value
    }),
    readFixedEvidenceBinding: vi.fn(async (_, evidenceId, applicationId, targetId) => {
      const evidence = evidences.get(evidenceId),
        applicability = applications.get(applicationId)
      if (!evidence || !applicability || applicability.target.revisionId !== targetId) return null
      return {
        source: sources.get(evidence.sourceRevisionId)!,
        evidence,
        capture: captures.get(evidence.captureRevisionId)!,
        rights: rights.get(evidence.rightsRevisionId)!,
        applicability,
      }
    }),
  }
  const definition = {
    ...measurementDefinition,
    payloadHash: await enterpriseRevisionHash(measurementDefinition, hasher),
  }
  const requested = {
    ...measurementRequirement,
    supplyChain: {
      format: 'workload-supply-chain-requirement' as const,
      version: 1 as const,
      languages: ['ko'],
      capabilities: [],
      minimumContextTokens: 16000,
      policy: {
        processingRegions: ['KR'],
        storageRegions: ['KR'],
        maximumRetentionDays: 7,
        allowsTraining: false,
        requiresTenantIsolation: true,
        allowedLicenses: ['mit'],
      },
    },
  }
  const requirement = { ...requested, payloadHash: await enterpriseRevisionHash(requested, hasher) }
  const decision = {
    ...caseRevision,
    organizationId: definition.organizationId,
    dataMode: definition.dataMode,
    period: definition.period,
    outcomeDefinitionRevisionId: definition.id,
    requirementRevisionId: requirement.id,
    targets: [
      {
        type: 'service' as const,
        organizationId: definition.organizationId,
        dataMode: definition.dataMode,
        serviceId: definition.serviceId,
        serviceRevisionId: uid(2),
      },
    ],
  }
  const declaration: RegisteredSupplyChainScenario = {
    format: 'registered-supply-chain-scenario',
    version: 1,
    caseRevisionId: decision.id,
    alternativeRevisionId: uid(8),
    requirementRevisionId: requirement.id,
    applicabilityRevisionId: uid(510),
    mode: 'realtime',
    demand: '100',
    hours: '3',
    configuration: {
      modelKey: 'model-a',
      engineKey: 'engine-a',
      precisionKey: 'bf16',
      inputTokens: 1000,
      outputTokens: 100,
      concurrency: 1,
      configurationHash: 'a'.repeat(64),
    },
    probe: null,
    topology: {
      physicalChipsPerReplica: 1,
      physicalChipIds: ['chip-a'],
      rentalChipBundle: 4,
      minimumCommittedChips: 0,
      minimumRentalHours: '1',
      allocatedPhysicalChips: null,
      recipeFits: null,
    },
    deadline: null,
    failureDomainKeys: [],
    reserveFailureDomainKeys: [],
    ...(endpointPolicy === undefined ? {} : { endpointPolicy }),
  }
  let sequence = 600
  const registered = await registerSupplyChainScenarioFixture({
    repository,
    hasher,
    scope: decision,
    nextId: () => uid(sequence++),
    scenarioId: uid(500),
    declaration,
    serviceId: definition.serviceId,
    serviceRevisionId: uid(2),
    actorId: uid(101),
    at: '2026-11-01T00:00:00Z',
    observedProbe: false,
  })
  const tx = {
    evidence: repository,
    currentAccess: { requireReadAccess: vi.fn() },
    measurements: {
      getOutcomeDefinition: vi.fn(async () => definition),
      getRequirement: vi.fn(async () => requirement),
    },
  } as unknown as EnterpriseReadPorts
  const base = {
    caseRevision: decision,
    alternatives: [
      {
        ...makeAlternative(8),
        period: decision.period,
        outcomeDefinitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
      },
    ],
    registeredResults: [],
  }
  const context = {
    actor: { kind: 'system' },
    now: new Date('2026-11-01T00:00:00Z'),
  } as unknown as RequestContext
  return {
    repository,
    registered,
    raw,
    controls,
    rights,
    tx,
    base,
    context,
    service: new RegisteredSupplyChainScenarioResolver({ hasher }),
  }
}
describe('저장 선언안의 동일 snapshot 읽기', () => {
  it('등록 packet의 정책 미확인을 capture 부재 때 유지하고 sidecar로 회사 policy만 판정합니다', async () => {
    const policy: RegisteredEndpointPolicy = {
      processingRegions: ['KR'],
      storageRegions: ['KR'],
      maximumRetentionDays: 7,
      allowsTraining: false,
      tenantIsolation: true,
      license: 'mit',
    }
    for (const [declaration, state] of [
      [undefined, 'unknown'],
      [policy, 'pass'],
      [{ ...policy, maximumRetentionDays: 8 }, 'fail'],
    ] as const) {
      const f = await fixture(declaration),
        result = await f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId])
      expect(result.evidence?.[0]?.checks).toEqual([
        expect.objectContaining({ condition: 'policy', state }),
      ])
      expect(result.capacity?.[0]?.evaluation.alternatives[0]?.executionEligible).toBe(false)
    }
  })
  it('실제 capture bytes hash와 service applicability를 읽고 미등록 회사 goodput은 unknown으로 반환합니다', async () => {
    const f = await fixture(),
      result = await f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId])
    expect(result.capacity?.[0]).toMatchObject({
      scenarioId: f.registered.scenarioId,
      sourceHash: f.registered.sourceHash,
      costs: null,
      evaluation: { alternatives: [{ sizing: { status: 'unknown' }, executionEligible: false }] },
    })
    expect(f.repository.readCaptureBytes).toHaveBeenCalled()
    expect(f.tx.currentAccess.requireReadAccess).toHaveBeenCalledWith(
      expect.objectContaining({ references: [expect.objectContaining({ kind: 'organization' })] }),
    )
  })
  it('동일한 byteLength라도 원문이 변하면 capturehash와 달라 계산하지 않습니다', async () => {
    const f = await fixture(),
      bytes = new Uint8Array(f.registered.bytes)
    bytes[bytes.length - 2] = 32
    f.raw.set(f.registered.capture.id, bytes)
    await expect(
      f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId]),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('읽기권이 있어도 철회한 현재 source는 고정 sourcehash로 우회하지 않습니다', async () => {
    const f = await fixture(),
      old = f.controls.get(f.registered.source.id)!
    f.controls.set(old.sourceRevisionId, { ...old, state: 'access_restricted' })
    await expect(
      f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId], 'read'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('열람과 처리 권리를 분리하여 process 미확인 자료를 새 계산에 쓰지 않습니다', async () => {
    const f = await fixture(),
      rights = {
        ...f.registered.rights,
        permissions: { ...f.registered.rights.permissions, process: 'unconfirmed' as const },
      }
    f.rights.set(rights.id, rights)
    expect(
      (await f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId], 'read'))
        .capacity,
    ).toHaveLength(1)
    await expect(
      f.service.prepare(f.context, f.base, f.tx, [f.registered.scenarioId], 'process'),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
  })
  it('17개 또는 중복 선언 refs는 원천을 조회하기 전에 거부합니다', async () => {
    const f = await fixture()
    for (const ids of [
      [f.registered.scenarioId, f.registered.scenarioId],
      Array.from({ length: 17 }, (_, i) => uid(700 + i)),
    ])
      await expect(f.service.prepare(f.context, f.base, f.tx, ids)).rejects.toMatchObject({
        code: 'QUOTA_EXCEEDED',
      })
    expect(f.repository.getEvidence).not.toHaveBeenCalled()
  })
})
