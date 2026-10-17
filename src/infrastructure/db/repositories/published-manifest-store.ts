import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { PublishedManifestStore } from '@/application/reference-data/pipeline-ports'
import type {
  PublishedDataAsset,
  PublishedDataManifest,
} from '@/domain/reference-data/published-data-manifest'
import { pipelineRightsAllowed } from '@/domain/reference-data/pipeline-policy'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  parsePublishedDataManifest,
  referenceDataHash,
} from '@/infrastructure/persistence/published-data-manifest-schema'
import { DbPipelineStateStore } from './pipeline-state-store'
import { catalogRights } from './public-manifest-assets'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import type { PlatformDatabase } from './platform-database'

export class DbPublishedManifestStore implements PublishedManifestStore {
  constructor(private readonly database: PlatformDatabase) {}
  async available(): Promise<boolean> {
    const row = (
      await this.database.execute(
        sql`select to_regclass('public.published_data_head') is not null and to_regclass('public.published_data_manifests') is not null and to_regclass('public.source_pipeline_policies') is not null as available`,
      )
    ).rows[0]
    return row?.available === true
  }
  async head() {
    const row = (
      await this.database.execute(
        sql`select h.generation,m.content from published_data_head h join published_data_manifests m on m.snapshot_id=h.snapshot_id where h.key='public'`,
      )
    ).rows[0]
    return {
      manifest: row ? parsePublishedDataManifest(row.content) : null,
      generation: Number(row?.generation ?? 0),
    }
  }
  async generation(): Promise<number> {
    const row = (
      await this.database.execute(
        sql`select generation from published_data_head where key='public'`,
      )
    ).rows[0]
    return Number(row?.generation ?? 0)
  }
  async current(): Promise<PublishedDataManifest | null> {
    const row = (
      await this.database.execute(
        sql`select m.content from published_data_head h join published_data_manifests m on m.snapshot_id=h.snapshot_id where h.key='public'`,
      )
    ).rows[0]
    return row ? parsePublishedDataManifest(row.content) : null
  }
  async find(snapshotId: string): Promise<PublishedDataManifest | null> {
    const row = (
      await this.database.execute(
        sql`select content from published_data_manifests where snapshot_id=${snapshotId}`,
      )
    ).rows[0]
    return row ? parsePublishedDataManifest(row.content) : null
  }
  async assertReadable(
    asset: PublishedDataAsset,
    now: Date,
  ): Promise<PublishedDataAsset['rights']> {
    let rights: PublishedDataAsset['rights']
    if (asset.kind === 'catalog')
      rights = await catalogRights(this.database, asset.revisionId, now.toISOString())
    else {
      const policy = await new DbPipelineStateStore(this.database).policy(asset.sourceKey)
      if (policy === null || !pipelineRightsAllowed(policy, now.toISOString()))
        throw new PlatformError('FORBIDDEN', '현재 공개 이용 조건을 확인해야 합니다.')
      rights = policy.rights
    }
    if (asset.kind === 'catalog') {
      const release = (
        await this.database.execute(
          sql`select 1 from reference_releases r where r.id=${asset.revisionId} and r.status='published' and r.scope_key='public' and not exists(select 1 from catalog_release_withdrawals w where w.release_id=r.id)`,
        )
      ).rows[0]
      if (!release) throw new PlatformError('NOT_FOUND')
    }
    if (asset.kind === 'model_performance') {
      const publication = (
        await this.database.execute(
          sql`select 1 from model_performance_publications p where p.snapshot_id=${asset.revisionId} and p.scope_key='public' and not exists(select 1 from model_performance_withdrawals w where w.publication_id=p.id)`,
        )
      ).rows[0]
      if (!publication) throw new PlatformError('NOT_FOUND')
    }
    if (asset.kind === 'fx') {
      const revision = (
        await this.database.execute(
          sql`select r.payload from reference_revisions r join reference_revision_evidence l on l.revision_id=r.id join source_evidence e on e.id=l.evidence_id join catalog_sources s on s.id=e.source_id join pipeline_executions p on p.run_id=e.run_id where r.id=${asset.revisionId} and r.kind='fx' and r.scope_key='public' and s.connector_type=${asset.sourceKey} and p.stage in ('manifest','complete') and p.status<>'held' limit 1`,
        )
      ).rows[0]
      if (!revision || referenceDataHash(revision.payload) !== asset.contentHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (asset.kind === 'economic') {
      const content = asset.content as { metadata?: { sourceRevisionId?: string | null } } | null
      if (content?.metadata?.sourceRevisionId) {
        const evidenceRights = await new DrizzleEnterpriseEvidenceRepository(
          this.database,
        ).requireCurrentRights(
          { scope: 'public' },
          content.metadata.sourceRevisionId,
          ['read', 'store', 'process', 'external_report'],
          now.toISOString(),
        )
        const until = [rights.validUntil, evidenceRights.validUntil]
          .filter((value): value is string => value !== null)
          .sort((a, b) => Date.parse(a) - Date.parse(b))
        rights = {
          ...rights,
          redistribute:
            rights.redistribute && evidenceRights.permissions.redistribute === 'allowed',
          validUntil: until[0] ?? null,
        }
      }
    }
    return rights
  }
  async publish(manifest: PublishedDataManifest, expectedGeneration: number): Promise<boolean> {
    parsePublishedDataManifest(manifest)
    if (manifest.generation !== expectedGeneration + 1)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return this.database.transaction(async (transaction) => {
      const store = new DbPublishedManifestStore(transaction as unknown as PlatformDatabase)
      for (const asset of manifest.assets)
        await store.assertReadable(asset, new Date(manifest.createdAt))
      const db = transaction as unknown as PlatformDatabase
      await db.execute(
        sql`insert into published_data_manifests(snapshot_id,content_hash,content,created_at) values(${manifest.snapshotId},${manifest.contentHash},${JSON.stringify(manifest)}::jsonb,${new Date(manifest.createdAt)}) on conflict(snapshot_id) do nothing`,
      )
      const existing = await store.find(manifest.snapshotId)
      if (existing?.contentHash !== manifest.contentHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const result = await db.execute(
        sql`insert into published_data_head(key,snapshot_id,generation,updated_at) select 'public',${manifest.snapshotId},1,${new Date(manifest.createdAt)} where ${expectedGeneration}=0 on conflict(key) do update set snapshot_id=${manifest.snapshotId},generation=published_data_head.generation+1,updated_at=${new Date(manifest.createdAt)} where published_data_head.generation=${expectedGeneration} returning generation`,
      )
      if (result.rows.length !== 1) {
        // 최초 포인터가 있으면 generation을 비교하는 UPDATE로 전환합니다.
        if (expectedGeneration === 0) return false
        const updated = await db.execute(
          sql`update published_data_head set snapshot_id=${manifest.snapshotId},generation=generation+1,updated_at=${new Date(manifest.createdAt)} where key='public' and generation=${expectedGeneration} returning generation`,
        )
        if (updated.rows.length !== 1) return false
      }
      await db.execute(
        sql`insert into reference_pipeline_events(id,request_id,code,details,created_at) values(${randomUUID()},${manifest.snapshotId},'manifest_published',${JSON.stringify({ snapshotId: manifest.snapshotId, generation: manifest.generation, previousSnapshotId: manifest.previousSnapshotId })}::jsonb,${new Date(manifest.createdAt)})`,
      )
      return true
    })
  }
  async select(
    snapshotId: string,
    expectedGeneration: number,
    actorUserId: string,
    now: Date,
  ): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const store = new DbPublishedManifestStore(transaction as unknown as PlatformDatabase)
      const manifest = await store.find(snapshotId)
      if (!manifest) throw new PlatformError('NOT_FOUND')
      for (const asset of manifest.assets) await store.assertReadable(asset, now)
      const db = transaction as unknown as PlatformDatabase
      const updated = await db.execute(
        sql`update published_data_head set snapshot_id=${snapshotId},generation=generation+1,updated_at=${now} where key='public' and generation=${expectedGeneration} returning generation`,
      )
      if (updated.rows.length !== 1) return false
      await db.execute(
        sql`insert into reference_pipeline_events(id,request_id,code,details,created_at) values(${randomUUID()},${actorUserId},'manifest_restored',${JSON.stringify({ actorUserId, snapshotId, expectedGeneration })}::jsonb,${now})`,
      )
      return true
    })
  }
}
