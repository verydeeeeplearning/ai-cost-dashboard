import { it, expect } from 'vitest'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { readPresentationFollowupReadPlans } from '../../../support/presentation-followup-reads'

const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  sessionId: '22222222-2222-4222-8222-222222222222',
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  caseId: '33333333-3333-4333-8333-333333333333',
  caseRevisionId: '44444444-4444-4444-8444-444444444444',
}
async function fixture(change?: (document: Record<string, unknown>) => void) {
  const root = resolve('.data/enterprise-test-runs', randomUUID())
  const folder = resolve(root, 'full-seed-journal')
  await mkdir(folder, { recursive: true })
  const value = [
    {
      catalogKey: 'CS-J05',
      caseId: context.caseId,
      revisionId: context.caseRevisionId,
      followupSource: {
        runId: '55555555-5555-4555-8555-555555555555',
        fingerprint: 'a'.repeat(64),
      },
    },
  ]
  const document: Record<string, unknown> = {
    namespace: {
      organizationId: context.organizationId,
      sessionId: context.sessionId,
      datasetVersion: context.datasetVersion,
      hash: 'b'.repeat(64),
    },
    value,
    hash: createHash('sha256').update(JSON.stringify(value)).digest('hex'),
  }
  change?.(document)
  const path = resolve(folder, 'reviews.json')
  await writeFile(path, JSON.stringify(document), { flag: 'wx' })
  return { root, path }
}
it('검증한 준비 기록의 참조를 정상 TC 조회·보고 경로로 연결하고 원문을 보존합니다', async () => {
  const f = await fixture(),
    before = await readFile(f.path)
  const plans = await readPresentationFollowupReadPlans(f.root, context)
  const plan = plans.get('CS-J05')![0]!
  expect(plan.view).toBe('tca')
  expect(plan.path).toBe(
    `/api/organizations/${context.organizationId}/enterprise/tca-evaluations/55555555-5555-4555-8555-555555555555?dataMode=demo`,
  )
  expect(plan.report?.body).toEqual({
    dataMode: 'demo',
    expectedFingerprint: 'a'.repeat(64),
    projection: 'full',
  })
  expect(await readFile(f.path)).toEqual(before)
})
it('다른 조직의 준비 기록을 현재 사례에 연결하지 않습니다', async () => {
  const f = await fixture((d) => {
    ;(d.namespace as { organizationId: string }).organizationId =
      '66666666-6666-4666-8666-666666666666'
  })
  await expect(readPresentationFollowupReadPlans(f.root, context)).rejects.toThrow('범위')
})
it('준비 기록의 내용 해시가 달라지면 참조를 복구한 척하지 않습니다', async () => {
  const f = await fixture((d) => {
    d.hash = '0'.repeat(64)
  })
  await expect(readPresentationFollowupReadPlans(f.root, context)).rejects.toThrow('해시')
})
it('고객 모드에서 로컬 준비 파일을 읽지 않습니다', async () => {
  await expect(
    readPresentationFollowupReadPlans('missing', { ...context, dataMode: 'customer' }),
  ).rejects.toThrow('로컬')
})
