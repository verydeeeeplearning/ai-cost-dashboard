import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import { callRoute } from '../../../support/http'
import type {
  DecisionWorkItemDto,
  DecisionWorkItemListDto,
} from '@/application/enterprise/dtos/decision-work-items'

describe('작업 기한·보류의 offset 시각 저장', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>>
  beforeAll(async () => {
    f = await createWorkSignalFixture('service')
  })
  afterAll(async () => {
    await f?.close()
  })
  it('허용된 +09:00 입력을 같은 UTC 시각으로 정규화한 뒤 해시·저장·재조회한다', async () => {
    const { scope } = f.bootstrap
    const base = `/api/organizations/${scope.organizationId}/enterprise`
    const signal = await callRoute(
      f.observationRoutes.observationRevise,
      f.f.request(`${base}/observations`, 'POST', {
        dataMode: 'demo',
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_signal',
          serviceId: f.serviceId,
          targetRevisionId: f.targetRevisionId,
          conditionRevisionId: f.condition.revision.id,
          causeKey: 'offset-work-timestamp',
          state: 'open',
          newEvaluationRunId: null,
          syntheticDependency: true,
        },
      }),
      { organizationId: scope.organizationId },
    )
    expect(signal.status).toBe(201)
    const routes = createDecisionWorkItemRoutes(f.deps)
    const list = await callRoute(
      routes.list,
      f.f.request(`${base}/work-items?dataMode=demo&limit=50`),
      { organizationId: scope.organizationId },
    )
    const initial = (list.body as DecisionWorkItemListDto).items[0]!
    const params = { organizationId: scope.organizationId, workItemId: initial.workItemId }
    const path = `${base}/work-items/${initial.workItemId}`
    const expectedTime = new Date(f.getContext().now.getTime() + 86400000).toISOString()
    const offsetTime =
      new Date(Date.parse(expectedTime) + 9 * 3600000).toISOString().slice(0, -1) + '+09:00'
    const key = crypto.randomUUID()
    const dueBody = {
      dataMode: 'demo',
      expectedRevisionId: initial.revisionId,
      expectedGeneration: initial.generation,
      command: { kind: 'due', dueAt: offsetTime },
      reason: '동일 순간인 시간대 표현을 저장합니다.',
    }
    const due = await callRoute(
      routes.manage,
      f.f.request(`${path}/manage`, 'POST', dueBody, key),
      params,
    )
    expect(due.status, JSON.stringify(due.body)).toBe(200)
    const item = (due.body as { item: DecisionWorkItemDto }).item
    expect(item.dueAt).toBe(expectedTime)
    expect(
      (await callRoute(routes.manage, f.f.request(`${path}/manage`, 'POST', dueBody, key), params))
        .body,
    ).toEqual(due.body)
    const waiting = await callRoute(
      routes.manage,
      f.f.request(`${path}/manage`, 'POST', {
        dataMode: 'demo',
        expectedRevisionId: item.revisionId,
        expectedGeneration: item.generation,
        command: { kind: 'defer', deferUntil: offsetTime },
        reason: '보류 시각도 같은 저장 계약을 사용합니다.',
      }),
      params,
    )
    expect(waiting.status, JSON.stringify(waiting.body)).toBe(200)
    expect(waiting.body).toMatchObject({
      item: { state: 'waiting', dueAt: expectedTime, deferUntil: expectedTime },
    })
    expect(
      await callRoute(routes.read, f.f.request(`${path}?dataMode=demo`), params),
    ).toMatchObject({
      status: 200,
      body: { item: { dueAt: expectedTime, deferUntil: expectedTime } },
    })
  })
})
