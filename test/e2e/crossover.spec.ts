import { openExample } from '../support/example-page'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { enterpriseUiArtifactPath } from '../support/enterprise-ui-runtime-paths'
import { expect, test, type Page } from '@playwright/test'

const verdict = (page: Page) => page.getByRole('region', { name: '비교 결과' })
const banner = (page: Page) => page.getByRole('note', { name: '처리량 출처' })

async function openCrossover(page: Page) {
  await openExample(page, '/')
  await page
    .getByRole('navigation', { name: '화면' })
    .getByRole('link', { name: '전환 지점' })
    .click()
  await expect(page.getByRole('heading', { name: '사용량별 전환 지점' })).toBeVisible()
  await expect(verdict(page)).toBeVisible()
}

test.describe('사용량별 전환 지점 화면', () => {
  test('GPU 처리량을 바꾸면 비교 결과 문장을 다시 계산한다', async ({ page }) => {
    await openCrossover(page)
    await expect(banner(page)).toHaveAttribute('data-tone', 'warning')
    await expect(verdict(page)).toContainText(
      '월 143B 토큰에서는 Open API · Balanced의 월 비용이 가장 낮다.',
    )
    await expect(verdict(page)).toContainText(
      'GPU당 월 처리량이 4.2B 토큰 이상이어야 한다. 현재 가정은 GPU당 월 2B 토큰(추정값)이다.',
    )

    await page.getByLabel('GPU당 월 처리량(B 토큰)').fill('10')

    await expect(verdict(page)).toContainText(
      '월 143B 토큰에서는 NeoCloud GPU · A100의 월 비용이 가장 낮다. 두 번째로 낮은 Open API · Balanced보다 월 $22.1K 낮다.',
    )
    await expect(verdict(page)).toContainText(
      '월 사용량이 71.9B 토큰에 이르면 NeoCloud GPU · A100의 월 비용이 Open API · Balanced 이하가 된다.',
    )
    await expect(verdict(page)).toContainText('현재 처리량 가정(GPU당 월 10B 토큰, 추정값)')
  })

  test('연차 버튼을 누르면 그 연차의 월 사용량으로 옮긴다', async ({ page }) => {
    await openCrossover(page)
    const presets = page.getByRole('group', { name: '연차 사용량' })
    await expect(presets.getByRole('button', { name: '3년차 143B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await presets.getByRole('button', { name: '1년차 9.51B' }).click()

    await expect(presets.getByRole('button', { name: '1년차 9.51B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      page.getByRole('list', { name: '월 9.51B 토큰 · Balanced 등급의 월 비용' }),
    ).toBeVisible()
    await expect(page.getByRole('slider', { name: '월 토큰 사용량' })).toHaveAttribute(
      'aria-valuetext',
      '9.51B 토큰',
    )
    await expect(page.getByTestId('usage-marker')).toHaveAttribute(
      'data-monthly-tokens',
      '9514560000',
    )
  })

  test('처리량 측정값을 가져와 곡선을 적용하면 출처를 표시하고 새로 고쳐도 유지한다', async ({
    page,
  }) => {
    await openCrossover(page)
    const csv = [
      '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
      'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
      'Llama 4 Scout,A100,50,abc,InferenceX,2026-09-01',
    ].join('\n')

    await page.getByLabel('측정값 CSV 파일').setInputFiles({
      name: 'bench.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    })
    const table = page.getByRole('table', { name: '가져온 측정값' })
    await expect(table).toContainText('4.93B 토큰')
    await expect(page.getByRole('list', { name: '가져오지 못한 행' })).toContainText(
      '3행 GPU당 처리량',
    )

    await page
      .getByRole('list', { name: '처리량 곡선' })
      .getByRole('button', { name: 'Llama 4 Scout · A100 · InferenceX 곡선 적용' })
      .click()

    await expect(banner(page)).toHaveAttribute('data-tone', 'info')
    await expect(banner(page)).toContainText(
      '출처 InferenceX · Llama 4 Scout · A100 · 측정일 2026-09-01',
    )
    await expect(verdict(page)).toContainText(
      '월 143B 토큰에서는 NeoCloud GPU · A100의 월 비용이 가장 낮다.',
    )

    await page.reload()

    await expect(banner(page)).toContainText('GPU당 월 처리량 4.93B 토큰은 측정값이다.')
  })

  test('잘못된 측정값 파일을 고친 뒤 같은 경로의 파일을 다시 고르면 파일을 다시 읽어 결과를 표시한다', async ({
    page,
  }) => {
    await openCrossover(page)
    const panel = page.getByRole('region', { name: '처리량 측정값 가져오기' })
    const input = panel.getByLabel('측정값 CSV 파일')
    // Windows 브라우저의 파일 읽기 제한을 넘지 않도록 긴 시험 제목 대신 고유한 짧은 경로를 사용합니다.
    const directory = enterpriseUiArtifactPath('output/playwright/crossover-inputs', 'inputs')
    await mkdir(directory, { recursive: true })
    const path = join(await mkdtemp(join(directory, 'crossover-')), 'bench.csv')
    await writeFile(path, ['모델,하드웨어', 'Llama 4 Scout,A100'].join('\n'), { flag: 'wx' })

    await input.setInputFiles(path)
    await expect(panel.getByRole('alert')).toContainText(
      '측정값 파일을 읽을 수 없다(INVALID_MEASUREMENT_FILE)',
    )

    // 브라우저는 같은 경로의 파일을 다시 고르면 선택이 바뀌지 않은 것으로 보고 change 이벤트를 보내지 않을 수 있다.
    await writeFile(
      path,
      [
        '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
        'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
      ].join('\n'),
    )
    await input.setInputFiles(path)

    await expect(panel.getByRole('table', { name: '가져온 측정값' })).toContainText('4.93B 토큰')
    await expect(panel.getByRole('alert')).toHaveCount(0)
  })

  test('월 비용의 근거 보기에서 GPU 수 산식과 원본 위치를 확인한다', async ({ page }) => {
    await openCrossover(page)

    await page.getByRole('button', { name: 'NeoCloud GPU · A100 월 비용 근거 보기' }).click()

    const dialog = page.getByRole('dialog', { name: 'NeoCloud GPU · A100 월 비용 근거' })
    await expect(dialog).toContainText('필요 GPU 수')
    await expect(dialog).toContainText('Infra TCO!AD49')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('원화로 표시하면 비교 결과를 원화로 표시하고, 운영 고정비 입력 칸은 USD 금액을 유지한다', async ({
    page,
  }) => {
    await openCrossover(page)
    await page.getByLabel('GPU당 월 처리량(B 토큰)').fill('10')
    await expect(verdict(page)).toContainText('월 $22.1K 낮다.')

    await page
      .getByRole('banner', { name: '시나리오 정보' })
      .getByRole('combobox', { name: '표시 통화' })
      .selectOption('KRW')

    await expect(verdict(page)).toContainText('월 ₩2990만 낮다.')
    await expect(page.getByLabel('운영 고정비(월, USD)')).toHaveValue('22500')
  })
})
