import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { createEnterpriseEvidenceFlow } from '../../../support/enterprise-evidence-flow'
import { evidenceBytes, evidenceRights } from '../../../support/enterprise-evidence'
describe('근거 캡처와 정규화의 실제 고정 저장', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceFlow>>
  beforeEach(async () => {
    f = await createEnterpriseEvidenceFlow()
    await f.seed()
  })
  afterEach(async () => f.database.close())
  const input = () => ({
    sourceRevisionId: f.source.id,
    rightsRevisionId: evidenceRights.id,
    capture: f.capture.capture,
    storage: f.capture.storage,
    fields: { ...f.evidence, syntheticDependency: false },
  })
  it('원문을 고정 저장하며 클라이언트가 시연 합성 라벨을 제거할 수 없다', async () => {
    const result = await new RecordEnterpriseEvidence(f.deps).execute(
      f.actor,
      f.context,
      input(),
      evidenceBytes,
    )
    expect(result.evidence.provenance.syntheticDependency).toBe(true)
    expect(await f.uow.run((tx) => tx.evidence.getEvidence(f.context, result.evidence.id))).toEqual(
      result.evidence,
    )
    expect(
      (await f.database.client.query('select id from enterprise_evidence_raw_blobs')).rows,
    ).toHaveLength(1)
  })
  it('실제 바이트와 다른 원문 hash는 캡처·근거를 함께 저장하지 않는다', async () => {
    if (f.capture.capture.mode !== 'stored') throw new Error('stored fixture')
    const invalid = { ...input(), capture: { ...f.capture.capture, rawBytesHash: 'f'.repeat(64) } }
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, invalid, evidenceBytes),
    ).rejects.toThrow()
    expect(
      (await f.database.client.query('select id from enterprise_evidence_capture_revisions')).rows,
    ).toHaveLength(1)
    expect(
      (await f.database.client.query('select id from enterprise_evidence_revisions')).rows,
    ).toHaveLength(1)
  })
  it('현재 권리 만료는 신규 수입을 차단하고 과거 근거는 그대로 보존한다', async () => {
    const rights = await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { ...evidenceRights, validUntil: f.deps.clock.now() },
      { revisionId: evidenceRights.id, generation: 1 },
    )
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        f.context,
        { ...input(), rightsRevisionId: rights.id },
        evidenceBytes,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await f.uow.run((tx) => tx.evidence.getEvidence(f.context, f.evidence.id))).toEqual(
      f.evidence,
    )
  })
})
