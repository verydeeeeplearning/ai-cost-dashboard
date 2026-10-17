import { afterEach, describe, expect, it } from 'vitest'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createPresentationBillingInputs } from '@/infrastructure/enterprise/presentation-billing-inputs'
import { seedPresentationBillingCase } from '@/infrastructure/enterprise/presentation-billing-seed'
import { createPresentationBillingDependencies } from '@/infrastructure/db/presentation-billing-dependencies'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { randomUUID } from 'node:crypto'
import { billingDocumentHash } from '@/infrastructure/persistence/billing-scope-mapping-schema'

describe('동일 비용의 다른 표현을 선택하는 사례', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('혼합 원문은 수입하지 않고 청구 표현만 선택·확정한 원장을 생성한다', async () => {
    f = await createPresentationFixture()
    const now = () => new Date('2026-10-16T00:00:00.000Z')
    const deps = {
      ...f.tcaDeps,
      requestNow: now,
      capabilities: enterpriseCapabilities({ ...f.deps.capabilities, billing_scope: true }),
    }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const bundle = await createPresentationBillingInputs(f.platformDeps.hasher, f.input)
    const billingDeps = createPresentationBillingDependencies(
      f.database.db,
      deps,
      bundle.fixtureReader,
    )
    const platform = { ...f.platformDeps, requestNow: now }
    const input = { ...f.input, bundle }
    const result = await seedPresentationBillingCase(
      deps,
      billingDeps,
      platform,
      evidenceDeps,
      input,
    )
    expect(result.rejectedMixedInput).toMatchObject({
      code: 'INVALID_IMPORT',
      fieldCodes: ['FILE_MIXED_COST_KIND'],
    })
    expect(result.selectedImport).toMatchObject({ status: 'confirmed' })
    expect(result.comparison).toMatchObject({
      costComparison: { status: 'calculated', planned: '100', actual: '110', delta: '10' },
      saving: null,
    })
    expect(result.actualLedger.revision.lines).toHaveLength(1)
    const tampered = structuredClone(result.admission)
    tampered.id = randomUUID()
    tampered.rows[0]!.original.amount = '111'
    tampered.parser.normalizedHash = billingDocumentHash(tampered.rows)
    const { payloadHash: _omitted, ...unsigned } = tampered
    void _omitted
    tampered.payloadHash = billingDocumentHash(unsigned)
    await expect(
      f.database.client.query(
        `insert into enterprise_billing_admissions
      (organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,import_id)
      values($1,'demo',$2,$3,1,null,1,$4,$5::jsonb,$6,$7,$8)`,
        [
          tampered.organizationId,
          tampered.id,
          tampered.entityId,
          tampered.payloadHash,
          JSON.stringify(tampered),
          tampered.createdAt,
          tampered.createdBy,
          tampered.importId,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    const count = async () =>
      (await f.database.client.query('select count(*)::int count from audit_events')).rows[0]
    const before = await count()
    expect(
      await seedPresentationBillingCase(deps, billingDeps, platform, evidenceDeps, input),
    ).toEqual(result)
    expect(await count()).toEqual(before)
    expect(
      (await f.database.client.query('select count(*)::int count from billing_imports')).rows,
    ).toEqual([{ count: 1 }])
  }, 180000)
})
