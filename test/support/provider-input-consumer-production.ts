import { randomUUID } from 'node:crypto'
import { createProviderProduction } from './provider-offering-production'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createProviderInputConsumerRoutes } from '@/infrastructure/http/routes/provider-input-consumers-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { createEnterpriseSupportChargeRoutes } from '@/infrastructure/http/routes/enterprise-support-charges-api'
import { ProviderInputConsumers } from '@/application/providers/provider-input-consumers'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import { measurementDefinition } from './enterprise-measurements'
import { syntheticScenario } from './application'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'

export async function createProviderConsumerProduction() {
  const f = await createProviderProduction()
  const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
  const capabilities = enterpriseCapabilities({
    provider_offerings: true,
    tca: true,
    revenue: true,
    measurements: true,
  })
  const deps = {
    ...f.deps,
    unitOfWork,
    capabilities,
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
    idempotency: { ...f.deps.idempotency, unitOfWork },
  }
  const consumers = new ProviderInputConsumers(deps),
    observations = new Observations(deps)
  const period = {
    start: '2026-10-01T00:00:00.000Z',
    end: '2026-11-01T00:00:00.000Z',
    timeZone: 'UTC',
  }
  const serviceId = randomUUID(),
    serviceRevisionId = randomUUID()
  const meta = {
    ...f.scope,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    createdAt: f.context.now.toISOString(),
    createdBy: f.context.actor.kind === 'user' ? f.context.actor.userId : '',
    payloadHash: '0'.repeat(64),
  }
  const service: BusinessServiceRevision = {
    ...meta,
    id: serviceRevisionId,
    entityId: serviceId,
    name: '합성 공급 원가 업무',
    purpose: '고정 상품 소비 검증',
    ownerRole: '운영',
    organizationalUnitId: null,
    consumerScope: '합성',
    lifecycleState: 'proposed',
    effectivePeriod: period,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const definition = {
    ...measurementDefinition,
    ...meta,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId,
    period,
  }
  const boundary: CostBoundaryRevision = {
    ...meta,
    id: randomUUID(),
    entityId: randomUUID(),
    target: { type: 'service', serviceId, serviceRevisionId },
    period,
    reportingCurrency: 'USD',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'compute' ? ('included' as const) : ('unknown' as const),
      reason: null,
      ownerRole: '운영',
    })),
    expectedInputs: [{ key: 'provider.compute', categoryId: 'compute', required: true }],
  }
  const fixedBoundary = {
    ...boundary,
    payloadHash: await enterpriseRevisionHash(boundary, f.deps.hasher),
  }
  await unitOfWork.writeSnapshot(async (tx) => {
    await tx.services.insert({
      ...f.scope,
      id: serviceId,
      currentRevisionId: null,
      generation: 0,
      createdAt: meta.createdAt,
      updatedAt: meta.createdAt,
      createdBy: meta.createdBy,
      archivedAt: null,
    })
    const fixedService = {
      ...service,
      payloadHash: await enterpriseRevisionHash(service, f.deps.hasher),
    }
    if (
      !(await tx.services.saveRevision(f.scope, {
        serviceId,
        revision: fixedService,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('service CAS')
    await tx.measurements.insertOutcomeDefinition({
      ...definition,
      payloadHash: await enterpriseRevisionHash(definition, f.deps.hasher),
    })
    await tx.costLedgers.insertBoundaryRevision(fixedBoundary)
  })
  async function source() {
    const view = await f.create(),
      proof = await f.capture(view),
      price = await f.price(view, proof)
    const applications = []
    for (const channel of ['public_assessment', 'technical_measurement'] as const)
      applications.push(
        await f.service.recordApplication(f.context, {
          scope: f.scope,
          offeringId: view.offering.id,
          offeringRevisionId: view.revision.id,
          expectedRevisionId: null,
          expectedGeneration: 0,
          logicalCommandId: randomUUID(),
          fields: {
            channel,
            status: 'unknown',
            reason: '합성 미확인 채널',
            differences: [],
            evidence: null,
            assessment: null,
            measurement: null,
          },
        }),
      )
    const frozen = await f.service.freeze(f.context, {
      scope: f.scope,
      offeringId: view.offering.id,
      offeringRevisionId: view.revision.id,
      priceRevisionId: price.id,
      publicAssessmentRevisionId: applications[0]!.id,
      technicalMeasurementRevisionId: applications[1]!.id,
      quantity: '10',
      purpose: 'calculation_input',
      logicalCommandId: randomUUID(),
    })
    const ref = {
      inputId: frozen.input.id,
      inputHash: frozen.input.payloadHash,
      priceBasis: price.priceBasis,
    }
    return {
      view,
      proof,
      price,
      frozen,
      ref,
      applications,
      selection: {
        scope: f.scope,
        providerInput: ref,
        boundaryRevisionId: boundary.id,
        sourceLineKey: 'provider.compute',
        categoryId: 'compute' as const,
        cashDate: null,
      },
    }
  }
  async function commercial() {
    const segment = await observations.revise(f.context, {
      scope: f.scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'customer_segment',
        serviceId,
        name: '합성 고객군',
        description: '실제 고객 아님',
        syntheticDependency: true,
      },
    })
    const plan = await observations.revise(f.context, {
      scope: f.scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'commercial_plan',
        serviceId,
        segmentRevisionId: segment.revision.id,
        definitionRevisionId: definition.id,
        syntheticDependency: true,
        fields: {
          period,
          unit: 'effective_completion',
          currency: 'USD',
          demand: '30000',
          price: '0.6',
          priceBasis: 'user_assumption',
          qualityRate: '1',
          includedUnits: '0',
          overagePolicy: 'charge',
          unitLimit: null,
          baseFee: '0',
          discount: '0',
          refund: '0',
          supportCost: null,
          cost: { amount: '9000', complete: true, supportIncluded: false },
          incrementalCost: null,
        },
      },
    })
    return plan
  }
  const tcaDeps = {
    ...f.deps,
    unitOfWork: f.common,
    capabilities,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    idempotency: { ...f.deps.idempotency, unitOfWork: f.common },
  }
  const scenario = (ledger: { id: string; payloadHash: string }) =>
    parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: fixedBoundary.id,
        boundaryHash: fixedBoundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
  return {
    ...f,
    consumerUnitOfWork: unitOfWork,
    consumerDeps: deps,
    consumers,
    observations,
    source,
    commercial,
    boundary: fixedBoundary,
    definition,
    serviceId,
    scenario,
    consumerRoutes: createProviderInputConsumerRoutes(deps),
    tcaRoutes: createEnterpriseTcaRoutes(tcaDeps),
    supportRoutes: createEnterpriseSupportChargeRoutes(tcaDeps),
  }
}
