import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'
import {
  createPgliteBackup,
  decryptBackup,
  encryptBackup,
  restoreBackup,
} from '@/infrastructure/db/backup'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createPublicLinkApiRoutes } from '@/infrastructure/http/routes/public-link-api'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'

const passphrase = 'local backup test passphrase only 2026'
describe('암호화한 SQL 백업의 격리 복원', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())
  it('계산 테이블이 없는 초기 운영 스키마도 복원할 수 있다', async () => {
    const original = new PGlite()
    try {
      await original.exec(readFileSync('drizzle/0000_foundation.sql', 'utf8'))
      const archive = await createPgliteBackup(original, passphrase)
      const snapshot = await restoreBackup(archive, passphrase)
      expect(snapshot.tables.some((table) => table.name === 'calculation_runs')).toBe(false)
    } finally {
      await original.close()
    }
  })
  it('실행·기준정보·승인·공개 링크·구성원과 감사 기록의 행·해시·관계를 복원한다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id)
    const approved = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: saved.run.id,
        reason: '백업 확인 승인',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(approved.status).toBe(201)
    const issued = await callRoute(
      createPublicLinkApiRoutes({ ...f.deps, tokens: { randomToken: async () => 'E'.repeat(43) } })
        .G2,
      f.request(`/api/scenario-revisions/${saved.revision.id}/public-links`, 'POST', {
        acknowledged: true,
      }),
      { revisionId: saved.revision.id },
    )
    expect(issued.status).toBe(201)
    const archive = await createPgliteBackup(f.database.client, passphrase)
    const payload = decryptBackup(archive, passphrase)
    expect(payload.sql).not.toContain('E'.repeat(43))
    const snapshot = await restoreBackup(archive, passphrase)
    expect(snapshot).toEqual(payload.snapshot)
    for (const table of [
      'calculation_runs',
      'reference_releases',
      'budget_baselines',
      'public_links',
      'memberships',
      'audit_events',
    ])
      expect(snapshot.tables.find((item) => item.name === table)!.count).toBeGreaterThan(0)
    mkdirSync('output/playwright', { recursive: true })
    writeFileSync('output/playwright/phase7-backup.aicdb', archive)
    writeFileSync(
      'output/playwright/phase7-backup-check.json',
      JSON.stringify(
        {
          verified: true,
          sha256: createHash('sha256').update(archive).digest('hex'),
          tables: snapshot.tables.map(({ schema, name, count }) => ({ schema, name, count })),
        },
        null,
        2,
      ),
    )

    const corrupt = {
      ...payload,
      snapshot: {
        ...payload.snapshot,
        tables: payload.snapshot.tables.map((table, index) =>
          index === 0 ? { ...table, count: table.count + 1 } : table,
        ),
      },
    }
    await expect(restoreBackup(encryptBackup(corrupt, passphrase), passphrase)).rejects.toThrow()
    await expect(
      restoreBackup(
        encryptBackup(
          { ...payload, snapshot: { ...payload.snapshot, constraintsHash: '0'.repeat(64) } },
          passphrase,
        ),
        passphrase,
      ),
    ).rejects.toThrow()
  })
})
