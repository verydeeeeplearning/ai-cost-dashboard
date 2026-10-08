import { describe, expect, it } from 'vitest'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createBillingApiRoutes } from '@/infrastructure/http/routes/billing-api'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
import { createPaymentFollowupFixture } from '../../../support/enterprise-acceptance/payment-followup-fixture'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'
import { digest } from '../../../support/enterprise-acceptance/numeric-oracles'

describe('V14 후속: 실제 합성 청구 교체와 명시적 검토 신호', () => {
  it('[V14 C05 EE-FLOW-04] 새 청구 head와 원인 신호는 과거 승인·기준선·고정 평가 bytes를 변경하지 않는다', async () => {
    const ready = await createPaymentFollowupFixture()
    const { f, authorizationId, baselines, caseView } = ready
    try {
      const before = async () => ({
        runs: (
          await f.database.client.query(
            'select id,revision_id,input_hash,result_hash,manifest::text,result_document::text from calculation_runs order by id',
          )
        ).rows,
        baselines: (
          await f.database.client.query(
            'select id,status,snapshot::text from budget_baselines order by id',
          )
        ).rows,
        authorizations: (
          await f.database.client.query(
            'select id,payload_hash,payload::text from enterprise_portfolio_authorizations where id=$1',
            [authorizationId],
          )
        ).rows,
        evaluations: (
          await f.database.client.query(
            'select id,case_revision_id,fingerprint,payload::text from enterprise_decision_evaluations where case_revision_id=$1 order by id',
            [caseView.revision.id],
          )
        ).rows,
        portfolio: (
          await f.database.client.query(
            'select id,fingerprint,payload::text from enterprise_portfolio_evaluations where id=$1',
            [ready.evaluation.id],
          )
        ).rows,
      })
      const fixedBefore = await before()
      expect(fixedBefore.baselines).toEqual(baselines)
      expect(fixedBefore.runs.length).toBeGreaterThanOrEqual(2)
      const billing = createBillingApiRoutes(f.deps)
      const header =
        'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component'
      const upload = async (amount: string) => {
        const content = [
          header,
          'synthetic-acct,2026-10-01,2026-11-01,cost,synthetic-row,reported_cost,' +
            amount +
            ',USD,charge',
        ].join('\n')
        const response = await callRoute(
          billing.M5,
          f.request('/api/organizations/' + ORG_ID + '/billing/imports', 'POST', {
            provider: 'openai',
            fileName: 'synthetic-correction.csv',
            content,
          }),
          { organizationId: ORG_ID },
        )
        expect(response.status).toBe(201)
        return {
          content,
          response,
          detail: response.body as { import: { id: string; fileHash: string; status: string } },
        }
      }
      const first = await upload('20')
      const confirmed = await callRoute(
        billing.M7,
        f.request('/api/billing/imports/' + first.detail.import.id + '/confirm', 'POST', {
          fileHash: first.detail.import.fileHash,
          expectedCurrentImportIds: [],
        }),
        { importId: first.detail.import.id },
      )
      expect(confirmed).toMatchObject({ status: 200, body: { import: { status: 'confirmed' } } })
      const corrected = await upload('22')
      const replacement = await callRoute(
        billing.M7,
        f.request('/api/billing/imports/' + corrected.detail.import.id + '/confirm', 'POST', {
          fileHash: corrected.detail.import.fileHash,
          expectedCurrentImportIds: [first.detail.import.id],
          replace: true,
        }),
        { importId: corrected.detail.import.id },
      )
      expect(replacement).toMatchObject({ status: 200, body: { import: { status: 'confirmed' } } })
      const automaticSignals = (
        await f.database.client.query(
          "select id from observation_revisions where record_kind='review_signal'",
        )
      ).rows
      expect(automaticSignals).toHaveLength(0)
      const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      const observations = createEnterpriseObservationRoutes({
        ...f.deps,
        unitOfWork,
        capabilities: enterpriseCapabilities({ measurements: true, values: true, revenue: true }),
        measurementParser: new EnterpriseMeasurementParser(),
        revenueParser: new EnterpriseRevenueParser(),
        recordObservationAudit: recordEnterpriseObservationAudit,
        idempotency: { ...f.deps.idempotency, unitOfWork },
        requestNow: () => new Date(f.time),
      })
      const revise = async (fields: unknown) => {
        const response = await callRoute(
          observations.observationRevise,
          f.request('/api/organizations/' + ORG_ID + '/enterprise/observations', 'POST', {
            dataMode: 'demo',
            expectedRevisionId: null,
            expectedGeneration: 0,
            fields,
          }),
          { organizationId: ORG_ID },
        )
        expect(response.status).toBe(201)
        return response.body as ObservationViewDto
      }
      const condition = await revise({
        recordKind: 'review_condition',
        serviceId: f.service.service.id,
        targetRevisionId: caseView.revision.id,
        condition: { kind: 'evidence_event', event: 'corrected' },
      })
      // 8bfac331의 fields 계약을 명시적으로 호출한다. 공통 billing confirm 자동 callback 증거가 아니다.
      const fields = {
        recordKind: 'review_signal',
        serviceId: f.service.service.id,
        conditionRevisionId: condition.revision.id,
        targetRevisionId: caseView.revision.id,
        causeKey: 'billing-corrected:' + first.detail.import.id + ':' + corrected.detail.import.id,
        state: 'open',
        newEvaluationRunId: null,
        syntheticDependency: true,
      }
      const signal = await revise(fields),
        repeat = await revise(fields)
      expect(repeat.revision.id).toBe(signal.revision.id)
      const currentPortfolio = await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.portfolios.getRevision(f.scope, ready.view.revision.id),
      )
      if (!currentPortfolio) throw new Error('고정 portfolio 개정 필요')
      const headChanged = await callRoute(
        ready.routes.portfolioRevise,
        f.request(
          '/api/organizations/' +
            ORG_ID +
            '/enterprise/portfolios/' +
            ready.view.identity.id +
            '/revisions',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: currentPortfolio.id,
            expectedGeneration: 1,
            fields: investmentToJson({
              name: currentPortfolio.name + ' 최신 입력 개정',
              purpose: currentPortfolio.purpose,
              period: currentPortfolio.period,
              currency: currentPortfolio.currency,
              baselineRevisionId: currentPortfolio.baselineRevisionId,
              choices: currentPortfolio.choices,
              selectedChoiceIds: currentPortfolio.selectedChoiceIds,
              resourcePoolRevisionIds: currentPortfolio.resourcePoolRevisionIds,
              constraints: currentPortfolio.constraints,
            }),
          },
        ),
        { organizationId: ORG_ID, portfolioId: ready.view.identity.id },
      )
      expect(headChanged.status, JSON.stringify(headChanged.body)).toBe(201)
      expect((headChanged.body as { revision: { id: string } }).revision.id).not.toBe(
        currentPortfolio.id,
      )
      const fixedAfter = await before()
      expect(fixedAfter).toEqual(fixedBefore)
      const heads = (
        await f.database.client.query(
          'select current_import_id from billing_dataset_heads where organization_id=$1',
          [ORG_ID],
        )
      ).rows
      expect(heads).toEqual([{ current_import_id: corrected.detail.import.id }])
      const imports = (
        await f.database.client.query(
          'select id,status,file_hash from billing_imports where id in ($1,$2) order by id',
          [first.detail.import.id, corrected.detail.import.id],
        )
      ).rows
      expect(imports).toHaveLength(2)
      const signals = (
        await f.database.client.query(
          "select id,payload_hash,payload::text from observation_revisions where record_kind='review_signal'",
        )
      ).rows
      const audits = (
        await f.database.client.query(
          "select id,action,details from audit_events where details->>'recordKind'='review_signal'",
        )
      ).rows
      expect(signals).toHaveLength(1)
      expect(audits).toHaveLength(1)
      await recordFollowup('billing-correction-explicit-signal', {
        criterion: 'V14',
        supportingCriterion: 'C05',
        portfolioHeadChanged: headChanged,
        fullCriterionStatus: 'PARTIAL',
        dataMode: 'synthetic_organization_fixture',
        customerConnection: false,
        billingLeafContractRead: '8bfac33105790d86eb80a0c14391ae15c344615a',
        billing: { first, confirmed, corrected, replacement, heads, imports },
        signal: { condition, fields, signal, repeat, signals, audits },
        immutableBefore: fixedBefore,
        immutableAfter: fixedAfter,
        beforeHash: digest(fixedBefore),
        afterHash: digest(fixedAfter),
        automaticSignals,
        limitations: [
          'manual explicit observation HTTP call after billing confirmation',
          'same-tx billing-to-signal facade pending',
          'billing-to-service typed mapping facade pending',
          'fixed evaluation target unsupported; supported fixed case revision used',
          'V11 browser card unrun',
        ],
      })
    } finally {
      await f.database.close()
    }
  }, 90_000)
})
