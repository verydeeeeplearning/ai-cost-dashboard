import { afterEach, expect, it, vi } from 'vitest'
import { ReadDecisionPortfolio } from '@/application/enterprise/use-cases/read-decision-portfolio'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionPortfolioView } from '@/application/enterprise/dtos/decision-portfolio'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
it('X01의 마지막 snapshot은 clock 미지정 시 최초 요청 시각을 재사용하지 않는다', async () => {
  const initial = new Date('2026-10-12T00:00:00Z'),
    expiresAt = new Date('2026-10-12T00:00:00.500Z')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-12T00:00:01Z'))
  const proof = vi
    .spyOn(ReadDecisionPortfolio.prototype, 'readInSnapshot')
    .mockImplementation(async (context) => {
      if (context.now >= expiresAt) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return { organizationId: id(1), dataMode: 'demo' } as DecisionPortfolioView
    })
  const unitOfWork = { readSnapshot: async (work: (tx: unknown) => Promise<unknown>) => work({}) }
  const reader = new ReadDecisionPortfolio({ unitOfWork } as never)
  await expect(
    reader.execute(
      { actor: { kind: 'anonymous' }, requestId: 'clock', now: initial },
      { scope: { organizationId: id(1), dataMode: 'demo' }, portfolioId: id(2) },
    ),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  expect(proof).toHaveBeenCalledTimes(2)
})
