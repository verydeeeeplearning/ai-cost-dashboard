import { afterEach, describe, expect, it, vi } from 'vitest'
import { DrizzleEnterpriseReviewReader } from '@/infrastructure/db/repositories/enterprise-review-reader'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { EnterpriseReviewSources } from '@/application/enterprise/ports/enterprise-review-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { makeAlternative } from '../../domain/enterprise/decision-fixtures'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'

afterEach(() => vi.restoreAllMocks())
async function fixture() {
  const f = await supplyChainReviewFixture()
  const revision = f.stored.document.inputManifest.input.canonicalInput.caseRevision
  const common = {
    evaluations: {
      getById: vi.fn(async () => null),
      getWorkflowById: vi.fn(async () => null),
      getSupplyChainById: vi.fn(async () => f.stored),
      getCurrentDecisionRecord: vi.fn(async () => null),
    },
    cases: {
      getRevision: vi.fn(async () => revision),
      getById: vi.fn(async () => ({ currentRevisionId: revision.id, archivedAt: null })),
      getAlternativeRevision: vi.fn(async (_scope: unknown, id: string) =>
        makeAlternative(id.endsWith('6') ? 6 : 8),
      ),
    },
  } as unknown as EnterpriseReviewSources
  const database = { execute: vi.fn(async () => ({ rows: [] })) } as unknown as PlatformDatabase
  return {
    ...f,
    common,
    database,
    reader: new DrizzleEnterpriseReviewReader(database, common, null),
  }
}
describe('등록된 공급망 문서를 기존 decision report로 읽기', () => {
  it('전체 보고는 고정 원값을 재계산하지 않고 선언 원천의 현재 internal_report 권리를 확인합니다', async () => {
    const f = await fixture()
    vi.spyOn(
      EnterpriseDecisions.prototype,
      'readSupplyChainEvaluationInSnapshot',
    ).mockResolvedValue(f.stored)
    const requireAccess = vi.fn(
      async (
        _context: RequestContext,
        _fixed: DecisionSupplyChainDraftInput,
        _ports: EnterpriseReadPorts,
        purpose: string,
      ) => {
        if (purpose === 'internal_report') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      },
    )
    const prepare = vi.fn(async () => {
      throw new Error('보고 중 원값을 다시 계산하면 안 됩니다.')
    })
    const reader = new DrizzleEnterpriseReviewReader(f.database, f.common, null, {
      prepare,
      requireAccess,
    })
    await expect(
      reader.requireSourceUses(f.packet, ['read', 'internal_report'], '2026-10-13T01:00:00Z', {
        actor: {
          kind: 'user',
          userId: '11111111-1111-4111-8111-000000000101',
          verifiedEmail: null,
          memberships: [{ organizationId: f.scope.organizationId, roles: ['viewer'] }],
          platformRoles: [],
        },
        now: new Date('2026-10-13T01:00:00Z'),
        requestId: 'supply-chain-report-rights',
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(requireAccess).toHaveBeenCalledWith(
      expect.anything(),
      f.stored.document.inputManifest.input,
      expect.anything(),
      'internal_report',
    )
    expect(prepare).not.toHaveBeenCalled()
  })
  it('새 getter를 읽고 형식·fingerprint·원문·합성 표기를 그대로 유지한다', async () => {
    const f = await fixture()
    const before = JSON.stringify(f.stored.document)
    const packet = await f.reader.getFixed(f.scope, 'decision', f.stored.id)
    expect(packet?.fixed?.format).toBe('ai-cost-dashboard/token-supply-chain-evaluation')
    expect(packet?.document).toEqual(f.stored.document)
    expect(packet?.syntheticDependency).toBe(true)
    expect(JSON.stringify(f.stored.document)).toBe(before)
  })
  it('새 엔진 참조는 I14 현재 권리 reader를 호출하며 철회 오류를 통과시키지 않는다', async () => {
    const f = await fixture()
    const read = vi
      .spyOn(EnterpriseDecisions.prototype, 'readSupplyChainEvaluationInSnapshot')
      .mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(
      f.reader.requireSourceUses(f.packet, ['read', 'internal_report'], '2026-10-13T01:00:00Z', {
        actor: { kind: 'anonymous' },
        now: new Date('2026-10-13T01:00:00Z'),
        requestId: 'supply-chain-review',
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('새 엔진 권리 재확인에서 다른 고정 fingerprint가 반환되면 출력을 차단한다', async () => {
    const f = await fixture()
    vi.spyOn(
      EnterpriseDecisions.prototype,
      'readSupplyChainEvaluationInSnapshot',
    ).mockResolvedValue({
      ...f.stored,
      document: { ...f.stored.document, fingerprint: '0'.repeat(64) },
    })
    await expect(
      f.reader.requireSourceUses(f.packet, ['read'], '2026-10-13T01:00:00Z', {
        actor: { kind: 'anonymous' },
        now: new Date('2026-10-13T01:00:00Z'),
        requestId: 'supply-chain-review',
      }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  })
})
