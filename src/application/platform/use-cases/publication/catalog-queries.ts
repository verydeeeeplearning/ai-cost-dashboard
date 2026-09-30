import type { ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ChangeSetSummaryRecord } from '@/application/platform/ports/change-sets'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize } from '@/domain/platform/access/authorize'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ChangeSetStatus } from '@/domain/platform/publication/change-set'
import type { PriceChange } from '@/domain/platform/publication/price-changes'
import {
  changeSetDto,
  organizationIdOf,
  requireChangeSet,
  requireCurrentRevision,
  userIdOf,
} from './change-set-support'

const PAGE_LIMIT = 50

export interface ChangeSetSummaryDto {
  readonly id: string
  readonly scope: ReferenceScope
  readonly status: ChangeSetStatus
  readonly baseReleaseId: string
  readonly note: string | null
  readonly revisionNumber: number
  readonly changeCount: number
  readonly validated: boolean
  readonly blockingCount: number | null
  readonly warningCount: number | null
  readonly updatedAt: string
}

export interface ChangeSetDetailDto extends ChangeSetDto {
  readonly changes: readonly PriceChange[]
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CatalogAuditEventDto {
  readonly id: number
  readonly action: string
  readonly targetId: string | null
  readonly actorUserId: string | null
  readonly occurredAt: string
  readonly details: Readonly<Record<string, unknown>>
}

export interface CursorPageDto<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

/** 가격 관리 화면이 읽는 가격 발행·수집 감사 동작이다. 사용자·프로젝트 감사는 포함하지 않는다. */
export const CATALOG_AUDIT_ACTIONS: readonly AuditAction[] = [
  'reference_file.imported',
  'catalog_evidence.downloaded',
  'catalog.change_set_created',
  'catalog.change_set_updated',
  'catalog.validated',
  'catalog.submitted',
  'catalog.approved',
  'catalog.rejected',
  'catalog.published',
  'catalog.withdrawn',
]

/**
 * 가격 관리 목록의 권한을 확인한다. 공개 범위는 catalog.edit, 조직 범위는 contract.manage가 필요하다. 목록은 특정
 * 자료의 존재를 드러내지 않으므로 공개 범위의 권한 부족은 403이고, 조직 구성원이 아니면 404다.
 */
export function requireCatalogManager(context: RequestContext, scope: ReferenceScope): void {
  userIdOf(context)
  const result = authorize(
    context.actor,
    scope.kind === 'public' ? 'catalog.edit' : 'contract.manage',
    scope,
  )
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member') throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}

function summaryOf(record: ChangeSetSummaryRecord): ChangeSetSummaryDto {
  return {
    id: record.header.id,
    scope: record.header.scope,
    status: record.header.status,
    baseReleaseId: record.header.baseReleaseId,
    note: record.header.note,
    revisionNumber: record.revisionNumber,
    changeCount: record.changeCount,
    validated: record.blockingCount !== null,
    blockingCount: record.blockingCount,
    warningCount: record.warningCount,
    updatedAt: record.header.updatedAt.toISOString(),
  }
}

function encodeCursor(values: readonly (string | number)[]): string {
  return Buffer.from(JSON.stringify(values)).toString('base64url')
}
function decodeCursor(cursor: string | undefined): unknown[] | undefined {
  if (cursor === undefined) return undefined
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown
    if (Array.isArray(value)) return value
  } catch {
    // 형식이 틀린 커서는 아래에서 거부한다.
  }
  throw new PlatformError('VALIDATION_FAILED', '목록 위치(cursor)가 올바르지 않다.')
}

/** 가격 관리 조회 유스케이스다(P4, P6, P19). 모든 조회는 범위 권한을 먼저 확인한다. */
export class CatalogQueries {
  constructor(private readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>) {}

  /** P4: 범위의 변경 세트를 최근 갱신 순서로 반환한다. */
  async listChangeSets(
    context: RequestContext,
    query: {
      readonly scope: ReferenceScope
      readonly status?: ChangeSetStatus
      readonly cursor?: string
    },
  ): Promise<CursorPageDto<ChangeSetSummaryDto>> {
    requireCatalogManager(context, query.scope)
    const cursor = decodeCursor(query.cursor)
    if (
      cursor !== undefined &&
      (cursor.length !== 2 || typeof cursor[0] !== 'string' || typeof cursor[1] !== 'string')
    )
      throw new PlatformError('VALIDATION_FAILED', '목록 위치(cursor)가 올바르지 않다.')
    return this.unitOfWork.run(async (tx) => {
      const records = await tx.changeSets.listChangeSets(query.scope, {
        ...(query.status === undefined ? {} : { status: query.status }),
        limit: PAGE_LIMIT + 1,
        ...(cursor === undefined
          ? {}
          : { cursor: { updatedAt: new Date(cursor[0] as string), id: cursor[1] as string } }),
      })
      const page = records.slice(0, PAGE_LIMIT)
      const last = page.at(-1)
      return {
        items: page.map(summaryOf),
        nextCursor:
          records.length > PAGE_LIMIT && last !== undefined
            ? encodeCursor([last.header.updatedAt.toISOString(), last.header.id])
            : null,
      }
    })
  }

  /** P6: 변경 세트의 현재 개정·검증·승인과 변경 목록을 반환한다. */
  getChangeSet(context: RequestContext, changeSetId: string): Promise<ChangeSetDetailDto> {
    return this.unitOfWork.run(async (tx) => {
      const header = await requireChangeSet(tx, context, changeSetId, false)
      const revision = await requireCurrentRevision(tx, header)
      const approval = await tx.changeSets.findApproval(revision.id)
      return {
        ...changeSetDto(header, revision, false, approval),
        changes: revision.changes,
        createdBy: header.createdBy,
        createdAt: header.createdAt.toISOString(),
        updatedAt: header.updatedAt.toISOString(),
      }
    })
  }

  /**
   * P19: 범위의 가격 발행·수집 감사를 반환한다(UC45). 공개 범위는 조직이 없는 공개 가격 감사만, 조직 범위는 현재
   * 조직의 계약 감사만 읽는다. 전역 가격 권한으로 다른 조직이나 일반 프로젝트의 감사를 읽을 수 없다.
   */
  async readAudit(
    context: RequestContext,
    query: { readonly scope: ReferenceScope; readonly cursor?: string },
  ): Promise<CursorPageDto<CatalogAuditEventDto>> {
    requireCatalogManager(context, query.scope)
    const cursor = decodeCursor(query.cursor)
    if (
      cursor !== undefined &&
      (cursor.length !== 2 || typeof cursor[0] !== 'string' || typeof cursor[1] !== 'number')
    )
      throw new PlatformError('VALIDATION_FAILED', '목록 위치(cursor)가 올바르지 않다.')
    return this.unitOfWork.run(async (tx) => {
      const events = await tx.audit.list(organizationIdOf(query.scope), {
        limit: PAGE_LIMIT + 1,
        actions: CATALOG_AUDIT_ACTIONS,
        ...(cursor === undefined
          ? {}
          : { cursor: { occurredAt: new Date(cursor[0] as string), id: cursor[1] as number } }),
      })
      const page = events.slice(0, PAGE_LIMIT)
      const last = page.at(-1)
      return {
        items: page.map((event) => ({
          id: event.id,
          action: event.action,
          targetId: event.target.id,
          actorUserId: event.actor.kind === 'user' ? event.actor.userId : null,
          occurredAt: event.occurredAt.toISOString(),
          details: event.details,
        })),
        nextCursor:
          events.length > PAGE_LIMIT && last !== undefined
            ? encodeCursor([last.occurredAt.toISOString(), last.id])
            : null,
      }
    })
  }
}
