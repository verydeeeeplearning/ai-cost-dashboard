import 'server-only'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import { createEnterpriseServiceOutcomeRoutes } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import type { EnterpriseServiceApiDependencies } from '@/infrastructure/http/routes/enterprise-services-api'
import {
  outcomeDefinitionRevisionSchema,
  workloadRequirementRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'

/** 월별 기간·모집단을 고정합니다. 등록 시각을 과거로 바꾸지 않습니다. */
export async function seedPresentationMonthlyOutcomes(
  deps: EnterpriseServiceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly selections: readonly {
      readonly serviceKey: string
      readonly month: string
      readonly cohortKey?: string
      readonly passRates?: { readonly quality: string; readonly slo: string }
    }[]
  },
) {
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const services = new Map(input.services.map((row) => [row.key, row]))
  if (
    services.size !== 12 ||
    input.services.length !== 12 ||
    new Set(input.services.map((row) => row.entityId)).size !== 12
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const selections = input.selections.map((selection) => {
    const service = services.get(selection.serviceKey)
    const row = dataset.services.find((row) => row.key === selection.serviceKey)
    if (
      !service ||
      !row ||
      !/^2026-(07|08|09|10|11|12)$/.test(selection.month) ||
      (selection.cohortKey !== undefined && !/^[a-z][a-z0-9-]{0,63}$/.test(selection.cohortKey)) ||
      (selection.passRates !== undefined && selection.cohortKey === undefined)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const month = Number(selection.month.slice(5))
    const next = month === 12 ? '2027-01' : `2026-${String(month + 1).padStart(2, '0')}`
    return {
      ...selection,
      service,
      row,
      period: {
        start: `${selection.month}-01T00:00:00+09:00`,
        end: `${next}-01T00:00:00+09:00`,
        timeZone: 'Asia/Seoul',
      },
    }
  })
  if (
    new Set(
      selections.map(
        (row) => `${row.serviceKey}:${row.month}${row.cohortKey ? `:${row.cohortKey}` : ''}`,
      ),
    ).size !== selections.length
  )
    throw new PlatformError('MALFORMED_REQUEST')
  const context = {
    actor: await deps.currentActor.current(),
    requestId: deps.requestId(),
    now: deps.requestNow?.() ?? new Date(),
  }
  await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    for (const { service, row } of selections) {
      const identity = await tx.services.getById(scope, service.entityId)
      const revision = await tx.services.getRevision(scope, service.revisionId)
      if (
        !identity ||
        identity.archivedAt !== null ||
        !revision ||
        revision.entityId !== service.entityId ||
        revision.name !== row.name
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  })
  const routes = createEnterpriseServiceOutcomeRoutes(deps)
  const result = []
  for (const { serviceKey, month, service, row, period, cohortKey, passRates } of selections) {
    const key = `${serviceKey}:${month}${cohortKey ? `:${cohortKey}` : ''}`
    const params = { organizationId: scope.organizationId, serviceId: service.entityId }
    const path = `/api/organizations/${scope.organizationId}/enterprise/services/${service.entityId}/outcomes`
    const populationId = `${input.sessionId.toLowerCase()}:${key}`
    const minimumQualityScore = ['U08', 'U11'].includes(serviceKey) ? '0.98' : '0.95'
    const maximumE2eMs = ['U03', 'U05', 'U07', 'U09', 'U10', 'U12'].includes(serviceKey)
      ? '86400000'
      : '3000'
    const definition = outcomeDefinitionRevisionSchema.parse(
      await commands.send(
        routes.serviceOutcomeSave,
        path,
        params,
        {
          dataMode: 'demo',
          kind: 'outcome_definition',
          parentRevisionId: null,
          fields: {
            status: 'complete',
            outcomeKind: 'joint_quality_slo',
            outcomeUnit: row.demandUnit === 'request' ? '완료 요청' : '완료 건',
            unit: row.demandUnit,
            period,
            populationId,
            deduplicationRule: 'outcome_id',
            completionRule: `${row.name}의 고유 업무 ID별 최종 완료를 집계합니다.`,
            qualityRule: `최종 결과의 요구 품질 기준은 ${minimumQualityScore}입니다.`,
            sloRule: `AI 응답은 재시도를 포함해 ${maximumE2eMs}ms 이하여야 하며 사람의 검수 완료 시간은 별도로 기록합니다.`,
            maxAttempts: 2,
            reworkDeadline: period.end,
            humanReviewPolicy: '최종 결과를 검수하고 수정·재처리 시간을 별도로 기록합니다.',
            failurePolicy: '미완료와 품질·시간 미달을 구분하며 고유 업무를 중복 집계하지 않습니다.',
          },
        },
        'monthly-outcome-definition',
        key,
      ),
    )
    const requirement = workloadRequirementRevisionSchema.parse(
      await commands.send(
        routes.serviceOutcomeSave,
        path,
        params,
        {
          dataMode: 'demo',
          kind: 'requirement',
          ...(passRates ? { contractVersion: 'token-supply-chain/1' } : {}),
          parentRevisionId: null,
          fields: {
            definitionRevisionId: definition.id,
            status: 'complete',
            period,
            populationId,
            unit: row.demandUnit,
            minimumQualityScore,
            maximumE2eMs,
            maximumAttempts: 2,
            ...(passRates
              ? {
                  supplyChain: {
                    format: 'workload-supply-chain-requirement',
                    version: 1,
                    languages: ['ko'],
                    capabilities: [],
                    minimumContextTokens: null,
                    minimumQualityPassRate: passRates.quality,
                    minimumSloPassRate: passRates.slo,
                    policy: {
                      processingRegions: [],
                      storageRegions: [],
                      maximumRetentionDays: null,
                      allowsTraining: null,
                      requiresTenantIsolation: false,
                      allowedLicenses: [],
                    },
                  },
                }
              : {}),
          },
        },
        'monthly-requirement',
        key,
      ),
    )
    if (
      definition.organizationId !== scope.organizationId ||
      definition.dataMode !== 'demo' ||
      definition.serviceId !== service.entityId ||
      requirement.definitionRevisionId !== definition.id ||
      requirement.serviceId !== service.entityId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    result.push({
      serviceKey,
      month,
      ...(cohortKey ? { cohortKey } : {}),
      service,
      period,
      populationId,
      definition,
      requirement,
    })
  }
  return result
}
