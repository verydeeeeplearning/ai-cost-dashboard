import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { Decimal } from '@/domain/value-objects/decimal'
import { createInvestmentFixture } from './enterprise-investments'
import { measurementDefinition, measurementRequirement } from './enterprise-measurements'
import { fixture as ledgerFixture } from '../unit/domain/tca/ledger-fixture'
import { callRoute } from './http'
import { ORG_ID, USER_ID } from './platform-db'

import { TcaEvaluations } from '@/application/tca/evaluations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { syntheticScenario } from './application'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { ProviderInputConsumers } from '@/application/providers/provider-input-consumers'
import { providerProductionEnvironment } from './provider-offering-production'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { FIXED_PROVIDER_ENTRIES } from './enterprise-evidence-provider-full-oracle'
const base = `/api/organizations/${ORG_ID}/enterprise`
/** 공개 고정 단가와 합성 사용량·경계를 실제 SQL/TCA/workflow/HTTP로 연결합니다. */
export async function createProviderToAuthorizationFixture(onQuery?: (query: string) => void) {
  const f = await createInvestmentFixture('USD', 'demo', onQuery)
  const routes = createEnterpriseInvestmentRoutes({
    ...f.dependencies,
    requestNow: () => new Date(f.time),
  })
  const providerAmounts = FIXED_PROVIDER_ENTRIES.slice(0, 2).map((entry) =>
    Decimal.parse(entry.hourlyPerGpu).times(Decimal.parse('100')).toString(),
  )
  try {
    const definitionInput = {
      ...measurementDefinition,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: f.service.service.id,
      period: f.period,
      reworkDeadline: f.period.end,
      createdAt: f.time,
      createdBy: USER_ID,
    }
    const definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    const requirementInput = {
      ...measurementRequirement,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: f.service.service.id,
      definitionRevisionId: definition.id,
      period: f.period,
      populationId: definition.populationId,
      createdAt: f.time,
      createdBy: USER_ID,
    }
    const requirement = {
      ...requirementInput,
      payloadHash: enterpriseMeasurementRevisionHash(requirementInput),
    }
    const boundaryInput = {
      ...ledgerFixture().boundary,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      createdAt: f.time,
      createdBy: USER_ID,
      reportingCurrency: 'USD',
      period: f.period,
      target: {
        type: 'service' as const,
        serviceId: f.service.service.id,
        serviceRevisionId: f.service.revision.id,
      },
      categoryScope: ledgerFixture().boundary.categoryScope.map((row) => ({
        ...row,
        status: row.categoryId === 'compute' ? ('included' as const) : ('not_applicable' as const),
        reason: row.categoryId === 'compute' ? null : '합성 단일 API 가정의 명시적 제외',
      })),
      expectedInputs: [{ key: 'synthetic-api', categoryId: 'compute' as const, required: true }],
    }
    const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      await tx.measurements.insertOutcomeDefinition(definition)
      await tx.measurements.insertRequirement(requirement)
      await tx.costLedgers.insertBoundaryRevision(boundary)
    })
    const target = {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    }
    const decisions = new EnterpriseDecisions(f.dependencies)
    const caseView = await decisions.create(f.context, {
      scope: f.scope,
      logicalCommandId: randomUUID(),
      fields: {
        name: '합성 완전 경계 안건',
        purpose: '실현 성과로 확대하지 않는 승인 시험',
        decisionType: 'provider',
        ownerRole: '운영',
        targets: [target],
        period: f.period,
        currency: 'USD',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        costBoundaryRevisionId: boundary.id,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: ['baseline', 'api'].map((key, index) => ({
          key,
          name: key,
          changeType: 'api' as const,
          period: f.period,
          costCoverage: 'full_tca' as const,
          missingCostFields: [],
          qualityRatio: '1',
          outcome: {
            status: 'calculated' as const,
            quantity: {
              value: '100',
              unit: 'item',
              period: f.period,
              populationId: definition.populationId,
            },
            definitionRevisionId: definition.id,
            cohortComplete: true,
            measurementKind: 'joint_quality_slo' as const,
          },
          components: [
            {
              target,
              execution: null,
              period: f.period,
              humanMinutes: '40',
              costLines: [
                {
                  economicEventKey: `synthetic-api-${index}`,
                  sourceLineKey: 'synthetic-api',
                  recognitionBasis: 'period_cost' as const,
                  period: f.period,
                  inclusion: 'included' as const,
                  exclusionReason: null,
                  includedInEconomicEventKey: null,
                  cost: {
                    status: 'calculated' as const,
                    value: { amount: providerAmounts[index]!, currency: 'USD' },
                  },
                },
              ],
            },
          ],
          assumptions: [
            { field: 'all', statement: '명시적 합성 가정이며 실제 고객이나 관측 성과가 아닙니다.' },
          ],
          evidence: [
            {
              scope: 'public' as const,
              dataType: 'synthetic_fixture' as const,
              revisionId: 'synthetic-complete-boundary-v1',
              applicabilityRevisionId: 'demo-only-v1',
            },
          ],
        })),
      },
    })
    const command = {
      scope: f.scope,
      caseId: caseView.decisionCase.id,
      expectedCaseRevisionId: caseView.revision.id,
    }
    const tca = new TcaEvaluations({
      ...f.dependencies,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      capabilities: enterpriseCapabilities({ ...f.dependencies.capabilities, tca: true }),
    })
    const provider = providerProductionEnvironment(f, f.context)
    const consumerUow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
    const consumerDeps = {
      ...f.dependencies,
      unitOfWork: consumerUow,
      capabilities: enterpriseCapabilities({
        ...f.dependencies.capabilities,
        provider_offerings: true,
        tca: true,
      }),
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    }
    const consumers = new ProviderInputConsumers(consumerDeps)
    const tcaEvaluations = []
    const providerInputs = []
    for (const [index, alternative] of caseView.alternatives.entries()) {
      const entry = FIXED_PROVIDER_ENTRIES[index]!
      const offering = await provider.service.create(f.context, {
        scope: f.scope,
        logicalCommandId: randomUUID(),
        fields: {
          ...provider.fields,
          sku: entry.id,
          providerName: entry.provider + ' 합성 시연',
          supportScope: 'excluded',
          supportDetails: '합성 경계에서 추가 지원은 비해당으로 가정합니다.',
        },
      })
      const proof = await provider.capture(offering)
      const price = await provider.service.recordPrice(f.context, {
        scope: f.scope,
        offeringId: offering.offering.id,
        offeringRevisionId: offering.revision.id,
        previousPriceRevisionId: null,
        logicalCommandId: randomUUID(),
        fields: {
          priceBasis: 'hypothesis',
          catalogId: null,
          unitPrice: { amount: entry.hourlyPerGpu, currency: 'USD', unit: 'gpu_hour' },
          period: f.period,
          evidence: proof.link,
        },
      })
      const applications = []
      for (const channel of ['public_assessment', 'technical_measurement'] as const)
        applications.push(
          await provider.service.recordApplication(f.context, {
            scope: f.scope,
            offeringId: offering.offering.id,
            offeringRevisionId: offering.revision.id,
            expectedRevisionId: null,
            expectedGeneration: 0,
            logicalCommandId: randomUUID(),
            fields: {
              channel,
              status: 'unknown',
              reason: '합성 시연에서 공개 성능·기술 실측은 미확인입니다.',
              differences: [],
              evidence: null,
              assessment: null,
              measurement: null,
            },
          }),
        )
      const frozen = await provider.service.freeze(f.context, {
        scope: f.scope,
        offeringId: offering.offering.id,
        offeringRevisionId: offering.revision.id,
        priceRevisionId: price.id,
        publicAssessmentRevisionId: applications[0]!.id,
        technicalMeasurementRevisionId: applications[1]!.id,
        quantity: '100',
        purpose: 'calculation_input',
        logicalCommandId: randomUUID(),
      })
      const providerInput = {
        inputId: frozen.input.id,
        inputHash: frozen.input.payloadHash,
        priceBasis: price.priceBasis,
      }
      providerInputs.push(providerInput)
      const selection = {
        scope: f.scope,
        providerInput,
        boundaryRevisionId: boundary.id,
        sourceLineKey: 'synthetic-api',
        categoryId: 'compute' as const,
        cashDate: null,
      }
      const consumerPreview = await consumers.preview(f.context, selection)
      const consumed = await consumerUow.writeSnapshot((tx) =>
        consumers.save(
          f.context,
          { ...selection, previewFingerprint: consumerPreview.previewFingerprint },
          tx,
        ),
      )
      const ledger = consumed.revision
      const scenario = parseTcaScenarioInput({
        ...syntheticScenario(),
        schemaVersion: 7,
        tca: {
          ...f.scope,
          boundaryRevisionId: boundary.id,
          boundaryHash: boundary.payloadHash,
          ledgerRevisionId: ledger.id,
          ledgerHash: ledger.payloadHash,
          policyVersion: 'tca-recognition/1',
          outcomeDefinitionRevisionId: definition.id,
          outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PROVIDER_OUTCOME_UNMEASURED' },
        },
      })
      const preview = await tca.preview(f.context, scenario)
      const saved = await f.dependencies.unitOfWork.writeSnapshot((tx) =>
        tca.freeze(f.context, { scenario, previewFingerprint: preview.fingerprint }, tx),
      )
      tcaEvaluations.push({
        alternativeRevisionId: alternative.id,
        runId: saved.id,
        fingerprint: saved.document.fingerprint,
      })
    }
    const workflowInput = { ...command, tcaEvaluations }
    const clock = { now: () => f.time }
    const dp = await decisions.previewWorkflow(f.context, workflowInput, clock)
    const de = await decisions.freezeWorkflow(
      f.context,
      {
        ...workflowInput,
        previewFingerprint: dp.previewFingerprint,
        logicalCommandId: randomUUID(),
      },
      clock,
    )
    assert.equal(de.document.result.syntheticDependency, true)
    const choice = {
      ...f.choice,
      caseRevisionId: caseView.revision.id,
      alternativeRevisionId: caseView.alternatives[1]!.id,
      evaluationRunId: de.id,
      evaluationFingerprint: de.document.fingerprint,
    }
    const created = await callRoute(
      routes.portfolioCreate,
      f.request(`${base}/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: investmentToJson({
          name: '합성 정상 조합',
          purpose: '선택과 승인 분리',
          period: f.period,
          currency: 'USD',
          baselineRevisionId: null,
          choices: [choice],
          selectedChoiceIds: [choice.id],
          resourcePoolRevisionIds: [],
          constraints: [],
        }),
      }),
      { organizationId: ORG_ID },
    )
    assert.equal(created.status, 201, JSON.stringify(created.body))
    const view = created.body as { identity: { id: string }; revision: { id: string } }
    const params = { organizationId: ORG_ID, portfolioId: view.identity.id }
    const post = (
      handler: Parameters<typeof callRoute>[0],
      path: string,
      body: object,
      key?: string,
    ) =>
      callRoute(
        handler,
        f.request(
          `${base}/portfolios/${view.identity.id}/${path}`,
          'POST',
          { dataMode: 'demo', ...body },
          key,
        ),
        params,
      )
    const preview = await post(routes.portfolioPreview, 'previews', {
      revisionId: view.revision.id,
    })
    assert.equal(preview.status, 200, JSON.stringify(preview.body))
    const frozen = await post(routes.portfolioFreeze, 'evaluations', {
      revisionId: view.revision.id,
      expectedGeneration: 1,
      previewFingerprint: (preview.body as { fingerprint: string }).fingerprint,
    })
    assert.equal(frozen.status, 201, JSON.stringify(frozen.body))
    const e = frozen.body as { id: string; document: { fingerprint: string } }
    const fixed = { evaluationRunId: e.id, fingerprint: e.document.fingerprint }
    return {
      f,
      routes,
      post,
      fixed,
      params,
      view,
      caseView,
      workflow: de,
      providerAmounts,
      providerInputs,
      consumerDeps,
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
