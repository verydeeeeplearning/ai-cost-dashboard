import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBillingProductionFixture } from '../../support/billing-production'
import { syntheticScenario } from '../../support/application'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { billingRevisionHash } from '@/infrastructure/persistence/billing-scope-mapping-schema'
import { readBillingCounterfactual } from '@/application/enterprise/billing-counterfactual'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { BILLING_VARIANCE_ORDER } from '@/domain/enterprise/billing-scope-comparison'
import type { BillingCounterfactualSelection } from '@/domain/enterprise/billing-counterfactual'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { CompareBillingScope } from '@/application/enterprise/use-cases/compare-billing-scope'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleBillingScopeMappingRepository } from '@/infrastructure/db/repositories/billing-scope-mapping-repository'
import { expectedMigrations } from '@/infrastructure/db/migrate'

describe('청구 반사실 production HTTP·동일 엔진·불변 저장', () => {
  let f: Awaited<ReturnType<typeof createBillingProductionFixture>>
  beforeEach(async () => {
    f = await createBillingProductionFixture()
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f?.database.close()
  })
  async function prepare() {
    const preview = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-CORRECTED')
    await f.confirmation.execute(f.context, preview.import.id, {
      fileHash: preview.import.fileHash,
      expectedCurrentImportIds: [],
    })
    // 원문은 합성 청구이며, 아래 수량·단가는 명시적 합성 가정입니다.
    const old = await f.commands.save(
      f.context,
      f.scope.organizationId,
      f.fields([preview.admission.id]),
    )
    const common = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const commands = new TcaEvaluations({
      unitOfWork: common,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
    })
    async function step(
      prior: { line: CostLineRevision; ledger: CostLedgerRevision },
      quantity: string,
      rate: string,
    ) {
      const lineInput = {
        ...prior.line,
        id: randomUUID(),
        parentRevisionId: prior.line.id,
        revisionNo: prior.line.revisionNo + 1,
        quantity: { value: quantity, unit: 'request' },
        rate: Money.of(Decimal.parse(rate), 'USD'),
        rateUnitQuantity: '1',
        originalAmount: calculatedCost(
          Money.of(Decimal.parse(quantity).times(Decimal.parse(rate)), 'USD'),
        ),
        recurrence: 'metered' as const,
        evidence: [
          {
            scope: 'organization' as const,
            ...f.scope,
            revisionId: preview.admission.evidence.id,
            dataType: 'synthetic_fixture' as const,
            applicabilityRevisionId: old.revision.applicability[0]!.id,
          },
        ],
        assumptions: ['SYNTHETIC_COUNTERFACTUAL_QUANTITY_RATE_ASSUMPTION'],
      }
      const line = { ...lineInput, payloadHash: computeTcaRevisionHash(lineInput) }
      const ledgerInput = {
        ...prior.ledger,
        id: randomUUID(),
        parentRevisionId: prior.ledger.id,
        revisionNo: prior.ledger.revisionNo + 1,
        lines: [line],
      }
      const ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
      await common.writeSnapshot(async (tx) => {
        await tx.costLedgers.insertCostLineRevision(line)
        expect(
          await tx.costLedgers.saveLedgerRevision(f.scope, {
            revision: ledger,
            expectedRevisionId: prior.ledger.id,
            expectedGeneration: prior.ledger.revisionNo,
          }),
        ).toBe(true)
      })
      const scenario = parseTcaScenarioInput({
        ...syntheticScenario(),
        schemaVersion: 7,
        tca: {
          ...f.scope,
          boundaryRevisionId: f.boundary.id,
          boundaryHash: f.boundary.payloadHash,
          ledgerRevisionId: ledger.id,
          ledgerHash: ledger.payloadHash,
          policyVersion: 'tca-recognition/1',
          outcomeDefinitionRevisionId: null,
          outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        },
      })
      const projected = await commands.preview(f.context, scenario)
      const run = await common.writeSnapshot((tx) =>
        commands.freeze(f.context, { scenario, previewFingerprint: projected.fingerprint }, tx),
      )
      return { line, ledger, run }
    }
    const base = await step({ line: f.line, ledger: f.ledger }, '5', '5')
    const demand = await step(base, '6', '5')
    const price = await step(demand, '6', '4')
    const counterfactual: BillingCounterfactualSelection = {
      reproducedRunId: base.run.id,
      steps: BILLING_VARIANCE_ORDER.map((factor) => ({
        factor,
        runId:
          factor === 'scope'
            ? base.run.id
            : ['demand', 'model_mix'].includes(factor)
              ? demand.run.id
              : price.run.id,
      })),
    }
    const fields = {
      ...f.fields([preview.admission.id]),
      planLedgerRevisionId: base.ledger.id,
      selectedCostLineRevisionIds: [base.line.id],
      counterfactual,
    }
    const post = (body: unknown = fields, key = randomUUID()) =>
      f.routes.createMapping(
        new Request('http://localhost/api', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer synthetic-local',
            origin: 'http://localhost',
            'Idempotency-Key': key,
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ organizationId: f.scope.organizationId }) },
      )
    const read = (mapping: { mappingId: string; revision: { id: string } }) =>
      f.routes.comparison(
        new Request(
          `http://localhost/api?dataMode=demo&mappingRevisionId=${mapping.revision.id}&join=cost_only`,
        ),
        {
          params: Promise.resolve({
            organizationId: f.scope.organizationId,
            mappingId: mapping.mappingId,
          }),
        },
      )
    return { preview, old, base, demand, price, common, fields, post, read }
  }
  async function saved(
    p: Awaited<ReturnType<typeof prepare>>,
    body: unknown = p.fields,
    key = randomUUID(),
  ) {
    const response = await p.post(body, key),
      result = await response.json()
    expect(response.status, JSON.stringify(result)).toBe(201)
    return result
  }
  it('고정25→수요30→가격24와 실제청구30의 잔차6을 7단계로 계산하고 원본 원장을 보존한다', async () => {
    const p = await prepare(),
      baseline = JSON.stringify(f.ledger),
      mapping = await saved(p)
    expect(mapping.revision.schemaVersion).toBe(2)
    const response = await p.read(mapping),
      dto = await response.json()
    expect(response.status, JSON.stringify(dto)).toBe(200)
    expect(dto.sourceMode).toBe('synthetic')
    expect(dto.costComparison, JSON.stringify(dto)).toMatchObject({
      status: 'calculated',
      planned: '25',
      actual: '30',
      delta: '5',
      wholeTca: false,
    })
    expect(dto.variance, JSON.stringify(dto)).toMatchObject({
      status: 'calculated',
      totalDelta: '5',
      baselineAdjustment: '0',
      baselineReproduced: true,
      knownContribution: '-1',
      residual: '6',
      causalEffect: null,
      unknownFactors: [],
    })
    expect(dto.variance.contributions).toEqual(
      BILLING_VARIANCE_ORDER.map((factor) => ({
        factor,
        amount: factor === 'demand' ? '5' : factor === 'price' ? '-6' : '0',
      })),
    )
    expect(dto.realizedRoi).toMatchObject({ status: 'unknown', ratio: null })
    expect(dto.saving).toBe(null)
    expect(dto.lineage.counterfactual).toEqual(mapping.revision.counterfactual)
    expect(mapping.revision.counterfactual.reproduced.inputHash).toBe(p.base.run.document.inputHash)
    expect(mapping.revision.counterfactual.engineArtifactHash).toBe(
      p.base.run.document.engineArtifactHash,
    )
    expect(
      await p.common.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(f.scope, f.ledger.id)),
    ).toEqual(f.ledger)
    expect(JSON.stringify(f.ledger)).toBe(baseline)
    expect(
      (await f.commands.read(f.context, f.scope, p.old.mappingId, p.old.revision.id)).revision,
    ).toEqual(p.old.revision)
  })
  it('미확인 model_mix 이후를 0으로 채우지 않고 알려진 수요와 미확인 요인·잔차를 유지한다', async () => {
    const p = await prepare(),
      input = {
        ...p.fields,
        counterfactual: {
          ...p.fields.counterfactual,
          steps: p.fields.counterfactual.steps.map((step, index) => ({
            ...step,
            runId: index < 2 ? step.runId : null,
          })),
        },
      }
    const mapping = await saved(p, input),
      response = await p.read(mapping),
      dto = await response.json()
    expect(response.status).toBe(200)
    expect(dto.variance).toMatchObject({
      knownContribution: '5',
      residual: '0',
      unknownFactors: ['model_mix', 'price', 'operations', 'fx', 'tax_credits'],
      causalEffect: null,
    })
    expect(dto.variance.contributions).toHaveLength(2)
    expect(dto.lineage.counterfactual.steps[2]).toMatchObject({
      run: null,
      reasonCode: 'COUNTERFACTUAL_INPUT_UNAVAILABLE',
    })
  })
  it('가격 단계에서 수량도 바꾼 경우 전체 명령·감사·identity를 rollback한다', async () => {
    const p = await prepare(),
      before = (
        await f.database.client.query('select id from enterprise_billing_mappings order by id')
      ).rows,
      audit = (await f.database.client.query('select id from audit_events order by id')).rows
    const wrong = {
      ...p.fields,
      counterfactual: {
        ...p.fields.counterfactual,
        steps: p.fields.counterfactual.steps.map((step) => ({
          ...step,
          runId:
            step.factor === 'scope' || step.factor === 'demand' || step.factor === 'model_mix'
              ? p.base.run.id
              : p.price.run.id,
        })),
      },
    }
    const response = await p.post(wrong)
    expect(response.status, JSON.stringify(await response.json())).toBe(422)
    expect(
      (await f.database.client.query('select id from enterprise_billing_mappings order by id'))
        .rows,
    ).toEqual(before)
    expect((await f.database.client.query('select id from audit_events order by id')).rows).toEqual(
      audit,
    )
  })
  it('같은 key는 원장·매핑·감사를 추가하지 않고 다른 실행 연결 본문은409다', async () => {
    const p = await prepare(),
      key = randomUUID(),
      mapping = await saved(p, p.fields, key),
      before = (await f.database.client.query('select id from audit_events order by id')).rows
    expect(await saved(p, p.fields, key)).toEqual(mapping)
    expect((await f.database.client.query('select id from audit_events order by id')).rows).toEqual(
      before,
    )
    expect(
      (
        await p.post(
          {
            ...p.fields,
            counterfactual: {
              ...p.fields.counterfactual,
              steps: p.fields.counterfactual.steps.map((step) => ({ ...step, runId: null })),
            },
          },
          key,
        )
      ).status,
    ).toBe(409)
  })
  it('process 회수 후 신규 연결·재시도·계산을 거부하고 과거 strict 개정/TC 문서는 불변이다', async () => {
    const p = await prepare(),
      key = randomUUID(),
      mapping = await saved(p, p.fields, key),
      old = JSON.stringify(mapping.revision),
      context = { ...f.scope, scope: 'organization' as const }
    const rights = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getRightsRevision(context, p.preview.admission.rights.id),
    )
    expect(rights).not.toBeNull()
    await new ReviewEnterpriseSourceRights({
      uow: f.deps.unitOfWork,
      clock: f.deps.clock,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
    }).execute(
      f.context.actor,
      context,
      p.preview.admission.source.id,
      {
        evidenceLocation: rights!.evidenceLocation,
        permissions: { ...rights!.permissions, process: 'denied' },
        validFrom: rights!.validFrom,
        validUntil: null,
        attribution: rights!.attribution,
        restrictions: rights!.restrictions,
      },
      { revisionId: rights!.id, generation: rights!.revisionNo },
    )
    expect((await p.post(p.fields, key)).status).toBe(403)
    expect((await p.read(mapping)).status).toBe(422)
    await expect(
      f.deps.unitOfWork.readSnapshot((tx) =>
        readBillingCounterfactual(tx, mapping.revision, { purpose: 'process', context: f.context }),
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(
      JSON.stringify(
        await f.deps.unitOfWork.readSnapshot((tx) =>
          tx.billingMappings.revision(f.scope, mapping.revision.id),
        ),
      ),
    ).toBe(old)
    expect(
      (await p.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, p.base.run.id)))
        ?.document,
    ).toEqual(p.base.run.document)
  })
  it('전체 payloadHash를 다시 계산한 fixed resultHash 위조도 strict reader와 SQL이 거부한다', async () => {
    const p = await prepare(),
      mapping = await saved(p),
      forged = {
        ...mapping.revision,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: mapping.revision.id,
        counterfactual: {
          ...mapping.revision.counterfactual,
          reproduced: {
            ...mapping.revision.counterfactual.reproduced,
            resultHash: 'a'.repeat(64),
          },
        },
      }
    forged.payloadHash = billingRevisionHash(forged)
    await expect(
      f.deps.unitOfWork.readSnapshot((tx) => readBillingCounterfactual(tx, forged)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      f.database.client.query(
        `insert into enterprise_billing_mapping_revisions
      (organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,service_id,service_revision_id)
      values($1,'demo',$2,$3,2,$4,2,$5,$6::jsonb,$7,$8,$9,$10)`,
        [
          f.scope.organizationId,
          forged.id,
          forged.entityId,
          forged.parentRevisionId,
          forged.payloadHash,
          JSON.stringify(forged),
          forged.createdAt,
          forged.createdBy,
          forged.serviceId,
          forged.service.id,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })
  it('매핑 정정의 CAS와 이전 실행 연결 불변·다른 조직/모드 격리를 보존한다', async () => {
    const p = await prepare(),
      mapping = await saved(p)
    const input = {
      ...p.fields,
      counterfactual: {
        ...p.fields.counterfactual,
        steps: p.fields.counterfactual.steps.map((step, i) => ({
          ...step,
          runId: i < 2 ? step.runId : null,
        })),
      },
    }
    const next = await f.commands.save(f.context, f.scope.organizationId, input, {
      mappingId: mapping.mappingId,
      revisionId: mapping.revision.id,
      generation: 1,
    })
    expect(next.generation).toBe(2)
    expect(next.revision.counterfactual?.steps[2]?.run).toBeNull()
    await expect(
      f.commands.save(f.context, f.scope.organizationId, p.fields, {
        mappingId: mapping.mappingId,
        revisionId: mapping.revision.id,
        generation: 1,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await f.deps.unitOfWork.readSnapshot(async (tx) => {
      expect(await tx.billingMappings.revision(f.scope, mapping.revision.id)).toEqual(
        mapping.revision,
      )
      expect(
        await tx.billingMappings.revision(
          { ...f.scope, dataMode: 'customer' },
          mapping.revision.id,
        ),
      ).toBeNull()
      expect(
        await tx.billingMappings.revision(
          { ...f.scope, organizationId: randomUUID() },
          mapping.revision.id,
        ),
      ).toBeNull()
    })
  })
  it('청구 head 정정은 비교 fingerprint를 바꾸며 과거 반사실 실행·원장 연결은 유지한다', async () => {
    const p = await prepare(),
      mapping = await saved(p),
      compare = new CompareBillingScope(f.deps),
      selection = {
        ...f.scope,
        serviceId: mapping.revision.serviceId,
        provider: mapping.revision.provider,
        externalAccountId: mapping.revision.externalAccountId,
        costKind: mapping.revision.costKind,
        period: mapping.revision.period,
        mappingRevisionId: mapping.revision.id,
        join: 'cost_only' as const,
      }
    const previous = await compare.execute(f.context, selection)
    const replacement = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-BASE')
    await f.confirmation.execute(f.context, replacement.import.id, {
      fileHash: replacement.import.fileHash,
      expectedCurrentImportIds: [p.preview.import.id],
      replace: true,
    })
    await expect(
      compare.execute(f.context, selection, previous.dataFingerprint),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(
      (await f.commands.read(f.context, f.scope, mapping.mappingId, mapping.revision.id)).revision,
    ).toEqual(mapping.revision)
    expect(
      (await p.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, p.base.run.id)))
        ?.document,
    ).toEqual(p.base.run.document)
  })
  it('정식0048의 실행·mapping v2·TC를 암호화 백업의 strict reader로 복원한다', async () => {
    const p = await prepare(),
      mapping = await saved(p)
    const reader = vi.spyOn(DrizzleBillingScopeMappingRepository.prototype, 'revision')
    const passphrase = 'synthetic-local-counterfactual-restore'
    const archive = await createPgliteBackup(f.database.client, passphrase),
      payload = decryptBackup(archive, passphrase)
    const restored = await restoreBackup(archive, passphrase)
    expect(restored).toEqual(payload.snapshot)
    const latest = expectedMigrations().at(-1)!
    const snapshot = JSON.parse(
      await readFile(`drizzle/meta/${latest.tag.slice(0, 4)}_snapshot.json`, 'utf8'),
    ) as { tables: Record<string, { name: string; schema: string }> }
    expect(
      restored.tables
        .filter((t) => t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    ).toEqual(
      Object.values(snapshot.tables)
        .filter((t) => !t.schema || t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    )
    expect(reader).toHaveBeenCalledWith(f.scope, mapping.revision.id)
  }, 180000)
})
