import { test, expect } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { canonicalJson } from '../../../src/application/mappers/canonical-json'
import {
  platformRequest,
  record,
  signIn,
  stringField,
  firstOrganizationId,
} from './platform-test-helpers'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { priceRevisionInput } from '../../support/price-revision'
import { priceChangeValueOf } from '@/domain/platform/publication/price-changes'
import type { ResultDocumentDto } from '@/application/dtos/result-document'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
test.setTimeout(300_000)
test('새 모델 등록·가격·성능 발행부터 과거안 비교·저장·고정 보고·승인·실적까지 연결한다', async ({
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
    const project = await platformRequest(page, 'POST', '/api/projects', {
      organizationId: await firstOrganizationId(page),
      name: '신규 모델 전체 검토',
      defaultCurrency: 'USD',
    })
    expect(project.status).toBe(201)
    const projectId = stringField(project.body, 'id')
    const old = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: '신모델 발행 전 검토',
      input: PARITY_SCENARIOS[0]![1],
    })
    expect(old.status).toBe(201)
    const oldRevisionId = stringField(record(old.body).revision, 'id'),
      oldRunId = stringField(record(old.body).run, 'id')
    const oldReport = (await platformRequest(page, 'GET', `/api/calculations/${oldRunId}/report`))
      .body
    const draftPage = await page.context().newPage()
    await draftPage.goto('/workloads')
    await draftPage
      .getByRole('combobox', { name: '견적 방식', exact: true })
      .selectOption('enterprise')
    await draftPage
      .getByRole('combobox', { name: '단가 조건', exact: true })
      .selectOption('on_demand')
    await draftPage.getByRole('button', { name: '표 보기', exact: true }).click()
    for (const field of await draftPage.getByRole('textbox', { name: /년차 직원 수/ }).all())
      await field.fill('100')
    for (const field of await draftPage.getByRole('textbox', { name: /참여율\(%\)/ }).all())
      await field.fill('50')
    for (const button of await draftPage.getByRole('button', { name: /참고값 적용$/ }).all())
      await button.click()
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
    const modelRunId = await seedRun(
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
    const changeSetId = page.url().split('/').at(-1)!
    const created = record(
      (await platformRequest(page, 'GET', `/api/catalog/change-sets/${changeSetId}`)).body,
    )
    const modelCandidateId = (
      await database.query<{ id: string }>(
        "select id from staged_records where run_id=$1 and kind='model'",
        [modelRunId],
      )
    ).rows[0]!.id
    const priceSourceId = randomUUID()
    await database.query(
      "insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours) values ($1,'price','public','manual_upload','price-file/1',true,24)",
      [priceSourceId],
    )
    const imported = await platformRequest(page, 'POST', '/api/ingestion/imports', {
      sourceId: priceSourceId,
      format: 'csv',
      fileName: 'decision-prices.csv',
      content:
        'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref\nOpenAI,native_api,gpt-5-4,input_token,1000000,1,USD,2026-09-28,https://example.com/p\nOpenAI,native_api,gpt-5-4,output_token,1000000,4,USD,2026-09-28,https://example.com/p\n',
    })
    expect(imported.status).toBe(201)
    const candidates = record(
      (
        await platformRequest(
          page,
          'GET',
          `/api/ingestion/runs/${stringField(imported.body, 'runId')}`,
        )
      ).body,
    ).candidates as { id: string; payload: { dimension: 'input_token' | 'output_token' } }[]
    const optionId = modelId + '-api'
    const revised = await platformRequest(
      page,
      'POST',
      `/api/catalog/change-sets/${changeSetId}/revisions`,
      {
        expectedRevisionId: stringField(created.revision, 'id'),
        changes: [
          {
            kind: 'upsert_model',
            candidateId: modelCandidateId,
            model: {
              id: modelId,
              name: providerModelId,
              company: '시험 제작사',
              qualityTier: 'balanced',
              weights: 'closed',
              releasedAt: null,
              sourceRef: 'https://epoch.ai/data/benchmark_data.zip',
            },
            providerMappings: [
              { candidateId: modelCandidateId, providerModelId, channel: 'epoch', region: null },
            ],
            reason: '시험 모델의 요구 등급과 원문 정체성을 확인했다',
          },
          {
            kind: 'upsert_api_option',
            candidateId: candidates[0]!.id,
            option: {
              id: optionId,
              name: providerModelId + ' API',
              modelId,
              provider: 'Fixture',
              channel: 'native_api',
              region: null,
            },
            reason: '원문 가격에 대응하는 시험 공급 대안을 확인했다',
          },
          ...candidates.map((candidate) => {
            const { evidenceIds, ...override } = priceChangeValueOf(
              priceRevisionInput({
                modelId,
                optionId,
                provider: 'Fixture',
                dimension: candidate.payload.dimension,
                unitQuantity: '1000000',
                rate: candidate.payload.dimension === 'input_token' ? '1' : '4',
              }),
            )
            void evidenceIds
            return {
              kind: 'candidate',
              candidateId: candidate.id,
              override,
              reason: '신규 모델 입력·출력 단가의 원문 대응을 확인했다',
            }
          }),
        ],
      },
    )
    expect(revised.status, JSON.stringify(revised.body)).toBe(201)
    await page.reload()
    await page.getByRole('button', { name: '검증 실행' }).click()
    await expect(page.getByText('검증을 완료했다.')).toBeVisible()
    await expect(page.getByRole('button', { name: '검토 요청', exact: true })).toBeEnabled()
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
    const workloadId = PARITY_SCENARIOS[0]![1].workloads.find(
      (row) => row.requiredTier !== 'flagship',
    )!.workloadId
    const mp = JSON.stringify({
      settings: {
        snapshotId,
        metric: 'gpqa_diamond',
        workloadId,
        explorationReleaseId: head.current_release_id,
      },
      view: 'table',
    })
    await page.goto(`/models?rev=${oldRevisionId}&mp=${encodeURIComponent(mp)}`)
    const modelRow = page
      .getByRole('table', { name: '모델별 성능과 비용' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: providerModelId }) })
    await expect(modelRow).toBeVisible()
    await modelRow.getByRole('button', { name: /Fixture · native_api 적용/ }).click()
    const confirmation = page.getByRole('alertdialog', { name: '새 기준자료로 비교안 만들기' })
    await expect(confirmation).toBeVisible()
    const forkResponse = page.waitForResponse(
      (response) => response.url().endsWith('/fork') && response.request().method() === 'POST',
    )
    await confirmation.getByRole('button', { name: '비교안 만들기', exact: true }).click()
    const fork = record(await (await forkResponse).json())
    const runId = stringField(fork.run, 'id'),
      revisionId = stringField(fork.revision, 'id')
    expect(record(record(fork.revision).input).releaseId).toBe(head.current_release_id)
    expect(
      (await platformRequest(page, 'GET', `/api/calculations/${oldRunId}/report`)).body,
    ).toEqual(oldReport)
    await page.reload()
    expect(new URL(page.url()).searchParams.get('rev')).toBe(revisionId)
    await page.goto(`/calculations/${runId}/report`)
    await expect(page.getByRole('heading', { name: '임원 요약', exact: true })).toBeVisible()
    const stored = record(
      (await platformRequest(page, 'GET', `/api/calculations/${runId}/report`)).body,
    ).resultDocument as ResultDocumentDto
    expect(stored.version).toBe(2)
    if (stored.version !== 2) throw new Error('신규 모델의 결과 형식이 다르다')
    expect(stored.decisionEvidence.apiOptions[0]?.modelId).toBe(modelId)
    expect(
      (await platformRequest(page, 'GET', `/api/calculations/${runId}/export?format=json`)).body,
    ).toEqual(stored)
    await page.getByRole('button', { name: '이 실행으로 예산 승인', exact: true }).click()
    const approval = page.getByRole('dialog', { name: '승인 예산으로 승인' })
    await expect(approval).toContainText(runId)
    await approval
      .getByRole('textbox', { name: '사유' })
      .fill('신규 모델 비교안의 고정 실행을 검토했다')
    const approvedResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${projectId}/budget-baselines`) &&
        response.request().method() === 'POST',
    )
    await approval.getByRole('button', { name: '승인하기', exact: true }).click()
    const baseline = record(record(await (await approvedResponse).json()).baseline)
    expect(record(baseline.snapshot).cumulative).toBe(stored.selected.cumulative.amount)
    await page.getByRole('link', { name: '이 예산의 실적 확인', exact: true }).click()
    await expect(page.getByRole('combobox', { name: '승인 예산', exact: true })).toHaveValue(
      stringField(baseline, 'id'),
    )
    const encoded = Buffer.from(
      JSON.stringify({ version: 1, scenario: PARITY_SCENARIOS[0]![1] }),
    ).toString('base64url')
    await page.goto(`/models?s=${encoded}&mp=${encodeURIComponent(mp)}`)
    await page
      .getByRole('table', { name: '모델별 성능과 비용' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: providerModelId }) })
      .getByRole('button', { name: /Fixture · native_api 적용/ })
      .click()
    await page
      .getByRole('alertdialog', { name: '새 기준자료로 비교안 만들기' })
      .getByRole('button', { name: '비교안 만들기', exact: true })
      .click()
    await expect
      .poll(
        () =>
          JSON.parse(
            Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
          ).scenario.releaseId,
      )
      .toBe(head.current_release_id)
    expect(new URL(page.url()).searchParams.has('rev')).toBe(false)
    const local = JSON.parse(
      Buffer.from(new URL(page.url()).searchParams.get('s')!, 'base64url').toString(),
    ).scenario
    expect(local.baselineSelection).toEqual(PARITY_SCENARIOS[0]![1].baselineSelection)
    expect(local.apiOptions[0].modelId).toBe(modelId)
    await draftPage.getByRole('link', { name: '조건으로 후보 비교', exact: true }).click()
    const draftRow = draftPage
      .getByRole('table', { name: '모델별 성능과 비용' })
      .getByRole('row')
      .filter({ has: draftPage.getByRole('rowheader', { name: providerModelId }) })
    await draftRow.getByRole('button', { name: /Fixture · native_api 적용/ }).click()
    await draftPage
      .getByRole('alertdialog', { name: '새 기준자료로 비교안 만들기' })
      .getByRole('button', { name: '비교안 만들기', exact: true })
      .click()
    await expect(draftPage.getByText(new RegExp('^현재 선택: ' + providerModelId))).toBeVisible()
    expect(new URL(draftPage.url()).searchParams.has('s')).toBe(false)
    expect(new URL(draftPage.url()).searchParams.has('rev')).toBe(false)
    await draftPage.getByRole('link', { name: '업무·조건', exact: true }).click()
    await expect(draftPage.getByRole('textbox', { name: /년차 직원 수/ }).first()).toHaveValue(
      '100',
    )
    await expect(draftPage.getByText(/기준 조합: 미설정/)).toBeVisible()
    expect(
      await draftPage
        .getByRole('combobox', { name: /기준자료 대안 선택$/ })
        .locator('option:checked')
        .textContent(),
    ).toContain(modelId)
    await draftPage.close()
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
