import { expect, it, vi } from 'vitest'
import { PrepareSyntheticCloudGpuAlternative } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-alternative'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type {
  ObservationTransactionalPorts,
  EnterpriseObservationUnitOfWork,
} from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'

const id = '00000000-0000-4000-8000-000000000001'
const input = {
  organizationId: id,
  dataMode: 'demo' as const,
  caseId: id,
  evaluationRunId: id,
  evaluationFingerprint: 'a'.repeat(64),
}
const context: RequestContext = {
  actor: {
    kind: 'user',
    userId: id,
    verifiedEmail: 'demo@example.com',
    memberships: [],
    platformRoles: [],
  },
  requestId: id,
  now: new Date('2026-10-01T00:00:00Z'),
}

it('GPU 준비 재응답은 원래 평가의 원천 사용 권한 회수를 다시 검사합니다', async () => {
  const read = vi.fn().mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
  const service = new PrepareSyntheticCloudGpuAlternative({
    unitOfWork: {} as EnterpriseObservationUnitOfWork,
    decisions: { readWorkflowEvaluationInSnapshot: read } as unknown as EnterpriseDecisions,
    requestNow: () => new Date('2026-10-02T00:00:00Z'),
  })
  const tx = {
    currentAccess: { requireReadAccess: vi.fn() },
  } as unknown as ObservationTransactionalPorts
  await expect(service.authorizeReplay(context, input, tx)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
  expect(read.mock.calls[0]?.[4]).toBe('process')
  expect(read.mock.calls[0]?.[0]).toEqual({ ...context, now: new Date('2026-10-02T00:00:00Z') })
})

it('GPU 준비 재응답은 HTTP Request를 평가 읽기에 전달하지 않고 원래 fingerprint를 확인합니다', async () => {
  const read = vi.fn().mockResolvedValue({ document: { fingerprint: 'b'.repeat(64) } })
  const service = new PrepareSyntheticCloudGpuAlternative({
    unitOfWork: {} as EnterpriseObservationUnitOfWork,
    decisions: { readWorkflowEvaluationInSnapshot: read } as unknown as EnterpriseDecisions,
    requestNow: () => context.now,
  })
  const tx = {
    currentAccess: { requireReadAccess: vi.fn() },
  } as unknown as ObservationTransactionalPorts
  await expect(
    service.authorizeReplay(
      { ...context, request: new Request('https://example.com/') } as RequestContext,
      input,
      tx,
    ),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(Object.keys(read.mock.calls[0]?.[0])).toEqual(['actor', 'requestId', 'now'])
})
