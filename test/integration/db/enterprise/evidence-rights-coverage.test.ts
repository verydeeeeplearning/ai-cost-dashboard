import { evaluateTca } from '@/application/tca/evaluate-tca'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { executeIdempotently } from '@/application/platform/idempotency'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import { DrizzleEnterpriseEvidenceAccessReader } from '@/infrastructure/db/repositories/enterprise-evidence-access-reader'
import { createEnterpriseEvidenceCoverage } from '../../../support/enterprise-evidence-coverage'
import {
  evidenceRights,
  evidenceId,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { USER_ID } from '../../../support/platform-db'

describe('E02 현재 권리와 고정 TC의 실제 디스크 DB 경계', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceCoverage>>
  beforeEach(async () => {
    f = await createEnterpriseEvidenceCoverage()
  })
  afterEach(async () => f?.database.close())
  const rights = (
    change: Partial<typeof evidenceRights>,
    expected = { revisionId: evidenceRights.id, generation: 1 },
  ) =>
    new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { ...evidenceRights, ...change },
      expected,
    )
  const recordInput = () => ({
    sourceRevisionId: f.source.id,
    rightsRevisionId: evidenceRights.id,
    capture: f.capture.capture,
    storage: f.capture.storage,
    fields: { ...f.evidence, syntheticDependency: true },
  })
  const reader = () =>
    new ReadEnterpriseEvidenceState({
      readUow: f.uow,
      currentAccess: f.currentAccess,
      clock: f.deps.clock,
    })
  async function freeze() {
    const { scenario } = await f.persistLedger()
    const preview = await f.tca.preview(f.request, scenario)
    const record = await f.uow.writeSnapshot((tx) =>
      f.tca.freeze(f.request, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    expect(record.document.result.total).toEqual({
      status: 'calculated',
      value: { amount: '5000000', currency: 'KRW' },
    })
    return { scenario, preview, record }
  }

  it.each(['read', 'process', 'internal_report'] as const)(
    '%s 거부는 신규 TC를 차단하며 과거 조회와 원문·전체 CSV 경계를 따로 적용한다',
    async (use) => {
      const { scenario, record } = await freeze()
      await rights({ permissions: { ...evidenceRights.permissions, [use]: 'denied' } })
      const before = await f.fixedRows()
      await expect(f.tca.preview(f.request, scenario)).rejects.toMatchObject({
        code: 'EVIDENCE_ACCESS_REVOKED',
      })
      const view = await f.tca.read(f.request, f.scope, record.id)
      expect(view.access).toBe(use === 'read' ? 'restricted' : 'available')
      expect(view.document).toEqual(use === 'read' ? null : record.document)
      const bytes = f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, f.capture.id, EVIDENCE_TIME),
      )
      if (use === 'read') await expect(bytes).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
      else expect(await bytes).toEqual(f.evidenceBytes)
      if (use !== 'process')
        await expect(
          f.tca.exportCsv(f.request, f.scope, {
            runId: record.id,
            expectedFingerprint: record.document.fingerprint,
            projection: 'full',
          }),
        ).rejects.toMatchObject({ code: use === 'read' ? 'FORBIDDEN' : 'EVIDENCE_ACCESS_REVOKED' })
      else
        expect(
          (
            await f.tca.exportCsv(f.request, f.scope, {
              runId: record.id,
              expectedFingerprint: record.document.fingerprint,
              projection: 'full',
            })
          ).content,
        ).toContain('5000000')
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it('internal_report 미확정은 신규 처리·전체 보고를 막고 허용된 과거 조회·제한 CSV는 유지한다', async () => {
    const { scenario, record } = await freeze()
    await rights({ permissions: { ...evidenceRights.permissions, internal_report: 'unconfirmed' } })
    const before = await f.fixedRows()
    await expect(f.tca.preview(f.request, scenario)).rejects.toMatchObject({
      code: 'VALIDATION_REQUIRED',
    })
    expect(await f.tca.read(f.request, f.scope, record.id)).toMatchObject({
      access: 'available',
      document: record.document,
    })
    await expect(
      f.tca.exportCsv(f.request, f.scope, {
        runId: record.id,
        expectedFingerprint: record.document.fingerprint,
        projection: 'full',
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    const csv = await f.tca.exportCsv(f.request, f.scope, {
      runId: record.id,
      expectedFingerprint: record.document.fingerprint,
      projection: 'restricted',
    })
    expect(csv.content).toContain('ACCESS_RESTRICTED')
    expect(csv.content).not.toContain('5000000')
    expect(await f.fixedRows()).toBe(before)
  })
  it.each([{ validUntil: EVIDENCE_TIME }, { validFrom: '2026-10-07T01:00:00Z' }])(
    '만료·미래 효력은 저장 당시 권리를 바꾸지 않고 새로운 TC·원문 사용을 거부한다: %j',
    async (window) => {
      const { scenario, record } = await freeze()
      await rights(window)
      const before = await f.fixedRows()
      await expect(f.tca.preview(f.request, scenario)).rejects.toMatchObject({
        code: 'EVIDENCE_ACCESS_REVOKED',
      })
      expect(await f.tca.read(f.request, f.scope, record.id)).toMatchObject({
        access: 'restricted',
        document: null,
      })
      expect(
        await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)),
      ).toMatchObject({ document: record.document })
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it('동일 멱등 키는 권리 회수 때 캐시 응답을 거부하고 복원 뒤 원래 run·감사·고정 권리를 재사용한다', async () => {
    const { scenario } = await f.persistLedger()
    const preview = await f.tca.preview(f.request, scenario)
    const input = { scenario, previewFingerprint: preview.fingerprint },
      key = randomUUID()
    const replay = () =>
      executeIdempotently(
        {
          store: f.idempotency,
          unitOfWork: f.uow,
          hasher: f.deps.hasher,
          actorUserId: USER_ID,
          key,
          route: 'POST /api/enterprise/tca/evaluations',
          params: {},
          body: input,
          now: f.request.now,
          beforeReplay: (tx) => f.tca.authorizeReplay(f.request, scenario, tx),
        },
        async (tx) => ({ status: 201, body: await f.tca.freeze(f.request, input, tx) }),
      )
    const first = await replay()
    expect(first.replayed).toBe(false)
    const before = await f.fixedRows()
    const denied = await rights({
      permissions: { ...evidenceRights.permissions, internal_report: 'denied' },
    })
    await expect(replay()).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    const restored = await rights({}, { revisionId: denied.id, generation: 2 })
    const after = await replay()
    expect(after).toMatchObject({ status: 201, body: first.body, replayed: true })
    expect(await f.fixedRows()).toBe(before)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
    expect((await f.database.client.query('select action from audit_events')).rows).toEqual([
      { action: 'enterprise.tca_evaluated' },
    ])
    expect(restored.id).not.toBe(evidenceRights.id)
  })
  it('원천 access_restricted 복원은 같은 고정 binding을 다시 허용하지만 철회는 되돌리지 못한다', async () => {
    const change = new ChangeEnterpriseEvidenceState(f.deps)
    const restricted = await change.execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'access_restricted', reasonCode: 'COVERAGE_REVOKED' },
      { revisionId: f.state.id, generation: 1 },
    )
    expect((await reader().execute(f.actor, f.scope, f.query)).current.newAdoptionAllowed).toBe(
      false,
    )
    const available = await change.execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'available', reasonCode: 'COVERAGE_RESTORED' },
      { revisionId: restricted.id, generation: 2 },
    )
    expect((await reader().execute(f.actor, f.scope, f.query)).current.newAdoptionAllowed).toBe(
      true,
    )
    const before = await f.fixedRows()
    const withdrawn = await change.execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'withdrawn', reasonCode: 'COVERAGE_WITHDRAWN' },
      { revisionId: available.id, generation: 3 },
    )
    await expect(
      change.execute(
        f.actor,
        f.context,
        f.source.id,
        { state: 'available', reasonCode: 'COVERAGE_REOPEN' },
        { revisionId: withdrawn.id, generation: 4 },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await f.fixedRows()).toBe(before)
  })
  it('초기 미확정 출처는 권리 검토 없이 available로 바꿀 수 없고 첫 철회는 정상 저장한다', async () => {
    const { source } = await new ReviseEnterpriseEvidence(f.deps).execute(f.actor, f.context, {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      fields: f.source,
      correction: null,
    })
    expect(
      await f.uow.readSnapshot((tx) => tx.evidence.getSourceControl(f.context, source.id)),
    ).toMatchObject({
      currentRightsRevisionId: null,
      currentStateRevisionId: null,
      state: 'unconfirmed',
    })
    await expect(
      f.uow.readSnapshot((tx) =>
        tx.evidence.requireCurrentRights(f.context, source.id, ['process'], EVIDENCE_TIME),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    const command = new ChangeEnterpriseEvidenceState(f.deps)
    await expect(
      command.execute(
        f.actor,
        f.context,
        source.id,
        { state: 'available', reasonCode: 'COVERAGE_OPEN' },
        { revisionId: null, generation: 0 },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    expect(
      await command.execute(
        f.actor,
        f.context,
        source.id,
        { state: 'withdrawn', reasonCode: 'COVERAGE_WITHDRAWN' },
        { revisionId: null, generation: 0 },
      ),
    ).toMatchObject({ revisionNo: 1, parentRevisionId: null })
  })
  it('link_only를 측정 사실로 위장하면 이미 시도한 capture·원문 쓰기까지 rollback한다', async () => {
    const before = await f.fixedRows()
    const input = {
      ...recordInput(),
      capture: {
        mode: 'link_only' as const,
        sourceLocation: f.source.sourceLocation,
        bodyStored: false as const,
        rawBytesHash: null,
        capturedAt: null,
      },
      storage: { kind: 'none' as const },
    }
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, input),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await f.fixedRows()).toBe(before)
    const valid = {
      ...input,
      fields: { ...input.fields, obtainedBy: 'unknown' as const, originalUnit: null },
    }
    const linked = await new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, valid)
    expect(
      await f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, linked.capture.id, EVIDENCE_TIME),
      ),
    ).toBeNull()
    expect(linked.capture.capture).toMatchObject({
      mode: 'link_only',
      rawBytesHash: null,
      capturedAt: null,
    })
  })
  it('미확정 권리의 수동 link는 unknown 적용만 기록하고 자동 채택을 허용하지 않는다', async () => {
    const review = await rights({
      evidenceLocation: null,
      permissions: {
        read: 'unconfirmed',
        store: 'unconfirmed',
        process: 'unconfirmed',
        internal_report: 'unconfirmed',
        external_report: 'unconfirmed',
        redistribute: 'unconfirmed',
      },
    })
    const linked = await new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, {
      ...recordInput(),
      rightsRevisionId: review.id,
      capture: {
        mode: 'link_only',
        sourceLocation: f.source.sourceLocation,
        bodyStored: false,
        rawBytesHash: null,
        capturedAt: null,
      },
      storage: { kind: 'none' },
      fields: { ...recordInput().fields, obtainedBy: 'unknown', originalUnit: null },
    })
    const applicability = fixedEvidenceRevision({
      ...f.applicability,
      id: randomUUID(),
      entityId: randomUUID(),
      evidenceRevisionId: linked.evidence.id,
      status: 'unknown' as const,
    })
    await f.uow.writeSnapshot((tx) => tx.evidence.insertApplicability(applicability))
    const query = {
      ...f.query,
      ref: {
        ...f.query.ref,
        revisionId: linked.evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    }
    expect(await reader().execute(f.actor, f.scope, query)).toMatchObject({
      fixed: { evidence: { obtainedBy: 'unknown', completeness: 'unknown' } },
      current: { newAdoptionAllowed: false, reproduction: 'restricted' },
    })
  })
  it.each(['source', 'rights', 'location'] as const)(
    '기록 요청의 %s 고정 연결 오류는 기존 capture와 원문을 보존한다',
    async (broken) => {
      const before = await f.fixedRows(),
        input = recordInput()
      const changed =
        broken === 'source'
          ? { ...input, sourceRevisionId: evidenceId(7999) }
          : broken === 'rights'
            ? { ...input, rightsRevisionId: evidenceId(7999) }
            : { ...input, capture: { ...input.capture, sourceLocation: 'upload:another-fixture' } }
      await expect(
        new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, changed, f.evidenceBytes),
      ).rejects.toMatchObject({
        code:
          broken === 'source'
            ? 'NOT_FOUND'
            : broken === 'rights'
              ? 'REVISION_CONFLICT'
              : 'VALIDATION_FAILED',
      })
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it.each(['empty', 'oversize', 'link_bytes'] as const)(
    '캡처의 %s 바이트 위반은 원문 blob과 capture를 남기지 않는다',
    async (broken) => {
      const before = await f.fixedRows()
      const input = recordInput()
      let bytes: Uint8Array | null = broken === 'empty' ? null : new Uint8Array(5242881)
      if (broken === 'oversize' && input.capture.mode === 'stored') {
        const hash = createHash('sha256').update(bytes!).digest('hex')
        input.capture = {
          ...input.capture,
          storageLocation: 'native:' + hash,
          rawBytesHash: hash,
          byteLength: bytes!.byteLength,
        }
      }
      if (broken === 'link_bytes') {
        input.capture = {
          mode: 'link_only',
          sourceLocation: f.source.sourceLocation,
          bodyStored: false,
          rawBytesHash: null,
          capturedAt: null,
        }
        input.storage = { kind: 'none' }
        bytes = f.evidenceBytes
      }
      await expect(
        new RecordEnterpriseEvidence(f.deps).execute(f.actor, f.context, input, bytes),
      ).rejects.toThrow()
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it('미등록 고정 ID·다른 target·모드는 저장소에서 null이며 빈 용도 요청도 거부한다', async () => {
    await f.uow.readSnapshot(async (tx) => {
      for (const value of await Promise.all([
        tx.evidence.getSourceRevision(f.context, evidenceId(7999)),
        tx.evidence.getSourceState(f.context, evidenceId(7999)),
        tx.evidence.getRightsRevision(f.context, evidenceId(7999)),
        tx.evidence.getCapture(f.context, evidenceId(7999)),
        tx.evidence.getEvidence(f.context, evidenceId(7999)),
      ]))
        expect(value).toBeNull()
      expect(
        await tx.evidence.readCaptureBytes(f.context, evidenceId(7999), EVIDENCE_TIME),
      ).toBeNull()
      expect(
        await tx.evidence.readFixedEvidenceBinding(
          f.context,
          f.evidence.id,
          f.applicability.id,
          evidenceId(7999),
        ),
      ).toBeNull()
      expect(
        await tx.evidence.readFixedEvidenceBinding(
          f.context,
          evidenceId(7999),
          f.applicability.id,
          f.query.targetRevisionId,
        ),
      ).toBeNull()
      expect(
        await tx.evidence.getEvidence({ ...f.context, dataMode: 'customer' }, f.evidence.id),
      ).toBeNull()
      await expect(
        tx.evidence.requireCurrentRights(f.context, f.source.id, [], EVIDENCE_TIME),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      await expect(
        tx.evidence.requireCurrentRights(f.context, evidenceId(7999), ['read'], EVIDENCE_TIME),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })
  })
  it.each(['missing_rights', 'wrong_rights_hash', 'missing_binding'] as const)(
    '자체 일관 TC manifest의 %s 위조는 strict 형식 검사 뒤 실제 서버 고정 사슬 대사에서 거부한다',
    async (broken) => {
      const { scenario } = await f.persistLedger()
      const original = await f.tca.preview(f.request, scenario),
        pin = original.inputManifest.evidenceBindings[0]!
      const inputManifest = {
        ...original.inputManifest,
        evidenceBindings:
          broken === 'missing_binding'
            ? []
            : [
                {
                  ...pin,
                  processingRights:
                    broken === 'missing_rights'
                      ? { ...pin.processingRights, id: evidenceId(7999) }
                      : { ...pin.processingRights, hash: 'f'.repeat(64) },
                },
              ],
      }
      const inputHash = await f.deps.hasher.sha256Hex(canonicalJson(inputManifest))
      const fingerprint = await f.deps.hasher.sha256Hex(
        canonicalJson({
          engineVersion: original.engineVersion,
          engineArtifactHash: original.engineArtifactHash,
          policyVersion: original.policyVersion,
          inputHash,
          resultHash: original.resultHash,
        }),
      )
      const document = { ...original, inputManifest, inputHash, fingerprint }
      expect(parseTcaResultDocument(document)).toEqual(document)
      const before = await f.fixedRows()
      await expect(
        f.uow.writeSnapshot((tx) =>
          tx.tcaEvaluations.insert({
            ...f.scope,
            id: randomUUID(),
            createdBy: USER_ID,
            createdAt: EVIDENCE_TIME,
            document,
          }),
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it('read 전용 evidence 저장소와 접근 reader는 쓰기 권한을 부여하지 않는다', async () => {
    const repo = new DrizzleEnterpriseEvidenceRepository(f.database.db)
    await expect(repo.insertEvidence(f.evidence)).rejects.toThrow('쓰기 트랜잭션')
    await expect(
      new DrizzleEnterpriseEvidenceAccessReader(f.database.db).requireEvidenceWrite(
        f.actor,
        f.context,
      ),
    ).rejects.toThrow('쓰기 트랜잭션')
  })
  it('공개 쓰기는 현재 DB price_publisher를 요구하며 stale actor 라벨을 신뢰하지 않는다', async () => {
    const publicContext = { scope: 'public' as const }
    await expect(
      f.uow.writeSnapshot((tx) =>
        tx.evidenceAccess.requireEvidenceWrite(
          { ...f.actor, platformRoles: ['price_publisher'] },
          publicContext,
        ),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await f.database.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    expect(
      await f.uow.writeSnapshot((tx) =>
        tx.evidenceAccess.requireEvidenceWrite(f.actor, publicContext),
      ),
    ).toMatchObject({ platformRoles: ['price_publisher'], memberships: [] })
  })
  it.each(['anonymous', 'missing_user', 'deleted_user'] as const)(
    '공개 원천 변경에서 %s는 현재 인증을 통과하지 못한다',
    async (invalid) => {
      if (invalid === 'deleted_user')
        await f.database.client.query(
          'update users set deleted_at=$1,email=null,display_name=null where id=$2',
          [EVIDENCE_TIME, USER_ID],
        )
      const actor =
        invalid === 'anonymous'
          ? { kind: 'anonymous' as const }
          : invalid === 'missing_user'
            ? { ...f.actor, userId: evidenceId(7999) }
            : f.actor
      const before = await f.fixedRows()
      await expect(
        f.uow.writeSnapshot((tx) =>
          tx.evidenceAccess.requireEvidenceWrite(actor, { scope: 'public' }),
        ),
      ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
      expect(await f.fixedRows()).toBe(before)
    },
  )

  it.each([
    'capture_rights',
    'evidence_capture',
    'processing_source',
    'processing_kind',
    'target_revision',
    'target_entity',
    'not_applicable',
    'source_hash',
  ] as const)(
    '실제 저장 사슬에서 %s를 바꾼 계산 입력은 서버 TC guard에서 실패하고 저장 행은 불변이다',
    async (broken) => {
      const { boundary, ledger, scenario, line } = await f.persistLedger()
      const binding = await f.uow.readSnapshot((tx) =>
        tx.evidence.readFixedEvidenceBinding(
          f.context,
          f.evidence.id,
          f.applicability.id,
          f.query.targetRevisionId,
        ),
      )
      if (!binding || binding.applicability.target.type !== 'business_service')
        throw new Error('고정 업무 binding 필요')
      const changed = { ...binding }
      let processingRights = binding.rights
      if (broken === 'capture_rights')
        changed.capture = fixedEvidenceRevision({
          ...binding.capture,
          rightsRevisionId: evidenceId(7999),
        })
      if (broken === 'evidence_capture')
        changed.evidence = fixedEvidenceRevision({
          ...binding.evidence,
          captureRevisionId: evidenceId(7999),
        })
      if (broken === 'processing_source')
        processingRights = fixedEvidenceRevision({
          ...binding.rights,
          sourceRevisionId: evidenceId(7999),
        })
      if (broken === 'processing_kind')
        processingRights = fixedEvidenceRevision({
          ...binding.rights,
          sourceKind: 'official_price',
        })
      if (broken === 'target_revision')
        changed.applicability = fixedEvidenceRevision({
          ...binding.applicability,
          target: { ...binding.applicability.target, revisionId: evidenceId(7999) },
        })
      if (broken === 'target_entity')
        changed.applicability = fixedEvidenceRevision({
          ...binding.applicability,
          target: { ...binding.applicability.target, entityId: evidenceId(7999) },
        })
      if (broken === 'not_applicable')
        changed.applicability = fixedEvidenceRevision({
          ...binding.applicability,
          status: 'not_applicable',
        })
      if (broken === 'source_hash')
        changed.source = { ...binding.source, payloadHash: 'f'.repeat(64) }
      const before = await f.fixedRows()
      await expect(
        evaluateTca(
          {
            input: scenario,
            boundary,
            ledger,
            evidenceBindings: [
              { lineRevisionId: line.id, ref: f.query.ref, binding: changed, processingRights },
            ],
          },
          f.deps.hasher,
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(await f.fixedRows()).toBe(before)
    },
  )
  it('근거 binding 누락·중복·미사용 추가는 같은 고정 비용행의 TC 입력으로 채택되지 않는다', async () => {
    const { boundary, ledger, scenario, line } = await f.persistLedger()
    const binding = await f.uow.readSnapshot((tx) =>
      tx.evidence.readFixedEvidenceBinding(
        f.context,
        f.evidence.id,
        f.applicability.id,
        f.query.targetRevisionId,
      ),
    )
    if (!binding) throw new Error('고정 binding 필요')
    const fixed = { lineRevisionId: line.id, ref: f.query.ref, binding }
    const before = await f.fixedRows()
    for (const evidenceBindings of [
      [],
      [fixed, fixed],
      [fixed, { ...fixed, lineRevisionId: evidenceId(7999) }],
    ])
      await expect(
        evaluateTca({ input: scenario, boundary, ledger, evidenceBindings }, f.deps.hasher),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const value = { ...line, evidence: [f.query.ref, f.query.ref] }
    const duplicateLine = { ...value, payloadHash: computeTcaRevisionHash(value) }
    const ledgerValue = { ...ledger, lines: [duplicateLine] }
    const duplicateLedger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
    const duplicateScenario = {
      ...scenario,
      tca: { ...scenario.tca, ledgerHash: duplicateLedger.payloadHash },
    }
    await expect(
      evaluateTca(
        { input: duplicateScenario, boundary, ledger: duplicateLedger, evidenceBindings: [fixed] },
        f.deps.hasher,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(await f.fixedRows()).toBe(before)
  })
})
