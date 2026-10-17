import { describe, expect, it } from 'vitest'
import { serviceOutcomeSaveBodySchema } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import { workloadRequirementRevisionSchema } from '@/infrastructure/persistence/enterprise-measurement-schema'

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const fields = {
  definitionRevisionId: uid(3),
  status: 'complete',
  unit: 'item',
  populationId: 'cohort-1',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'Asia/Seoul' },
  minimumQualityScore: '0.9',
  maximumE2eMs: '1000',
  maximumAttempts: 2,
}
const supplyChain = {
  format: 'workload-supply-chain-requirement',
  version: 1,
  languages: ['ko'],
  capabilities: ['tool_calling'],
  minimumContextTokens: 16000,
  policy: {
    processingRegions: ['KR'],
    storageRegions: ['KR'],
    maximumRetentionDays: 30,
    allowsTraining: false,
    requiresTenantIsolation: true,
    allowedLicenses: ['commercial'],
  },
}
const legacy = { dataMode: 'demo', kind: 'requirement', parentRevisionId: null, fields }

describe('기존 요구 HTTP의 명시 공급 조건 분기', () => {
  it('구형 strict 본문을 보존하고 새 조건은 명시 버전에서만 허용합니다', () => {
    expect(serviceOutcomeSaveBodySchema.parse(legacy)).toEqual(legacy)
    expect(
      serviceOutcomeSaveBodySchema.safeParse({ ...legacy, fields: { ...fields, supplyChain } })
        .success,
    ).toBe(false)
    const next = {
      ...legacy,
      contractVersion: 'token-supply-chain/1',
      fields: { ...fields, supplyChain },
    }
    expect(serviceOutcomeSaveBodySchema.parse(next)).toEqual(next)
    expect(
      serviceOutcomeSaveBodySchema.safeParse({ ...next, contractVersion: 'token-supply-chain/2' })
        .success,
    ).toBe(false)
    expect(serviceOutcomeSaveBodySchema.safeParse({ ...next, fields }).success).toBe(false)
  })
  it('새 필드도 서버 메타데이터·자유 JSON·중복 요구를 받지 않습니다', () => {
    const next = {
      ...legacy,
      contractVersion: 'token-supply-chain/1',
      fields: { ...fields, supplyChain },
    }
    for (const invalid of [
      { ...next, fields: { ...next.fields, createdBy: uid(2) } },
      { ...next, fields: { ...next.fields, supplyChain: { ...supplyChain, score: 1 } } },
      {
        ...next,
        fields: { ...next.fields, supplyChain: { ...supplyChain, languages: ['ko', 'ko'] } },
      },
    ])
      expect(serviceOutcomeSaveBodySchema.safeParse(invalid).success).toBe(false)
  })
  it('명시 합격률 기준은 개별 점수 필드와 분리하며 0~1만 허용합니다', () => {
    const criteria = { ...supplyChain, minimumQualityPassRate: '0.7', minimumSloPassRate: '0.99' }
    const next = {
      ...legacy,
      contractVersion: 'token-supply-chain/1',
      fields: { ...fields, supplyChain: criteria },
    }
    expect(serviceOutcomeSaveBodySchema.parse(next)).toEqual(next)
    expect(
      serviceOutcomeSaveBodySchema.safeParse({
        ...next,
        fields: { ...next.fields, supplyChain: { ...criteria, minimumQualityPassRate: '1.01' } },
      }).success,
    ).toBe(false)
    expect(serviceOutcomeSaveBodySchema.parse(legacy).fields).not.toHaveProperty('supplyChain')
  })
  it('저장 parser는 구형 hash 입력의 필드 구성을 바꾸지 않습니다', () => {
    const revision = {
      ...fields,
      organizationId: uid(1),
      dataMode: 'demo',
      id: uid(6),
      entityId: uid(7),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: '2026-10-13T00:00:00Z',
      createdBy: uid(2),
      serviceId: uid(5),
    }
    expect(workloadRequirementRevisionSchema.parse(revision)).toEqual(revision)
    expect(workloadRequirementRevisionSchema.parse({ ...revision, supplyChain })).toEqual({
      ...revision,
      supplyChain,
    })
  })
})
