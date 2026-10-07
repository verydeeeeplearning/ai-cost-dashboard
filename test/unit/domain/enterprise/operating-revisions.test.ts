import { describe, expect, it } from 'vitest'
import {
  assertOperatingRecord,
  summarizeOperatingRecord,
} from '@/domain/enterprise/operating-revisions'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'

describe('서버 운영 개정 계약', () => {
  it('같은 계산으로 160000분 기준, 70%와 60%를 다시 계산한다', () => {
    const r = operatingRecordFixture()
    expect(summarizeOperatingRecord(r).time.alternativeMinutes.toString()).toBe('154800')
    expect(
      summarizeOperatingRecord({
        ...r,
        assisted: { ...r.assisted, acceptedFraction: '0.6' },
      }).time.alternativeMinutes.toString(),
    ).toBe('164800')
    expect(summarizeOperatingRecord(r).humanTimeThreshold).toMatchObject({
      interpretation: 'human_time_threshold',
    })
  })
  it('동일 역할 원천을 용량 ID로 복제하지 못한다', () => {
    const r = operatingRecordFixture()
    expect(() =>
      assertOperatingRecord({
        ...r,
        model: {
          ...r.model,
          capacities: [...r.model.capacities, { ...r.model.capacities[0]!, id: 'duplicate' }],
        },
      }),
    ).toThrow()
  })
})
