import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import type {
  DecisionWorkItemDto,
  DecisionWorkItemListDto,
} from '@/application/enterprise/dtos/decision-work-items'
describe('실제 작업 관리 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('관리 CAS·재전송·서버 정렬·종료 보호와 보류 재개를 저장합니다', async () => {
    f = await createWorkSignalFixture('service')
    const scope = f.bootstrap.scope
    const sourceFields = {
      recordKind: 'review_signal' as const,
      serviceId: f.serviceId,
      conditionRevisionId: f.condition.revision.id,
      targetRevisionId: f.targetRevisionId,
      causeKey: 'management-source',
      state: 'open' as const,
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    let source = await f.observations.revise(f.getContext(), {
      scope,
      fields: sourceFields,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const routes = createDecisionWorkItemRoutes(f.deps),
      base = `/api/organizations/${scope.organizationId}/enterprise/work-items`,
      params = { organizationId: scope.organizationId }
    const initial = await callRoute(
      routes.list,
      f.f.request(`${base}?dataMode=demo&limit=1`),
      params,
    )
    expect(initial.status, JSON.stringify(initial.body)).toBe(200)
    let item = (initial.body as DecisionWorkItemListDto).items[0]!
    const itemParams = { ...params, workItemId: item.workItemId },
      path = `${base}/${item.workItemId}`
    const manage = async (command: unknown, key = randomUUID(), expected = item) =>
      callRoute(
        routes.manage,
        f!.f.request(
          `${path}/manage`,
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: expected.revisionId,
            expectedGeneration: expected.generation,
            command,
            reason: '합성 검토 작업 관리입니다.',
          },
          key,
        ),
        itemParams,
      )
    const key = randomUUID(),
      before = item
    const assigned = await manage(
      { kind: 'assign', ownerRole: 'admin', assigneeUserId: USER_ID },
      key,
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    item = (assigned.body as { item: DecisionWorkItemDto }).item
    expect(item.assignmentStatus).toBe('assigned')
    expect(
      (await manage({ kind: 'assign', ownerRole: 'admin', assigneeUserId: USER_ID }, key, before))
        .body,
    ).toEqual(assigned.body)
    expect(
      (
        await manage(
          { kind: 'assign', ownerRole: 'admin', assigneeUserId: null },
          randomUUID(),
          before,
        )
      ).status,
    ).toBe(409)
    const due = await manage({
      kind: 'due',
      dueAt: new Date(f.getContext().now.getTime() - 1000).toISOString(),
    })
    expect(due.status).toBe(200)
    item = (due.body as { item: DecisionWorkItemDto }).item
    expect(item.priority.tier).toBe(0)
    const dismissed = await manage({ kind: 'state', state: 'dismissed' })
    expect(dismissed.status).toBe(200)
    item = (dismissed.body as { item: DecisionWorkItemDto }).item
    f.setNow(new Date(f.getContext().now.getTime() + 1000))
    source = await f.observations.revise(f.getContext(), {
      scope,
      fields: { ...sourceFields, state: 'acknowledged' },
      entityId: source.revision.entityId,
      expectedRevisionId: source.revision.id,
      expectedGeneration: source.generation,
    })
    const read = await callRoute(routes.read, f.f.request(`${path}?dataMode=demo`), itemParams)
    expect(read.status).toBe(200)
    item = (read.body as { item: DecisionWorkItemDto }).item
    expect(item.state).toBe('dismissed')
    expect(item.assigneeUserId).toBe(USER_ID)
    expect(item.dueAt).toBe((due.body as { item: DecisionWorkItemDto }).item.dueAt)
    const invalidState = await manage({
      kind: 'defer',
      deferUntil: new Date(f.getContext().now.getTime() + 3600000).toISOString(),
    })
    expect(invalidState.status).toBe(409)
    expect(invalidState.body).toMatchObject({ code: 'INVALID_CHANGE_SET_TRANSITION' })
    const reopened = await manage({ kind: 'state', state: 'open' })
    expect(reopened.status).toBe(200)
    item = (reopened.body as { item: DecisionWorkItemDto }).item
    const deferred = await manage({
      kind: 'defer',
      deferUntil: new Date(f.getContext().now.getTime() + 3600000).toISOString(),
    })
    expect(deferred.status).toBe(200)
    item = (deferred.body as { item: DecisionWorkItemDto }).item
    expect(item.state).toBe('waiting')
    expect(item.occurrence!.status).toBe('deferred')
    f.setNow(new Date(f.getContext().now.getTime() + 7200000))
    await f.observations.revise(f.getContext(), {
      scope,
      fields: { ...sourceFields, state: 'deferred' },
      entityId: source.revision.entityId,
      expectedRevisionId: source.revision.id,
      expectedGeneration: source.generation,
    })
    const resumed = await callRoute(routes.read, f.f.request(`${path}?dataMode=demo`), itemParams)
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200)
    item = (resumed.body as { item: DecisionWorkItemDto }).item
    expect(item.state).toBe('open')
    expect(item.occurrence!.status).toBe('active')
    const count = await f.f.database.client.query(
      'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from enterprise_work_signal_revisions) signals,(select count(*) from audit_events) audits',
    )
    const list = await callRoute(
      routes.list,
      f.f.request(`${base}?dataMode=demo&filter=mine`),
      params,
    )
    expect(list.status).toBe(200)
    expect((list.body as DecisionWorkItemListDto).summary.scope).toBe('authorized_work_items')
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from enterprise_work_signal_revisions) signals,(select count(*) from audit_events) audits',
        )
      ).rows,
    ).toEqual(count.rows)
    expect(
      (await callRoute(routes.list, f.f.request(`${base}?dataMode=demo&dataMode=customer`), params))
        .status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.list,
          f.f.request(
            `${base}?dataMode=demo&cursor=${encodeURIComponent(JSON.stringify({ fake: true }))}`,
          ),
          params,
        )
      ).status,
    ).toBe(400)
    const wrongAssignee = await manage({
      kind: 'assign',
      ownerRole: 'editor',
      assigneeUserId: randomUUID(),
    })
    expect(wrongAssignee.status).toBe(409)
    expect(wrongAssignee.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    await f.f.database.client.exec(
      "create function reject_work_item_audit() returns trigger language plpgsql as $$ begin if new.action='enterprise.work_item_managed' then raise exception 'fixture audit rejection';end if;return new;end;$$;create trigger reject_work_item_audit before insert on audit_events for each row execute function reject_work_item_audit()",
    )
    const current = await f.f.database.client.query(
      'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from enterprise_work_item_commands) receipts',
    )
    expect((await manage({ kind: 'due', dueAt: null })).status).toBe(500)
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) works,(select count(*) from enterprise_work_item_commands) receipts',
        )
      ).rows,
    ).toEqual(current.rows)
  }, 120000)
  it('페이지 cursor·부분 권리·탈퇴 담당자를 현재 서버 자료로 판정합니다', async () => {
    f = await createWorkSignalFixture('service')
    const scope = f.bootstrap.scope
    const sourceFields = {
      recordKind: 'review_signal' as const,
      serviceId: f.serviceId,
      conditionRevisionId: f.condition.revision.id,
      targetRevisionId: f.targetRevisionId,
      state: 'open' as const,
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    await f.observations.revise(f.getContext(), {
      scope,
      fields: {
        ...sourceFields,
        causeKey: 'sensitive',
        newEvaluationRunId: f.bootstrap.evaluationRunId,
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await f.observations.revise(f.getContext(), {
      scope,
      fields: { ...sourceFields, causeKey: 'visible' },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const otherCondition = await f.observations.revise(f.getContext(), {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId: f.serviceId,
        targetRevisionId: f.targetRevisionId,
        condition: {
          kind: 'deadline',
          dueAt: new Date(f.getContext().now.getTime() - 2000).toISOString(),
        },
      },
    })
    await f.observations.revise(f.getContext(), {
      scope,
      fields: {
        ...sourceFields,
        conditionRevisionId: otherCondition.revision.id,
        causeKey: 'second-item',
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const routes = createDecisionWorkItemRoutes(f.deps),
      base = `/api/organizations/${scope.organizationId}/enterprise/work-items`,
      params = { organizationId: scope.organizationId }
    const first = (
      await callRoute(routes.list, f.f.request(`${base}?dataMode=demo&limit=1`), params)
    ).body as DecisionWorkItemListDto
    expect(first.items).toHaveLength(1)
    expect(first.nextCursor).not.toBeNull()
    const second = (
      await callRoute(
        routes.list,
        f.f.request(
          `${base}?dataMode=demo&limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`,
        ),
        params,
      )
    ).body as DecisionWorkItemListDto
    expect(second.items).toHaveLength(1)
    expect(second.items[0]!.workItemId).not.toBe(first.items[0]!.workItemId)
    expect(second.nextCursor).toBeNull()
    const upperRead = await callRoute(
      routes.read,
      f.f.request(base + '/' + first.items[0]!.workItemId + '?dataMode=demo'),
      {
        organizationId: scope.organizationId.toUpperCase(),
        workItemId: first.items[0]!.workItemId.toUpperCase(),
      },
    )
    expect(upperRead.status).toBe(200)
    const item = first.items[0]!,
      itemParams = { ...params, workItemId: item.workItemId },
      path = `${base}/${item.workItemId}`
    const body = {
      dataMode: 'demo',
      expectedRevisionId: item.revisionId,
      expectedGeneration: item.generation,
      command: { kind: 'due', dueAt: null },
      reason: '수정 근거',
    }
    const key = randomUUID()
    expect(
      (await callRoute(routes.manage, f.f.request(`${path}/manage`, 'POST', body, key), itemParams))
        .status,
    ).toBe(200)
    const changed = await callRoute(
      routes.list,
      f.f.request(`${base}?dataMode=demo&limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`),
      params,
    )
    expect(changed.status).toBe(409)
    expect(changed.body).toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    expect(
      (
        await callRoute(
          routes.manage,
          f.f.request(
            `${path}/manage`,
            'POST',
            { ...body, actor: { kind: 'user', userId: USER_ID }, priority: 0 },
            randomUUID(),
          ),
          itemParams,
        )
      ).status,
    ).toBe(400)
    const member = randomUUID()
    await f.f.database.client.query(
      'insert into users(id,clerk_user_id,display_name) values($1,$2,$3)',
      [member, `work-item-${member}`, '합성 담당자'],
    )
    await f.f.database.client.query(
      "insert into memberships(organization_id,user_id,roles,status) values($1,$2,array['editor'],'active')",
      [scope.organizationId, member],
    )
    let detail = (await callRoute(routes.read, f.f.request(`${path}?dataMode=demo`), itemParams))
      .body as { item: DecisionWorkItemDto }
    const assigned = await callRoute(
      routes.manage,
      f.f.request(
        `${path}/manage`,
        'POST',
        {
          ...body,
          expectedRevisionId: detail.item.revisionId,
          expectedGeneration: detail.item.generation,
          command: { kind: 'assign', ownerRole: 'editor', assigneeUserId: member },
        },
        randomUUID(),
      ),
      itemParams,
    )
    expect(assigned.status).toBe(200)
    await f.f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [scope.organizationId, member],
    )
    detail = (await callRoute(routes.read, f.f.request(`${path}?dataMode=demo`), itemParams))
      .body as { item: DecisionWorkItemDto }
    expect(detail.item.assignmentStatus).toBe('assignee_inactive')
    const inactive = await callRoute(
      routes.manage,
      f.f.request(
        `${path}/manage`,
        'POST',
        {
          ...body,
          expectedRevisionId: detail.item.revisionId,
          expectedGeneration: detail.item.generation,
          command: { kind: 'assign', ownerRole: 'editor', assigneeUserId: member },
        },
        randomUUID(),
      ),
      itemParams,
    )
    expect(inactive.status).toBe(409)
    expect(inactive.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    const manager = new ManageDecisionWorkItems(f.deps),
      before = await manager.list(f.getContext(), { scope, limit: 1 })
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    const restricted = await callRoute(
      routes.list,
      f.f.request(`${base}?dataMode=demo&limit=25`),
      params,
    )
    expect(restricted.status).toBe(200)
    const partial = (restricted.body as DecisionWorkItemListDto).items.find(
      (row) => row.sourcesVisibility === 'partial',
    )!
    expect(partial).toBeDefined()
    expect(partial.occurrence).toBeNull()
    expect(partial.sources).toHaveLength(1)
    expect(partial.sources[0]!.newEvaluationRunId).toBeNull()
    expect(partial.title).toBe('자료 접근이 제한된 작업')
    expect(partial.priority.reasonCodes).not.toContain('POLICY_RISK')
    expect(partial.canManage).toBe(false)
    await expect(
      f.manager.read(f.getContext(), { scope, workItemId: partial.workItemId }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(
      (await callRoute(routes.manage, f.f.request(`${path}/manage`, 'POST', body, key), itemParams))
        .status,
    ).toBe(403)
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        manager.revalidateListInSnapshot(f!.getContext(), { scope, limit: 1 }, before, tx),
      ),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  }, 120000)
  it('원천 없는 legacy 작업도 불변 receipt로 직접 명령 재전송을 보존합니다', async () => {
    f = await createWorkSignalFixture('service')
    const scope = f.bootstrap.scope,
      id = randomUUID()
    await f.unitOfWork.writeSnapshot(async (tx) => {
      await tx.workflow!.insert({
        ...scope,
        id,
        kind: 'work_item',
        naturalKey: `legacy-work-${id}`,
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: f!.getContext().now.toISOString(),
        updatedAt: f!.getContext().now.toISOString(),
      })
      const unsigned = {
        ...scope,
        id: randomUUID(),
        entityId: id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1 as const,
        payloadHash: '0'.repeat(64),
        createdBy: USER_ID,
        createdAt: f!.getContext().now.toISOString(),
        kind: 'work_item' as const,
        caseRevisionId: null,
        evaluationRunId: null,
        decisionRecordId: null,
        syntheticDependency: true,
        fields: {
          state: 'open' as const,
          title: '합성 legacy 작업',
          ownerRole: 'enterprise-review',
          assigneeUserId: null,
          dueAt: null,
          deferUntil: null,
          reason: '합성 시연',
          signalKeys: [],
        },
      }
      const { enterpriseRevisionHash } = await import('@/application/enterprise/revision-hash')
      await tx.workflow!.appendRevision(scope, {
        revision: {
          ...unsigned,
          payloadHash: await enterpriseRevisionHash(unsigned, f!.deps.hasher),
        },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const manager = new ManageDecisionWorkItems(f.deps),
      detail = await manager.read(f.getContext(), { scope, workItemId: id })
    const input = {
      scope,
      workItemId: id,
      expectedRevisionId: detail.item.revisionId,
      expectedGeneration: detail.item.generation,
      command: { kind: 'state' as const, state: 'in_progress' as const },
      reason: 'legacy 관리',
      commandId: randomUUID(),
    }
    const saved = await manager.manage(f.getContext(), input)
    expect(saved.item.state).toBe('in_progress')
    expect(await manager.manage(f.getContext(), input)).toEqual(saved)
    expect(await f.unitOfWork.readSnapshot((tx) => tx.workSignals!.get(scope, id))).toBeNull()
  }, 120000)
})
