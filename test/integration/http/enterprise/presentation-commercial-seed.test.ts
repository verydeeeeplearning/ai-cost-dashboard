import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationCommercialCases } from '@/infrastructure/enterprise/presentation-commercial-seed'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'

describe('상품 조건과 매출 기록의 실제 API 저장', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('여섯 사례의 입력·개정·환산 미확인·매출 정정을 구분한다', async () => {
    f = await createPresentationFixture()
    const prepared = await seedPresentationCommercialCases(
      f.deps,
      f.observationDeps,
      f.evidenceDeps,
      f.input,
    )
    expect(prepared).toHaveLength(6)
    const get = (key: string) => prepared.find((row) => row.catalogKey === key)!
    const routes = createEnterpriseObservationRoutes(f.observationDeps)
    const base = `/api/organizations/${f.input.organizationId}/enterprise`
    const preview = async (key: string, revenueRevisionId?: string) => {
      const p = get(key)
      return callRoute(
        routes.commercialPreview,
        f.request(
          `${base}/commercial-plans/${p.plan.revision.id}/preview?dataMode=demo${revenueRevisionId ? `&revenueRevisionId=${revenueRevisionId}` : ''}`,
        ),
        { organizationId: f.input.organizationId, revisionId: p.plan.revision.id },
      )
    }
    expect(await preview('CS-I01')).toMatchObject({
      status: 200,
      body: { result: { expectedRevenue: '280000', scopeMargin: '130000', observedRevenue: null } },
    })
    expect(await preview('CS-I02')).toMatchObject({
      status: 200,
      body: { result: { expectedRevenue: '150000' } },
    })
    expect(await preview('CS-I03')).toMatchObject({
      status: 200,
      body: { result: { expectedRevenue: '250000', scopeMargin: '100000' } },
    })
    expect(await preview('CS-I04')).toMatchObject({
      status: 200,
      body: { result: { scopeMargin: '-50000' } },
    })
    expect(await preview('CS-I05')).toMatchObject({
      status: 200,
      body: { result: { status: 'unknown', reasonCode: 'UNIT_MAPPING_UNKNOWN' } },
    })
    const original = get('CS-I06').revenues!
    expect(original).toHaveLength(2)
    expect(original[1]!.revision.entityId).toBe(original[0]!.revision.entityId)
    expect(original[1]!.revision.parentRevisionId).toBe(original[0]!.revision.id)
    for (const item of original) {
      const raw = (
        await f.database.client.query<{ raw: string; source_hash: string }>(
          "select convert_from(raw_bytes,'UTF8') raw,source_hash from observation_revenue_imports where id=$1",
          [item.revision.sourceImportId],
        )
      ).rows[0]!
      expect(await f.deps.hasher.sha256Hex(raw.raw)).toBe(item.revision.sourceHash)
      expect(raw.source_hash).toBe(item.revision.sourceHash)
      expect(JSON.parse(raw.raw)).toEqual(item.revision.records)
      expect(item.revision.period).toEqual(get('CS-I06').plan.revision.fields.period)
      expect(item.revision.syntheticDependency).toBe(true)
      expect(item.revision.datumBasis).toBe('assumed')
    }
    expect(await preview('CS-I06', original[0]!.revision.id)).toMatchObject({
      status: 200,
      body: {
        result: { expectedRevenue: '280000', observedRevenue: null },
        revenue: { status: 'calculated', revenue: '250000', basis: 'assumed' },
      },
    })
    expect(await preview('CS-I06', original[1]!.revision.id)).toMatchObject({
      status: 200,
      body: {
        result: { observedRevenue: null },
        revenue: { status: 'calculated', revenue: '245000', basis: 'assumed' },
      },
    })
    const count = async () =>
      (
        await f.database.client.query(
          "select (select count(*)::int from observation_entities where record_kind='commercial_plan') plans,(select count(*)::int from observation_revisions where record_kind='commercial_plan') revisions,(select count(*)::int from observation_revenue_imports) imports,(select count(*)::int from audit_events) audits",
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ plans: 4, revisions: 6, imports: 2 })
    expect(
      await seedPresentationCommercialCases(f.deps, f.observationDeps, f.evidenceDeps, f.input),
    ).toEqual(prepared)
    expect(await count()).toEqual(before)
    const unmapped = get('CS-I05').plan.revision
    const edit = {
      recordKind: 'commercial_plan',
      serviceId: unmapped.serviceId,
      segmentRevisionId: unmapped.segmentRevisionId,
      definitionRevisionId: unmapped.definitionRevisionId,
      fields: { ...unmapped.fields, outcomeUnitsPerBillingUnit: '10' },
      syntheticDependency: true,
    }
    const changed = await callRoute(
      routes.observationRevise,
      f.request(`${base}/observations`, 'POST', {
        dataMode: 'demo',
        entityId: unmapped.entityId,
        expectedRevisionId: unmapped.id,
        expectedGeneration: 1,
        fields: edit,
      }),
      { organizationId: f.input.organizationId },
    )
    expect(changed).toMatchObject({ status: 201 })
    const revisionId = (changed.body as { revision: { id: string } }).revision.id
    expect(
      await callRoute(
        routes.commercialPreview,
        f.request(`${base}/commercial-plans/${revisionId}/preview?dataMode=demo`),
        { organizationId: f.input.organizationId, revisionId },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        result: {
          status: 'calculated',
          unit: 'account',
          deliveredUnits: '100',
          effectiveCompletionUnits: '1000',
          costPerEffectiveCompletion: '150',
          expectedRevenue: '280000',
        },
      },
    })
    expect(await preview('CS-I05')).toMatchObject({
      status: 200,
      body: { result: { status: 'unknown' } },
    })
    expect(
      await callRoute(
        routes.observationRevise,
        f.request(`${base}/observations`, 'POST', {
          dataMode: 'demo',
          entityId: unmapped.entityId,
          expectedRevisionId: unmapped.id,
          expectedGeneration: 1,
          fields: edit,
        }),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 409 })
    const fixed = get('CS-I06').revenueEvidence!
    const rightsRoutes = createEnterpriseEvidenceRoutes(f.evidenceDeps)
    expect(
      await callRoute(
        rightsRoutes.evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${fixed.source.id}/rights`, 'POST', {
          context: fixed.source.context,
          expected: { revisionId: fixed.rights.id, generation: 1 },
          review: {
            evidenceLocation: fixed.rights.evidenceLocation,
            permissions: { ...fixed.rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: null,
            restrictions: [],
          },
        }),
        { sourceRevisionId: fixed.source.id },
      ),
    ).toMatchObject({ status: 201 })
    const oldRevenue = original[0]!.revision
    expect(
      await callRoute(
        routes.observationRead,
        f.request(
          `${base}/observations/revenue_dataset/${oldRevenue.entityId}?dataMode=demo&revisionId=${oldRevenue.id}`,
        ),
        {
          organizationId: f.input.organizationId,
          recordKind: 'revenue_dataset',
          entityId: oldRevenue.entityId,
        },
      ),
    ).toMatchObject({ status: 200 })
    expect(await preview('CS-I06', oldRevenue.id)).toMatchObject({
      status: 403,
      body: { code: 'EVIDENCE_ACCESS_REVOKED' },
    })
  }, 60000)
  it('다른 업무의 정의·다른 기간·고객 범위·쓰기 권한 누락을 거부한다', async () => {
    f = await createPresentationFixture()
    const prepared = await seedPresentationCommercialCases(
      f.deps,
      f.observationDeps,
      f.evidenceDeps,
      f.input,
    )
    const p = prepared.find((row) => row.catalogKey === 'CS-I01')!.plan.revision
    const other = prepared.find((row) => row.catalogKey === 'CS-I05')!.plan.revision
    const routes = createEnterpriseObservationRoutes(f.observationDeps)
    const base = `/api/organizations/${f.input.organizationId}/enterprise`
    const fields = {
      recordKind: 'commercial_plan',
      serviceId: p.serviceId,
      segmentRevisionId: p.segmentRevisionId,
      definitionRevisionId: p.definitionRevisionId,
      fields: p.fields,
      syntheticDependency: true,
    }
    const create = (value: unknown) =>
      callRoute(
        routes.observationRevise,
        f.request(`${base}/observations`, 'POST', {
          dataMode: 'demo',
          fields: value,
          expectedGeneration: 0,
          expectedRevisionId: null,
        }),
        { organizationId: f.input.organizationId },
      )
    expect(
      await create({ ...fields, definitionRevisionId: other.definitionRevisionId }),
    ).toMatchObject({ status: 404 })
    expect(
      await create({
        ...fields,
        fields: { ...p.fields, period: { ...p.fields.period, end: '2026-12-01T00:00:00+09:00' } },
      }),
    ).toMatchObject({ status: 422, body: { code: 'COMPARISON_SCOPE_MISMATCH' } })
    expect(
      await callRoute(
        routes.commercialPreview,
        f.request(`${base}/commercial-plans/${p.id}/preview?dataMode=customer`),
        { organizationId: f.input.organizationId, revisionId: p.id },
      ),
    ).toMatchObject({ status: 404 })
    await f.role('viewer')
    expect(await create(fields)).toMatchObject({ status: 403 })
    await expect(
      seedPresentationCommercialCases(f.deps, f.observationDeps, f.evidenceDeps, f.input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  }, 60000)
  it('계산 중 처리 권한이 바뀌면 반환 직전 재확인으로 결과를 차단한다', async () => {
    f = await createPresentationFixture()
    const prepared = await seedPresentationCommercialCases(
      f.deps,
      f.observationDeps,
      f.evidenceDeps,
      f.input,
    )
    const item = prepared.find((row) => row.catalogKey === 'CS-I06')!
    const fixed = item.revenueEvidence!
    const original = f.observationDeps.unitOfWork
    let snapshots = 0
    const unitOfWork: EnterpriseObservationUnitOfWork = {
      run: original.run.bind(original),
      writeSnapshot: original.writeSnapshot.bind(original),
      readSnapshot: async (work) => {
        const value = await original.readSnapshot(work)
        if (++snapshots === 1) {
          const rights = createEnterpriseEvidenceRoutes(f.evidenceDeps)
          expect(
            await callRoute(
              rights.evidenceReviewRights,
              f.request(`/api/enterprise/evidence/sources/${fixed.source.id}/rights`, 'POST', {
                context: fixed.source.context,
                expected: { revisionId: fixed.rights.id, generation: 1 },
                review: {
                  evidenceLocation: fixed.rights.evidenceLocation,
                  permissions: { ...fixed.rights.permissions, process: 'denied' },
                  validFrom: null,
                  validUntil: null,
                  attribution: null,
                  restrictions: [],
                },
              }),
              { sourceRevisionId: fixed.source.id },
            ),
          ).toMatchObject({ status: 201 })
        }
        return value
      },
    }
    const routes = createEnterpriseObservationRoutes({ ...f.observationDeps, unitOfWork })
    expect(
      await callRoute(
        routes.commercialPreview,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/commercial-plans/${item.plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${item.revenues![0]!.revision.id}`,
        ),
        { organizationId: f.input.organizationId, revisionId: item.plan.revision.id },
      ),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(snapshots).toBe(1)
  }, 60000)
})
