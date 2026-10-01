import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import { AppendChangeSetRevision } from '@/application/platform/use-cases/publication/append-change-set-revision'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import {
  changeSetContext as context,
  createChangeSetFixture,
  EDITOR as editor,
  FakeCompiler,
  INCOMPLETE_IMPACT as estimator,
  PUBLISHER as publisher,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import type { TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { publishPublicRevision, seedEvidence } from '../../../support/publication-db'
import { priceChangeValueOf } from '@/domain/platform/publication/price-changes'
import { priceRevisionInput } from '../../../support/price-revision'

describe('변경 세트 생성·개정·검증·제출(UC05~UC08)', () => {
  let fixture: ChangeSetFixture
  let database: TestDatabase
  let compiler: FakeCompiler
  let candidates: ChangeSetFixture['candidates']

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    database = fixture.database
    candidates = fixture.candidates
    compiler = new FakeCompiler()
  })
  afterEach(async () => database.close())

  const deps = () => fixture.deps()
  const candidateInput = (index: number): ChangeInput => fixture.candidateInput(index)
  const create = (
    changes: readonly ChangeInput[] = [candidateInput(0), candidateInput(1)],
    actor = publisher,
  ) =>
    new CreateChangeSet(deps()).execute(context(actor), {
      scope: { kind: 'public' },
      baseReleaseId: '2026-06-workbook',
      note: '9월 공식 가격표',
      changes,
    })
  const validator = () => new ValidateChangeSet({ ...deps(), compiler, estimator })
  const validate = async (changeSetId: string, expectedRevisionId: string) => {
    const prepared = await validator().prepare(context(), { changeSetId, expectedRevisionId })
    return validator().execute(context(), prepared)
  }
  const submit = (changeSetId: string, expectedRevisionId: string) =>
    new SubmitChangeSet(deps()).execute(context(), { changeSetId, expectedRevisionId })

  it('신규 모델·공급 대안·가격 후보를 함께 정규화하고 검증한 모델을 컴파일에 전달한다', async () => {
    const modelCandidateId = randomUUID()
    const model = {
      id: 'new-model',
      name: 'New Model',
      company: 'Lab',
      qualityTier: 'balanced' as const,
      weights: 'closed' as const,
      sourceRef: 'upload:prices.csv',
    }
    await database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,'model','model:new-model',$2,$3::jsonb,'[]'::jsonb,'model:1' from staged_records where id=$4`,
      [modelCandidateId, 'e'.repeat(64), JSON.stringify(model), candidates[0]!.id],
    )
    const priceOverride = (dimension: 'input_token' | 'output_token') => {
      const { evidenceIds: _, ...override } = priceChangeValueOf(
        priceRevisionInput({
          modelId: 'new-model',
          optionId: 'new-api',
          provider: 'Lab',
          dimension,
        }),
      )
      expect(_).toHaveLength(1)
      return override
    }
    const created = await create([
      { kind: 'upsert_model', candidateId: modelCandidateId, model, reason: '모델 정체성 검토' },
      {
        kind: 'upsert_api_option',
        candidateId: candidates[0]!.id,
        option: {
          id: 'new-api',
          name: 'New Model API',
          modelId: 'new-model',
          provider: 'Lab',
          channel: 'native_api',
          region: null,
        },
      },
      {
        kind: 'candidate',
        candidateId: candidates[0]!.id,
        override: priceOverride('input_token'),
        reason: '새 모델 입력 가격 대응',
      },
      {
        kind: 'candidate',
        candidateId: candidates[1]!.id,
        override: priceOverride('output_token'),
        reason: '새 모델 출력 가격 대응',
      },
    ])
    const checked = await validate(created.id, created.revision.id)
    expect(checked.revision.validation!.blockingCount).toBe(0)
    expect(compiler.requests.at(-1)!.definitionChanges).toMatchObject([
      { action: 'upsert_model', model },
      { action: 'upsert_api_option', option: { id: 'new-api', modelId: 'new-model' } },
    ])
    expect(compiler.requests.at(-1)!.prices.every(({ modelId }) => modelId === 'new-model')).toBe(
      true,
    )
    expect(created.revision.candidateCount).toBe(3)
  })

  it('대응 등록은 후보의 출처·원문 ID·채널·지역과 근거를 고정하고 잘못된 변형을 거부한다', async () => {
    const modelCandidateId = randomUUID()
    const model = {
      id: 'registered-model',
      name: 'Registered Model',
      company: 'Lab',
      qualityTier: null,
      weights: null,
      sourceRef: 'upload:prices.csv',
    }
    await database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,'model','model:registered-model',$2,$3::jsonb,'[]'::jsonb,'model:registered' from staged_records where id=$4`,
      [modelCandidateId, 'f'.repeat(64), JSON.stringify(model), candidates[0]!.id],
    )
    const mapping = {
      candidateId: candidates[0]!.id,
      providerModelId: 'gpt-5-4',
      channel: 'native_api',
      region: null,
    }
    for (const override of [
      { providerModelId: 'gpt-5-4-preview' },
      { channel: 'openrouter' },
      { region: 'us-east-1' },
    ])
      await expect(
        create([
          {
            kind: 'upsert_model',
            candidateId: modelCandidateId,
            model,
            providerMappings: [{ ...mapping, ...override }],
          },
        ]),
      ).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        fieldErrors: [expect.objectContaining({ code: 'MODEL_MAPPING_IDENTITY_MISMATCH' })],
      })
    const created = await create([
      { kind: 'upsert_model', candidateId: modelCandidateId, model, providerMappings: [mapping] },
    ])
    const stored = await database.client.query<{
      normalized_changes: { providerMappings: object[] }[]
    }>('select normalized_changes from catalog_change_set_revisions where id=$1', [
      created.revision.id,
    ])
    const source = await database.client.query<{ source_id: string }>(
      'select source_id from staged_records where id=$1',
      [candidates[0]!.id],
    )
    expect(stored.rows[0]!.normalized_changes[0]!.providerMappings).toEqual([
      {
        sourceId: source.rows[0]!.source_id,
        providerModelId: 'gpt-5-4',
        channel: 'native_api',
        region: null,
        evidenceIds: [candidates[0]!.evidence_id],
      },
    ])
    expect(created.revision.candidateCount).toBe(2)
    await expect(
      new PublishCatalogRelease({ ...deps(), compiler }).prepare(context(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
        expectedCurrentReleaseId: '2026-06-workbook',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const checked = await validate(created.id, created.revision.id)
    expect(checked.revision.validation!.blockingCount).toBe(0)
    expect(compiler.requests.at(-1)!.definitionChanges).toMatchObject([
      { providerMappings: [{ sourceId: source.rows[0]!.source_id, providerModelId: 'gpt-5-4' }] },
    ])
    const internal = await seedEvidence(database.client, 'org:' + ORG_ID)
    const privateCandidateId = randomUUID()
    await database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,$5,$6,'price','mapping:private',$7,$8::jsonb,'[]'::jsonb,'mapping:private')`,
      [
        privateCandidateId,
        internal.sourceId,
        internal.runId,
        internal.evidenceId,
        'org:' + ORG_ID,
        ORG_ID,
        '8'.repeat(64),
        JSON.stringify({ providerModelId: 'gpt-5-4', channel: 'native_api', region: null }),
      ],
    )
    await expect(
      create([
        {
          kind: 'upsert_model',
          candidateId: modelCandidateId,
          model,
          providerMappings: [{ ...mapping, candidateId: privateCandidateId }],
        },
      ]),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('대기 중인 후보로 초안 개정 1을 만들고, 후보 연결과 감사 기록을 함께 저장한다', async () => {
    // Act
    const created = await create()

    // Assert
    expect(created).toMatchObject({
      status: 'draft',
      scope: { kind: 'public' },
      baseReleaseId: '2026-06-workbook',
      note: '9월 공식 가격표',
      unchanged: false,
      revision: { revisionNumber: 1, changeCount: 2, candidateCount: 2, validation: null },
    })
    const links = await database.client.query<{ candidate_id: string }>(
      'select candidate_id from catalog_change_set_candidates where change_set_revision_id=$1',
      [created.revision.id],
    )
    expect(links.rows.map((row) => row.candidate_id).sort()).toEqual(
      [candidates[0]!.id, candidates[1]!.id].sort(),
    )
    const stored = await database.client.query<{ normalized_changes: { price: object }[] }>(
      'select normalized_changes from catalog_change_set_revisions where id=$1',
      [created.revision.id],
    )
    expect(stored.rows[0]!.normalized_changes[0]!.price).toMatchObject({
      modelId: 'gpt-5-4',
      rate: '2.5',
      evidenceIds: [candidates[0]!.evidence_id],
    })
    const audit = await database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.change_set_created'",
    )
    expect(audit.rows).toEqual([{ details: { revisionNumber: 1, changes: 2, candidates: 2 } }])
  })

  it('발행을 막는 문제가 있는 후보는 보정값과 사유가 있어야 사용하고, 보정해도 원문 근거를 유지한다', async () => {
    // Arrange
    const blocked = candidates[2]!

    // Act and Assert
    await expect(create([candidateInput(2)])).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [expect.objectContaining({ code: 'CANDIDATE_BLOCKED' })],
    })
    const override = {
      modelId: 'gpt-5-4',
      optionId: 'native_api:gpt-5-4',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      dimension: 'request' as const,
      unitQuantity: '1',
      rate: '1',
      currency: 'USD',
      conditions: {},
      effectiveFrom: '2026-09-01',
      effectiveUntil: null,
      effectiveDateStatus: 'confirmed' as const,
      conversionFxRevisionId: null,
    }
    await expect(
      create([{ kind: 'candidate', candidateId: blocked.id, override }]),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const created = await create([
      { kind: 'candidate', candidateId: blocked.id, override, reason: '이미지 요청 단가로 보정' },
    ])
    const stored = await database.client.query<{ normalized_changes: object[] }>(
      'select normalized_changes from catalog_change_set_revisions where id=$1',
      [created.revision.id],
    )
    expect(stored.rows[0]!.normalized_changes[0]).toMatchObject({
      reason: '이미지 요청 단가로 보정',
      price: { dimension: 'request', evidenceIds: [blocked.evidence_id] },
    })
  })

  it('공개 변경 세트는 가격 편집 권한이 필요하고, 조직 변경 세트는 계약 정책과 같은 범위 후보가 필요하다', async () => {
    // Act and Assert
    await expect(create(undefined, editor)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const organization = (changes: readonly ChangeInput[], contractPolicy?: 'contract_required') =>
      new CreateChangeSet(deps()).execute(context(), {
        scope: { kind: 'organization', organizationId: ORG_ID },
        baseReleaseId: '2026-06-workbook',
        ...(contractPolicy ? { contractPolicy } : {}),
        changes,
      })
    await expect(organization([candidateInput(0)])).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(organization([candidateInput(0)], 'contract_required')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(
      organization([{ kind: 'remove', logicalKey: 'x', reason: '제외' }], 'contract_required'),
    ).resolves.toMatchObject({
      contractPolicy: 'contract_required',
      basePublicReleaseId: '2026-06-workbook',
    })
  })

  it('같은 내용의 개정은 새로 만들지 않고, 다른 내용은 부모를 연결한 새 초안 개정으로 저장한다', async () => {
    // Arrange
    const created = await create()
    const append = (expectedRevisionId: string, changes: readonly ChangeInput[]) =>
      new AppendChangeSetRevision(deps()).execute(context(), {
        changeSetId: created.id,
        expectedRevisionId,
        changes,
      })

    // Act
    const same = await append(created.revision.id, [candidateInput(0), candidateInput(1)])
    const next = await append(created.revision.id, [candidateInput(0)])

    // Assert
    expect(same).toMatchObject({ unchanged: true, revision: { id: created.revision.id } })
    expect(next).toMatchObject({
      unchanged: false,
      status: 'draft',
      revision: { revisionNumber: 2, changeCount: 1 },
    })
    await expect(append(created.revision.id, [candidateInput(1)])).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    const parent = await database.client.query<{ expected_parent_id: string }>(
      'select expected_parent_id from catalog_change_set_revisions where id=$1',
      [next.revision.id],
    )
    expect(parent.rows[0]!.expected_parent_id).toBe(created.revision.id)
  })

  it('검증은 같은 내용의 새 불변 개정에 결과·영향·해시를 저장하고, 대표 영향이 불완전하면 경고한다', async () => {
    // Arrange
    const created = await create()

    // Act
    const validated = await validate(created.id, created.revision.id)

    // Assert
    expect(validated).toMatchObject({
      status: 'draft',
      revision: {
        revisionNumber: 2,
        contentHash: created.revision.contentHash,
        validation: {
          blockingCount: 0,
          warningCount: 3,
          impact: { complete: false },
          classification: {
            counts: { record: 0, A: 0, B: 2, C: 0, hold: 0 },
            automatic: false,
          },
        },
      },
    })
    expect(validated.revision.validation!.issues.map((issue) => issue.code)).toEqual([
      'NEW_PRICE_ITEM',
      'NEW_PRICE_ITEM',
      'IMPACT_INCOMPLETE',
    ])
    expect(compiler.requests[0]!.prices.map((price) => price.logicalKey)).toEqual([
      'native_api:gpt-5-4:input_token',
      'native_api:gpt-5-4:output_token',
    ])
    const stored = await database.client.query<{
      validation_hash: string
      expected_parent_id: string
    }>('select validation_hash, expected_parent_id from catalog_change_set_revisions where id=$1', [
      validated.revision.id,
    ])
    expect(stored.rows[0]).toEqual({
      validation_hash: validated.revision.validation!.validationHash,
      expected_parent_id: created.revision.id,
    })
    await expect(validate(created.id, created.revision.id)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
  })

  it('검증한 현재 개정만 검토를 요청할 수 있고, 차단 문제나 기반 버전 변경이 있으면 거부한다', async () => {
    // Arrange
    const created = await create()

    // Act and Assert
    await expect(submit(created.id, created.revision.id)).rejects.toMatchObject({
      code: 'VALIDATION_REQUIRED',
    })
    const validated = await validate(created.id, created.revision.id)
    const submitted = await submit(created.id, validated.revision.id)
    expect(submitted).toMatchObject({
      status: 'in_review',
      revision: { id: validated.revision.id },
    })
    await expect(submit(created.id, validated.revision.id)).rejects.toMatchObject({
      code: 'INVALID_CHANGE_SET_TRANSITION',
    })
    const audit = await database.client.query<{ action: string }>(
      "select action from audit_events where action like 'catalog.%' order by action",
    )
    expect(audit.rows.map((row) => row.action)).toEqual([
      'catalog.change_set_created',
      'catalog.submitted',
      'catalog.validated',
    ])
  })

  it('모델이 목록에 없으면 차단 문제로 제출을 막는다', async () => {
    // Arrange
    compiler.known = new Set()
    const created = await create()
    const validated = await validate(created.id, created.revision.id)

    // Act and Assert
    expect(validated.revision.validation!.blockingCount).toBe(2)
    expect(compiler.requests).toEqual([])
    await expect(submit(created.id, validated.revision.id)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
  })

  it('검증한 뒤 같은 범위의 현재 버전이 바뀌면 검증 결과를 오래된 결과로 보고 제출을 막는다', async () => {
    // Arrange
    const created = await create()
    const validated = await validate(created.id, created.revision.id)
    const revisionId = randomUUID()
    const evidence = candidates[0]!.evidence_id
    await database.client.query(
      `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
       values ($1,'public','public','price','other-price',1,'{"rate":"1","unitQuantity":"1","currency":"USD"}'::jsonb,$2,array[$3::uuid],$4)`,
      [revisionId, 'b'.repeat(64), evidence, USER_ID],
    )
    await database.client.query(
      'insert into reference_revision_evidence (revision_id,evidence_id,scope_key) values ($1,$2,$3)',
      [revisionId, evidence, 'public'],
    )
    const newer = await publishPublicRevision(database.client, revisionId, 'other-price')
    await database.client.query(
      "update catalog_release_heads set current_release_id=$1, generation=generation+1 where scope_key='public'",
      [newer],
    )

    // Act and Assert
    await expect(submit(created.id, validated.revision.id)).rejects.toMatchObject({
      code: 'VALIDATION_STALE',
    })
  })
})
