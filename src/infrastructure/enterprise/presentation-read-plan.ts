import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PresentationReadPlan,
  PresentationCaseBinding,
} from '@/application/enterprise/dtos/presentation-cases'

/** 내부 참조라도 로컬 조직의 조회·순수 preview·기존 보고서 계약만 실행합니다. */
export function assertPresentationReadPlan(organizationId: string, plan: PresentationReadPlan) {
  const check = (path: string) => {
    if (
      !path.startsWith('/api/organizations/' + organizationId + '/enterprise/') ||
      path.startsWith('//') ||
      /[\\#\r\n]/.test(path)
    )
      throw new PlatformError('ORIGIN_MISMATCH')
    const url = new URL(path, 'http://presentation.invalid')
    if (
      url.origin !== 'http://presentation.invalid' ||
      !url.pathname.startsWith('/api/organizations/' + organizationId + '/enterprise/') ||
      /%2f|%5c|%2e/i.test(url.pathname)
    )
      throw new PlatformError('ORIGIN_MISMATCH')
    if ([...url.searchParams.keys()].some((key) => url.searchParams.getAll(key).length !== 1))
      throw new PlatformError('MALFORMED_REQUEST')
    return url
  }
  const url = check(plan.path)
  if (plan.method === 'GET') {
    if (url.searchParams.get('dataMode') !== 'demo' || plan.body !== undefined)
      throw new PlatformError('DATA_MODE_MISMATCH')
  } else if (
    !/^\/api\/organizations\/[a-f0-9-]+\/enterprise\/(contract-transition-previews|contract-prepayment-previews|investment-cash-flow-previews|resource-usage-summaries)$/.test(
      url.pathname,
    ) ||
    url.search ||
    plan.body?.dataMode !== 'demo'
  ) {
    throw new PlatformError('FORBIDDEN')
  }
  if (plan.report) {
    const report = check(plan.report.path)
    if (
      !/\/(tca-evaluations\/[a-f0-9-]+|portfolios\/[a-f0-9-]+\/evaluations\/[a-f0-9-]+)\/export$/.test(
        report.pathname,
      ) ||
      report.search ||
      plan.report.body.dataMode !== 'demo'
    )
      throw new PlatformError('FORBIDDEN')
  }
}

/** 수요와 예약은 기존 API가 각각 합산하며 여기서는 고정 참조만 연결합니다. */
export function presentationCapacityReadPlan(
  organizationId: string,
  binding: PresentationCaseBinding,
): PresentationReadPlan | null {
  if (binding.catalogKey !== 'CS-D05') return null
  if (binding.target.kind !== 'resource') throw new PlatformError('INTEGRITY_VIOLATION')
  const prefix = `/api/organizations/${organizationId}/enterprise/resource-usage-revisions/`
  const usages = (binding.reads ?? []).filter((r) => /^usage-\d+$/.test(r.key))
  const ids = usages.map((r) => {
    assertPresentationReadPlan(organizationId, r)
    const url = new URL(r.path, 'http://presentation.invalid')
    const id = url.pathname.slice(prefix.length)
    if (
      !url.pathname.startsWith(prefix) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return id
  })
  if (ids.length !== 4 || new Set(ids).size !== 4) throw new PlatformError('INTEGRITY_VIOLATION')
  const plan: PresentationReadPlan = {
    key: 'capacity-summary',
    title: '전체 수요·예약과 가용 용량',
    path: `/api/organizations/${organizationId}/enterprise/resource-usage-summaries`,
    method: 'POST',
    view: 'records',
    body: { dataMode: 'demo', poolRevisionId: binding.target.revisionId, usageRevisionIds: ids },
  }
  assertPresentationReadPlan(organizationId, plan)
  return plan
}
