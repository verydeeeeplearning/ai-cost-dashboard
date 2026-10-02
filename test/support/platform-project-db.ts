import type { TestDatabase } from './db'
import { valueOrThrow } from '@/application/errors'
import { toResultDocument } from '@/application/mappers/result-document'
import { BuildReport } from '@/application/use-cases/build-report'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
} from './application'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from './platform-db'

export const PROJECT_ID = '00000000-0000-4000-8000-000000000401'
export const SCENARIO_ID = '00000000-0000-4000-8000-000000000501'
export const REVISION_ID = '00000000-0000-4000-8000-000000000601'
export const RUN_ID = '00000000-0000-4000-8000-000000000701'

/** 5-2 스키마와 저장소 통합 테스트의 조직, 릴리스, 프로젝트, 시나리오를 만든다. */
export async function seedProjectFoundation(database: TestDatabase): Promise<void> {
  await seedPlatformIdentity(database)
  await database.client.transaction(async (tx) => {
    await tx.query(
      `insert into reference_releases
      (id, scope, title, currency, price_as_of, verification, content, content_hash, loaded_by_source)
     values ('release-one', 'public', '시험 릴리스', 'USD', '2026-06', 'verified', '{}'::jsonb,
             repeat('a', 64), 'bundle')`,
    )
    await tx.query(`insert into model_catalogs (release_id,content,content_hash)
      values ('release-one','{"schemaVersion":1}'::jsonb,repeat('e',64))`)
  })
  await database.client.query(
    `insert into projects
      (id, organization_id, name, purpose, client, default_currency, status, created_by)
     values ($1, $2, '계획', '', '', 'USD', 'active', $3)`,
    [PROJECT_ID, ORG_ID, USER_ID],
  )
  await database.client.query(
    `insert into scenarios
      (id, organization_id, project_id, name, status, latest_revision_number, created_by)
     values ($1, $2, $3, '기준안', 'active', 0, $4)`,
    [SCENARIO_ID, ORG_ID, PROJECT_ID, USER_ID],
  )
}

export async function insertRevision(
  database: TestDatabase,
  id: string = REVISION_ID,
): Promise<void> {
  await database.client.query(
    `insert into scenario_revisions
      (id, organization_id, scenario_id, number, input, input_schema_version, input_hash,
       input_size_bytes, reference_release_id, note, assumptions, source, created_by, request_id)
     values ($1, $2, $3, 1, '{}'::jsonb, 3, repeat('b', 64), 2, 'release-one', '',
             '{"owner":"","memo":"","openItems":[]}'::jsonb, 'editor', $4, 'request-one')`,
    [id, ORG_ID, SCENARIO_ID, USER_ID],
  )
}

export async function insertRun(
  database: TestDatabase,
  id: string,
  status: 'queued' | 'running' | 'completed' | 'failed',
  organizationId: string = ORG_ID,
  calculationKey = 'run-aaaaaaaaaaaaaaaa',
): Promise<void> {
  const completed = status === 'completed'
  const report = completed
    ? valueOrThrow(
        await new BuildReport({
          referenceData: new FakeReferenceDataRepository(
            syntheticRelease({ releaseId: 'release-one' }),
          ),
          hasher: new FakeHasher(),
        }).execute(syntheticScenario({ releaseId: 'release-one' })),
      )
    : null
  const original =
    report === null
      ? null
      : toResultDocument(report, syntheticScenario({ releaseId: 'release-one' }))
  const document =
    original === null
      ? null
      : {
          ...original,
          record: {
            ...original.record,
            runId: calculationKey,
            inputHash: 'c'.repeat(64),
            engineVersion: '1.1.0',
          },
        }
  const json = document === null ? null : JSON.stringify(document)
  await database.client.query(
    `insert into calculation_runs
      (id, organization_id, revision_id, calculation_key, calculation_kind, status, completeness,
       manifest, engine_version, engine_artifact_hash, catalog_release_id, input_hash,
       result_document, result_schema_version, result_hash, result_summary, comparison_basis,
       result_size_bytes, failure_code, duration_ms, requested_by, request_id)
     values ($1, $2, $3, $14, 'report', $4, $5,
             '{}'::jsonb, '1.1.0', 'development', 'release-one', repeat('c', 64),
             $6::jsonb, $7, $8, $9::jsonb, $10::jsonb, $11, $12, 5, $13, 'request-run')`,
    [
      id,
      organizationId,
      REVISION_ID,
      status,
      completed ? 'complete' : null,
      json,
      completed ? 1 : null,
      completed ? 'd'.repeat(64) : null,
      completed ? '{}' : null,
      completed ? '{}' : null,
      json === null ? null : new TextEncoder().encode(json).byteLength,
      status === 'failed' ? 'CALCULATION_ERROR' : null,
      USER_ID,
      calculationKey,
    ],
  )
}

export { ORG_ID, SECOND_ORG_ID, USER_ID }
