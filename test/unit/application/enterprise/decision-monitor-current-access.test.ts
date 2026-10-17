import { describe, it, expect, vi } from 'vitest'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import type { StoredDecisionWorkSignal } from '@/application/enterprise/ports/decision-work-signal-store'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { reduceDecisionWorkSignalOccurrence } from '@/domain/enterprise/decision-work-signal'
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
describe('모니터 작업의 두 번째 snapshot에서 현재 원천 권리를 확인합니다', () => {
  it('보존 기한을 지난 두 번째 조회를 첫 번째 권리 결과로 반환하지 않습니다', async () => {
    const scope = { organizationId: id(1), dataMode: 'demo' as const },
      c: RequestContext = {
        actor: {
          kind: 'user',
          userId: id(2),
          memberships: [],
          platformRoles: [],
          verifiedEmail: null,
        },
        requestId: 'access',
        now: new Date('2026-11-01T00:00:00Z'),
      }
    const source = { revisionId: id(4), payloadHash: 'a'.repeat(64) }
    const policy = {
      revisionId: id(6),
      payloadHash: 'c'.repeat(64),
      version: 'decision-work-signal/3',
      clearAfterMs: 86400000,
      reopenAfterMs: 86400000,
      maxNormalGapMs: 21600000,
    }
    const signal: StoredDecisionWorkSignal = {
      ...scope,
      format: 'ai-cost-dashboard/decision-work-signal',
      version: 3,
      monitorId: id(7),
      workItemId: id(3),
      workflowRevisionId: id(5),
      generation: 1,
      syntheticDependency: true,
      serviceId: id(8),
      targetRevisionId: id(9),
      conditionRevisionId: id(6),
      causeRevisionId: id(9),
      policy,
      occurrence: reduceDecisionWorkSignalOccurrence('fixed', policy, null, {
        source,
        observedAt: c.now.toISOString(),
        match: 'matched',
        severity: 'minor',
      }).state!,
      sources: [{ ...source, entityId: id(4) }],
      sampleBindings: [
        {
          comparisonId: id(4),
          comparisonHash: source.payloadHash,
          economicSampleKey: 'd'.repeat(64),
          metric: 'cost_delta',
          observedAt: c.now.toISOString(),
        },
      ],
      transition: 'create',
      notify: true,
      commandId: null,
      commandHash: null,
      payloadHash: 'b'.repeat(64),
    }
    const tx = { workSignals: { get: async () => signal } } as unknown as ObservationReadPorts
    const unitOfWork = {
      readSnapshot: async <T>(work: (tx: ObservationReadPorts) => Promise<T>) => work(tx),
    } as EnterpriseObservationUnitOfWork
    const service = new ManageDecisionWorkSignals({
      unitOfWork,
      ids: { next: () => id(5) },
      hasher: { sha256Hex: async () => '' },
      requestNow: () => new Date('2026-11-02T00:00:00Z'),
    })
    const times: string[] = []
    vi.spyOn(service, 'requireSourceAccess').mockImplementation(async (context) => {
      times.push(context.now.toISOString())
      if (context.now.getTime() > c.now.getTime())
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    })
    await expect(service.read(c, { scope, workItemId: id(3) })).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(times).toEqual(['2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z'])
  })
})
