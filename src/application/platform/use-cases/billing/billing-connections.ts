import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  BillingConnectionDto,
  BillingConnectionListDto,
} from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingConnectionRecord,
  BillingConnectionRegistry,
} from '@/application/platform/ports/billing-connections'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import type { PlatformAction } from '@/domain/platform/access/required-permission'

/** 전체 청구 연결 수의 초기 한도다. */
export const MAX_BILLING_CONNECTIONS = 10
/** 조직당 청구 연결 수의 초기 한도다. */
export const MAX_ORGANIZATION_BILLING_CONNECTIONS = 2

const invalid = (path: string, code: string, message: string) =>
  new PlatformError('VALIDATION_FAILED', message, { fieldErrors: [{ path, code, message }] })

/** 연결의 응답이다. 키 원문과 환경 변수 이름은 없고, 키 설정 여부만 등록부에서 읽는다. */
export function billingConnectionDto(
  record: BillingConnectionRecord,
  registry: BillingConnectionRegistry,
): BillingConnectionDto {
  return {
    id: record.id,
    alias: record.alias,
    provider: record.provider,
    externalAccountId: record.externalAccountId,
    allowedDimensions: record.allowedDimensions,
    enabled: record.enabled,
    version: record.version,
    credentialConfigured: registry.find(record.alias)?.credentialConfigured ?? false,
    lastCheckedAt: record.lastCheckedAt?.toISOString() ?? null,
    lastSuccessAt: record.lastSuccessAt?.toISOString() ?? null,
    lastErrorCode: record.lastErrorCode,
    createdAt: record.createdAt.toISOString(),
  }
}

/** 요청한 차원이 등록부의 허용 차원 안에 있는지 확인하고, 중복을 지워 정렬한다. */
function allowedDimensionsOf(
  requested: readonly string[],
  registered: readonly string[],
): readonly string[] {
  const dimensions = [...new Set(requested)].sort()
  if (dimensions.some((dimension) => !registered.includes(dimension)))
    throw invalid('allowedDimensions', 'DIMENSION_NOT_ALLOWED', '등록부가 허용한 차원만 선택한다')
  return dimensions
}

/**
 * 청구 연결을 찾고 권한을 확인한다. 연결이 없거나 구성원이 아닌 조직의 연결은 404, 같은 조직의 권한 부족은 403이다.
 */
export async function requireBillingConnection(
  tx: BillingTransactionalPorts,
  context: RequestContext,
  connectionId: string,
  action: PlatformAction,
  lock = false,
): Promise<BillingConnectionRecord> {
  const organizationId = await tx.billingConnections.findConnectionOrganization(connectionId)
  if (organizationId === null) throw new PlatformError('NOT_FOUND')
  await requireOrganization(tx, context, organizationId, action, lock)
  const record = lock
    ? await tx.billingConnections.lockConnection(organizationId, connectionId)
    : await tx.billingConnections.findConnection(organizationId, connectionId)
  if (record === null) throw new PlatformError('NOT_FOUND')
  return record
}

export interface CreateBillingConnectionInput {
  readonly alias: string
  readonly externalAccountId: string
  readonly allowedDimensions: readonly string[]
}

/**
 * 관리자가 서버 등록부의 alias를 조직의 청구 연결로 만든다(UC32, M2). 등록부의 alias가 현재 조직에 속하고, 계정이 같고,
 * 차원이 허용 목록 안에 있어야 한다. 다른 조직의 alias와 없는 alias는 같은 오류로 거부해 존재를 알리지 않는다. 연결마다
 * 청구 API 출처를 함께 만든다.
 */
export class CreateBillingConnection {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly registry: BillingConnectionRegistry
      readonly ids: IdGenerator
    },
  ) {}

  execute(
    context: RequestContext,
    organizationId: string,
    input: CreateBillingConnectionInput,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingConnectionDto> {
    const run = <T>(work: (tx: BillingTransactionalPorts) => Promise<T>) =>
      transaction ? work(transaction) : this.dependencies.unitOfWork.run(work)
    return run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'billing.manage', true)
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      const registered = this.dependencies.registry.find(input.alias)
      if (registered === null || registered.organizationId !== organizationId.toLowerCase())
        throw invalid(
          'alias',
          'CONNECTION_NOT_REGISTERED',
          '운영자가 이 조직에 등록한 연결 이름이 아니다',
        )
      if (registered.externalAccountId !== input.externalAccountId)
        throw invalid('externalAccountId', 'ACCOUNT_MISMATCH', '등록부의 공급업체 계정과 다르다')
      const allowedDimensions = allowedDimensionsOf(
        input.allowedDimensions,
        registered.allowedDimensions,
      )
      if ((await tx.billingConnections.findConnectionByAlias(input.alias)) !== null)
        throw new PlatformError('BILLING_CONNECTION_CONFLICT', '이미 연결한 이름이다.')
      if (
        (await tx.billingConnections.countConnections(organizationId)) >=
          MAX_ORGANIZATION_BILLING_CONNECTIONS ||
        (await tx.billingConnections.countConnections(null)) >= MAX_BILLING_CONNECTIONS
      )
        throw new PlatformError(
          'QUOTA_EXCEEDED',
          `청구 연결은 조직당 ${MAX_ORGANIZATION_BILLING_CONNECTIONS}개, 전체 ${MAX_BILLING_CONNECTIONS}개까지다.`,
        )
      const sourceId = this.dependencies.ids.next()
      await tx.billingConnections.insertApiSource({
        id: sourceId,
        organizationId,
        provider: registered.provider,
      })
      const record: BillingConnectionRecord = {
        id: this.dependencies.ids.next(),
        organizationId,
        sourceId,
        provider: registered.provider,
        alias: input.alias,
        externalAccountId: input.externalAccountId,
        allowedDimensions,
        enabled: true,
        version: 1,
        lastCheckedAt: null,
        lastSuccessAt: null,
        lastErrorCode: null,
        createdBy: context.actor.userId,
        createdAt: context.now,
      }
      await tx.billingConnections.insertConnection(record)
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'billing.connection_created',
          targetId: record.id,
          details: {
            alias: record.alias,
            provider: record.provider,
            externalAccountId: record.externalAccountId,
          },
        },
        tx.audit,
      )
      return billingConnectionDto(record, this.dependencies.registry)
    })
  }
}

/** 조직의 청구 연결 목록이다(UC33, M1). 청구 관리 권한이 필요하다. */
export class ListBillingConnections {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly registry: BillingConnectionRegistry
    },
  ) {}

  execute(context: RequestContext, organizationId: string): Promise<BillingConnectionListDto> {
    return this.dependencies.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'billing.manage')
      const records = await tx.billingConnections.listConnections(organizationId)
      return {
        items: records.map((record) => billingConnectionDto(record, this.dependencies.registry)),
        liveSyncAllowed: this.dependencies.registry.liveSyncAllowed(),
      }
    })
  }
}

export interface UpdateBillingConnectionInput {
  readonly expectedVersion: number
  readonly enabled?: boolean
  readonly allowedDimensions?: readonly string[]
}

/**
 * 관리자가 연결의 활성 여부와 차원을 바꾼다(UC33, M3). 현재 버전이 예상 버전과 다르면 409다. 연결을 끄면 수집에서
 * 제외할 뿐 확정한 실적은 삭제하지 않는다. 바뀐 값이 없으면 버전과 감사 기록을 남기지 않는다.
 */
export class UpdateBillingConnection {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly registry: BillingConnectionRegistry
    },
  ) {}

  execute(
    context: RequestContext,
    connectionId: string,
    input: UpdateBillingConnectionInput,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingConnectionDto> {
    const run = <T>(work: (tx: BillingTransactionalPorts) => Promise<T>) =>
      transaction ? work(transaction) : this.dependencies.unitOfWork.run(work)
    return run(async (tx) => {
      const record = await requireBillingConnection(
        tx,
        context,
        connectionId,
        'billing.manage',
        true,
      )
      if (record.version !== input.expectedVersion)
        throw new PlatformError('BILLING_CONNECTION_CONFLICT', undefined, {
          details: { version: record.version },
        })
      const registered = this.dependencies.registry.find(record.alias)
      const allowedDimensions =
        input.allowedDimensions === undefined
          ? record.allowedDimensions
          : allowedDimensionsOf(input.allowedDimensions, registered?.allowedDimensions ?? [])
      const enabled = input.enabled ?? record.enabled
      const changed =
        enabled !== record.enabled ||
        allowedDimensions.join(',') !== record.allowedDimensions.join(',')
      if (!changed) return billingConnectionDto(record, this.dependencies.registry)
      const updated = { ...record, enabled, allowedDimensions, version: record.version + 1 }
      await tx.billingConnections.updateConnection(record.id, {
        enabled,
        allowedDimensions,
        version: updated.version,
        at: context.now,
      })
      await recordAuditEvent(
        context,
        {
          organizationId: record.organizationId,
          action: 'billing.connection_changed',
          targetId: record.id,
          details: { enabled, allowedDimensions, version: updated.version },
        },
        tx.audit,
      )
      return billingConnectionDto(updated, this.dependencies.registry)
    })
  }
}
