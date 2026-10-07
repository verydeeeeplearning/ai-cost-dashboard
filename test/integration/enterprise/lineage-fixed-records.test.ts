import { canonicalJson } from '@/application/mappers/canonical-json'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { ReviewEnterprisePublicObservations } from '@/application/enterprise/use-cases/review-public-observations'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { evidenceRights, EVIDENCE_TIME } from '../../support/enterprise-evidence'

/** linked=true의 제품 경로 실패를 독립 manual control 통과로 대체하지 않는다. */
describe('E02와 실제 원장·TC Result3 고정 기록의 교차검증', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  beforeEach(async () => {
    f = await createEnterpriseLineageFixedRecords()
  }, 60000)
  afterEach(async () => {
    await f?.database.close()
  })
  const correction = () =>
    new ReviseEnterpriseEvidence(f.deps).execute(f.actor, f.context, {
      sourceId: f.source.entityId,
      expected: { revisionId: f.source.id, generation: 1 },
      fields: { ...f.source, publisher: '합성 원천 정정' },
      correction: {
        expected: { revisionId: f.state.id, generation: 1 },
        reasonCode: 'CROSS_FIXTURE_CORRECTED',
      },
    })
  const reviewRights = (
    read: 'allowed' | 'denied',
    process: 'allowed' | 'denied',
    validUntil: string | null = null,
  ) =>
    new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, read, process },
        validUntil,
      },
      { revisionId: evidenceRights.id, generation: 1 },
    )

  it('STRICT: 고정 근거가 연결된 원장과 TC Result3를 실제 저장하고 source 정정 후에도 복원한다', async () => {
    // 8961fd6은 evidence가 있는 비용행을 거부한다. 빈 참조로 바꾸지 않고 제품 요구를 검증한다.
    const saved = await f.saveRecords(true)
    const before = await f.snapshot()
    expect(saved.record.document.version).toBe(3)
    expect(saved.record.document.inputManifest.evidenceBindings).toEqual([
      {
        lineRevisionId: saved.line.id,
        ref: f.query.ref,
        source: {
          id: f.source.id,
          hash: f.source.payloadHash,
          schemaVersion: f.source.sourceSchemaVersion,
        },
        capture: {
          id: f.capture.id,
          hash: f.capture.payloadHash,
          mode: 'stored',
          rawBytesHash: f.bytesHash,
          capturedAt: f.capture.capture.capturedAt,
        },
        evidence: { id: f.evidence.id, hash: f.evidence.payloadHash, referenceRevisionId: null },
        captureRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        processingRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        applicability: { id: f.applicability.id, hash: f.applicability.payloadHash },
      },
    ])
    expect(saved.record.document.result.total).toEqual({
      status: 'calculated',
      value: { amount: '5000000', currency: 'KRW' },
    })
    expect(before.restoredValues.ledger?.lines[0]?.evidence).toEqual([f.query.ref])
    expect(before.restoredValues.binding?.capture.capture.rawBytesHash).toBe(f.bytesHash)
    expect(before.restoredValues.binding?.rights.id).toBe(evidenceRights.id)
    await f.advanceLedgerHead()
    await correction()
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
    expect(await f.readView()).toMatchObject({
      current: { state: 'superseded', newAdoptionAllowed: false },
    })
  })

  it.each(['withdraw', 'read', 'process', 'expired'] as const)(
    'STRICT: 연결된 과거 TC를 복원하면서 %s 이후 다른 inputHash의 신규 실행 저장을 거부한다',
    async (restriction) => {
      const saved = await f.saveRecords(true)
      const candidate = await f.prepareCandidate(
        restriction === 'expired' ? '2026-10-07T02:00:00Z' : EVIDENCE_TIME,
      )
      expect(candidate.document.inputHash).not.toBe(saved.record.document.inputHash)
      const before = await f.snapshot()
      if (restriction === 'withdraw')
        await new ChangeEnterpriseEvidenceState(f.deps).execute(
          f.actor,
          f.context,
          f.source.id,
          { state: 'withdrawn', reasonCode: 'CROSS_WITHDRAWN' },
          { revisionId: f.state.id, generation: 1 },
        )
      else if (restriction === 'expired')
        await reviewRights('allowed', 'allowed', '2026-10-07T01:00:00Z')
      else
        await reviewRights(
          restriction === 'read' ? 'denied' : 'allowed',
          restriction === 'process' ? 'denied' : 'allowed',
        )
      await expect(
        f.uow.writeSnapshot((tx) => tx.tcaEvaluations.insert(candidate)),
      ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
      const after = await f.snapshot()
      expect(after.raw).toBe(before.raw)
      expect(after.restored).toBe(before.restored)
      expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
    },
  )

  it('STRICT: 처리 권리 head 교체는 과거 capture rights를 보존하고 오래된 새 실행만 거부한다', async () => {
    const saved = await f.saveRecords(true)
    const before = await f.snapshot()
    const staleCandidate = await f.prepareCandidate()
    const rights = await reviewRights('allowed', 'allowed')
    await expect(
      f.uow.writeSnapshot((tx) => tx.tcaEvaluations.insert(staleCandidate)),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
    const fresh = await f.prepareCandidate()
    expect(fresh.document.inputHash).not.toBe(staleCandidate.document.inputHash)
    expect(fresh.document.inputManifest.evidenceBindings[0]).toMatchObject({
      captureRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
      processingRights: { id: rights.id, hash: rights.payloadHash },
    })
    await f.uow.writeSnapshot((tx) => tx.tcaEvaluations.insert(fresh))
    expect(
      await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, fresh.id)),
    ).toMatchObject({ document: fresh.document })
    expect(
      await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, saved.record.id)),
    ).toMatchObject({ document: saved.record.document })
  })

  it('STRICT: 해시를 자체 일관되게 다시 만든 원문 지문 위조도 저장된 서버 binding 대사에서 거부한다', async () => {
    await f.saveRecords(true)
    const before = await f.snapshot()
    const candidate = await f.prepareCandidate()
    const pin = candidate.document.inputManifest.evidenceBindings[0]!
    const inputManifest = {
      ...candidate.document.inputManifest,
      evidenceBindings: [{ ...pin, capture: { ...pin.capture, rawBytesHash: 'c'.repeat(64) } }],
    }
    const inputHash = await f.deps.hasher.sha256Hex(canonicalJson(inputManifest))
    const fingerprint = await f.deps.hasher.sha256Hex(
      canonicalJson({
        engineVersion: candidate.document.engineVersion,
        engineArtifactHash: candidate.document.engineArtifactHash,
        policyVersion: candidate.document.policyVersion,
        inputHash,
        resultHash: candidate.document.resultHash,
      }),
    )
    const forged = {
      ...candidate,
      document: { ...candidate.document, inputManifest, inputHash, fingerprint },
    }
    await expect(
      f.uow.writeSnapshot((tx) => tx.tcaEvaluations.insert(forged)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
  })

  it('CONTROL: 근거 미연결 원장·실제 500만 원 TC 기록과 별도 binding은 양쪽 head 변경 뒤 불변이다', async () => {
    const saved = await f.saveRecords(false)
    const before = await f.snapshot()
    expect(before.restoredValues.evaluation?.document).toEqual(saved.record.document)
    expect(saved.record.document.result.total).toEqual({
      status: 'calculated',
      value: { amount: '5000000', currency: 'KRW' },
    })
    const next = await f.advanceLedgerHead()
    await correction()
    expect(
      await f.uow.readSnapshot((tx) => tx.costLedgers.getLedger(f.scope, f.ledger.entityId)),
    ).toMatchObject({ currentRevisionId: next.id, generation: 2 })
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
    expect(after.restoredValues.binding?.evidence.id).toBe(f.evidence.id)
    expect(after.restoredValues.evaluation?.document.inputManifest.ledgerRevisionId).toBe(
      f.ledger.id,
    )
  })

  it('CONTROL: 철회는 별도 고정 기록을 바꾸지 않고 원문과 신규 수집을 차단한다', async () => {
    await f.saveRecords(false)
    const before = await f.snapshot()
    await new ChangeEnterpriseEvidenceState(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'withdrawn', reasonCode: 'CROSS_WITHDRAWN' },
      { revisionId: f.state.id, generation: 1 },
    )
    expect(await f.readView()).toMatchObject({
      current: { state: 'withdrawn', newAdoptionAllowed: false },
    })
    await expect(
      f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, f.capture.id, EVIDENCE_TIME),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        f.context,
        f.evidenceRecordInput(evidenceRights.id),
        f.evidenceBytes,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect((await f.snapshot()).raw).toBe(before.raw)
    expect((await f.snapshot()).restored).toBe(before.restored)
    expect(await f.captureCount()).toBe(1)
  })

  it('CONTROL: 현재 read 권리 회수는 과거 binding의 allowed를 재작성하지 않고 원문을 거부한다', async () => {
    await f.saveRecords(false)
    const before = await f.snapshot()
    await reviewRights('denied', 'allowed')
    const view = await f.readView()
    expect(view.fixed.rights.permissions.read).toBe('allowed')
    expect(view.current.uses.read).toEqual({ allowed: false, reason: 'denied' })
    expect(view.current.newAdoptionAllowed).toBe(false)
    await expect(
      f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, f.capture.id, EVIDENCE_TIME),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
  })

  it('CONTROL: process 회수는 허용된 원문 읽기와 새 처리 거부를 구분하고 캡처 쓰기를 원자적으로 되돌린다', async () => {
    await f.saveRecords(false)
    const before = await f.snapshot()
    const rights = await reviewRights('allowed', 'denied')
    expect(await f.readView()).toMatchObject({
      current: {
        uses: { read: { allowed: true }, process: { allowed: false } },
        newAdoptionAllowed: false,
      },
    })
    expect(
      await f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, f.capture.id, EVIDENCE_TIME),
      ),
    ).toEqual(f.evidenceBytes)
    await expect(
      f.uow.readSnapshot((tx) =>
        tx.evidence.requireCurrentRights(f.context, f.source.id, ['process'], EVIDENCE_TIME),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        f.context,
        f.evidenceRecordInput(rights.id),
        f.evidenceBytes,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await f.captureCount()).toBe(1)
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
  })

  it('CONTROL: 권리 유효기간 종료 이후에도 별도 저장 원장·TC·binding은 불변이다', async () => {
    await f.saveRecords(false)
    const before = await f.snapshot()
    await reviewRights('allowed', 'allowed', '2026-10-07T01:00:00Z')
    const expiredAt = '2026-10-07T02:00:00Z'
    expect(await f.readView(expiredAt)).toMatchObject({
      current: {
        uses: { read: { allowed: false }, process: { allowed: false } },
        newAdoptionAllowed: false,
        reproduction: 'restricted',
      },
    })
    await expect(
      f.uow.readSnapshot((tx) => tx.evidence.readCaptureBytes(f.context, f.capture.id, expiredAt)),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
  })

  it('PUBLIC: 내부 source 정정·권리 변경은 실제 고정 공개154행의 선택64·제외90 및 hash를 바꾸지 않는다', async () => {
    const review = new ReviewEnterprisePublicObservations(
      new FixedEnterprisePublicObservationReader(),
      f.deps.clock,
    )
    const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
    const before = await review.execute('inferencex-observed-2026-10-05', target)
    await reviewRights('allowed', 'denied')
    await correction()
    const after = await review.execute('inferencex-observed-2026-10-05', target)
    expect(after).toEqual(before)
    expect(after.selection).toMatchObject({ requestRows: 154, selectedRows: 64, excludedRows: 90 })
    expect(after.fixed).toMatchObject({ syntheticDependency: false, rawBytesHash: null })
    expect(after.reliability).toMatchObject({ status: 'unmeasured', total: 0, successRate: null })
  })
})
