import { createHash, randomUUID } from 'node:crypto'
import { USER_ID } from './platform-db'

/** PGlite 클라이언트와 트랜잭션이 함께 제공하는 질의 함수다. */
export interface SqlClient {
  query(sql: string, params?: unknown[]): Promise<unknown>
}

const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const scopeOf = (scopeKey: string) => ({
  organizationId: scopeKey === 'public' ? null : scopeKey.slice('org:'.length),
})

/**
 * 원문 근거 1개를 만든다. 출처와 수집 실행도 함께 만들며, 반환한 근거 ID는 가격 개정의 evidenceIds와 근거 연결에
 * 사용한다.
 */
export async function seedEvidence(
  client: SqlClient,
  scopeKey = 'public',
  text = 'provider,rate\nA,1\n',
): Promise<{ readonly sourceId: string; readonly runId: string; readonly evidenceId: string }> {
  const { organizationId } = scopeOf(scopeKey)
  const sourceId = randomUUID()
  const runId = randomUUID()
  const evidenceId = randomUUID()
  const bytes = new TextEncoder().encode(text)
  await client.query(
    `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,freshness_hours)
     values ($1,'price',$2,$3,'manual_upload','price-file/1',24)`,
    [sourceId, scopeKey, organizationId],
  )
  await client.query(
    `insert into ingestion_runs (id,source_id,scope_key,organization_id,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by)
     values ($1,$2,$3,$4,'manual_import',$5,'price-file/1','completed',now(),'request-seed',$6)`,
    [runId, sourceId, scopeKey, organizationId, 'seed-' + runId, USER_ID],
  )
  await client.query(
    `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
     values ($1,$2,$3,$4,$5,'upload:prices.csv',0,$6,$7,$8,'text/csv',now(),'price-file/1')`,
    [evidenceId, sourceId, runId, scopeKey, organizationId, sha256(bytes), bytes, bytes.byteLength],
  )
  return { sourceId, runId, evidenceId }
}

/** 개정과 근거를 연결한다. 개정의 evidenceIds에 있는 근거만 연결할 수 있다. */
export async function linkEvidence(
  client: SqlClient,
  revisionId: string,
  evidenceIds: readonly string[],
  scopeKey = 'public',
): Promise<void> {
  const { organizationId } = scopeOf(scopeKey)
  for (const evidenceId of evidenceIds)
    await client.query(
      `insert into reference_revision_evidence (revision_id,evidence_id,scope_key,organization_id) values ($1,$2,$3,$4)`,
      [revisionId, evidenceId, scopeKey, organizationId],
    )
}

/**
 * 검증과 승인을 마친 변경 세트 개정을 만든다. 정상 발행 manifest는 이 개정과 승인을 참조한다. 조직 범위는 공개 기반
 * '2026-06-workbook'과 contract_required 정책을 사용한다.
 */
export async function seedApprovedRevision(
  client: SqlClient,
  scopeKey = 'public',
): Promise<{
  readonly changeSetId: string
  readonly revisionId: string
  readonly approvalId: string
}> {
  const { organizationId } = scopeOf(scopeKey)
  const changeSetId = randomUUID()
  const revisionId = randomUUID()
  const approvalId = randomUUID()
  const contentHash = sha256('changes:' + revisionId)
  const validationHash = sha256('validation:' + revisionId)
  const contract = scopeKey !== 'public'
  await client.query(
    `insert into catalog_change_sets (id,scope_key,organization_id,base_release_id,base_public_release_id,contract_policy,status,created_by)
     values ($1,$2,$3,'2026-06-workbook',$4,$5,'approved',$6)`,
    [
      changeSetId,
      scopeKey,
      organizationId,
      contract ? '2026-06-workbook' : null,
      contract ? 'contract_required' : null,
      USER_ID,
    ],
  )
  await client.query(
    `insert into catalog_change_set_revisions (id,change_set_id,scope_key,revision_number,normalized_changes,content_hash,validation,validation_hash,created_by)
     values ($1,$2,$3,1,'[]'::jsonb,$4,'{"blockingIssues":[],"warnings":[]}'::jsonb,$5,$6)`,
    [revisionId, changeSetId, scopeKey, contentHash, validationHash, USER_ID],
  )
  await client.query(
    `insert into catalog_approvals (id,change_set_revision_id,scope_key,approver_id,content_hash,validation_hash)
     values ($1,$2,$3,$4,$5,$6)`,
    [approvalId, revisionId, scopeKey, USER_ID, contentHash, validationHash],
  )
  // 트랜잭션 밖에서도 사용할 수 있도록, 개정을 저장한 뒤 현재 개정을 지정한다.
  await client.query('update catalog_change_sets set current_revision_id=$1 where id=$2', [
    revisionId,
    changeSetId,
  ])
  return { changeSetId, revisionId, approvalId }
}

/**
 * 항목 개정 1개를 가진 공개 릴리스를 정상 발행 manifest로 만든다. 원문과 모델 목록은 빈 문서이며, manifest 해시는 DB의
 * 정규 JSON 함수로 계산한다. 공개 현재 포인터는 바꾸지 않는다.
 */
export async function publishPublicRevision(
  client: SqlClient & { transaction<T>(work: (tx: SqlClient) => Promise<T>): Promise<T> },
  revisionId: string,
  logicalKey: string,
  releaseId = 'published-' + randomUUID().slice(0, 8),
): Promise<string> {
  const approved = await seedApprovedRevision(client)
  const releaseHash = sha256('release:' + releaseId)
  const catalogHash = sha256('catalog:' + releaseId)
  const manifest = {
    schemaVersion: 1,
    releaseHash,
    catalogHash,
    referenceRevisionIds: [revisionId],
    basePublicReleaseId: null,
    contractPolicy: null,
    source: 'publication',
  }
  await client.transaction(async (tx) => {
    await tx.query(
      `insert into reference_releases (id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
       values ($1,'public',$1,'USD','2026-09','unverified','{}'::jsonb,$2,'publication')`,
      [releaseId, releaseHash],
    )
    await tx.query(
      `insert into model_catalogs (release_id,content,content_hash) values ($1,'{}'::jsonb,$2)`,
      [releaseId, catalogHash],
    )
    await tx.query(
      `insert into catalog_release_manifests (release_id,scope_key,source,change_set_revision_id,approval_id,manifest,content_hash,published_by)
       values ($1,'public','publication',$2,$3,$4::jsonb,encode(sha256(convert_to(catalog_canonical_json($4::jsonb),'UTF8')),'hex'),$5)`,
      [releaseId, approved.revisionId, approved.approvalId, JSON.stringify(manifest), USER_ID],
    )
    await tx.query(
      `insert into catalog_release_items (release_id,revision_id,logical_key,scope_key) values ($1,$2,$3,'public')`,
      [releaseId, revisionId, logicalKey],
    )
  })
  return releaseId
}
