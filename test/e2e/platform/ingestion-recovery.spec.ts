import { test, expect, type Page } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const RESOLUTIONS = [
  [2560, 1440],
  [1920, 1080],
  [1536, 864],
  [1440, 900],
  [390, 844],
] as const

async function capture(page: Page, name: string): Promise<void> {
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-4-7')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of RESOLUTIONS) {
    await page.setViewportSize({ width, height })
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    await page.screenshot({
      path: resolve(directory, `${name}-${width}x${height}.png`),
      fullPage: true,
    })
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      ),
      `${name} ${width}`,
    ).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
}

/**
 * 자동 수집 출처의 상태·재개 화면이다(2C 4-7). 플랫폼 E2E 서버는 실제 커넥터를 사용하므로, 외부 출처를 호출하지 않도록
 * 실행 상태를 DB에 직접 준비한다. 재개는 해석기 버전이 바뀐 실행으로 요청해, 외부 호출 없이 I5의 거부 응답을 확인한다.
 */
test.setTimeout(300_000)
test('수집 성공과 후보 보류, 일부 완료와 재개 거부, 구조 변경 실패를 구분해 표시한다', async ({
  page,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const userId = stringField(
    record((await platformRequest(page, 'GET', '/api/me')).body).user,
    'id',
  )
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  try {
    await database.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
      [userId],
    )
    const source = async (connectorType: string, parserVersion: string) => {
      const id = randomUUID()
      await database.query(
        `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
         values ($1,'price','public',$2,$3,true,24)`,
        [id, connectorType, parserVersion],
      )
      return id
    }
    const run = async (
      sourceId: string,
      parserVersion: string,
      status: 'completed' | 'partial' | 'failed',
      pageCount: number,
      recordCount: number,
      lastErrorCode: string | null,
    ) => {
      const id = randomUUID()
      await database.query(
        `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,
           page_count,record_count,last_error_code,request_id,created_by,started_at,finished_at)
         values ($1,$2,'public','schedule',$3,$4,$5,$6,$7,$8,'e2e-ingestion',$9,now(),now())`,
        [
          id,
          sourceId,
          `e2e:${id}`,
          parserVersion,
          status,
          pageCount,
          recordCount,
          lastErrorCode,
          userId,
        ],
      )
      return id
    }

    const openRouter = await source('openrouter-models', 'openrouter-models/1')
    const completedRun = await run(openRouter, 'openrouter-models/1', 'completed', 1, 2, null)
    const bytes = Buffer.from('{"data":[]}')
    const evidenceId = randomUUID()
    await database.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,
         byte_length,content_type,observed_at,parser_version,safe_response_metadata)
       values ($1,$2,$3,'public','https://openrouter.ai/api/v1/models',0,$4,$5,$6,'application/json',now(),
         'openrouter-models/1','{"status":200}')`,
      [
        evidenceId,
        openRouter,
        completedRun,
        createHash('sha256').update(bytes).digest('hex'),
        bytes,
        bytes.byteLength,
      ],
    )
    for (const [dimension, issues] of [
      ['input_token', []],
      [
        'output_token',
        [{ code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' }],
      ],
    ] as const) {
      await database.query(
        `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,
           payload,issues,row_location)
         values ($1,$2,$3,$4,'public','price',$5,$6,$7,$8,$9)`,
        [
          randomUUID(),
          openRouter,
          completedRun,
          evidenceId,
          `aggregator:e2e-model:${dimension}`,
          createHash('sha256').update(dimension).digest('hex'),
          JSON.stringify({
            rate: '0.000002',
            currency: 'USD',
            unitQuantity: '1',
            dimension,
          }),
          JSON.stringify(issues),
          `data[0].pricing.${dimension}`,
        ],
      )
    }
    const azure = await source('azure-retail-prices', 'azure-retail-prices/1')
    // 실행의 해석기 버전이 출처와 다르므로, 재개(I5)는 외부 호출 없이 거부한다.
    await run(azure, 'azure-retail-prices/0', 'partial', 4, 400, 'TIME_BUDGET_EXCEEDED')
    const anthropic = await source('anthropic-pricing-page', 'anthropic-pricing-md/1')
    await run(anthropic, 'anthropic-pricing-md/1', 'failed', 0, 0, 'SOURCE_STRUCTURE_CHANGED')

    await page.goto('/settings/data')
    await expect(page.getByRole('heading', { name: '가격 관리' })).toBeVisible()
    await page.getByRole('tab', { name: '출처·수집' }).click()
    const table = page.getByRole('table', { name: '출처와 수집 실행' })
    const row = (name: string) => table.getByRole('row').filter({ hasText: name })

    await expect(row('OpenRouter 모델 가격')).toContainText('수집 완료, 보류 후보 1개')
    await expect(row('Azure 소매 가격')).toContainText(
      '4페이지까지 저장, 실행 시간 한도에 도달했다',
    )
    await expect(row('Anthropic 가격 문서')).toContainText(
      '출처 구조가 바뀌었다. 해석기를 확인해야 한다',
    )
    await expect(row('Anthropic 가격 문서').getByRole('button', { name: '재개' })).toHaveCount(0)
    await expect(row('파일 입력').first().getByRole('button', { name: '수집 실행' })).toHaveCount(0)
    await capture(page, 'ingestion-sources')

    await row('Azure 소매 가격').getByRole('button', { name: '재개' }).click()
    // Next.js의 경로 안내 영역도 alert 역할이므로, 문구로 화면의 오류를 찾는다.
    await expect(page.getByRole('alert').filter({ hasText: '재개할 수 없다' })).toBeVisible()

    await row('OpenRouter 모델 가격').getByRole('button', { name: '후보 보기' }).click()
    await expect(page.getByRole('heading', { name: /가격 후보 2개/ })).toContainText(
      '완료, 1페이지, 보류 1개',
    )
    const candidates = page.getByRole('table', { name: '가격 후보' })
    const held = candidates.getByRole('row').filter({ hasText: 'output_token' })
    await expect(held).toContainText('원문의 가격 단위가 바뀌었다')
    await expect(held.getByRole('checkbox')).toBeDisabled()
    await capture(page, 'ingestion-candidates')
  } finally {
    await database.end()
  }
})
