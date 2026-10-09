import { DrizzleCostLedgerStore } from '@/infrastructure/db/repositories/tca-ledger-store'
import { notApplicableCost } from '@/domain/value-objects/cost-value'
import { projectBillingLedgerLine } from '@/domain/enterprise/billing-ledger-materialization'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createBillingProductionFixture } from '../../support/billing-production'
import {
  createBillingProductionRoutes,
  type BillingProductionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-billing-scope-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleBillingLedgerMaterializationRepository } from '@/infrastructure/db/repositories/billing-ledger-materialization-repository'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { syntheticScenario } from '../../support/application'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { billingMaterializationHash } from '@/infrastructure/persistence/billing-ledger-materialization-schema'
import { billingDocumentHash } from '@/infrastructure/persistence/billing-scope-mapping-schema'
import {
  costLineRevisionSchema,
  computeTcaRevisionHash,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { PlatformError } from '@/application/platform/platform-errors'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import type { BillingLedgerMaterialization } from '@/domain/enterprise/billing-ledger-materialization'
import { readFileSync } from 'node:fs'

describe('확정 청구에서 고정 native TC 원장을 생성한다', () => {
  let f: Awaited<ReturnType<typeof createBillingProductionFixture>>
  beforeEach(async () => {
    f = await createBillingProductionFixture()
  }, 180000)
  afterEach(async () => {
    await f?.database.close()
  })
  function routes(extra: Partial<BillingProductionApiDependencies> = {}) {
    return createBillingProductionRoutes({
      ...f.deps,
      capabilities: enterpriseCapabilities({ billing_scope: true, tca: true }),
      currentActor: { current: async () => f.context.actor },
      config: {
        database: {
          url: 'postgresql://fixture.invalid/local',
          host: 'fixture.invalid',
          unpooledUrl: null,
          poolMax: 1,
        },
        auth: {
          publishableKey: 'pk_test_fixture',
          secretKey: 'sk_test_fixture',
          webhookSigningSecret: null,
        },
        required: [],
        platformAdminEmails: [],
      },
      requestNow: () => f.context.now,
      requestId: randomUUID,
      now: () => 0,
      log: () => {},
      idempotency: {
        unitOfWork: f.deps.unitOfWork,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
      ...extra,
    })
  }
  async function prepare(
    eventKey?: string,
    fixtureId: 'B-CASH-BASE' | 'B-CASH-CORRECTED' = 'B-CASH-CORRECTED',
  ) {
    const preview = await f.commands.preview(f.context, f.scope.organizationId, fixtureId)
    const mapping = await f.commands.save(f.context, f.scope.organizationId, {
      ...f.fields([preview.admission.id]),
      ...(eventKey
        ? {
            rowRules: f
              .fields([preview.admission.id])
              .rowRules.map((r) => ({ ...r, economicEventId: eventKey })),
          }
        : {}),
    })
    if (preview.import.status === 'previewed')
      await f.confirmation.execute(f.context, preview.import.id, {
        fileHash: preview.import.fileHash,
        expectedCurrentImportIds: [],
      })
    const api = routes(),
      context = {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          mappingId: mapping.mappingId,
        }),
      }
    const read = await api.comparison(
      new Request(
        'http://localhost/api/organizations/' +
          f.scope.organizationId +
          '/enterprise/billing-scope-comparisons?dataMode=demo&mappingRevisionId=' +
          mapping.revision.id +
          '&join=cost_only',
      ),
      context,
    )
    expect(read.status).toBe(200)
    const comparison = await read.json()
    const input = {
      dataMode: 'demo' as const,
      mappingRevisionId: mapping.revision.id,
      mappingHash: mapping.revision.payloadHash,
      admissions: [{ id: preview.admission.id, payloadHash: preview.admission.payloadHash }],
      join: 'cost_only' as const,
      expectedFingerprint: comparison.dataFingerprint as string,
      ledgerId: null as string | null,
      expectedRevisionId: null as string | null,
      expectedGeneration: 0,
    }
    const post = (
      body: unknown = input,
      key = randomUUID(),
      handler = api.billingLedgerMaterialize,
    ) =>
      handler(
        new Request(
          'http://localhost/api/organizations/' +
            f.scope.organizationId +
            '/enterprise/billing-scope-mappings/' +
            mapping.mappingId +
            '/ledger-materializations',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: 'Bearer synthetic-local-fixture',
              origin: 'http://localhost',
              'Idempotency-Key': key,
            },
            body: JSON.stringify(body),
          },
        ),
        context,
      )
    return { preview, mapping, api, input, post }
  }
  const state = async () => ({
    ledgers: (await f.database.client.query('select id from tca_ledgers order by id')).rows,
    revisions: (await f.database.client.query('select id from tca_ledger_revisions order by id'))
      .rows,
    lines: (await f.database.client.query('select id from tca_cost_line_revisions order by id'))
      .rows,
    proofs: (
      await f.database.client.query('select id from billing_ledger_materializations order by id')
    ).rows,
    audit: (await f.database.client.query('select id from audit_events order by id')).rows,
  })
  async function saved(p: Awaited<ReturnType<typeof prepare>>) {
    const response = await p.post(),
      body = await response.json()
    expect(response.status, JSON.stringify(body)).toBe(201)
    return body
  }
  it('고정 계획 사건 UUID를 명시한 청구는 v2 근거와 동일 경제 사건으로 저장한다', async () => {
    const p = await prepare(f.line.economicEventId),
      view = await saved(p)
    expect(view.materialization.version).toBe(2)
    expect(view.revision.lines[0].economicEventId).toBe(f.line.economicEventId)
    expect(view.materialization.binding.rows[0].economicEventIdentity).toMatchObject({
      policyVersion: 'mapped-economic-event/1',
      kind: 'fixed_cost_line',
      declaredEvent: f.line.economicEventId,
      references: [{ id: f.line.id, payloadHash: f.line.payloadHash }],
    })
    const restored = await new DrizzleBillingLedgerMaterializationRepository(
      f.database.db,
    ).getByLedgerRevision(f.scope, view.revision.id)
    expect(restored).toEqual(view.materialization)
  })
  it('같은 선언 사건의 별도 매핑·원장도 새 UUID로 중복 표현을 숨기지 않는다', async () => {
    const first = await prepare(),
      a = await saved(first)
    const second = await prepare(),
      b = await saved(second)
    expect(a.materialization.version).toBe(2)
    expect(b.materialization.id).not.toBe(a.materialization.id)
    expect(b.materialization.binding.mapping.id).not.toBe(a.materialization.binding.mapping.id)
    expect(b.revision.lines[0].economicEventId).toBe(a.revision.lines[0].economicEventId)
  })
  it('확정 사건의 계획+청구 별도 합산과 다른 매핑의 같은 사건 이중 채택을 쓰기 전 거부한다', async () => {
    const p = await prepare(f.line.economicEventId),
      view = await saved(p),
      before = await state()
    const repo = new DrizzleCostLedgerRepository(f.database.db, true)
    const mixed = { ...view.revision, lines: [f.line, ...view.revision.lines] }
    await expect(repo.validateEconomicEvents(mixed)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'DUPLICATE_ECONOMIC_EVENT',
    })
    await expect(
      f.deps.unitOfWork.run((tx) =>
        tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: mixed,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await state()).toEqual(before)
    const second = await saved(await prepare(f.line.economicEventId))
    await expect(
      repo.validateEconomicEvents({
        ...view.revision,
        lines: [view.revision.lines[0], second.revision.lines[0]],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(view.revision.lines[0].originalAmount.value.amount).toBe('30')
    expect(
      f.line.originalAmount.status === 'calculated' &&
        f.line.originalAmount.value.amount.toString(),
    ).toBe('25')
  })
  it('포함 GPU 설명은 부모와 같은 사건으로 한 번만 반영하고 별도 합산은 거부한다', async () => {
    const p = await prepare(f.line.economicEventId),
      view = await saved(p)
    const parent = (await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.costLedgers.getCostLineRevision(f.scope, view.revision.lines[0].id),
    ))!
    const child = {
      ...parent,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceLineKey: 'included-gpu-description',
      inclusion: 'included_in_other' as const,
      originalAmount: notApplicableCost('INCLUDED_IN_OTHER'),
      includedInLineId: parent.entityId,
    }
    const ledger = { ...view.revision, lines: [parent, child] }
    const selected = evaluateCostLedger(view.boundary, ledger)
    // Independent oracle: one invoice contributes 30 USD; included explanation contributes nothing.
    // Other unfilled TCA categories remain unknown, so the native partial sum is 30, never 55.
    expect(JSON.parse(JSON.stringify(selected)).total).toMatchObject({
      status: 'unknown',
      reasonCode: 'LEDGER_INPUTS_MISSING',
      knownPartial: { amount: '30', currency: 'USD' },
    })
    expect(selected.rows.filter((r) => r.includedInTotal).map((r) => r.lineRevisionId)).toEqual([
      parent.id,
    ])
    expect(() =>
      evaluateCostLedger(view.boundary, {
        ...ledger,
        lines: [parent, { ...child, inclusion: 'separate', includedInLineId: null }],
      }),
    ).toThrow()
    expect(() =>
      evaluateCostLedger(view.boundary, {
        ...ledger,
        lines: [parent, { ...child, economicEventId: randomUUID() }],
      }),
    ).toThrow()
    expect(parent.economicEventId).toBe(f.line.economicEventId)

    const childValue = {
      ...child,
      origin: 'manual_assumption' as const,
      tags: [],
      evidence: [],
      assumptions: ['합성 포함 GPU 설명: 금액을 별도 합산하지 않는다.'],
    }
    const fixedChild = { ...childValue, payloadHash: computeTcaRevisionHash(childValue) }
    const unsigned = {
      ...ledger,
      id: randomUUID(),
      entityId: randomUUID(),
      lines: [parent, fixedChild],
    }
    const fixedLedger = { ...unsigned, payloadHash: computeTcaRevisionHash(unsigned) }
    const common = new DrizzleEnterpriseUnitOfWork(f.database.db)
    await common.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...f.scope,
        id: fixedLedger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: fixedLedger.createdAt,
        updatedAt: fixedLedger.createdAt,
        createdBy: fixedLedger.createdBy,
      })
      await tx.costLedgers.insertCostLineRevision(fixedChild)
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: fixedLedger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const restored = await common.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, fixedLedger.id),
    )
    expect(restored).toEqual(fixedLedger)
    const commands = new TcaEvaluations({
      unitOfWork: common,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
    })
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: view.boundary.id,
        boundaryHash: view.boundary.payloadHash,
        ledgerRevisionId: fixedLedger.id,
        ledgerHash: fixedLedger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    const preview = await commands.preview(f.context, scenario)
    const run = await common.writeSnapshot((tx) =>
      commands.freeze(f.context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    expect(run.document.result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'LEDGER_INPUTS_MISSING',
      knownPartial: { amount: '30', currency: 'USD' },
    })
    expect((await commands.read(f.context, f.scope, run.id)).document).toEqual(run.document)
  })
  it('자기일치 해시로 사건 UUID·고정 참조를 위조해도 strict repo와 정식 SQL이 거부한다', async () => {
    const p = await prepare(f.line.economicEventId),
      view = await saved(p),
      proof = view.materialization as BillingLedgerMaterialization
    const before = await state()
    const forgedRows = [
      proof.binding.rows.map((r) => ({ ...r, economicEventId: randomUUID() })),
      proof.binding.rows.map((r) => ({
        ...r,
        economicEventIdentity: {
          ...r.economicEventIdentity!,
          references: [{ id: randomUUID(), payloadHash: f.line.payloadHash }],
        },
      })),
    ]
    for (const rows of forgedRows) {
      const binding = { ...proof.binding, rows },
        unsigned = { ...proof, binding, bindingHash: billingDocumentHash(binding) }
      const forged = { ...unsigned, payloadHash: billingMaterializationHash(unsigned) }
      await expect(
        f.deps.unitOfWork.run((tx) => tx.billingLedgerMaterializations.insert(forged)),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(
        f.database.client.query(
          `insert into billing_ledger_materializations(id,organization_id,data_mode,ledger_id,ledger_revision_id,boundary_revision_id,mapping_revision_id,generation,binding_hash,payload_hash,payload,created_at,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)`,
          [
            forged.id,
            forged.organizationId,
            forged.dataMode,
            forged.ledgerId,
            forged.ledgerRevisionId,
            forged.boundaryRevisionId,
            forged.binding.mapping.id,
            forged.generation,
            forged.bindingHash,
            forged.payloadHash,
            JSON.stringify(forged),
            forged.createdAt,
            forged.createdBy,
          ],
        ),
      ).rejects.toMatchObject({
        code: '23514',
        message: 'canonical fixed billing economic event required',
      })
    }
    expect(await state()).toEqual(before)
  })
  it('원문 재입력은 같은 import와 admission이며 정정은 같은 사건 ID를 보존한다', async () => {
    const p = await prepare(),
      first = await saved(p),
      before = await state()
    const repeated = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-CORRECTED')
    expect(repeated.import.id).toBe(p.preview.import.id)
    expect(repeated.admission.id).toBe(p.preview.admission.id)
    expect(await state()).toEqual(before)
    const replacement = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-BASE')
    await f.confirmation.execute(f.context, replacement.import.id, {
      fileHash: replacement.import.fileHash,
      expectedCurrentImportIds: [p.preview.import.id],
      replace: true,
    })
    const next = await saved(await prepare(undefined, 'B-CASH-BASE'))
    expect(next.revision.lines[0].economicEventId).toBe(first.revision.lines[0].economicEventId)
    expect(
      await new DrizzleBillingLedgerMaterializationRepository(f.database.db).getByLedgerRevision(
        f.scope,
        first.revision.id,
      ),
    ).toEqual(first.materialization)
  })
  it('불변 v1 proof와 과거 UUID는 복원하고 새 채택에서만 고정 계획 사건의 중복을 검사한다', async () => {
    const p = await prepare(f.line.economicEventId),
      view = await saved(p)
    const v2 = view.materialization as BillingLedgerMaterialization
    const binding = {
      ...v2.binding,
      rows: v2.binding.rows.map(({ economicEventIdentity: _identity, ...r }) => {
        void _identity
        return { ...r, economicEventId: randomUUID() }
      }),
    }
    const bindingHash = billingDocumentHash(binding),
      proofId = randomUUID(),
      ledgerId = randomUUID()
    const unsignedLine = projectBillingLedgerLine(
      binding,
      0,
      proofId,
      bindingHash,
      { ...f.line, id: randomUUID(), entityId: randomUUID() },
      view.boundary.id,
    )
    const line = { ...unsignedLine, payloadHash: computeTcaRevisionHash(unsignedLine) }
    const unsignedLedger = {
      ...f.ledger,
      id: randomUUID(),
      entityId: ledgerId,
      boundaryRevisionId: view.boundary.id,
      lines: [line],
    }
    const ledger = { ...unsignedLedger, payloadHash: computeTcaRevisionHash(unsignedLedger) }
    const unsignedProof: BillingLedgerMaterialization = {
      ...v2,
      id: proofId,
      version: 1,
      ledgerId,
      ledgerRevisionId: ledger.id,
      bindingHash,
      binding,
      lines: [
        {
          recordId: binding.rows[0]!.recordId,
          costLineRevisionId: line.id,
          payloadHash: line.payloadHash,
        },
      ],
    }
    const proof = { ...unsignedProof, payloadHash: billingMaterializationHash(unsignedProof) }
    await f.deps.unitOfWork.run(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...f.scope,
        id: ledgerId,
        currentRevisionId: null,
        generation: 0,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
        createdBy: ledger.createdBy,
      })
      await tx.billingLedgerMaterializations.insert(proof)
      await tx.costLedgers.insertCostLineRevision(line)
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const raw = (
      await f.database.client.query(
        'select payload::text from billing_ledger_materializations where id=$1',
        [proof.id],
      )
    ).rows
    const repo = new DrizzleCostLedgerRepository(f.database.db, true)
    expect(await repo.getLedgerRevision(f.scope, ledger.id)).toEqual(ledger)
    await expect(
      repo.validateEconomicEvents({ ...ledger, lines: [line, f.line] }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (
        await f.database.client.query(
          'select payload::text from billing_ledger_materializations where id=$1',
          [proof.id],
        )
      ).rows,
    ).toEqual(raw)
    expect(
      (
        await new DrizzleBillingLedgerMaterializationRepository(f.database.db).getByLedgerRevision(
          f.scope,
          ledger.id,
        )
      )?.version,
    ).toBe(1)
    // Bypass the application guard through the store: formal SQL still resolves the legacy alias.
    const before = await state()
    await expect(
      f.database.db.transaction(async (db) => {
        const store = new DrizzleCostLedgerStore(db, true)
        const estimateInput = {
          ...f.line,
          id: randomUUID(),
          entityId: randomUUID(),
          boundaryRevisionId: view.boundary.id,
        }
        const estimate = { ...estimateInput, payloadHash: computeTcaRevisionHash(estimateInput) }
        const mixedInput = {
          ...ledger,
          id: randomUUID(),
          entityId: randomUUID(),
          lines: [line, estimate],
        }
        const mixed = { ...mixedInput, payloadHash: computeTcaRevisionHash(mixedInput) }
        await store.insertLedger({
          ...f.scope,
          id: mixed.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: mixed.createdAt,
          updatedAt: mixed.createdAt,
          createdBy: mixed.createdBy,
        })
        await store.insertCostLineRevision(estimate)
        await store.saveLedgerRevision(f.scope, {
          revision: mixed,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
      }),
    ).rejects.toMatchObject({
      cause: { code: '23514', message: 'duplicate adopted billing economic event' },
    })
    expect(await state()).toEqual(before)
    const archive = await createPgliteBackup(f.database.client, 'synthetic-event-v1-v2-passphrase')
    expect(
      (await restoreBackup(archive, 'synthetic-event-v1-v2-passphrase')).tables.some(
        (t) => t.name === 'billing_ledger_materializations',
      ),
    ).toBe(true)
  }, 60000)
  async function revoke(
    p: Awaited<ReturnType<typeof prepare>>,
    read: 'allowed' | 'denied',
    process: 'allowed' | 'denied',
  ) {
    const context = { ...f.scope, scope: 'organization' as const }
    const rights = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getRightsRevision(context, p.preview.admission.rights.id),
    )
    if (!rights) throw Error('rights fixture')
    return new ReviewEnterpriseSourceRights({
      uow: f.deps.unitOfWork,
      clock: f.deps.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }).execute(
      f.context.actor,
      context,
      p.preview.admission.source.id,
      { ...rights, permissions: { ...rights.permissions, read, process } },
      { revisionId: rights.id, generation: rights.revisionNo },
    )
  }
  it('30USD 원천을 저장하고 Input7/Result3 고정 실행과 서버 CSV에 연결한다', async () => {
    const p = await prepare(),
      view = await saved(p)
    expect(view.revision.lines).toHaveLength(1)
    expect(view.revision.lines[0]).toMatchObject({
      origin: 'organization_record',
      provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      cashDate: null,
      originalAmount: { status: 'calculated', value: { amount: '30', currency: 'USD' } },
    })
    expect(view.materialization.binding.mapping.id).toBe(p.mapping.revision.id)
    expect(view.materialization.binding.admissions[0].parser).toEqual(p.preview.admission.parser)
    expect(view.materialization.binding.rows[0].sourceHash).toBe(p.preview.admission.rawBytesHash)
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(f.scope, f.ledger.id),
      ),
    ).toEqual(f.ledger)
    const common = new DrizzleEnterpriseUnitOfWork(f.database.db),
      commands = new TcaEvaluations({
        unitOfWork: common,
        currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
        hasher: f.deps.hasher,
        ids: f.deps.ids,
        capabilities: enterpriseCapabilities({ tca: true }),
      })
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: view.boundary.id,
        boundaryHash: view.boundary.payloadHash,
        ledgerRevisionId: view.revision.id,
        ledgerHash: view.revision.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    const preview = await commands.preview(f.context, scenario)
    const record = await common.writeSnapshot((tx) =>
      commands.freeze(f.context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
    expect(record.document.inputManifest.costLineRevisions[0]?.hash).toBe(
      view.revision.lines[0].payloadHash,
    )
    expect(record.document.inputManifest.evidenceBindings[0]?.capture.rawBytesHash).toBe(
      p.preview.admission.rawBytesHash,
    )
    expect(record.document.result.rows[0]?.cost).toMatchObject({
      status: 'calculated',
      value: { amount: '30', currency: 'USD' },
    })
    expect(record.document.result.syntheticDependency).toBe(true)
    expect(record.document.result.outcome.status).toBe('unknown')
    expect((await commands.read(f.context, f.scope, record.id)).document).toEqual(record.document)
    const csv = await commands.exportCsv(f.context, f.scope, {
      runId: record.id,
      expectedFingerprint: record.document.fingerprint,
      projection: 'full',
    })
    expect(JSON.stringify(csv)).toContain('period_cost')
    expect(JSON.stringify(csv)).toContain('30')
    const response = await p.api.billingLedgerRead(
      new Request('http://localhost/api?dataMode=demo'),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          ledgerRevisionId: view.revision.id,
        }),
      },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(view)
  })
  it('같은 명령 재시도는 원장과 감사1건을 유지하고 같은 key의 본문 변경을 거부한다', async () => {
    const p = await prepare(),
      key = randomUUID(),
      first = await p.post(p.input, key),
      view = await first.json(),
      before = await state()
    expect(first.status, JSON.stringify(view)).toBe(201)
    const replay = await p.post(p.input, key)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(view)
    expect(await state()).toEqual(before)
    expect((await p.post({ ...p.input, join: 'cost_outcome_value' }, key)).status).toBe(409)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.cost_ledger_revised'",
        )
      ).rows,
    ).toHaveLength(1)
  })
  it('청구 head 교체 뒤 과거 원장을 복원하며 오래된 fingerprint로 신규 저장하지 않는다', async () => {
    const p = await prepare(),
      view = await saved(p),
      replacement = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-BASE')
    await f.confirmation.execute(f.context, replacement.import.id, {
      fileHash: replacement.import.fileHash,
      expectedCurrentImportIds: [p.preview.import.id],
      replace: true,
    })
    const before = await state()
    expect((await p.post()).status).toBe(409)
    expect(await state()).toEqual(before)
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
    )
    expect(fixed).toEqual(view.materialization)
  })
  it('최초 생성 감사 실패는 identity·행·proof·감사를 같은 tx에서 rollback한다', async () => {
    const p = await prepare(),
      before = await state(),
      base = f.deps.unitOfWork
    const failed = {
      readSnapshot: base.readSnapshot.bind(base),
      revalidateReadAccess: base.revalidateReadAccess.bind(base),
      run: <T>(work: Parameters<typeof base.run<T>>[0]) =>
        base.run((tx) =>
          work({
            ...tx,
            audit: {
              list: tx.audit.list.bind(tx.audit),
              append: async () => {
                throw new PlatformError('VALIDATION_FAILED')
              },
            },
          }),
        ),
    }
    const api = routes({
      unitOfWork: failed,
      idempotency: {
        unitOfWork: failed,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    })
    expect((await p.post(p.input, randomUUID(), api.billingLedgerMaterialize)).status).toBe(500)
    expect(await state()).toEqual(before)
  })
  it('처리 권리 회수 뒤 신규 저장·멱등 replay는 차단하고 과거 고정 조회는 유지한다', async () => {
    const p = await prepare(),
      key = randomUUID(),
      response = await p.post(p.input, key),
      view = await response.json()
    expect(response.status).toBe(201)
    await revoke(p, 'allowed', 'denied')
    const before = await state()
    expect((await p.post(p.input, key)).status).toBe(422)
    expect((await p.post()).status).toBe(422)
    expect(await state()).toEqual(before)
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
    )
    expect(fixed).toEqual(view.materialization)
    const read = await p.api.billingLedgerRead(new Request('http://localhost/api?dataMode=demo'), {
      params: Promise.resolve({
        organizationId: f.scope.organizationId,
        ledgerRevisionId: view.revision.id,
      }),
    })
    expect(read.status).toBe(200)
  })
  it('원천·proof 해시를 함께 맞춘 금액 위조도 native 원문 대사에서 거부한다', async () => {
    const p = await prepare(),
      view = await saved(p),
      proof = view.materialization as BillingLedgerMaterialization
    const binding = {
      ...proof.binding,
      rows: proof.binding.rows.map((r) => ({ ...r, original: { ...r.original, amount: '999' } })),
    }
    const unsigned = {
      ...proof,
      id: randomUUID(),
      ledgerRevisionId: randomUUID(),
      binding,
      bindingHash: billingDocumentHash(binding),
    }
    const forged = { ...unsigned, payloadHash: billingMaterializationHash(unsigned) },
      before = await state()
    await expect(
      f.deps.unitOfWork.run((tx) => tx.billingLedgerMaterializations.insert(forged)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const line = costLineRevisionSchema.parse({
      ...view.revision.lines[0],
      cashDate: f.boundary.period.start,
    })
    const forgedLine = { ...line, payloadHash: computeTcaRevisionHash(line) }
    await expect(
      new DrizzleBillingLedgerMaterializationRepository(f.database.db).verifyLine(forgedLine),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(await state()).toEqual(before)
  })
  it('원천 read 회수와 다른 조직·customer query는 고정 금액 응답을 공개하지 않는다', async () => {
    const p = await prepare(),
      view = await saved(p),
      before = await state()
    const read = (organizationId: string, dataMode: string) =>
      p.api.billingLedgerRead(new Request(`http://localhost/api?dataMode=${dataMode}`), {
        params: Promise.resolve({ organizationId, ledgerRevisionId: view.revision.id }),
      })
    expect((await read(randomUUID(), 'demo')).status).toBe(404)
    expect((await read(f.scope.organizationId, 'customer')).status).toBe(400)
    expect(await state()).toEqual(before)
    await revoke(p, 'denied', 'allowed')
    const denied = await read(f.scope.organizationId, 'demo'),
      body = await denied.json()
    expect(denied.status).toBe(422)
    expect(body.code).toBe('VALIDATION_BLOCKED')
    expect(JSON.stringify(body)).not.toContain('originalAmount')
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
      ),
    ).toEqual(view.materialization)
  })
  it('정정은 별도 고정 개정을 저장하고 이전 개정 및 계획을 보존한다', async () => {
    const p = await prepare(),
      view = await saved(p),
      body = {
        ...p.input,
        ledgerId: view.ledgerId,
        expectedRevisionId: view.revision.id,
        expectedGeneration: 1,
      }
    const response = await p.post(body),
      next = await response.json()
    expect(response.status, JSON.stringify(next)).toBe(201)
    expect(next.generation).toBe(2)
    expect(next.revision.parentRevisionId).toBe(view.revision.id)
    expect((await p.post(body)).status).toBe(409)
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
      ),
    ).toEqual(view.materialization)
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(f.scope, f.ledger.id),
      ),
    ).toEqual(f.ledger)
  })
  it('정식 SQL은 고정 proof의 수정·삭제·TRUNCATE를 거부하고 원문을 보존한다', async () => {
    const p = await prepare(),
      view = await saved(p),
      before = await f.database.client.query(
        'select payload::text from billing_ledger_materializations where id=$1',
        [view.materialization.id],
      )
    for (const statement of [
      'update billing_ledger_materializations set payload_hash=payload_hash where id=$1',
      'delete from billing_ledger_materializations where id=$1',
      'truncate billing_ledger_materializations',
    ]) {
      await expect(
        f.database.client.query(
          statement,
          statement.includes('$1') ? [view.materialization.id] : [],
        ),
      ).rejects.toBeDefined()
    }
    expect(
      await f.database.client.query(
        'select payload::text from billing_ledger_materializations where id=$1',
        [view.materialization.id],
      ),
    ).toEqual(before)
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
      ),
    ).toEqual(view.materialization)
  })
  it('암호화 backup의 최신 정식 schema 전체 복원에서 새 proof strict reader도 실행한다', async () => {
    const p = await prepare(),
      view = await saved(p),
      before = await state()
    const archive = await createPgliteBackup(
      f.database.client,
      'synthetic-billing-ledger-passphrase',
    )
    const restored = await restoreBackup(archive, 'synthetic-billing-ledger-passphrase')
    expect(restored.tables.some((t) => t.name === 'billing_ledger_materializations')).toBe(true)
    const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as {
      entries: { idx: number }[]
    }
    const index = String(journal.entries.at(-1)!.idx).padStart(4, '0')
    const snapshot = JSON.parse(readFileSync(`drizzle/meta/${index}_snapshot.json`, 'utf8')) as {
      tables: Record<string, { name: string; schema: string }>
    }
    const names = Object.values(snapshot.tables)
      .filter((t) => !t.schema || t.schema === 'public')
      .map((t) => t.name)
      .sort()
    expect(
      restored.tables
        .filter((t) => t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    ).toEqual(names)
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.billingLedgerMaterializations.getByLedgerRevision(f.scope, view.revision.id),
      ),
    ).toEqual(view.materialization)
    expect(await state()).toEqual(before)
  }, 60000)
})
