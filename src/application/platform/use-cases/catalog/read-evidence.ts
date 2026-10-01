import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EvidenceFileDto, EvidenceSummaryDto } from '@/application/platform/dtos/evidence'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EvidenceStore,
  EvidenceSummaryRecord,
} from '@/application/platform/ports/evidence-store'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { Permission } from '@/domain/platform/access/permissions'

export interface ReadEvidenceDependencies {
  readonly evidence: EvidenceStore
  readonly unitOfWork: UnitOfWork<TransactionalPorts>
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'text/csv': 'csv',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/html': 'html',
  'application/zip': 'zip',
}

function dtoOf(record: EvidenceSummaryRecord): EvidenceSummaryDto {
  return {
    id: record.id,
    scope: record.scope,
    sourceKind: record.sourceKind,
    sourceUrl: record.sourceUrl,
    rawHash: record.rawHash,
    byteLength: record.byteLength,
    contentType: record.contentType,
    observedAt: record.observedAt.toISOString(),
    parserVersion: record.parserVersion,
    published: record.published,
  }
}

/** 근거 범위의 관리 권한이다. 공개 근거는 가격 편집, 조직 청구 근거는 청구 관리, 나머지 조직 근거는 계약 관리다. */
function managementPermission(record: EvidenceSummaryRecord): Permission {
  if (record.scope.kind === 'public') return 'catalog.edit'
  return record.sourceKind === 'billing_api' || record.sourceKind === 'billing_csv'
    ? 'billing.manage'
    : 'contract.manage'
}

/**
 * 근거 관리 권한을 확인한다. 조직 구성원이 아닌 사용자와, 공개 가격 역할이 없는 사용자의 미발행 공개 근거는 존재를
 * 알리지 않으므로 404다. 반면 같은 조직의 권한 부족과, 이미 공개한 근거의 원문 요청은 403이다.
 */
function requireManagement(actor: Actor, record: EvidenceSummaryRecord): void {
  const result = authorize(actor, managementPermission(record), record.scope)
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member' || (record.scope.kind === 'public' && !record.published))
    throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}

/**
 * 원문 근거를 읽는다(UC14, P17·P18). 요약은 발행한 공개 근거면 익명도 읽을 수 있고, 나머지는 범위의 관리 권한이
 * 필요하다. 원문 파일은 항상 관리 권한이 필요하며, 허용한 범위만 조회 조건에 넣어 읽고, 파일 접근 사실을 감사 기록에
 * 남긴다.
 */
export class ReadEvidence {
  constructor(private readonly dependencies: ReadEvidenceDependencies) {}

  async summary(context: RequestContext, evidenceId: string): Promise<EvidenceSummaryDto> {
    const record = await this.dependencies.evidence.findSummary(evidenceId)
    if (record === null) throw new PlatformError('NOT_FOUND')
    if (!(record.scope.kind === 'public' && record.published)) {
      if (context.actor.kind !== 'user') throw new PlatformError('NOT_FOUND')
      requireManagement(context.actor, record)
    }
    return dtoOf(record)
  }

  async file(context: RequestContext, evidenceId: string): Promise<EvidenceFileDto> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const record = await this.dependencies.evidence.findSummary(evidenceId)
    if (record === null) throw new PlatformError('NOT_FOUND')
    requireManagement(context.actor, record)
    const file = await this.dependencies.evidence.readFile(evidenceId, [record.scope])
    if (file === null) throw new PlatformError('NOT_FOUND')
    await this.dependencies.unitOfWork.run((tx) =>
      recordAuditEvent(
        context,
        {
          organizationId: record.scope.kind === 'public' ? null : record.scope.organizationId,
          action: 'catalog_evidence.downloaded',
          targetId: record.id,
          details: { byteLength: file.evidence.byteLength },
        },
        tx.audit,
      ),
    )
    return {
      evidence: dtoOf(record),
      fileName: `evidence-${record.id}.${EXTENSIONS[record.contentType] ?? 'bin'}`,
      contentType: record.contentType,
      bytes: file.bytes,
    }
  }
}
