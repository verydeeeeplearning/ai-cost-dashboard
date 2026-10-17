import 'server-only'
import { chromium } from 'playwright'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import type { EnterpriseReviewPdfRenderer } from '@/application/enterprise/ports/enterprise-review-reader'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import { Decimal } from '@/domain/value-objects/decimal'
import { supplyChainReviewSummary } from '@/application/enterprise/mappers/supply-chain-review-summary'

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

function costText(value: EnterpriseCostValueDto): string {
  if (value.status === 'calculated') return `${value.value.amount} ${value.value.currency}`
  if (value.status === 'not_applicable') return '적용하지 않음'
  return value.knownPartial
    ? `확인 부분합 ${value.knownPartial.amount} ${value.knownPartial.currency} · 전체 미확인`
    : '미확인'
}

function reviewSummary(report: EnterpriseReviewReport): readonly (readonly [string, string])[] {
  const doc = report.document
  if (doc === null) return [['자료 권한', '금액·비율·순위·출처 상세를 표시할 수 없습니다.']]
  if (doc.format === 'ai-cost-dashboard/token-supply-chain-evaluation')
    return supplyChainReviewSummary(doc)
  if (doc.format === 'ai-cost-dashboard/result') {
    return [
      ['비용 기준', doc.result.recognitionBasis === 'nominal_cash' ? '현금' : '기간 원가'],
      ['TCA', costText(doc.result.total)],
      ['미배분', costText(doc.result.unallocated)],
      ['유효 결과 단가', costText(doc.result.unitCost)],
      [
        '완전성',
        doc.result.completeness.status === 'complete' ? '채택 범위 입력 확인' : '일부 입력 미확인',
      ],
      ['실현 절감', '이 계획 검토만으로 실현 절감을 확인하지 않습니다.'],
    ]
  }
  if (doc.format === 'ai-cost-dashboard/portfolio-evaluation') {
    return [
      ['기간 원가', costText(doc.result.costs.period_cost)],
      ['현금', costText(doc.result.costs.cash)],
      [
        '원가 범위',
        doc.result.costScope === 'full_tca'
          ? '전체 TCA'
          : doc.result.costScope === 'direct_only'
            ? '직접비 참고'
            : '범위 미확인',
      ],
      ...Object.entries(doc.result.humanMinutesByRole).map(
        ([role, minutes]): readonly [string, string] => [
          `공수 · ${role}`,
          minutes === null
            ? '미확인'
            : `${minutes}분 (${Decimal.parse(minutes).dividedBy(Decimal.parse('60')).toString()}시간)`,
        ],
      ),
      [
        '조합 제약',
        doc.result.status === 'feasible'
          ? '입력 제약 충족'
          : doc.result.status === 'violated'
            ? '제약 위반'
            : '미확인',
      ],
      ['품질·기술', '품질·기술 실측 미확인 · 계획 판단은 고정 문서의 제약을 확인하세요.'],
      ['승인·실행', '고정 검토와 선택·승인·지급·구매 실행은 별도 기록입니다.'],
    ]
  }
  if (doc.format === 'ai-cost-dashboard/decision-evaluation') {
    return doc.result.alternativeResults.flatMap(
      (alternative) =>
        [
          [
            `대안 ${alternative.alternativeRevisionId} · 기간 원가`,
            costText(alternative.costs.period_cost),
          ],
          [`대안 ${alternative.alternativeRevisionId} · 현금`, costText(alternative.costs.cash)],
          [
            `대안 ${alternative.alternativeRevisionId} · 유효 결과 단가`,
            costText(alternative.unitCost),
          ],
        ] as const,
    )
  }
  if (doc.format === 'ai-cost-dashboard/decision-workflow-evaluation') {
    return [
      [
        '비용 기준',
        doc.result.inputManifest.comparisonScope.costBasis === 'cash' ? '현금' : '기간 원가',
      ],
      ...doc.result.alternativeResults.flatMap(
        (alternative) =>
          [
            [`대안 ${alternative.alternativeRevisionId} · 원가`, costText(alternative.totalCost)],
            [
              `대안 ${alternative.alternativeRevisionId} · 유효 결과 단가`,
              costText(alternative.unitCost),
            ],
          ] as const,
      ),
      ['선택·성과', '이 고정 비교는 승인이나 실현 현금 절감을 확인하지 않습니다.'],
    ]
  }
  return [
    [
      '비용',
      doc.cost.status === 'calculated'
        ? `${doc.cost.amount} ${doc.currency}`
        : doc.cost.knownPartial === null
          ? '미확인'
          : `확인 부분합 ${doc.cost.knownPartial} ${doc.currency} · 전체 미확인`,
    ],
    ['유효 결과', doc.outcome.value ?? '미확인'],
    [
      doc.value.basis === 'finance_confirmed' ? '재무 확인 편익' : '추정 편익',
      doc.value.netBenefit === null ? '미확인' : `${doc.value.netBenefit} ${doc.currency}`,
    ],
    [
      'ROI · 가정 투자 기준',
      doc.roi.ratio === null
        ? '미확인 또는 적용 불가'
        : `${Decimal.parse(doc.roi.ratio).times(Decimal.parse('100')).toString()}%`,
    ],
    ['실현 성과', '합성 자료와 투자 가정의 결과를 실제 고객의 실현 성과로 표시하지 않습니다.'],
  ]
}

export function enterpriseReviewPdfHtml(report: EnterpriseReviewReport): string {
  const entries: readonly (readonly [string, string])[] = [
    [
      '자료',
      `${report.scope.dataMode} · ${report.syntheticDependency ? '합성 의존' : '공개/내부 고정 자료'}`,
    ],
    ['비용 기준·입력', '고정 문서의 비용 기준을 사용하며 최신 입력으로 다시 계산하지 않습니다.'],
    ['기간', `${report.period.start} ~ ${report.period.end} (${report.period.timeZone})`],
    ['통화', report.currency ?? '미확인'],
    ['고정 실행', report.fixed.runId],
    ['고정 fingerprint', report.fixed.fingerprint],
    ['fingerprint 기준', report.fixed.fingerprintBasis],
    ['입력 hash', report.fixed.inputHash],
    ['결과 hash', report.fixed.resultHash],
    ['엔진', report.fixed.engineVersion],
    ['허용 출력', `${report.outputPolicy.version} · ${report.outputPolicy.projection}`],
    ['출력 hash', report.projectionHash],
  ]
  const fields = (values: readonly (readonly [string, string])[]) =>
    values
      .map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`)
      .join('')
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${escapeHtml(report.name)}</title><style>@page{size:A4;margin:15mm}body{font:13px 'Malgun Gothic','Arial',sans-serif;color:#15212a}h1{font-size:22px}dt{font-weight:bold;margin-top:8px}dd{margin-left:0;overflow-wrap:anywhere}pre{font:11px 'Malgun Gothic',monospace;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}h2{break-after:avoid}p{line-height:1.6}</style></head><body><main><h1>${escapeHtml(report.name)}</h1><p>당시 고정 입력과 현재 허용된 자료만 표시합니다. 합성 시연을 실제 계약·지급·실현 성과로 표시하지 않습니다.</p><h2>검토 결과</h2><dl>${fields(reviewSummary(report))}</dl><h2>고정 기준</h2><dl>${fields(entries)}</dl><h2>연결한 고정 입력</h2><pre>${escapeHtml(JSON.stringify(report.engineRefs, null, 2))}</pre><h2>고정 문서·출처·가정</h2><pre>${escapeHtml(JSON.stringify(report.document ?? { restrictions: report.restrictions, maskedFields: report.outputPolicy.maskedFields }, null, 2))}</pre><h2>검토 위치</h2><pre>${escapeHtml(JSON.stringify(report.returnPosition, null, 2))}</pre></main></body></html>`
}

/** 기존 로컬 Chromium에서 A4 bytes를 만든다. 외부 요청·스크립트는 실행하지 않는다. */
export class ChromiumEnterpriseReviewPdfRenderer implements EnterpriseReviewPdfRenderer {
  async render(report: EnterpriseReviewReport) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: chromium.executablePath(),
      timeout: 25_000,
    })
    try {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      await context.route('**/*', (route) => route.abort())
      const page = await context.newPage()
      await page.setContent(enterpriseReviewPdfHtml(report), { waitUntil: 'load', timeout: 25_000 })
      const bytes = new Uint8Array(
        await page.pdf({
          format: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
          tagged: true,
          displayHeaderFooter: true,
          headerTemplate: '<span></span>',
          footerTemplate:
            '<div style="font-size:9px;margin:auto"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
          margin: { top: '15mm', bottom: '18mm', left: '15mm', right: '15mm' },
        }),
      )
      if (bytes.length < 1000 || !new TextDecoder().decode(bytes.slice(0, 5)).startsWith('%PDF-'))
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { mimeType: 'application/pdf' as const, bytes }
    } finally {
      await browser.close()
    }
  }
}
