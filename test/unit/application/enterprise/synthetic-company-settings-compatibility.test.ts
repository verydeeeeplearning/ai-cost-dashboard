import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import {
  PrepareSyntheticCompanySettings,
  type SyntheticCompanySettingsDependencies,
} from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import type {
  SyntheticCompanyProfile,
  SyntheticCompanySelection,
  SyntheticCompanySettingsView,
} from '@/application/enterprise/dtos/synthetic-company-settings'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'

const hash = async (text: string) => createHash('sha256').update(text).digest('hex')
const serviceId = '00000000-0000-4000-8000-000000000001'
const definitionId = '00000000-0000-4000-8000-000000000002'
const profile: SyntheticCompanyProfile = {
  key: 'company/customer-support/1',
  version: '1',
  serviceId,
  monitors: [],
  coverage: {
    populationId: 'fixed-population',
    cohortId: 'fixed-cohort',
    definitionRevisionIds: [definitionId],
    targetCount: '100',
    unit: 'configuration',
  },
  commercial: {
    definitionRevisionId: definitionId,
    unit: 'effective_completion',
    period: {
      start: '2026-04-01T00:00:00.000Z',
      end: '2026-05-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
  },
}
const usagePlan: NonNullable<SyntheticCompanyProfile['usagePlan']> = {
  policyVersion: 'synthetic-company-usage-plan/1',
  declaredAt: '2026-03-01T00:00:00.000Z',
  currency: 'USD',
  monthlyAmount: '1200',
  partialScope: 'model_api_usage_only',
}
async function setup(saved: SyntheticCompanyProfile, current: SyntheticCompanyProfile) {
  const stored = {
    settings: { profile: saved, profileHash: await hash(canonicalJson(saved)) },
  } as SyntheticCompanySettingsView
  const service = new PrepareSyntheticCompanySettings({
    capabilities: enterpriseCapabilities({ decisions: true }),
    evidence: { hasher: { sha256Hex: hash } },
    profiles: { get: async () => current },
  } as unknown as SyntheticCompanySettingsDependencies)
  vi.spyOn(service, 'readInSnapshot').mockResolvedValue(stored)
  const tx = {
    measurements: { getOutcomeDefinition: async () => ({ serviceId }) },
  } as unknown as ObservationTransactionalPorts
  const input = { profileKey: profile.key } as SyntheticCompanySelection
  return { stored, service, tx, input, context: {} as RequestContext }
}
it('과거 설정에 새 사용료 계획이 없으면 본문과 hash를 보존하고 새 계획을 채택하지 않습니다', async () => {
  const f = await setup(profile, { ...profile, usagePlan }),
    before = canonicalJson(f.stored)
  await f.service.authorizeReplay(f.context, f.input, f.tx)
  expect(canonicalJson(f.stored)).toBe(before)
  expect(f.stored.settings.profile.usagePlan).toBeUndefined()
})
it('과거 설정의 고정 대상이 달라지면 새 계획 유무와 관계없이 충돌합니다', async () => {
  const f = await setup(profile, {
    ...profile,
    usagePlan,
    coverage: { ...profile.coverage, targetCount: '101' },
  })
  await expect(f.service.authorizeReplay(f.context, f.input, f.tx)).rejects.toMatchObject({
    code: 'IDEMPOTENCY_KEY_REUSED',
  })
})
it('이미 채택한 사용료 계획 금액이 달라지면 기존 선택에 덮어쓰지 않습니다', async () => {
  const f = await setup(
    { ...profile, usagePlan },
    { ...profile, usagePlan: { ...usagePlan, monthlyAmount: '1201' } },
  )
  await expect(f.service.authorizeReplay(f.context, f.input, f.tx)).rejects.toMatchObject({
    code: 'IDEMPOTENCY_KEY_REUSED',
  })
})
