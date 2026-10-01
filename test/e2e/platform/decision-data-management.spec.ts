import { test, expect } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { canonicalJson } from '../../../src/application/mappers/canonical-json'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
test.setTimeout(300_000)
test('새 모델 등록과 성능 검토·발행·현재 조회를 연결하고 가격 포인터를 보존한다', async ({
  page,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const userId = stringField(
    record((await platformRequest(page, 'GET', '/api/me')).body).user,
    'id',
  )
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  const sourceId = randomUUID(),
    modelId = 'workflow-' + randomUUID(),
    providerModelId = '의사결정 시험 모델 ' + randomUUID()
  const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
  try {
    await database.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
      [userId],
    )
    await database.query(
      "insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours) values ($1,'model_performance','public','epoch-model-performance','epoch-model-performance/1',false,24)",
      [sourceId],
    )
    const seedRun = async (
      kind: 'model' | 'model_performance',
      payload: Record<string, unknown>,
      releaseId: string | null,
    ) => {
      const runId = randomUUID(),
        evidenceId = randomUUID(),
        candidateId = randomUUID()
      await database.query(
        `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by,model_mapping_release_id)
        values ($1::uuid,$2,'public','manual',$1::text,'epoch-model-performance/1','completed',1,1,now(),'workflow-e2e',$3,$4)`,
        [runId, sourceId, userId, releaseId],
      )
      await database.query(
        `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
        values ($1,$2,$3,'public','https://epoch.ai/data/benchmark_data.zip',0,$4,$5,2,'application/json',now(),'epoch-model-performance/1')`,
        [
          evidenceId,
          sourceId,
          runId,
          createHash('sha256').update('{}').digest('hex'),
          Buffer.from('{}'),
        ],
      )
      await database.query(
        `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
        values ($1,$2,$3,$4,'public',$5,$6,$7,$8::jsonb,'[]'::jsonb,'fixture:1')`,
        [
          candidateId,
          sourceId,
          runId,
          evidenceId,
          kind,
          kind + ':' + modelId,
          hash({ payload, issues: [] }),
          JSON.stringify(payload),
        ],
      )
      return runId
    }
    await seedRun(
      'model',
      {
        name: providerModelId,
        company: '시험 제작사',
        weights: null,
        qualityTier: null,
        providerModelId,
        channel: 'epoch',
        region: null,
        sourceRef: 'https://epoch.ai/data/benchmark_data.zip',
        releasedAt: null,
        modelId: null,
      },
      null,
    )
    const openCandidates = async () => {
      await page.goto('/settings/data')
      await page.getByRole('tab', { name: '출처·수집' }).click()
      const row = page
        .getByRole('row')
        .filter({ hasText: 'Epoch 모델 성능' })
        .filter({ has: page.getByRole('button', { name: '후보 보기' }) })
        .last()
      await row.getByRole('button', { name: '후보 보기' }).click()
      await expect(page.getByRole('tab', { name: '변경 후보' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    }
    await openCandidates()
    await page.getByRole('button', { name: '모델 등록 검토' }).click()
    await page.getByLabel('등록 모델 ID').fill(modelId)
    await page
      .getByLabel('검토 사유', { exact: true })
      .fill('원문 모델 이름과 제공 경로를 확인했다')
    await page.getByRole('button', { name: '모델 등록 변경 세트 만들기' }).click()
    await page.waitForURL(/\/settings\/data\/change-sets\//)
    await page.getByRole('button', { name: '검증 실행' }).click()
    await expect(page.getByText('검증을 완료했다.')).toBeVisible()
    await page.getByRole('button', { name: '검토 요청', exact: true }).click()
    await page.getByRole('button', { name: '승인', exact: true }).click()
    for (const checkbox of await page.getByRole('dialog').getByRole('checkbox').all())
      await checkbox.check()
    await page.getByRole('button', { name: '승인하기', exact: true }).click()
    await page.getByRole('button', { name: '발행', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '발행', exact: true }).click()
    await expect(page.getByText(/새 가격 버전 .*을 발행했다/)).toBeVisible()
    const head = (
      await database.query<{ current_release_id: string; generation: number }>(
        "select current_release_id,generation from catalog_release_heads where scope_key='public'",
      )
    ).rows[0]!
    const identity = (
      await database.query<{ id: string; alias_id: string }>(
        `select r.id,a.id as alias_id from reference_revisions r join model_aliases a on a.model_revision_id=r.id where r.payload->>'id'=$1 and a.source_id=$2`,
        [modelId, sourceId],
      )
    ).rows[0]!
    await seedRun(
      'model_performance',
      {
        name: providerModelId,
        sourceModel: providerModelId,
        sourceKey: 'epoch',
        organization: '시험 제작사',
        accessibility: 'Unknown',
        releaseDate: null,
        providerModelId,
        channel: 'epoch',
        region: null,
        modelId,
        modelRevisionId: identity.id,
        modelAliasId: identity.alias_id,
        modelMappingReleaseId: head.current_release_id,
        sourceId,
        scope: { kind: 'public' },
        parserVersion: 'epoch-model-performance/1',
        rawHash: createHash('sha256').update('{}').digest('hex'),
        scores: [{ metric: 'gpqa_diamond', value: '0.8', conditions: {} }],
      },
      head.current_release_id,
    )
    await openCandidates()
    await page.getByRole('button', { name: '성능 후보 검증' }).click()
    await expect(page.getByText(/검증한 자료:/)).toBeVisible()
    const publish = page.getByRole('button', { name: '검토한 성능 발행' })
    await expect(publish).toBeDisabled()
    await page.getByLabel('고정 모델·지표·평가 조건과 제외 사유를 검토했다').check()
    await publish.click()
    await expect(page.getByRole('status').filter({ hasText: '성능을 발행했다' })).toBeVisible()
    const current = record(
      (await platformRequest(page, 'GET', '/api/model-performance/current')).body,
    )
    const heads = current.heads as Record<string, unknown>[]
    const snapshotId = stringField(
      heads.find((row) => row.sourceId === sourceId),
      'snapshotId',
    )
    expect(
      await platformRequest(page, 'GET', '/api/model-performance/snapshots/' + snapshotId),
    ).toMatchObject({
      status: 200,
      body: {
        snapshotId,
        models: [
          {
            subject: { catalogModelId: modelId },
            scores: [{ metric: 'gpqa_diamond', value: '0.8' }],
          },
        ],
      },
    })
    expect(
      (
        await database.query(
          "select current_release_id,generation from catalog_release_heads where scope_key='public'",
        )
      ).rows[0],
    ).toEqual(head)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
  } finally {
    await database.query(
      "delete from platform_roles where user_id=$1 and role='price_publisher' and source='environment'",
      [userId],
    )
    await database.end()
  }
})
