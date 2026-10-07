import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import {
  externalDecisionTargetRow,
  parseExternalDecisionTargetRow,
} from '@/infrastructure/persistence/decision-target-schema'
import type { PlatformDatabase } from './platform-database'

const columns = sql`target_type,target_id,resource_revision_id,contract_revision_id,portfolio_revision_id`
const ordered = (targets: readonly DecisionTarget[]) =>
  targets
    .filter((target) => target.type !== 'service')
    .map(externalDecisionTargetRow)
    .toSorted(
      (a, b) =>
        a.target_type.localeCompare(b.target_type) || a.target_id.localeCompare(b.target_id),
    )

/** 구형 DB의 service 경로를 유지하며 신규 외부 링크 DDL 미적용을 명시적으로 거부합니다. */
export async function assertExternalTargetStorageReady(database: PlatformDatabase) {
  const rows = await database.execute(
    sql`select to_regclass('enterprise_decision_case_external_targets') as cases, to_regclass('enterprise_decision_component_external_targets') as components`,
  )
  if (!rows.rows[0]?.cases || !rows.rows[0]?.components)
    throw new PlatformError(
      'UNSUPPORTED_SCHEMA_VERSION',
      '외부 대상의 typed 저장 migration이 필요합니다.',
    )
}
export async function assertCaseTargetRows(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  caseRevisionId: string,
  targets: readonly DecisionTarget[],
) {
  const services = await database.execute(
    sql`select service_id,service_revision_id from enterprise_decision_case_service_targets where case_revision_id=${caseRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by service_id`,
  )
  const expected = targets
    .flatMap((target) =>
      target.type === 'service'
        ? [{ service_id: target.serviceId, service_revision_id: target.serviceRevisionId }]
        : [],
    )
    .toSorted((a, b) => a.service_id.localeCompare(b.service_id))
  if (canonicalJson(services.rows) !== canonicalJson(expected))
    throw new PlatformError('INTEGRITY_VIOLATION')
  // 구형 service 전용 저장소는 새 migration 없이도 읽습니다. SQL insert 트리거가 숨은 외부 링크를 차단합니다.
  if (!targets.some((target) => target.type !== 'service')) return
  await assertExternalTargetStorageReady(database)
  const external = await database.execute(
    sql`select ${columns} from enterprise_decision_case_external_targets where case_revision_id=${caseRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by target_type,target_id`,
  )
  for (const row of external.rows) parseExternalDecisionTargetRow(scope, row)
  if (canonicalJson(external.rows) !== canonicalJson(ordered(targets)))
    throw new PlatformError('INTEGRITY_VIOLATION')
}
export async function insertCaseExternalTarget(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  caseRevisionId: string,
  target: DecisionTarget,
) {
  const row = externalDecisionTargetRow(target)
  await database.execute(
    sql`insert into enterprise_decision_case_external_targets (organization_id,data_mode,case_revision_id,target_type,target_id,resource_revision_id,contract_revision_id,portfolio_revision_id) values (${scope.organizationId},${scope.dataMode},${caseRevisionId},${row.target_type},${row.target_id},${row.resource_revision_id},${row.contract_revision_id},${row.portfolio_revision_id})`,
  )
}
export async function insertComponentExternalTarget(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  alternativeRevisionId: string,
  componentId: string,
  target: DecisionTarget,
) {
  const row = externalDecisionTargetRow(target)
  await database.execute(
    sql`insert into enterprise_decision_component_external_targets (organization_id,data_mode,alternative_revision_id,component_id,target_type,target_id,resource_revision_id,contract_revision_id,portfolio_revision_id) values (${scope.organizationId},${scope.dataMode},${alternativeRevisionId},${componentId},${row.target_type},${row.target_id},${row.resource_revision_id},${row.contract_revision_id},${row.portfolio_revision_id})`,
  )
}
export async function assertComponentExternalTargetRows(
  database: PlatformDatabase,
  value: AlternativeRevision,
) {
  if (
    !value.components.some(
      (component) => component.target !== null && component.target.type !== 'service',
    )
  )
    return
  const result = await database.execute(
    sql`select component_id,${columns} from enterprise_decision_component_external_targets where alternative_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} order by component_id`,
  )
  const expected = value.components
    .flatMap((component) =>
      component.target !== null && component.target.type !== 'service'
        ? [{ component_id: component.id, ...externalDecisionTargetRow(component.target) }]
        : [],
    )
    .toSorted((a, b) => a.component_id.localeCompare(b.component_id))
  for (const row of result.rows) {
    const { component_id, ...target } = row
    if (typeof component_id !== 'string') throw new PlatformError('INTEGRITY_VIOLATION')
    parseExternalDecisionTargetRow(value, target)
  }
  if (canonicalJson(result.rows) !== canonicalJson(expected))
    throw new PlatformError('INTEGRITY_VIOLATION')
}
