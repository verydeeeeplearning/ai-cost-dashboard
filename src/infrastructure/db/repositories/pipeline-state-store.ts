import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { PipelineStateStore } from '@/application/reference-data/pipeline-ports'
import type { PipelineExecution } from '@/domain/reference-data/published-data-manifest'
import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import type { FxObservation } from '@/domain/reference-data/fx-observations'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './platform-database'
import { sourcePipelinePolicySchema } from '@/infrastructure/persistence/published-data-contract-schema'

export class DbPipelineStateStore implements PipelineStateStore {
  constructor(private readonly database: PlatformDatabase) {}
  async find(runId: string): Promise<PipelineExecution | null> {
    const row = (
      await this.database.execute(
        sql`select payload from pipeline_executions where run_id=${runId}`,
      )
    ).rows[0]
    return row ? (row.payload as PipelineExecution) : null
  }
  async latest(sourceId: string): Promise<PipelineExecution | null> {
    const row = (
      await this.database.execute(
        sql`select payload from pipeline_executions where source_id=${sourceId} order by updated_at desc,run_id desc limit 1`,
      )
    ).rows[0]
    return row ? (row.payload as PipelineExecution) : null
  }
  async pending(): Promise<readonly string[]> {
    const result = await this.database.execute(
      sql`select r.id from ingestion_runs r join catalog_sources s on s.id=r.source_id left join source_pipeline_policies sp on sp.source_key=s.connector_type left join pipeline_executions p on p.run_id=r.id where r.scope_key='public' and r.trigger<>'manual_import' and (p.status in ('pending','retry') or (p.status='running' and p.lease_until<now()) or (r.status='completed' and p.run_id is null and sp.reviewed_at<=r.created_at)) order by r.created_at,r.id limit 100`,
    )
    return result.rows.map((row) => String(row.id))
  }
  async fxObservations(sourceId: string): Promise<readonly FxObservation[]> {
    const result = await this.database.execute(
      sql`select distinct on (s.payload->>'asOf') s.payload from staged_records s join pipeline_executions p on p.run_id=s.run_id where p.source_id=${sourceId} and s.kind='fx' and p.stage in ('manifest','complete') and p.status<>'held' order by s.payload->>'asOf',p.updated_at desc`,
    )
    return result.rows.map((row) => row.payload as FxObservation)
  }
  async previousRun(sourceId: string, runId: string) {
    const result = await this.database.execute(
      sql`select r.record_count,(select count(*) from staged_records where run_id=r.id and kind='price') as price_count,array(select distinct logical_key from staged_records where run_id=r.id) as logical_keys,array(select raw_hash from source_evidence where run_id=r.id order by page_index) as raw_hashes from ingestion_runs r where r.source_id=${sourceId} and r.id<>${runId} and r.status='completed' and r.created_at<(select created_at from ingestion_runs where id=${runId}) order by r.created_at desc,r.id desc limit 1`,
    )
    const row = result.rows[0]
    return row
      ? {
          recordCount: Number(row.record_count),
          priceCount: Number(row.price_count),
          logicalKeys: row.logical_keys as string[],
          rawHashes: row.raw_hashes as string[],
        }
      : null
  }
  async reviewedModels(sourceId: string, runId: string) {
    const result = await this.database.execute(
      sql`select distinct on(s.logical_key) s.logical_key,s.payload from staged_records s join ingestion_runs r on r.id=s.run_id where s.source_id=${sourceId} and s.scope_key='public' and s.run_id<>${runId} and s.kind='model' and s.state='included' order by s.logical_key,r.created_at desc,s.id desc`,
    )
    return result.rows.map((row) => ({
      logicalKey: String(row.logical_key),
      payload: row.payload as Readonly<Record<string, unknown>>,
    }))
  }
  async claim(runId: string, token: string, now: Date, until: Date): Promise<boolean> {
    const result = await this.database
      .execute(sql`insert into pipeline_executions (run_id,source_id,stage,status,payload,lease_token,lease_until,updated_at)
      select r.id,r.source_id,'collection','running',jsonb_build_object('runId',r.id,'sourceId',r.source_id,'stage','collection','status','running','consecutiveFailures',0,'reason',null,'changeSetId',null,'changeSetRevisionId',null,'releaseId',null,'snapshotId',null,'verifiedAt',null,'publishedAt',null,'updatedAt',${now.toISOString()}::text),${token},${until},${now} from ingestion_runs r where r.id=${runId} and r.scope_key='public'
      on conflict (run_id) do update set status='running',payload=pipeline_executions.payload||'{"status":"running"}'::jsonb,lease_token=${token},lease_until=${until},updated_at=${now}
      where pipeline_executions.status not in ('completed','held') and (pipeline_executions.lease_until is null or pipeline_executions.lease_until<=${now}) returning run_id`)
    return result.rows.length === 1
  }
  async save(execution: PipelineExecution, token?: string): Promise<void> {
    const row = await this.database.execute(
      sql`update pipeline_executions set stage=${execution.stage},status=${execution.status},payload=${JSON.stringify(execution)}::jsonb,updated_at=${new Date(execution.updatedAt)},lease_token=${execution.status === 'running' ? (token ?? null) : null},lease_until=case when ${execution.status}='running' then lease_until else null end where run_id=${execution.runId} and ${token ? sql`lease_token=${token}` : sql`lease_token is null`} returning run_id`,
    )
    if (row.rows.length !== 1) throw new PlatformError('INGESTION_RUN_IN_PROGRESS')
  }
  async event(
    runId: string,
    requestId: string,
    code: string,
    details: Readonly<Record<string, unknown>>,
    now: Date,
  ) {
    await this.database.execute(
      sql`insert into reference_pipeline_events(id,run_id,request_id,code,details,created_at) values(${randomUUID()},${runId},${requestId},${code},${JSON.stringify(details)}::jsonb,${now})`,
    )
  }
  async policy(sourceKey: string): Promise<SourcePipelinePolicy | null> {
    const row = (
      await this.database.execute(
        sql`select policy from source_pipeline_policies where source_key=${sourceKey} for share`,
      )
    ).rows[0]
    return row ? sourcePipelinePolicySchema.parse(row.policy) : null
  }
  async savePolicy(policy: SourcePipelinePolicy, actorUserId: string, now: Date) {
    await this.database.execute(
      sql`insert into source_pipeline_policies(source_key,policy,reviewed_by,reviewed_at) values(${policy.sourceKey},${JSON.stringify(policy)}::jsonb,${actorUserId},${now}) on conflict(source_key) do update set policy=excluded.policy,reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at`,
    )
    await this.database.execute(
      sql`insert into reference_pipeline_events(id,request_id,code,details,created_at) values(${randomUUID()},${actorUserId},'source_policy_reviewed',${JSON.stringify({ sourceKey: policy.sourceKey, actorUserId, policy })}::jsonb,${now})`,
    )
  }
}
