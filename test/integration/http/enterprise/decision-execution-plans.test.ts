import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createDecisionExecutionRoutes } from '@/infrastructure/http/routes/enterprise-decision-execution-api'
import type { DecisionExecutionView } from '@/application/enterprise/dtos/decision-execution-plan'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { DecisionExecutionPlanRevision } from '@/domain/enterprise/decision-execution-plan'
describe('합성 실행 계획 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('고정 선택과 계획·적용 증거를 분리하고 충돌·정정·재전송을 보존합니다', async () => {
    f = await createWorkSignalFixture('service')
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const fixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    const caseRevision = await f.unitOfWork.readSnapshot((tx) =>
      tx.cases.getRevision(scope, fixed!.caseRevisionId),
    )
    const selection = await f.decisions.record(f.context, {
      scope,
      caseId,
      expectedCaseRevisionId: fixed!.caseRevisionId,
      logicalCommandId: randomUUID(),
      evaluationRunId,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: caseRevision!.alternativeRevisionIds[0]!,
      reason: '합성 실행안 선택',
      conditions: [],
    })
    const routes = createDecisionExecutionRoutes(f.deps),
      params = { organizationId: scope.organizationId, caseId },
      base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/execution-plans`
    const body = {
      dataMode: 'demo',
      decisionRecordId: selection.id,
      evaluationFingerprint: fixed!.document.fingerprint,
      fields: {
        ownerRole: 'admin',
        assigneeUserId: USER_ID,
        plannedStart: '2026-10-01T00:00:00.000Z',
        plannedEnd: '2026-10-02T00:00:00.000Z',
        targetDescription: '합성 업무 모델 적용',
        successCriteria: ['관측 종료'],
        rollbackCriteria: ['적용 실패'],
      },
    }
    const key = randomUUID(),
      created = await callRoute(routes.create, f.f.request(base, 'POST', body, key), params)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    let view = created.body as DecisionExecutionView
    expect(view.fields.state).toBe('planned')
    expect(view.observations).toEqual([])
    expect(
      (await callRoute(routes.create, f.f.request(base, 'POST', body, key), params)).body,
    ).toEqual(view)
    const planParams = { ...params, planId: view.planId },
      path = `${base}/${view.planId}`
    const transition = (state: string) =>
      callRoute(
        routes.transition,
        f!.f.request(
          path + '/transitions',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: view.revisionId,
            expectedGeneration: view.generation,
            state,
          },
          randomUUID(),
        ),
        planParams,
      )
    const record = (outcome: string, correctsObservationRevisionId: string | null = null) =>
      callRoute(
        routes.recordObservation,
        f!.f.request(
          path + '/observations',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: view.revisionId,
            expectedGeneration: view.generation,
            observation: {
              occurredAt: f!.context.now.toISOString(),
              outcome,
              description: '합성 적용 사건',
              correctsObservationRevisionId,
            },
          },
          randomUUID(),
        ),
        planParams,
      )
    expect((await transition('applied')).status).toBe(409)
    const started = await transition('in_progress')
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    view = started.body as DecisionExecutionView
    expect((await transition('applied')).status).toBe(409)
    const partial = await record('partial')
    expect(partial.status, JSON.stringify(partial.body)).toBe(201)
    view = partial.body as DecisionExecutionView
    await expect(
      f.unitOfWork.writeSnapshot(async (tx) => {
        const prior = (await tx.workflow!.getRevision(
          scope,
          view.revisionId,
        )) as DecisionExecutionPlanRevision
        const unsigned = {
          ...prior,
          id: randomUUID(),
          revisionNo: view.generation + 1,
          parentRevisionId: prior.id,
          fields: { ...prior.fields, state: 'applied' as const },
        }
        await tx.workflow!.appendRevision(scope, {
          revision: {
            ...unsigned,
            payloadHash: await enterpriseRevisionHash(unsigned, f!.deps.hasher),
          },
          expectedRevisionId: prior.id,
          expectedGeneration: view.generation,
        })
      }),
    ).rejects.toThrow()
    await expect(
      f.observations.read(f.context, {
        scope,
        recordKind: 'execution_observation',
        revisionId: view.observations[0]!.id,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CHANGE_SET_TRANSITION' })
    const counts = async () =>
      (
        await f!.f.database.client.query(
          'select (select count(*)::int from enterprise_workflow_revisions) plans,(select count(*)::int from observation_revisions) observations,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    await f.f.database.client.query(
      "create function reject_execution_audit() returns trigger language plpgsql as $$begin if NEW.action='enterprise.execution_plan_changed' then raise exception 'execution audit rejected';end if;return NEW;end$$",
    )
    await f.f.database.client.query(
      'create trigger reject_execution_audit before insert on audit_events for each row execute function reject_execution_audit()',
    )
    const beforeFailure = await counts()
    expect((await record('applied')).status).toBe(500)
    expect(await counts()).toEqual(beforeFailure)
    await f.f.database.client.query('drop trigger reject_execution_audit on audit_events')
    expect((await transition('applied')).status).toBe(409)
    const applied = await record('applied')
    expect(applied.status, JSON.stringify(applied.body)).toBe(201)
    view = applied.body as DecisionExecutionView
    const appliedState = await transition('applied')
    expect(appliedState.status, JSON.stringify(appliedState.body)).toBe(200)
    view = appliedState.body as DecisionExecutionView
    const original = view.observations.at(-1)!
    const corrected = await record('failed', original.id)
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(201)
    view = corrected.body as DecisionExecutionView
    expect(view.observations).toContainEqual(original)
    const failed = await transition('failed')
    expect(failed.status, JSON.stringify(failed.body)).toBe(200)
    view = failed.body as DecisionExecutionView
    expect(view.completedMeans).toBe('observation_finished_not_benefit_achieved')
    const read = await callRoute(routes.read, f.f.request(path + '?dataMode=demo'), planParams)
    expect(read.body).toEqual(view)
    expect(
      (
        await callRoute(
          routes.transition,
          f.f.request(
            path + '/transitions',
            'POST',
            {
              dataMode: 'demo',
              expectedRevisionId:
                created.body && (created.body as DecisionExecutionView).revisionId,
              expectedGeneration: 1,
              state: 'cancelled',
            },
            randomUUID(),
          ),
          planParams,
        )
      ).status,
    ).toBe(409)
    expect(
      (
        await callRoute(
          routes.create,
          f.f.request(base, 'POST', { ...body, approved: true }, randomUUID()),
          params,
        )
      ).status,
    ).toBe(400)
    const restarted = await transition('in_progress')
    expect(restarted.status, JSON.stringify(restarted.body)).toBe(200)
    view = restarted.body as DecisionExecutionView
    const reapplied = await record('applied')
    expect(reapplied.status, JSON.stringify(reapplied.body)).toBe(201)
    view = reapplied.body as DecisionExecutionView
    for (const state of ['applied', 'observing']) {
      const changed = await transition(state)
      expect(changed.status, JSON.stringify(changed.body)).toBe(200)
      view = changed.body as DecisionExecutionView
    }
    expect((await transition('completed')).status).toBe(409)
    const observed = await record('observed')
    expect(observed.status, JSON.stringify(observed.body)).toBe(201)
    view = observed.body as DecisionExecutionView
    const completed = await transition('completed')
    expect(completed.status, JSON.stringify(completed.body)).toBe(200)
    view = completed.body as DecisionExecutionView
    expect(view.completedMeans).toBe('observation_finished_not_benefit_achieved')
    expect((await transition('rolled_back')).status).toBe(409)
    const rollback = await record('rolled_back')
    expect(rollback.status, JSON.stringify(rollback.body)).toBe(201)
    view = rollback.body as DecisionExecutionView
    const rolledBack = await transition('rolled_back')
    expect(rolledBack.status, JSON.stringify(rolledBack.body)).toBe(200)
    view = rolledBack.body as DecisionExecutionView
    expect(view.observations).toContainEqual(original)
    await f.decisions.record(f.context, {
      scope,
      caseId,
      expectedCaseRevisionId: fixed!.caseRevisionId,
      logicalCommandId: randomUUID(),
      evaluationRunId,
      expectedCurrentDecisionRecordId: selection.id,
      selectionType: 'select',
      selectedAlternativeRevisionId: caseRevision!.alternativeRevisionIds[0]!,
      reason: '합성 재검토 뒤 선택 갱신',
      conditions: [],
    })
    expect(
      (await callRoute(routes.create, f.f.request(base, 'POST', body, randomUUID()), params))
        .status,
    ).toBe(409)
    expect(
      (await callRoute(routes.read, f.f.request(path + '?dataMode=demo'), planParams)).body,
    ).toEqual(view)
    await f.f.role('viewer')
    expect(
      (await callRoute(routes.read, f.f.request(path + '?dataMode=demo'), planParams)).status,
    ).toBe(403)
    expect(
      (await callRoute(routes.create, f.f.request(base, 'POST', body, key), params)).status,
    ).toBe(403)
  })
})
