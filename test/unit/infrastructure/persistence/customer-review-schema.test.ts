import { createHash, randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { customerReviewFromRow } from '@/infrastructure/persistence/customer-review-schema'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
function row() {
  const value = {
    ...new CreateEnterpriseCustomerReview({ next: randomUUID }).prepare('PF-Q4'),
    organizationId: ORG_ID,
    schemaVersion: 1,
    revisionNo: 1,
    parentRevisionId: null,
    createdAt: '2026-10-08T00:00:00.000Z',
    createdBy: USER_ID,
    resultState: 'not_evaluated',
  }
  const payload = { ...value, payloadHash: hash(value) },
    key = randomUUID()
  return {
    organization_id: ORG_ID,
    data_mode: 'customer',
    id: payload.id,
    revision_id: payload.revisionId,
    actor_user_id: USER_ID,
    logical_command_id: key,
    request_hash: hash({
      scope: { organizationId: ORG_ID, dataMode: 'customer' },
      fixtureId: 'PF-Q4',
      publicReferences: [],
      logicalCommandId: key,
    }),
    payload_hash: payload.payloadHash,
    created_at: payload.createdAt,
    payload,
  }
}
function corrupt(original: ReturnType<typeof row>, changes: Record<string, unknown>) {
  const unsigned: Record<string, unknown> = { ...original.payload, ...changes }
  delete unsigned.payloadHash
  const payload = { ...unsigned, payloadHash: hash(unsigned) }
  return { ...original, payload_hash: payload.payloadHash, payload }
}
describe('초기 customer 검토의 자기일치 손상 strict 복원', () => {
  it('실제 준비 DTO와 명령·열·hash를 함께 대사한다', () => {
    const value = row()
    expect(customerReviewFromRow(value).review).toEqual(value.payload)
  })
  it('checksum을 재계산해도 금액·관측·승인·권리 승격을 허용하지 않는다', () => {
    const original = row()
    for (const fields of [
      { internalValues: { amount: '5000000' } },
      { observations: [{ syntheticDependency: false }] },
      { approval: { approved: true } },
      { resultState: 'evaluated' },
      {
        publicReferences: [
          {
            kind: 'gpu_price',
            revisionId: 'gpu-prices-2026-10',
            entryId: 'fixture',
            rights: 'allowed',
          },
        ],
      },
    ])
      expect(() => customerReviewFromRow(corrupt(original, fields))).toThrowError(
        expect.objectContaining({ code: 'INTEGRITY_VIOLATION' }),
      )
  })
  it('유효한 모양과 새 checksum만으로 원래 필요자료의 질문·역할·필드를 바꾸지 못한다', () => {
    const original = row(),
      requirements = original.payload.requirements.map((need, index) =>
        index === 0
          ? { ...need, ownerRole: '임의 승인자', requiredFields: ['approvedAmount'] }
          : need,
      )
    expect(() => customerReviewFromRow(corrupt(original, { requirements }))).toThrowError(
      expect.objectContaining({ code: 'INTEGRITY_VIOLATION' }),
    )
  })
  it('다른 명령·조직·revision 열은 동일 문서로 복원되지 않는다', () => {
    const original = row()
    for (const changes of [
      { logical_command_id: randomUUID() },
      { organization_id: randomUUID() },
      { revision_id: randomUUID() },
      { data_mode: 'demo' },
    ])
      expect(() => customerReviewFromRow({ ...original, ...changes })).toThrowError(
        expect.objectContaining({ code: 'INTEGRITY_VIOLATION' }),
      )
  })
})
