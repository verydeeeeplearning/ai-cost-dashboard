import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { normalizeBenchmarkRows } from '@/application/platform/catalog/normalize-benchmark-rows'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { Decimal } from '@/domain/value-objects/decimal'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  changeSetContext,
  createChangeSetFixture,
  type ChangeSetFixture,
} from '../../support/change-set-fixture'
import { USER_ID } from '../../support/platform-db'

const BASE = '2026-06-workbook'

describe('성능 곡선의 변경 세트·발행(2C 5-5)', () => {
  let fixture: ChangeSetFixture
  let throughputCandidate: { id: string; logicalKey: string }
  let evidenceId: string

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    const client = fixture.database.client
    await client.query(
      `insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')`,
      [USER_ID],
    )
    const sourceId = randomUUID()
    const runId = randomUUID()
    evidenceId = randomUUID()
    await client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'throughput','public','inferencex-benchmarks','inferencex-benchmarks/1',true,24)`,
      [sourceId],
    )
    await client.query(
      `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,
         page_count,record_count,request_id,created_by,started_at,finished_at)
       values ($1,$2,'public','manual',$3,'inferencex-benchmarks/1','completed',1,1,'r',$4,now(),now())`,
      [runId, sourceId, `manual:${runId}`, USER_ID],
    )
    const bytes = Buffer.from('[]')
    await client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,
         byte_length,content_type,observed_at,parser_version,safe_response_metadata)
       values ($1,$2,$3,'public','https://inferencex.semianalysis.com/api/v1/benchmarks',0,$4,$5,$6,
         'application/json',now(),'inferencex-benchmarks/1','{"status":200}')`,
      [
        evidenceId,
        sourceId,
        runId,
        createHash('sha256').update(bytes).digest('hex'),
        bytes,
        bytes.byteLength,
      ],
    )
    const measured = (concurrency: number, interactivity: string, tput: string) => ({
      location: `minimaxm3[${concurrency}]`,
      row: {
        model: 'minimaxm3',
        hardware: 'b200',
        framework: 'vllm',
        precision: 'fp8',
        specDecoding: 'none',
        disaggregated: false,
        benchmarkType: 'fixed' as const,
        isl: 1024,
        osl: 1024,
        date: '2026-09-01',
        concurrency,
        tputPerGpu: Decimal.parse(tput),
        meanInteractivity: Decimal.parse(interactivity),
      },
    })
    const [candidate] = normalizeBenchmarkRows([
      measured(1, '200', '100'),
      measured(64, '40', '1500'),
    ]).candidates
    const id = randomUUID()
    await client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,
         payload,issues,row_location)
       values ($1,$2,$3,$4,'public','throughput',$5,$6,$7,'[]',$8)`,
      [
        id,
        sourceId,
        runId,
        evidenceId,
        candidate!.logicalKey,
        'b'.repeat(64),
        JSON.stringify(candidate!.payload),
        candidate!.rowLocation,
      ],
    )
    throughputCandidate = { id, logicalKey: candidate!.logicalKey }
  })
  afterEach(async () => fixture.database.close())

  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: new DocumentReleaseCompiler(source),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  async function publish(baseReleaseId: string, changes: readonly ChangeInput[]) {
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId,
      note: '성능 곡선',
      changes,
    })
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })
    const validated: ChangeSetDto = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    const approved = await new ApproveChangeSet({
      ...fixture.deps(),
      requireSeparateApprover: false,
    }).execute(changeSetContext(), {
      changeSetId: submitted.id,
      expectedRevisionId: submitted.revision.id,
      contentHash: submitted.revision.contentHash,
      validationHash: submitted.revision.validation!.validationHash,
      acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
    })
    const publisher = new PublishCatalogRelease({
      ...fixture.deps(),
      compiler: compilerDeps().compiler,
    })
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId: baseReleaseId,
    }
    const result = await publisher.execute(
      changeSetContext(),
      await publisher.prepare(changeSetContext(), request),
    )
    return { validated, result }
  }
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
