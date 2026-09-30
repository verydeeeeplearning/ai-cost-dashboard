import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { changeSetContext } from '../../support/change-set-fixture'
import { USER_ID } from '../../support/platform-db'
import {
  createThroughputFixture,
  THROUGHPUT_BASE_RELEASE,
  type ThroughputFixture,
} from '../../support/throughput-fixture'

const BASE = THROUGHPUT_BASE_RELEASE

describe('성능 곡선의 변경 세트·발행(2C 5-5)', () => {
  let fixture: ThroughputFixture
  let throughputCandidate: { id: string; logicalKey: string }
  let evidenceId: string

  beforeEach(async () => {
    fixture = await createThroughputFixture()
    evidenceId = fixture.evidenceId
    throughputCandidate = fixture.candidate
  })
  afterEach(async () => fixture.database.close())
  const publish = (baseReleaseId: string, changes: readonly ChangeInput[]) =>
    fixture.publish(baseReleaseId, changes)
  const items = async (releaseId: string) =>
    (
      await fixture.database.client.query<{ logical_key: string; kind: string }>(
        `select i.logical_key, r.kind from catalog_release_items i
         join reference_revisions r on r.id=i.revision_id where i.release_id=$1 and r.kind='throughput'
         order by i.logical_key`,
        [releaseId],
      )
    ).rows

  it('throughput 후보만 담은 변경 세트를 검증·승인·발행하면, throughput 개정과 릴리스 항목을 저장한다', async () => {
    // Act
    const { validated, result } = await publish(BASE, [
      { kind: 'candidate', candidateId: throughputCandidate.id },
    ])

    // Assert
    const validation = validated.revision.validation!
    expect(validation.blockingCount).toBe(0)
    expect(validation.issues).toEqual([
      expect.objectContaining({ code: 'NEW_THROUGHPUT_ITEM', severity: 'warning' }),
    ])
    expect(await items(result.releaseId)).toEqual([
      { logical_key: throughputCandidate.logicalKey, kind: 'throughput' },
    ])
    const revision = await fixture.database.client.query<{
      payload: { points: unknown[]; curveId: string }
      evidence_ids: string[]
    }>(`select payload, evidence_ids from reference_revisions where kind='throughput'`)
    expect(revision.rows).toHaveLength(1)
    expect(revision.rows[0]!.payload.points).toHaveLength(2)
    expect(revision.rows[0]!.evidence_ids).toHaveLength(1)
    const state = await fixture.database.client.query<{ state: string }>(
      'select state from staged_records where id=$1',
      [throughputCandidate.id],
    )
    expect(state.rows[0]!.state).toBe('included')
  })

  it('다음 가격 발행은 throughput 항목을 이어받고, 제외 변경은 다음 버전에서 곡선을 뺀다', async () => {
    // Arrange
    const first = await publish(BASE, [{ kind: 'candidate', candidateId: throughputCandidate.id }])

    // Act
    const priced = await publish(first.result.releaseId, [fixture.candidateInput(0)])
    const removed = await publish(priced.result.releaseId, [
      { kind: 'remove', logicalKey: throughputCandidate.logicalKey, reason: '측정 철회' },
    ])

    // Assert
    expect(await items(priced.result.releaseId)).toEqual([
      { logical_key: throughputCandidate.logicalKey, kind: 'throughput' },
    ])
    expect(removed.validated.revision.validation!.issues).toEqual([
      expect.objectContaining({ code: 'THROUGHPUT_REMOVED', severity: 'warning' }),
    ])
    expect(await items(removed.result.releaseId)).toEqual([])
  })

  it('DB는 근거가 없거나 곡선 ID·측정점(1~64개)이 없는 throughput 개정을 거부한다', async () => {
    // Arrange
    const insert = (payload: object, evidence: string) =>
      fixture.database.client.query(
        `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,
           content_hash,evidence_ids,created_by,created_at)
         values ($1,'public','public','throughput','benchmark:x',1,$2,$3,$4::uuid[],$5,now())`,
        [
          randomUUID(),
          JSON.stringify(payload),
          createHash('sha256').update(randomUUID()).digest('hex'),
          evidence,
          USER_ID,
        ],
      )
    const points = [{ interactivity: '40', throughput: '1500', concurrency: 64 }]

    // Act
    const results = await Promise.allSettled([
      insert({ curveId: 'x', points }, '{}'),
      insert({ points }, `{${evidenceId}}`),
      insert({ curveId: 'x', points: [] }, `{${evidenceId}}`),
      insert(
        { curveId: 'x', points: Array.from({ length: 65 }, () => points[0]) },
        `{${evidenceId}}`,
      ),
    ])

    // Assert
    expect(results.map((result) => result.status)).toEqual([
      'rejected',
      'rejected',
      'rejected',
      'rejected',
    ])
    for (const result of results)
      expect(String((result as PromiseRejectedResult).reason)).toContain(
        'ck_reference_revisions_throughput',
      )
  })

  it('throughput 후보는 수동 보정 값을 받지 않는다', async () => {
    // Act
    const attempt = new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId: BASE,
      changes: [
        {
          kind: 'candidate',
          candidateId: throughputCandidate.id,
          reason: '보정',
          override: {
            modelId: 'gpt-5-4',
            optionId: 'native_api:gpt-5-4',
            provider: 'OpenAI',
            channel: 'native_api',
            region: null,
            dimension: 'input_token',
            unitQuantity: '1000000',
            rate: '1',
            currency: 'USD',
            conditions: {},
            effectiveFrom: '2026-09-01',
            effectiveUntil: null,
            effectiveDateStatus: 'confirmed',
            conversionFxRevisionId: null,
          },
        },
      ],
    })

    // Assert
    await expect(attempt).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [expect.objectContaining({ code: 'OVERRIDE_NOT_SUPPORTED' })],
    })
  })
})
