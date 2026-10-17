import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EvidenceFile,
  EvidenceStore,
  EvidenceSummaryRecord,
} from '@/application/platform/ports/evidence-store'
import type { EvidenceRecord } from '@/application/platform/ports/ingestion'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

interface EvidenceRow {
  id: string
  source_id: string
  run_id: string
  organization_id: string | null
  source_url: string
  page_index: number
  raw_hash: string
  byte_length: number
  content_type: EvidenceRecord['contentType']
  observed_at: Date | string
  parser_version: string
}

const scopeOf = (organizationId: string | null): ReferenceScope =>
  organizationId === null ? { kind: 'public' } : { kind: 'organization', organizationId }
const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()

function evidenceOf(row: EvidenceRow): EvidenceRecord {
  return {
    id: row.id,
    sourceId: row.source_id,
    runId: row.run_id,
    scope: scopeOf(row.organization_id),
    sourceUrl: row.source_url,
    pageIndex: Number(row.page_index),
    rawHash: row.raw_hash,
    byteLength: Number(row.byte_length),
    contentType: row.content_type,
    observedAt: new Date(row.observed_at),
    parserVersion: row.parser_version,
  }
}

const EVIDENCE_COLUMNS = sql`e.id,e.source_id,e.run_id,e.organization_id,e.source_url,e.page_index,e.raw_hash,e.byte_length,e.content_type,e.observed_at,e.parser_version`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** DB 오류를 원문 근거를 읽을 수 없다는 오류로 바꾼다. 원문·SQL을 오류 메시지에 넣지 않는다. */
async function guarded<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (error) {
    if (error instanceof PlatformError) throw error
    throw new PlatformError('EVIDENCE_UNAVAILABLE')
  }
}

/** 기존 Neon DB의 원문 근거를 읽는다. 목록·요약은 원문 열을 선택하지 않고, 파일 읽기만 원문 바이트를 가져온다. */
export class DbEvidenceStore implements EvidenceStore {
  constructor(private readonly database: PlatformDatabase) {}

  findSummary(evidenceId: string): Promise<EvidenceSummaryRecord | null> {
    if (!UUID.test(evidenceId)) return Promise.resolve(null)
    return guarded(async () => {
      const result = await this.database
        .execute(sql`select ${EVIDENCE_COLUMNS}, s.kind as source_kind,
        (e.scope_key='public' and exists (
          select 1 from reference_revision_evidence l
          join catalog_release_items i on i.revision_id=l.revision_id and i.scope_key='public'
          join catalog_release_manifests m on m.release_id=i.release_id and m.source='publication'
          where l.evidence_id=e.id
            and not exists (select 1 from catalog_release_withdrawals w where w.release_id=i.release_id)
        )) as published
        from source_evidence e join catalog_sources s on s.id=e.source_id
        where e.id=${evidenceId}`)
      const row = result.rows[0] as
        | (EvidenceRow & { source_kind: EvidenceSummaryRecord['sourceKind']; published: boolean })
        | undefined
      return row === undefined
        ? null
        : { ...evidenceOf(row), sourceKind: row.source_kind, published: row.published === true }
    })
  }

  readFile(
    evidenceId: string,
    allowedScopes: readonly ReferenceScope[],
  ): Promise<EvidenceFile | null> {
    if (!UUID.test(evidenceId) || allowedScopes.length === 0) return Promise.resolve(null)
    return guarded(async () => {
      const scopeKeys = allowedScopes.map(scopeKeyOf)
      const result = await this.database
        .execute(sql`select ${EVIDENCE_COLUMNS}, coalesce(e.raw_bytes,(select b.raw_bytes from source_evidence_blobs b where b.scope_key=e.scope_key and b.raw_hash=e.raw_blob_hash)) as raw_bytes
        from source_evidence e
        where e.id=${evidenceId} and e.scope_key in (${sql.join(
          scopeKeys.map((key) => sql`${key}`),
          sql`, `,
        )})`)
      const row = result.rows[0] as (EvidenceRow & { raw_bytes: Uint8Array }) | undefined
      if (row === undefined) return null
      const bytes = new Uint8Array(row.raw_bytes)
      // DB CHECK가 저장 시 해시를 검사하지만, 읽은 바이트도 다시 확인해 전송 중 변형을 원문으로 내보내지 않는다.
      if (
        bytes.byteLength !== Number(row.byte_length) ||
        createHash('sha256').update(bytes).digest('hex') !== row.raw_hash
      )
        throw new PlatformError('EVIDENCE_UNAVAILABLE')
      return { evidence: evidenceOf(row), bytes }
    })
  }
}

/** DB를 설정하지 않은 배포의 근거 저장소다. 원문을 빈 값으로 대신하지 않고 읽을 수 없다고 알린다. */
export class UnavailableEvidenceStore implements EvidenceStore {
  findSummary(): Promise<EvidenceSummaryRecord | null> {
    return Promise.reject(new PlatformError('EVIDENCE_UNAVAILABLE'))
  }

  readFile(): Promise<EvidenceFile | null> {
    return Promise.reject(new PlatformError('EVIDENCE_UNAVAILABLE'))
  }
}
