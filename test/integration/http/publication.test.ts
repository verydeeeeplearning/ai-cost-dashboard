import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import { catalogApi } from '../../support/catalog-http'
import { ORG_ID, SECOND_USER_ID, USER_ID } from '../../support/platform-db'
import { createProjectHttpFixture } from '../../support/project-http'

const CSV = [
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref',
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.50,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,15,USD,2026-09-01,https://example.com/p',
].join('\n')
const PUBLISHER: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
const EDITOR: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>

describe('가격 관리 API P4~P13·P19와 수동 입력 I1·I3·I4', () => {
  let f: Fixture
  let api: ReturnType<typeof catalogApi>
  let sourceId: string

  beforeEach(async () => {
    f = await createProjectHttpFixture()
    api = catalogApi(f)
    sourceId = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [sourceId],
    )
    await f.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
      [USER_ID],
    )
    f.setActor(PUBLISHER)
  })
  afterEach(async () => f.database.close())

  async function importAndCreate() {
    const imported = await api('I3', '/api/ingestion/imports', {}, 'POST', {
      sourceId,
      format: 'csv',
      fileName: 'prices.csv',
      content: CSV,
    })
    expect(imported.status).toBe(201)
    const runId = (imported.body as { runId: string }).runId
    const run = await api('I4', `/api/ingestion/runs/${runId}`, { runId })
    const candidates = (run.body as { candidates: { id: string }[] }).candidates
    const created = await api('P5', '/api/catalog/change-sets', {}, 'POST', {
      scope: 'public',
      baseReleaseId: '2026-06-workbook',
      note: '9월 공식 가격',
      changes: candidates.map((candidate) => ({ kind: 'candidate', candidateId: candidate.id })),
    })
    return { imported, run, created }
  }

  it('모델 등록 요청을 HTTP 공용 스키마와 같은 원문 범위에서 검증한다', async () => {
    const { run } = await importAndCreate()
    const candidateId = (run.body as { candidates: { id: string }[] }).candidates[0]!.id
    const modelCandidateId = randomUUID()
    const model = {
      id: 'new-model',
      name: 'New Model',
      company: 'Lab',
      qualityTier: null,
      weights: null,
      sourceRef: 'upload:prices.csv',
    }
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,'model','model:new-model',$2,$3::jsonb,'[]'::jsonb,'model:1' from staged_records where id=$4`,
      [modelCandidateId, 'd'.repeat(64), JSON.stringify(model), candidateId],
    )
    const created = await api('P5', '/api/catalog/change-sets', {}, 'POST', {
      scope: 'public',
      baseReleaseId: '2026-06-workbook',
      changes: [
        {
          kind: 'upsert_model',
          candidateId: modelCandidateId,
          model,
          providerMappings: [
            { candidateId, providerModelId: 'gpt-5-4', channel: 'native_api', region: null },
          ],
        },
      ],
    })
    expect(created.status).toBe(201)
    const body = created.body as { id: string; revision: { id: string } }
    const detail = await api('P6', `/api/catalog/change-sets/${body.id}`, { changeSetId: body.id })
    expect(detail.body).toMatchObject({
      changes: [
        {
          providerMappings: [
            { sourceId, providerModelId: 'gpt-5-4', channel: 'native_api', region: null },
          ],
        },
      ],
    })
    const checked = await api(
      'P8',
      `/api/catalog/change-sets/${body.id}/validate`,
      { changeSetId: body.id },
      'POST',
      { expectedRevisionId: body.revision.id },
    )
    expect(checked.status).toBe(200)
    expect(checked.body).toMatchObject({ revision: { validation: { blockingCount: 0 } } })
  })

  it('파일 입력부터 생성·검증·검토 요청·승인·발행·철회까지 API로 수행하고, 목록과 감사를 조회한다', async () => {
    // Arrange
    const { imported, run, created } = await importAndCreate()
    const id = (created.body as { id: string }).id
    const path = `/api/catalog/change-sets/${id}`

    // Act
    const detail = await api('P6', path, { changeSetId: id })
    const validated = await api('P8', `${path}/validate`, { changeSetId: id }, 'POST', {
      expectedRevisionId: (created.body as { revision: { id: string } }).revision.id,
    })
    const validatedBody = validated.body as {
      revision: {
        id: string
        contentHash: string
        validation: {
          validationHash: string
          issues: { code: string; logicalKey: string | null }[]
        }
      }
    }
    const submitted = await api('P9', `${path}/submit`, { changeSetId: id }, 'POST', {
      expectedRevisionId: validatedBody.revision.id,
    })
    const approved = await api('P10', `${path}/approve`, { changeSetId: id }, 'POST', {
      expectedRevisionId: validatedBody.revision.id,
      contentHash: validatedBody.revision.contentHash,
      validationHash: validatedBody.revision.validation.validationHash,
      acknowledgedWarnings: validatedBody.revision.validation.issues.map(
        (issue) => `${issue.code}:${issue.logicalKey ?? '*'}`,
      ),
      comment: '공식 가격표와 대조했다.',
    })
    const publishKey = randomUUID()
    const publishBody = {
      expectedRevisionId: validatedBody.revision.id,
      expectedCurrentReleaseId: '2026-06-workbook',
    }
    const published = await api(
      'P12',
      `${path}/publish`,
      { changeSetId: id },
      'POST',
      publishBody,
      publishKey,
    )
    const replayed = await api(
      'P12',
      `${path}/publish`,
      { changeSetId: id },
      'POST',
      publishBody,
      publishKey,
    )
    const releaseId = (published.body as { releaseId: string }).releaseId
    const withdrawn = await api(
      'P13',
      `/api/catalog/releases/${releaseId}/withdraw`,
      { releaseId },
      'POST',
      { scope: 'public', replacementReleaseId: '2026-06-workbook', reason: '가격표 정정' },
    )
    const list = await api('P4', '/api/catalog/change-sets?scope=public')
    const sources = await api('I1', '/api/ingestion/sources?scope=public')
    const audit = await api('P19', '/api/catalog/audit?scope=public')

    // Assert
    expect(imported.body).toMatchObject({ candidateCount: 2, duplicate: false })
    expect(run.status).toBe(200)
    expect(run.headers.get('cache-control')).toContain('no-store')
    expect(created.status).toBe(201)
    expect(detail).toMatchObject({
      status: 200,
      body: { id, changes: [{}, {}], currentReleaseId: '2026-06-workbook' },
    })
    expect(validated.status).toBe(200)
    expect(submitted).toMatchObject({ status: 200, body: { status: 'in_review' } })
    expect(approved).toMatchObject({ status: 200, body: { status: 'approved' } })
    expect(published).toMatchObject({
      status: 201,
      body: { previousReleaseId: '2026-06-workbook' },
    })
    expect(replayed.body).toEqual(published.body)
    expect(withdrawn).toMatchObject({
      status: 200,
      body: { currentReleaseId: '2026-06-workbook', alreadyWithdrawn: false },
    })
    expect(list).toMatchObject({
      status: 200,
      body: {
        items: [{ id, status: 'published', revisionNumber: 2 }],
        nextCursor: null,
        // 철회로 현재 버전이 기존 버전으로 돌아갔다.
        currentReleaseId: '2026-06-workbook',
      },
    })
    expect(sources).toMatchObject({
      status: 200,
      body: { items: [{ id: sourceId, kind: 'price', lastRun: { status: 'completed' } }] },
    })
    expect(
      (audit.body as { items: { action: string }[] }).items.map((item) => item.action).sort(),
    ).toEqual([
      'catalog.approved',
      'catalog.change_set_created',
      'catalog.published',
      'catalog.submitted',
      'catalog.validated',
      'catalog.withdrawn',
      'reference_file.imported',
    ])
  })

  it('로그인하지 않았거나 가격 편집 권한이 없으면 공개 가격 관리 API를 사용할 수 없다', async () => {
    // Arrange
    const { created } = await importAndCreate()
    const id = (created.body as { id: string }).id

    // Act
    f.setActor({ kind: 'anonymous' })
    const anonymous = await api('P4', '/api/catalog/change-sets?scope=public')
    f.setActor(EDITOR)
    const editorCreate = await api('P5', '/api/catalog/change-sets', {}, 'POST', {
      scope: 'public',
      baseReleaseId: '2026-06-workbook',
      changes: [{ kind: 'remove', logicalKey: 'x', reason: '제외' }],
    })
    const editorDetail = await api('P6', `/api/catalog/change-sets/${id}`, { changeSetId: id })
    const editorList = await api('P4', '/api/catalog/change-sets?scope=public')
    const editorAudit = await api('P19', '/api/catalog/audit?scope=public')

    // Assert
    expect(anonymous.status).toBe(401)
    expect(editorCreate.status).toBe(403)
    expect(editorDetail.status).toBe(404)
    expect(editorList.status).toBe(403)
    expect(editorAudit.status).toBe(403)
  })

  it('잘못된 요청 본문과 기대한 현재 버전의 충돌을 오류 코드로 알린다', async () => {
    // Arrange
    const { created } = await importAndCreate()
    const id = (created.body as { id: string }).id

    // Act
    const malformed = await api('P5', '/api/catalog/change-sets', {}, 'POST', { scope: 'public' })
    const stale = await api(
      'P8',
      `/api/catalog/change-sets/${id}/validate`,
      { changeSetId: id },
      'POST',
      {
        expectedRevisionId: randomUUID(),
      },
    )
    const tooLarge = await api('I3', '/api/ingestion/imports', {}, 'POST', {
      sourceId,
      format: 'csv',
      fileName: 'prices.csv',
      content: 'provider,api_key\nA,sk-1\n',
    })

    // Assert
    expect(malformed).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    expect(stale).toMatchObject({ status: 409, body: { code: 'REVISION_CONFLICT' } })
    expect(tooLarge).toMatchObject({ status: 422, body: { code: 'INVALID_IMPORT' } })
    expect(JSON.stringify(tooLarge.body)).not.toContain('sk-1')
  })
})
