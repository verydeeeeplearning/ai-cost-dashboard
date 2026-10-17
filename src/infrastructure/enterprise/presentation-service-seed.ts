import 'server-only'
import { z } from 'zod'
import type { PresentationDataset } from '@/application/enterprise/dtos/presentation-cases'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { RegisterOrganizationalUnitReference } from '@/application/enterprise/use-cases/register-organizational-unit-reference'
import {
  createEnterpriseServiceRoutes,
  type EnterpriseServiceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseServiceOutcomeRoutes } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import {
  businessServiceSchema,
  businessServiceRevisionSchema,
} from '@/infrastructure/persistence/business-service-schema'
import {
  outcomeDefinitionRevisionSchema,
  workloadRequirementRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import { parsePresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'

const viewSchema = z.strictObject({
  service: businessServiceSchema,
  revision: businessServiceRevisionSchema,
})

export interface PresentationServiceSeedProgress {
  readonly completed: number
  readonly serviceKey: string
  readonly serviceId: string
  readonly revisionId: string
  readonly definitionRevisionId: string
  readonly requirementRevisionId: string
}

export async function seedPresentationServices(
  deps: EnterpriseServiceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly origin: string
    readonly dataset: PresentationDataset
    readonly onProgress?: (value: PresentationServiceSeedProgress) => void | Promise<void>
  },
) {
  assertEnterpriseScope(input)
  assertEnterpriseUuid(input.sessionId, 'sessionId')
  if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
  if (!deps.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const dataset = parsePresentationDataset(input.dataset)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const { stable, send } = createPresentationSeedCommands(deps.hasher, {
    ...scope,
    sessionId: input.sessionId,
    datasetVersion: dataset.version,
    origin: input.origin,
  })
  const departments = []
  const register = new RegisterOrganizationalUnitReference(deps)
  const context = {
    actor: await deps.currentActor.current(),
    requestId: deps.requestId(),
    now: deps.requestNow?.() ?? new Date(),
  }
  for (const row of dataset.departments) {
    const hash = await stable('department', row.key)
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new PlatformError('INTEGRITY_VIOLATION')
    const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`
    await register.execute(context, {
      scope,
      fields: { id, key: row.key, name: row.name, referenceVersion: dataset.version },
    })
    departments.push({ key: row.key, id })
  }
  const routes = createEnterpriseServiceRoutes(deps)
  const outcomesApi = createEnterpriseServiceOutcomeRoutes(deps)
  const services = []
  const outcomes = []
  const base = `/api/organizations/${scope.organizationId}/enterprise/services`
  for (const row of dataset.services) {
    const department = departments.find((entry) => entry.key === row.departmentKey)!
    const fields = {
      name: row.name,
      purpose: row.purpose,
      ownerRole: row.ownerRole,
      consumerScope: '사내 업무',
      organizationalUnitId: department.id,
      effectivePeriod: {
        ...dataset.planningPeriod,
        start: dataset.observationPeriod.start,
      },
    }
    const created = viewSchema.parse(
      await send(
        routes.servicesCreate,
        base,
        { organizationId: scope.organizationId },
        { dataMode: 'demo', ...fields },
        'service',
        row.key,
      ),
    )
    const serviceId = created.service.id
    const params = { organizationId: scope.organizationId, serviceId }
    const path = `${base}/${serviceId}`
    const maximumE2eMs = ['U03', 'U05', 'U07', 'U09', 'U10', 'U12'].includes(row.key)
      ? '86400000'
      : '3000'
    const minimumQualityScore = row.key === 'U11' || row.key === 'U08' ? '0.98' : '0.95'
    const populationId = `${input.sessionId.toLowerCase()}:${row.key}:2026-q4`
    const definition = outcomeDefinitionRevisionSchema.parse(
      await send(
        outcomesApi.serviceOutcomeSave,
        `${path}/outcomes`,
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
            period: dataset.planningPeriod,
            populationId,
            deduplicationRule: 'outcome_id',
            completionRule: `${row.name}의 고유 업무 ID별 최종 완료를 집계합니다.`,
            qualityRule: `최종 결과의 요구 품질 기준은 ${minimumQualityScore}입니다.`,
            sloRule: `AI 응답은 재시도를 포함해 ${maximumE2eMs}ms 이하여야 하며 사람의 검수 완료 시간은 별도로 기록합니다.`,
            maxAttempts: 2,
            reworkDeadline: dataset.planningPeriod.end,
            humanReviewPolicy: '최종 결과를 검수하고 수정·재처리 시간을 별도로 기록합니다.',
            failurePolicy: '미완료와 품질·시간 미달을 구분하며 고유 업무를 중복 집계하지 않습니다.',
          },
        },
        'outcome-definition',
        row.key,
      ),
    )
    const requirement = workloadRequirementRevisionSchema.parse(
      await send(
        outcomesApi.serviceOutcomeSave,
        `${path}/outcomes`,
        params,
        {
          dataMode: 'demo',
          kind: 'requirement',
          parentRevisionId: null,
          fields: {
            definitionRevisionId: definition.id,
            status: 'complete',
            period: dataset.planningPeriod,
            populationId,
            unit: row.demandUnit,
            minimumQualityScore,
            maximumE2eMs,
            maximumAttempts: 2,
          },
        },
        'requirement',
        row.key,
      ),
    )
    const active = viewSchema.parse(
      await send(
        routes.serviceRevise,
        `${path}/revisions`,
        params,
        {
          dataMode: 'demo',
          ...fields,
          lifecycleState: 'active',
          expectedRevisionId: created.revision.id,
          expectedGeneration: created.service.generation,
          outcomeDefinitionRevisionIds: [definition.id],
          requirementRevisionId: requirement.id,
        },
        'activate-service',
        row.key,
      ),
    )
    if (
      active.service.organizationId !== scope.organizationId ||
      active.service.dataMode !== 'demo' ||
      active.service.id !== serviceId ||
      active.revision.entityId !== serviceId ||
      active.revision.id !== active.service.currentRevisionId ||
      active.revision.name !== row.name ||
      active.revision.organizationalUnitId !== department.id ||
      definition.serviceId !== serviceId ||
      requirement.serviceId !== serviceId ||
      active.revision.requirementRevisionId !== requirement.id
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    services.push({ key: row.key, entityId: serviceId, revisionId: active.revision.id })
    outcomes.push({
      serviceKey: row.key,
      definitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
    })
    await input.onProgress?.({
      completed: services.length,
      serviceKey: row.key,
      serviceId,
      revisionId: active.revision.id,
      definitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
    })
  }
  return { departments, services, outcomes }
}
