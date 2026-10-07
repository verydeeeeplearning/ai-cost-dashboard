import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const revision: EnterpriseRevision & { name: string } = {
  id: '00000000-0000-4000-8000-000000000002',
  entityId: '00000000-0000-4000-8000-000000000001',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: '00000000-0000-4000-8000-000000000003',
  name: '문의 응대',
}

describe('전사 개정 해시', () => {
  it('키 순서와 hash 필드 자체는 재귀 해시에 영향을 주지 않는다', async () => {
    const expectedText =
      '{"createdAt":"2026-10-07T00:00:00Z","createdBy":"00000000-0000-4000-8000-000000000003","entityId":"00000000-0000-4000-8000-000000000001","id":"00000000-0000-4000-8000-000000000002","name":"문의 응대","parentRevisionId":null,"revisionNo":1,"schemaVersion":1}'
    expect(await enterpriseRevisionHash(revision, hasher)).toBe(
      await hasher.sha256Hex(expectedText),
    )
    const reversed = Object.fromEntries(
      Object.entries({ ...revision, payloadHash: 'b'.repeat(64) }).reverse(),
    ) as unknown as typeof revision
    expect(await enterpriseRevisionHash(reversed, hasher)).toBe(
      await enterpriseRevisionHash(revision, hasher),
    )
  })
  it('본문 또는 부모를 바꾸면 해시가 달라진다', async () => {
    expect(await enterpriseRevisionHash({ ...revision, name: '다른 업무' }, hasher)).not.toBe(
      await enterpriseRevisionHash(revision, hasher),
    )
    expect(
      await enterpriseRevisionHash({ ...revision, parentRevisionId: revision.createdBy }, hasher),
    ).not.toBe(await enterpriseRevisionHash(revision, hasher))
  })
})
