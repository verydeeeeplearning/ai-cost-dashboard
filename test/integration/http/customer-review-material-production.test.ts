import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expectedMigrations } from '@/infrastructure/db/migrate'
import { sql } from 'drizzle-orm'
import { createCustomerReviewMaterialProduction } from '../../support/customer-review-material-production'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { PlatformError } from '@/application/platform/platform-errors'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createCustomerReviewMaterialRoutes } from '@/infrastructure/http/routes/enterprise-customer-review-materials-api'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
import { customerReviewMaterialHash } from '@/infrastructure/persistence/customer-review-material-schema'
import { DrizzleCustomerReviewMaterialRepository } from '@/infrastructure/db/repositories/customer-review-material-repository'
import { PGlite } from '@electric-sql/pglite'
import {
  createEnterpriseTestPglite,
  writeEnterpriseTestEvidence,
} from '../../support/enterprise-test-storage'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { drizzle } from 'drizzle-orm/pglite'
import { DrizzleCustomerReviewMaterialUnitOfWork } from '@/infrastructure/db/customer-review-material-unit-of-work'
import { EvaluateCustomerReviewMaterials } from '@/application/enterprise/use-cases/revise-customer-review-materials'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

async function expectedPublicTables(): Promise<string[]> {
  const latest = expectedMigrations().at(-1)!
  const snapshot = JSON.parse(
    await readFile(`drizzle/meta/${latest.tag.slice(0, 4)}_snapshot.json`, 'utf8'),
  ) as {
    tables: Record<string, { name: string; schema: string }>
  }
  return Object.values(snapshot.tables)
    .filter((table) => !table.schema || table.schema === 'public')
    .map((table) => table.name)
    .sort()
}
describe('J08 production material commands/native engine/strict SQL', () => {
  let f: Awaited<ReturnType<typeof createCustomerReviewMaterialProduction>>,
    material: CustomerReviewMaterialRevision,
    link: CustomerReviewEvaluationLink,
    discoveredMaterial: CustomerReviewMaterialRevision,
    economicLink: CustomerReviewEvaluationLink,
    economicReviewId: string
  beforeAll(async () => {
    f = await createCustomerReviewMaterialProduction()
  }, 180000)
  afterAll(async () => f?.database.close())
  const req = (path: string, body?: unknown, key = randomUUID()) =>
    new Request(
      `http://localhost/api/organizations/${f.scope.organizationId}/enterprise/customer-reviews/${f.initial.id}/${path}`,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'Idempotency-Key': key,
              authorization: 'Bearer local-synthetic-actor',
              origin: 'http://localhost',
            },
            body: JSON.stringify(body),
          },
    )
  const ctx = (params: Record<string, string> = {}) => ({
    params: Promise.resolve({
      organizationId: f.scope.organizationId,
      reviewId: f.initial.id,
      ...params,
    }),
  })
  it('empty submitted references remain unknown without copying original demo numbers', async () => {
    const response = await f.routes.materialRevise(req('material-revisions', f.fields()), ctx())
    expect(response.status).toBe(201)
    material = await response.json()
    expect(material.generation).toBe(1)
    expect(material.completeness).toBe('unknown')
    expect(material.missingFields.length).toBeGreaterThan(0)
    expect(material.syntheticDependency).toBe(true)
    const receipt = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.customerReviews.getById(f.scope, f.initial.id),
    )
    expect(receipt).toEqual(f.initial)
  })
  it('actual TC creates a new immutable unknown run with fixed material context', async () => {
    const response = await f.routes.evaluationCreate(
      req('evaluations', {
        materialRevisionId: material.id,
        expectedGeneration: 1,
        evaluationKind: 'tca',
      }),
      ctx(),
    )
    expect(response.status).toBe(201)
    link = await response.json()
    expect(link.run).toMatchObject({
      evaluationKind: 'tca',
      format: 'ai-cost-dashboard/result',
      version: 3,
      resultState: 'unknown',
      materialRevisionId: material.id,
      materialManifestHash: material.payloadHash,
    })
    const found = await f.database.db.execute(
        sql`select document from tca_evaluations where id=${link.run.runId}`,
      ),
      doc = found.rows[0]!.document as {
        inputHash: string
        resultHash: string
        result: { total: { status: string } }
      }
    expect(doc.inputHash).toBe(link.run.inputHash)
    expect(doc.resultHash).toBe(link.run.resultHash)
    expect(doc.result.total.status).toBe('unknown')
    const restored = await f.routes.evaluationRead(
      req(`evaluations/${link.id}?dataMode=customer`),
      ctx({ evaluationLinkId: link.id }),
    )
    expect(restored.status).toBe(200)
    expect(await restored.json()).toEqual(link)
  })
  it('same logical key replays once, while stale head retains old fixed evaluation', async () => {
    const key = randomUUID(),
      body = f.fields(1, material.id),
      first = await f.routes.materialRevise(req('material-revisions', body, key), ctx()),
      second = await f.routes.materialRevise(req('material-revisions', body, key), ctx())
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    const revision = await first.json()
    expect(await second.json()).toEqual(revision)
    const stale = await f.routes.materialRevise(req('material-revisions', body), ctx())
    expect(stale.status).toBe(409)
    material = revision
    expect((await stale.json()).details.currentHead).toEqual({
      revisionId: revision.id,
      generation: 2,
    })
    expect(
      await (
        await f.routes.evaluationRead(
          req(`evaluations/${link.id}?dataMode=customer`),
          ctx({ evaluationLinkId: link.id }),
        )
      ).json(),
    ).toEqual(link)
    material = revision
  })
  it('clients cannot inject customer values, proof, approval or computed result', async () => {
    for (const poisoned of [
      { amount: '1000000' },
      { providedFields: ['incrementalCash'] },
      { syntheticDependency: false },
      { approvalState: 'approved' },
    ])
      expect(
        (
          await f.routes.materialRevise(
            req('material-revisions', { ...f.fields(2, material.id), ...poisoned }),
            ctx(),
          )
        ).status,
      ).toBe(400)
    expect(
      (
        await f.routes.evaluationCreate(
          req('evaluations', {
            materialRevisionId: material.id,
            expectedGeneration: 2,
            evaluationKind: 'tca',
            resultHash: '0'.repeat(64),
          }),
          ctx(),
        )
      ).status,
    ).toBe(400)
  })
  it('audit failure rolls material/head/command back together', async () => {
    const head = await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.reviewMaterials.getHead(f.scope, f.initial.id),
      ),
      count = await f.database.db.execute(
        sql`select count(*)::integer as n from customer_review_material_commands`,
      ),
      original = DrizzleAuditLog.prototype.append
    const spy = vi.spyOn(DrizzleAuditLog.prototype, 'append').mockImplementation(async function (
      this: DrizzleAuditLog,
      event,
    ) {
      if (event.action === 'enterprise.customer_review_materials_revised')
        throw new PlatformError('VALIDATION_BLOCKED')
      return original.call(this, event)
    })
    try {
      expect(
        (await f.routes.materialRevise(req('material-revisions', f.fields(2, material.id)), ctx()))
          .status,
      ).toBe(500)
    } finally {
      spy.mockRestore()
    }
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.reviewMaterials.getHead(f.scope, f.initial.id),
      ),
    ).toEqual(head)
    expect(
      (
        await f.database.db.execute(
          sql`select count(*)::integer as n from customer_review_material_commands`,
        )
      ).rows,
    ).toEqual(count.rows)
  })
  it('default-off writer and insufficient Economic native inputs create no fake evaluation', async () => {
    const disabled = createCustomerReviewMaterialRoutes({
      ...f.deps,
      customerReviewWriterEnabled: false,
    })
    expect(
      (await disabled.materialRevise(req('material-revisions', f.fields(2, material.id)), ctx()))
        .status,
    ).toBe(422)
    const count = await f.database.db.execute(
        sql`select count(*)::integer as n from customer_review_native_runs`,
      ),
      response = await f.routes.evaluationCreate(
        req('evaluations', {
          materialRevisionId: material.id,
          expectedGeneration: 2,
          evaluationKind: 'economic',
        }),
        ctx(),
      )
    expect(response.status).toBe(422)
    expect(
      (
        await f.database.db.execute(
          sql`select count(*)::integer as n from customer_review_native_runs`,
        )
      ).rows,
    ).toEqual(count.rows)
  })
  it('encrypted full backup restores via strict material and native readers', async () => {
    const encrypted = await createPgliteBackup(
        f.database.client,
        'local-synthetic-material-passphrase',
      ),
      snapshot = await restoreBackup(encrypted, 'local-synthetic-material-passphrase')
    expect(
      snapshot.tables
        .filter((t) => t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    ).toEqual(await expectedPublicTables())
  }, 180000)
  it('private GET rejects wrong mode, duplicate queries and another organization', async () => {
    const good = await f.routes.materialRead(
      req(`material-revisions/${material.id}?dataMode=customer`),
      ctx({ revisionId: material.id }),
    )
    expect(good.status).toBe(200)
    expect(good.headers.get('cache-control')).toBe('private, no-store')
    for (const query of ['dataMode=demo', 'dataMode=customer&dataMode=customer'])
      expect(
        (
          await f.routes.materialRead(
            req(`material-revisions/${material.id}?${query}`),
            ctx({ revisionId: material.id }),
          )
        ).status,
      ).toBe(400)
    expect(
      (
        await f.routes.materialRead(
          req(`material-revisions/${material.id}?dataMode=customer`),
          ctx({ revisionId: material.id, organizationId: randomUUID() }),
        )
      ).status,
    ).toBe(404)
  })
  it('native typed partial materials produce a newly stored Economic1 without fabricated ROI', async () => {
    const input = await f.seedTypedInputs(false)
    const initial = await new (
      await import('@/application/enterprise/use-cases/create-customer-review')
    ).CreateEnterpriseCustomerReview(f.deps.ids, {
      unitOfWork: new (
        await import('@/infrastructure/db/customer-review-unit-of-work')
      ).DrizzleCustomerReviewUnitOfWork(f.database.db),
      hasher: f.deps.hasher,
    }).execute(f.context, {
      scope: f.scope,
      fixtureId: 'OPS-MONTH',
      logicalCommandId: randomUUID(),
    })
    const body = {
        ...f.fields(),
        changes: [
          {
            requirementKey: initial.requirements[0]!.key,
            references: [
              {
                kind: 'tca_ledger',
                revisionId: input.ledger.id,
                payloadHash: input.ledger.payloadHash,
              },
              {
                kind: 'measurement_dataset',
                revisionId: input.dataset.id,
                payloadHash: input.dataset.payloadHash,
              },
            ],
          },
        ],
      },
      response = await f.routes.materialRevise(
        req('material-revisions', body),
        ctx({ reviewId: initial.id }),
      )
    expect(response.status).toBe(201)
    const replacement: CustomerReviewMaterialRevision = await response.json()
    expect(replacement.completeness).toBe('partial')
    expect(replacement.requirements[0]!.providedFields).toContain('acceptedOutcomes')
    const evaluation = await f.routes.evaluationCreate(
      req('evaluations', {
        materialRevisionId: replacement.id,
        expectedGeneration: 1,
        evaluationKind: 'economic',
      }),
      ctx({ reviewId: initial.id }),
    )
    expect(evaluation.status).toBe(201)
    const economic: CustomerReviewEvaluationLink = await evaluation.json()
    economicLink = economic
    economicReviewId = initial.id
    expect(economic.run).toMatchObject({
      evaluationKind: 'economic',
      format: 'ai-cost-dashboard/economic-evaluation',
      version: 1,
      resultState: 'partial',
      materialManifestHash: replacement.payloadHash,
    })
    const raw = await f.database.db.execute(
        sql`select payload from observation_revisions where id=${economic.run.runId}`,
      ),
      native = raw.rows[0]!.payload as {
        document: {
          roi: { status: string; ratio: string | null }
          manifest: { costLedgerRevisionId: string; outcomeDatasetRevisionId: string }
        }
      }
    expect(native.document.roi).toMatchObject({ status: 'unknown', ratio: null })
    expect(native.document.manifest).toMatchObject({
      costLedgerRevisionId: input.ledger.id,
      outcomeDatasetRevisionId: input.dataset.id,
    })
    const uow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
    await uow.run(async (tx) => {
      const c = await tx.evidence.getSourceControl(input.evidenceContext, input.nativeSource.id)
      if (!c) throw new Error('source control')
      await new ReviewEnterpriseSourceRights(input.evidenceDeps).execute(
        f.context.actor,
        input.evidenceContext,
        input.nativeSource.id,
        {
          evidenceLocation: 'document:synthetic-material-policy',
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'denied',
            internal_report: 'allowed',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: f.context.now.toISOString(),
          validUntil: null,
          attribution: 'Synthetic local rights regression',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: c.currentRightsRevisionId, generation: c.rightsGeneration },
        tx,
      )
    })
    const old = await f.routes.evaluationRead(
      req(`evaluations/${economic.id}?dataMode=customer`),
      ctx({ reviewId: initial.id, evaluationLinkId: economic.id }),
    )
    expect(old.status).toBe(200)
    expect(await old.json()).toEqual(economic)
    expect(
      (
        await f.routes.evaluationCreate(
          req('evaluations', {
            materialRevisionId: replacement.id,
            expectedGeneration: 1,
            evaluationKind: 'economic',
          }),
          ctx({ reviewId: initial.id }),
        )
      ).status,
    ).toBe(422)
    const restored = await restoreBackup(
      await createPgliteBackup(f.database.client, 'synthetic-native-materials'),
      'synthetic-native-materials',
    )
    expect(
      restored.tables
        .filter((t) => t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    ).toEqual(await expectedPublicTables())
  }, 180000)
  it('membership removed after commit hides the new material response', async () => {
    const original = f.deps.unitOfWork,
      wrapped = {
        readSnapshot: original.readSnapshot.bind(original),
        run: async <T>(work: Parameters<typeof original.run<T>>[0]) => {
          const result = await original.run(work)
          await f.database.db.execute(
            sql`update memberships set status='removed',removed_at=${f.context.now} where organization_id=${f.scope.organizationId} and user_id=${f.context.actor.userId}`,
          )
          return result
        },
      },
      routes = createCustomerReviewMaterialRoutes({ ...f.deps, unitOfWork: wrapped })
    // A fresh empty review needs no denied material source; the current DB membership must still hide it.
    const fresh = await new (
      await import('@/application/enterprise/use-cases/create-customer-review')
    ).CreateEnterpriseCustomerReview(f.deps.ids, {
      unitOfWork: new (
        await import('@/infrastructure/db/customer-review-unit-of-work')
      ).DrizzleCustomerReviewUnitOfWork(f.database.db),
      hasher: f.deps.hasher,
    }).execute(f.context, { scope: f.scope, fixtureId: 'PF-Q4', logicalCommandId: randomUUID() })
    try {
      const response = await routes.materialRevise(
        req('material-revisions', f.fields()),
        ctx({ reviewId: fresh.id }),
      )
      expect(response.status).toBe(404)
      expect(await response.json()).not.toHaveProperty('requirements')
    } finally {
      await f.database.db.execute(
        sql`update memberships set status='active',removed_at=null where organization_id=${f.scope.organizationId} and user_id=${f.context.actor.userId}`,
      )
    }
  })
  it('missing or ambiguous native applicability blocks new discovery, while old fixed material survives a later review', async () => {
    const input = await f.seedTypedInputs(false, false),
      initial = await new (
        await import('@/application/enterprise/use-cases/create-customer-review')
      ).CreateEnterpriseCustomerReview(f.deps.ids, {
        unitOfWork: new (
          await import('@/infrastructure/db/customer-review-unit-of-work')
        ).DrizzleCustomerReviewUnitOfWork(f.database.db),
        hasher: f.deps.hasher,
      }).execute(f.context, {
        scope: f.scope,
        fixtureId: 'OPS-MONTH',
        logicalCommandId: randomUUID(),
      }),
      body = {
        ...f.fields(),
        changes: [
          {
            requirementKey: initial.requirements[0]!.key,
            references: [
              {
                kind: 'measurement_dataset',
                revisionId: input.dataset.id,
                payloadHash: input.dataset.payloadHash,
              },
            ],
          },
        ],
      }
    const count = await f.database.db.execute(
        sql`select count(*)::int as n from customer_review_material_commands`,
      ),
      missing = await f.routes.materialRevise(
        req('material-revisions', body),
        ctx({ reviewId: initial.id }),
      )
    expect(missing.status).toBe(422)
    expect((await missing.json()).details.reasonCode).toBe('FIXED_EVIDENCE_BINDING_REQUIRED')
    expect(
      (
        await f.database.db.execute(
          sql`select count(*)::int as n from customer_review_material_commands`,
        )
      ).rows,
    ).toEqual(count.rows)
    const bind = () =>
      new DrizzleEnterpriseObservationUnitOfWork(f.database.db).run((tx) =>
        new RecordEnterpriseApplicability(input.evidenceDeps).execute(
          f.context.actor,
          input.evidenceContext,
          {
            evidenceContext: input.evidenceContext,
            evidenceRevisionId: input.measurementEvidence.evidence.id,
            target: {
              type: 'business_service',
              entityId: f.service.service.id,
              revisionId: f.service.revision.id,
            },
            status: 'exact',
            reviewedAs: 'general_reference',
            differences: ['SYNTHETIC_ONLY'],
            reason: 'Explicit native synthetic applicability review',
          },
          tx,
        ),
      )
    const pin = await bind(),
      good = await f.routes.materialRevise(
        req('material-revisions', body),
        ctx({ reviewId: initial.id }),
      )
    expect(good.status).toBe(201)
    const fixed: CustomerReviewMaterialRevision = await good.json()
    discoveredMaterial = fixed
    expect(
      fixed.requirements[0]!.materials[0]!.fixedSources[0]!.reference.applicabilityRevisionId,
    ).toBe(pin.id)
    await bind()
    const old = await f.routes.materialRead(
      req(`material-revisions/${fixed.id}?dataMode=customer`),
      ctx({ reviewId: initial.id, revisionId: fixed.id }),
    )
    expect(old.status).toBe(200)
    expect(await old.json()).toEqual(fixed)
    const ambiguous = await f.routes.materialRevise(
      req('material-revisions', { ...body, expectedRevisionId: fixed.id, expectedGeneration: 1 }),
      ctx({ reviewId: initial.id }),
    )
    expect(ambiguous.status).toBe(422)
    expect((await ambiguous.json()).details.reasonCode).toBe('FIXED_EVIDENCE_BINDING_AMBIGUOUS')
  })
  it('native TC audit failure leaves no placeholder ledger, engine row, material link or command', async () => {
    const before = await f.database.db.execute(
        sql`select (select count(*) from tca_ledgers)::int as ledger,(select count(*) from tca_evaluations)::int as run,(select count(*) from customer_review_evaluation_links)::int as link,(select count(*) from customer_review_material_commands)::int as command`,
      ),
      original = DrizzleAuditLog.prototype.append,
      spy = vi.spyOn(DrizzleAuditLog.prototype, 'append').mockImplementation(async function (
        this: DrizzleAuditLog,
        event,
      ) {
        if (event.action === 'enterprise.customer_review_evaluated')
          throw new PlatformError('VALIDATION_BLOCKED')
        return original.call(this, event)
      })
    try {
      expect(
        (
          await f.routes.evaluationCreate(
            req('evaluations', {
              materialRevisionId: material.id,
              expectedGeneration: 2,
              evaluationKind: 'tca',
            }),
            ctx(),
          )
        ).status,
      ).toBe(500)
    } finally {
      spy.mockRestore()
    }
    expect(
      (
        await f.database.db.execute(
          sql`select (select count(*) from tca_ledgers)::int as ledger,(select count(*) from tca_evaluations)::int as run,(select count(*) from customer_review_evaluation_links)::int as link,(select count(*) from customer_review_material_commands)::int as command`,
        )
      ).rows,
    ).toEqual(before.rows)
  })
  it('typed cash proof keeps actual native evidence pins, material replay and saved TC independent of processing rights', async () => {
    const input = await f.seedTypedInputs(),
      initial = await new (
        await import('@/application/enterprise/use-cases/create-customer-review')
      ).CreateEnterpriseCustomerReview(f.deps.ids, {
        unitOfWork: new (
          await import('@/infrastructure/db/customer-review-unit-of-work')
        ).DrizzleCustomerReviewUnitOfWork(f.database.db),
        hasher: f.deps.hasher,
      }).execute(f.context, { scope: f.scope, fixtureId: 'PF-Q4', logicalCommandId: randomUUID() }),
      key = randomUUID(),
      body = {
        ...f.fields(),
        changes: [
          {
            requirementKey: initial.requirements[0]!.key,
            references: [
              {
                kind: 'tca_ledger',
                revisionId: input.ledger.id,
                payloadHash: input.ledger.payloadHash,
              },
            ],
          },
        ],
      },
      response = await f.routes.materialRevise(
        req('material-revisions', body, key),
        ctx({ reviewId: initial.id }),
      )
    expect(response.status).toBe(201)
    const fixed: CustomerReviewMaterialRevision = await response.json(),
      source = fixed.requirements[0]!.materials[0]!
    expect(fixed.requirements[0]!.providedFields).toEqual(['incrementalCash'])
    expect(fixed.completeness).toBe('partial')
    expect(fixed.syntheticDependency).toBe(true)
    expect(source.fixedSources).toEqual([
      { reference: input.costEvidence.reference, rightsRevisionId: input.costEvidence.rights.id },
    ])
    expect(source.lineage.map((n) => n.revisionId)).toEqual(
      expect.arrayContaining([
        input.ledger.id,
        input.costEvidence.source.id,
        input.costEvidence.capture.id,
        input.costEvidence.rights.id,
        input.costEvidence.evidence.id,
        input.costEvidence.app!.id,
      ]),
    )
    const native = await f.routes.evaluationCreate(
      req('evaluations', {
        materialRevisionId: fixed.id,
        expectedGeneration: 1,
        evaluationKind: 'tca',
      }),
      ctx({ reviewId: initial.id }),
    )
    expect(native.status).toBe(201)
    const saved: CustomerReviewEvaluationLink = await native.json()
    expect(saved.run.resultState).toBe('partial')
    const raw = await f.database.db.execute(
        sql`select document from tca_evaluations where id=${saved.run.runId}`,
      ),
      document = raw.rows[0]!.document as {
        scenario: { tca: { ledgerRevisionId: string } }
        manifest: { evidenceBindings: unknown[] }
      }
    expect(document.scenario.tca.ledgerRevisionId).toBe(input.ledger.id)
    await new DrizzleEnterpriseObservationUnitOfWork(f.database.db).run(async (tx) => {
      const c = await tx.evidence.getSourceControl(
        input.evidenceContext,
        input.costEvidence.source.id,
      )
      if (!c) throw new Error('cost source')
      await new ReviewEnterpriseSourceRights(input.evidenceDeps).execute(
        f.context.actor,
        input.evidenceContext,
        input.costEvidence.source.id,
        {
          evidenceLocation: 'document:synthetic-material-policy',
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'denied',
            internal_report: 'allowed',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: f.context.now.toISOString(),
          validUntil: null,
          attribution: 'Synthetic process revocation',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: c.currentRightsRevisionId, generation: c.rightsGeneration },
        tx,
      )
    })
    expect(
      await (
        await f.routes.evaluationRead(
          req(`evaluations/${saved.id}?dataMode=customer`),
          ctx({ reviewId: initial.id, evaluationLinkId: saved.id }),
        )
      ).json(),
    ).toEqual(saved)
    expect(
      (
        await f.routes.materialRevise(
          req('material-revisions', body, key),
          ctx({ reviewId: initial.id }),
        )
      ).status,
    ).toBe(422)
    const count = await f.database.db.execute(
      sql`select count(*)::int as n from customer_review_native_runs`,
    )
    expect(
      (
        await f.routes.evaluationCreate(
          req('evaluations', {
            materialRevisionId: fixed.id,
            expectedGeneration: 1,
            evaluationKind: 'tca',
          }),
          ctx({ reviewId: initial.id }),
        )
      ).status,
    ).toBe(422)
    expect(
      (await f.database.db.execute(sql`select count(*)::int as n from customer_review_native_runs`))
        .rows,
    ).toEqual(count.rows)
    await new DrizzleEnterpriseObservationUnitOfWork(f.database.db).run(async (tx) => {
      const c = await tx.evidence.getSourceControl(
        input.evidenceContext,
        input.costEvidence.source.id,
      )
      if (!c) throw new Error('cost source')
      await new ChangeEnterpriseEvidenceState(input.evidenceDeps).execute(
        f.context.actor,
        input.evidenceContext,
        input.costEvidence.source.id,
        { state: 'withdrawn', reasonCode: 'SYNTHETIC_WITHDRAWAL' },
        { revisionId: c.currentStateRevisionId, generation: c.stateGeneration },
        tx,
      )
    })
    const old = await f.routes.evaluationRead(
      req(`evaluations/${saved.id}?dataMode=customer`),
      ctx({ reviewId: initial.id, evaluationLinkId: saved.id }),
    )
    expect(old.status).toBe(200)
    expect(await old.json()).toEqual(saved)
    await new DrizzleEnterpriseObservationUnitOfWork(f.database.db).run(async (tx) => {
      const c = await tx.evidence.getSourceControl(
        input.evidenceContext,
        input.costEvidence.source.id,
      )
      if (!c) throw new Error('cost source')
      await new ReviewEnterpriseSourceRights(input.evidenceDeps).execute(
        f.context.actor,
        input.evidenceContext,
        input.costEvidence.source.id,
        {
          evidenceLocation: 'document:synthetic-material-policy',
          permissions: {
            read: 'denied',
            store: 'denied',
            process: 'denied',
            internal_report: 'denied',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: f.context.now.toISOString(),
          validUntil: null,
          attribution: 'Synthetic read revocation',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: c.currentRightsRevisionId, generation: c.rightsGeneration },
        tx,
      )
    })
    const denied = await f.routes.evaluationRead(
      req(`evaluations/${saved.id}?dataMode=customer`),
      ctx({ reviewId: initial.id, evaluationLinkId: saved.id }),
    )
    expect(denied.status).toBe(403)
    expect(await denied.json()).not.toHaveProperty('run')
  })
  it('self-consistent full backup still rejects a forged fixed-rights pin through the registered reader', async () => {
    const clone = await f.database.client.clone()
    if (!(clone instanceof PGlite))
      throw new Error('Synthetic corruption fixture requires a real PGlite clone')
    try {
      const first = discoveredMaterial.requirements[0]!,
        firstMaterial = first.materials[0]!
      const corrupted = {
        ...discoveredMaterial,
        requirements: [
          {
            ...first,
            materials: [
              {
                ...firstMaterial,
                fixedSources: [
                  { ...firstMaterial.fixedSources[0]!, rightsRevisionId: randomUUID() },
                  ...firstMaterial.fixedSources.slice(1),
                ],
              },
              ...first.materials.slice(1),
            ],
          },
          ...discoveredMaterial.requirements.slice(1),
        ],
      }
      const changed = { ...corrupted, payloadHash: customerReviewMaterialHash(corrupted) }
      // Only this separate synthetic corruption DB disables its immutable update trigger.
      await clone.exec(
        'alter table customer_review_material_revisions disable trigger customer_review_material_revisions_immutable',
      )
      await clone.query(
        'update customer_review_material_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
        [JSON.stringify(changed), changed.payloadHash, changed.id],
      )
      await clone.exec(
        'alter table customer_review_material_revisions enable trigger customer_review_material_revisions_immutable',
      )
      const archive = await createPgliteBackup(clone, 'synthetic-material-corruption'),
        reader = vi.spyOn(DrizzleCustomerReviewMaterialRepository.prototype, 'getRevision')
      try {
        await expect(restoreBackup(archive, 'synthetic-material-corruption')).rejects.toMatchObject(
          { code: 'INTEGRITY_VIOLATION' },
        )
        expect(reader).toHaveBeenCalledWith(f.scope, changed.id)
      } finally {
        reader.mockRestore()
      }
    } finally {
      await clone.close()
    }
  }, 180000)
  it('a closed physical PGlite database reopens the exact Economic1 link after process revocation', async () => {
    const archive = await f.database.client.dumpDataDir()
    const storage = await createEnterpriseTestPglite('customer-material-durable', {
      durable: true,
      loadDataDir: archive,
    })
    const directory = storage.directory,
      first = storage.client
    await first.waitReady
    await storage.close()
    const reopened = new PGlite(directory)
    await reopened.waitReady
    try {
      const database = drizzle({ client: reopened }) as unknown as PlatformDatabase,
        uow = new DrizzleCustomerReviewMaterialUnitOfWork(database),
        useCase = new EvaluateCustomerReviewMaterials({ ...f.deps, unitOfWork: uow }),
        actual = await useCase.read(f.context, f.scope, economicReviewId, economicLink.id)
      expect(actual).toEqual(economicLink)
      const native = await reopened.query<{ payload: { document: unknown } }>(
          'select payload from observation_revisions where id=$1',
          [economicLink.run.runId],
        ),
        before = await reopened.query<{ n: number }>(
          'select count(*)::int as n from customer_review_material_commands',
        )
      await expect(
        useCase.execute(f.context, {
          scope: f.scope,
          reviewId: economicReviewId,
          materialRevisionId: economicLink.materialRevisionId,
          expectedGeneration: 1,
          evaluationKind: 'economic',
          logicalCommandId: randomUUID(),
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
      expect(
        (await reopened.query('select count(*)::int as n from customer_review_material_commands'))
          .rows,
      ).toEqual(before.rows)
      await writeEnterpriseTestEvidence(
        'customer-material-durable',
        JSON.stringify(
          {
            dataDirectory: directory,
            scopeMode: 'customer-mode synthetic only; no live customer connection',
            physicalClosedAndReopened: true,
            sourceProcessRevoked: true,
            actualRun: economicLink.run,
            nativeDocument: native.rows[0]!.payload.document,
            commandCountBefore: before.rows[0]!.n,
            commandCountAfter: before.rows[0]!.n,
            transport:
              'actual disk PGlite and production strict UoW; authentication actor is local synthetic',
          },
          null,
          2,
        ) + '\n',
      )
    } finally {
      await reopened.close()
    }
  }, 180000)
})
