import { z } from 'zod'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { CurrentDataRepository } from '@/application/ports/current-data-repository'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type {
  ModelPerformanceSnapshot,
  ModelPerformanceSource,
} from '@/application/reference-data/model-performance-snapshot'
import type { VersionedModelPerformanceSnapshot } from '@/application/reference-data/model-performance-v3'
import type { JsonFetcher } from './http-reference-data'
import { parseModelPerformanceSnapshot } from './json-model-performance-repository'
import {
  applyBundledModelPerformanceProjection,
  readBundledModelPerformanceProjection,
} from './bundled-model-performance-projection'

const scopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('public') }),
  z.object({ kind: z.literal('organization'), organizationId: z.uuid() }),
])
const statusSchema = z.object({
  snapshotId: z.string(),
  scope: scopeSchema,
  current: z.boolean(),
  withdrawal: z.object({ reason: z.string(), withdrawnAt: z.iso.datetime() }).nullable(),
  referenceProjection: z
    .strictObject({
      sourceKey: z.literal('epoch'),
      contentHash: z.string().regex(/^[a-f0-9]{64}$/),
      hashBasis: z.literal('normalized_document/1'),
      originalRequestHash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .optional(),
})
const notFound = () =>
  new ApplicationError(
    'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    '성능 자료가 없거나 현재 권한으로 읽을 수 없다.',
  )
const invalid = () =>
  new ApplicationError('REFERENCE_DATA_INVALID', '성능의 ID·범위·내용이 다르다.')
const unavailable = () =>
  new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '성능 자료를 불러오지 못했다.')
export const modelPerformanceSnapshotPath = (id: string) =>
  '/api/model-performance/snapshots/' + encodeURIComponent(id)

/** 공개 불변 내용만 보관한다. 상태·조직 권한·내부 원문은 요청마다 다시 조회한다. */
export class HttpModelPerformanceRepository implements ModelPerformanceRepository {
  private readonly publicSnapshots = new Map<string, VersionedModelPerformanceSnapshot>()
  constructor(
    private readonly fetchJson: JsonFetcher,
    private readonly current: CurrentDataRepository,
  ) {}

  async currentSnapshotId(source?: ModelPerformanceSource): Promise<string | null> {
    if (source?.sourceId === undefined)
      return (await this.current.getCurrent()).modelPerformanceSnapshotId
    const path =
      source.scope?.kind === 'organization'
        ? `/api/organizations/${encodeURIComponent(source.scope.organizationId)}/model-performance/current`
        : '/api/model-performance/current'
    const response = await this.fetch(path)
    const body = response.body as { scope?: unknown; heads?: unknown }
    if (response.status !== 200 || !Array.isArray(body?.heads)) throw unavailable()
    const scope = scopeSchema.safeParse(body.scope)
    if (
      !scope.success ||
      canonicalJson(scope.data) !== canonicalJson(source.scope ?? { kind: 'public' })
    )
      throw invalid()
    const heads = z
      .array(z.object({ sourceId: z.uuid(), snapshotId: z.string().nullable() }))
      .safeParse(body.heads)
    if (!heads.success) throw invalid()
    return heads.data.find((row) => row.sourceId === source.sourceId)?.snapshotId ?? null
  }

  async getSnapshot(snapshotId?: string): Promise<ModelPerformanceSnapshot> {
    const snapshot = await this.getVersionedSnapshot(snapshotId)
    if (snapshot.schemaVersion === 3)
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '형식3은 명시적인 버전별 읽기를 사용해야 합니다.',
      )
    return snapshot
  }

  async getVersionedSnapshot(snapshotId?: string): Promise<VersionedModelPerformanceSnapshot> {
    const id = snapshotId ?? (await this.currentSnapshotId())
    if (id === null) throw notFound()
    const statusResponse = await this.fetch(modelPerformanceSnapshotPath(id) + '/status')
    if ([401, 403, 404].includes(statusResponse.status)) throw notFound()
    if (statusResponse.status !== 200) throw unavailable()
    const meta = statusSchema.safeParse(statusResponse.body)
    if (!meta.success || meta.data.snapshotId !== id) throw invalid()
    if (meta.data.referenceProjection) {
      if (meta.data.scope.kind !== 'public') throw invalid()
      const known = await readBundledModelPerformanceProjection(id)
      if (
        !known ||
        canonicalJson(known.referenceProjection) !== canonicalJson(meta.data.referenceProjection)
      )
        throw invalid()
    }
    let snapshot = meta.data.scope.kind === 'public' ? this.publicSnapshots.get(id) : undefined
    if (snapshot === undefined) {
      const response = await this.fetch(modelPerformanceSnapshotPath(id))
      if ([401, 403, 404].includes(response.status)) throw notFound()
      if (response.status !== 200) throw unavailable()
      snapshot = meta.data.referenceProjection
        ? await applyBundledModelPerformanceProjection(
            id,
            response.body,
            meta.data.referenceProjection,
          )
        : await parseModelPerformanceSnapshot(id, response.body)
      if (
        canonicalJson(snapshot.source.scope ?? { kind: 'public' }) !==
        canonicalJson(meta.data.scope)
      )
        throw invalid()
      if (meta.data.scope.kind === 'public') {
        this.publicSnapshots.set(id, snapshot)
        if (this.publicSnapshots.size > 32)
          this.publicSnapshots.delete(this.publicSnapshots.keys().next().value!)
      }
    }
    if (snapshot.schemaVersion === 3)
      return deepFreeze({
        ...snapshot,
        source: {
          ...snapshot.source,
          current: meta.data.current,
          ...(meta.data.withdrawal === null ? {} : { withdrawal: meta.data.withdrawal }),
        },
      })
    return deepFreeze({
      ...snapshot,
      source: {
        ...snapshot.source,
        current: meta.data.current,
        ...(meta.data.withdrawal === null ? {} : { withdrawal: meta.data.withdrawal }),
      },
    })
  }

  private fetch(path: string) {
    return this.fetchJson(path).catch(() => {
      throw unavailable()
    })
  }
}
