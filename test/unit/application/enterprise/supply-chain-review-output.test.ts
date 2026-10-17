import { describe, expect, it, vi } from 'vitest'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { parseSupplyChainEvaluation } from '@/infrastructure/persistence/supply-chain-evaluation-schema'
import { enterpriseReviewReportSchema } from '@/infrastructure/persistence/enterprise-review-schema'
import { enterpriseReviewPdfHtml } from '@/infrastructure/enterprise/enterprise-review-pdf'
import {
  enterpriseReviewCsv,
  enterpriseReviewReportValue,
  ExportPortfolioReview,
} from '@/application/enterprise/use-cases/export-portfolio-review'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseReviewUnitOfWork,
  EnterpriseReviewReadPorts,
} from '@/application/enterprise/ports/enterprise-review-reader'
import type { RequestContext } from '@/application/platform/request-context'

describe('새 공급망 고정 문서의 기존 검토 출력', () => {
  it('producer의 실제 새 형식 hash 검증을 통과하는 fixture를 사용한다', async () => {
    const f = await supplyChainReviewFixture()
    expect(parseSupplyChainEvaluation(f.stored.document)).toEqual(f.stored.document)
  })
  it('decision kind에서 새 format을 검증하며 workflow 이름으로 위장하지 않는다', async () => {
    const f = await supplyChainReviewFixture()
    expect(enterpriseReviewReportSchema.safeParse(f.report).success).toBe(true)
    expect(
      enterpriseReviewReportSchema.safeParse({
        ...f.report,
        document: {
          ...f.report.document,
          format: 'ai-cost-dashboard/decision-workflow-evaluation',
        },
      }).success,
    ).toBe(false)
  })
  it('PDF 요약은 제공 원가 범위·비용 기준·직접 joint·미확인·합성 의미를 함께 표시한다', async () => {
    const { report } = await supplyChainReviewFixture()
    const html = enterpriseReviewPdfHtml(report)
    expect(html).toContain('10000000 KRW')
    expect(html).toContain('기간 원가')
    expect(html).toContain('유효 결과')
    expect(html).toContain('미확인')
    expect(html).toContain('합성 의존')
    expect(html).toContain('선택·성과')
  })
  it('CSV는 새 문서 전체 원값과 null·기간·원가기준을 보존하며 제한 문서는 원값을 내보내지 않는다', async () => {
    const f = await supplyChainReviewFixture()
    const csv = enterpriseReviewCsv(f.report)
    expect(csv).toContain('token-supply-chain-evaluation')
    expect(csv).toContain('period_cost')
    expect(csv).toContain('10000000')
    expect(csv).toContain('null')
    const restricted = {
      ...enterpriseReviewReportValue(f.scope, f.packet, 'restricted', f.report.returnPosition),
      projectionHash: '1'.repeat(64),
    }
    const masked = enterpriseReviewCsv(restricted)
    expect(masked).not.toContain('10000000')
    expect(masked).not.toContain('fixedDocument')
  })
  it('두 번째 현재 권리 확인에서 보고 권리가 회수되면 full CSV·print 출력을 막는다', async () => {
    const f = await supplyChainReviewFixture()
    let reads = 0
    const rights = vi.fn(async () => {
      if (reads >= 2) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    })
    const ports = {
      currentAccess: { requireReadAccess: vi.fn() },
      enterpriseReviews: {
        getFixed: async () => f.packet,
        requireSourceUses: rights,
      },
    } as unknown as EnterpriseReviewReadPorts
    const unitOfWork: EnterpriseReviewUnitOfWork = {
      readSnapshot: async (work) => {
        reads++
        return work(ports)
      },
    }
    const exporter = new ExportPortfolioReview({
      unitOfWork,
      cursorSigner: { sign: async (v) => v, verify: async (v) => v },
      hasher: { sha256Hex: async () => '1'.repeat(64) },
      authorizationNow: () => new Date('2026-10-13T01:00:00Z'),
    })
    const context: RequestContext = {
      actor: { kind: 'anonymous' },
      now: new Date('2026-10-13T01:00:00Z'),
      requestId: 'supply-chain-output',
    }
    const input = {
      scope: f.scope,
      kind: 'decision' as const,
      runId: f.stored.id,
      expectedFingerprint: f.stored.document.fingerprint,
      projection: 'full' as const,
    }
    await expect(exporter.csv(context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    reads = 0
    await expect(exporter.print(context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(rights).toHaveBeenCalledWith(
      f.packet,
      ['read', 'internal_report'],
      expect.any(String),
      context,
    )
  })
})
