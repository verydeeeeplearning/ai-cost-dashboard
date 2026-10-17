import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const id = process.argv[2]
assert.match(id ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const compiledBuild = process.argv[3] ?? '2de93eb8-b9f2-40bc-8bcf-6a83978facf3'
assert.match(compiledBuild, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const d = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(new URL(d.origin).hostname, 'localhost')
const query = new URLSearchParams({
  organizationId: d.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: d.sessionId,
  dataset: d.datasetVersion,
})
const home = d.origin + '/enterprise/presentation?' + query,
  b = await chromium.launch(),
  p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.setDefaultTimeout(120000)
const rows = [],
  errors = [],
  qaId = randomUUID(),
  out = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'editor-entries-' + qaId + '.json',
  )
let before, after
const changedTables = []
const save = async () =>
  writeFile(
    out,
    JSON.stringify(
      {
        runtime: id,
        compiledBuild,
        rows,
        errors,
        before,
        after,
        changedTables,
        completed: rows.length === 60 && !!after,
        noWrites: after ? changedTables.length === 0 : null,
        scope:
          '제공된 편집 진입·현재 자료 로딩 검사입니다. 모든 사례의 저장 명령을 반복 실행한 검사는 아닙니다.',
      },
      null,
      2,
    ) + '\n',
  )
p.on('dialog', async (dialog) => {
  await dialog.accept()
})
try {
  const status = await p.request.get(d.origin + '/__presentation/status?deep=1')
  assert.equal(status.status(), 200)
  before = await status.json()
  for (const family of 'ABCDEFGHIJ')
    for (let n = 1; n <= 6; n++) {
      const key = 'CS-' + family + String(n).padStart(2, '0')
      await p.goto(home + '&presentationCase=' + key, { waitUntil: 'domcontentloaded' })
      await p.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
      const edit = p.getByRole('link', { name: '업무 조건 변경', exact: true })
      if (!(await edit.count())) {
        rows.push({ key, state: 'read_only_entry', url: p.url() })
        console.log('EDITOR', key, 'read_only')
        continue
      }
      const href = await edit.getAttribute('href')
      const target = new URL(href, d.origin)
      assert.equal(target.origin, d.origin)
      const reads = []
      const listener = async (r) => {
        if (r.url().startsWith(d.origin + '/api/'))
          reads.push({ path: new URL(r.url()).pathname, status: r.status() })
      }
      p.on('response', listener)
      await p.goto(target.href, { waitUntil: 'domcontentloaded' })
      await p.getByRole('heading', { level: 1, name: new RegExp('^' + key + ' · ') }).waitFor()
      await p.waitForLoadState('networkidle')
      const data = await p.evaluate(() => ({
        text: document.body.innerText,
        fields: [...document.querySelectorAll('input,select,textarea')]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => ({
            label: e.closest('label')?.textContent?.trim(),
            value: e.value,
            disabled: e.disabled || !!e.closest('fieldset[disabled]'),
          })),
        alerts: [...document.querySelectorAll('[role=alert]')]
          .map((e) => e.textContent.trim())
          .filter(Boolean),
        buttons: [...document.querySelectorAll('button')]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => ({ text: e.textContent.trim(), disabled: e.disabled })),
      }))
      p.off('response', listener)
      const blocked =
        /현재 이용 권한으로 변경할 입력을 찾지 못했습니다|고객 데이터 연결이 필요|현재 근거 권한으로 비교 입력을 읽을 수 없습니다/.test(
          data.text,
        )
      const state =
        blocked || data.alerts.length
          ? 'needs_review'
          : data.fields.some((f) => !f.disabled)
            ? 'input_loaded'
            : 'no_editable_fields'
      if (state !== 'input_loaded') errors.push({ key, state, alerts: data.alerts })
      rows.push({ key, state, url: p.url(), ...data, reads })
      await save()
      console.log('EDITOR', key, state, data.fields.length)
    }
  const statusAfter = await p.request.get(d.origin + '/__presentation/status?deep=1')
  assert.equal(statusAfter.status(), 200)
  after = await statusAfter.json()
  for (const name of Object.keys(before.deepCounts))
    if (before.deepCounts[name] !== after.deepCounts[name])
      changedTables.push({ name, before: before.deepCounts[name], after: after.deepCounts[name] })
  if (changedTables.length) errors.push({ state: 'read_changed_database', changedTables })
  await save()
  console.log('EDITOR_ENTRIES', JSON.stringify({ out, cases: rows.length, errors }))
  process.exitCode = errors.length ? 1 : 0
} finally {
  await p.close()
  await b.close()
}
