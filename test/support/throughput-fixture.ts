import { createHash, randomUUID } from 'node:crypto'
import { normalizeBenchmarkRows } from '@/application/platform/catalog/normalize-benchmark-rows'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import {
  PublishCatalogRelease,
  type PublicationResultDto,
} from '@/application/platform/use-cases/publication/publish-catalog-release'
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
} from './change-set-fixture'
import { USER_ID } from './platform-db'

export const THROUGHPUT_BASE_RELEASE = '2026-06-workbook'

export interface ThroughputFixture extends ChangeSetFixture {
  /** 성능 출처의 원문 근거 ID다. */
  readonly evidenceId: string
  /** B200·MiniMax-M3 곡선(측정점 2개) 후보다. */
  readonly candidate: { readonly id: string; readonly logicalKey: string }
  /** 변경 세트를 만들고 검증·검토 요청·승인·발행까지 마친다. */
  publish(
    baseReleaseId: string,
    changes: readonly ChangeInput[],
  ): Promise<{ readonly validated: ChangeSetDto; readonly result: PublicationResultDto }>
}

/**
 * 가격 관리 fixture에 공개 성능 출처, 완료한 수집 실행, 원문 근거, throughput 후보 1개를 더한다(2C 5-5). 사용자는 가격
 * 게시 역할을 가진다.
 */
export async function createThroughputFixture(): Promise<ThroughputFixture> {
  const fixture = await createChangeSetFixture()
  const client = fixture.database.client
  await client.query(
    `insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')`,
    [USER_ID],
  )
  const sourceId = randomUUID()
  const runId = randomUUID()
  const evidenceId = randomUUID()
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
  const [normalized] = normalizeBenchmarkRows([
    measured(1, '200', '100'),
    measured(64, '40', '1500'),
  ]).candidates
  const candidateId = randomUUID()
  await client.query(
    `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,
       payload,issues,row_location)
     values ($1,$2,$3,$4,'public','throughput',$5,$6,$7,'[]',$8)`,
    [
      candidateId,
      sourceId,
      runId,
      evidenceId,
      normalized!.logicalKey,
      'b'.repeat(64),
      JSON.stringify(normalized!.payload),
      normalized!.rowLocation,
    ],
  )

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
    const validated = await validator.execute(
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

  return {
    ...fixture,
    evidenceId,
    candidate: { id: candidateId, logicalKey: normalized!.logicalKey },
    publish,
  }
}
