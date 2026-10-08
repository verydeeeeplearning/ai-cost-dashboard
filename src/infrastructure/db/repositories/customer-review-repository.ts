import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseCustomerReviewRepository,
  EnterpriseCustomerReviewCreation,
} from '@/application/enterprise/ports/customer-review-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  parseCustomerReviewCreation,
  customerReviewFromRow,
} from '@/infrastructure/persistence/customer-review-schema'
import type { PlatformDatabase } from './platform-database'

export class DrizzleCustomerReviewRepository implements EnterpriseCustomerReviewRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private write() {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async lockCommand(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string) {
    this.write()
    // org 행 버전으로 repeatable-read의 오래된 command snapshot을 차단한다. 의미값은 바꾸지 않는다.
    await this.database.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${scope.organizationId + ':customer:' + actorUserId + ':' + logicalCommandId},0))`,
    )
    await this.database.execute(
      sql`update public.organizations set updated_at=updated_at where id=${scope.organizationId}`,
    )
  }
  async findCreation(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string) {
    const found = await this.database.execute(
      sql`select * from public.enterprise_customer_review_creations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and actor_user_id=${actorUserId} and logical_command_id=${logicalCommandId}`,
    )
    return found.rows[0] ? customerReviewFromRow(found.rows[0]) : null
  }
  async insertCreation(input: EnterpriseCustomerReviewCreation) {
    this.write()
    const value = parseCustomerReviewCreation(input),
      review = value.review
    await this.database.execute(
      sql`insert into public.enterprise_customer_review_creations(organization_id,data_mode,id,revision_id,actor_user_id,logical_command_id,request_hash,payload_hash,created_at,payload) values(${value.organizationId},${value.dataMode},${review.id},${review.revisionId},${value.actorUserId},${value.logicalCommandId},${value.requestHash},${review.payloadHash},${new Date(review.createdAt)},${JSON.stringify(review)}::jsonb)`,
    )
  }
  async getById(scope: EnterpriseScope, id: string) {
    const found = await this.database.execute(
      sql`select * from public.enterprise_customer_review_creations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return found.rows[0] ? customerReviewFromRow(found.rows[0]).review : null
  }
}
