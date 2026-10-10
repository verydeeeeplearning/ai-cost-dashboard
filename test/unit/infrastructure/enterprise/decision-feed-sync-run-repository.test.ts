import { describe, expect, it, vi } from 'vitest'
import { DrizzleDecisionFeedSyncRunRepository } from '@/infrastructure/db/repositories/decision-feed-sync-run-repository'
import { DrizzleDecisionFactRepository } from '@/infrastructure/db/repositories/decision-fact-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const id = '00000000-0000-4000-8000-000000000111'
const instant = '2026-10-10T00:00:00.123Z'
const date = new Date(instant)
const database = (row: object) =>
  ({ execute: vi.fn(async () => ({ rows: [row] })) }) as unknown as PlatformDatabase
describe('PostgreSQL Date 값의 수집 시각 정밀도', () => {
  it('실행 요청의 through·생성·완료 시각에서 밀리초를 보존한다', async () => {
    const db = database({
      id,
      organization_id: scope.organizationId,
      data_mode: 'demo',
      command_id: id,
      requested_by: id,
      request_hash: 'a'.repeat(64),
      through: date,
      retry_failed: false,
      generator_version: 'test/1',
      policy_version: 'test/1',
      created_at: date,
      updated_at: date,
      state: 'completed',
      attempt: 1,
      lease_generation: 1,
      lease_owner: null,
      lease_until: null,
      finished_at: date,
      outcome: 'checked',
      receipt_ids: [],
      error_code: null,
    })
    expect(await new DrizzleDecisionFeedSyncRunRepository(db).get(scope, id)).toMatchObject({
      through: instant,
      createdAt: instant,
      finishedAt: instant,
    })
  })
  it('수집 receipt의 관측·확인·요청 경계에서 밀리초를 보존한다', async () => {
    const db = database({
      id,
      organization_id: scope.organizationId,
      data_mode: 'demo',
      source_id: 'demo-feed',
      batch_hash: 'a'.repeat(64),
      status: 'applied',
      generation: 1,
      accepted_count: 0,
      duplicate_count: 0,
      rejected_count: 0,
      input_cursor: null,
      next_cursor: null,
      watermark: date,
      data_through: date,
      received_at: date,
      rejection_code: null,
      retry_after: null,
      requested_through: date,
      manifest: { hasMore: false },
    })
    expect(
      await new DrizzleDecisionFactRepository(db).getReceipt(scope, 'demo-feed', id),
    ).toMatchObject({ requestedThrough: instant, receivedAt: instant, watermark: instant })
  })
})
