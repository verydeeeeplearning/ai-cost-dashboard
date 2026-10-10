import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import type { DecisionModelCostPreview } from '@/application/enterprise/dtos/decision-model-cost-preview'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'

describe('고정 모델 대안의 native 비교 HTTP', () => {
  it('원천 숫자 없이 부분 비용·E1을 저장하고 E0·품질을 보존하며 재전송/조회는 추가 저장하지 않습니다', async () => {
    const f = await createDecisionPlanningBrowserFixture()
    try {
      const { scope, caseId, evaluationRunId } = f.bootstrap
      const params = { organizationId: scope.organizationId, caseId }
      const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}`
      const counts = async () =>
        (
          await f.f.database.client.query<{
            ledgers: number
            tca: number
            workflows: number
            audits: number
          }>(
            'select (select count(*)::int from tca_ledger_revisions) ledgers,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from enterprise_decision_evaluations) workflows,(select count(*)::int from audit_events) audits',
          )
        ).rows[0]!
      const before = await counts()
      const original = await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)
      const previewResponse = await callRoute(
        f.autoRoutes.modelCostsPreview,
        f.f.request(`${base}/model-costs?dataMode=demo&evaluationRunId=${evaluationRunId}`),
        params,
      )
      expect(previewResponse.status, JSON.stringify(previewResponse.body)).toBe(200)
      const preview = previewResponse.body as DecisionModelCostPreview
      expect(preview.startAvailable).toBe(true)
      expect(preview.model).not.toBeNull()
      const candidate = preview.model!.alternatives.find(
        (value) => !value.isBaseline && value.eligible,
      )!
      expect(candidate.cost.status).toBe('unknown')
      expect(candidate.unclassifiedFixedCost?.amount).toBe('1400000')
      expect(await counts()).toEqual(before)
      const body = {
        dataMode: 'demo',
        evaluationRunId,
        expectedCaseRevisionId: preview.model!.caseRevisionId,
        modelSourceManifestHash: preview.model!.sourceManifestHash,
        expectedProjectionHash: preview.model!.projectionHash,
      }
      const key = randomUUID()
      const freeze = () =>
        callRoute(
          f.autoRoutes.modelWorkflowFreeze,
          f.f.request(`${base}/evaluations/workflow/model-costs`, 'POST', body, key),
          params,
        )
      expect(
        (
          await callRoute(
            f.autoRoutes.modelWorkflowFreeze,
            f.f.request(`${base}/evaluations/workflow/model-costs`, 'POST', {
              ...body,
              amount: '1',
            }),
            params,
          )
        ).status,
      ).toBe(400)
      const saved = await freeze()
      expect(saved.status, JSON.stringify(saved.body)).toBe(201)
      const successor = saved.body as StoredDecisionWorkflowEvaluation
      expect(successor.id).not.toBe(evaluationRunId)
      const after = await counts()
      expect(after.ledgers - before.ledgers).toBe(1)
      expect(after.tca - before.tca).toBe(1)
      expect(after.workflows - before.workflows).toBe(1)
      expect((await freeze()).body).toEqual(saved.body)
      expect(await counts()).toEqual(after)
      expect(await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)).toEqual(
        original,
      )
      const viewResponse = await callRoute(
        f.workspaceRoutes.decisionWorkspaceRead,
        f.f.request(
          `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}?dataMode=demo&evaluationRunId=${successor.id}`,
        ),
        params,
      )
      expect(viewResponse.status, JSON.stringify(viewResponse.body)).toBe(200)
      const view = viewResponse.body as DecisionWorkspaceDto
      expect(
        view.table.find((value) => value.alternativeRevisionId === candidate.alternativeRevisionId)
          ?.cost,
      ).toMatchObject({
        status: 'unknown',
        knownPartial: candidate.cost.status === 'unknown' ? candidate.cost.knownPartial : undefined,
      })
      expect(
        view.table.find(
          (value) => value.alternativeRevisionId === view.summary.baselineAlternativeRevisionId,
        )?.quality.value,
      ).toBe('0.93')
      expect(view.modelCostOrigins).toEqual([
        expect.objectContaining({
          alternativeRevisionId: candidate.alternativeRevisionId,
          sourceEvaluationRunId: evaluationRunId,
          unclassifiedFixedCost: candidate.unclassifiedFixedCost,
        }),
      ])
      expect(view.freshness.dataThrough).toBeNull()
      expect(view.summary.fullTcaRanking).toBeNull()
      const nextPreview = await callRoute(
        f.autoRoutes.modelCostsPreview,
        f.f.request(`${base}/model-costs?dataMode=demo&evaluationRunId=${successor.id}`),
        params,
      )
      expect(nextPreview.status).toBe(200)
      expect(nextPreview.body).toMatchObject({
        model: null,
        startAvailable: false,
        applied: view.modelCostOrigins,
      })
      expect(await counts()).toEqual(after)
      await f.f.database.client.query(
        "update memberships set roles=ARRAY['viewer'] where organization_id=$1",
        [scope.organizationId],
      )
      expect((await freeze()).status).toBe(403)
      expect(await counts()).toEqual(after)
    } finally {
      await f.close()
    }
  }, 90000)
})
