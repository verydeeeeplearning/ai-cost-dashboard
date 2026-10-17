import { expect, it } from 'vitest'
import {
  installLocalPresentationRuntime,
  resolveLocalPresentationBootstrap,
} from '@/infrastructure/enterprise/local-presentation-runtime'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const bootstrap = {
  organizationId: id(1),
  dataMode: 'demo' as const,
  sessionId: id(2),
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  catalogKey: 'CS-A02',
  serviceId: id(3),
  organizationName: '한빛서비스',
  caseId: id(4),
  evaluationRunId: id(5),
  expectedFingerprint: 'a'.repeat(64),
}
const query = {
  host: '127.0.0.1:3270',
  organizationId: id(1),
  dataMode: 'demo',
  sessionId: id(2),
  datasetVersion: bootstrap.datasetVersion,
  catalogKey: 'CS-A02',
}
it('로컬 실행이 설치되기 전에는 진입 구성을 반환하지 않습니다', () => {
  expect(resolveLocalPresentationBootstrap(query)).toBeNull()
})
it('같은 loopback·조직·세션·자료판·사례에서 참조 ID만 반환합니다', () => {
  installLocalPresentationRuntime({ origin: 'http://127.0.0.1:3270', bootstrap })
  expect(resolveLocalPresentationBootstrap(query)).toEqual(bootstrap)
  expect(resolveLocalPresentationBootstrap({ ...query, sessionId: id(8) })).toBeNull()
  expect(resolveLocalPresentationBootstrap({ ...query, organizationId: id(8) })).toBeNull()
  expect(resolveLocalPresentationBootstrap({ ...query, catalogKey: 'CS-A01' })).toBeNull()
  expect(resolveLocalPresentationBootstrap({ ...query, host: 'public.example:3270' })).toBeNull()
  expect(resolveLocalPresentationBootstrap({ ...query, dataMode: 'customer' })).toBeNull()
  expect(
    resolveLocalPresentationBootstrap({ ...query, datasetVersion: 'enterprise-presentation/old' }),
  ).toBeNull()
})
it('현재 사례의 새 평가 참조는 URL로 전달하고 잘못된 UUID는 거부합니다', () => {
  expect(resolveLocalPresentationBootstrap({ ...query, evaluationRunId: id(6) })).toMatchObject({
    evaluationRunId: id(6),
    expectedFingerprint: undefined,
  })
  expect(resolveLocalPresentationBootstrap({ ...query, evaluationRunId: 'bad' })).toBeNull()
  expect(() =>
    installLocalPresentationRuntime({ origin: 'http://0.0.0.0:3270', bootstrap }),
  ).toThrow()
  expect(() =>
    installLocalPresentationRuntime({ origin: 'https://example.com', bootstrap }),
  ).toThrow()
})
it('localhost로 실행한 경우 동일한 호스트만 허용합니다', () => {
  installLocalPresentationRuntime({ origin: 'http://localhost:3270', bootstrap })
  expect(resolveLocalPresentationBootstrap({ ...query, host: 'localhost:3270' })).toEqual(bootstrap)
  expect(resolveLocalPresentationBootstrap(query)).toBeNull()
  expect(resolveLocalPresentationBootstrap({ ...query, host: 'localhost:3271' })).toBeNull()
})
