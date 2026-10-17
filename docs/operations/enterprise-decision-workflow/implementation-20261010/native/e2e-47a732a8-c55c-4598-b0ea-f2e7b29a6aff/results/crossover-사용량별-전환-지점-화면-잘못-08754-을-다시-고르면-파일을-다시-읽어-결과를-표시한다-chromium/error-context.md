# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: crossover.spec.ts >> 사용량별 전환 지점 화면 >> 잘못된 측정값 파일을 고친 뒤 같은 경로의 파일을 다시 고르면 파일을 다시 읽어 결과를 표시한다
- Location: test\e2e\crossover.spec.ts:106:7

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '처리량 측정값 가져오기' }).getByRole('alert')
Expected substring: "측정값 파일을 읽을 수 없다(INVALID_MEASUREMENT_FILE)"
Received string:    "파일을 읽지 못했다. 파일을 다시 고른다."
Timeout: 5000ms

Call log:
  - Expect "toContainText" getByRole('region', { name: '처리량 측정값 가져오기' }).getByRole('alert') with timeout 5000ms
  - waiting for getByRole('region', { name: '처리량 측정값 가져오기' }).getByRole('alert')
    14 × locator resolved to <p role="alert">파일을 읽지 못했다. 파일을 다시 고른다.</p>
       - unexpected value "파일을 읽지 못했다. 파일을 다시 고른다."

```

```yaml
- alert: 파일을 읽지 못했다. 파일을 다시 고른다.
```

# Test source

```ts
  16  | }
  17  | 
  18  | test.describe('사용량별 전환 지점 화면', () => {
  19  |   test('GPU 처리량을 바꾸면 비교 결과 문장을 다시 계산한다', async ({ page }) => {
  20  |     await openCrossover(page)
  21  |     await expect(banner(page)).toHaveAttribute('data-tone', 'warning')
  22  |     await expect(verdict(page)).toContainText(
  23  |       '월 143B 토큰에서는 Open API · Balanced의 월 비용이 가장 낮다.',
  24  |     )
  25  |     await expect(verdict(page)).toContainText(
  26  |       'GPU당 월 처리량이 4.2B 토큰 이상이어야 한다. 현재 가정은 GPU당 월 2B 토큰(추정값)이다.',
  27  |     )
  28  | 
  29  |     await page.getByLabel('GPU당 월 처리량(B 토큰)').fill('10')
  30  | 
  31  |     await expect(verdict(page)).toContainText(
  32  |       '월 143B 토큰에서는 NeoCloud GPU · A100의 월 비용이 가장 낮다. 두 번째로 낮은 Open API · Balanced보다 월 $22.1K 낮다.',
  33  |     )
  34  |     await expect(verdict(page)).toContainText(
  35  |       '월 사용량이 71.9B 토큰에 이르면 NeoCloud GPU · A100의 월 비용이 Open API · Balanced 이하가 된다.',
  36  |     )
  37  |     await expect(verdict(page)).toContainText('현재 처리량 가정(GPU당 월 10B 토큰, 추정값)')
  38  |   })
  39  | 
  40  |   test('연차 버튼을 누르면 그 연차의 월 사용량으로 옮긴다', async ({ page }) => {
  41  |     await openCrossover(page)
  42  |     const presets = page.getByRole('group', { name: '연차 사용량' })
  43  |     await expect(presets.getByRole('button', { name: '3년차 143B' })).toHaveAttribute(
  44  |       'aria-pressed',
  45  |       'true',
  46  |     )
  47  | 
  48  |     await presets.getByRole('button', { name: '1년차 9.51B' }).click()
  49  | 
  50  |     await expect(presets.getByRole('button', { name: '1년차 9.51B' })).toHaveAttribute(
  51  |       'aria-pressed',
  52  |       'true',
  53  |     )
  54  |     await expect(
  55  |       page.getByRole('list', { name: '월 9.51B 토큰 · Balanced 등급의 월 비용' }),
  56  |     ).toBeVisible()
  57  |     await expect(page.getByRole('slider', { name: '월 토큰 사용량' })).toHaveAttribute(
  58  |       'aria-valuetext',
  59  |       '9.51B 토큰',
  60  |     )
  61  |     await expect(page.getByTestId('usage-marker')).toHaveAttribute(
  62  |       'data-monthly-tokens',
  63  |       '9514560000',
  64  |     )
  65  |   })
  66  | 
  67  |   test('처리량 측정값을 가져와 곡선을 적용하면 출처를 표시하고 새로 고쳐도 유지한다', async ({
  68  |     page,
  69  |   }) => {
  70  |     await openCrossover(page)
  71  |     const csv = [
  72  |       '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
  73  |       'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
  74  |       'Llama 4 Scout,A100,50,abc,InferenceX,2026-09-01',
  75  |     ].join('\n')
  76  | 
  77  |     await page.getByLabel('측정값 CSV 파일').setInputFiles({
  78  |       name: 'bench.csv',
  79  |       mimeType: 'text/csv',
  80  |       buffer: Buffer.from(csv),
  81  |     })
  82  |     const table = page.getByRole('table', { name: '가져온 측정값' })
  83  |     await expect(table).toContainText('4.93B 토큰')
  84  |     await expect(page.getByRole('list', { name: '가져오지 못한 행' })).toContainText(
  85  |       '3행 GPU당 처리량',
  86  |     )
  87  | 
  88  |     await page
  89  |       .getByRole('list', { name: '처리량 곡선' })
  90  |       .getByRole('button', { name: 'Llama 4 Scout · A100 · InferenceX 곡선 적용' })
  91  |       .click()
  92  | 
  93  |     await expect(banner(page)).toHaveAttribute('data-tone', 'info')
  94  |     await expect(banner(page)).toContainText(
  95  |       '출처 InferenceX · Llama 4 Scout · A100 · 측정일 2026-09-01',
  96  |     )
  97  |     await expect(verdict(page)).toContainText(
  98  |       '월 143B 토큰에서는 NeoCloud GPU · A100의 월 비용이 가장 낮다.',
  99  |     )
  100 | 
  101 |     await page.reload()
  102 | 
  103 |     await expect(banner(page)).toContainText('GPU당 월 처리량 4.93B 토큰은 측정값이다.')
  104 |   })
  105 | 
  106 |   test('잘못된 측정값 파일을 고친 뒤 같은 경로의 파일을 다시 고르면 파일을 다시 읽어 결과를 표시한다', async ({
  107 |     page,
  108 |   }, testInfo) => {
  109 |     await openCrossover(page)
  110 |     const panel = page.getByRole('region', { name: '처리량 측정값 가져오기' })
  111 |     const input = panel.getByLabel('측정값 CSV 파일')
  112 |     const path = testInfo.outputPath('bench.csv')
  113 |     await writeFile(path, ['모델,하드웨어', 'Llama 4 Scout,A100'].join('\n'))
  114 | 
  115 |     await input.setInputFiles(path)
> 116 |     await expect(panel.getByRole('alert')).toContainText(
      |                                            ^ Error: expect(locator).toContainText(expected) failed
  117 |       '측정값 파일을 읽을 수 없다(INVALID_MEASUREMENT_FILE)',
  118 |     )
  119 | 
  120 |     // 브라우저는 같은 경로의 파일을 다시 고르면 선택이 바뀌지 않은 것으로 보고 change 이벤트를 보내지 않을 수 있다.
  121 |     await writeFile(
  122 |       path,
  123 |       [
  124 |         '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
  125 |         'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
  126 |       ].join('\n'),
  127 |     )
  128 |     await input.setInputFiles(path)
  129 | 
  130 |     await expect(panel.getByRole('table', { name: '가져온 측정값' })).toContainText('4.93B 토큰')
  131 |     await expect(panel.getByRole('alert')).toHaveCount(0)
  132 |   })
  133 | 
  134 |   test('월 비용의 근거 보기에서 GPU 수 산식과 원본 위치를 확인한다', async ({ page }) => {
  135 |     await openCrossover(page)
  136 | 
  137 |     await page.getByRole('button', { name: 'NeoCloud GPU · A100 월 비용 근거 보기' }).click()
  138 | 
  139 |     const dialog = page.getByRole('dialog', { name: 'NeoCloud GPU · A100 월 비용 근거' })
  140 |     await expect(dialog).toContainText('필요 GPU 수')
  141 |     await expect(dialog).toContainText('Infra TCO!AD49')
  142 |     await page.keyboard.press('Escape')
  143 |     await expect(dialog).toBeHidden()
  144 |   })
  145 | 
  146 |   test('원화로 표시하면 비교 결과를 원화로 표시하고, 운영 고정비 입력 칸은 USD 금액을 유지한다', async ({
  147 |     page,
  148 |   }) => {
  149 |     await openCrossover(page)
  150 |     await page.getByLabel('GPU당 월 처리량(B 토큰)').fill('10')
  151 |     await expect(verdict(page)).toContainText('월 $22.1K 낮다.')
  152 | 
  153 |     await page
  154 |       .getByRole('banner', { name: '시나리오 정보' })
  155 |       .getByRole('combobox', { name: '표시 통화' })
  156 |       .selectOption('KRW')
  157 | 
  158 |     await expect(verdict(page)).toContainText('월 ₩2990만 낮다.')
  159 |     await expect(page.getByLabel('운영 고정비(월, USD)')).toHaveValue('22500')
  160 |   })
  161 | })
  162 | 
```