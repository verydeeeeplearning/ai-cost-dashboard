import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createProjectHttpFixture } from '../../support/project-http'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createPublicLinkApiRoutes } from '@/infrastructure/http/routes/public-link-api'
import { callRoute } from '../../support/http'

/** 이전 스키마의 열만 비교해 새 메타데이터와 기존 자료 변경을 구분한다. */
describe('0007 발행 기반으로 기존 2B 자료 업그레이드', () => {
  const clients: PGlite[] = []
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()))
  })
  it('기존 개정·결과·승인·공개 링크·감사의 모든 원래 열과 해시를 유지한다', async () => {
    const f = await createProjectHttpFixture()
    clients.push(f.database.client)
    const project = await f.project()
    const saved = await f.scenario(project.id)
    expect(
      (
        await callRoute(
          createBudgetApiRoutes(f.deps).F2,
          f.request('/api/projects/' + project.id + '/budget-baselines', 'POST', {
            runId: saved.run.id,
            reason: '업그레이드 시험 승인',
            expectedCurrentBaselineId: null,
          }),
          { projectId: project.id },
        )
      ).status,
    ).toBe(201)
    expect(
      (
        await callRoute(
          createPublicLinkApiRoutes({
            ...f.deps,
            tokens: { randomToken: async () => 'U'.repeat(43) },
          }).G2,
          f.request('/api/scenario-revisions/' + saved.revision.id + '/public-links', 'POST', {
            acknowledged: true,
          }),
          { revisionId: saved.revision.id },
        )
      ).status,
    ).toBe(201)

    const old = new PGlite()
    clients.push(old)
    await old.waitReady
    for (const file of readdirSync('drizzle')
      .filter((name) => /^000[0-6]_.*\.sql$/.test(name))
      .sort())
      await old.exec(readFileSync('drizzle/' + file, 'utf8'))
    const columns = (
      await old.query<{ table_name: string; column_name: string }>(
        "select table_name,column_name from information_schema.columns where table_schema='public' order by table_name,ordinal_position",
      )
    ).rows
    const tables = [...new Set(columns.map((row) => row.table_name))]
    const order = [
      'users',
      'organizations',
      'reference_releases',
      'model_catalogs',
      'projects',
      'scenarios',
      'scenario_revisions',
      'calculation_runs',
      'budget_baselines',
      'public_links',
    ]
    tables.sort(
      (a, b) =>
        (order.includes(a) ? order.indexOf(a) : 99) - (order.includes(b) ? order.indexOf(b) : 99),
    )
    const query = (table: string) =>
      'select to_jsonb(x) as row from (select ' +
      columns
        .filter((column) => column.table_name === table)
        .map((column) => '"' + column.column_name + '"')
        .join(',') +
      ' from "' +
      table +
      '") x'
    await old.transaction(async (tx) => {
      await tx.query('set constraints all deferred')
      for (const table of tables) {
        const rows = (await f.database.client.query<{ row: unknown }>(query(table))).rows
        for (const row of rows)
          await tx.query(
            'insert into "' +
              table +
              '" overriding system value select * from jsonb_populate_record(null::"' +
              table +
              '",$1::jsonb)',
            [row.row],
          )
      }
    })
    const snapshot = async () => {
      const result: Record<string, string[]> = {}
      for (const table of tables)
        result[table] = (await old.query<{ row: unknown }>(query(table))).rows
          .map(({ row }) => canonicalJson(row))
          .sort()
      return result
    }
    const before = await snapshot()
    await old.exec(readFileSync('drizzle/0007_catalog_foundation.sql', 'utf8'))
    expect(await snapshot()).toEqual(before)
    expect(
      (
        await old.query(
          "select current_release_id from catalog_release_heads where scope_key='public'",
        )
      ).rows,
    ).toEqual([{ current_release_id: '2026-06-workbook' }])
    expect(
      (await old.query('select count(*)::int as count from catalog_release_manifests')).rows,
    ).toEqual([{ count: 1 }])
  })
})
