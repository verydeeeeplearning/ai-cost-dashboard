import { sql } from 'drizzle-orm'
import type {
  FxPolicy,
  FxPolicyReplaceResult,
  FxPolicyStore,
} from '@/application/platform/ports/fx-revisions'
import type { PlatformDatabase } from './platform-database'

interface PolicyRow {
  readonly fx_revision_id: string | null
  readonly generation: number
}

/**
 * 조직 기본 환율 정책의 DB 저장소다(2C 6-3). 현재 행을 잠그고 예상 개정과 비교한 뒤 바꾸므로, 같은 조직의 동시 변경은
 * 한 요청만 성공한다. 첫 정책은 insert의 고유 충돌로 경쟁을 구분한다. 범위 키는 개정 행에서 읽으며, 다른 조직의 개정은
 * 범위 검사가 거부한다.
 */
export class DrizzleFxPolicyStore implements FxPolicyStore {
  constructor(private readonly database: PlatformDatabase) {}

  async get(organizationId: string): Promise<FxPolicy> {
    const row = await this.current(organizationId, false)
    return { revisionId: row?.fx_revision_id ?? null, generation: row?.generation ?? 0 }
  }

  async replace(
    organizationId: string,
    expectedRevisionId: string | null,
    revisionId: string | null,
    updatedBy: string,
    now: Date,
  ): Promise<FxPolicyReplaceResult> {
    const current = await this.current(organizationId, true)
    const currentRevisionId = current?.fx_revision_id ?? null
    if (!sameId(currentRevisionId, expectedRevisionId)) return { ok: false, currentRevisionId }
    const scopeKey =
      revisionId === null
        ? sql`null`
        : sql`(select scope_key from reference_revisions where id=${revisionId})`
    if (current === null) {
      const inserted = await this.database.execute(sql`insert into organization_fx_policies
          (organization_id,fx_revision_id,fx_scope_key,generation,updated_by,updated_at)
        values (${organizationId},${revisionId},${scopeKey},1,${updatedBy},${now})
        on conflict (organization_id) do nothing
        returning generation`)
      if (inserted.rows.length === 0)
        return {
          ok: false,
          currentRevisionId: (await this.current(organizationId, false))?.fx_revision_id ?? null,
        }
      return { ok: true, generation: 1 }
    }
    const updated = await this.database.execute(sql`update organization_fx_policies
        set fx_revision_id=${revisionId}, fx_scope_key=${scopeKey}, generation=generation+1,
            updated_by=${updatedBy}, updated_at=${now}
      where organization_id=${organizationId}
      returning generation`)
    return { ok: true, generation: Number((updated.rows[0] as unknown as PolicyRow).generation) }
  }

  private async current(organizationId: string, lock: boolean): Promise<PolicyRow | null> {
    const result = await this.database.execute(sql`select fx_revision_id, generation
        from organization_fx_policies where organization_id=${organizationId}
        ${lock ? sql`for update` : sql``}`)
    const row = result.rows[0] as PolicyRow | undefined
    return row === undefined ? null : { ...row, generation: Number(row.generation) }
  }
}

function sameId(left: string | null, right: string | null): boolean {
  return (left ?? '').toLowerCase() === (right ?? '').toLowerCase()
}
