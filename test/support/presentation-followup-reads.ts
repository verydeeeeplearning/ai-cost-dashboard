import { readFile, lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { PresentationReadPlan } from '@/application/enterprise/dtos/presentation-cases'

interface Context {
  readonly organizationId: string
  readonly dataMode: 'demo' | 'customer'
  readonly sessionId: string
  readonly datasetVersion: string
  readonly caseId: string
  readonly caseRevisionId: string
}
/** 고정 결과를 복사하지 않고, 이미 저장한 후속 근거의 정상 조회·보고 참조만 연결합니다. */
export async function readPresentationFollowupReadPlans(
  directory: string,
  context: Context,
): Promise<ReadonlyMap<string, readonly PresentationReadPlan[]>> {
  if (context.dataMode !== 'demo') throw new Error('로컬 자료 범위가 아닙니다.')
  const path = resolve(directory, 'full-seed-journal/reviews.json')
  if ((await lstat(path)).isSymbolicLink()) throw new Error('준비 기록의 링크를 읽지 않습니다.')
  const document = JSON.parse(await readFile(path, 'utf8'))
  if (
    !Array.isArray(document.value) ||
    createHash('sha256').update(JSON.stringify(document.value)).digest('hex') !== document.hash
  )
    throw new Error('후속 근거 준비 기록의 내용 해시가 다릅니다.')
  const ns = document.namespace
  if (
    !ns ||
    ns.organizationId !== context.organizationId ||
    ns.sessionId !== context.sessionId ||
    ns.datasetVersion !== context.datasetVersion
  )
    throw new Error('후속 근거 준비 기록의 조직·세션 범위가 다릅니다.')
  const rows = document.value.filter((row: { catalogKey?: string }) => row.catalogKey === 'CS-J05')
  const row = rows[0],
    source = row?.followupSource
  if (
    rows.length !== 1 ||
    row.caseId !== context.caseId ||
    row.revisionId !== context.caseRevisionId ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(source?.runId ?? '') ||
    !/^[a-f0-9]{64}$/.test(source?.fingerprint ?? '')
  )
    throw new Error('후속 근거의 고정 사례 범위를 확인해 주세요.')
  const base = `/api/organizations/${context.organizationId}/enterprise/tca-evaluations/${source.runId}`
  return new Map([
    [
      'CS-J05',
      [
        {
          key: 'next-period-cost',
          title: '다음 기간의 공급 비용 근거',
          path: base + '?dataMode=demo',
          method: 'GET',
          view: 'tca',
          report: {
            path: base + '/export',
            body: { dataMode: 'demo', expectedFingerprint: source.fingerprint, projection: 'full' },
          },
        },
      ],
    ],
  ])
}
