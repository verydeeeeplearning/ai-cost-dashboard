import { describe, expect, it } from 'vitest'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { createAcceptanceAuthorizationFixture } from '../../../support/enterprise-acceptance/authorization-fixture'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

describe('V4 잔여 계약의 실제 HTTP 재현과 수정 제안', () => {
  it('[EE-FLOW-02 EE-FLOW-04 EE-MODEL-13] 기준안 누락 초안201와 고정 evaluation target201를 저장 bytes 보존과 함께 기록한다', async () => {
    const { f, caseView } = await createAcceptanceAuthorizationFixture()
    try {
      const decisionRoutes = createEnterpriseDecisionRoutes({
        ...f.dependencies,
        idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
        requestNow: () => new Date(f.time),
      })
      const path = '/api/organizations/' + ORG_ID + '/enterprise'
      const target = {
        type: 'service' as const,
        serviceId: f.service.service.id,
        serviceRevisionId: f.service.revision.id,
      }
      const fields: DecisionCaseFieldsDto = {
        name: '합성 기준안 누락 재현',
        purpose: '명시적 미입력 안내 계약 검증',
        decisionType: 'operating_model',
        ownerRole: '운영',
        targets: [target],
        period: f.period,
        currency: 'USD',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'missing',
        candidates: ['baseline', 'api'].map((key) => ({
          key,
          name: key,
          changeType: 'api',
          period: f.period,
          costCoverage: 'unknown',
          missingCostFields: ['boundary'],
          qualityRatio: null,
          outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
          components: [
            { target, execution: null, period: f.period, humanMinutes: null, costLines: [] },
          ],
          assumptions: [],
          evidence: [],
        })),
      }
      const evaluationRows = async () =>
        (
          await f.database.client.query<{
            id: string
            case_revision_id: string
            fingerprint: string
            payload: string
          }>(
            'select id,case_revision_id,fingerprint,payload::text from enterprise_decision_evaluations where case_revision_id=$1 order by id',
            [caseView.revision.id],
          )
        ).rows
      const before = await evaluationRows()
      expect(before).toHaveLength(1)
      const absent = await callRoute(
        decisionRoutes.casesCreate,
        f.request(path + '/decision-cases', 'POST', { dataMode: 'demo', ...fields }),
        { organizationId: ORG_ID },
      )
      expect(absent).toMatchObject({
        status: 201,
        body: {
          revision: { state: 'draft', baselineAlternativeRevisionId: null },
          readiness: {
            status: 'undetermined',
            reasonCode: 'BASELINE_MISSING',
            nextInput: { action: 'select_baseline_alternative' },
            fixedEvaluation: { status: 'blocked' },
          },
        },
      })
      const observationUnitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      const routes = createEnterpriseObservationRoutes({
        ...f.deps,
        unitOfWork: observationUnitOfWork,
        capabilities: enterpriseCapabilities({ measurements: true, values: true, revenue: true }),
        measurementParser: new EnterpriseMeasurementParser(),
        revenueParser: new EnterpriseRevenueParser(),
        recordObservationAudit: recordEnterpriseObservationAudit,
        idempotency: { ...f.deps.idempotency, unitOfWork: observationUnitOfWork },
        requestNow: () => new Date(f.time),
      })
      const condition = (targetRevisionId: string) =>
        callRoute(
          routes.observationRevise,
          f.request(path + '/observations', 'POST', {
            dataMode: 'demo',
            expectedRevisionId: null,
            expectedGeneration: 0,
            fields: {
              recordKind: 'review_condition',
              serviceId: f.service.service.id,
              targetRevisionId,
              condition: { kind: 'manual' },
            },
          }),
          { organizationId: ORG_ID },
        )
      const fixedEvaluationId = String(before[0]!.id)
      const actual = await condition(fixedEvaluationId)
      expect(actual.status).toBe(201)
      const supported = await condition(caseView.revision.id)
      expect(supported.status).toBe(201)
      expect(await evaluationRows()).toEqual(before)
      const signalCount = (
        await f.database.client.query(
          "select id from observation_revisions where record_kind='review_signal'",
        )
      ).rows.length
      expect(signalCount).toBe(0)
      await recordFollowup('residual-http-contracts', {
        dataMode: 'demo',
        syntheticDependency: true,
        customerAcceptance: false,
        missingBaselineDraft: {
          criterion: 'EE-FLOW-02',
          request: { dataMode: 'demo', ...fields },
          actual: absent,
          originalExpected: '기준안 없음은 미결정·다음 입력으로 남고 새 기준안 자동대체 없음',
          evidenceScope:
            'actual HTTP draft store with explicit missing-state/next-input; full browser journey remains separate',
        },
        fixedDecisionTarget: {
          criteria: ['EE-FLOW-04', 'EE-MODEL-13'],
          serviceId: f.service.service.id,
          caseRevisionId: caseView.revision.id,
          evaluationRunId: fixedEvaluationId,
          request: {
            recordKind: 'review_condition',
            serviceId: f.service.service.id,
            targetRevisionId: fixedEvaluationId,
            condition: { kind: 'manual' },
          },
          actual,
          supportedCaseRevision: supported,
          originalExpected:
            '고정 의사결정에 연결된 재검토 조건·신호 및 원인 멱등; 과거 결정 자동 변경 없음',
          evidenceScope:
            'same-service evaluation exists; target_revision now admits the same-service fixed evaluation; full signal journey is separate',
        },
        before,
        after: await evaluationRows(),
        signalCount,
        proposedOwnerFiles: [
          'src/application/enterprise/dtos/decisions.ts',
          'src/infrastructure/http/routes/enterprise-decisions-api.ts',
          'src/application/enterprise/use-cases/decisions.ts',
          'src/infrastructure/db/enterprise-observation-unit-of-work.ts',
        ],
      })
    } finally {
      await f.database.close()
    }
  }, 90_000)
})
