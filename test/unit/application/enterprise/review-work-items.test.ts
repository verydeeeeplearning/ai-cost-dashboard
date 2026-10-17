import { describe, expect, it, vi } from 'vitest'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const context = {
  actor: { kind: 'anonymous' as const },
  requestId: 'review-work-test',
  now: new Date('2026-10-11T01:00:00Z'),
}
function fixture() {
  const identity = {
    id: id(2),
    kind: 'work_item',
    naturalKey: `review-request:${id(8)}`,
    currentRevisionId: id(3),
    generation: 1,
  }
  const revision = {
    ...scope,
    id: id(3),
    entityId: id(2),
    kind: 'work_item',
    schemaVersion: 1,
    revisionNo: 1,
    caseRevisionId: id(4),
    evaluationRunId: id(5),
    syntheticDependency: true,
    fields: {
      state: 'open',
      title: '고정 평가 검토',
      reason: '합성 검토',
      ownerRole: 'admin',
      assigneeUserId: null,
      dueAt: null,
      deferUntil: null,
    },
  }
  const evaluation = {
    id: id(5),
    caseRevisionId: id(4),
    document: {
      format: 'ai-cost-dashboard/decision-workflow-evaluation' as const,
      version: 1 as const,
    },
  }
  const requireReference = vi.fn(async () => undefined)
  const appendRevision = vi.fn()
  const saveCommand = vi.fn()
  const tx = {
    workflow: {
      getById: vi.fn(async () => identity),
      getRevision: vi.fn(async () => revision),
      appendRevision,
    },
    cases: {
      getRevision: vi.fn(async () => ({
        id: id(4),
        targets: [{ type: 'service', serviceId: id(6) }],
      })),
    },
    evaluations: {
      getWorkflowById: vi.fn(async () => evaluation),
      getById: vi.fn(async () => null),
    },
    currentAccess: {
      requireReadAccess: vi.fn(async () => ({ userId: id(7) })),
      requireWriteAccess: vi.fn(async () => ({ userId: id(7) })),
    },
    observationReferences: { require: requireReference },
    workItems: {
      assignees: vi.fn(async () => ({ users: [], roles: ['admin'] })),
      scan: vi.fn(async () => [{ identity, revision }]),
      getCommand: vi.fn(async () => null),
      saveCommand,
    },
  } as unknown as ObservationTransactionalPorts
  const service = new ManageDecisionWorkItems({
    unitOfWork: {
      readSnapshot: async (work) => work(tx),
      writeSnapshot: async (work) => work(tx),
      run: async (work) => work(tx),
    },
    ids: { next: () => id(9) },
    hasher: { sha256Hex: async () => 'a'.repeat(64) },
    capabilities: { decisions: true } as ConstructorParameters<
      typeof ManageDecisionWorkItems
    >[0]['capabilities'],
  })
  return { service, tx, evaluation, requireReference, appendRevision, saveCommand }
}
describe('검토 요청과 일반 담당 작업의 변경 경계', () => {
  it('전체 목록의 참조 준비 뒤 기존 투영을 실행하며 결과를 유지합니다', async () => {
    const f = fixture()
    const expected = await f.service.list(context, { scope })
    const prepare = vi.fn(async () => {
      expect(f.tx.workItems!.scan).toHaveBeenCalled()
    })
    f.tx.workItems!.prepareListReferences = prepare
    expect(await f.service.list(context, { scope })).toEqual(expected)
    expect(prepare).toHaveBeenCalledWith(scope, [
      expect.objectContaining({ id: id(3), caseRevisionId: id(4) }),
    ])
  })
  it('준비 기능이 있는 저장소의 실패를 개별 조회 성공으로 숨기지 않습니다', async () => {
    const f = fixture()
    f.tx.workItems!.prepareListReferences = vi.fn(async () => {
      throw new PlatformError('INTEGRITY_VIOLATION')
    })
    await expect(f.service.list(context, { scope })).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.requireReference).not.toHaveBeenCalled()
  })
  it('검토 작업은 고정 평가에 연결하고 일반 관리 권한을 제공하지 않습니다', async () => {
    const f = fixture()
    const list = await f.service.list(context, { scope })
    expect(list.items[0]).toMatchObject({
      managementKind: 'review_request',
      canManage: false,
      serviceId: id(6),
      targetRevisionId: id(5),
      sourcesVisibility: 'complete',
    })
  })
  it('안건 개정이 다른 평가를 가리키면 제목과 연결 대상을 제한합니다', async () => {
    const f = fixture()
    f.evaluation.caseRevisionId = id(99)
    const { item } = await f.service.read(context, { scope, workItemId: id(2) })
    expect(item).toMatchObject({
      title: '자료 접근이 제한된 작업',
      serviceId: null,
      targetRevisionId: null,
      sourcesVisibility: 'restricted',
      canManage: false,
    })
  })
  it('원천 권리가 없으면 검토 작업의 고정 평가를 노출하지 않습니다', async () => {
    const f = fixture()
    f.requireReference.mockRejectedValue(new PlatformError('FORBIDDEN'))
    const { item } = await f.service.read(context, { scope, workItemId: id(2) })
    expect(item).toMatchObject({
      sourcesVisibility: 'restricted',
      serviceId: null,
      targetRevisionId: null,
      canManage: false,
    })
  })
  it('일반 상태 변경과 재전송 권한 검사를 모두 거부하고 작업을 쓰지 않습니다', async () => {
    const f = fixture()
    await expect(
      f.service.manage(context, {
        scope,
        workItemId: id(2),
        expectedRevisionId: id(3),
        expectedGeneration: 1,
        commandId: id(10),
        command: { kind: 'state', state: 'resolved' },
        reason: '일반 작업에서 검토 완료 우회',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      f.service.authorizeReplay(context, { scope, workItemId: id(2) }, f.tx),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.appendRevision).not.toHaveBeenCalled()
    expect(f.saveCommand).not.toHaveBeenCalled()
  })
})
