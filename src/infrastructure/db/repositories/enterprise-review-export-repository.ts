import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  enterpriseReviewReportValue,
  enterpriseReviewCsv,
} from '@/application/enterprise/use-cases/export-portfolio-review'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  ENTERPRISE_REVIEW_ARTIFACT_MAX_BYTES,
  type EnterpriseReviewExportRepository,
  type StoredEnterpriseReviewExport,
} from '@/application/enterprise/ports/enterprise-review-export'
import type { EnterpriseReviewReader } from '@/application/enterprise/ports/enterprise-review-reader'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { parseEnterpriseReviewExportReceipt } from '@/infrastructure/persistence/enterprise-review-export-schema'
import type { PlatformDatabase } from './platform-database'

const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const integrity = () => new PlatformError('INTEGRITY_VIOLATION')
/** 저장된 값만 복원한다. 현재 역할·이용권은 호출 use case가 매 응답에 별도 검사한다. */
export class DrizzleEnterpriseReviewExportRepository implements EnterpriseReviewExportRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly reviews?: EnterpriseReviewReader,
  ) {}
  private async verify(value: StoredEnterpriseReviewExport) {
    const r = parseEnterpriseReviewExportReceipt(value.receipt),
      { bytes, mimeType } = value.artifact
    if (
      !this.reviews ||
      !(bytes instanceof Uint8Array) ||
      bytes.length === 0 ||
      bytes.length > ENTERPRISE_REVIEW_ARTIFACT_MAX_BYTES ||
      hash(bytes) !== r.contentHash ||
      mimeType !== (r.artifactFormat === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8')
    )
      throw integrity()
    if (r.artifactFormat === 'pdf') {
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw integrity()
    } else {
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        throw integrity()
      }
    }
    const scope = { organizationId: r.organizationId, dataMode: r.dataMode }
    const packet = await this.reviews.getFixed(scope, r.fixed.kind, r.fixed.runId)
    if (
      !packet?.fixed ||
      canonicalJson(packet.fixed) !== canonicalJson(r.fixed) ||
      canonicalJson(packet.engineRefs) !== canonicalJson(r.engineRefs) ||
      canonicalJson(packet.candidate.period) !== canonicalJson(r.returnPosition.period) ||
      packet.syntheticDependency !== r.syntheticDependency
    )
      throw integrity()
    const projection = enterpriseReviewReportValue(
      scope,
      packet,
      r.outputPolicy.projection,
      r.returnPosition,
    )
    if (
      hash(canonicalJson(projection)) !== r.projectionHash ||
      (r.artifactFormat === 'csv' &&
        hash(enterpriseReviewCsv({ ...projection, projectionHash: r.projectionHash })) !==
          r.contentHash)
    )
      throw integrity()
    return { receipt: r, packet }
  }
  async insert(value: StoredEnterpriseReviewExport) {
    if (!this.writable) throw new Error('영속 출력 저장은 쓰기 transaction에서만 허용합니다.')
    const { receipt: r, packet } = await this.verify(value),
      kind = r.fixed.kind
    await this.database.execute(sql`insert into enterprise_review_export_receipts
      (id,organization_id,data_mode,actor_user_id,logical_command_id,command_hash,report_kind,portfolio_evaluation_id,decision_evaluation_id,tca_evaluation_id,economic_revision_id,economic_service_id,fixed_fingerprint,projection_hash,content_hash,artifact_format,projection,payload,payload_hash,created_at)
      values (${r.id},${r.organizationId},${r.dataMode},${r.actorUserId},${r.logicalCommandId},${r.commandHash},${kind},${kind === 'portfolio' ? r.fixed.runId : null},${kind === 'decision' ? r.fixed.runId : null},${kind === 'tca' ? r.fixed.runId : null},${kind === 'economic' ? r.fixed.runId : null},${kind === 'economic' ? packet.candidate.targetId : null},${r.fixed.fingerprint},${r.projectionHash},${r.contentHash},${r.artifactFormat},${r.outputPolicy.projection},${JSON.stringify(r)}::jsonb,${hash(canonicalJson(r))},${r.createdAt}::timestamptz)`)
    await this.database
      .execute(sql`insert into enterprise_review_export_artifacts (receipt_id,organization_id,data_mode,mime_type,artifact_base64,byte_length,content_hash)
      values (${r.id},${r.organizationId},${r.dataMode},${value.artifact.mimeType},${Buffer.from(value.artifact.bytes).toString('base64')},${value.artifact.bytes.length},${r.contentHash})`)
  }
  private async read(query: ReturnType<typeof sql>): Promise<StoredEnterpriseReviewExport | null> {
    const result = await this.database.execute(query),
      row = result.rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    if (typeof row.artifact_base64 !== 'string') throw integrity()
    const receipt = parseEnterpriseReviewExportReceipt(row.payload),
      bytes = new Uint8Array(Buffer.from(row.artifact_base64, 'base64'))
    const value: StoredEnterpriseReviewExport = {
      receipt,
      artifact: {
        bytes,
        mimeType: row.mime_type as StoredEnterpriseReviewExport['artifact']['mimeType'],
      },
    }
    const { packet } = await this.verify(value)
    const columnRefs = {
      portfolio_evaluation_id: 'portfolio',
      decision_evaluation_id: 'decision',
      tca_evaluation_id: 'tca',
      economic_revision_id: 'economic',
    }
    if (
      row.id !== receipt.id ||
      row.organization_id !== receipt.organizationId ||
      row.data_mode !== receipt.dataMode ||
      row.actor_user_id !== receipt.actorUserId ||
      row.logical_command_id !== receipt.logicalCommandId ||
      row.command_hash !== receipt.commandHash ||
      row.report_kind !== receipt.fixed.kind ||
      row.fixed_fingerprint !== receipt.fixed.fingerprint ||
      row.projection_hash !== receipt.projectionHash ||
      row.content_hash !== receipt.contentHash ||
      row.artifact_hash !== receipt.contentHash ||
      row.artifact_format !== receipt.artifactFormat ||
      row.economic_service_id !==
        (receipt.fixed.kind === 'economic' ? packet.candidate.targetId : null) ||
      row.projection !== receipt.outputPolicy.projection ||
      hash(canonicalJson(receipt)) !== row.payload_hash ||
      Number(row.byte_length) !== bytes.length ||
      Buffer.from(bytes).toString('base64') !== row.artifact_base64 ||
      new Date(String(row.created_at)).getTime() !== Date.parse(receipt.createdAt) ||
      Object.entries(columnRefs).some(
        ([column, kind]) =>
          row[column] !== (receipt.fixed.kind === kind ? receipt.fixed.runId : null),
      )
    )
      throw integrity()
    return value
  }
  getById(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    return this.read(
      sql`select r.*,a.mime_type,a.artifact_base64,a.byte_length,a.content_hash artifact_hash from enterprise_review_export_receipts r left join enterprise_review_export_artifacts a on a.receipt_id=r.id and a.organization_id=r.organization_id and a.data_mode=r.data_mode where r.organization_id=${scope.organizationId} and r.data_mode=${scope.dataMode} and r.id=${id}`,
    )
  }
  getByCommand(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(actorUserId)
    assertEnterpriseUuid(logicalCommandId)
    return this.read(
      sql`select r.*,a.mime_type,a.artifact_base64,a.byte_length,a.content_hash artifact_hash from enterprise_review_export_receipts r left join enterprise_review_export_artifacts a on a.receipt_id=r.id and a.organization_id=r.organization_id and a.data_mode=r.data_mode where r.organization_id=${scope.organizationId} and r.data_mode=${scope.dataMode} and r.actor_user_id=${actorUserId} and r.logical_command_id=${logicalCommandId}`,
    )
  }
}
