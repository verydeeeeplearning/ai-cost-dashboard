import { DrizzleDecisionWorkSignalStore } from '@/infrastructure/db/repositories/decision-work-signal-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { SQL } from 'drizzle-orm'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { createDecisionWorkSignalRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-signals-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { callRoute } from '../../../support/http'
import type { StoredDecisionWorkSignal } from '@/application/enterprise/ports/decision-work-signal-store'
import { USER_ID } from '../../../support/platform-db'
describe('신호 실제 저장·HTTP 명령', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('동일 원인 열 신호를 한 작업으로 묶고 보류·재개·권한 회수와 GET 무저장을 보존합니다', async () => {
    f = await createWorkSignalFixture()
    const { scope } = f.bootstrap
    let latest: StoredDecisionWorkSignal | null = null
    for (let i = 0; i < 10; i++) {
      const source = await f.observations.revise(f.getContext(), {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_signal',
          serviceId: f.serviceId,
          conditionRevisionId: f.condition.revision.id,
          targetRevisionId: f.targetRevisionId,
          causeKey: `stored-deadline-${i}`,
          state: 'open',
          newEvaluationRunId: null,
          syntheticDependency: true,
        },
      })
      latest = (await f.unitOfWork.readSnapshot((tx) => tx.workSignals!.list(scope, 99)))[0]!
      expect(latest.sources.some((s) => s.revisionId === source.revision.id)).toBe(true)
    }
    expect(latest!.generation).toBe(10)
    expect(latest!.sources).toHaveLength(10)
    expect(await f.unitOfWork.readSnapshot((tx) => tx.workSignals!.list(scope, 99))).toHaveLength(1)
    const notifications = await f.f.database.client.query<{ n: number }>(
      "select count(*)::int n from audit_events where action='enterprise.work_signal_changed' and details->'notify'='true'::jsonb",
    )
    expect(notifications.rows[0]!.n).toBe(1)
    const corruptResponse = new Proxy(f.f.database.db as unknown as PlatformDatabase, {
      get(target, key, receiver) {
        if (key === 'execute')
          return async (query: SQL) => {
            const result = await target.execute(query)
            return {
              ...result,
              rows: result.rows.map((row) => ({ ...row, payload_hash: 'f'.repeat(64) })),
            }
          }
        return Reflect.get(target, key, receiver)
      },
    })
    const reader = new DrizzleDecisionWorkSignalStore(corruptResponse)
    await expect(reader.get(scope, latest!.workItemId)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    await expect(reader.list(scope, 99)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const path = `/api/organizations/${scope.organizationId}/enterprise/work-signals/${latest!.workItemId}`
    const params = { organizationId: scope.organizationId, workItemId: latest!.workItemId }
    expect(
      (
        await callRoute(
          f.routes.read,
          f.f.request(`${path}?dataMode=demo&dataMode=customer`),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (await callRoute(f.routes.read, f.f.request(`${path}?dataMode=customer`), params)).status,
    ).toBe(404)
    const key = randomUUID(),
      body = {
        dataMode: 'demo',
        expectedRevisionId: latest!.workflowRevisionId,
        expectedGeneration: latest!.generation,
        deferUntil: new Date(f.getContext().now.getTime() + 3600000).toISOString(),
      }
    const disabled = createDecisionWorkSignalRoutes({
      ...f.deps,
      capabilities: enterpriseCapabilities({ measurements: true }),
    })
    const gated = await callRoute(
      disabled.defer,
      f.f.request(`${path}/defer`, 'POST', body, randomUUID()),
      params,
    )
    expect(gated.status).toBeGreaterThanOrEqual(400)
    const deferred = await callRoute(
      f.routes.defer,
      f.f.request(`${path}/defer`, 'POST', body, key),
      params,
    )
    expect(deferred.status, JSON.stringify(deferred.body)).toBe(200)
    expect((deferred.body as StoredDecisionWorkSignal).occurrence.status).toBe('deferred')
    expect(
      (await callRoute(f.routes.defer, f.f.request(`${path}/defer`, 'POST', body, key), params))
        .body,
    ).toEqual(deferred.body)
    const before = await f.f.database.client.query(
      'select (select count(*) from enterprise_workflow_revisions) revisions,(select count(*) from audit_events) audits',
    )
    for (let i = 0; i < 3; i++)
      expect(
        (await callRoute(f.routes.read, f.f.request(`${path}?dataMode=demo`), params)).status,
      ).toBe(200)
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) revisions,(select count(*) from audit_events) audits',
        )
      ).rows,
    ).toEqual(before.rows)
    f.setNow(new Date(f.getContext().now.getTime() + 7200000))
    await f.observations.revise(f.getContext(), {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_signal',
        serviceId: f.serviceId,
        conditionRevisionId: f.condition.revision.id,
        targetRevisionId: f.targetRevisionId,
        causeKey: 'stored-deadline-after-defer',
        state: 'open',
        newEvaluationRunId: null,
        syntheticDependency: true,
      },
    })
    const resumed = await f.manager.read(f.getContext(), { scope, workItemId: latest!.workItemId })
    expect(resumed.occurrence.status).toBe('active')
    expect(resumed.transition).toBe('resume')
    expect(resumed.notify).toBe(true)
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    expect(
      (await callRoute(f.routes.read, f.f.request(`${path}?dataMode=demo`), params)).status,
    ).toBe(403)
    expect(
      (await callRoute(f.routes.defer, f.f.request(`${path}/defer`, 'POST', body, key), params))
        .status,
    ).toBe(403)
  }, 120000)
  it('한 원천의 반복 개정은 현재 참조를 교체하고 128회 이후에도 이력을 보존합니다', async () => {
    f = await createWorkSignalFixture('service')
    const { scope } = f.bootstrap
    const fields = {
      recordKind: 'review_signal' as const,
      serviceId: f.serviceId,
      conditionRevisionId: f.condition.revision.id,
      targetRevisionId: f.targetRevisionId,
      causeKey: 'one-source-many-revisions',
      state: 'open' as const,
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    let source = await f.observations.revise(f.getContext(), {
      scope,
      fields,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const original = source.revision.id
    for (let i = 0; i < 129; i++) {
      f.setNow(new Date(f.getContext().now.getTime() + 1000))
      const state = (['acknowledged', 'deferred', 'open'] as const)[i % 3]!
      source = await f.observations.revise(f.getContext(), {
        scope,
        entityId: source.revision.entityId,
        fields: { ...fields, state },
        expectedRevisionId: source.revision.id,
        expectedGeneration: source.generation,
      })
    }
    const stored = (await f.unitOfWork.readSnapshot((tx) => tx.workSignals!.list(scope, 99)))[0]!
    expect(stored.sources).toHaveLength(1)
    expect(stored.sources[0]!.revisionId).toBe(source.revision.id)
    expect(stored.generation).toBe(130)
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.workSignals!.hasSource(scope, stored.workItemId, original),
      ),
    ).toBe(true)
    expect(
      (
        await f.f.database.client.query<{ n: number }>(
          'select count(*)::int n from enterprise_work_signal_revisions',
        )
      ).rows[0]!.n,
    ).toBe(130)
    const before = await f.f.database.client.query(
      'select (select count(*) from observation_revisions) sources,(select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
    )
    await f.f.database.client.exec(
      "create function reject_work_signal_audit() returns trigger language plpgsql as $$ begin if new.action='enterprise.work_signal_changed' then raise exception 'fixture audit rejection';end if;return new;end;$$; create trigger reject_work_signal_audit before insert on audit_events for each row execute function reject_work_signal_audit()",
    )
    f.setNow(new Date(f.getContext().now.getTime() + 1000))
    await expect(
      f.observations.revise(f.getContext(), {
        scope,
        entityId: source.revision.entityId,
        fields: { ...fields, state: 'acknowledged' },
        expectedRevisionId: source.revision.id,
        expectedGeneration: source.generation,
      }),
    ).rejects.toThrow()
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from observation_revisions) sources,(select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
        )
      ).rows,
    ).toEqual(before.rows)
    await expect(
      f.f.database.client.query(
        'update enterprise_work_signal_revisions set document=document where workflow_revision_id=$1',
        [stored.workflowRevisionId],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.f.database.client.query(
        'delete from enterprise_work_signal_revisions where workflow_revision_id=$1',
        [stored.workflowRevisionId],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  }, 180000)

  it('원천 process만 회수하면 기존 읽기는 유지하고 새 보류와 캐시 재전송은 거부합니다', async () => {
    f = await createWorkSignalFixture('evidence')
    const { scope } = f.bootstrap
    await f.observations.revise(f.getContext(), {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_signal',
        serviceId: f.serviceId,
        conditionRevisionId: f.condition.revision.id,
        targetRevisionId: f.targetRevisionId,
        causeKey: 'private-evidence-deadline',
        state: 'open',
        newEvaluationRunId: null,
        syntheticDependency: true,
      },
    })
    const stored = (await f.unitOfWork.readSnapshot((tx) => tx.workSignals!.list(scope, 99)))[0]!
    const path = `/api/organizations/${scope.organizationId}/enterprise/work-signals/${stored.workItemId}`
    const params = { organizationId: scope.organizationId, workItemId: stored.workItemId }
    const key = randomUUID(),
      body = {
        dataMode: 'demo',
        expectedRevisionId: stored.workflowRevisionId,
        expectedGeneration: stored.generation,
        deferUntil: new Date(f.getContext().now.getTime() + 3600000).toISOString(),
      }
    const beforeDefer = await callRoute(
      f.routes.defer,
      f.f.request(`${path}/defer`, 'POST', body, key),
      params,
    )
    expect(beforeDefer.status).toBe(200)
    const planning = f.planning!
    const review = new ReviewEnterpriseSourceRights({
      uow: { run: f.evidenceUnitOfWork.run.bind(f.evidenceUnitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const context = { ...scope, scope: 'organization' as const }
    const denied = await review.execute(
      f.context.actor,
      context,
      planning.privateSource.source.id,
      {
        ...planning.privateRights,
        permissions: { ...planning.privateRights.permissions, process: 'denied' },
      },
      { revisionId: planning.privateRights.id, generation: 1 },
    )
    const before = await f.f.database.client.query(
      'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
    )
    expect(
      (await callRoute(f.routes.read, f.f.request(`${path}?dataMode=demo`), params)).status,
    ).toBe(200)
    expect(
      (await callRoute(f.routes.defer, f.f.request(`${path}/defer`, 'POST', body, key), params))
        .status,
    ).toBe(422)
    const deferred = beforeDefer.body as StoredDecisionWorkSignal
    expect(
      (
        await callRoute(
          f.routes.defer,
          f.f.request(
            `${path}/defer`,
            'POST',
            {
              ...body,
              expectedRevisionId: deferred.workflowRevisionId,
              expectedGeneration: deferred.generation,
            },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).toBe(422)
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
        )
      ).rows,
    ).toEqual(before.rows)
    await review.execute(
      f.context.actor,
      context,
      planning.privateSource.source.id,
      {
        ...planning.privateRights,
        permissions: { ...planning.privateRights.permissions, read: 'denied', process: 'denied' },
      },
      { revisionId: denied.id, generation: 2 },
    )
    expect(
      (await callRoute(f.routes.read, f.f.request(`${path}?dataMode=demo`), params)).status,
    ).toBe(403)
  }, 120000)
})
