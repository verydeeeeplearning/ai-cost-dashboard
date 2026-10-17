import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import type { PlatformDatabase } from './repositories/platform-database'

export interface ReadonlyQueryRecipe {
  readonly key: string
  readonly statement: SQL
  readonly fields: readonly { name: string; dataTypeID: number }[]
}

/** 값은 변환하지 않고 현재 행·열 타입의 지문만 DB 안에서 계산합니다. */
export async function readReadonlyQueryFingerprints(
  database: PlatformDatabase,
  recipes: readonly ReadonlyQueryRecipe[],
) {
  const results = new Map<string, string>()
  for (let offset = 0; offset < recipes.length; offset += 32) {
    const chunk = recipes.slice(offset, offset + 32)
    const statement = sql.join(
      chunk.map(
        (recipe, index) => sql`
      select ${index}::int as slot,
        encode(sha256(convert_to(coalesce(json_agg(json_build_array(array[${sql.join(
          recipe.fields.map(
            (field) =>
              sql`pg_typeof(${sql.identifier('warm_row')}.${sql.identifier(field.name)})::text`,
          ),
          sql`, `,
        )}], row_to_json(warm_row)))::text, '[]'), 'UTF8')), 'hex') as fingerprint
      from (${recipe.statement}) as warm_row
    `,
      ),
      sql` union all `,
    )
    const response = await database.execute(statement)
    if (response.rows.length !== chunk.length) throw new Error('읽기 묶음의 응답 수가 다릅니다.')
    const slots = new Set<number>()
    for (const row of response.rows) {
      const index = Number(row.slot),
        recipe = chunk[index]
      if (
        !recipe ||
        slots.has(index) ||
        typeof row.fingerprint !== 'string' ||
        !/^[a-f0-9]{64}$/.test(row.fingerprint)
      )
        throw new Error('읽기 묶음의 응답 참조가 다릅니다.')
      slots.add(index)
      results.set(recipe.key, row.fingerprint)
    }
  }
  return results
}
