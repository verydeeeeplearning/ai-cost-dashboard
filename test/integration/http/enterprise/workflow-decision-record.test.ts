import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import type { DecisionRecord } from '@/domain/enterprise/decision-case'

describe('workflow 고정 평가의 사용자 결정 기록', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('미확인 평가를 추천으로 승격하지 않고 선택·보류·기각과 재조회·멱등을 저장합니다', async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const fixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    expect(fixed!.document.result.selectionRecommended).toBe(false)
    const params = { organizationId: scope.organizationId, caseId }
    const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/decisions`
    let lastBody: unknown
    let lastKey = ''
    let previous: string | null = null
    for (const selectionType of ['select', 'defer', 'reject'] as const) {
      const body = {
        dataMode: scope.dataMode,
        expectedCaseRevisionId: fixed!.caseRevisionId,
        evaluationRunId,
        expectedCurrentDecisionRecordId: previous,
        selectionType,
        selectedAlternativeRevisionId:
          selectionType === 'select'
            ? fixed!.document.result.inputManifest.caseInput.alternativeRevisions[0]!.id
            : null,
        reason: '합성 시연의 사용자 판단입니다.',
        conditions: ['전체비용과 실현 효과는 미확인입니다.'],
      }
      const key = randomUUID()
      lastBody = body
      lastKey = key
      const saved = await callRoute(
        f.caseRoutes.decisionRecord,
        f.f.request(path, 'POST', body, key),
        params,
      )
      expect(saved.status).toBe(201)
      const record = saved.body as DecisionRecord
      const replay = await callRoute(
        f.caseRoutes.decisionRecord,
        f.f.request(path, 'POST', body, key),
        params,
      )
      expect(replay.status).toBe(201)
      expect(replay.body).toEqual(saved.body)
      const read = await callRoute(
        f.caseRoutes.decisionRecordRead,
        f.f.request(`${path}/${record.id}?dataMode=${scope.dataMode}`),
        { ...params, recordId: record.id },
      )
      expect(read.status).toBe(200)
      expect(read.body).toEqual(saved.body)
      previous = record.id
    }
    const rows = await f.f.database.client.query<{ n: number }>(
      'select count(*)::int as n from enterprise_decision_records',
    )
    expect(rows.rows[0]!.n).toBe(3)
    const wrongMode = await callRoute(
      f.caseRoutes.decisionRecordRead,
      f.f.request(`${path}/${previous}?dataMode=customer`),
      { ...params, recordId: previous! },
    )
    expect(wrongMode.status).toBe(404)
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    const deniedReplay = await callRoute(
      f.caseRoutes.decisionRecord,
      f.f.request(path, 'POST', lastBody, lastKey),
      params,
    )
    expect(deniedReplay.status).toBe(403)
    const deniedRead = await callRoute(
      f.caseRoutes.decisionRecordRead,
      f.f.request(`${path}/${previous}?dataMode=demo`),
      { ...params, recordId: previous! },
    )
    expect(deniedRead.status).toBe(403)
    expect(
      (
        await f.f.database.client.query<{ n: number }>(
          'select count(*)::int as n from enterprise_decision_records',
        )
      ).rows,
    ).toEqual(rows.rows)
    const unchanged = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    expect(unchanged!.document).toEqual(fixed!.document)
  })
})
