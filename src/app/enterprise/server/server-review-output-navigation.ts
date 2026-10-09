import type { EnterpriseReviewReportRequest } from '@/application/enterprise/ports/enterprise-review-reader'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { ENTERPRISE_REVIEW_REPORT_KINDS } from '@/application/enterprise/dtos/enterprise-reviews'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
export type ReviewOutputTarget = Omit<EnterpriseReviewReportRequest, 'projection'>
const keys = [
  'organizationId',
  'dataMode',
  'kind',
  'runId',
  'fingerprint',
  'exportId',
  'returnPath',
  'returnFilter',
  'returnPeriod',
] as const
export function serverReviewOutputTarget(q: URLSearchParams): ReviewOutputTarget | null {
  if (!['organizationId', 'dataMode', 'kind', 'runId', 'fingerprint'].some((key) => q.has(key)))
    return null
  if (keys.some((key) => q.getAll(key).length > 1))
    throw new Error('고정 보고 주소에 중복된 문맥이 있습니다.')
  const organizationId = q.get('organizationId'),
    runId = q.get('runId'),
    fingerprint = q.get('fingerprint'),
    kind = q.get('kind'),
    dataMode = q.get('dataMode') ?? 'demo'
  if (
    !organizationId ||
    !runId ||
    !fingerprint ||
    !kind ||
    !ENTERPRISE_REVIEW_REPORT_KINDS.includes(kind as ReviewOutputTarget['kind']) ||
    !['demo', 'customer'].includes(dataMode) ||
    !/^[a-f0-9]{64}$/.test(fingerprint)
  )
    throw new Error('고정 보고의 조직·모드·종류·지문을 확인해 주세요.')
  enterpriseId(organizationId)
  enterpriseId(runId)
  const returnPath = q.get('returnPath') ?? '/enterprise/synthetic-server/screens/reviews'
  if (
    !returnPath.startsWith('/enterprise/') ||
    /[\\?#]/.test(returnPath) ||
    returnPath.length > 500
  )
    throw new Error('고정 보고의 복귀 경로가 유효하지 않습니다.')
  return {
    scope: { organizationId, dataMode: dataMode as 'demo' | 'customer' },
    kind: kind as ReviewOutputTarget['kind'],
    runId,
    expectedFingerprint: fingerprint,
    returnPath,
    ...(q.has('returnFilter') ? { returnFilter: JSON.parse(q.get('returnFilter')!) } : {}),
    ...(q.has('returnPeriod') ? { returnPeriod: JSON.parse(q.get('returnPeriod')!) } : {}),
  }
}
export function serverReviewOutputHref(t: ReviewOutputTarget, exportId?: string): string {
  const q = new URLSearchParams({
    organizationId: t.scope.organizationId,
    dataMode: t.scope.dataMode,
    kind: t.kind,
    runId: t.runId,
    fingerprint: t.expectedFingerprint,
  })
  if (exportId) q.set('exportId', exportId)
  if (t.returnPath) q.set('returnPath', t.returnPath)
  if (t.returnFilter) q.set('returnFilter', JSON.stringify(t.returnFilter))
  if (t.returnPeriod) q.set('returnPeriod', JSON.stringify(t.returnPeriod))
  return `/enterprise/synthetic-server/review-output?${q}`
}
export function serverReviewReturnHref(
  r: Pick<EnterpriseReviewExportReceipt, 'id' | 'fixed' | 'returnPosition'>,
): string {
  const p = r.returnPosition,
    q = new URLSearchParams({
      organizationId: p.scope.organizationId,
      dataMode: p.scope.dataMode,
      kind: p.selection.kind,
      runId: p.selection.runId,
      fingerprint: r.fixed.fingerprint,
      exportId: r.id,
      returnFilter: JSON.stringify(p.filter),
      returnPeriod: JSON.stringify(p.period),
    })
  return `${p.path}?${q}`
}

/** 같은 페이지에 새 고정 run이 표시되면 옛 URL receipt를 그 결과에 연결하지 않는다. */
export function serverReviewReceiptId(
  q: URLSearchParams,
  target: ReviewOutputTarget,
  fallback: string | null,
): string | null {
  if (!q.has('exportId')) return fallback
  const selected = serverReviewOutputTarget(q)
  if (
    !selected ||
    selected.scope.organizationId !== target.scope.organizationId ||
    selected.scope.dataMode !== target.scope.dataMode ||
    selected.kind !== target.kind ||
    selected.runId !== target.runId ||
    selected.expectedFingerprint !== target.expectedFingerprint
  )
    return fallback
  return q.get('exportId')
}
