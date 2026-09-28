import { expect, test } from '@playwright/test'
import { signIn, platformRequest, record } from './platform-test-helpers'
import fixtures from '../../support/legacy-share-links.json'

for (const fixture of fixtures)
  test(`버전 ${fixture.version} 공유 입력을 로그인 뒤 저장하면, 출처는 share_link다`, async ({
    page,
  }) => {
    await page.goto(`/mix?s=${fixture.encoded}`)
    await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue(fixture.employees)
    await page
      .getByRole('banner', { name: '시나리오 정보' })
      .getByRole('button', { name: '프로젝트에 저장' })
      .click()
    await expect(page).toHaveURL(/sign-in/)
    await signIn(page, process.env.PLATFORM_TEST_EDITOR_EMAIL!)
    await page.goto('/mix?save=1')
    await expect(page.getByRole('dialog', { name: '프로젝트에 저장' })).toBeVisible()
    await expect(page.getByLabel('1년차 직원 수', { exact: true })).toHaveValue(fixture.employees)
    await page.getByRole('button', { name: '새 프로젝트 만들기' }).click()
    await page
      .getByRole('textbox', { name: '프로젝트 이름' })
      .fill(`버전 ${fixture.version} 공유 저장 시험`)
    await page.getByRole('button', { name: '프로젝트 만들기' }).click()
    await page
      .getByRole('textbox', { name: '시나리오 이름' })
      .fill(`이전 공유 입력 ${fixture.version}`)
    await page.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page).toHaveURL(/rev=/)
    const id = new URL(page.url()).searchParams.get('rev')!
    const revision = await platformRequest(page, 'GET', `/api/scenario-revisions/${id}`)
    expect(record(revision.body)).toMatchObject({
      source: 'share_link',
      input: {
        schemaVersion: 3,
        periods: expect.arrayContaining([
          expect.objectContaining({ employees: fixture.employees }),
        ]),
      },
    })
  })
