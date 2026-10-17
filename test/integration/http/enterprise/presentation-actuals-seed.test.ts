import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationMonthlyComparisons } from '@/infrastructure/enterprise/presentation-actuals-seed'
import { createPresentationCoverageFeed } from '@/infrastructure/enterprise/presentation-coverage-feed'
import { createPresentationFollowupDependencies } from '@/infrastructure/db/presentation-followup-dependencies'
import { seedPresentationMonthlyObservations } from '@/infrastructure/enterprise/presentation-monthly-seed'
import { createDecisionFollowupRoutes } from '@/infrastructure/http/routes/enterprise-decision-followup-api'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPresentationSeedCommands } from '@/infrastructure/enterprise/presentation-seed-commands'

describe('월 계획과 관측의 후속 비교 준비', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('비용·품질·정정·결측·기간 불일치를 실제 원천과 적용 범위로 구분한다', async () => {
    f = await createPresentationFixture()
    const now = () => new Date('2026-10-16T00:00:00.000Z')
    const deps = { ...f.deps, requestNow: now }
    const observationDeps = { ...f.observationDeps, requestNow: now }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const monthly = await seedPresentationMonthlyObservations(
      deps,
      observationDeps,
      evidenceDeps,
      { ...f.tcaDeps, requestNow: now },
      {
        ...f.input,
        selections: [
          { serviceKey: 'U01', month: '2026-09' },
          { serviceKey: 'U02', month: '2026-09' },
          { serviceKey: 'U05', month: '2026-09' },
          { serviceKey: 'U06', month: '2026-08' },
          { serviceKey: 'U07', month: '2026-08' },
          { serviceKey: 'U07', month: '2026-09' },
        ],
      },
    )
    const feed = createPresentationCoverageFeed(f.input)
    const followupDeps = createPresentationFollowupDependencies(
      f.database.db,
      deps,
      observationDeps,
      feed,
    )
    const input = { ...f.input, monthly }
    const result = await seedPresentationMonthlyComparisons(
      deps,
      followupDeps,
      evidenceDeps,
      feed,
      input,
    )
    expect(result).toHaveLength(5)
    const get = (key: string) => result.find((row) => row.catalogKey === key)!
    expect(get('CS-G01').comparisons[0]!.result.cost).toMatchObject({
      status: 'calculated',
      planned: '1000000',
      actual: '1200000',
      delta: '200000',
      wholeTca: false,
    })
    expect(get('CS-G02').comparisons[0]!.result).toMatchObject({
      cost: { status: 'calculated', delta: '-200000' },
      quality: { status: 'calculated', planned: '0.95', actual: '0.85' },
      claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
    })
    const corrected = get('CS-G03').comparisons
    expect(corrected).toHaveLength(2)
    expect(corrected[0]!.result.cost).toMatchObject({ status: 'calculated', actual: '1200000' })
    expect(corrected[1]).toMatchObject({
      parentComparisonId: corrected[0]!.id,
      result: { cost: { status: 'calculated', actual: '1100000' } },
    })
    expect(get('CS-G04').comparisons[0]!.result.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'INCOMPLETE_SCOPE',
    })
    expect(get('CS-G05').comparisons[0]!.result.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'COMPARISON_SCOPE_MISMATCH',
    })
    for (const row of result) {
      expect(row.fact.fact.serviceKey).toBe(
        f.dataset.cases.find((item) => item.key === row.catalogKey)!.serviceKey,
      )
      const comparison = row.comparisons[0]!
      const read = await callRoute(
        createDecisionFollowupRoutes(followupDeps).readComparison,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${row.caseId}/followup-comparisons/${comparison.id}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, caseId: row.caseId, comparisonId: comparison.id },
      )
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      expect(row.coverage).toMatchObject({
        appliedCount: '1',
        targetCount: '1',
        countUnit: 'configuration',
      })
    }
    const count = async () =>
      (await f.database.client.query('select count(*)::int count from audit_events')).rows[0]
    const before = await count()
    expect(
      await seedPresentationMonthlyComparisons(deps, followupDeps, evidenceDeps, feed, input),
    ).toEqual(result)
    expect(await count()).toEqual(before)
    const commands = createPresentationSeedCommands(deps.hasher, input)
    const source = get('CS-G01').source
    await commands.send(
      createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
      `/api/enterprise/evidence/sources/${source.source.id}/rights`,
      { sourceRevisionId: source.source.id },
      {
        context: source.source.context,
        expected: { revisionId: source.rights.id, generation: 1 },
        review: {
          evidenceLocation: source.rights.evidenceLocation,
          permissions: { ...source.rights.permissions, process: 'denied' },
          validFrom: null,
          validUntil: null,
          attribution: null,
          restrictions: ['이 적용 원문의 새 처리를 중지했습니다.'],
        },
      },
      'monthly-application-process-denied',
      'CS-G01',
    )
    const stopped = await count()
    const first = get('CS-G01'),
      fixed = first.comparisons[0]!
    const {
      organizationId: _organizationId,
      caseId: _caseId,
      logicalCommandId: _logicalCommandId,
      ...selection
    } = fixed.selection
    void _organizationId
    void _caseId
    void _logicalCommandId
    await expect(
      commands.send(
        createDecisionFollowupRoutes(followupDeps).createComparison,
        `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${first.caseId}/followup-comparisons`,
        { organizationId: f.input.organizationId, caseId: first.caseId },
        { ...selection, producerEventKey: 'new-comparison-after-processing-denial' },
        'monthly-comparison-after-denial',
        'CS-G01',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(
      await callRoute(
        createDecisionFollowupRoutes(followupDeps).readComparison,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${first.caseId}/followup-comparisons/${fixed.id}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, caseId: first.caseId, comparisonId: fixed.id },
      ),
    ).toMatchObject({ status: 200 })
    await expect(
      seedPresentationMonthlyComparisons(deps, followupDeps, evidenceDeps, feed, input),
    ).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect(await count()).toEqual(stopped)
    await f.role('viewer')
    await expect(
      seedPresentationMonthlyComparisons(deps, followupDeps, evidenceDeps, feed, input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await count()).toEqual(stopped)
  }, 240000)
})
