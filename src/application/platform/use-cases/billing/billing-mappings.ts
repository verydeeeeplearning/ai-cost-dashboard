import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  BillingMappingListDto,
  BillingMappingResultDto,
  ProjectMappingDto,
} from '@/application/platform/dtos/actuals'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ProjectMappingRecord } from '@/application/platform/ports/actuals'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import {
  planProjectMapping,
  projectMappingIssues,
  type MappingDimensionType,
} from '@/domain/platform/billing/project-mapping'

/** 조직당 매핑 개정 수의 초기 한도다. */
export const MAX_ORGANIZATION_MAPPINGS = 500
/** M9가 반환하는 미배분 차원의 최대 수다. */
export const UNMAPPED_DIMENSION_LIMIT = 100

export function projectMappingDto(record: ProjectMappingRecord): ProjectMappingDto {
  return {
    id: record.id,
    provider: record.provider,
    externalAccountId: record.externalAccountId,
    dimensionType: record.dimensionType,
    dimensionId: record.dimensionId,
    projectId: record.projectId,
    validFrom: record.validFrom,
    validUntil: record.validUntil,
    version: record.version,
    createdBy: record.createdBy,
    createdAt: record.createdAt.toISOString(),
  }
}

/** 조직의 매핑과 미배분 차원을 조회한다(UC39, M9). 청구 관리 권한이 필요하다. */
export class ListBillingMappings {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(context: RequestContext, organizationId: string): Promise<BillingMappingListDto> {
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'billing.manage')
      const items = await tx.actuals.listMappings(organizationId)
      return {
        items: items.map(projectMappingDto),
        unmapped: await tx.actuals.listUnmappedDimensions(organizationId, UNMAPPED_DIMENSION_LIMIT),
        version: items[0]?.version ?? 0,
      }
    })
  }
}

export interface CreateBillingMappingInput {
  /** 요청할 때 확인한 조직의 마지막 매핑 개정 번호다. 매핑이 없으면 0이다. */
  readonly expectedMappingVersion: number
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: string
  readonly dimensionId: string
  readonly projectId: string
  readonly validFrom: string
  readonly validUntil?: string | null
}

/**
 * 외부 차원 1개를 조직 프로젝트에 매핑한다(UC39, M10). 먼저 차원 값이 정확한 ID인지와 기간을 확인하고, 조직 행을 잠근 뒤
 * 예상 개정 번호를 비교한다. 다음으로 같은 조직의 프로젝트인지 확인하고, 종료일이 없는 이전 매핑은 새 시작일에 종료한다.
 * 그 밖에 기간이 겹치면 409로 거부한다. 매핑하지 않은 차원은 미배분으로 남기며, 사용량 비율로 배분하지 않는다.
 */
export class CreateBillingMapping {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly ids: IdGenerator
    },
  ) {}

  async execute(
    context: RequestContext,
    organizationId: string,
    input: CreateBillingMappingInput,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingMappingResultDto> {
    const validUntil = input.validUntil ?? null
    const issues = projectMappingIssues({ ...input, validUntil })
    if (issues.length > 0)
      throw new PlatformError('VALIDATION_FAILED', '매핑 입력을 확인한다.', {
        fieldErrors: issues.map(({ path, code }) => ({
          path,
          code,
          message: '매핑 입력을 확인한다',
        })),
      })
    const work = async (tx: BillingTransactionalPorts): Promise<BillingMappingResultDto> => {
      await requireOrganization(tx, context, organizationId, 'billing.manage', true)
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      const version = await tx.actuals.mappingVersion(organizationId)
      if (version !== input.expectedMappingVersion)
        throw new PlatformError('BILLING_MAPPING_CONFLICT', undefined, { details: { version } })
      const project = await tx.projects.findInOrganizations(input.projectId, [organizationId])
      if (project === null) throw new PlatformError('NOT_FOUND')
      const existing = await tx.actuals.listMappings(organizationId)
      if (existing.length >= MAX_ORGANIZATION_MAPPINGS)
        throw new PlatformError(
          'QUOTA_EXCEEDED',
          `조직의 매핑은 ${MAX_ORGANIZATION_MAPPINGS}개까지 저장한다.`,
        )
      const rule = {
        provider: input.provider,
        externalAccountId: input.externalAccountId,
        dimensionType: input.dimensionType as MappingDimensionType,
        dimensionId: input.dimensionId,
        validFrom: input.validFrom,
        validUntil,
      }
      const plan = planProjectMapping(existing, rule)
      if (!plan.ok)
        throw new PlatformError(
          'BILLING_MAPPING_CONFLICT',
          '같은 외부 차원의 매핑 기간이 겹친다.',
          {
            details: { version, conflictingIds: plan.conflictingIds },
          },
        )
      if (plan.close !== null)
        await tx.actuals.closeMapping(organizationId, plan.close.id, plan.close.validUntil)
      const record: ProjectMappingRecord = {
        ...rule,
        id: this.dependencies.ids.next(),
        organizationId,
        projectId: project.id,
        version: version + 1,
        createdBy: context.actor.userId,
        createdAt: context.now,
      }
      await tx.actuals.insertMapping(record)
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'billing.mapping_created',
          targetId: record.id,
          details: {
            provider: record.provider,
            externalAccountId: record.externalAccountId,
            dimensionType: record.dimensionType,
            dimensionId: record.dimensionId,
            projectId: record.projectId,
            validFrom: record.validFrom,
            version: record.version,
            // 감사 세부 값은 null을 저장하지 않으므로, 종료일과 종료한 매핑이 없으면 빈 문자열이다.
            validUntil: record.validUntil ?? '',
            closedMappingId: plan.close?.id ?? '',
          },
        },
        tx.audit,
      )
      return {
        mapping: projectMappingDto(record),
        closedMappingId: plan.close?.id ?? null,
        version: record.version,
      }
    }
    return transaction ? work(transaction) : this.dependencies.unitOfWork.run(work)
  }
}
