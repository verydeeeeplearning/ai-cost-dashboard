import { sql } from 'drizzle-orm'
import type {
  ApprovalRecord,
  ChangeSetRecord,
  ChangeSetSummaryRecord,
  ChangeSetRepository,
  ChangeSetRevisionRecord,
  ReleaseScopeRecord,
} from '@/application/platform/ports/change-sets'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const scopeOf = (organizationId: string | null): ReferenceScope =>
  organizationId === null ? { kind: 'public' } : { kind: 'organization', organizationId }
const dateOf = (value: Date | string) => new Date(value)

interface HeaderRow {
  id: string
  organization_id: string | null
  base_release_id: string
  base_public_release_id: string | null
  inherited_contract_release_id: string | null
  contract_policy: ChangeSetRecord['contractPolicy']
  current_revision_id: string | null
  status: ChangeSetRecord['status']
  note: string | null
  created_by: string
  created_at: Date | string
  updated_at: Date | string
}
const headerOf = (row: HeaderRow): ChangeSetRecord => ({
  id: row.id,
  scope: scopeOf(row.organization_id),
  baseReleaseId: row.base_release_id,
  basePublicReleaseId: row.base_public_release_id,
  inheritedContractReleaseId: row.inherited_contract_release_id,
  contractPolicy: row.contract_policy,
  currentRevisionId: row.current_revision_id,
  status: row.status,
  note: row.note,
  createdBy: row.created_by,
  createdAt: dateOf(row.created_at),
  updatedAt: dateOf(row.updated_at),
})

interface RevisionRow {
  id: string
  change_set_id: string
  organization_id: string | null
  revision_number: number
  expected_parent_id: string | null
  normalized_changes: ChangeSetRevisionRecord['changes']
  candidate_ids: string[] | string
  content_hash: string
  validation: ChangeSetRevisionRecord['validation']
  validation_hash: string | null
  impact_summary: ChangeSetRevisionRecord['impactSummary']
  created_by: string
  created_at: Date | string
}
/** PGlite와 Neon은 uuid 배열을 배열 또는 '{a,b}' 문자열로 반환한다. */
function uuidArray(value: string[] | string): string[] {
  if (Array.isArray(value)) return value
  const inner = value.replace(/^\{|\}$/g, '')
  return inner === '' ? [] : inner.split(',')
}
const revisionOf = (row: RevisionRow): ChangeSetRevisionRecord => ({
  id: row.id,
  changeSetId: row.change_set_id,
  scope: scopeOf(row.organization_id),
  revisionNumber: Number(row.revision_number),
  expectedParentId: row.expected_parent_id,
  changes: row.normalized_changes,
  candidateIds: uuidArray(row.candidate_ids),
  contentHash: row.content_hash,
  validation: row.validation,
  validationHash: row.validation_hash,
  impactSummary: row.impact_summary,
  createdBy: row.created_by,
  createdAt: dateOf(row.created_at),
})
const uuidList = (ids: readonly string[]) =>
  ids.length === 0
    ? sql`'{}'::uuid[]`
    : sql`array[${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )}]::uuid[]`

/** 변경 세트 헤더와 불변 개정의 DB 저장소다. 개정의 범위는 헤더의 범위와 같게 저장한다. */
export class DrizzleChangeSetRepository implements ChangeSetRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async insertChangeSet(
    header: Omit<ChangeSetRecord, 'currentRevisionId' | 'updatedAt'>,
  ): Promise<void> {
    await this.database.execute(sql`insert into catalog_change_sets
      (id,scope_key,organization_id,base_release_id,base_public_release_id,inherited_contract_release_id,
       contract_policy,status,note,created_by,created_at,updated_at)
      values (${header.id},${scopeKeyOf(header.scope)},${organizationOf(header.scope)},${header.baseReleaseId},
        ${header.basePublicReleaseId},${header.inheritedContractReleaseId},${header.contractPolicy},
        ${header.status},${header.note},${header.createdBy},${header.createdAt},${header.createdAt})`)
  }

  async insertRevision(revision: ChangeSetRevisionRecord): Promise<void> {
    const scopeKey = scopeKeyOf(revision.scope)
    await this.database.execute(sql`insert into catalog_change_set_revisions
      (id,change_set_id,scope_key,revision_number,expected_parent_id,normalized_changes,candidate_ids,
       content_hash,validation,validation_hash,impact_summary,created_by,created_at)
      values (${revision.id},${revision.changeSetId},${scopeKey},${revision.revisionNumber},
        ${revision.expectedParentId},${JSON.stringify(revision.changes)}::jsonb,${uuidList(revision.candidateIds)},
        ${revision.contentHash},
        ${revision.validation === null ? null : JSON.stringify(revision.validation)}::jsonb,
        ${revision.validationHash},
        ${revision.impactSummary === null ? null : JSON.stringify(revision.impactSummary)}::jsonb,
        ${revision.createdBy},${revision.createdAt})`)
    for (const candidateId of revision.candidateIds)
      await this.database.execute(sql`insert into catalog_change_set_candidates
        (change_set_revision_id,candidate_id,scope_key) values (${revision.id},${candidateId},${scopeKey})`)
  }

  async updateHeader(
    id: string,
    header: Parameters<ChangeSetRepository['updateHeader']>[1],
  ): Promise<void> {
    await this.database.execute(sql`update catalog_change_sets
      set current_revision_id=${header.currentRevisionId},status=${header.status},updated_at=${header.updatedAt}
      where id=${id}`)
  }

  async findChangeSet(
    id: string,
    options: { readonly forUpdate?: boolean } = {},
  ): Promise<ChangeSetRecord | null> {
    const result = await this.database.execute(
      options.forUpdate
        ? sql`select * from catalog_change_sets where id=${id} for update`
        : sql`select * from catalog_change_sets where id=${id}`,
    )
    return result.rows[0] ? headerOf(result.rows[0] as unknown as HeaderRow) : null
  }

  async findRevision(id: string): Promise<ChangeSetRevisionRecord | null> {
    const result = await this.database.execute(sql`select r.*, s.organization_id
      from catalog_change_set_revisions r join catalog_change_sets s on s.id=r.change_set_id
      where r.id=${id}`)
    return result.rows[0] ? revisionOf(result.rows[0] as unknown as RevisionRow) : null
  }

  async listChangeSets(
    scope: ReferenceScope,
    query: Parameters<ChangeSetRepository['listChangeSets']>[1],
  ): Promise<readonly ChangeSetSummaryRecord[]> {
    const conditions = [sql`s.scope_key=${scopeKeyOf(scope)}`]
    if (query.status !== undefined) conditions.push(sql`s.status=${query.status}`)
    if (query.cursor !== undefined)
      conditions.push(sql`(s.updated_at, s.id) < (${query.cursor.updatedAt}, ${query.cursor.id})`)
    const result = await this.database.execute(sql`select s.*, r.revision_number,
        jsonb_array_length(r.normalized_changes) as change_count,
        (r.validation->>'blockingCount')::int as blocking_count,
        (r.validation->>'warningCount')::int as warning_count
      from catalog_change_sets s join catalog_change_set_revisions r on r.id=s.current_revision_id
      where ${sql.join(conditions, sql` and `)}
      order by s.updated_at desc, s.id desc limit ${query.limit}`)
    return result.rows.map((row) => {
      const value = row as unknown as HeaderRow & {
        revision_number: number
        change_count: number
        blocking_count: number | null
        warning_count: number | null
      }
      return {
        header: headerOf(value),
        revisionNumber: Number(value.revision_number),
        changeCount: Number(value.change_count),
        blockingCount: value.blocking_count === null ? null : Number(value.blocking_count),
        warningCount: value.warning_count === null ? null : Number(value.warning_count),
      }
    })
  }

  async findRelease(releaseId: string): Promise<ReleaseScopeRecord | null> {
    const result = await this.database.execute(sql`select r.id, r.organization_id,
        m.base_public_release_id, m.contract_policy,
        exists(select 1 from catalog_release_withdrawals w where w.release_id=r.id) as withdrawn
      from reference_releases r left join catalog_release_manifests m on m.release_id=r.id
      where r.id=${releaseId}`)
    const row = result.rows[0] as
      | {
          id: string
          organization_id: string | null
          base_public_release_id: string | null
          contract_policy: ReleaseScopeRecord['contractPolicy']
          withdrawn: boolean
        }
      | undefined
    return row === undefined
      ? null
      : {
          releaseId: row.id,
          scope: scopeOf(row.organization_id),
          basePublicReleaseId: row.base_public_release_id,
          contractPolicy: row.contract_policy,
          withdrawn: row.withdrawn,
        }
  }

  async insertApproval(approval: ApprovalRecord): Promise<void> {
    await this.database.execute(sql`insert into catalog_approvals
      (id,change_set_revision_id,scope_key,approver_id,approver_source,content_hash,validation_hash,acknowledged_warnings,comment,created_at)
      values (${approval.id},${approval.changeSetRevisionId},${scopeKeyOf(approval.scope)},${approval.approverId},${approval.approverSource},
        ${approval.contentHash},${approval.validationHash},${JSON.stringify(approval.acknowledgedWarnings)}::jsonb,
        ${approval.comment},${approval.createdAt})`)
  }

  async findApproval(revisionId: string): Promise<ApprovalRecord | null> {
    const result = await this.database.execute(sql`select a.*, s.organization_id
      from catalog_approvals a
      join catalog_change_set_revisions r on r.id=a.change_set_revision_id
      join catalog_change_sets s on s.id=r.change_set_id
      where a.change_set_revision_id=${revisionId} order by a.created_at desc, a.id limit 1`)
    const row = result.rows[0] as
      | {
          id: string
          change_set_revision_id: string
          organization_id: string | null
          approver_id: string | null
          approver_source: ApprovalRecord['approverSource']
          content_hash: string
          validation_hash: string
          acknowledged_warnings: string[]
          comment: string | null
          created_at: Date | string
        }
      | undefined
    return row === undefined
      ? null
      : {
          id: row.id,
          changeSetRevisionId: row.change_set_revision_id,
          scope: scopeOf(row.organization_id),
          approverId: row.approver_id,
          approverSource: row.approver_source,
          contentHash: row.content_hash,
          validationHash: row.validation_hash,
          acknowledgedWarnings: row.acknowledged_warnings,
          comment: row.comment,
          createdAt: dateOf(row.created_at),
        }
  }

  async currentReleaseId(scope: ReferenceScope): Promise<string | null> {
    const result = await this.database.execute(
      sql`select current_release_id from catalog_release_heads where scope_key=${scopeKeyOf(scope)}`,
    )
    return (
      (result.rows[0] as { current_release_id: string } | undefined)?.current_release_id ?? null
    )
  }

  async releaseThroughput(releaseId: string): Promise<readonly ThroughputRevision[]> {
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.kind='throughput' order by i.logical_key`)
    return result.rows.map((row) => {
      const { id, content_hash, payload } = row as {
        id: string
        content_hash: string
        payload: Omit<ThroughputRevision, 'id' | 'contentHash'>
      }
      return { ...payload, id, contentHash: content_hash }
    })
  }

  async releasePrices(releaseId: string): Promise<readonly PriceRevision[]> {
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.kind='price' order by i.logical_key`)
    return result.rows.map((row) => {
      const { id, content_hash, payload } = row as {
        id: string
        content_hash: string
        payload: Omit<PriceRevision, 'id' | 'contentHash'>
      }
      return { ...payload, id, contentHash: content_hash }
    })
  }
}
