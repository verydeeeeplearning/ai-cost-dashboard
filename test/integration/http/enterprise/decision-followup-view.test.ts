import { afterEach, expect, it } from 'vitest'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import { createDecisionFollowupViewRoute } from '@/infrastructure/http/routes/enterprise-decision-followup-view-api'
import { createDecisionFollowupSqlFixture } from '../../../support/decision-followup-sql'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { PrepareSyntheticCompanySettings } from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import { createSyntheticCompanyTemplateProfile } from '@/infrastructure/enterprise/synthetic-company-template-profile'
import { syntheticCompanySettingsCodec } from '@/infrastructure/persistence/synthetic-company-settings-schema'

let fixture: Awaited<ReturnType<typeof createDecisionFollowupSqlFixture>> | undefined
afterEach(async () => {
  await fixture?.close()
  fixture = undefined
})

it('D04가 같은 선택·실행·비교를 명시 조회하고 저장 없이 복원하며 권한 회수 뒤 제한합니다', async () => {
  const f = (fixture = await createDecisionFollowupSqlFixture())
  const route = createDecisionFollowupViewRoute({
    ...f.deps,
    comparisons: f.services.comparisons,
    attributions: f.services.attributions,
    settings: new PrepareSyntheticCompanySettings({
      ...f.deps,
      evidence: {
        uow: f.f.evidenceUnitOfWork,
        clock: { now: () => f.f.getContext().now.toISOString() },
        ids: f.deps.ids,
        hasher: f.deps.hasher,
      },
      decisions: f.f.decisions,
      profiles: createSyntheticCompanyTemplateProfile(f.deps),
      codec: syntheticCompanySettingsCodec,
    }),
  })
  const path = `/api/organizations/${f.f.scope.organizationId}/enterprise/views/decision-cases/${f.f.caseId}/follow-up`
  const query = new URLSearchParams({ dataMode: 'demo', decisionRecordId: f.f.decision.id })
  const auditCount = async () =>
    (await f.f.f.database.client.query<{ n: number }>('select count(*)::int n from audit_events'))
      .rows[0]!.n
  const before = await auditCount()
  const read = () => callRoute(route, f.f.f.request(`${path}?${query}`), f.params)
  const unselected = await read()
  expect(unselected.status, JSON.stringify(unselected.body)).toBe(200)
  const initial = unselected.body as DecisionFollowupView
  expect(initial.comparisons.selected).toBeNull()
  expect(initial.comparisons.candidates.map((item) => item.id)).toContain(f.comparison.id)
  query.set('comparisonId', f.comparison.id)
  const fixed = await read()
  expect(fixed.status, JSON.stringify(fixed.body)).toBe(200)
  expect(fixed.headers.get('Cache-Control')).toBe('private, no-store')
  const view = fixed.body as DecisionFollowupView
  expect(view.selection.id).toBe(f.f.decision.id)
  expect(view.executionPlans).toHaveLength(1)
  expect(view.executionPlans[0]!.fields.state).toBe('in_progress')
  expect(view.comparisons.selected).toMatchObject({
    id: f.comparison.id,
    payloadHash: f.comparison.payloadHash,
    result: {
      cost: { status: 'calculated', delta: '-1000000' },
      outcome: { planned: '80', actual: '70' },
      execution: { appliedRatio: '0.6' },
      claimEligibility: { causalEffect: false, financeConfirmed: false },
    },
  })
  expect((await read()).body).toEqual(view)
  expect(await auditCount()).toBe(before)
  expect(
    (
      await callRoute(
        route,
        f.f.f.request(`${path}?${query}&comparisonId=${f.comparison.id}`),
        f.params,
      )
    ).status,
  ).toBe(400)
  await f.f.f.database.client.query(
    "update memberships set status='removed',removed_at=now() where user_id=$1",
    [USER_ID],
  )
  const denied = await read()
  expect(denied.status).toBe(404)
  expect(denied.body).not.toHaveProperty('comparisons')
})
