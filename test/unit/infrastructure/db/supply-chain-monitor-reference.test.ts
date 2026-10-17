import { describe, expect, it, vi } from 'vitest'
import { DrizzleDecisionMonitorStore } from '@/infrastructure/db/repositories/decision-monitor-store'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import { PlatformError } from '@/application/platform/platform-errors'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { uid } from '../../domain/enterprise/decision-fixtures'

async function fixture() {
  const f = await supplyChainReviewFixture()
  const c = {
    actor: { kind: 'anonymous' as const },
    now: new Date('2026-10-13T01:00:00Z'),
    requestId: 'monitor-ref',
  }
  const monitor: DecisionMonitorSpecification = {
    ...f.scope,
    id: uid(960),
    serviceId: uid(1),
    targetRevisionId: f.stored.id,
    conditionRevisionId: uid(961),
    conditionPayloadHash: '1'.repeat(64),
    causeType: 'cost_change',
    condition: {
      kind: 'metric',
      metric: 'cost_delta',
      period: f.report.period,
      unit: 'KRW',
      operator: 'gt',
      threshold: '100',
    },
    majorCondition: null,
    policy: {
      revisionId: uid(961),
      payloadHash: '2'.repeat(64),
      version: 'decision-work-signal/3',
      clearAfterMs: 86400000,
      reopenAfterMs: 86400000,
      maxNormalGapMs: 21600000,
    },
    cohort: {
      populationId: 'fixed-population',
      cohortId: 'fixed-cohort',
      definitionRevisionIds: [uid(20)],
      basis: 'cohort_complete',
    },
  }
  const requireReference = vi.fn(async () => {})
  const tx = {
    currentAccess: { requireWriteAccess: vi.fn() },
    evaluations: {
      getWorkflowById: vi.fn(async () => null),
      getSupplyChainById: vi.fn(async () => f.stored),
    },
    cases: {
      getRevision: vi.fn(
        async () => f.stored.document.inputManifest.input.canonicalInput.caseRevision,
      ),
    },
    observationReferences: { require: requireReference, requiredReadReferences: () => [] },
  } as unknown as ObservationTransactionalPorts
  const db = {
    execute: vi.fn(async () => ({
      rows: [
        {
          payload_hash: monitor.conditionPayloadHash,
          payload: { condition: monitor.condition, targetRevisionId: monitor.targetRevisionId },
        },
      ],
    })),
  } as unknown as PlatformDatabase
  const store = new DrizzleDecisionMonitorStore(db, c, tx, {} as ManageDecisionWorkSignals)
  vi.spyOn(store, 'readMonitor').mockResolvedValue(monitor)
  return { ...f, c, monitor, store, requireReference }
}
describe('기존 모니터의 등록 공급망 고정 실행 참조', () => {
  it('새 고정 실행을 찾은 뒤에도 기존 업무·조건 head·process 원천권리를 확인한다', async () => {
    const f = await fixture()
    await f.store.requireCurrentProcessing(f.c, f.scope, f.monitor.id)
    expect(f.requireReference).toHaveBeenCalledWith(
      f.scope,
      f.monitor.serviceId,
      'target_revision',
      f.stored.id,
      f.c,
      'process',
    )
  })
  it('새 고정 실행 존재만으로 현재 process 권리 철회를 우회하지 않는다', async () => {
    const f = await fixture()
    f.requireReference.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(
      f.store.requireCurrentProcessing(f.c, f.scope, f.monitor.id),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
})
