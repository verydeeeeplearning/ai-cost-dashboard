import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RequestContext } from '@/application/platform/request-context'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import type { Actor } from '@/domain/platform/access/authorize'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const CSV = [
  '\uFEFFprovider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref',
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.50,USD,2026-09-01,https://example.com/pricing',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,0,USD,,https://example.com/pricing',
  'OpenAI,native_api,gpt-5-4,per_image,1,1,USD,2026-09-01,https://example.com/pricing',
  'OpenAI,native_api',
  '',
].join('\n')
const bytesOf = (text: string) => new TextEncoder().encode(text)

const publisher: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
const editor: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}
const outsider: Actor = { ...editor, memberships: [] }
const context = (actor: Actor): RequestContext => ({
  actor,
  requestId: 'request-import',
  now: new Date('2026-09-30T02:00:00.000Z'),
})

describe('참조 파일 입력(UC16)', () => {
  let database: TestDatabase
  let publicSource: string
  let orgSource: string

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    publicSource = randomUUID()
    orgSource = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public',null,'manual_upload','price-file/1',true,24),
              ($2,'price','org:' || $3,$3::uuid,'manual_upload','price-file/1',true,24)`,
      [publicSource, orgSource, ORG_ID],
    )
  })
  afterEach(async () => database.close())

  const importer = () =>
    new ImportReferenceFile({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      parser: new ReferencePriceFileParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
  const importFile = async (
    actor: Actor,
    sourceId = publicSource,
    text = CSV,
    fileName = 'prices.csv',
  ) => {
    const request = { sourceId, format: 'csv' as const, fileName, bytes: bytesOf(text) }
    const prepared = await importer().prepare(request)
    return importer().execute(context(actor), prepared)
  }

  it('원문 바이트·근거·후보·완료 실행을 한 번에 등록하고, 행마다 문제를 기록한다', async () => {
    // Act
    const result = await importFile(publisher)

    // Assert
    expect(result).toMatchObject({
      duplicate: false,
      status: 'completed',
      candidateCount: 4,
      blockingCount: 2,
      warningCount: 1,
    })
    const run = await database.client.query<{ status: string; record_count: number }>(
      'select status, record_count from ingestion_runs where id=$1',
      [result.runId],
    )
    expect(run.rows).toEqual([{ status: 'completed', record_count: 4 }])
    const evidence = await database.client.query<{ source_url: string; byte_length: number }>(
      'select source_url, byte_length from source_evidence where id=$1',
      [result.evidenceId],
    )
    expect(evidence.rows).toEqual([
      { source_url: 'upload:prices.csv', byte_length: bytesOf(CSV).byteLength },
    ])
    const candidates = await database.client.query<{
      logical_key: string
      row_location: string
      issues: { code: string }[]
      payload: { rate?: string }
    }>(
      'select logical_key, row_location, issues, payload from staged_records where run_id=$1 order by row_location',
      [result.runId],
    )
    expect(candidates.rows.map((row) => [row.row_location, row.logical_key])).toEqual([
      ['행 2', 'native_api:gpt-5-4:input_token'],
      ['행 3', 'native_api:gpt-5-4:output_token'],
      ['행 4', 'native_api:gpt-5-4:per_image'],
      ['행 5', 'invalid-row:5'],
    ])
    expect(candidates.rows[0]!.payload.rate).toBe('2.5')
    expect(candidates.rows[1]!.issues.map((issue) => issue.code)).toEqual([
      'ZERO_PRICE_UNVERIFIED',
      'EFFECTIVE_DATE_UNKNOWN',
    ])
    expect(candidates.rows[3]!.issues).toEqual([{ code: 'COLUMN_COUNT', severity: 'blocking' }])
    const audit = await database.client.query<{ action: string; details: object }>(
      "select action, details from audit_events where action='reference_file.imported'",
    )
    expect(audit.rows).toEqual([
      {
        action: 'reference_file.imported',
        details: { sourceId: publicSource, candidates: 4, blocking: 2, warnings: 1 },
      },
    ])
  })

  it('같은 출처에 같은 파일을 다시 올리면 새로 저장하지 않고 기존 실행을 반환한다', async () => {
    // Arrange
    const first = await importFile(publisher)

    // Act
    const second = await importFile(publisher, publicSource, CSV, '다른 이름.csv')

    // Assert
    expect(second).toEqual({ ...first, duplicate: true })
    const count = await database.client.query<{ count: number }>(
      'select count(*)::int as count from staged_records',
    )
    expect(count.rows[0]!.count).toBe(4)
  })

  it('파일 이름의 경로와 제어 문자를 지우고 근거 주소에 사용한다', async () => {
    // Act
    const result = await importFile(publisher, publicSource, CSV, 'C:\\temp/../가격\t표.csv')

    // Assert
    const evidence = await database.client.query<{ source_url: string }>(
      'select source_url from source_evidence where id=$1',
      [result.evidenceId],
    )
    expect(evidence.rows[0]!.source_url).toBe('upload:가격표.csv')
  })

  it('공개 출처는 가격 게시 역할, 조직 출처는 계약 관리 권한이 필요하다', async () => {
    // Act and Assert
    await expect(importFile(editor)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(importFile(editor, orgSource)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(importFile(outsider, orgSource)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(importFile(publisher, orgSource)).resolves.toMatchObject({ candidateCount: 4 })
  })

  it('없는 출처, 사용하지 않는 출처, 가격이 아닌 출처에는 입력하지 않는다', async () => {
    // Arrange
    const disabled = randomUUID()
    const throughput = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',false,24),
              ($2,'throughput','public','manual_upload','throughput-csv/1',true,24)`,
      [disabled, throughput],
    )

    // Act and Assert
    await expect(importFile(publisher, randomUUID())).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(importFile(publisher, disabled)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(importFile(publisher, throughput)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    const runs = await database.client.query('select id from ingestion_runs')
    expect(runs.rows).toEqual([])
  })

  it('파일 구조 오류는 트랜잭션을 시작하기 전에 INVALID_IMPORT로 거부한다', async () => {
    // Act and Assert
    await expect(
      importer().prepare({
        sourceId: publicSource,
        format: 'csv',
        fileName: 'prices.csv',
        bytes: bytesOf('provider,api_key\nA,sk-1\n'),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_IMPORT' })
    await expect(
      importer().prepare({
        sourceId: publicSource,
        format: 'csv',
        fileName: 'prices.csv',
        bytes: bytesOf(`${CSV.split('\n')[0]!}\n`),
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_IMPORT',
      fieldErrors: [expect.objectContaining({ code: 'EMPTY_FILE' })],
    })
  })
})
