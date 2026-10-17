import { describe, expect, it, vi } from 'vitest'
import { EnterpriseEvidenceTransfers } from '@/application/enterprise/use-cases/evidence-transfers'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RegisteredPublicSelectionReader } from '@/application/enterprise/ports/registered-public-selection-reader'
import type { EvidenceTransferInputDto } from '@/application/enterprise/dtos/evidence-transfers'
import { PlatformError } from '@/application/platform/platform-errors'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import {
  caseRevision,
  decisionScope as scope,
  makeAlternative,
  uid,
} from '../../domain/enterprise/decision-fixtures'

const actor = {
  kind: 'user' as const,
  userId: uid(101),
  verifiedEmail: null,
  memberships: [],
  platformRoles: [],
}
const context = { actor, requestId: 'transfer-unit', now: new Date('2026-10-13T00:00:00Z') }
const modelSelection = {
  kind: 'model_endpoint' as const,
  performance: {
    sourceKey: 'epoch' as const,
    snapshotId: 'epoch-fixed',
    snapshotHash: 'a'.repeat(64),
  },
  catalog: {
    releaseId: 'public-fixed',
    modelId: 'model-1',
    sourceOptionId: 'option-1',
    priceRevisionId: uid(401),
  },
}
const input: EvidenceTransferInputDto = {
  format: 'token-supply-chain/1',
  version: 1,
  expectedCaseRevisionId: caseRevision.id,
  requirementRevisionId: caseRevision.requirementRevisionId,
  selection: modelSelection,
}
function fixture() {
  const identity = {
    ...scope,
    id: uid(3),
    currentRevisionId: caseRevision.id,
    generation: 1,
    archivedAt: null,
    createdAt: caseRevision.createdAt,
    updatedAt: caseRevision.createdAt,
    createdBy: uid(101),
  }
  const read = vi.fn<RegisteredPublicSelectionReader['read']>(async (selection) => ({
    selection,
    name: '고정 공개 후보',
    referenceManifestHash: 'b'.repeat(64),
    referenceManifest: [
      {
        id: 'public-fixed',
        hash: 'b'.repeat(64),
        scope: 'public',
        source: '고정 공개 원천',
        asOf: '2026-10-01',
        license: 'CC BY 4.0',
        rights: 'public_reference',
      },
    ],
    conditions: [{ field: 'index', value: '7', unit: 'ECI' }],
    missingFields: [
      'customer_quality',
      'tail_slo',
      ...(selection.kind === 'gpu_recipe' ? ['purchasable_offer', 'allocated_capacity'] : []),
    ],
    allowedConclusions: ['PUBLIC_REFERENCE_ONLY'],
    publicEvidence: [],
  }))
  const requireReadAccess = vi.fn(async () => actor),
    requireWriteAccess = vi.fn(async () => actor)
  const tx = {
    currentAccess: { requireReadAccess, requireWriteAccess },
    registeredPublicSelections: { read },
    cases: {
      getById: vi.fn(async () => identity),
      getRevision: vi.fn(async () => caseRevision),
      getAlternativeRevision: vi.fn(async (_scope: unknown, id: string) =>
        makeAlternative(id === uid(6) ? 6 : 8),
      ),
    },
    measurements: {
      getRequirement: vi.fn(async () => ({
        ...scope,
        id: caseRevision.requirementRevisionId,
        payloadHash: 'e'.repeat(64),
        period: caseRevision.period,
        serviceId: uid(1),
      })),
    },
  } as unknown as EnterpriseTransactionalPorts
  const readSnapshot = vi.fn(async (work: (ports: EnterpriseReadPorts) => Promise<unknown>) =>
    work(tx),
  )
  const writeSnapshot = vi.fn(
    async (work: (ports: EnterpriseTransactionalPorts) => Promise<unknown>) => work(tx),
  )
  const unitOfWork = {
    readSnapshot,
    writeSnapshot,
    run: writeSnapshot,
  } as unknown as EnterpriseUnitOfWork
  const revise = vi.fn(
    async (...[_context, command, _tx]: Parameters<EnterpriseDecisions['revise']>) => ({
      decisionCase: { ...identity, currentRevisionId: uid(50), generation: 2 },
      revision: { ...caseRevision, id: uid(50), revisionNo: 2 },
      alternatives: command.fields.candidates,
      currentDecisionRecordId: null,
    }),
  )
  const decisionAuthorizeReplay = vi.fn<EnterpriseDecisions['authorizeReplay']>(
    async (current, command, ports) => {
      await ports.currentAccess.requireWriteAccess({
        actor: current.actor,
        organizationId: command.scope.organizationId,
        action: 'enterprise.write',
      })
    },
  )
  const service = new EnterpriseEvidenceTransfers({
    unitOfWork,
    hasher: new NodeSha256Hasher(),
    decisions: { revise, authorizeReplay: decisionAuthorizeReplay } as never,
  })
  return {
    service,
    tx,
    read,
    readSnapshot,
    writeSnapshot,
    revise,
    decisionAuthorizeReplay,
    requireReadAccess,
    requireWriteAccess,
    identity,
  }
}

describe('공개 선택의 무쓰기 미리보기와 명시적 초안 저장', () => {
  it('N01은 기존 안건/requirement와 공개 refs를 해석하고 두 번 현재 권리를 확인하며 쓰지 않습니다', async () => {
    const f = fixture()
    const result = await f.service.preview(context, scope, uid(3), input)
    expect(result).toMatchObject({
      caseId: uid(3),
      caseRevisionId: uid(4),
      generation: 1,
      selection: modelSelection,
      missingFields: ['customer_quality', 'tail_slo'],
      syntheticDependency: true,
    })
    expect(result.previewHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result.selectionHash).toMatch(/^[a-f0-9]{64}$/)
    expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    expect(f.read).toHaveBeenCalledTimes(2)
    expect(f.writeSnapshot).not.toHaveBeenCalled()
    expect(f.revise).not.toHaveBeenCalled()
  })
  it('GPU price=null recipe는 초안을 허용하지만 구매 offer·확보·원가를 만들지 않습니다', async () => {
    const f = fixture()
    const selection = {
      kind: 'gpu_recipe' as const,
      benchmark: {
        snapshotId: 'gpu-fixed',
        contentHash: 'c'.repeat(64),
        modelKey: 'model',
        scenarioId: '8k/1k',
        precision: 'FP8',
        hardwareId: 'h100',
        curveId: 'curve-fixed',
      },
      price: null,
    }
    const result = await f.service.preview(context, scope, uid(3), { ...input, selection })
    expect(result.selection).toEqual(selection)
    expect(result.missingFields).toEqual(
      expect.arrayContaining(['purchasable_offer', 'allocated_capacity']),
    )
    expect(result.allowedActions).toEqual(['save_alternative_draft'])
    expect(JSON.stringify(result)).not.toContain('capacityConfirmed')
  })
  it('응답 전 현재 권리 철회는 preview 캐시나 과거 actor로 우회하지 않습니다', async () => {
    const f = fixture()
    f.read
      .mockImplementationOnce(async () => ({
        selection: modelSelection,
        name: '공개 후보',
        referenceManifestHash: 'b'.repeat(64),
        referenceManifest: [],
        conditions: [],
        missingFields: [],
        allowedConclusions: [],
        publicEvidence: [],
      }))
      .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.service.preview(context, scope, uid(3), input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(f.writeSnapshot).not.toHaveBeenCalled()
  })
  it('N02는 preview를 다시 해석하고 같은 UOW의 기존 revise에 refs와 unknown 초안만 전달합니다', async () => {
    const f = fixture(),
      preview = await f.service.preview(context, scope, uid(3), input)
    const result = await f.service.save(
      context,
      scope,
      uid(3),
      { ...input, expectedGeneration: 1, expectedPreviewHash: preview.previewHash },
      'transfer-key-001',
      f.tx,
    )
    expect(result.previewHash).toBe(preview.previewHash)
    expect(f.revise).toHaveBeenCalledTimes(1)
    const [, command, passedTx] = f.revise.mock.calls[0]!
    expect(passedTx).toBe(f.tx)
    expect(command.logicalCommandId).toBe('transfer-key-001')
    expect(command.fields.candidates).toHaveLength(3)
    const transferred = command.fields.candidates.find(
      (candidate) => candidate.publicEvidenceTransfer !== undefined,
    )
    if (!transferred) throw new Error('고정 공개 참조가 있는 대안 초안이 필요합니다.')
    expect(transferred).toMatchObject({
      qualityRatio: null,
      outcome: { status: 'unknown' },
      costCoverage: 'unknown',
      publicEvidenceTransfer: {
        selection: modelSelection,
        previewHash: preview.previewHash,
        referenceManifestHash: 'b'.repeat(64),
      },
    })
    expect(transferred.components).toEqual([])
    expect(f.writeSnapshot).not.toHaveBeenCalled()
    expect(f.requireWriteAccess).toHaveBeenCalledWith({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
  })
  it('초회 N02도 현재 편집 권한이 회수되면 revise와 부분 저장을 하지 않습니다', async () => {
    const f = fixture(),
      preview = await f.service.preview(context, scope, uid(3), input)
    f.requireWriteAccess.mockRejectedValue(new PlatformError('FORBIDDEN'))
    await expect(
      f.service.save(
        context,
        scope,
        uid(3),
        { ...input, expectedGeneration: 1, expectedPreviewHash: preview.previewHash },
        'transfer-denied-001',
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.revise).not.toHaveBeenCalled()
  })
  it('N02의 기존 대안 원가·계약 근거 권리가 회수되면 전체 case receipt를 반환하지 않습니다', async () => {
    const f = fixture(),
      preview = await f.service.preview(context, scope, uid(3), input)
    f.decisionAuthorizeReplay.mockRejectedValue(new PlatformError('FORBIDDEN'))
    await expect(
      f.service.authorizeReplay(
        context,
        scope,
        uid(3),
        { ...input, expectedGeneration: 1, expectedPreviewHash: preview.previewHash },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.revise).not.toHaveBeenCalled()
  })
  it('source/권리 manifest가 바뀌면 예전 preview로 저장하지 않습니다', async () => {
    const f = fixture(),
      preview = await f.service.preview(context, scope, uid(3), input)
    const original = await f.read(modelSelection, 'read')
    f.read.mockResolvedValue({ ...original, referenceManifestHash: 'd'.repeat(64) })
    await expect(
      f.service.save(
        context,
        scope,
        uid(3),
        { ...input, expectedGeneration: 1, expectedPreviewHash: preview.previewHash },
        'transfer-key-002',
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(f.revise).not.toHaveBeenCalled()
  })
  it('현재 case/requirement/조직이 다른 preview는 source를 쓰지 않고 거부합니다', async () => {
    const f = fixture()
    await expect(
      f.service.preview(context, scope, uid(3), { ...input, requirementRevisionId: uid(99) }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    f.identity.currentRevisionId = uid(99)
    await expect(f.service.preview(context, scope, uid(3), input)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(f.revise).not.toHaveBeenCalled()
  })
})
