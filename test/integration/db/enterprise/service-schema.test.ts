import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const serviceId = '00000000-0000-4000-8000-000000000901'
const revisionId = '00000000-0000-4000-8000-000000000902'

describe('전사 업무 개정의 DB 소유·불변 제약', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    await database.client.query(
      `insert into business_services
      (id,organization_id,data_mode,created_by) values ($1,$2,'demo',$3)`,
      [serviceId, ORG_ID, USER_ID],
    )
  })
  afterEach(async () => database.close())

  const addRevision = (database: TestDatabase, org = ORG_ID, mode = 'demo', id = revisionId) =>
    database.client.query(
      `insert into business_service_revisions
     (id,organization_id,service_id,data_mode,revision_no,parent_revision_id,schema_version,
      payload_hash,name,lifecycle_state,period_start,period_end,payload,created_by)
     values ($1,$2,$3,$4,1,null,1,repeat('a',64),'문의 응대','proposed',
      '2026-10-01T00:00:00Z','2027-01-01T00:00:00Z','{}'::jsonb,$5)`,
      [id, org, serviceId, mode, USER_ID],
    )

  it('같은 조직·모드의 개정을 저장하고 head를 같은 부모에만 연결한다', async () => {
    await addRevision(database)
    await database.client.query(
      'update business_services set current_revision_id=$1,generation=1 where id=$2',
      [revisionId, serviceId],
    )
    const head = await database.client.query(
      'select current_revision_id,generation from business_services where id=$1',
      [serviceId],
    )
    expect(head.rows).toEqual([{ current_revision_id: revisionId, generation: 1 }])
    await expect(
      database.client.query(
        'update business_services set current_revision_id=$1,generation=2 where id=$2',
        [USER_ID, serviceId],
      ),
    ).rejects.toThrow()
  })

  it('다른 조직·자료 모드의 개정과 중복 번호를 SQL에서도 거부한다', async () => {
    await expect(addRevision(database, SECOND_ORG_ID)).rejects.toThrow()
    await expect(addRevision(database, ORG_ID, 'customer')).rejects.toThrow()
    await addRevision(database)
    await expect(addRevision(database, ORG_ID, 'demo', USER_ID)).rejects.toThrow()
  })

  it('확정 개정의 수정·삭제와 identity 자료 모드 변경을 거부한다', async () => {
    await addRevision(database)
    await expect(
      database.client.query('update business_service_revisions set name=$1 where id=$2', [
        '변경',
        revisionId,
      ]),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from business_service_revisions where id=$1', [revisionId]),
    ).rejects.toThrow()
    await expect(
      database.client.query("update business_services set data_mode='customer' where id=$1", [
        serviceId,
      ]),
    ).rejects.toThrow()
  })

  it('동일 부모의 직전 개정 없이 후속 번호를 저장하지 못한다', async () => {
    await addRevision(database)
    await expect(
      database.client.query(
        `insert into business_service_revisions
     (id,organization_id,service_id,data_mode,revision_no,parent_revision_id,schema_version,
      payload_hash,name,lifecycle_state,period_start,period_end,payload,created_by)
     values ($1,$2,$3,'demo',2,$4,1,repeat('b',64),'개정','proposed',
      '2026-10-01T00:00:00Z','2027-01-01T00:00:00Z','{}'::jsonb,$5)`,
        [USER_ID, ORG_ID, serviceId, serviceId, USER_ID],
      ),
    ).rejects.toThrow()
  })
})
