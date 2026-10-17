import { test, expect, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const PRICE_CSV = [
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref',
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.50,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,0,USD,,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,per_image,1,1,USD,2026-09-01,https://example.com/p',
].join('\n')

test.setTimeout(300_000)
test('가격 관리 목록·후보·변경 세트 상세를 해상도 5개에서 확인한다', async ({ page }) => {
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-2-8')
  await mkdir(directory, { recursive: true })
  const capture = async (target: Page, name: string) => {
    for (const [width, height] of [
      [2560, 1440],
      [1920, 1080],
      [1536, 864],
      [1440, 900],
      [390, 844],
    ]) {
      await target.setViewportSize({ width: width!, height: height! })
      // 마지막 클릭 위치의 호버 스타일이 캡처에 남지 않도록, 포인터를 화면 밖으로 옮긴다.
      await target.mouse.move(0, 0)
      await target.evaluate(async () => {
        await document.fonts.ready
      })
      await target.screenshot({
        path: resolve(directory, `${name}-${width}x${height}.png`),
        fullPage: true,
      })
      expect(
        await target.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
        name,
      ).toBeLessThanOrEqual(0)
    }
  }

  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const userId = stringField(
    record((await platformRequest(page, 'GET', '/api/me')).body).user,
    'id',
  )
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  try {
    // 가격 게시 역할과 파일 입력 출처는 운영자가 설정하는 값이므로, 시험 DB에 직접 준비한다.
    await database.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
      [userId],
    )
    await database.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [randomUUID()],
    )

    await page.goto('/settings/data')
    await expect(page.getByRole('heading', { name: '가격 관리' })).toBeVisible()
    await expect(page.getByRole('link', { name: '가격 관리' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await capture(page, 'data-change-sets-empty')

    await page.getByRole('tab', { name: '변경 후보' }).click()
    await page.getByLabel('가격 파일(CSV 또는 JSON, 2MiB·5,000행 이하)').setInputFiles({
      name: `prices-${randomUUID()}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(`${PRICE_CSV}\n`),
    })
    await page.getByRole('button', { name: '파일 입력' }).click()
    const candidates = page.getByRole('table', { name: '가격 후보' })
    await expect(candidates).toBeVisible()
    await expect(
      candidates.getByText('USD 0(무료 여부 미확인) / 1,000,000 출력 토큰'),
    ).toBeVisible()
    await capture(page, 'data-candidates')

    await page.getByRole('tab', { name: '출처·수집' }).click()
    await expect(page.getByRole('table', { name: '출처와 수집 실행' })).toBeVisible()
    await capture(page, 'data-sources')
    await page.getByRole('tab', { name: '버전' }).click()
    await expect(page.getByRole('table', { name: '발행한 가격 버전' })).toBeVisible()
    await capture(page, 'data-versions')

    // 탭을 바꿔도 입력한 실행의 후보와 선택은 유지된다.
    await page.getByRole('tab', { name: '변경 후보' }).click()
    await page.getByRole('textbox', { name: '변경 세트 메모(선택)' }).fill('9월 공식 가격 확인')
    await page.getByRole('button', { name: /선택한 후보 2개로 변경 세트 만들기/ }).click()
    await page.waitForURL(/\/settings\/data\/change-sets\//)
    await expect(page.getByRole('heading', { name: '가격 변경 세트' })).toBeVisible()
    await expect(page.getByRole('link', { name: '가격 관리', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await capture(page, 'change-set-draft')

    await page.getByRole('button', { name: '검증 실행' }).click()
    await expect(page.getByText('검증을 완료했다.')).toBeVisible()
    await expect(page.getByRole('table', { name: '대표 시나리오 영향' })).toBeVisible()
    await capture(page, 'change-set-validated')
  } finally {
    await database.query(
      "delete from platform_roles where user_id=$1 and role='price_publisher' and source='environment'",
      [userId],
    )
    await database.end()
  }
})
