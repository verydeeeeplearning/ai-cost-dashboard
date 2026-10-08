import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EvidenceRetentionPolicy } from '@/domain/enterprise/evidence-retention'
import { evidenceRetentionHash } from '@/infrastructure/persistence/evidence-retention-schema'
import { createEnterpriseEvidenceFlow } from '../../../support/enterprise-evidence-flow'
import {
  fixedEvidenceRevision,
  evidenceBytes,
  evidenceRights,
} from '../../../support/enterprise-evidence'
import { USER_ID } from '../../../support/platform-db'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
describe('보존 만료의 합성·원문 존재 경계', () => {
  it('비합성 근거가 섞인 blob을 보존하고 등록 event 없는 null 원문을 commit하지 않는다', async () => {
    const f = await fixture(),
      p = await policy(f)
    await f.uow.run((tx) =>
      tx.evidence.insertEvidence(
        fixedEvidenceRevision({
          ...f.evidence,
          id: randomUUID(),
          entityId: randomUUID(),
          provenance: { ...f.evidence.provenance, syntheticDependency: false },
        }),
      ),
    )
    await expect(expire(f)).rejects.toMatchObject({ cause: { code: '23514' } })
    expect(await f.reader.readCaptureBytes(f.context, f.capture.id, AT)).toEqual(evidenceBytes)
    await expect(
      f.database.client.query(
        'insert into enterprise_evidence_raw_blobs(scope_key,organization_id,data_mode,id,raw_bytes_hash,byte_length,raw_bytes,created_at) values($1,$2,$3,$4,$5,$6,null,$7)',
        [
          `org:${f.scope.organizationId}:demo`,
          f.scope.organizationId,
          'demo',
          randomUUID(),
          p.rawBytesHash,
          p.byteLength,
          AT,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    expect(
      (
        await f.database.client.query(
          'select count(*)::int as count from enterprise_evidence_raw_blobs',
        )
      ).rows[0],
    ).toEqual({ count: 1 })
  })
})
const AT = '2026-10-08T00:00:00.000Z',
  EXPIRED = '2026-10-07T01:00:00.000Z'
const closing: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const close of closing.splice(0)) await close()
})
async function fixture() {
  const f = await createEnterpriseEvidenceFlow()
  closing.push(f.database.close)
  await f.seed()
  return {
    ...f,
    retentionUow: new DrizzleEvidenceRetentionUnitOfWork(
      f.database.db as unknown as PlatformDatabase,
    ),
    reader: new DrizzleEnterpriseEvidenceRepository(f.database.db as unknown as PlatformDatabase),
  }
}
type Fixture = Awaited<ReturnType<typeof fixture>>
async function policy(
  f: Fixture,
  captureId = f.capture.id,
  hold = false,
  expiresAt = EXPIRED,
  expected?: number,
) {
  return f.retentionUow.run(async (tx) => {
    const prior = await tx.retention.currentPolicy(f.scope, captureId),
      metadata = await tx.retention.captureMetadata(f.scope, captureId)
    const value: EvidenceRetentionPolicy = {
      ...f.scope,
      format: 'ai-cost-dashboard/evidence-retention-policy',
      version: 1,
      id: randomUUID(),
      captureRevisionId: captureId,
      captureHash: metadata.captureHash,
      blobId: metadata.blobId,
      rawBytesHash: metadata.rawBytesHash,
      byteLength: metadata.byteLength,
      revisionNo: (prior?.revisionNo ?? 0) + 1,
      parentRevisionId: prior?.id ?? null,
      expiresAt,
      hold,
      reasonCode: hold ? 'SYNTHETIC_RETENTION_HOLD' : 'SYNTHETIC_RETENTION_POLICY',
      createdAt: AT,
      createdBy: USER_ID,
      payloadHash: '0'.repeat(64),
    }
    const fixed = { ...value, payloadHash: evidenceRetentionHash(value) }
    await tx.retention.savePolicy(fixed, expected ?? prior?.revisionNo ?? 0)
    return fixed
  })
}
async function expire(f: Fixture, captureId = f.capture.id, at = AT) {
  return f.retentionUow.run(async (tx) => {
    const metadata = await tx.retention.captureMetadata(f.scope, captureId)
    return tx.retention.expire(f.scope, metadata.blobId, randomUUID(), at, USER_ID)
  })
}
describe('합성 원문 보존 만료', () => {
  it('등록된 만료만 bytes를 제거하며 고정 capture·evidence·적용 판단을 그대로 복원한다', async () => {
    const f = await fixture(),
      before = await f.database.client.query(
        'select payload::text as payload from enterprise_evidence_capture_revisions union all select payload::text from enterprise_evidence_revisions',
      )
    expect(await f.reader.readCaptureBytes(f.context, f.capture.id, AT)).toEqual(evidenceBytes)
    const p = await policy(f),
      event = await expire(f)
    expect(event.captures).toEqual([
      {
        captureRevisionId: f.capture.id,
        captureHash: f.capture.payloadHash,
        policyRevisionId: p.id,
        policyHash: p.payloadHash,
      },
    ])
    expect(await f.reader.readCaptureBytes(f.context, f.capture.id, AT)).toBeNull()
    expect(await f.reader.getCapture(f.context, f.capture.id)).toEqual(f.capture)
    expect(await f.reader.getEvidence(f.context, f.evidence.id)).toEqual(f.evidence)
    expect(
      (
        await f.reader.readFixedEvidenceBinding(
          f.context,
          f.evidence.id,
          f.applicability.id,
          f.applicability.target.revisionId,
        )
      )?.capture,
    ).toEqual(f.capture)
    expect(
      (
        await f.database.client.query(
          'select payload::text as payload from enterprise_evidence_capture_revisions union all select payload::text from enterprise_evidence_revisions',
        )
      ).rows,
    ).toEqual(before.rows)
    expect(
      (
        await f.database.client.query(
          'select raw_bytes,raw_bytes_hash,byte_length from enterprise_evidence_raw_blobs',
        )
      ).rows[0],
    ).toMatchObject({
      raw_bytes: null,
      raw_bytes_hash: event.rawBytesHash,
      byte_length: evidenceBytes.byteLength,
    })
    expect(await expire(f)).toEqual(event)
  })
  it('공유 capture의 누락 정책·hold·미만료를 차단하고 새 hold 해제 개정으로만 만료한다', async () => {
    const f = await fixture(),
      second = fixedEvidenceRevision({ ...f.capture, id: randomUUID(), entityId: randomUUID() })
    await f.uow.run((tx) => tx.evidence.insertCapture(second, evidenceBytes))
    await f.uow.run((tx) =>
      tx.evidence.insertEvidence(
        fixedEvidenceRevision({
          ...f.evidence,
          id: randomUUID(),
          entityId: randomUUID(),
          captureRevisionId: second.id,
        }),
      ),
    )
    await policy(f)
    await expect(expire(f)).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const held = await policy(f, second.id, true)
    await expect(expire(f)).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await policy(f, second.id, false, '2026-10-09T00:00:00.000Z')
    await expect(expire(f)).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect((await policy(f, second.id)).revisionNo).toBe(3)
    expect(held.hold).toBe(true)
    expect((await expire(f)).captures).toHaveLength(2)
    expect(await f.reader.getCapture(f.context, second.id)).toEqual(second)
  })
  it('CAS·만료 전 요청은 쓰지 않고 후속 실패는 bytes와 사건을 rollback한다', async () => {
    const f = await fixture(),
      p = await policy(f)
    await expect(policy(f, f.capture.id, true, EXPIRED, 0)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    await expect(expire(f, f.capture.id, '2026-10-07T00:00:00.000Z')).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    await expect(
      f.retentionUow.run(async (tx) => {
        await tx.retention.expire(f.scope, p.blobId, randomUUID(), AT, USER_ID)
        throw new Error('합성 감사 실패')
      }),
    ).rejects.toThrow('합성 감사 실패')
    expect(await f.reader.readCaptureBytes(f.context, f.capture.id, AT)).toEqual(evidenceBytes)
    expect(
      (
        await f.database.client.query(
          'select count(*)::int as count from enterprise_evidence_raw_expiry_events',
        )
      ).rows[0],
    ).toEqual({ count: 0 })
    expect(
      (
        await f.database.client.query(
          'select count(*)::int as count from enterprise_evidence_retention_policy_revisions',
        )
      ).rows[0],
    ).toEqual({ count: 1 })
  })
  it('임의 제거·복원·사건 삭제는 SQL에서도 거부하고 재수집은 새 blob을 만든다', async () => {
    const f = await fixture(),
      p = await policy(f)
    await expect(
      f.database.client.query(
        'update enterprise_evidence_raw_blobs set raw_bytes=null where id=$1',
        [p.blobId],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    const event = await expire(f)
    await expect(
      f.database.client.query('update enterprise_evidence_raw_blobs set raw_bytes=$1 where id=$2', [
        Buffer.from(evidenceBytes),
        p.blobId,
      ]),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query('delete from enterprise_evidence_raw_expiry_events where id=$1', [
        event.id,
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(policy(f)).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const again = fixedEvidenceRevision({ ...f.capture, id: randomUUID(), entityId: randomUUID() })
    await f.uow.run((tx) => tx.evidence.insertCapture(again, evidenceBytes))
    expect(
      (await f.retentionUow.run((tx) => tx.retention.captureMetadata(f.scope, again.id))).blobId,
    ).not.toBe(p.blobId)
    expect(await f.reader.readCaptureBytes(f.context, again.id, AT)).toEqual(evidenceBytes)
    expect(await f.reader.readCaptureBytes(f.context, f.capture.id, AT)).toBeNull()
  })
  it('조직·모드와 현재 읽기 권리를 만료 상태로 우회하지 않는다', async () => {
    const f = await fixture()
    await policy(f)
    await expire(f)
    await expect(
      f.retentionUow.run((tx) =>
        tx.retention.captureMetadata({ ...f.scope, organizationId: randomUUID() }, f.capture.id),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      f.retentionUow.run((tx) =>
        tx.retention.captureMetadata({ ...f.scope, dataMode: 'customer' }, f.capture.id),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await f.uow.run((tx) =>
      tx.evidence.saveRightsRevision(f.context, {
        revision: fixedEvidenceRevision({
          ...evidenceRights,
          id: randomUUID(),
          revisionNo: 2,
          parentRevisionId: evidenceRights.id,
          permissions: { ...evidenceRights.permissions, read: 'denied' },
          createdAt: AT,
          checkedAt: AT,
        }),
        expectedRevisionId: evidenceRights.id,
        expectedGeneration: 1,
      }),
    )
    await expect(f.reader.readCaptureBytes(f.context, f.capture.id, AT)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    expect(await f.reader.getCapture(f.context, f.capture.id)).toEqual(f.capture)
  })
  it('bytes 없는 만료 상태도 실제 암호화 backup을 복원하고 strict reader를 호출한다', async () => {
    const f = await fixture()
    await policy(f, f.capture.id, true)
    await policy(f)
    await expire(f)
    const passphrase = 'synthetic-local-retention-backup-fixture'
    const archive = await createPgliteBackup(f.database.client, passphrase)
    const original = decryptBackup(archive, passphrase)
    expect(await restoreBackup(archive, passphrase)).toEqual(original.snapshot)
    const counts = Object.fromEntries(original.snapshot.tables.map((t) => [t.name, t.count]))
    expect(counts).toMatchObject({
      enterprise_evidence_raw_expiry_events: 1,
      enterprise_evidence_retention_policy_revisions: 2,
      enterprise_evidence_retention_heads: 1,
    })
  })
  it('행·원문·event hash까지 다시 계산한 자기일치 미등록 정책 필드도 strict backup 복원에서 거부한다', async () => {
    const f = await fixture(),
      p = await policy(f),
      event = await expire(f)
    const changed = { ...p, unregisteredField: 'synthetic-corruption-fixture' }
    const corrupt = { ...changed, payloadHash: evidenceRetentionHash(changed) }
    const eventChanged = {
      ...event,
      captures: event.captures.map((ref) => ({ ...ref, policyHash: corrupt.payloadHash })),
    }
    const corruptEvent = { ...eventChanged, payloadHash: evidenceRetentionHash(eventChanged) }
    await f.database.client.exec(
      'alter table enterprise_evidence_retention_policy_revisions disable trigger enterprise_evidence_retention_policy_revisions_immutable; alter table enterprise_evidence_raw_expiry_events disable trigger enterprise_evidence_raw_expiry_events_immutable; begin',
    )
    try {
      await f.database.client.query(
        'update enterprise_evidence_retention_policy_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
        [JSON.stringify(corrupt), corrupt.payloadHash, p.id],
      )
      await f.database.client.query(
        'update enterprise_evidence_raw_expiry_events set payload=$1::jsonb,payload_hash=$2 where id=$3',
        [JSON.stringify(corruptEvent), corruptEvent.payloadHash, event.id],
      )
      await f.database.client.exec('commit')
    } finally {
      await f.database.client.exec(
        'rollback; alter table enterprise_evidence_retention_policy_revisions enable trigger enterprise_evidence_retention_policy_revisions_immutable; alter table enterprise_evidence_raw_expiry_events enable trigger enterprise_evidence_raw_expiry_events_immutable',
      )
    }
    const passphrase = 'synthetic-self-consistent-retention-corruption'
    const archive = await createPgliteBackup(f.database.client, passphrase)
    await expect(restoreBackup(archive, passphrase)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
