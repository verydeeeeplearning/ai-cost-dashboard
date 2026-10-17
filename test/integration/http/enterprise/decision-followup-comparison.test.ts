import { afterEach, describe, expect, it } from 'vitest'
import { createDecisionFollowupSqlFixture } from '../../../support/decision-followup-sql'
import { callRoute } from '../../../support/http'
import { recordDecisionFollowupValueFixture } from '../../../support/decision-followup-value-fixture'
import { randomUUID } from 'node:crypto'
describe('고정 적용 범위의 후속 비교 SQL·HTTP', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionFollowupSqlFixture>> | undefined
  afterEach(async () => {
    await fixture?.close()
  })
  it('실행 fact와 명시 coverage·원가·품질·공수를 고정하고 GET에서 쓰지 않습니다', async () => {
    fixture = await createDecisionFollowupSqlFixture({ redeployment: true })
    const { f, comparison, costs } = fixture
    expect(comparison.result.execution.appliedRatio).toBe('0.6')
    expect(comparison.result.cost).toMatchObject({
      status: 'calculated',
      planned: costs.expectedAdjusted,
      actual: costs.expectedActual,
      delta: '-1000000',
    })
    expect(comparison.result.outcome).toMatchObject({
      status: 'calculated',
      planned: '80',
      actual: '70',
      delta: '-10',
    })
    expect(comparison.result.quality).toMatchObject({ status: 'calculated', actual: '0.7' })
    expect(comparison.result.labor).toMatchObject({
      status: 'calculated',
      saved: '3000',
      cashSaving: null,
    })
    expect(comparison.result.redeployment).toMatchObject({
      status: 'calculated',
      availableMinutes: '3000',
      stageMinutes: { planned: '2000', assignment_confirmed: '1800', executed: '0', observed: '0' },
      syntheticDependency: true,
      actualResultStatus: 'planned_or_synthetic',
    })
    const before = await f.f.database.client.query<{ count: string }>(
      'select count(*)::text as count from audit_events',
    )
    const path = fixture.base + '/followup-comparisons/' + comparison.id + '?dataMode=demo'
    const read = await callRoute(fixture.routes.readComparison, f.f.request(path), {
      ...fixture.params,
      comparisonId: comparison.id,
    })
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body).toMatchObject({
      document: { id: comparison.id, payloadHash: comparison.payloadHash },
      currentRestrictions: [],
    })
    expect(
      (
        await f.f.database.client.query<{ count: string }>(
          'select count(*)::text as count from audit_events',
        )
      ).rows,
    ).toEqual(before.rows)
    await expect(
      f.f.database.client.query(
        'update enterprise_decision_followup_comparisons set payload_hash=payload_hash where id=$1',
        [comparison.id],
      ),
    ).rejects.toThrow()
    const value = await recordDecisionFollowupValueFixture(fixture)
    expect(value.attribution).toMatchObject({
      comparisonId: comparison.id,
      syntheticDependency: true,
      resolution: 'representative',
    })
    expect(
      (
        await callRoute(
          fixture.routes.createAttribution,
          f.f.request(value.path, 'POST', value.body, value.key),
          fixture.params,
        )
      ).body,
    ).toEqual(value.attribution)
    const duplicate = await value.prepare()
    const rejected = await callRoute(
      fixture.routes.createAttribution,
      f.f.request(value.path, 'POST', value.bodyFor(duplicate), randomUUID()),
      fixture.params,
    )
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(409)
    await expect(
      value.observations.revise(f.getContext(), {
        scope: f.scope,
        entityId: value.value.revision.entityId,
        expectedRevisionId: value.value.revision.id,
        expectedGeneration: value.value.generation,
        fields: {
          ...value.fields,
          effectKey: value.attribution.effectKey,
          duplicateResolution: 'representative',
          state: 'finance_confirmed',
        },
      }),
    ).rejects.toThrow()
  })
})
