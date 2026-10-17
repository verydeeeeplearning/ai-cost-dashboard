import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CandidateRecord,
  CatalogSourceRecord,
  CatalogSourceSummary,
  EvidenceRecord,
  IngestionRepository,
  IngestionRunRecord,
  NewEvidence,
  RunCheckpoint,
  RunLease,
  PublishedModelMapping,
} from '@/application/platform/ports/ingestion'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const scopeOf = (organizationId: string | null): ReferenceScope =>
  organizationId === null ? { kind: 'public' } : { kind: 'organization', organizationId }

interface RunRow {
  attempt_count: number
  model_mapping_alias_ids: string[] | null
  cursor: string | null
  model_mapping_release_id: string | null
  id: string
  source_id: string
  organization_id: string | null
  trigger: IngestionRunRecord['trigger']
  dedup_key: string
  parser_version: string
  status: IngestionRunRecord['status']
  page_count: number
  record_count: number
  last_error_code: string | null
  request_id: string
  created_by: string | null
  created_at: Date | string
  finished_at: Date | string | null
}
const runOf = (row: RunRow): IngestionRunRecord => ({
  attemptCount: Number(row.attempt_count),
  ...(row.model_mapping_alias_ids === null
    ? {}
    : { modelMappingAliasIds: row.model_mapping_alias_ids }),
  cursor: row.cursor,
  id: row.id,
  modelMappingReleaseId: row.model_mapping_release_id,
  sourceId: row.source_id,
  scope: scopeOf(row.organization_id),
  trigger: row.trigger,
  dedupKey: row.dedup_key,
  parserVersion: row.parser_version,
  status: row.status,
  pageCount: Number(row.page_count),
  recordCount: Number(row.record_count),
  lastErrorCode: row.last_error_code,
  requestId: row.request_id,
  createdBy: row.created_by,
  createdAt: new Date(row.created_at),
  finishedAt: row.finished_at === null ? null : new Date(row.finished_at),
})

interface EvidenceRow {
  safe_response_metadata: Record<string, string | number>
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
const evidenceOf = (row: EvidenceRow): EvidenceRecord => ({
  ...(Object.keys(row.safe_response_metadata).length > 0
    ? { safeResponseMetadata: row.safe_response_metadata }
    : {}),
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
})
const EVIDENCE_COLUMNS = sql`id,source_id,run_id,organization_id,source_url,page_index,raw_hash,byte_length,content_type,observed_at,parser_version,safe_response_metadata`

interface CandidateRow {
  id: string
  source_id: string
  run_id: string
  evidence_id: string
  organization_id: string | null
  kind: CandidateRecord['kind']
  logical_key: string
  content_hash: string
  payload: Record<string, unknown>
  issues: CandidateRecord['issues']
  row_location: string
  state: CandidateRecord['state']
}
const candidateOf = (row: CandidateRow): CandidateRecord => ({
  id: row.id,
  sourceId: row.source_id,
  runId: row.run_id,
  evidenceId: row.evidence_id,
  scope: scopeOf(row.organization_id),
  kind: row.kind,
  logicalKey: row.logical_key,
  contentHash: row.content_hash,
  payload: row.payload,
  issues: row.issues,
  rowLocation: row.row_location,
  state: row.state,
})

interface SourceRow {
  model_mapping_alias_ids?: string[] | null
  id: string
  kind: CatalogSourceRecord['kind']
  organization_id: string | null
  connector_type: string
  parser_version: string
  enabled: boolean
  auto_publish: boolean
}
const sourceOf = (row: SourceRow): CatalogSourceRecord => ({
  ...(row.model_mapping_alias_ids == null
    ? {}
    : { modelMappingAliasIds: row.model_mapping_alias_ids }),
  id: row.id,
  kind: row.kind,
  scope: scopeOf(row.organization_id),
  connectorType: row.connector_type,
  parserVersion: row.parser_version,
  enabled: row.enabled,
  autoPublish: row.auto_publish,
})

/** 수집 실행, 원문 근거, 후보의 DB 저장소다. 원문 바이트는 저장만 하고, 메타데이터 조회에서 읽지 않는다. */
export class DrizzleIngestionRepository implements IngestionRepository {
  async modelMappings(
    sourceId: string,
    releaseId: string | null,
    context: CatalogReadContext,
    aliasIds?: readonly string[] | null,
  ): Promise<readonly PublishedModelMapping[]> {
    if (aliasIds != null) {
      const source = await this.findSource(sourceId)
      if (source === null || source.kind !== 'model_performance')
        throw new PlatformError('NOT_FOUND')
      if (source.scope.kind === 'organization') {
        if (
          context.kind !== 'organization' ||
          context.organizationId !== source.scope.organizationId ||
          context.actorUserId === ''
        )
          throw new PlatformError('NOT_FOUND')
        const member = await this.database.execute(
          sql`select 1 from memberships where organization_id=${context.organizationId} and user_id=${context.actorUserId} and status='active'`,
        )
        if (member.rows.length !== 1) throw new PlatformError('NOT_FOUND')
      }
      return this.selectedModelMappings(sourceId, source.scope, aliasIds)
    }
    if (releaseId === null) return []
    const data = await new DbCatalogPublicationRepository(this.database, context).readData(
      releaseId,
    )
    if (data.manifest.schemaVersion !== 2) return []
    const manifestAliasIds = data.manifest.modelAliasIds as string[]
    const result = await this.database
      .execute(sql`select a.id,a.source_id,a.provider_model_id,a.channel,a.region,a.model_revision_id,r.payload->>'id' as model_id
      from model_aliases a join reference_revisions r on r.id=a.model_revision_id
      where a.source_id=${sourceId} and a.id in (select jsonb_array_elements_text(${JSON.stringify(manifestAliasIds)}::jsonb)::uuid) order by a.id`)
    return result.rows.map((value) => {
      const row = value as {
        id: string
        source_id: string
        provider_model_id: string
        channel: string
        region: string | null
        model_revision_id: string
        model_id: string
      }
      return {
        aliasId: row.id,
        sourceId: row.source_id,
        providerModelId: row.provider_model_id,
        channel: row.channel,
        region: row.region,
        modelRevisionId: row.model_revision_id,
        modelId: row.model_id,
      }
    })
  }
  constructor(private readonly database: PlatformDatabase) {}

  private async selectedModelMappings(
    sourceId: string,
    scope: ReferenceScope,
    aliasIds: readonly string[],
  ) {
    const result = await this.database
      .execute(sql`select a.id as "aliasId",a.source_id as "sourceId",a.provider_model_id as "providerModelId",a.channel,a.region,a.model_revision_id as "modelRevisionId",r.payload->>'id' as "modelId"
      from model_aliases a join reference_revisions r on r.id=a.model_revision_id
      where a.source_id=${sourceId} and a.id in(select jsonb_array_elements_text(${JSON.stringify(aliasIds)}::jsonb)::uuid)
      and (r.scope_key='public' or r.scope_key=${scopeKeyOf(scope)}) order by a.id`)
    if (result.rows.length !== aliasIds.length) throw new PlatformError('INTEGRITY_VIOLATION')
    return result.rows as unknown as PublishedModelMapping[]
  }
  async scheduledModelMappings(runId: string) {
    const run = await this.findRun(runId),
      source = run === null ? null : await this.findSource(run.sourceId)
    if (
      run === null ||
      source === null ||
      run.trigger !== 'schedule' ||
      run.scope.kind !== 'organization' ||
      source.scope.kind !== 'organization' ||
      run.scope.organizationId !== source.scope.organizationId ||
      source.kind !== 'model_performance' ||
      source.connectorType !== 'artificial-analysis-free' ||
      !source.enabled ||
      run.modelMappingAliasIds == null
    )
      throw new PlatformError('FORBIDDEN')
    return this.selectedModelMappings(source.id, source.scope, run.modelMappingAliasIds)
  }

  async findSource(sourceId: string, forUpdate = false): Promise<CatalogSourceRecord | null> {
    const result = await this.database.execute(
      sql`select id,kind,organization_id,connector_type,parser_version,enabled,auto_publish,model_mapping_alias_ids from catalog_sources where id=${sourceId} ${forUpdate ? sql`for update` : sql``}`,
    )
    const row = result.rows[0] as SourceRow | undefined
    return row === undefined ? null : sourceOf(row)
  }

  async setModelMappingAliasIds(sourceId: string, aliasIds: readonly string[]): Promise<void> {
    const result = await this.database.execute(
      sql`update catalog_sources set model_mapping_alias_ids=array(select jsonb_array_elements_text(${JSON.stringify(aliasIds)}::jsonb)::uuid),updated_at=now() where id=${sourceId} and kind='model_performance' returning id`,
    )
    if (result.rows.length !== 1) throw new PlatformError('NOT_FOUND')
  }

  async findCandidateSources(
    candidateIds: readonly string[],
  ): Promise<readonly CatalogSourceRecord[]> {
    if (candidateIds.length === 0) return []
    const result = await this.database.execute(sql`select distinct s.id,s.kind,s.organization_id,
        s.connector_type,s.parser_version,s.enabled,s.auto_publish
      from staged_records r join catalog_sources s on s.id=r.source_id
      where r.id in (${sql.join(
        candidateIds.map((id) => sql`${id}`),
        sql`, `,
      )}) order by s.id`)
    return result.rows.map((row) => sourceOf(row as unknown as SourceRow))
  }

  async listSources(scope: ReferenceScope | 'scheduled'): Promise<readonly CatalogSourceSummary[]> {
    const result = await this.database.execute(sql`select s.id, s.kind, s.organization_id,
        s.connector_type, s.parser_version, s.enabled, s.auto_publish,
        r.id as run_id, r.status as run_status, r.page_count, r.record_count, r.last_error_code,
        r.finished_at,
        (select count(*) from staged_records c where c.run_id=r.id
          and jsonb_path_exists(c.issues, '$[*] ? (@.severity == "blocking")')) as held_count
      from catalog_sources s
      left join lateral (select id, status, page_count, record_count, last_error_code, finished_at
        from ingestion_runs where source_id=s.id order by created_at desc, id desc limit 1) r on true
      where ${scope === 'scheduled' ? sql`(s.scope_key='public' or (s.kind='model_performance' and s.connector_type='artificial-analysis-free'))` : sql`s.scope_key=${scopeKeyOf(scope)}`} order by s.kind, s.connector_type, s.id`)
    return result.rows.map((row) => {
      const value = row as {
        id: string
        kind: CatalogSourceRecord['kind']
        organization_id: string | null
        connector_type: string
        parser_version: string
        enabled: boolean
        auto_publish: boolean
        run_id: string | null
        run_status: IngestionRunRecord['status'] | null
        page_count: number | null
        record_count: number | null
        held_count: number | string | null
        last_error_code: string | null
        finished_at: Date | string | null
      }
      return {
        id: value.id,
        kind: value.kind,
        scope: scopeOf(value.organization_id),
        connectorType: value.connector_type,
        parserVersion: value.parser_version,
        enabled: value.enabled,
        autoPublish: value.auto_publish,
        lastRun:
          value.run_id === null
            ? null
            : {
                id: value.run_id,
                status: value.run_status!,
                pageCount: Number(value.page_count),
                recordCount: Number(value.record_count),
                heldCount: Number(value.held_count),
                lastErrorCode: value.last_error_code,
                finishedAt: value.finished_at === null ? null : new Date(value.finished_at),
              },
      }
    })
  }

  async findRunByDedupKey(dedupKey: string): Promise<IngestionRunRecord | null> {
    const result = await this.database.execute(
      sql`select * from ingestion_runs where dedup_key=${dedupKey}`,
    )
    return result.rows[0] ? runOf(result.rows[0] as unknown as RunRow) : null
  }

  async findRun(runId: string, forUpdate = false): Promise<IngestionRunRecord | null> {
    const result = await this.database.execute(
      sql`select * from ingestion_runs where id=${runId} ${forUpdate ? sql`for update` : sql``}`,
    )
    return result.rows[0] ? runOf(result.rows[0] as unknown as RunRow) : null
  }

  async listUnfinishedRuns(
    scope: ReferenceScope | 'scheduled',
    now: Date,
    limit: number,
  ): Promise<readonly IngestionRunRecord[]> {
    const result = await this.database.execute(sql`select * from ingestion_runs
      where ${scope === 'scheduled' ? sql`(scope_key='public' or source_id in(select id from catalog_sources where kind='model_performance' and connector_type='artificial-analysis-free'))` : sql`scope_key=${scopeKeyOf(scope)}`} and (status in ('pending','partial')
        or (status='running' and (lease_until is null or lease_until<=${now})))
      order by created_at, id limit ${limit}`)
    return result.rows.map((row) => runOf(row as unknown as RunRow))
  }

  async insertRun(run: Omit<IngestionRunRecord, 'createdAt' | 'finishedAt'>): Promise<void> {
    await this.database.execute(sql`insert into ingestion_runs
      (id,source_id,scope_key,organization_id,trigger,dedup_key,parser_version,status,page_count,record_count,last_error_code,request_id,created_by,model_mapping_release_id,model_mapping_alias_ids)
      values (${run.id},${run.sourceId},${scopeKeyOf(run.scope)},${organizationOf(run.scope)},${run.trigger},${run.dedupKey},
        ${run.parserVersion},${run.status},${run.pageCount},${run.recordCount},${run.lastErrorCode},${run.requestId},${run.createdBy},
        (select current_release_id from catalog_release_heads where scope_key=${scopeKeyOf(run.scope)}),
        (select case when connector_type='artificial-analysis-free' then coalesce(model_mapping_alias_ids,'{}'::uuid[]) else model_mapping_alias_ids end from catalog_sources where id=${run.sourceId}))`)
  }

  async acquireLease(runId: string, lease: RunLease, now: Date): Promise<RunCheckpoint | null> {
    const result = await this.database.execute(sql`update ingestion_runs set status='running',
        finished_at=null,lease_token=${lease.token},lease_until=${lease.until},
        attempt_count=attempt_count+1,started_at=coalesce(started_at,${now})
      where id=${runId} and status<>'completed' and (lease_until is null or lease_until<=${now})
      returning cursor,page_count,record_count`)
    const row = result.rows[0] as
      { cursor: unknown; page_count: number; record_count: number } | undefined
    if (row === undefined) return null
    return {
      cursor: typeof row.cursor === 'string' ? row.cursor : null,
      pageCount: Number(row.page_count),
      recordCount: Number(row.record_count),
    }
  }

  async commitCheckpoint(
    runId: string,
    lease: RunLease,
    checkpoint: RunCheckpoint,
    now: Date,
  ): Promise<boolean> {
    const cursor =
      checkpoint.cursor === null ? sql`null` : sql`${JSON.stringify(checkpoint.cursor)}::jsonb`
    const result = await this.database.execute(sql`update ingestion_runs set cursor=${cursor},
        page_count=${checkpoint.pageCount},record_count=${checkpoint.recordCount},lease_until=${lease.until}
      where id=${runId} and status='running' and lease_token=${lease.token} and lease_until>${now}
      returning id`)
    return result.rows.length === 1
  }

  async finishRun(
    runId: string,
    result: Parameters<IngestionRepository['finishRun']>[1],
  ): Promise<boolean> {
    const lease =
      result.leaseToken === undefined ? sql`true` : sql`lease_token=${result.leaseToken}`
    const updated = await this.database
      .execute(sql`update ingestion_runs set status=${result.status},
      page_count=${result.pageCount},record_count=${result.recordCount},last_error_code=${result.lastErrorCode},
      finished_at=${result.finishedAt},lease_token=null,lease_until=null
      where id=${runId} and status not in ('completed','failed') and ${lease}
      returning id`)
    return updated.rows.length === 1
  }

  async addEvidence(evidence: NewEvidence): Promise<EvidenceRecord> {
    await this.database.execute(
      sql`insert into source_evidence_blobs(scope_key,raw_hash,raw_bytes,byte_length) values(${scopeKeyOf(evidence.scope)},${evidence.rawHash},${Buffer.from(evidence.bytes)},${evidence.byteLength}) on conflict(scope_key,raw_hash) do nothing`,
    )
    const inserted = await this.database.execute(sql`insert into source_evidence
      (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,raw_blob_hash,byte_length,content_type,observed_at,parser_version,safe_response_metadata)
      values (${evidence.id},${evidence.sourceId},${evidence.runId},${scopeKeyOf(evidence.scope)},${organizationOf(evidence.scope)},
        ${evidence.sourceUrl},${evidence.pageIndex},${evidence.rawHash},null,${evidence.rawHash},${evidence.byteLength},
        ${evidence.contentType},${evidence.observedAt},${evidence.parserVersion},${JSON.stringify(evidence.safeResponseMetadata)}::jsonb)
      on conflict (run_id,page_index,raw_hash) do nothing
      returning ${EVIDENCE_COLUMNS}`)
    const row =
      inserted.rows[0] ??
      (
        await this.database.execute(
          sql`select ${EVIDENCE_COLUMNS} from source_evidence where run_id=${evidence.runId} and page_index=${evidence.pageIndex} and raw_hash=${evidence.rawHash}`,
        )
      ).rows[0]
    return evidenceOf(row as unknown as EvidenceRow)
  }

  async addCandidates(
    candidates: readonly Omit<CandidateRecord, 'state'>[],
  ): Promise<readonly CandidateRecord[]> {
    const keyOf = (candidate: Omit<CandidateRecord, 'state'>) =>
      JSON.stringify([
        scopeKeyOf(candidate.scope),
        candidate.sourceId.toLowerCase(),
        candidate.runId.toLowerCase(),
        candidate.kind,
        candidate.logicalKey,
        candidate.contentHash,
      ])
    const stored = new Map<string, CandidateRecord>()
    for (let offset = 0; offset < candidates.length; offset += 250) {
      const values = candidates.slice(offset, offset + 250).map(
        (candidate) => sql`(
        ${candidate.id},${candidate.sourceId},${candidate.runId},${candidate.evidenceId},${scopeKeyOf(candidate.scope)},
        ${organizationOf(candidate.scope)},${candidate.kind},${candidate.logicalKey},${candidate.contentHash},
        ${JSON.stringify(candidate.payload)}::jsonb,${JSON.stringify(candidate.issues)}::jsonb,${candidate.rowLocation})`,
      )
      const inserted = await this.database.execute(sql`insert into staged_records
        (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
        values ${sql.join(values, sql`, `)}
        on conflict (scope_key,source_id,run_id,kind,logical_key,content_hash) do nothing
        returning *`)
      for (const row of inserted.rows) {
        const candidate = candidateOf(row as unknown as CandidateRow)
        stored.set(keyOf(candidate), candidate)
      }
    }
    const missing = [
      ...new Map(
        candidates
          .filter((candidate) => !stored.has(keyOf(candidate)))
          .map((candidate) => [keyOf(candidate), candidate]),
      ).values(),
    ]
    if (missing.length > 0) {
      const keys = missing.map((candidate) => ({
        scope_key: scopeKeyOf(candidate.scope),
        source_id: candidate.sourceId,
        run_id: candidate.runId,
        kind: candidate.kind,
        logical_key: candidate.logicalKey,
        content_hash: candidate.contentHash,
      }))
      const existing = await this.database.execute(sql`select c.* from staged_records c
        join jsonb_to_recordset(${JSON.stringify(keys)}::jsonb)
          as k(scope_key text,source_id uuid,run_id uuid,kind text,logical_key text,content_hash text)
        on c.scope_key=k.scope_key and c.source_id=k.source_id and c.run_id=k.run_id
          and c.kind::text=k.kind and c.logical_key=k.logical_key and c.content_hash=k.content_hash`)
      for (const row of existing.rows) {
        const candidate = candidateOf(row as unknown as CandidateRow)
        stored.set(keyOf(candidate), candidate)
      }
    }
    return candidates.map((candidate) => {
      const row = stored.get(keyOf(candidate))
      if (row === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
      return row
    })
  }

  async listCandidates(runId: string): Promise<readonly CandidateRecord[]> {
    const result = await this.database.execute(
      // 원문 페이지 순서, 행 위치의 첫 숫자(최대 18자리), 행 위치 글자 순서로 정렬한다.
      sql`select c.* from staged_records c
        left join source_evidence e on e.id=c.evidence_id
        where c.run_id=${runId}
        order by e.page_index nulls last,
          substring(c.row_location from '[0-9]{1,18}')::bigint nulls last,
          c.row_location, c.logical_key, c.id`,
    )
    return result.rows.map((row) => candidateOf(row as unknown as CandidateRow))
  }

  async listEvidence(runId: string): Promise<readonly EvidenceRecord[]> {
    const rows = await this.database.execute(
      sql`select ${EVIDENCE_COLUMNS} from source_evidence where run_id=${runId} order by page_index,id`,
    )
    return rows.rows.map((row) => evidenceOf(row as unknown as EvidenceRow))
  }

  async findCandidates(ids: readonly string[]): Promise<readonly CandidateRecord[]> {
    if (ids.length === 0) return []
    const result = await this.database.execute(
      sql`select * from staged_records where id in (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    )
    return result.rows.map((row) => candidateOf(row as unknown as CandidateRow))
  }
}
