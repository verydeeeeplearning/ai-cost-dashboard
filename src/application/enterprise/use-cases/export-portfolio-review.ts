import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { supplyChainReviewSummary } from '../mappers/supply-chain-review-summary'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterprisePeriod,
} from '@/domain/enterprise/context'
import { ENTERPRISE_REVIEW_REPORT_KINDS } from '../dtos/enterprise-reviews'
import type { EnterpriseReviewReport } from '../dtos/enterprise-reviews'
import type {
  EnterpriseReviewReportRequest,
  EnterpriseReviewPdfRenderer,
  EnterpriseReviewPacket,
} from '../ports/enterprise-review-reader'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertReviewFilter,
  defaultEnterpriseReviewFilter,
  reviewFullAccess,
  type EnterpriseReviewDependencies,
} from './list-enterprise-reviews'

export function reviewCsvCell(value: string) {
  const safe = /^[\s\u0000-\u001f\u007f]*[=+@-]/u.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}
function safeReturn(c: EnterpriseReviewReportRequest, period: EnterpriseReviewReport['period']) {
  const prefix = `/enterprise/${c.scope.organizationId}`,
    path = c.returnPath ?? `${prefix}/reviews`
  const demoScreenReturn =
    c.scope.dataMode === 'demo' && path === '/enterprise/synthetic-server/screens/reviews'
  if (
    !demoScreenReturn &&
    !new RegExp(
      `^${prefix}/(?:reviews|portfolios|decision-cases|services)(?:/[a-f0-9-]{36})?$`,
    ).test(path)
  )
    throw new PlatformError('VALIDATION_FAILED')
  const filter = c.returnFilter ?? defaultEnterpriseReviewFilter
  assertReviewFilter(filter)
  const selectedPeriod = c.returnPeriod ?? period
  assertEnterprisePeriod(selectedPeriod)
  if (canonicalJson(selectedPeriod) !== canonicalJson(period))
    throw new PlatformError('VALIDATION_FAILED')
  return {
    scope: c.scope,
    path,
    filter,
    period: selectedPeriod,
    selection: { kind: c.kind, runId: c.runId },
  }
}
const escapeHtml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
/** 현재 권한 판단과 분리한 고정 projection이다. 저장·복원도 같은 직렬화를 사용한다. */
export function enterpriseReviewReportValue(
  scope: EnterpriseScope,
  packet: EnterpriseReviewPacket,
  projection: 'full' | 'restricted',
  returnPosition: EnterpriseReviewReport['returnPosition'],
): Omit<EnterpriseReviewReport, 'projectionHash'> {
  if (!packet.fixed || !packet.document) throw new PlatformError('NOT_FOUND')
  const full = projection === 'full'
  return {
    format: 'ai-cost-dashboard/enterprise-review-report',
    version: 1,
    scope,
    fixed: packet.fixed,
    engineRefs: packet.engineRefs,
    name: full ? packet.candidate.name : '접근이 제한된 항목',
    period: packet.candidate.period,
    currency: packet.candidate.currency,
    syntheticDependency: packet.syntheticDependency,
    outputPolicy: {
      version: 'enterprise-review-output/1',
      projection,
      maskedFields: full
        ? []
        : [
            'document',
            'total',
            'difference',
            'rank',
            'ratio',
            'cost',
            'value',
            'constraints',
            'source_details',
          ],
    },
    document: full ? packet.document : null,
    restrictions: full ? [] : ['CURRENT_INPUT_ACCESS_RESTRICTED'],
    returnPosition,
  }
}
export function enterpriseReviewCsv(report: EnterpriseReviewReport): string {
  const rows: string[][] = [
    ['field', 'value'],
    ['format', report.format],
    ['version', String(report.version)],
    ['runId', report.fixed.runId],
    ['fingerprint', report.fixed.fingerprint],
    ['fingerprintBasis', report.fixed.fingerprintBasis],
    ['inputHash', report.fixed.inputHash],
    ['resultHash', report.fixed.resultHash],
    ['projectionHash', report.projectionHash],
    ['engineVersion', report.fixed.engineVersion],
    ['outputPolicy', report.outputPolicy.version],
    ['projection', report.outputPolicy.projection],
    ['dataMode', report.scope.dataMode],
    ['syntheticDependency', String(report.syntheticDependency)],
    ['name', report.name],
    ['periodStart', report.period.start],
    ['periodEnd', report.period.end],
    ['currency', report.currency ?? ''],
    ['returnPosition', JSON.stringify(report.returnPosition)],
  ]
  if (report.document) {
    if (report.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation')
      rows.push(
        ...supplyChainReviewSummary(report.document).map(([label, value]) => [label, value]),
      )
    rows.push(['fixedDocument', JSON.stringify(report.document)])
  } else rows.push(['restriction', 'CURRENT_INPUT_ACCESS_RESTRICTED'])
  return '\uFEFF' + rows.map((r) => r.map(reviewCsvCell).join(',')).join('\r\n') + '\r\n'
}
function printable(report: EnterpriseReviewReport) {
  const summary =
    report.document?.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
      ? `<dl>${supplyChainReviewSummary(report.document)
          .map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`)
          .join('')}</dl>`
      : ''
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(report.name)}</title></head><body><main><h1>${escapeHtml(report.name)}</h1><p>${escapeHtml(report.period.start)} — ${escapeHtml(report.period.end)}</p><p>고정 실행 ${escapeHtml(report.fixed.runId)} / ${escapeHtml(report.fixed.fingerprint)}</p><p>출력 정책 ${report.outputPolicy.version} · ${report.outputPolicy.projection} · 합성 의존 ${report.syntheticDependency ? '있음' : '없음'}</p>${summary}<pre>${escapeHtml(JSON.stringify(report, null, 2))}</pre></main></body></html>`
}
/** 계산·최신 금액 조회 없이 고정 문서에서 허용된 보고를 만든다. GET 감사/공유/승인 사건을 저장하지 않는다. */
export class ExportPortfolioReview {
  constructor(
    private readonly dependencies: EnterpriseReviewDependencies & {
      readonly pdfRenderer?: EnterpriseReviewPdfRenderer | null
    },
  ) {}
  async read(
    c: RequestContext,
    input: EnterpriseReviewReportRequest,
  ): Promise<EnterpriseReviewReport> {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.runId)
    if (
      !ENTERPRISE_REVIEW_REPORT_KINDS.includes(input.kind) ||
      !/^[a-f0-9]{64}$/.test(input.expectedFingerprint) ||
      !['permitted', 'full', 'restricted'].includes(input.projection)
    )
      throw new PlatformError('VALIDATION_FAILED')
    const original = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      return tx.enterpriseReviews.getFixed(input.scope, input.kind, input.runId)
    })
    if (!original?.fixed || !original.document) throw new PlatformError('NOT_FOUND')
    if (original.fixed.fingerprint !== input.expectedFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const packet = await tx.enterpriseReviews.getFixed(input.scope, input.kind, input.runId)
      if (!packet?.fixed || !packet.document) throw new PlatformError('NOT_FOUND')
      if (canonicalJson(packet.fixed) !== canonicalJson(original.fixed))
        throw new PlatformError('FINGERPRINT_CHANGED')
      const allowed = await reviewFullAccess(
        tx,
        c,
        input.scope,
        packet,
        true,
        this.dependencies.authorizationNow?.() ?? new Date(),
      )
      if (input.projection === 'full' && !allowed) throw new PlatformError('FORBIDDEN')
      const full = allowed && input.projection !== 'restricted',
        value = enterpriseReviewReportValue(
          input.scope,
          packet,
          full ? 'full' : 'restricted',
          safeReturn(input, packet.candidate.period),
        )
      return {
        ...value,
        projectionHash: await this.dependencies.hasher.sha256Hex(canonicalJson(value)),
      }
    })
  }
  async csv(c: RequestContext, input: EnterpriseReviewReportRequest) {
    if (input.projection === 'permitted') throw new PlatformError('VALIDATION_FAILED')
    const report = await this.read(c, input)
    return {
      report,
      content: enterpriseReviewCsv(report),
    }
  }
  async print(c: RequestContext, input: EnterpriseReviewReportRequest) {
    const report = await this.read(c, input)
    return { report, content: printable(report) }
  }
  async pdf(c: RequestContext, input: EnterpriseReviewReportRequest) {
    if (!this.dependencies.pdfRenderer) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const report = await this.read(c, input),
      rendered = await this.dependencies.pdfRenderer.render(report)
    if (
      rendered.mimeType !== 'application/pdf' ||
      !new TextDecoder().decode(rendered.bytes.slice(0, 5)).startsWith('%PDF-')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    // Renderer latency must not allow revocation to reuse already rendered sensitive bytes.
    const fresh = await this.read(c, input)
    if (fresh.projectionHash !== report.projectionHash) throw new PlatformError('FORBIDDEN')
    return { report: fresh, bytes: rendered.bytes }
  }
}
