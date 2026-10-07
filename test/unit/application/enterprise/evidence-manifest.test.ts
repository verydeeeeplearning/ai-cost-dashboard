import { describe, expect, it, vi } from 'vitest'
import { ResolveEnterpriseInputManifest } from '@/application/enterprise/resolve-input-manifest'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseLineageNode } from '@/domain/enterprise/lineage'
import {
  evidenceRights,
  evidenceSource,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const actor = {
  kind: 'user' as const,
  userId: USER_ID,
  memberships: [],
  platformRoles: [],
  verifiedEmail: null,
}
const sourceRef = {
  ...scope,
  scope: 'organization' as const,
  dataType: 'telemetry' as const,
  revisionId: evidenceSource.id,
  applicabilityRevisionId: evidenceId(4100),
}
const rootRef = {
  ...sourceRef,
  revisionId: evidenceId(4101),
  applicabilityRevisionId: evidenceId(4102),
}
const node: EnterpriseLineageNode = {
  ref: sourceRef,
  stage: 'source',
  payloadHash: 'a'.repeat(64),
  applicabilityHash: 'b'.repeat(64),
  provenance: { sourceKind: 'telemetry', syntheticDependency: true },
  rights: [evidenceRights],
  dependencies: [],
}
const root: EnterpriseLineageNode = {
  ...node,
  ref: rootRef,
  stage: 'evaluation',
  rights: [],
  dependencies: [
    {
      ref: sourceRef,
      payloadHash: node.payloadHash,
      applicabilityHash: node.applicabilityHash,
      relationship: 'input',
    },
  ],
}
const input = {
  field: 'cost.cash',
  root: rootRef,
  payloadHash: root.payloadHash,
  applicabilityHash: root.applicabilityHash,
}
function setup(nodes = [node, root]) {
  const lineage = {
    getNode: vi.fn(async (ref) => nodes.find((n) => n.ref.revisionId === ref.revisionId) ?? null),
  }
  const currentAccess = { requireReadAccess: vi.fn(async () => actor) },
    currentRights = { requireCurrentRights: vi.fn(async () => evidenceRights) }
  const resolver = new ResolveEnterpriseInputManifest({
    lineage,
    currentAccess,
    currentRights,
    clock: { now: () => EVIDENCE_TIME },
  })
  return { resolver, lineage, currentAccess, currentRights }
}
describe('필드별 고정 입력 계보', () => {
  it('원천까지 정확한 hash와 현재 이용권을 확인하고 최종 합성 의존을 보존한다', async () => {
    const { resolver, currentAccess, currentRights } = setup()
    const result = await resolver.execute(actor, scope, [input])
    expect(result.syntheticDependency).toBe(true)
    expect(result.fields[0]?.lineage.inputs).toHaveLength(2)
    expect(currentAccess.requireReadAccess).toHaveBeenCalledTimes(3)
    expect(currentRights.requireCurrentRights).toHaveBeenCalledWith(
      expect.objectContaining(scope),
      evidenceSource.id,
      ['process'],
      EVIDENCE_TIME,
    )
  })
  it('중간 계보의 합성 라벨 삭제와 고정 hash 변경을 거부한다', async () => {
    await expect(
      setup([
        node,
        { ...root, provenance: { ...root.provenance, syntheticDependency: false } },
      ]).resolver.execute(actor, scope, [input]),
    ).rejects.toThrow()
    await expect(
      setup().resolver.execute(actor, scope, [{ ...input, payloadHash: 'c'.repeat(64) }]),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  })
  it('demo 내부 계산 참조를 customer 공간에서 읽기 전에 거부한다', async () => {
    const demo = { ...sourceRef, dataMode: 'demo' as const }
    const { resolver, lineage } = setup([
      { ...root, dependencies: [{ ...root.dependencies[0]!, ref: demo }] },
    ])
    await expect(resolver.execute(actor, scope, [input])).rejects.toThrow()
    expect(lineage.getNode).toHaveBeenCalledOnce()
  })
  it('감사 전용 derived_from은 원문을 조회하지 않는다', async () => {
    const derived = { ...sourceRef, dataMode: 'demo' as const }
    const auditRoot: EnterpriseLineageNode = {
      ...root,
      provenance: { ...root.provenance, syntheticDependency: false },
      rights: [{ ...evidenceRights, sourceRevisionId: rootRef.revisionId }],
      dependencies: [
        {
          ref: derived,
          relationship: 'derived_from',
          payloadHash: 'd'.repeat(64),
          applicabilityHash: 'e'.repeat(64),
        },
      ],
    }
    const { resolver, lineage } = setup([auditRoot])
    const result = await resolver.execute(actor, scope, [input])
    expect(lineage.getNode).toHaveBeenCalledOnce()
    expect(result.fields[0]?.lineage.auditRelations).toHaveLength(1)
    expect(result.syntheticDependency).toBe(false)
  })
  it('현재 권리가 회수되면 새 manifest 채택을 거부한다', async () => {
    const { resolver, currentRights } = setup()
    currentRights.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
    await expect(resolver.execute(actor, scope, [input])).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
  })
  it('공개 고정 ID는 대소문자를 보존하고 다른 개정 응답을 거부한다', async () => {
    const publicRef = {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: 'GPU-AWS-202610',
      applicabilityRevisionId: 'Price-Applicable-v1',
    }
    const publicNode: EnterpriseLineageNode = {
      ...node,
      ref: publicRef,
      provenance: { sourceKind: 'official_price', syntheticDependency: false },
      rights: [
        { ...evidenceRights, sourceKind: 'official_price', sourceRevisionId: publicRef.revisionId },
      ],
    }
    const publicInput = { ...input, root: publicRef }
    expect(
      (await setup([publicNode]).resolver.execute(actor, scope, [publicInput])).syntheticDependency,
    ).toBe(false)
    const { resolver, lineage } = setup([publicNode])
    lineage.getNode.mockResolvedValue({
      ...publicNode,
      ref: { ...publicRef, revisionId: publicRef.revisionId.toLowerCase() },
    })
    await expect(resolver.execute(actor, scope, [publicInput])).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
