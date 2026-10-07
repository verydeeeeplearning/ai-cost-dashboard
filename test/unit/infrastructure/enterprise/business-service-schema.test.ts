import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  businessServiceRevisionSchema,
  computeBusinessServiceRevisionHash,
  serviceWorkloadBindingRevisionSchema,
} from '@/infrastructure/persistence/business-service-schema'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'

const revision: BusinessServiceRevision = {
  id: '11111111-1111-4111-8111-111111111111',
  entityId: '22222222-2222-4222-8222-222222222222',
  organizationId: '33333333-3333-4333-8333-333333333333',
  dataMode: 'customer',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: '44444444-4444-4444-8444-444444444444',
  name: '문의 응대',
  purpose: '초안 지원',
  ownerRole: '상담 운영',
  organizationalUnitId: null,
  consumerScope: '상담원',
  lifecycleState: 'proposed',
  effectivePeriod: {
    start: '2026-10-01T00:00:00Z',
    end: '2026-11-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  },
  outcomeDefinitionRevisionIds: [],
  operatingModelRevisionId: null,
  requirementRevisionId: null,
}
describe('업무 저장 형식과 hash 계약', () => {
  it('완전한 typed 개정을 JSON 왕복해 필드와 null을 보존한다', () => {
    expect(businessServiceRevisionSchema.parse(JSON.parse(JSON.stringify(revision)))).toEqual(
      revision,
    )
  })
  it('알 수 없는 필드·서버 소유 계산값·미지원 형식을 조용히 버리지 않는다', () => {
    expect(
      businessServiceRevisionSchema.safeParse({ ...revision, computedTotal: '5000000' }).success,
    ).toBe(false)
    expect(businessServiceRevisionSchema.safeParse({ ...revision, schemaVersion: 2 }).success).toBe(
      false,
    )
    expect(
      businessServiceRevisionSchema.safeParse({
        ...revision,
        effectivePeriod: { ...revision.effectivePeriod, secret: 'hidden' },
      }).success,
    ).toBe(false)
  })
  it('앱과 저장소의 hash는 payloadHash만 제외한 같은 개정이며 필드 변경을 식별한다', async () => {
    const expected = await enterpriseRevisionHash(revision, {
      sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
    })
    expect(computeBusinessServiceRevisionHash(revision)).toBe(expected)
    expect(computeBusinessServiceRevisionHash({ ...revision, payloadHash: 'a'.repeat(64) })).toBe(
      expected,
    )
    expect(
      computeBusinessServiceRevisionHash({ ...revision, consumerScope: '다른 업무' }),
    ).not.toBe(expected)
  })
  it('binding 저장 형식의 알려지지 않은 필드는 허용하지 않는다', () => {
    expect(
      serviceWorkloadBindingRevisionSchema.safeParse({
        ...revision,
        allocations: [],
        unallocatedShare: '1',
        unallocatedQuantity: '100',
        sourceQuantity: {},
        evidence: [],
        extra: 'raw',
      }).success,
    ).toBe(false)
  })
})
