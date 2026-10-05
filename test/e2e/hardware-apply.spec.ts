import { openExample } from '../support/example-page'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// 비교 화면에서 선택한 하드웨어를 업무에 적용하는 흐름을 번들 자료(InferenceX 스냅숏 inferencex-2026-09-29, GPU 가격
// 목록 2026-09)와 워크북 기본 시나리오로 검증한다. 리서치·의사결정 업무의 비교 조건은 Qwen-3.5, 8k/1k(근사값),
// FP8, 운영점 47토큰/초이고, B200의 가격은 공개 온디맨드 가격의 중앙값(Nebius $7.15/GPU·시간)이다.

const chart = (page: Page) => page.locator('[role="img"][data-status="ready"]')
const values = (page: Page, point: number) =>
  page.getByRole('region', { name: `운영점 ${point}토큰/초에서 읽은 값` })
const row = (page: Page, hardwareId: string) => page.locator(`li[data-hardware="${hardwareId}"]`)
const navigate = async (page: Page, name: string) => {
  const nav = page.getByRole('navigation', { name: '화면' })
  const link = nav.getByRole('link', { name })
  if (!(await link.isVisible())) await nav.getByText('분석 도구', { exact: true }).click()
  await link.click()
}

async function applyB200ToResearch(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openExample(page, '/hardware')
  await expect(chart(page)).toBeVisible()
  await page.getByLabel('대상 업무').selectOption('research')
  await expect(values(page, 47)).toBeVisible()
  await row(page, 'b200')
    .getByRole('button', { name: 'B200 하드웨어를 리서치·의사결정 업무의 조합에 적용' })
    .click()
  await expect(page.getByRole('status', { name: '하드웨어 적용 결과' })).toContainText(
    'NeoCloud GPU · B200 대안을 리서치·의사결정 업무에 적용했다.',
  )
}

test.describe('하드웨어 대안 적용', () => {
  test('비교 화면에서 B200을 리서치 업무에 적용하면, 조합 화면에 B200 열이 추가되고, 요약의 필요 예산과 추천 조합이 다시 계산된다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    // 기본 가격(Nebius)은 온디맨드이고, 기본 시나리오의 단가 조건은 1년 예약이다.
    await expect(
      page
        .getByRole('status', { name: '하드웨어 적용 결과' })
        .getByRole('note', { name: '단가 조건 안내' }),
    ).toContainText('가격의 단가 조건(온디맨드)이 시나리오의 단가 조건(1년 예약)과 다르다.')

    await page.getByRole('link', { name: '업무별 조합에서 확인' }).click()

    await expect(page.getByRole('columnheader', { name: /NeoCloud GPU · B200/ })).toContainText(
      '측정 곡선',
    )
    await expect(
      page.getByRole('button', { name: /^리서치·의사결정 · NeoCloud GPU · B200:/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page
        .getByRole('row', { name: /^생산성·운영/ })
        .getByText('해당 업무에 적용하지 않은 하드웨어'),
    ).toBeVisible()

    await navigate(page, '검토 홈')

    // 추천 조합이 더 저렴하므로 필요 예산은 추천 조합 기준이고, 현재 선택 조합의 금액은 기준 안내에 표시한다.
    await expect(
      page.getByRole('region', { name: '핵심 지표' }).getByRole('group', { name: '필요 예산' }),
    ).toContainText('$1.53M')
    await expect(page.getByTestId('summary-basis')).toContainText('현재 선택 조합은 $1.56M')
    const recommended = page.getByRole('region', { name: '추천 조합' })
    await expect(recommended.getByRole('list', { name: '바뀌는 업무' })).toHaveText(
      '리서치·의사결정: NeoCloud GPU · B200 → Open API · Balanced',
    )
    await expect(recommended).toContainText('선택 조합보다 $34K 절감')
  })

  test('업무별 조합에서 확인 링크는 문서를 다시 불러오지 않고 조합 화면으로 이동하므로, 브라우저의 시나리오 상태를 유지한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    // 문서를 다시 불러오면, 창 객체에 기록한 값이 사라진다.
    await page.evaluate(() => {
      ;(window as unknown as { beforeMix?: boolean }).beforeMix = true
    })

    await page.getByRole('link', { name: '업무별 조합에서 확인' }).click()

    await expect(page.getByRole('columnheader', { name: /NeoCloud GPU · B200/ })).toContainText(
      '측정 곡선',
    )
    expect(
      await page.evaluate(() => (window as unknown as { beforeMix?: boolean }).beforeMix),
    ).toBe(true)
  })

  test('하드웨어를 적용한 뒤 하드웨어 화면을 새로 고쳐도, 적용한 대안을 유지한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)

    await page.reload()
    await expect(chart(page)).toBeVisible()
    await navigate(page, '비용·개선')

    await expect(page.getByRole('columnheader', { name: /NeoCloud GPU · B200/ })).toContainText(
      '측정 곡선',
    )
  })

  test('요약의 결론이 달라지는 조건 카드에 하드웨어 대안별 충족 여부와 측정 처리량을 표시한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    await navigate(page, '검토 홈')

    const card = page.getByRole('region', { name: '결론이 달라지는 조건' })
    const hardware = card.getByRole('list', { name: '하드웨어 대안별 전환 조건' })
    await expect(hardware.getByRole('listitem')).toHaveCount(1)
    await expect(hardware.getByRole('listitem').first()).toContainText('NeoCloud GPU · B200')
    await expect(hardware.getByRole('listitem').first()).toContainText('미충족')
    await expect(hardware.getByRole('listitem').first()).toContainText('GPU당 월 20.1B')
  })

  test('조합의 대안 조건 창에 하드웨어, 호스팅, 가격 출처, 업무별 측정 곡선의 출처를 표시한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    await page.getByRole('link', { name: '업무별 조합에서 확인' }).click()

    await page.getByRole('button', { name: 'NeoCloud GPU · B200 운영 준비 조건 보기' }).click()

    const drawer = page.getByRole('dialog', { name: 'NeoCloud GPU · B200 운영 준비 조건' })
    await expect(drawer).toContainText('B200')
    await expect(drawer).toContainText('NeoCloud')
    await expect(drawer).toContainText('$7.15/GPU·시간')
    await expect(drawer).toContainText('https://nebius.com/prices')
    await expect(drawer).toContainText('리서치·의사결정')
    await expect(drawer).toContainText('SemiAnalysis InferenceX™ · inferencex-2026-09-29')
    await expect(drawer).toContainText('근사값')
  })

  test('하드웨어 대안의 조건 창은 1920×1080과 390×844에서 가로로 넘치지 않고, 원본 위치와 설명 열의 폭과 행의 경계를 유지한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    await page.getByRole('link', { name: '업무별 조합에서 확인' }).click()

    for (const viewport of [
      { width: 1920, height: 1080 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport)
      await page.getByRole('button', { name: 'NeoCloud GPU · B200 운영 준비 조건 보기' }).click()
      const drawer = page.getByRole('dialog', { name: 'NeoCloud GPU · B200 운영 준비 조건' })
      await expect(drawer).toBeVisible()
      const layout = await drawer.evaluate((dialog) => {
        const table = dialog.querySelector('table')
        const source = Array.from(dialog.querySelectorAll('thead th')).at(-1)
        // 칸의 높이가 행과 다르면, 칸의 아래 테두리가 행의 경계와 어긋난다.
        const misaligned = Array.from(dialog.querySelectorAll('tbody tr')).filter((row) =>
          Array.from(row.children).some(
            (cell) =>
              Math.abs(cell.getBoundingClientRect().height - row.getBoundingClientRect().height) >
              1,
          ),
        )
        return {
          overflow: dialog.scrollWidth - dialog.clientWidth,
          table: table?.getBoundingClientRect().width ?? 0,
          source: source?.getBoundingClientRect().width ?? 0,
          misaligned: misaligned.map((row) => row.querySelector('th')?.textContent ?? ''),
        }
      })
      // 값 열의 긴 값(측정 곡선의 운영점과 측정 범위)이 줄을 바꾸지 않으면, 출처 열이 표 폭의 10% 안팎으로 줄어든다.
      expect(layout.overflow, `${viewport.width}px 가로 넘침`).toBeLessThanOrEqual(0)
      expect(layout.source, `${viewport.width}px 출처 열 폭`).toBeGreaterThanOrEqual(
        layout.table * 0.3,
      )
      expect(layout.misaligned, `${viewport.width}px 행과 높이가 다른 칸`).toEqual([])
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
    }
  })

  test('보고서의 계산 기준 절과 JSON·CSV 파일에 하드웨어 대안의 측정 출처, 근사 여부, 가격 출처, 스냅숏 ID와 해시를 기록한다', async ({
    page,
  }) => {
    await applyB200ToResearch(page)
    await navigate(page, '검토 보고서')

    const report = page.getByRole('article', { name: '비용 검토 보고서' })
    const hardware = report
      .getByRole('region', { name: '계산 기준' })
      .getByRole('group', { name: '하드웨어 대안: NeoCloud GPU · B200' })
    await expect(hardware).toContainText('B200 · NeoCloud · GPU 1개 단위 임대')
    await expect(hardware).toContainText('https://nebius.com/prices')
    await expect(hardware).toContainText(
      /SemiAnalysis InferenceX™ · 스냅숏 inferencex-2026-09-29 · 2026-09-29 조회 · 해시 [0-9a-f]{12}/,
    )
    await expect(hardware).toContainText('리서치·의사결정 측정 곡선')
    await expect(hardware).toContainText('근사값')
    await expect(
      report
        .getByRole('region', { name: '결론이 달라지는 조건' })
        .getByRole('list', { name: '하드웨어 대안별 전환 조건' }),
    ).toContainText('NeoCloud GPU · B200')

    const actions = page.getByRole('complementary', { name: '보고서 작업' })
    const [json] = await Promise.all([
      page.waitForEvent('download'),
      actions.getByRole('button', { name: 'JSON 내보내기' }).click(),
    ])
    const document = JSON.parse(await readFile(await json.path(), 'utf8')) as {
      readonly hardware: readonly {
        readonly optionId: string
        readonly price: { readonly source: string; readonly sourceRef: string | null }
        readonly snapshot: { readonly snapshotId: string; readonly contentHash: string }
        readonly workloads: readonly {
          readonly workloadId: string
          readonly approximated: boolean
        }[]
      }[]
    }
    expect(document.hardware).toHaveLength(1)
    const [b200] = document.hardware
    expect(b200?.price).toMatchObject({
      source: 'public_list',
      sourceRef: 'https://nebius.com/prices',
    })
    expect(b200?.snapshot.snapshotId).toBe('inferencex-2026-09-29')
    expect(b200?.snapshot.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(b200?.workloads).toEqual([
      expect.objectContaining({ workloadId: 'research', approximated: true }),
    ])

    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'CSV 내보내기' }).click(),
    ])
    const [header, ...rows] = (await readFile(await csv.path(), 'utf8'))
      .replace(/^\uFEFF/, '')
      .split('\r\n')
    expect(header).toBe(
      '업무,배포 방식,기간,상태,금액,통화,사유,기준정보 버전,계산 실행 ID,측정 곡선,스냅숏 해시,근사값,가격 출처',
    )
    const research = rows.filter((row) => row.startsWith('리서치·의사결정,'))
    expect(research.length).toBeGreaterThan(0)
    for (const row of research) {
      expect(row).toContain(b200?.snapshot.contentHash ?? '')
      expect(row).toContain('true')
      expect(row).toContain('public_list(https://nebius.com/prices')
    }
  })
})
