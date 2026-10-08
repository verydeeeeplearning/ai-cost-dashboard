import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PlatformError } from '@/application/platform/platform-errors'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { ListEnterpriseRequiredEvidence } from '@/application/enterprise/use-cases/list-required-evidence'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterprisePublicReference } from '@/application/enterprise/use-cases/review-public-reference'
import { ReviewEnterprisePublicObservations } from '@/application/enterprise/use-cases/review-public-observations'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '@/application/enterprise/evidence-demo-fixtures'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import {
  EnterpriseMeasurementParser,
  MEASUREMENT_CSV_VERSION,
} from '@/infrastructure/enterprise/measurement-parser'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost, unknownCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { resolveEnterpriseLineage, type EnterpriseLineageNode } from '@/domain/enterprise/lineage'
import { enterpriseBenchmarkReliability } from '@/domain/enterprise/public-evidence-observation'
import { evidenceRights, EVIDENCE_TIME } from '../../../support/enterprise-evidence'
import {
  createV2AcceptanceFixture,
  V2_SYNTHETIC_RAW_JSON,
  V2_LABOR_HEADER,
  v2LaborRow,
  v2Hash,
} from '../../../support/enterprise-evidence-acceptance-v2'

/** 로컬 실제 adapter 실행과 합성 자료를 분리합니다. 국소 PASS는 기준 전체 PASS가 아닙니다. */
describe('V2 실제 고정 공개자료의 참고 경계', () => {
  const reader = new BundledEnterprisePublicEvidenceReader()
  it('P01 같은 H100의 실제 공급자·지역·상품 조건을 독립 식별한다', async () => {
    const ids = [
      'aws-h100-on-demand',
      'aws-h100-on-demand-asia',
      'microsoft-azure-h100-on-demand-asia',
    ]
    const refs = await Promise.all(
      ids.map((entryId) =>
        reader.readFixed({
          kind: 'gpu_price',
          revisionId: 'gpu-prices-2026-10',
          entryId,
        }),
      ),
    )
    expect(refs.every((ref) => ref !== null)).toBe(true)
    expect(new Set(refs.map((ref) => ref!.itemId)).size).toBe(3)
    expect(
      new Set(
        refs.map((ref) =>
          canonicalJson([
            ref!.conditions.provider,
            ref!.conditions.region,
            ref!.conditions.product,
          ]),
        ),
      ).size,
    ).toBe(3)
    expect(refs.every((ref) => ref!.conditions.hardwareId === 'h100')).toBe(true)
    expect(refs.every((ref) => ref!.rights === 'unconfirmed' && ref!.rawBytesHash === null)).toBe(
      true,
    )
  })
  it('A03/P02/P03 실제154행을 64선택90제외하고 고객 품질·재고·미측정 성공률을 승격하지 않는다', async () => {
    const result = await new ReviewEnterprisePublicObservations(
      new FixedEnterprisePublicObservationReader(),
      { now: () => EVIDENCE_TIME },
    ).execute('inferencex-observed-2026-10-05', {
      model: 'dsv4',
      inputTokens: 8192,
      outputTokens: 1024,
    })
    expect(result.selection).toMatchObject({
      requestRows: 154,
      selectedRows: 64,
      excludedRows: 90,
      customerQualityConfirmed: false,
      providerInventoryConfirmed: false,
    })
    expect(
      new Set([
        ...result.selection.selected.map((row) => row.id),
        ...result.selection.excluded.map((row) => row.id),
      ]).size,
    ).toBe(154)
    expect(result.fixed).toMatchObject({
      syntheticDependency: false,
      rawBytesHash: null,
      rights: 'unconfirmed',
    })
    expect(result.reliability).toMatchObject({ successRate: null, total: 0, status: 'unmeasured' })
    expect(enterpriseBenchmarkReliability(0, 3)).toMatchObject({
      successRate: 0,
      status: 'measured',
    })
  })
  it('P04/P05/EE-MODEL-08 실제 공개 요금을 수동 참고로만 반환하고 고객 품질·공급 가용성 채택을 거부한다', async () => {
    const request = {
      kind: 'gpu_price' as const,
      revisionId: 'gpu-prices-2026-10',
      entryId: 'aws-h100-on-demand',
    }
    const review = new ReviewEnterprisePublicReference(reader)
    const result = await review.execute(request, 'cost_reference')
    expect(result).toMatchObject({
      adoption: 'manual_reference_only',
      publicationAllowed: false,
      reference: { coverage: 'partial', rights: 'unconfirmed' },
    })
    expect(result.reference.missingScope).toContain('지원')
    await expect(review.execute(request, 'customer_quality')).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    await expect(review.execute(request, 'provider_availability')).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
  })
  it('EE-DATA-03 null 원문·측정·발행 시각과 조회/효력일 및 parser를 분리한다', async () => {
    const result = await reader.readFixed({
      kind: 'exchange_rate',
      revisionId: '2026-06-workbook',
      currency: 'KRW',
    })
    expect(result).toMatchObject({
      rawBytesHash: null,
      parserVersion: 'reference-release/2',
      timestamps: {
        retrievedAt: null,
        measuredAt: null,
        publishedAt: null,
        effectiveAt: '2026-09-25',
      },
    })
    expect(result!.normalizedHash).toMatch(/^[a-f0-9]{64}$/)
  })
  it('A10 고정자료 없는 새 후보는 과거 공개 ID와 내용/hash를 바꾸지 않는다', async () => {
    const request = {
      kind: 'gpu_price' as const,
      revisionId: 'gpu-prices-2026-10',
      entryId: 'aws-h100-on-demand',
    }
    const before = await reader.readFixed(request)
    expect(await reader.readFixed({ ...request, revisionId: 'gpu-prices-2099' })).toBeNull()
    expect(await reader.readFixed(request)).toEqual(before)
  })
})

describe('V2 실제 PGlite adapter와 합성 근거', () => {
  let f: Awaited<ReturnType<typeof createV2AcceptanceFixture>>
  beforeEach(async () => {
    f = await createV2AcceptanceFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })
  const read = () =>
    new ReadEnterpriseEvidenceState({
      readUow: f.uow,
      currentAccess: f.currentAccess,
      clock: f.deps.clock,
    }).execute(f.actor, f.scope, f.query)
  async function freeze() {
    const { scenario } = await f.persistLedger()
    const preview = await f.tca.preview(f.request, scenario)
    const record = await f.uow.writeSnapshot((tx) =>
      f.tca.freeze(f.request, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    return { scenario, record }
  }
  it('EE-DATA-03 원문 JSON와 재직렬화 hash를 구분하여 실제 바이트를 보존한다', async () => {
    const raw = new TextEncoder().encode(V2_SYNTHETIC_RAW_JSON)
    const derivedHash = v2Hash(JSON.stringify(JSON.parse(V2_SYNTHETIC_RAW_JSON)))
    expect(v2Hash(raw)).not.toBe(derivedHash)
    const record = await new RecordEnterpriseEvidence(f.deps).execute(
      f.actor,
      f.context,
      {
        sourceRevisionId: f.source.id,
        rightsRevisionId: evidenceRights.id,
        capture: {
          mode: 'stored',
          sourceLocation: f.source.sourceLocation,
          storageLocation: 'native:' + v2Hash(raw),
          bodyStored: true,
          rawBytesHash: v2Hash(raw),
          capturedAt: EVIDENCE_TIME,
          mimeType: 'application/json',
          encoding: 'UTF-8',
          byteLength: raw.byteLength,
        },
        storage: { kind: 'native' },
        fields: { ...f.evidence, syntheticDependency: true },
      },
      raw,
    )
    expect(
      await f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, record.capture.id, EVIDENCE_TIME),
      ),
    ).toEqual(raw)
    expect(record.capture.capture.rawBytesHash).toBe(v2Hash(raw))
  })
  it.each(['public_statistics', 'labor_record', 'user_assumption', 'synthetic_fixture'] as const)(
    'EE-DATA-01 customer 공간 %s의 출처·확보·합성 축을 독립 저장한다',
    async (sourceKind) => {
      const { context, source, rights } = await f.syntheticCustomerSource(sourceKind)
      const raw = new TextEncoder().encode(V2_SYNTHETIC_RAW_JSON)
      const result = await new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        context,
        {
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          capture: {
            mode: 'stored',
            sourceLocation: source.sourceLocation,
            storageLocation: 'native:' + v2Hash(raw),
            bodyStored: true,
            rawBytesHash: v2Hash(raw),
            capturedAt: EVIDENCE_TIME,
            mimeType: 'application/json',
            encoding: 'UTF-8',
            byteLength: raw.byteLength,
          },
          storage: { kind: 'native' },
          fields: {
            ...f.evidence,
            obtainedBy: sourceKind === 'labor_record' ? 'measured' : 'estimated',
            method: '합성 모의 표본',
            population: '합성 문의20,000건',
            measurementBoundary: '합성10월 지원',
            syntheticDependency: true,
          },
        },
        raw,
      )
      expect(result.evidence).toMatchObject({
        context: { dataMode: 'customer' },
        provenance: { sourceKind, syntheticDependency: true },
        obtainedBy: sourceKind === 'labor_record' ? 'measured' : 'estimated',
      })
      expect(
        await f.uow.readSnapshot((tx) => tx.evidence.getEvidence(context, result.evidence.id)),
      ).toEqual(result.evidence)
    },
  )
  it('EE-DATA-03 직접 고정 source/capture/rights/applicability 사슬이 평가와 CSV에 유지된다', async () => {
    const { record } = await freeze()
    expect(record.document.inputManifest.evidenceBindings).toEqual([
      expect.objectContaining({
        ref: f.query.ref,
        source: {
          id: f.source.id,
          hash: f.source.payloadHash,
          schemaVersion: f.source.sourceSchemaVersion,
        },
        captureRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        processingRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        applicability: { id: f.applicability.id, hash: f.applicability.payloadHash },
      }),
    ])
    const csv = await f.tca.exportCsv(f.request, f.scope, {
      runId: record.id,
      expectedFingerprint: record.document.fingerprint,
      projection: 'full',
    })
    expect(csv.content).toContain('5000000')
    expect((await f.tca.read(f.request, f.scope, record.id)).document).toEqual(record.document)
  })
  it.each(['unknown', 'zero', 'not_applicable'] as const)(
    'A05/EE-DATA-08 같은 고정 비용행의 %s를 실제 평가에서 구분한다',
    async (status) => {
      const { boundary, line, ledger, scenario } = await f.persistLedger()
      const binding = await f.uow.readSnapshot((tx) =>
        tx.evidence.readFixedEvidenceBinding(
          f.context,
          f.evidence.id,
          f.applicability.id,
          f.query.targetRevisionId,
        ),
      )
      if (!binding) throw new Error('실제 고정 binding 필요')
      const originalAmount =
        status === 'unknown'
          ? unknownCost('INVOICE_MISSING', ['invoice'])
          : status === 'zero'
            ? calculatedCost(Money.zero('KRW'))
            : notApplicableCost('SCOPE_REVIEWED')
      const changed = { ...line, originalAmount }
      const changedLine = { ...changed, payloadHash: computeTcaRevisionHash(changed) }
      const changedLedger = { ...ledger, lines: [changedLine] }
      const fixedLedger = { ...changedLedger, payloadHash: computeTcaRevisionHash(changedLedger) }
      const input = { ...scenario, tca: { ...scenario.tca, ledgerHash: fixedLedger.payloadHash } }
      const result = await evaluateTca(
        {
          input,
          boundary,
          ledger: fixedLedger,
          evidenceBindings: [{ lineRevisionId: line.id, ref: f.query.ref, binding }],
        },
        f.deps.hasher,
      )
      expect(result.result.rows[0]!.cost.status).toBe(status === 'zero' ? 'calculated' : status)
      if (status === 'zero')
        expect(result.result.rows[0]!.cost).toMatchObject({
          value: { amount: '0', currency: 'KRW' },
        })
      else expect(result.result.rows[0]!.cost).not.toHaveProperty('value')
    },
  )
  it('EE-DATA-04 미확인 권리 수입은 전체 rollback하고 source 정정의 기대 generation 충돌을 보존한다', async () => {
    const rights = await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, store: 'unconfirmed' },
      },
      { revisionId: evidenceRights.id, generation: 1 },
    )
    const before = await f.fixedRows()
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        f.context,
        {
          sourceRevisionId: f.source.id,
          rightsRevisionId: rights.id,
          capture: f.capture.capture,
          storage: f.capture.storage,
          fields: { ...f.evidence, syntheticDependency: true },
        },
        f.evidenceBytes,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await f.fixedRows()).toBe(before)
    const command = new ReviseEnterpriseEvidence(f.deps)
    const input = {
      sourceId: f.source.entityId,
      expected: { revisionId: f.source.id, generation: 1 },
      fields: { ...f.source, publisher: 'V2 합성 정정' },
      correction: {
        expected: { revisionId: f.state.id, generation: 1 },
        reasonCode: 'V2_CORRECTED',
      },
    }
    const corrected = await command.execute(f.actor, f.context, input)
    expect(corrected.source.id).not.toBe(f.source.id)
    await expect(command.execute(f.actor, f.context, input)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect(await f.fixedRows()).toBe(before)
  })
  it.each(['access_restricted', 'withdrawn'] as const)(
    'A10/P06/EE-DATA-12 %s 뒤 과거 평가 ID/내용/hash를 보존하고 신규 채택을 막는다',
    async (state) => {
      const { scenario, record } = await freeze()
      const before = await f.fixedRows()
      await new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        f.context,
        f.source.id,
        { state, reasonCode: 'V2_SOURCE_RESTRICTED' },
        { revisionId: f.state.id, generation: 1 },
      )
      expect(await f.fixedRows()).toBe(before)
      expect((await read()).current.newAdoptionAllowed).toBe(false)
      await expect(f.tca.preview(f.request, scenario)).rejects.toMatchObject({
        code: state === 'withdrawn' ? 'VALIDATION_BLOCKED' : 'EVIDENCE_ACCESS_REVOKED',
      })
      expect(
        await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)),
      ).toMatchObject({ document: record.document })
    },
  )
  it('EE-DATA-12 권리 만료는 원문을 삭제하지 않고 원문 조회와 신규 평가를 제한한다', async () => {
    const { scenario, record } = await freeze()
    await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        validUntil: EVIDENCE_TIME,
      },
      { revisionId: evidenceRights.id, generation: 1 },
    )
    const before = await f.fixedRows()
    await expect(
      f.uow.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.context, f.capture.id, EVIDENCE_TIME),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(f.tca.preview(f.request, scenario)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect((await read()).current.reproduction).toBe('restricted')
    expect(await f.fixedRows()).toBe(before)
    expect(
      await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)),
    ).toMatchObject({ document: record.document })
  })
  it('EE-SYS-10 중단 transaction의 부분 평가 저장은 남지 않고 재시도는 1건만 저장한다', async () => {
    const { scenario } = await f.persistLedger()
    const preview = await f.tca.preview(f.request, scenario)
    await expect(
      f.uow.writeSnapshot(async (tx) => {
        await f.tca.freeze(f.request, { scenario, previewFingerprint: preview.fingerprint }, tx)
        throw new Error('V2 로컬 강제 작업 중단')
      }),
    ).rejects.toThrow('V2 로컬 강제 작업 중단')
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(0)
    await f.uow.writeSnapshot((tx) =>
      f.tca.freeze(f.request, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
  })

  it('EE-DATA-08 질문별 missing·검토한 제외·근거있는0을 실제 DB 조회에서 구분한다', async () => {
    const result = await new RecordEnterpriseEvidence(f.deps).execute(
      f.actor,
      f.context,
      {
        sourceRevisionId: f.source.id,
        rightsRevisionId: evidenceRights.id,
        capture: f.capture.capture,
        storage: f.capture.storage,
        fields: {
          ...f.evidence,
          completeness: 'complete',
          missingScope: null,
          syntheticDependency: true,
        },
      },
      f.evidenceBytes,
    )
    const applicability = fixedEvidenceRevision({
      ...f.applicability,
      id: randomUUID(),
      entityId: randomUUID(),
      evidenceRevisionId: result.evidence.id,
    })
    await f.uow.writeSnapshot((tx) => tx.evidence.insertApplicability(applicability))
    const query = {
      ...f.query,
      ref: {
        ...f.query.ref,
        revisionId: result.evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    }
    const list = new ListEnterpriseRequiredEvidence({
      evidence: new ReadEnterpriseEvidenceState({
        readUow: f.uow,
        currentAccess: f.currentAccess,
        clock: f.deps.clock,
      }),
      currentAccess: f.currentAccess,
    })
    const base = {
      question: '안건에 필요한 근거',
      ownerRole: '자료책임자',
      missingReason: '합성 시험 미확인',
      requiredFields: ['invoice'],
    }
    const rows = await list.execute(f.actor, f.scope, [
      { ...base, key: 'missing', fixed: null, disposition: 'required' },
      { ...base, key: 'reviewed-out', fixed: null, disposition: 'not_applicable' },
      {
        ...base,
        key: 'supported-zero',
        fixed: query,
        disposition: 'required',
        supportedZero: true,
      },
    ])
    expect(rows.map((row) => row.status)).toEqual(['missing', 'not_applicable', 'available'])
    expect(rows.map((row) => row.supportedZero)).toEqual([false, false, true])
    expect(rows[0]!.blockedConclusions).toContain('complete_evaluation')
    expect(rows[2]!.allowedAnalyses).toEqual(['fixed_reference_review'])
    expect(rows.every((row) => !('confidence' in row) && !('score' in row))).toBe(true)
  })
  it('EE-SYS-12 모의 원천상태 장애 중 실제 고정 평가조회와 무관 업무입력은 유지한다', async () => {
    const { record } = await freeze()
    const before = await f.fixedRows()
    const faultReader = new ReadEnterpriseEvidenceState({
      readUow: {
        readSnapshot: (work) =>
          f.uow.readSnapshot((tx) =>
            work({
              ...tx,
              evidence: new Proxy(tx.evidence, {
                get(target, property, receiver) {
                  if (property === 'getSourceControl')
                    return () => {
                      throw new PlatformError('EVIDENCE_UNAVAILABLE')
                    }
                  return Reflect.get(target, property, receiver)
                },
              }),
            }),
          ),
      },
      currentAccess: f.currentAccess,
      clock: f.deps.clock,
    })
    const view = await faultReader.execute(f.actor, f.scope, f.query)
    expect(view.fixed.evidence.id).toBe(f.evidence.id)
    expect(view.current).toMatchObject({
      state: 'unavailable',
      newAdoptionAllowed: false,
      reproduction: 'unavailable',
    })
    const service = await new BusinessServices({
      unitOfWork: f.uow,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ services: true }),
    }).create(f.request, {
      scope: f.scope,
      fields: {
        name: '원천 장애와 무관한 합성 업무',
        purpose: '입력 격리 검증',
        ownerRole: '업무 책임자',
        consumerScope: '합성 시험',
        organizationalUnitId: null,
        effectivePeriod: {
          start: '2026-10-01T00:00:00Z',
          end: '2026-11-01T00:00:00Z',
          timeZone: 'UTC',
        },
      },
    })
    expect(service.revision.name).toBe('원천 장애와 무관한 합성 업무')
    expect((await f.tca.read(f.request, f.scope, record.id)).document).toEqual(record.document)
    expect(await f.fixedRows()).toBe(before)
  })
})

describe('V2 부분 원문과 시연 전환의 합성 계약', () => {
  it('EE-DATA-05 실제 CSV parser는 정상 원량·명시적0·거부행을 분리하고 열 변경을 차단한다', () => {
    const parser = new EnterpriseMeasurementParser()
    const result = parser.parse(
      Buffer.from(
        [
          V2_LABOR_HEADER,
          v2LaborRow('160000', 'baseline'),
          v2LaborRow('154800', 'alternative', 'alternative'),
          v2LaborRow('0', 'explicit-zero'),
          v2LaborRow('=SUM(A1)', 'rejected'),
        ].join('\n'),
      ),
      'labor',
      MEASUREMENT_CSV_VERSION,
    )
    expect(result.records).toHaveLength(3)
    expect(result.errors).toEqual([{ sourceRecordKey: 'row:5', code: 'FORMULA_CELL' }])
    expect(result.records).toContainEqual(
      expect.objectContaining({ value: { status: 'known', quantity: '0', unit: 'person_minute' } }),
    )
    expect(() =>
      parser.parse(
        Buffer.from(V2_LABOR_HEADER.replace('quantity', 'quantityV2')),
        'labor',
        MEASUREMENT_CSV_VERSION,
      ),
    ).toThrow()
    expect(
      parser.parse(Buffer.from(V2_LABOR_HEADER), 'labor', MEASUREMENT_CSV_VERSION).records,
    ).toEqual([])
  })
  it.each(ENTERPRISE_EVIDENCE_FIXTURE_IDS)(
    'EE-DATA-11/EE-FLOW-10 %s 준비 복제는 새 customer ID와 감사 관계만 남긴다',
    (fixtureId) => {
      const fixture = enterpriseEvidenceDemoFixture(fixtureId),
        before = canonicalJson(fixture)
      const clone = new CreateEnterpriseCustomerReview({ next: randomUUID })
      const publicReference = {
        kind: 'gpu_price' as const,
        revisionId: 'gpu-prices-2026-10',
        entryId: 'aws-h100-on-demand',
      }
      const first = clone.prepare(fixtureId, [publicReference]),
        second = clone.prepare(fixtureId, [publicReference])
      expect(new Set([first.id, first.revisionId, second.id, second.revisionId]).size).toBe(4)
      expect(first).toMatchObject({
        dataMode: 'customer',
        status: 'connection_deferred',
        internalValues: {},
        observations: [],
        derivedFrom: { fixtureRevisionId: fixture.fixtureRevisionId, relationship: 'audit_only' },
      })
      expect(
        first.requirements.every((need) => need.status === 'missing' && need.fixed === null),
      ).toBe(true)
      expect(first.publicReferences).toEqual([publicReference])
      expect(canonicalJson(fixture)).toBe(before)
      expect(() => clone.execute()).toThrow()
    },
  )
  it('EE-DATA-11 고객 report는 demo 내부 input을 거부하고 derivedFrom 감사 관계와 public input을 구분한다', () => {
    const scope = { organizationId: evidenceRights.createdBy, dataMode: 'customer' as const }
    const root = {
      scope: 'organization' as const,
      ...scope,
      dataType: 'user_assumption' as const,
      revisionId: randomUUID(),
      applicabilityRevisionId: randomUUID(),
    }
    const demo = { ...root, dataMode: 'demo' as const, revisionId: randomUUID() }
    const publicRef = {
      scope: 'public' as const,
      dataType: 'public_statistics' as const,
      revisionId: 'wage-fixture-v1',
      applicabilityRevisionId: 'wage-applicability-v1',
    }
    const dependency = {
      ref: demo,
      payloadHash: 'c'.repeat(64),
      applicabilityHash: 'd'.repeat(64),
      relationship: 'derived_from' as const,
    }
    const node: EnterpriseLineageNode = {
      ref: root,
      stage: 'report',
      payloadHash: 'a'.repeat(64),
      applicabilityHash: 'b'.repeat(64),
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
      rights: [
        { ...evidenceRights, sourceKind: 'user_assumption', sourceRevisionId: root.revisionId },
      ],
      dependencies: [dependency],
    }
    const result = resolveEnterpriseLineage(scope, root, [node], EVIDENCE_TIME)
    expect(result.auditRelations[0]!.derivedFrom.ref).toEqual(demo)
    expect(result.inputs).toHaveLength(1)
    expect(result.syntheticDependency).toBe(true)
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        root,
        [{ ...node, dependencies: [{ ...dependency, relationship: 'input' }] }],
        EVIDENCE_TIME,
      ),
    ).toThrow()
    const publicNode: EnterpriseLineageNode = {
      ...node,
      ref: publicRef,
      stage: 'source',
      provenance: { sourceKind: 'public_statistics', syntheticDependency: false },
      rights: [
        {
          ...evidenceRights,
          id: randomUUID(),
          entityId: randomUUID(),
          sourceKind: 'public_statistics',
          sourceRevisionId: publicRef.revisionId,
        },
      ],
      dependencies: [],
    }
    expect(
      resolveEnterpriseLineage(
        scope,
        root,
        [
          {
            ...node,
            dependencies: [
              {
                ref: publicRef,
                payloadHash: publicNode.payloadHash,
                applicabilityHash: publicNode.applicabilityHash,
                relationship: 'input',
              },
            ],
          },
          publicNode,
        ],
        EVIDENCE_TIME,
      ).inputs,
    ).toHaveLength(2)
  })
})
