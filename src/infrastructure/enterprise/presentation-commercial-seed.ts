import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import type { ObservationKind, ObservationRevision } from '@/domain/enterprise/observation-record'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseServiceApiDependencies } from '@/infrastructure/http/routes/enterprise-services-api'
import {
  createEnterpriseObservationRoutes,
  type EnterpriseObservationApiDependencies,
} from '@/infrastructure/http/routes/enterprise-observations-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { observationRevisionSchema } from '@/infrastructure/persistence/enterprise-observation-schema'
import { revenueImportSchema } from '@/infrastructure/persistence/revenue-import-schema'
import { seedPresentationMonthlyOutcomes } from './presentation-monthly-outcomes'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'

const viewSchema = z.strictObject({
  recordKind: z.string(),
  revision: observationRevisionSchema,
  generation: z.number().int().nonnegative(),
  sourceMode: z.enum(['synthetic', 'customer_input']),
})
type View<K extends ObservationKind> = Omit<z.infer<typeof viewSchema>, 'revision'> & {
  readonly revision: Extract<ObservationRevision, { recordKind: K }>
}

/** 기존 상품·매출 API에 원시 가정만 저장합니다. 계산 결과는 미리 주입하지 않습니다. */
export async function seedPresentationCommercialCases(
  serviceDeps: EnterpriseServiceApiDependencies,
  deps: EnterpriseObservationApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
  },
) {
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const params = { organizationId: scope.organizationId }
  const base = `/api/organizations/${scope.organizationId}/enterprise`
  const routes = createEnterpriseObservationRoutes(deps)
  const outcomes = await seedPresentationMonthlyOutcomes(serviceDeps, {
    ...input,
    selections: [
      { serviceKey: 'U12', month: '2026-10' },
      { serviceKey: 'U11', month: '2026-10' },
      { serviceKey: 'U12', month: '2026-09' },
    ],
  })
  const parse = <K extends ObservationKind>(raw: unknown, kind: K, serviceId: string): View<K> => {
    const value = viewSchema.parse(raw)
    if (
      value.recordKind !== kind ||
      value.revision.recordKind !== kind ||
      value.revision.organizationId !== scope.organizationId ||
      value.revision.dataMode !== 'demo' ||
      value.revision.serviceId !== serviceId ||
      value.generation !== value.revision.revisionNo ||
      value.sourceMode !== 'synthetic'
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value as View<K>
  }
  const segments = new Map<string, View<'customer_segment'>>()
  for (const serviceKey of ['U12', 'U11']) {
    const outcome = outcomes.find((row) => row.serviceKey === serviceKey)!
    const serviceId = outcome.service.entityId
    segments.set(
      serviceKey,
      parse(
        await commands.send(
          routes.observationRevise,
          `${base}/observations`,
          params,
          {
            dataMode: 'demo',
            expectedRevisionId: null,
            expectedGeneration: 0,
            fields: {
              recordKind: 'customer_segment',
              serviceId,
              name: serviceKey === 'U12' ? '문서 분석 이용 부서' : '보안 질의 이용 부서',
              description: '정의한 업무·기간·청구 단위를 기준으로 상품 조건을 검토합니다.',
              syntheticDependency: true,
            },
          },
          'commercial-segment',
          serviceKey,
        ),
        'customer_segment',
        serviceId,
      ),
    )
  }
  const prepared: {
    catalogKey: string
    plan: View<'commercial_plan'>
    revenues?: readonly View<'revenue_dataset'>[]
    revenueEvidence?: Awaited<ReturnType<typeof seedPresentationAssumptionEvidence>>
  }[] = []
  let basic: View<'commercial_plan'> | undefined
  let previousBasic: View<'commercial_plan'> | undefined
  for (const definition of dataset.cases.filter((row) => row.family === 'I')) {
    const outcome = outcomes.find(
      (row) =>
        row.serviceKey === definition.serviceKey &&
        row.month === (definition.key === 'CS-I06' ? '2026-09' : '2026-10'),
    )!
    if (!outcome) throw new PlatformError('INTEGRITY_VIOLATION')
    const serviceId = outcome.service.entityId
    const segment = segments.get(definition.serviceKey)!
    const fields: CommercialPlanFields = {
      period: outcome.period,
      unit: 'effective_completion',
      currency: 'KRW',
      demand: '1000',
      price: '200',
      priceBasis: 'user_assumption',
      qualityRate: '1',
      includedUnits: '100',
      overagePolicy: 'charge',
      unitLimit: null,
      baseFee: '100000',
      discount: '0',
      refund: '0',
      supportCost: '0',
      cost: { amount: '150000', complete: true, supportIncluded: true },
      incrementalCost: '150000',
      ...(definition.key === 'CS-I02'
        ? {
            demand: '1200',
            price: null,
            includedUnits: '200',
            baseFee: '0',
            priceTiers: [
              { upTo: '500', price: '200' },
              { upTo: null, price: '100' },
            ],
          }
        : {}),
      ...(definition.key === 'CS-I03' ? { discount: '20000', refund: '10000' } : {}),
      ...(definition.key === 'CS-I04'
        ? {
            supportCost: '180000',
            cost: { amount: '150000', complete: true, supportIncluded: false },
          }
        : {}),
      ...(definition.key === 'CS-I05'
        ? {
            unit: 'account',
            demand: '100',
            price: '2000',
            includedUnits: '10',
            outcomeUnitsPerBillingUnit: null,
          }
        : {}),
    }
    const previous = ['CS-I03', 'CS-I04'].includes(definition.key) ? previousBasic : undefined
    const plan = parse(
      await commands.send(
        routes.observationRevise,
        `${base}/observations`,
        params,
        {
          dataMode: 'demo',
          ...(previous ? { entityId: previous.revision.entityId } : {}),
          expectedRevisionId: previous?.revision.id ?? null,
          expectedGeneration: previous?.generation ?? 0,
          fields: {
            recordKind: 'commercial_plan',
            serviceId,
            segmentRevisionId: segment.revision.id,
            definitionRevisionId: outcome.definition.id,
            fields,
            syntheticDependency: true,
          },
        },
        'commercial-plan',
        definition.key,
      ),
      'commercial_plan',
      serviceId,
    )
    if (definition.key === 'CS-I01') basic = previousBasic = plan
    if (previous) {
      if (
        plan.revision.entityId !== basic!.revision.entityId ||
        plan.revision.parentRevisionId !== previous.revision.id
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      previousBasic = plan
    }
    if (definition.key !== 'CS-I06') {
      prepared.push({ catalogKey: definition.key, plan })
      continue
    }
    const revenueRows = [
      {
        transactionKey: '문서분석-202609-001',
        transactionAt: '2026-09-30T17:00:00+09:00',
        servicePeriod: outcome.period,
        currency: 'KRW',
        gross: '280000',
        discount: '20000',
        refund: '10000',
        recognized: '250000',
        recognitionPolicy: 'service_period',
        unit: 'effective_completion',
        quantity: '1000',
      },
    ]
    const mappingHash = await commands.stable('commercial-revenue-mapping', 'CS-I06')
    const mappingRevisionId = `${mappingHash.slice(0, 8)}-${mappingHash.slice(8, 12)}-8${mappingHash.slice(13, 16)}-a${mappingHash.slice(17, 20)}-${mappingHash.slice(20, 32)}`
    const evidence = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: 'CS-I06:revenue',
      title: '9월 문서 분석 매출 조건과 정정',
      unit: 'KRW',
      population: outcome.populationId,
      boundary: JSON.stringify({
        period: outcome.period,
        datumBasis: 'assumed',
        mapping: {
          revisionId: mappingRevisionId,
          parserVersion: 'enterprise-revenue-json/1',
          fields: Object.keys(revenueRows[0]!),
        },
        initialRows: revenueRows,
        correction: { refund: '15000', recognized: '245000' },
      }),
      target: {
        type: 'business_service',
        entityId: serviceId,
        revisionId: outcome.service.revisionId,
      },
    })
    const revenues: View<'revenue_dataset'>[] = []
    for (const correction of [false, true]) {
      const key = `CS-I06:${correction ? 'corrected' : 'initial'}`
      const sourceText = JSON.stringify(
        revenueRows.map((row) =>
          correction ? { ...row, refund: '15000', recognized: '245000' } : row,
        ),
      )
      const preview = revenueImportSchema.parse(
        await commands.send(
          routes.revenuePreview,
          `${base}/revenue-imports`,
          params,
          {
            dataMode: 'demo',
            sourceText,
            fields: {
              serviceId,
              definitionRevisionId: outcome.definition.id,
              segmentRevisionId: segment.revision.id,
              mappingRevisionId,
              period: outcome.period,
              completeness: 'complete',
              missingScope: null,
              datumBasis: 'assumed',
              syntheticDependency: true,
              sourceRevisionId: evidence.source.id,
              parserVersion: 'enterprise-revenue-json/1',
            },
          },
          'commercial-revenue-preview',
          key,
        ),
      )
      const importParams = { ...params, importId: preview.id }
      const validated = revenueImportSchema.parse(
        await commands.send(
          routes.revenueValidate,
          `${base}/revenue-imports/${preview.id}/validate`,
          importParams,
          { dataMode: 'demo', expectedGeneration: preview.generation },
          'commercial-revenue-validate',
          key,
        ),
      )
      if (!validated.validationHash || validated.state !== 'validated')
        throw new PlatformError('INTEGRITY_VIOLATION')
      const previousRevenue = revenues.at(-1)
      revenues.push(
        parse(
          await commands.send(
            routes.revenueConfirm,
            `${base}/revenue-imports/${preview.id}/confirm`,
            importParams,
            {
              dataMode: 'demo',
              ...(previousRevenue ? { datasetId: previousRevenue.revision.entityId } : {}),
              expectedImportGeneration: validated.generation,
              validationHash: validated.validationHash,
              expectedRevisionId: previousRevenue?.revision.id ?? null,
              expectedGeneration: previousRevenue?.generation ?? 0,
            },
            'commercial-revenue-confirm',
            key,
          ),
          'revenue_dataset',
          serviceId,
        ),
      )
    }
    prepared.push({ catalogKey: definition.key, plan, revenues, revenueEvidence: evidence })
  }
  return prepared
}
