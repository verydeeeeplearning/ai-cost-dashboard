import { describe, expect, it } from 'vitest'
import { config } from '@/proxy'

const patterns = (Array.isArray(config.matcher) ? config.matcher : [config.matcher]).map(
  (pattern: string) => new RegExp(`^${pattern}$`),
)
const matches = (path: string) => patterns.some((pattern) => pattern.test(path))

describe('Clerk Proxy 경로 범위', () => {
  it('보호 API 경로를 포함한다', () => {
    for (const path of [
      '/api/me',
      '/api/me/invitations',
      '/api/organizations',
      '/api/invitations/00000000-0000-4000-8000-000000000301/accept',
      '/api/projects',
      '/api/scenarios',
      '/api/calculations',
      '/api/budget-baselines/00000000-0000-4000-8000-000000000401/approve',
      '/api/public-links/00000000-0000-4000-8000-000000000501/revoke',
      '/api/optimization-experiments',
      '/api/organizations/00000000-0000-4000-8000-000000000201/billing/imports',
      '/api/billing/imports/00000000-0000-4000-8000-000000000701',
      '/api/billing/imports/00000000-0000-4000-8000-000000000701/confirm',
      '/api/projects/00000000-0000-4000-8000-000000000401/actuals',
    ]) {
      expect(matches(path), path).toBe(true)
    }
  })

  it('가격 관리·근거·감사·수동 입력 경로를 보호 경로에 포함한다', () => {
    for (const path of [
      '/api/catalog/change-sets',
      '/api/catalog/change-sets/00000000-0000-4000-8000-000000000601',
      '/api/catalog/change-sets/00000000-0000-4000-8000-000000000601/approve',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000701/summary',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000701/file',
      '/api/catalog/audit',
      '/api/catalog/sources/00000000-0000-4000-8000-000000000501/health',
      '/api/catalog/model-performance/sources/00000000-0000-4000-8000-000000000501/mappings',
      '/api/catalog/model-performance/sources/00000000-0000-4000-8000-000000000501/runs/00000000-0000-4000-8000-000000000801/validate',
      '/api/catalog/model-performance/sources/00000000-0000-4000-8000-000000000501/runs/00000000-0000-4000-8000-000000000801/publish',
      '/api/catalog/model-performance/sources/00000000-0000-4000-8000-000000000501/publications/00000000-0000-4000-8000-000000000901/withdraw',
      '/api/catalog/releases/pub-20260930-abc/withdraw',
      '/api/ingestion/sources',
      '/api/ingestion/imports',
      '/api/ingestion/runs/00000000-0000-4000-8000-000000000801',
    ]) {
      expect(matches(path), path).toBe(true)
    }
  })

  it('공개 조회 API와 웹훅, 화면 경로를 제외한다', () => {
    for (const path of [
      '/api/health',
      '/api/catalog/current',
      '/api/catalog/models',
      '/api/catalog/releases',
      '/api/catalog/releases/2026-06-workbook',
      '/api/shared-revision',
      '/api/webhooks/clerk',
      '/api/benchmarks',
      '/api/benchmarks/00000000-0000-4000-8000-000000000901',
      '/api/benchmarks/selections',
      '/api/internal/ingestion/daily',
      '/',
      '/mix',
      '/sign-in',
    ]) {
      expect(matches(path), path).toBe(false)
    }
  })
})
