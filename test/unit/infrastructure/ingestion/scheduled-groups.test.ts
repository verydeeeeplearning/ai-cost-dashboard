import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AGGREGATORS } from '@/application/platform/catalog/cross-check-aggregators'
import { REGISTERED_CONNECTORS } from '@/infrastructure/ingestion/registered-source-connectors'
import {
  createAggregatorFeeds,
  INGESTION_GROUP_SCHEDULES,
  ingestionCronEntries,
  sourceGroupOf,
} from '@/infrastructure/ingestion/scheduled-groups'

describe('출처 그룹과 예약 시각(2D 7-4, Task 7.13)', () => {
  it('등록 커넥터의 모든 출처 그룹에 하루 1회 예약 시각이 있고, 그룹마다 시각이 다르다', () => {
    // Arrange
    const groups = new Set(REGISTERED_CONNECTORS.map(({ group }) => group))

    // Act
    const scheduled = INGESTION_GROUP_SCHEDULES.map(({ group }) => group)
    const minutes = INGESTION_GROUP_SCHEDULES.map(({ schedule }) => schedule.split(' ')[0])

    // Assert
    expect(new Set(scheduled)).toEqual(groups)
    expect(new Set(minutes).size).toBe(minutes.length)
    for (const { schedule } of INGESTION_GROUP_SCHEDULES)
      expect(schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/)
    expect(sourceGroupOf('openrouter-models')).toBe('aggregators')
    expect(sourceGroupOf('manual_upload')).toBeNull()
  })

  it('예약 작업 항목은 그룹별 I6 경로이고, vercel.json에 수집 예약 작업이 있으면 같은 항목이어야 한다', () => {
    // Arrange
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      crons?: { path: string; schedule: string }[]
    }

    // Act
    const entries = ingestionCronEntries()
    const configured = (vercel.crons ?? []).filter(({ path }) =>
      path.startsWith('/api/internal/ingestion/'),
    )

    // Assert
    expect(entries).toContainEqual({
      path: '/api/internal/ingestion/daily?group=aggregators',
      schedule: INGESTION_GROUP_SCHEDULES.find(({ group }) => group === 'aggregators')!.schedule,
    })
    // 예약 작업 추가는 사용자 승인 뒤 vercel.json에 반영한다. 반영 전에는 수집 예약 작업이 없다.
    if (configured.length > 0) expect(configured).toEqual(entries)
  })

  it('집계기 4곳의 수집 어댑터를 등록부의 요청 범위로 만든다', () => {
    // Act
    const feeds = createAggregatorFeeds()

    // Assert
    expect(feeds.map(({ aggregator }) => aggregator).sort()).toEqual([...AGGREGATORS].sort())
  })
})
