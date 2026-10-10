import { describe, expect, it } from 'vitest'
import { DecisionServiceQualityBindings } from '@/application/enterprise/use-cases/decision-service-quality-bindings'
import { decisionServiceQualityBindingCodec } from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import { createDecisionQualityBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import { randomUUID } from 'node:crypto'

describe('D02 품질 그래프의 실제 SQL·HTTP 연결', () => {
  it('정책 등록·철회의 HTTP 재전송은 추가 개정을 쓰지 않으며 현재 권한을 확인합니다', async () => {
    const f = await createDecisionQualityBrowserFixture()
    try {
      const { scope } = f.bootstrap
      const params = { organizationId: scope.organizationId }
      const base = `/api/organizations/${scope.organizationId}/enterprise/service-quality-bindings`
      const policy = f.qualitySetup.qualityRegistration
      const fields = {
        dataMode: 'demo',
        serviceRevisionId: policy.binding.serviceRevisionId,
        definitionKey: policy.binding.definitionKey,
        definitionRevisionId: policy.binding.definitionRevisionId,
        requirementRevisionId: policy.binding.requirementRevisionId,
        reason: policy.binding.reason,
      }
      const key = randomUUID()
      const register = () =>
        callRoute(
          f.workspaceRoutes.qualityBindingRegister,
          f.f.request(base, 'POST', fields, key),
          params,
        )
      const saved = await register()
      expect(saved.status, JSON.stringify(saved.body)).toBe(201)
      expect((await register()).body).toEqual(saved.body)
      const injected = await callRoute(
        f.workspaceRoutes.qualityBindingRegister,
        f.f.request(base, 'POST', { ...fields, qualityRate: '0.99' }),
        params,
      )
      expect(injected.status).toBe(400)
      const withdrawKey = randomUUID()
      const withdraw = () =>
        callRoute(
          f.workspaceRoutes.qualityBindingWithdraw,
          f.f.request(
            `${base}/${policy.binding.id}/withdraw`,
            'POST',
            {
              dataMode: 'demo',
              expectedStateRevisionId: policy.state.id,
              expectedGeneration: policy.state.revisionNo,
              reason: '정책 중지 시연',
            },
            withdrawKey,
          ),
          { ...params, bindingRevisionId: policy.binding.id },
        )
      const withdrawn = await withdraw()
      expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(201)
      expect((await withdraw()).body).toEqual(withdrawn.body)
      expect((await register()).status).not.toBe(201)
      const states = await f.f.database.client.query<{ n: number }>(
        'select count(*)::integer as n from enterprise_service_quality_binding_states',
      )
      expect(states.rows[0]?.n).toBe(2)
      await f.f.database.client.query(
        "update memberships set roles=ARRAY['viewer'] where organization_id=$1",
        [scope.organizationId],
      )
      expect((await withdraw()).status).toBe(403)
    } finally {
      await f.close()
    }
  })
  it('G05 모델 없이 기준안 93%와 누락을 조회하고 정책 철회 뒤 수치를 제거합니다', async () => {
    const f = await createDecisionQualityBrowserFixture()
    try {
      const { scope, caseId, evaluationRunId } = f.bootstrap
      const params = { organizationId: scope.organizationId, caseId }
      const base = `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}`
      const query = `dataMode=demo&evaluationRunId=${evaluationRunId}`
      const read = () =>
        callRoute(f.workspaceRoutes.decisionWorkspaceRead, f.f.request(`${base}?${query}`), params)
      const first = await read()
      expect(first.status, JSON.stringify(first.body)).toBe(200)
      const view = first.body as DecisionWorkspaceDto
      const baseline = view.table.find(
        (point) => point.alternativeRevisionId === view.summary.baselineAlternativeRevisionId,
      )!
      expect(baseline.quality.value).toBe('0.93')
      expect(baseline.quality.measurement?.counts).toMatchObject({
        evaluated: '99000',
        jointPassed: '92070',
        missing: '1000',
      })
      expect(baseline.quality.sourceBasis?.state).toBe('active')
      expect(
        view.table
          .filter((point) => point.alternativeRevisionId !== baseline.alternativeRevisionId)
          .every((point) => point.quality.value === null),
      ).toBe(true)
      expect(
        await f.unitOfWork.readSnapshot((tx) =>
          tx.analysisModels!.getByEvaluation(scope, evaluationRunId),
        ),
      ).toBeNull()
      const detail = await callRoute(
        f.workspaceRoutes.decisionGraphDetailRead,
        f.f.request(`${base}/graphs/G04/details?${query}&pointId=${baseline.pointId}`),
        { ...params, graphId: 'G04' },
      )
      expect(detail.status).toBe(200)
      expect((detail.body as DecisionWorkspaceGraphDetailDto).point.quality).toEqual(
        baseline.quality,
      )
      const policy = f.qualitySetup.qualityRegistration
      await new DecisionServiceQualityBindings({
        ...f.deps,
        codec: decisionServiceQualityBindingCodec,
      }).withdraw(f.context, {
        scope,
        bindingRevisionId: policy.binding.id,
        expectedStateRevisionId: policy.state.id,
        expectedGeneration: policy.state.revisionNo,
        reason: '시연 품질 정의 적용 중지',
      })
      const withdrawn = await read()
      expect(withdrawn.status).toBe(200)
      const after = (withdrawn.body as DecisionWorkspaceDto).table.find(
        (point) => point.alternativeRevisionId === baseline.alternativeRevisionId,
      )!
      expect(after.quality.value).toBeNull()
      expect(after.quality.measurement?.reasonCodes).toContain('QUALITY_POLICY_WITHDRAWN')
      expect(after.quality.sourceBasis?.fingerprint).not.toBe(
        baseline.quality.sourceBasis?.fingerprint,
      )
      expect((withdrawn.body as DecisionWorkspaceDto).basis).toEqual(view.basis)
    } finally {
      await f.close()
    }
  })
})
