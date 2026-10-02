import { openExample } from '../support/example-page'
import { expect, test, type Page } from '@playwright/test'

const cell = (page: Page, label: string) =>
  page.getByRole('button', {
    name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`),
  })

async function openMix(page: Page) {
  await openExample(page, '/mix')
  await expect(page.getByRole('table', { name: '업무별 배포 방식 조합' })).toBeVisible()
}

test.describe('업무별 배포 방식 조합 화면', () => {
  test('기본 조합의 누적 합계와 기준안 대비 차이를 표시한다', async ({ page }) => {
    await openMix(page)

    await expect(page.getByTestId('selected-total')).toHaveText('$1.74M')
    await expect(page.getByTestId('baseline-delta')).toContainText('기준안보다 87.4% 낮음')
    await expect(cell(page, '리서치·의사결정 · NeoCloud GPU · A100')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('견적 방식을 업무 단위 견적으로 바꾸면 세부 업무 8개를 업무별 사용자 수로 1년 동안 계산한다', async ({
    page,
  }) => {
    await openMix(page)
    const method = page.getByRole('combobox', { name: '견적 방식' })

    await method.selectOption({ label: '업무 단위 견적' })

    await expect(page.getByRole('columnheader', { name: '사용자 수(명)' })).toBeVisible()
    await expect(page.getByLabel('뉴스레터 초안 연간 사용자 수', { exact: true })).toHaveValue(
      '20000',
    )
    await expect(page.getByLabel('에이전트 코딩(SWE-bench 수준) 연간 사용자 수')).toHaveValue(
      '5000',
    )
    // Open API 연간 합계 $14,545,027.2, Closed API 기준안 $45,953,952(워크북 Cost Analysis 시트)
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')
    await expect(page.getByTestId('baseline-delta')).toContainText('기준안보다 68.3% 낮음')
    await page.reload()
    await expect(method).toHaveValue('tasks')
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')
  })

  test('좌석형 대안을 선택해도 모든 조건을 확인한 다른 업무의 칸을 우위 아님으로 숨기지 않는다', async ({
    page,
  }) => {
    await openMix(page)
    await page
      .getByRole('combobox', { name: '견적 방식' })
      .selectOption({ label: '업무 단위 견적' })
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')

    // 좌석형 칸은 Open API · Flagship보다 비싸 우위를 잃으므로, 숨긴 대안을 표시한 뒤 선택한다. 뉴스레터 초안의
    // 사용자 20,000명이 직원 수와 같으므로, 다른 업무에 같은 좌석형 대안을 추가해도 좌석 비용은 늘지 않는다.
    const dominantOnly = page.getByRole('checkbox', { name: '우위 대안만 표시' })
    await dominantOnly.uncheck()
    await cell(page, '뉴스레터 초안 · Claude Team Standard').click()
    await dominantOnly.check()

    await expect(cell(page, '뉴스레터 초안 · Claude Team Standard')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(cell(page, '뉴스레터 초안 · Claude Team Standard')).toContainText(
      '사용량 한도 초과분 제외',
    )
    await expect(cell(page, '이메일 초안(외부 발송) · Open API · Balanced')).toBeVisible()
    await expect(page.getByText('더 나은 대안: Claude Team Standard')).toHaveCount(0)
  })

  test('업무 단위 견적에서 직원 수를 업무 사용자 수보다 작게 입력하면 사용자 수 입력에 오류를 표시한다', async ({
    page,
  }) => {
    await openMix(page)
    await page
      .getByRole('combobox', { name: '견적 방식' })
      .selectOption({ label: '업무 단위 견적' })
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')

    await page.getByLabel('연간 직원 수').fill('10000')

    const newsletter = page.getByLabel('뉴스레터 초안 연간 사용자 수', { exact: true })
    await expect(newsletter).toHaveAttribute('aria-invalid', 'true')
    await expect(newsletter).toHaveAccessibleDescription('직원 수 이하로 입력한다')
    await expect(
      page.getByLabel('에이전트 코딩(SWE-bench 수준) 연간 사용자 수', { exact: true }),
    ).toHaveAttribute('aria-invalid', 'false')
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')
  })

  test('입력 오류가 있는 시나리오를 새로 고치면 오류 항목을 알리고, 기본 시나리오로 다시 시작할 수 있다', async ({
    page,
  }) => {
    await openMix(page)
    await page
      .getByRole('combobox', { name: '견적 방식' })
      .selectOption({ label: '업무 단위 견적' })
    await expect(page.getByTestId('selected-total')).toHaveText('$14.5M')
    await page.getByLabel('연간 직원 수').fill('10000')
    await expect(page.getByLabel('뉴스레터 초안 연간 사용자 수', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    await page.reload()

    const alert = page.getByRole('alert').filter({ hasText: 'INVALID_SCENARIO' })
    await expect(alert.getByRole('listitem').first()).toContainText(
      '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
    )
    await alert.getByRole('button', { name: '기본 시나리오로 시작' }).click()

    await expect(page.getByRole('table', { name: '업무별 배포 방식 조합' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: 'INVALID_SCENARIO' })).toHaveCount(0)
  })

  test('업무의 배포 방식을 바꾸면 합계를 다시 계산하고 새로 고쳐도 선택을 유지한다', async ({
    page,
  }) => {
    await openMix(page)
    const before = await page.getByTestId('selected-total').textContent()

    await cell(page, '리서치·의사결정 · Open API · Balanced').click()

    await expect(cell(page, '리서치·의사결정 · Open API · Balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByTestId('selected-total')).not.toHaveText(before ?? '')
    await page.reload()
    await expect(cell(page, '리서치·의사결정 · Open API · Balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('응답 속도 목표를 입력하면 응답 속도를 확인하지 못한 칸에 확인 필요를 표시한다', async ({
    page,
  }) => {
    await openMix(page)

    await page.getByLabel('생산성·운영 응답 출력 토큰', { exact: true }).fill('500')
    await page.getByLabel('생산성·운영 응답 완료 시간(초)', { exact: true }).fill('10')

    await expect(
      page.getByLabel('생산성·운영 응답 완료 시간(초)', { exact: true }),
    ).toHaveAccessibleDescription('응답 속도 50 토큰/초')
    await expect(cell(page, '생산성·운영 · Open API · Basic')).toContainText('응답 속도 확인 필요')
    await page.reload()
    await expect(cell(page, '생산성·운영 · Open API · Basic')).toContainText('응답 속도 확인 필요')
  })

  test('처리량 곡선의 최대 응답 속도가 목표보다 느린 GPU 칸은 사유를 표시하고 선택할 수 없으며, 응답 속도 자료가 없는 API 칸은 확인 필요로 표시한다', async ({
    page,
  }) => {
    // 전환 지점 화면에서 NeoCloud GPU · A100에 최대 응답 속도 50 토큰/초의 처리량 곡선을 적용한다.
    await openExample(page, '/crossover')
    await expect(page.getByRole('region', { name: '비교 결과' })).toBeVisible()
    const csv = [
      '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
      'Llama 4 Scout,A100,20,4000,InferenceX,2026-09-01',
      'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
    ].join('\n')
    await page.getByLabel('측정값 CSV 파일').setInputFiles({
      name: 'bench.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    })
    await page
      .getByRole('list', { name: '처리량 곡선' })
      .getByRole('button', { name: 'Llama 4 Scout · A100 · InferenceX 곡선 적용' })
      .click()
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '업무별 조합' })
      .click()
    await expect(page.getByRole('table', { name: '업무별 배포 방식 조합' })).toBeVisible()

    // 응답 1건에 출력 1,000토큰을 10초 안에 완료하려면 사용자당 초당 100토큰이 필요하다.
    await page.getByLabel('생산성·운영 응답 출력 토큰', { exact: true }).fill('1000')
    await page.getByLabel('생산성·운영 응답 완료 시간(초)', { exact: true }).fill('10')

    const gpu = cell(page, '생산성·운영 · NeoCloud GPU · A100')
    await expect(gpu).toBeDisabled()
    await expect(gpu).toContainText('응답 속도 부족(최대 50 토큰/초)')
    await expect(cell(page, '생산성·운영 · Open API · Basic')).toContainText('응답 속도 확인 필요')
  })

  test('조건을 충족하지 않는 칸은 사유를 표시하고 선택할 수 없다', async ({ page }) => {
    await openMix(page)

    const blocked = cell(page, '에이전트 자동화 · NeoCloud GPU · A100')
    await expect(blocked).toBeDisabled()
    await expect(blocked).toContainText('모델 등급 부족(Balanced)')
  })

  test('근거 보기에서 산식, 입력값, 원본 셀 위치를 확인한다', async ({ page }) => {
    await openMix(page)

    await page
      .getByRole('button', { name: '생산성·운영 · Open API · Basic 금액 근거 보기' })
      .click()

    const dialog = page.getByRole('dialog', { name: '생산성·운영 · Open API · Basic 금액 근거' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: '업무 토큰 수요' }).first()).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'API 토큰 비용' }).first()).toBeVisible()
    await expect(dialog).toContainText('Tokenomics Summary!C6')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('수요 가정을 바꾸면 합계를 다시 계산하고 기준값으로 되돌릴 수 있다', async ({ page }) => {
    await openMix(page)
    const before = (await page.getByTestId('selected-total').textContent()) ?? ''
    const requests = page.getByLabel('리서치·의사결정 1인당 일 요청 수', { exact: true })

    await requests.fill('8')

    await expect(requests).toHaveAttribute('data-user-input', 'true')
    await expect(page.getByTestId('selected-total')).not.toHaveText(before)
    await page
      .getByRole('button', { name: '리서치·의사결정 1인당 일 요청 수 기준값으로 되돌리기' })
      .click()
    await expect(requests).toHaveValue('4')
    await expect(page.getByTestId('selected-total')).toHaveText(before)
  })

  test('열 머리글에서 대안의 운영 준비 조건과 원본 위치를 확인한다', async ({ page }) => {
    await openMix(page)

    await page.getByRole('button', { name: 'NeoCloud GPU · A100 운영 준비 조건 보기' }).click()

    const dialog = page.getByRole('dialog', { name: 'NeoCloud GPU · A100 운영 준비 조건' })
    const commitment = dialog.getByRole('row', { name: /^약정 기간/ })
    await expect(commitment).toContainText('12개월')
    await expect(commitment).toContainText('Infra TCO!AA51')
    await expect(dialog.getByRole('row', { name: /^필요 인력/ })).toContainText('미확인')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('우위 대안만 표시를 끄면 숨긴 대안 열을 다시 표시한다', async ({ page }) => {
    await openMix(page)
    const onPremise = page.getByRole('columnheader', { name: /On-premise GPU/ })
    const teamStandard = page.getByRole('columnheader', { name: /Claude Team Standard/ })
    await expect(page.getByText('우위를 잃은 대안 4개를 숨겼다')).toBeVisible()
    await expect(onPremise).toHaveCount(0)
    await expect(teamStandard).toHaveCount(0)

    await page.getByRole('checkbox', { name: '우위 대안만 표시' }).uncheck()

    await expect(onPremise).toHaveCount(1)
    await expect(teamStandard).toContainText('좌석형 구독 · 연 결제')
  })

  test('좌석형 대안은 자동 실행 업무에 선택할 수 없고, 연 결제 단가가 없으면 미산정으로 표시한다', async ({
    page,
  }) => {
    await openMix(page)
    await page.getByRole('checkbox', { name: '우위 대안만 표시' }).uncheck()

    await expect(
      page.getByRole('button', { name: /^에이전트 자동화 · Claude Team Standard:/ }),
    ).toBeDisabled()
    await expect(page.getByRole('button', { name: /^생산성·운영 · Grok Business:/ })).toContainText(
      '단가 없음: 좌석당 월 단가',
    )
  })

  test('참여율 입력 범위를 벗어나면 오류를 표시하고 이전 결과임을 알린다', async ({ page }) => {
    await openMix(page)

    await page.getByLabel('생산성·운영 1년차 참여율(%)').fill('150')

    await expect(page.getByText('0~100% 사이로 입력한다')).toBeVisible()
    await expect(page.getByRole('status', { name: '계산 상태' })).toContainText(
      '아래 결과는 이전 입력 기준이다',
    )
  })

  test('문맥 막대에서 표시 통화를 원화로 바꾸면 금액을 원화로 표시하고, 배포 방식을 바꿔도 표시 통화를 유지한다', async ({
    page,
  }) => {
    await openMix(page)
    const currency = page
      .getByRole('banner', { name: '시나리오 정보' })
      .getByRole('combobox', { name: '표시 통화' })

    await currency.selectOption('KRW')

    await expect(page.getByTestId('selected-total')).toHaveText('₩23.6억')
    await cell(page, '리서치·의사결정 · Open API · Balanced').click()
    await expect(cell(page, '리서치·의사결정 · Open API · Balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByTestId('selected-total')).toContainText('₩')
    await expect(currency).toHaveValue('KRW')
    await page.reload()
    await expect(page.getByTestId('selected-total')).toContainText('₩')
  })
})
