import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ReadResourceUsageSummary } from '@/application/enterprise/use-cases/read-resource-usage-summary'
import { createEnterpriseResourceUsageSummaryRoute } from '@/infrastructure/http/routes/enterprise-resource-usage-summary-api'
import { createEnterpriseAssumptionDocumentRoute } from '@/infrastructure/http/routes/enterprise-assumption-documents-api'
import { seedPresentationResourceCases } from '@/infrastructure/enterprise/presentation-resource-seed'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'

describe('여섯 자원 사례의 실제 API·DB 준비', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeEach(async () => {
    f = await createPresentationFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  it('배부 보존·용량 초과·정책 개정과 반복 준비를 실제 저장 결과로 확인한다', async () => {
    const first = await seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input)
    expect(first).toHaveLength(6)
    const get = (key: string) => first.find((row) => row.catalogKey === key)!
    const amounts = (key: string, index = 0) =>
      get(key).allocations[index]!.result.allocations.map((row) => row.amount.amount.toString())
    expect(amounts('CS-D01').sort()).toEqual(['300000', '600000'])
    expect(get('CS-D01').allocations[0]!.result.unallocated.amount.toString()).toBe('100000')
    expect(amounts('CS-D02').sort()).toEqual(['200000', '300000', '500000'])
    expect(amounts('CS-D03')).toEqual(['34', '34', '33'])
    expect(get('CS-D04').pool.revision.costLines[0]?.cost).toMatchObject({
      status: 'calculated',
      value: { currency: 'KRW' },
    })
    expect(amounts('CS-D06').sort()).toEqual(['400000', '600000'])
    expect(amounts('CS-D06', 1).sort()).toEqual(['400000', '600000'])
    expect(get('CS-D06').allocations[1]?.revision).toMatchObject({
      parentRevisionId: get('CS-D06').allocations[0]?.revision.id,
      revisionNo: 2,
    })
    const busy = get('CS-D05')
    const context = {
      actor: await f.deps.currentActor.current(),
      requestId: 'presentation-resource-read',
      now: f.deps.requestNow(),
    }
    const view = await new ReadResourceUsageSummary(f.deps.unitOfWork).execute(context, {
      scope: f.input,
      poolRevisionId: busy.pool.revision.id,
      usageRevisionIds: busy.usages.map((row) => row.id),
    })
    expect(JSON.parse(JSON.stringify(view))).toMatchObject({
      result: {
        demand: '110',
        reservation: '110',
        actual: null,
        capacity: '100',
        capacityStatus: 'violated',
        technicalSloValidated: false,
      },
    })
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from enterprise_resource_pools) pools,' +
            '(select count(*)::int from enterprise_resource_usage_sources) usages,' +
            '(select count(*)::int from enterprise_evidence_sources) sources,' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ pools: 6, usages: 4, sources: 4 })
    expect(await seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input)).toEqual(first)
    expect(await count()).toEqual(before)

    const fixed = busy.evidence[0]!
    const raw = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.readCaptureBytes(
        fixed.evidence.context,
        fixed.capture.id,
        f.evidenceDeps.clock.now(),
      ),
    )
    expect(raw).not.toBeNull()
    expect(JSON.parse(new TextDecoder().decode(raw!))).toMatchObject({
      unit: 'gpu_hour',
      boundary: expect.stringContaining('60 GPU시간'),
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
    })
    expect(await f.deps.hasher.sha256Hex(new TextDecoder().decode(raw!))).toBe(
      fixed.capture.capture.mode === 'stored' ? fixed.capture.capture.rawBytesHash : null,
    )
    const summary = createEnterpriseResourceUsageSummaryRoute(f.deps)
    const body = {
      dataMode: 'demo',
      poolRevisionId: busy.pool.revision.id,
      usageRevisionIds: busy.usages.map((row) => row.id),
    }
    const sendSummary = (value = body) =>
      callRoute(
        summary,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/resource-usage-summaries`,
          'POST',
          value,
        ),
        { organizationId: f.input.organizationId },
      )
    expect(await sendSummary()).toMatchObject({
      status: 200,
      body: JSON.parse(JSON.stringify(view)),
    })
    expect(
      await sendSummary({
        ...body,
        usageRevisionIds: [body.usageRevisionIds[0]!, body.usageRevisionIds[0]!],
      }),
    ).toMatchObject({ status: 422 })
    expect(
      await sendSummary({ ...body, poolRevisionId: get('CS-D01').pool.revision.id }),
    ).toMatchObject({ status: 404 })
    const document = createEnterpriseAssumptionDocumentRoute(f.evidenceDeps)
    const documentBody = {
      context: fixed.evidence.context,
      sourceRevisionId: fixed.source.id,
      rightsRevisionId: fixed.rights.id,
      document: new TextDecoder().decode(raw!),
      fields: {
        obtainedBy: 'estimated',
        method: '계획 입력',
        population: fixed.evidence.population,
        measurementBoundary: fixed.evidence.measurementBoundary,
        originalUnit: 'gpu_hour',
        completeness: 'complete',
        missingScope: null,
        referenceRevisionId: null,
        syntheticDependency: true,
      },
    }
    const sendDocument = (value: unknown = documentBody) =>
      callRoute(document, f.request('/api/enterprise/evidence/assumption-documents', 'POST', value))
    expect(
      await sendDocument({
        ...documentBody,
        context: { ...documentBody.context, dataMode: 'customer' },
      }),
    ).toMatchObject({ status: 422 })
    expect(await sendDocument({ ...documentBody, document: '가'.repeat(90000) })).toMatchObject({
      status: 422,
    })
    await f.role('viewer')
    expect(await sendDocument()).toMatchObject({ status: 403 })
    await expect(
      seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
