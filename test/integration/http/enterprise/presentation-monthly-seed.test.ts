import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationMonthlyObservations } from '@/infrastructure/enterprise/presentation-monthly-seed'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'

describe('업무별 월간 관측의 정상 수입·확정·정정', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('12개 업무×3개월의 비용·토큰·품질·공수와 결측을 구분한다', async () => {
    f = await createPresentationFixture()
    let clockAt = '2026-10-16T00:00:00.000Z'
    const now = () => new Date(clockAt)
    const deps = { ...f.deps, requestNow: now }
    const observationDeps = { ...f.observationDeps, requestNow: now }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const tcaDeps = { ...f.tcaDeps, requestNow: now }
    const rows = await seedPresentationMonthlyObservations(
      deps,
      observationDeps,
      evidenceDeps,
      tcaDeps,
      f.input,
    )
    expect(rows).toHaveLength(36)
    expect(new Set(rows.map((row) => `${row.serviceKey}:${row.month}`)).size).toBe(36)
    const get = (serviceKey: string, month = '2026-09') =>
      rows.find((row) => row.serviceKey === serviceKey && row.month === month)!
    expect(get('U01').costs.actual!.evaluation.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1200000' },
    })
    expect(get('U02').costs.planned.evaluation.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1000000' },
    })
    expect(get('U02').costs.actual!.evaluation.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '800000' },
    })
    expect(get('U02').actualQuality!.revision.records).toMatchObject([
      { populationCount: '200000', qualityPassedCount: '170000' },
    ])
    expect(get('U05').costs.corrected!.ledger.revision.parentRevisionId).toBe(
      get('U05').costs.actual!.ledger.revision.id,
    )
    expect(get('U05').costs.actual!.evaluation.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1200000' },
    })
    expect(get('U05').costs.corrected!.evaluation.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1100000' },
    })
    expect(get('U06', '2026-08')).toMatchObject({
      actualQuality: null,
      actualLabor: null,
      costs: { actual: null, corrected: null },
      inputs: { actual: null },
    })
    const api = createEnterpriseObservationRoutes(observationDeps)
    for (const row of rows) {
      expect(row.outcome.definition.period.start).toBe(`${row.month}-01T00:00:00+09:00`)
      expect(row.inputs.planned.calls).toBe(((BigInt(row.inputs.demand) * 11n) / 10n).toString())
      expect(BigInt(row.inputs.planned.inputTokens)).toBe(
        BigInt(row.inputs.planned.calls) * BigInt(row.inputs.inputTokensPerCall),
      )
      expect(BigInt(row.inputs.planned.outputTokens)).toBe(
        BigInt(row.inputs.planned.calls) * BigInt(row.inputs.outputTokensPerCall),
      )
      for (const data of [
        row.plannedQuality,
        row.actualQuality,
        row.baselineLabor,
        row.actualLabor,
      ].filter((x) => x !== null)) {
        expect(data!.revision.definitionRevisionId).toBe(row.outcome.definition.id)
        expect(data!.revision.populationId).toBe(row.outcome.populationId)
        expect(data!.revision.provenance.syntheticDependency).toBe(true)
        expect(data!.revision.datumBasis).toBe('assumed')
      }
      expect(Date.parse(row.inputs.planOrigin.asOf)).toBeLessThan(
        Date.parse(row.outcome.period.start),
      )
      expect(Date.parse(row.costs.planned.evaluation.createdAt)).toBeGreaterThan(
        Date.parse(row.outcome.period.end),
      )
    }
    const sample = get('U02').actualQuality!
    expect(
      await callRoute(
        api.datasetRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/measurement-datasets/${sample.revision.id}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, revisionId: sample.revision.id },
      ),
    ).toMatchObject({
      status: 200,
      body: { outcome: { status: 'calculated', value: '170000', confidence: 'assumed' } },
    })
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from measurement_imports) imports,(select count(*)::int from tca_evaluations) evaluations,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ imports: 142, evaluations: 72 })
    clockAt = '2026-10-16T01:00:00.000Z'
    expect(
      await seedPresentationMonthlyObservations(
        deps,
        observationDeps,
        evidenceDeps,
        tcaDeps,
        f.input,
      ),
    ).toEqual(rows)
    expect(await count()).toEqual(before)
  }, 600000)
})
