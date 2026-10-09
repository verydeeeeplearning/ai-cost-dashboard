import { enterpriseTestArtifactDirectory } from '../../support/enterprise-test-storage'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { TcaLedgerView } from '@/application/tca/ledger-commands'
import type { ChargeConversionDocument } from '@/domain/tca/unit-charge-line'
import { toTcaRevisionPayload } from '@/infrastructure/persistence/tca-ledger-schema'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import {
  EVIDENCE_TIME,
  evidenceRights,
  fixedEvidenceRevision,
} from '../../support/enterprise-evidence'
import { callRoute, type RouteHandler } from '../../support/http'

const token = { id: 'token', dimension: 'tokens' },
  gb = { id: 'GB', dimension: 'storage' },
  gib = { id: 'GiB', dimension: 'storage' }
const metadata = [
  'id',
  'entityId',
  'organizationId',
  'dataMode',
  'revisionNo',
  'parentRevisionId',
  'schemaVersion',
  'payloadHash',
  'createdAt',
  'createdBy',
]
const omit = (value: object, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)))
const convertedCommandId = randomUUID()
describe('T08 실제 단위 청구 HTTP·정식 migration·strict 원장 소비', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let routes: ReturnType<typeof createEnterpriseTcaLedgerRoutes>,
    tca: ReturnType<typeof createEnterpriseTcaRoutes>
  let body: Record<string, unknown>, direct: TcaLedgerView, converted: TcaLedgerView
  let unitRef: typeof f.query.ref, fxRef: typeof f.query.ref
  let initial: string
  beforeAll(async () => {
    f = await createEnterpriseLineageFixedRecords()
    await f.saveRecords(true)
    initial = (await f.snapshot()).raw
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5578/synthetic_fixture?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 설정')
    const deps = {
      config: parsed.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => new Date(EVIDENCE_TIME),
      log: () => {},
      currentActor: { current: async () => f.actor },
      unitOfWork: f.uow,
      currentAccess: f.currentAccess,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
    routes = createEnterpriseTcaLedgerRoutes(deps)
    tca = createEnterpriseTcaRoutes(deps)
    body = {
      dataMode: 'demo',
      boundary: omit(f.boundary, metadata),
      lines: [],
      unitCharges: [fields()],
    }
    unitRef = await seed({
      format: 'ai-cost-dashboard/charge-conversion',
      version: 1,
      kind: 'unit',
      fromUnit: gb,
      toUnit: gib,
      factor: { numerator: '1000000000', denominator: '1073741824' },
    })
    fxRef = await seed({
      format: 'ai-cost-dashboard/charge-conversion',
      version: 1,
      kind: 'fx',
      fromCurrency: 'USD',
      toCurrency: 'KRW',
      factor: { numerator: '1400', denominator: '1' },
    })
  }, 120000)
  afterAll(async () => {
    if (f && direct && converted) {
      const artifactDirectory = enterpriseTestArtifactDirectory('unit-charge-production')
      await mkdir(artifactDirectory, { recursive: true })
      const rows = await f.database.client.query(
        'select id,schema_version,payload::text,payload_hash,original_amount,original_currency from tca_cost_line_revisions where id=any($1::uuid[])',
        [[direct.revision.lines[0]!.id, converted.revision.lines[0]!.id]],
      )
      await writeFile(
        artifactDirectory + '/record.json',
        JSON.stringify(
          {
            dataDir: f.dataDir,
            kind: 'actual isolated memory PGlite + production HTTP factory; synthetic source/actor; no customer integration',
            direct,
            converted,
            stored: rows.rows,
            oldTcaJsonUnchanged: (await f.snapshot()).raw === initial,
          },
          null,
          2,
        ) + '\n',
      )
    }
    await f?.database.close()
  })
  function fields() {
    return {
      ...omit(f.line, [
        ...metadata,
        'boundaryRevisionId',
        'economicEventId',
        'origin',
        'provenance',
        'evidenceLevel',
        'includedInLineId',
        'originalAmount',
        'quantity',
        'rate',
        'rateUnitQuantity',
        'fx',
      ]),
      includedInLineKey: null,
      charge: {
        quantity: { value: '2000000', unit: token },
        rate: {
          price: { amount: '1200', currency: 'KRW' },
          per: { quantity: '1000000', unit: token },
        },
        currency: 'KRW',
        unitConversion: null,
        fxConversion: null,
      },
    }
  }
  async function seed(doc: ChargeConversionDocument) {
    const bytes = new TextEncoder().encode(canonicalJson(doc)),
      hash = createHash('sha256').update(bytes).digest('hex')
    const source = fixedEvidenceRevision({
      ...f.source,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceLocation: 'upload:synthetic-charge-conversion',
      sourceSchemaVersion: 'charge-conversion/1',
    })
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
    })
    const state = fixedEvidenceRevision({
      ...f.state,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
    })
    const capture = fixedEvidenceRevision({
      ...f.capture,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: {
        mode: 'stored' as const,
        bodyStored: true as const,
        capturedAt: EVIDENCE_TIME,
        sourceLocation: source.sourceLocation,
        storageLocation: 'native:' + hash,
        rawBytesHash: hash,
        mimeType: 'application/json',
        encoding: 'UTF-8',
        byteLength: bytes.length,
      },
    })
    const evidence = fixedEvidenceRevision({
      ...f.evidence,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
      captureRevisionId: capture.id,
      rightsRevisionId: rights.id,
    })
    const applicability = fixedEvidenceRevision({
      ...f.applicability,
      id: randomUUID(),
      entityId: randomUUID(),
      evidenceRevisionId: evidence.id,
    })
    await f.uow.writeSnapshot(async (tx) => {
      await tx.evidence.insertSource({
        context: source.context,
        id: source.entityId,
        currentRevisionId: null,
        generation: 0,
        createdBy: source.createdBy,
        createdAt: source.createdAt,
        updatedAt: source.createdAt,
      })
      await tx.evidence.saveSourceRevision(source.context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.evidence.saveRightsRevision(source.context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.evidence.saveSourceState(source.context, {
        revision: state,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.evidence.insertCapture(capture, bytes)
      await tx.evidence.insertEvidence(evidence)
      await tx.evidence.insertApplicability(applicability)
    })
    return { ...f.query.ref, revisionId: evidence.id, applicabilityRevisionId: applicability.id }
  }
  const count = async (table: string) =>
    (await f.database.client.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0]!
      .n
  function call(
    handler: RouteHandler,
    value?: unknown,
    key = randomUUID(),
    suffix = '',
    params: Record<string, string> = {},
  ) {
    const endpoint =
      handler === tca.tcaFreeze
        ? 'tca-evaluations'
        : handler === tca.tcaPreview
          ? 'tca-evaluations/preview'
          : 'tca-ledgers'
    const url = `http://localhost:3000/api/organizations/${f.scope.organizationId}/enterprise/${endpoint}${suffix}`
    return callRoute(
      handler,
      new Request(
        url,
        value === undefined
          ? undefined
          : {
              method: 'POST',
              headers: {
                Origin: 'http://localhost:3000',
                Authorization: 'Bearer synthetic-fixture',
                'Content-Type': 'application/json',
                'Idempotency-Key': key,
              },
              body: JSON.stringify(value),
            },
      ),
      { organizationId: f.scope.organizationId, ...params },
    )
  }
  it('서버가 2400원을 계산하여 v2로 저장하고 같은 명령·고정 GET·TC 평가를 복원한다', async () => {
    const key = randomUUID(),
      created = await call(routes.tcaLedgerCreate, body, key)
    expect(created.status).toBe(201)
    direct = created.body as TcaLedgerView
    expect(direct.revision.lines[0]).toMatchObject({
      schemaVersion: 2,
      originalAmount: { status: 'calculated', value: { amount: '2400', currency: 'KRW' } },
      unitCharge: { calculation: { exactAmount: { numerator: '2400', denominator: '1' } } },
    })
    expect((await call(routes.tcaLedgerCreate, body, key)).body).toEqual(created.body)
    expect(
      (
        await call(
          routes.tcaLedgerRead,
          undefined,
          undefined,
          `/${direct.ledgerId}?dataMode=demo`,
          { ledgerId: direct.ledgerId },
        )
      ).body,
    ).toEqual(direct)
    const scenario = {
      ...(await f.prepareCandidate()).document.scenario,
      tca: {
        ...(await f.prepareCandidate()).document.scenario.tca,
        boundaryRevisionId: direct.boundary.id,
        boundaryHash: direct.boundary.payloadHash,
        ledgerRevisionId: direct.revision.id,
        ledgerHash: direct.revision.payloadHash,
      },
    }
    const preview = await call(tca.tcaPreview, { scenario })
    expect(preview.status).toBe(200)
    const evaluated = await call(
      tca.tcaFreeze,
      { scenario, previewFingerprint: (preview.body as { fingerprint: string }).fingerprint },
      randomUUID(),
    )
    expect(evaluated.status).toBe(201)
    expect(evaluated.body).toMatchObject({
      document: {
        result: { total: { status: 'calculated', value: { amount: '2400', currency: 'KRW' } } },
      },
    })
    expect((await f.snapshot()).raw).toBe(initial)
  }, 120000)
  it('실제 고정 native 변환 2개로 GB→GiB 및 USD→KRW를 한 번 반올림한다', async () => {
    const value = {
      ...fields(),
      charge: {
        quantity: { value: '1', unit: gb },
        rate: { price: { amount: '20', currency: 'USD' }, per: { quantity: '1', unit: gib } },
        currency: 'KRW',
        unitConversion: unitRef,
        fxConversion: fxRef,
      },
    }
    const result = await call(
      routes.tcaLedgerCreate,
      { ...body, unitCharges: [value] },
      convertedCommandId,
    )
    expect(result.status).toBe(201)
    converted = result.body as TcaLedgerView
    expect(converted.revision.lines[0]).toMatchObject({
      originalAmount: {
        status: 'calculated',
        value: { amount: '26077.032089233398', currency: 'KRW' },
      },
      unitCharge: {
        conversionFacts: [{ evidence: unitRef }, { evidence: fxRef }],
        calculation: { rounding: { scale: 12, mode: 'half_even' } },
      },
    })
    const fixed = await f.uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, converted.revision.id),
    )
    expect(fixed!.lines[0]!.unitCharge!.calculation.cost.status).toBe('calculated')
  }, 120000)
  it('단위·FX·분모 미확인은 사유로 저장하고 client 금액·핀 주입과 다른 모드 근거를 거부한다', async () => {
    const invalid = {
      ...fields(),
      charge: { ...fields().charge, quantity: { value: '1', unit: gb } },
    }
    const saved = await call(routes.tcaLedgerCreate, { ...body, unitCharges: [invalid] })
    expect(saved.status).toBe(201)
    expect((saved.body as TcaLedgerView).revision.lines[0]!.originalAmount).toMatchObject({
      status: 'unknown',
      reasonCode: 'CHARGE_DIMENSION_MISMATCH',
    })
    expect(
      (
        await call(routes.tcaLedgerCreate, {
          ...body,
          unitCharges: [
            {
              ...fields(),
              originalAmount: { status: 'calculated', value: { amount: '1', currency: 'KRW' } },
            },
          ],
        })
      ).status,
    ).toBe(400)
    const wrong = {
      ...fields(),
      charge: { ...fields().charge, unitConversion: { ...unitRef, dataMode: 'customer' } },
    }
    expect((await call(routes.tcaLedgerCreate, { ...body, unitCharges: [wrong] })).status).toBe(404)
    const before = await count('tca_ledgers')
    const nonJson = { ...fields(), charge: { ...fields().charge, unitConversion: f.query.ref } }
    expect((await call(routes.tcaLedgerCreate, { ...body, unitCharges: [nonJson] })).status).toBe(
      422,
    )
    expect(await count('tca_ledgers')).toBe(before)
  }, 120000)
  it('raw SQL의 자기일치 금액 위조도 실제 trigger가 거부하고 암호화 backup은 strict 복원한다', async () => {
    const stored = await f.uow.readSnapshot((tx) =>
      tx.costLedgers.getCostLineRevision(f.scope, direct.revision.lines[0]!.id),
    )
    const raw = toTcaRevisionPayload(stored!) as {
      id: string
      entityId: string
      payloadHash: string
      originalAmount: { value: { amount: string } }
      unitCharge: {
        calculation: { cost: { value: { amount: string } }; exactAmount: { numerator: string } }
      }
    }
    raw.id = randomUUID()
    raw.entityId = randomUUID()
    raw.originalAmount.value.amount = '2401'
    raw.unitCharge.calculation.cost.value.amount = '2401'
    raw.unitCharge.calculation.exactAmount.numerator = '2401'
    const unsigned = { ...raw }
    delete (unsigned as Partial<typeof raw>).payloadHash
    raw.payloadHash = createHash('sha256').update(canonicalJson(unsigned)).digest('hex')
    await expect(
      f.database.client.query(
        `insert into tca_cost_line_revisions select ($1::jsonb->>'id')::uuid,organization_id,data_mode,($1::jsonb->>'entityId')::uuid,revision_no,parent_revision_id,schema_version,$1::jsonb->>'payloadHash',$1::jsonb,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,'2401',original_currency,projection_id,projection_row_key from tca_cost_line_revisions where id=$2`,
        [JSON.stringify(raw), direct.revision.lines[0]!.id],
      ),
    ).rejects.toMatchObject({
      code: '23514',
      message: expect.stringContaining('server exact charge'),
    })
    const archive = await createPgliteBackup(f.database.client, 'T08 synthetic backup passphrase')
    expect(await restoreBackup(archive, 'T08 synthetic backup passphrase')).toEqual(
      decryptBackup(archive, 'T08 synthetic backup passphrase').snapshot,
    )
    expect(
      await f.uow.readSnapshot((tx) =>
        tx.costLedgers.getCostLineRevision(f.scope, direct.revision.lines[0]!.id),
      ),
    ).not.toBeNull()
    expect((await f.snapshot()).raw).toBe(initial)
  }, 120000)
  it('현재 process 회수 후 과거 고정 조회는 보존하고 신규 계산·멱등 재사용은 차단한다', async () => {
    const binding = await f.uow.readSnapshot((tx) =>
      tx.evidence.readFixedEvidenceBinding(
        f.context,
        unitRef.revisionId,
        unitRef.applicabilityRevisionId,
        f.boundary.target.type === 'service' ? f.boundary.target.serviceRevisionId : '',
      ),
    )
    if (!binding) throw new Error('고정 변환 binding')
    const revoked = fixedEvidenceRevision({
      ...binding.rights,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: binding.rights.id,
      permissions: { ...binding.rights.permissions, process: 'denied' as const },
    })
    await f.uow.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(f.context, {
        revision: revoked,
        expectedRevisionId: binding.rights.id,
        expectedGeneration: 1,
      }),
    )
    const stored = await f.uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, converted.revision.id),
    )
    expect(stored!.payloadHash).toBe(converted.revision.payloadHash)
    const read = await call(
      routes.tcaLedgerRead,
      undefined,
      undefined,
      `/${converted.ledgerId}?dataMode=demo`,
      { ledgerId: converted.ledgerId },
    )
    expect(read.status).toBe(200)
    const before = await count('tca_ledgers')
    const value = {
      ...fields(),
      charge: {
        quantity: { value: '1', unit: gb },
        rate: { price: { amount: '20', currency: 'USD' }, per: { quantity: '1', unit: gib } },
        currency: 'KRW',
        unitConversion: unitRef,
        fxConversion: fxRef,
      },
    }
    const blocked = await call(routes.tcaLedgerCreate, { ...body, unitCharges: [value] })
    expect([403, 422]).toContain(blocked.status)
    const replay = await call(
      routes.tcaLedgerCreate,
      { ...body, unitCharges: [value] },
      convertedCommandId,
    )
    expect([403, 422]).toContain(replay.status)
    expect(await count('tca_ledgers')).toBe(before)
  }, 120000)
})
