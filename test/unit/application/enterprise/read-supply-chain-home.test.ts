import { expect, it, vi } from 'vitest'
import { ReadDecisionHome } from '@/application/enterprise/use-cases/read-decision-home'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionWorkItemListDto } from '@/application/enterprise/dtos/decision-work-items'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { caseRevision, uid } from '../../domain/enterprise/decision-fixtures'

async function fixture() {
  const { stored } = await supplyChainFollowupFixture(),
    scope = { organizationId: stored.organizationId, dataMode: stored.dataMode }
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: 'supply-home',
    now: new Date(stored.createdAt),
  }
  const list: DecisionWorkItemListDto = {
    items: [
      {
        workItemId: uid(950),
        revisionId: uid(951),
        generation: 1,
        state: 'open',
        title: '고정 가격 조건 확인',
        ownerRole: '예산 책임자',
        assigneeUserId: null,
        assignmentStatus: 'role_unassigned',
        dueAt: null,
        deferUntil: null,
        reason: '등록 가격의 적용 조건을 확인합니다.',
        serviceId: uid(1),
        targetRevisionId: stored.id,
        occurrence: null,
        sources: [],
        sourcesVisibility: 'complete',
        priority: { tier: 4, reasonCodes: [], impact: null },
        syntheticDependency: true,
        canManage: false,
      },
    ],
    nextCursor: null,
    asOf: stored.createdAt,
    fingerprint: 'a'.repeat(64),
    assigneeOptions: { users: [], roles: [] },
    summary: { scope: 'authorized_work_items', all: 1, mine: 0, unassigned: 1, overdue: 0 },
    coverage: { scope: 'authorized_work_items', complete: true, maximumScanned: 50 },
  }
  const readSupplyChain = vi.fn(async () => stored),
    readLegacy = vi.fn(),
    readJob = vi.fn(),
    latest = vi.fn(),
    writes = vi.fn()
  const tx = {
    currentAccess: { requireReadAccess: vi.fn() },
    cases: { getRevision: vi.fn(async () => caseRevision) },
    evaluations: {
      getWorkflowById: vi.fn(async () => null),
      getSupplyChainById: vi.fn(async () => stored),
    },
    analysisJobs: { latest },
  } as unknown as ObservationReadPorts
  const readSnapshot = vi.fn()
  const service = new ReadDecisionHome({
    unitOfWork: {
      readSnapshot: <T>(work: (ports: ObservationReadPorts) => Promise<T>): Promise<T> => {
        readSnapshot(work)
        return work(tx)
      },
      writeSnapshot: writes,
      run: writes,
    },
    workItems: { listInSnapshot: vi.fn(async () => list) },
    decisions: {
      readWorkflowEvaluationInSnapshot: readLegacy,
      readSupplyChainEvaluationInSnapshot: readSupplyChain,
    },
    jobs: { readInSnapshot: readJob },
  })
  return {
    scope,
    context,
    service,
    stored,
    readSupplyChain,
    readLegacy,
    readJob,
    latest,
    writes,
    readSnapshot,
  }
}
it('D01 영향 안건은 같은 새 고정 ID와 fingerprint로 열고 구형 원가 추세를 붙이지 않습니다', async () => {
  const f = await fixture(),
    before = JSON.stringify(f.stored)
  const home = await f.service.execute(f.context, { scope: f.scope, filter: 'all', limit: 20 })
  const link = home.caseLinks[uid(950)]
  expect(link?.evaluationRunId).toBe(f.stored.id)
  expect(link?.href).toContain('contractVersion=token-supply-chain%2F1')
  expect(link?.href).toContain(`fingerprint=${f.stored.document.fingerprint}`)
  expect(f.readSupplyChain).toHaveBeenCalledTimes(1)
  expect(f.readSnapshot).toHaveBeenCalledTimes(2)
  expect(f.readLegacy).not.toHaveBeenCalled()
  expect(f.latest).not.toHaveBeenCalled()
  expect(f.readJob).not.toHaveBeenCalled()
  expect(f.writes).not.toHaveBeenCalled()
  expect(JSON.stringify(f.stored)).toBe(before)
})
it('반환 전 새 고정 근거의 현재 권리가 회수되면 이전 연결과 fingerprint를 버립니다', async () => {
  const f = await fixture()
  const before = JSON.stringify(f.stored)
  f.readSupplyChain.mockImplementation(async () => {
    if (f.readSnapshot.mock.calls.length >= 2) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    return f.stored
  })
  const home = await f.service.execute(f.context, { scope: f.scope, filter: 'all', limit: 20 })
  expect(home.caseLinks).toEqual({})
  expect(JSON.stringify(home)).not.toContain(f.stored.document.fingerprint)
  expect(f.readSnapshot).toHaveBeenCalledTimes(2)
  expect(f.readSupplyChain).toHaveBeenCalledTimes(1)
  expect(f.writes).not.toHaveBeenCalled()
  expect(JSON.stringify(f.stored)).toBe(before)
})
