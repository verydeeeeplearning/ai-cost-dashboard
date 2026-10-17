import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  ManageDecisionValueAttribution,
  decisionValueEffectKey,
} from '@/application/enterprise/use-cases/manage-decision-value-attribution'
import { evaluateDecisionFollowupComparison } from '@/domain/enterprise/decision-followup-comparison'
import type { ValueClaimRevision } from '@/domain/enterprise/realized-value'
import type {
  DecisionFollowupComparisonDocument,
  CreateDecisionFollowupComparison,
} from '@/application/enterprise/dtos/decision-followup-comparison'
import type {
  CreateDecisionValueAttribution,
  StoredDecisionValueAttribution,
} from '@/application/enterprise/dtos/decision-value-attribution'
import type { DecisionValueEffectOwner } from '@/domain/enterprise/decision-value-attribution'
import type {
  DecisionValueAttributionWritePorts,
  DecisionValueAttributionSourceReader,
} from '@/application/enterprise/ports/decision-value-attributions'
import { PlatformError } from '@/application/platform/platform-errors'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
async function setup() {
  const f = decisionFollowupFixture(),
    hasher = {
      sha256Hex: async (input: string) => createHash('sha256').update(input).digest('hex'),
    },
    effectOrigin = {
      sourceEntityId: followupId(550),
      economicEventId: 'fixed-labor-event',
      kind: 'potential_labor' as const,
    }
  const effectKey = await decisionValueEffectKey(f.scope, effectOrigin, hasher)
  const selection: CreateDecisionFollowupComparison = {
    ...f.scope,
    caseId: followupId(551),
    decisionRecordId: f.execution.observation.decisionRecordId,
    evaluationRunId: f.originalPlan.evaluationRunId,
    evaluationFingerprint: f.originalPlan.fingerprint,
    executionPlanRevisionId: f.execution.planRevisionId,
    executionObservationRevisionId: f.execution.observation.id,
    applicationCoverageRevisionId: f.execution.coverage.sourceRevisionId,
    adjustedPlanLedgerRevisionId: null,
    actualCostLedgerRevisionId: null,
    adjustedOutcomeDatasetRevisionId: f.adjustedOutcome.dataset.id,
    actualOutcomeDatasetRevisionId: f.actualOutcome.dataset.id,
    adjustedLaborDatasetRevisionId: f.adjustedLabor.dataset.id,
    actualLaborDatasetRevisionId: f.actualLabor.dataset.id,
    parentComparisonId: null,
    producerEventKey: 'source-one',
    logicalCommandId: 'comparison-one',
  }
  const comparison: DecisionFollowupComparisonDocument = {
    ...f.scope,
    id: followupId(560),
    schemaVersion: 1,
    policyVersion: 'decision-followup-comparison/1',
    caseId: selection.caseId,
    caseRevisionId: f.originalPlan.caseRevisionId,
    decisionRecordId: selection.decisionRecordId,
    evaluationRunId: selection.evaluationRunId,
    evaluationFingerprint: selection.evaluationFingerprint,
    parentComparisonId: null,
    selection,
    sourcePins: [],
    commandHash: 'a'.repeat(64),
    inputManifestHash: 'b'.repeat(64),
    payloadHash: 'c'.repeat(64),
    createdAt: '2026-11-02T00:00:00Z',
    createdBy: f.execution.observation.createdBy,
    syntheticDependency: true,
    result: evaluateDecisionFollowupComparison(f),
    samples: [],
  }
  const claim: ValueClaimRevision = {
    ...f.basis,
    id: followupId(570),
    entityId: followupId(571),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'd'.repeat(64),
    createdAt: comparison.createdAt,
    createdBy: comparison.createdBy,
    kind: 'potential_labor',
    amount: '300',
    effectKey,
    duplicateResolution: 'representative',
    state: 'reviewed',
    evidenceRevisionIds: [followupId(572)],
    adjustments: [],
    syntheticDependency: true,
  }
  const context = {
    actor: {
      kind: 'user' as const,
      userId: claim.createdBy,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: 'value-attribution',
    now: new Date(comparison.createdAt),
  }
  const input: CreateDecisionValueAttribution = {
    ...f.scope,
    caseId: comparison.caseId,
    comparisonId: comparison.id,
    comparisonPayloadHash: comparison.payloadHash,
    valueClaimRevisionId: claim.id,
    valueClaimPayloadHash: claim.payloadHash,
    resolution: 'representative',
    logicalCommandId: 'attribution-one',
  }
  const store = new Map<string, StoredDecisionValueAttribution>(),
    owners = new Map<string, DecisionValueEffectOwner>(),
    audits: string[] = []
  const sources = {
    hydrate: vi.fn<DecisionValueAttributionSourceReader['hydrate']>(async () => ({
      comparison,
      claim,
      effectOrigin,
      dataReferences: [],
    })),
    requireCurrentSources: vi.fn<DecisionValueAttributionSourceReader['requireCurrentSources']>(
      async () => {},
    ),
  }
  const ports: DecisionValueAttributionWritePorts = {
    currentAccess: {
      requireReadAccess: async () => context.actor,
      requireWriteAccess: async () => context.actor,
    },
    sources,
    attributions: {
      list: async () => [...store.values()],
      getById: async (_scope, id) => store.get(id) ?? null,
      findCommand: async (_scope, _case, _actor, key) =>
        [...store.values()].find((doc) => doc.logicalCommandId === key) ?? null,
      getRepresentativeOwner: async (_scope, key) => owners.get(key) ?? null,
      reserveRepresentative: async (_scope, owner) => {
        const prior = owners.get(owner.effectKey)
        if (prior && (prior.caseId !== owner.caseId || prior.valueEntityId !== owner.valueEntityId))
          return false
        owners.set(owner.effectKey, owner)
        return true
      },
      insert: async (doc) => {
        store.set(doc.id, doc)
      },
    },
    audit: {
      recordAttribution: async (_c, doc) => {
        audits.push(doc.id)
      },
    },
  }
  let id = 600
  const service = new ManageDecisionValueAttribution({
    unitOfWork: {
      readSnapshot: async (work) => work(ports),
      writeSnapshot: async (work) => work(ports),
    },
    hasher,
    ids: { next: () => followupId(id++) },
    writerEnabled: true,
  })
  return {
    f,
    input,
    service,
    context,
    claim,
    comparison,
    effectOrigin,
    sources,
    store,
    owners,
    audits,
    ports,
  }
}
describe('고정 원천 가치의 대표 귀속 명령', () => {
  it('귀속의 원래 검토를 보존하고 현재 반려 개정은 별도로 표시합니다', async () => {
    const f = await setup(),
      document = await f.service.create(f.context, f.input)
    const current = {
      ...f.claim,
      id: followupId(699),
      revisionNo: 2,
      parentRevisionId: f.claim.id,
      payloadHash: 'e'.repeat(64),
      state: 'rejected' as const,
    }
    f.sources.hydrate.mockResolvedValue({
      comparison: f.comparison,
      claim: f.claim,
      effectOrigin: f.effectOrigin,
      dataReferences: [],
      currentClaim: current,
    })
    const view = await f.service.listInSnapshot(
      f.context,
      f.f.scope,
      { caseId: f.input.caseId, comparisonId: f.comparison.id },
      f.ports,
    )
    expect(view.items[0]).toMatchObject({
      document: { id: document.id },
      claim: { id: f.claim.id, state: 'reviewed' },
      currentClaim: { revisionId: current.id, state: 'rejected', isPinnedRevision: false },
    })
    expect(view.items[0]?.currentRestrictions).toContain('VALUE_CLAIM_NOT_CURRENT')
    expect(view.items[0]?.currentRestrictions).toContain('VALUE_CLAIM_REJECTED')
    expect(f.audits).toHaveLength(1)
  })
  it('기존 검토를 참조해 귀속을 저장하고 성공 재전송과 현재 권리 회수를 확인합니다', async () => {
    const f = await setup(),
      first = await f.service.create(f.context, f.input)
    expect(await f.service.create(f.context, f.input)).toEqual(first)
    expect(f.store.size).toBe(1)
    expect(f.audits).toHaveLength(1)
    f.sources.requireCurrentSources.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.service.create(f.context, f.input)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
  })
  it('같은 원천 성과를 다른 안건에 대표 귀속하거나 effect key를 바꿔 우회하지 못합니다', async () => {
    const f = await setup()
    await f.service.create(f.context, f.input)
    const next = { ...f.comparison, caseId: followupId(999) }
    f.sources.hydrate.mockResolvedValue({
      comparison: next,
      claim: f.claim,
      effectOrigin: f.effectOrigin,
      dataReferences: [],
    })
    await expect(
      f.service.create(f.context, {
        ...f.input,
        caseId: next.caseId,
        logicalCommandId: 'other-case',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    f.sources.hydrate.mockResolvedValue({
      comparison: f.comparison,
      claim: { ...f.claim, effectKey: 'renamed-same-effect' },
      effectOrigin: f.effectOrigin,
      dataReferences: [],
    })
    await expect(
      f.service.create(f.context, { ...f.input, logicalCommandId: 'renamed-effect' }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    expect(f.store.size).toBe(1)
  })
  it('합성 finance_confirmed는 새 귀속 경로에서도 저장·감사를 만들지 못합니다', async () => {
    const f = await setup()
    f.sources.hydrate.mockResolvedValue({
      comparison: f.comparison,
      claim: { ...f.claim, state: 'finance_confirmed' },
      effectOrigin: f.effectOrigin,
      dataReferences: [],
    })
    await expect(f.service.create(f.context, f.input)).rejects.toThrow()
    expect(f.store.size).toBe(0)
    expect(f.audits).toHaveLength(0)
  })
  it('같은 원천 사건을 다른 가치 종류로 부르더라도 효과 식별자는 바뀌지 않습니다', async () => {
    const f = await setup(),
      hasher = {
        sha256Hex: async (input: string) => createHash('sha256').update(input).digest('hex'),
      }
    expect(
      await decisionValueEffectKey(f.f.scope, { ...f.effectOrigin, kind: 'cash_saving' }, hasher),
    ).toBe(await decisionValueEffectKey(f.f.scope, f.effectOrigin, hasher))
  })
})
