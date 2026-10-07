import { describe, expect, it } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  gapActor,
  gapScope,
  gapNode,
  gapManifest,
  gapField,
} from '../../../support/enterprise-evidence-gap'
import { evidenceId } from '../../../support/enterprise-evidence'

describe('evidence-gap: 필드 계보의 입력 경계와 현재 권리 재확인', () => {
  it.each(['empty', 'oversize', 'duplicate', 'no_use', 'bad_field'] as const)(
    '%s 요청은 원천 조회와 이용권 확인 전에 거부한다',
    async (kind) => {
      const f = gapManifest(),
        field = gapField()
      const inputs =
        kind === 'empty'
          ? []
          : kind === 'oversize'
            ? Array.from({ length: 101 }, (_, i) => ({ ...field, field: 'field' + i }))
            : kind === 'duplicate'
              ? [field, field]
              : kind === 'bad_field'
                ? [{ ...field, field: 'cash[secret]' }]
                : [field]
      await expect(
        f.resolver.execute(gapActor, gapScope, inputs, kind === 'no_use' ? [] : ['process']),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(f.lineage.getNode).not.toHaveBeenCalled()
      expect(f.currentRights.requireCurrentRights).not.toHaveBeenCalled()
    },
  )
  it('누락된 고정 원천은 최신 개정으로 대체하지 않는다', async () => {
    const f = gapManifest([])
    await expect(f.resolver.execute(gapActor, gapScope, [gapField()])).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(f.currentRights.requireCurrentRights).not.toHaveBeenCalled()
  })
  it('직접 입력 순환은 권리 채택 전에 DEPENDENCY_CYCLE로 구분한다', async () => {
    const node = gapNode(),
      cyclic = {
        ...node,
        dependencies: [
          {
            ref: node.ref,
            payloadHash: node.payloadHash,
            applicabilityHash: node.applicabilityHash,
            relationship: 'input' as const,
          },
        ],
      }
    const f = gapManifest([cyclic])
    await expect(f.resolver.execute(gapActor, gapScope, [gapField(node)])).rejects.toMatchObject({
      code: 'DEPENDENCY_CYCLE',
    })
    expect(f.lineage.getNode).toHaveBeenCalledOnce()
    expect(f.currentRights.requireCurrentRights).not.toHaveBeenCalled()
  })
  it('257개 입력 노드는 지원 한도를 넘으며 현재 권리까지 진행하지 않는다', async () => {
    const leaves = Array.from({ length: 256 }, (_, i) => gapNode(10000 + i))
    const root = {
      ...gapNode(14000),
      stage: 'report' as const,
      rights: [],
      dependencies: leaves.map((node) => ({
        ref: node.ref,
        payloadHash: node.payloadHash,
        applicabilityHash: node.applicabilityHash,
        relationship: 'input' as const,
      })),
    }
    const f = gapManifest([root, ...leaves])
    await expect(f.resolver.execute(gapActor, gapScope, [gapField(root)])).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    expect(f.lineage.getNode).toHaveBeenCalledTimes(256)
    expect(f.currentRights.requireCurrentRights).not.toHaveBeenCalled()
  })
  it('같은 원천을 두 필드·중복 권리로 사용해도 현재 권리는 한 번 확인한다', async () => {
    const node = gapNode(),
      f = gapManifest([{ ...node, rights: [...node.rights, ...node.rights] }])
    const result = await f.resolver.execute(gapActor, gapScope, [
      gapField(node, 'cost.cash'),
      gapField(node, 'cost.total'),
    ])
    expect(result.fields.map((item) => item.field)).toEqual(['cost.cash', 'cost.total'])
    expect(f.lineage.getNode).toHaveBeenCalledOnce()
    expect(f.currentRights.requireCurrentRights).toHaveBeenCalledOnce()
    expect(result.syntheticDependency).toBe(true)
  })
  it('고정 적용 hash 불일치와 조회 직후 권한 회수는 응답을 만들지 않는다', async () => {
    const node = gapNode(),
      f = gapManifest([node])
    await expect(
      f.resolver.execute(gapActor, gapScope, [
        { ...gapField(node), applicabilityHash: 'f'.repeat(64) },
      ]),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    const fresh = gapManifest([node])
    fresh.currentAccess.requireReadAccess
      .mockResolvedValueOnce(gapActor)
      .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(
      fresh.resolver.execute(gapActor, gapScope, [gapField(node)]),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(fresh.currentAccess.requireReadAccess).toHaveBeenCalledTimes(2)
  })
  it('응답이 다른 고정 applicability이면 같은 원천 UUID라도 무결성 오류다', async () => {
    const node = gapNode(),
      f = gapManifest([node])
    f.lineage.getNode.mockResolvedValue({
      ...node,
      ref: { ...node.ref, applicabilityRevisionId: evidenceId(14999) },
    })
    await expect(f.resolver.execute(gapActor, gapScope, [gapField(node)])).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
