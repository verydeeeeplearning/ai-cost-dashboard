import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PresentationCaseContext } from '@/application/enterprise/dtos/presentation-cases'
import { presentationCaseContext } from '@/application/enterprise/presentation-case-context'
import type { OperatingEditFields } from '@/application/enterprise/use-cases/enterprise-operations'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculateAssistedOperatingTime } from '@/domain/enterprise/operating-time'
import { validateOperatingModel } from '@/domain/enterprise/operating-model'
import {
  operatingAssistedFieldsSchema,
  operatingModelFieldsSchema,
} from '@/infrastructure/persistence/enterprise-operating-schema'
import { readPresentationDataset } from './presentation-case-catalog'

const parameters: Readonly<
  Record<
    string,
    {
      readonly acceptedFraction: string
      readonly retryFraction: string
      readonly operationsMinutes: string
    }
  >
> = {
  'CS-B01': { acceptedFraction: '0.7', retryFraction: '0.1', operationsMinutes: '4800' },
  'CS-B02': { acceptedFraction: '0.6', retryFraction: '0.1', operationsMinutes: '4800' },
  'CS-B03': { acceptedFraction: '0.648', retryFraction: '0.1', operationsMinutes: '4800' },
  'CS-B04': { acceptedFraction: '0.7', retryFraction: '0.25', operationsMinutes: '4800' },
  'CS-B05': { acceptedFraction: '0.7', retryFraction: '0.1', operationsMinutes: '4800' },
  'CS-B06': { acceptedFraction: '0.7', retryFraction: '0.1', operationsMinutes: '6400' },
}

export function createPresentationOperatingFields(
  input: PresentationCaseContext,
  serviceRevisionId: string,
  variant: 'baseline' | 'alternative' = 'alternative',
) {
  const context = presentationCaseContext(input)
  assertEnterpriseUuid(serviceRevisionId, 'serviceRevisionId')
  const dataset = readPresentationDataset()
  if (context.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const definition = dataset.cases.find((row) => row.key === context.catalogKey)
  const values = parameters[context.catalogKey]
  if (!definition || !values) throw new PlatformError('NOT_FOUND')
  if (variant === 'baseline' && context.catalogKey !== 'CS-B05')
    throw new PlatformError('NOT_FOUND')
  const scope = { organizationId: context.organizationId, dataMode: 'demo' as const }
  const period = {
    start: '2026-10-01T00:00:00+09:00',
    end: '2026-11-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  }
  const service = dataset.services.find((row) => row.key === definition.serviceKey)!
  const populationId = `${context.sessionId}:${service.key}:2026-q4`
  const assisted = operatingAssistedFieldsSchema.parse({
    demand: {
      value: variant === 'baseline' ? '10000' : '20000',
      unit: service.demandUnit,
      period,
      populationId,
    },
    baselineMinutesPerItem: '8',
    reviewMinutesPerItem: '3',
    acceptedAdjustmentMinutesPerItem: '3',
    fallbackMinutesPerItem: '8',
    acceptedFraction: values.acceptedFraction,
    retryPolicy: { id: 'retry', maxAdditionalAttempts: 1, retryFraction: values.retryFraction },
    inputTokensPerCall: '3000',
    outputTokensPerCall: '500',
    operationsMinutes: values.operationsMinutes,
    appliedEffectRefs: [],
  })
  const time = calculateAssistedOperatingTime({ scope, ...assisted })
  const roleId = service.key === 'U04' ? 'engineering-reviewer' : 'operator'
  const capacityId = 'work-capacity'
  const step = (
    id: string,
    human: string,
    predecessorStepIds: readonly string[],
    branch: { groupId: string; branchId: string } | null,
  ) => ({
    id,
    executionMode: 'human' as const,
    predecessorStepIds,
    inputUnit: service.demandUnit,
    outputUnit: service.demandUnit,
    humanMinutesPerItem: human,
    processingMinutesPerItem: human,
    waitingMinutesPerItem: '0',
    roleId,
    branch,
    retryPolicyId: null,
  })
  const model = operatingModelFieldsSchema.parse({
    period,
    populationId,
    steps: [
      {
        ...step('generation', '0', [], null),
        executionMode: 'automated',
        roleId: null,
        processingMinutesPerItem: '0.05',
        retryPolicyId: 'retry',
      },
      { ...step('review', '3', ['generation'], null), executionMode: 'assist' },
      step('accepted-adjustment', '3', ['review'], { groupId: 'acceptance', branchId: 'accepted' }),
      step('fallback', '8', ['review'], { groupId: 'acceptance', branchId: 'fallback' }),
      step('operations', '0', ['review'], null),
    ],
    retryPolicies: [assisted.retryPolicy],
    branchGroups: [
      {
        id: 'acceptance',
        populationId,
        branches: [
          { id: 'accepted', fraction: values.acceptedFraction },
          {
            id: 'fallback',
            fraction: Decimal.ONE.minus(Decimal.parse(values.acceptedFraction)).toString(),
          },
        ],
        unclassifiedFraction: '0',
      },
    ],
    capacities: [
      {
        id: capacityId,
        capacitySourceId: `role-capacity:${context.serviceId}`,
        roleId,
        availableMinutes: '200000',
      },
    ],
    assignments: [
      { stepId: 'review', capacityId, minutes: time.reviewMinutes.toString() },
      {
        stepId: 'accepted-adjustment',
        capacityId,
        minutes: time.acceptedAdjustmentMinutes.toString(),
      },
      { stepId: 'fallback', capacityId, minutes: time.fallbackMinutes.toString() },
      { stepId: 'operations', capacityId, minutes: time.operationsMinutes.toString() },
    ],
  })
  validateOperatingModel({ scope, ...model })
  const fields: Extract<OperatingEditFields, { readonly kind: 'operating_model' }> = {
    kind: 'operating_model',
    name: variant === 'baseline' ? `${definition.title} · 기준 수요` : definition.title,
    evidenceRefs: [],
    serviceId: context.serviceId,
    serviceRevisionId,
    model,
    assisted,
    pricing: null,
    laborDatasetRevisionId: null,
  }
  return {
    model: fields,
    baselineDemand: context.catalogKey === 'CS-B05' ? '10000' : '20000',
    demandPolicy: {
      period,
      populationId,
      unit: service.demandUnit,
      limit: context.catalogKey === 'CS-B05' ? '12000' : '20000',
      overflowDisposition: 'queued' as const,
      alternativeQuality: null,
    },
    redeploymentMinutes: context.catalogKey === 'CS-B06' ? ['2400', '1800'] : [],
  }
}
