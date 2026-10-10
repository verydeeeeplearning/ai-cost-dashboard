import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { ReadDecisionServiceCosts } from '@/application/enterprise/use-cases/read-decision-service-costs'
import { MaterializeDecisionServiceCosts } from '@/application/enterprise/use-cases/materialize-decision-service-costs'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { DECISION_FACT_KINDS, type DecisionFact } from '@/domain/enterprise/decision-fact'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { callRoute } from '../../../support/http'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod

describe('전체 입력 snapshot의 파생 TCA 현재 권한', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  let service: { service: { id: string }; revision: { id: string } }
  let context: {
    actor: Awaited<ReturnType<typeof f.deps.currentActor.current>>
    requestId: string
    now: Date
  }
  let mappings: DecisionFeedMappings, collector: IngestDecisionFacts
  let sourceId: string, bill: DecisionFact, cursor: string | null
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
    context = {
      actor: await f.deps.currentActor.current(),
      requestId: randomUUID(),
      now: new Date(at),
    }
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({ services: true, tca: true }),
    }
    routes = createEnterpriseServiceRoutes(deps)
    const created = await callRoute(
      routes.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '상담',
        purpose: '입력 자동 연결',
        ownerRole: '운영',
        consumerScope: '고객',
        effectivePeriod: { ...period, start: '2026-08-01T00:00:00.000Z' },
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    service = created.body as typeof service
    sourceId = `synthetic-${randomUUID()}`
    cursor = null
    collector = new IngestDecisionFacts({
      unitOfWork: uow,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => at },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: [...DECISION_FACT_KINDS] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('격리 push fixture입니다.')
        },
      },
    })
    bill = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'bill-1',
      kind: 'billing',
      data: {
        economicEventKey: 'bill-1',
        usageRecordKey: null,
        amount: '100',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    })
    await ingest([bill])
    mappings = new DecisionFeedMappings({
      unitOfWork: uow,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '자동 업무 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.6',
              },
            ],
          },
        ],
      },
    })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f.database.close()
  })
  async function ingest(records: readonly DecisionFact[], hasMore = false) {
    const next = randomUUID()
    const receipt = await collector.ingestBatch(context, {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor,
        nextCursor: next,
        watermark: at,
        dataThrough: at,
        hasMore,
        records,
      },
    })
    expect(receipt.receipt.status).toBe('applied')
    cursor = next
    return receipt
  }
  async function fixed() {
    const usage = makeDecisionFact({ sourceId })
    bill = correctDecisionFact(bill, '2', {
      data: { ...bill.data, usageRecordKey: usage.sourceRecordKey },
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
      ],
    } as Partial<DecisionFact>)
    await ingest([usage, bill])
    await ingest([
      makeDecisionFact({
        sourceId,
        sourceRecordKey: 'excluded-contract',
        kind: 'contract',
        completeness: 'partial',
        missingFields: ['payments'],
        data: {
          contractKey: 'demo',
          providerKey: 'demo',
          status: 'hypothesis',
          currency: 'KRW',
          minimumCommitmentAmount: null,
          renewalNoticeAt: null,
          terminationAt: null,
          includesElectricity: null,
          payments: null,
        },
      }),
    ])
    const selection = {
      scope,
      serviceId: service.service.id,
      period,
      currency: 'KRW',
      recognitionBasis: 'period_cost' as const,
    }
    const deps = {
      unitOfWork: uow,
      hasher: f.deps.hasher,
      capabilities: enterpriseCapabilities({ tca: true }),
    }
    const costs = await new ReadDecisionServiceCosts(deps).execute(context, selection)
    const saved = await uow.writeSnapshot((tx) =>
      new MaterializeDecisionServiceCosts(deps).execute(
        context,
        { ...selection, expectedInputHash: costs.inputHash },
        tx,
      ),
    )
    const ledger = await uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(scope, saved.ledgerRevisionId),
    )
    const boundary = await uow.readSnapshot((tx) =>
      tx.costLedgers.getBoundaryRevision(scope, saved.boundaryRevisionId),
    )
    expect(
      ledger!.lines.every((line) => line.sourceDecisionFact?.fact.sourceRecordKey === 'bill-1'),
    ).toBe(true)
    return { saved, ledger: ledger!, boundary: boundary! }
  }
  it('경계 lookup은 조직·모드를 격리하고 원장과 같은 검증 snapshot을 반환한다', async () => {
    const { saved, boundary } = await fixed()
    await uow.readSnapshot(async (tx) => {
      const snapshot = await tx.inputSnapshots!.getByBoundary(scope, boundary.id)
      expect(snapshot).toEqual(await tx.inputSnapshots!.getByLedger(scope, saved.ledgerRevisionId))
      expect(snapshot!.inputManifest.lineages.some((v) => v.kinds.includes('contract'))).toBe(true)
      expect(await tx.inputSnapshots!.requiredReferences(snapshot!)).toContainEqual({
        kind: 'organization',
        organizationId: ORG_ID,
        dataKind: 'commercial_contract',
      })
      expect(
        await tx.inputSnapshots!.getByBoundary(
          { ...scope, organizationId: SECOND_ORG_ID },
          boundary.id,
        ),
      ).toBeNull()
      expect(
        await tx.inputSnapshots!.getByBoundary({ ...scope, dataMode: 'customer' }, boundary.id),
      ).toBeNull()
    })
  })
  it('비용에서 제외된 계약의 현재 권한 철회는 TCA 조회와 새 처리도 차단한다', async () => {
    const { ledger, boundary } = await fixed()
    await uow.readSnapshot(async (tx) => {
      await requireTcaLedgerReadAccess(tx, context, boundary, ledger, f.deps.hasher)
      await requireTcaEvidenceAccess(tx, context, boundary, ledger.lines, 'process')
    })
    const original = DrizzleEnterpriseCurrentAccessReader.prototype.requireReadAccess
    vi.spyOn(
      DrizzleEnterpriseCurrentAccessReader.prototype,
      'requireReadAccess',
    ).mockImplementation(async function (this: DrizzleEnterpriseCurrentAccessReader, args) {
      if (
        args.references?.some(
          (ref) => ref.kind === 'organization' && ref.dataKind === 'commercial_contract',
        )
      )
        throw new PlatformError('FORBIDDEN')
      return original.call(this, args)
    })
    await expect(
      uow.readSnapshot((tx) =>
        requireTcaLedgerReadAccess(tx, context, boundary, ledger, f.deps.hasher),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      uow.readSnapshot((tx) =>
        requireTcaEvidenceAccess(tx, context, boundary, ledger.lines, 'process'),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
