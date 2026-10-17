import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { sql } from 'drizzle-orm'
import type { DecisionCaseRepository } from '@/application/enterprise/ports/decision-case-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionCase, DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { assertEnterpriseUuid, type EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  alternativeRevisionSchema,
  decisionCaseSchema,
  decisionCaseRevisionSchema,
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
  serializeAlternativeRevision,
} from '@/infrastructure/persistence/decision-case-schema'
import { DrizzleEnterpriseFixedReferenceReader } from './enterprise-fixed-reference-reader'
import {
  DrizzleDecisionTargetReader,
  assertExternalTargetCompatibility,
} from './decision-target-reader'
import {
  assertCaseTargetRows,
  assertExternalTargetStorageReady,
  assertComponentExternalTargetRows,
  insertCaseExternalTarget,
  insertComponentExternalTarget,
} from './decision-target-storage'
import { DrizzleEnterpriseMeasurementRepository } from './enterprise-measurement-repository'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import type { PlatformDatabase } from './platform-database'

type Row = Record<string, unknown>
type AlternativeChildRows = { components: Row[]; classifications: Row[]; costs: Row[] }
const iso = (value: unknown) => new Date(value as Date | string).toISOString()
const sameId = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const optionalId = (a: unknown, b: unknown) => (a === null || b === null ? a === b : sameId(a, b))
const sameScope = (scope: EnterpriseScope, value: EnterpriseScope) =>
  sameId(scope.organizationId, value.organizationId) && scope.dataMode === value.dataMode

export class DrizzleDecisionCaseRepository implements DecisionCaseRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write(): void {
    if (!this.inWriteTransaction)
      throw new Error('안건 쓰기는 쓰기 트랜잭션 안에서만 사용할 수 있습니다.')
  }
  private limit(value: number): void {
    if (!Number.isSafeInteger(value) || value < 1 || value > 100)
      throw new PlatformError('VALIDATION_FAILED')
  }
  private async policyReferences(
    value: DecisionCaseRevision | AlternativeRevision,
    targets: DecisionCaseRevision['targets'],
    writing: boolean,
  ): Promise<void> {
    const failure = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
    const missing = () => new PlatformError(writing ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION')
    const samePeriod = (period: DecisionCaseRevision['period']) =>
      period.timeZone === value.period.timeZone &&
      Date.parse(period.start) === Date.parse(value.period.start) &&
      Date.parse(period.end) === Date.parse(value.period.end)
    const containsService = (serviceId: string) =>
      targets.some((target) => target.type === 'service' && sameId(target.serviceId, serviceId))
    const measurements = new DrizzleEnterpriseMeasurementRepository(this.database)
    const definition =
      value.outcomeDefinitionRevisionId === null
        ? null
        : await measurements.getOutcomeDefinition(value, value.outcomeDefinitionRevisionId)
    if (value.outcomeDefinitionRevisionId !== null && definition === null) throw missing()
    if (
      definition !== null &&
      (!containsService(definition.serviceId) || !samePeriod(definition.period))
    )
      throw failure()
    if (
      definition !== null &&
      'outcome' in value &&
      value.outcome.status === 'calculated' &&
      definition.status !== 'complete'
    )
      throw failure()
    if (
      definition !== null &&
      'outcome' in value &&
      value.outcome.status === 'calculated' &&
      definition.status !== 'complete'
    )
      throw failure()
    if (value.requirementRevisionId !== null) {
      const requirement = await measurements.getRequirement(value, value.requirementRevisionId)
      if (requirement === null) throw missing()
      if (
        !containsService(requirement.serviceId) ||
        !samePeriod(requirement.period) ||
        requirement.status !== 'complete' ||
        requirement.status !== 'complete' ||
        definition === null ||
        !sameId(requirement.definitionRevisionId, definition.id)
      )
        throw failure()
    }
    if ('targets' in value) {
      if (value.reviewPolicyRevisionId !== null)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      if (value.costBoundaryRevisionId !== null) {
        const boundary = await new DrizzleCostLedgerRepository(this.database).getBoundaryRevision(
          value,
          value.costBoundaryRevisionId,
        )
        if (boundary === null) throw missing()
        const target = boundary.target
        if (
          !samePeriod(boundary.period) ||
          boundary.reportingCurrency !== value.currency ||
          boundary.recognitionBasis !==
            (value.costBasis === 'cash' ? 'nominal_cash' : value.costBasis) ||
          target.type !== 'service' ||
          !targets.some(
            (candidate) =>
              candidate.type === 'service' &&
              sameId(candidate.serviceId, target.serviceId) &&
              sameId(candidate.serviceRevisionId, target.serviceRevisionId),
          )
        )
          throw failure()
      }
    }
  }
  private metadata(
    row: Row,
    revision: EnterpriseRevision & EnterpriseScope,
    owner: string,
  ): boolean {
    return (
      sameId(row.id, revision.id) &&
      sameId(row.organization_id, revision.organizationId) &&
      sameId(row[owner], revision.entityId) &&
      row.data_mode === revision.dataMode &&
      row.revision_no === revision.revisionNo &&
      optionalId(row.parent_revision_id, revision.parentRevisionId) &&
      row.schema_version === revision.schemaVersion &&
      row.payload_hash === revision.payloadHash &&
      sameId(row.created_by, revision.createdBy) &&
      Date.parse(iso(row.created_at)) === Date.parse(revision.createdAt)
    )
  }
  private period(row: Row, period: DecisionCaseRevision['period']): boolean {
    return (
      Date.parse(iso(row.period_start)) === Date.parse(period.start) &&
      Date.parse(iso(row.period_end)) === Date.parse(period.end) &&
      row.time_zone === period.timeZone
    )
  }
  async insert(identity: DecisionCase): Promise<void> {
    this.write()
    const value = decisionCaseSchema.parse(identity)
    if (value.currentRevisionId !== null || value.generation !== 0)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_decision_cases (id,organization_id,data_mode,current_revision_id,generation,created_at,updated_at,created_by,archived_at) values (${value.id},${value.organizationId},${value.dataMode},null,0,${new Date(value.createdAt)},${new Date(value.updatedAt)},${value.createdBy},${value.archivedAt === null ? null : new Date(value.archivedAt)})`,
    )
  }
  async getById(scope: EnterpriseScope, caseId: string): Promise<DecisionCase | null> {
    const result = await this.database.execute(
      sql`select * from enterprise_decision_cases where id=${caseId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = result.rows[0]
    if (!row) return null
    return decisionCaseSchema.parse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      createdBy: row.created_by,
      archivedAt: row.archived_at === null ? null : iso(row.archived_at),
    })
  }
  async list(
    scope: EnterpriseScope,
    input: {
      readonly limit: number
      readonly after?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly DecisionCase[]> {
    this.limit(input.limit)
    const result = await this.database.execute(
      sql`select id from enterprise_decision_cases where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} ${input.after === undefined ? sql`` : sql`and (updated_at,id)<(${new Date(input.after.updatedAt)},${input.after.id}::uuid)`} order by updated_at desc,id desc limit ${input.limit}`,
    )
    const values = await Promise.all(result.rows.map((row) => this.getById(scope, String(row.id))))
    return values.filter((value): value is DecisionCase => value !== null)
  }
  private async readCase(row: Row): Promise<DecisionCaseRevision> {
    return memoReadonlyFixedProof(
      this.database,
      'decision_case',
      {
        organizationId: row.organization_id,
        dataMode: row.data_mode,
        row,
      },
      () => this.readCaseProof(row),
    )
  }
  private async readCaseProof(row: Row): Promise<DecisionCaseRevision> {
    const parsed = decisionCaseRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    if (
      !this.metadata(row, value, 'case_id') ||
      computeDecisionCaseRevisionHash(value) !== value.payloadHash ||
      !this.period(row, value.period) ||
      row.name !== value.name ||
      row.state !== value.state ||
      row.currency !== value.currency ||
      row.cost_basis !== value.costBasis ||
      !optionalId(row.baseline_alternative_revision_id, value.baselineAlternativeRevisionId) ||
      !optionalId(row.outcome_definition_revision_id, value.outcomeDefinitionRevisionId) ||
      !optionalId(row.requirement_revision_id, value.requirementRevisionId) ||
      !optionalId(row.cost_boundary_revision_id, value.costBoundaryRevisionId) ||
      !optionalId(row.review_policy_revision_id, value.reviewPolicyRevisionId) ||
      (row.deadline === null
        ? value.deadline !== null
        : value.deadline === null || Date.parse(iso(row.deadline)) !== Date.parse(value.deadline))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = await this.database.execute(
      sql`select alternative_revision_id,display_order from enterprise_decision_case_alternatives where case_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} order by display_order`,
    )
    if (
      canonicalJson(refs.rows) !==
      canonicalJson(
        value.alternativeRevisionIds.map((id, index) => ({
          alternative_revision_id: id,
          display_order: index,
        })),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await assertCaseTargetRows(this.database, value, value.id, value.targets)
    await this.validateTargets(value, value.targets, value.period, value.currency, false)
    await this.policyReferences(value, value.targets, false)
    return value
  }
  async getRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<DecisionCaseRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_decision_case_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return rows.rows[0] === undefined ? null : this.readCase(rows.rows[0])
  }
  async listRevisions(
    scope: EnterpriseScope,
    caseId: string,
    limit: number,
  ): Promise<readonly DecisionCaseRevision[]> {
    this.limit(limit)
    const result = await this.database.execute(
      sql`select * from enterprise_decision_case_revisions where case_id=${caseId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by revision_no desc limit ${limit}`,
    )
    return Promise.all(result.rows.map((row) => this.readCase(row)))
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<DecisionCaseRepository['saveRevision']>[1],
  ): Promise<boolean> {
    this.write()
    const result = await this.database.execute(
      sql`select * from enterprise_decision_cases where id=${input.caseId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    const identity = result.rows[0]
    if (!identity) throw new PlatformError('NOT_FOUND')
    if (
      identity.generation !== input.expectedGeneration ||
      !optionalId(identity.current_revision_id, input.expectedRevisionId)
    )
      return false
    const value = decisionCaseRevisionSchema.parse(input.revision)
    if (!sameScope(scope, value) || !sameId(value.entityId, input.caseId))
      throw new PlatformError('NOT_FOUND')
    if (
      value.revisionNo !== input.expectedGeneration + 1 ||
      !optionalId(value.parentRevisionId, input.expectedRevisionId)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (computeDecisionCaseRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.validateTargets(scope, value.targets, value.period, value.currency, true)
    await this.policyReferences(value, value.targets, true)
    await this.database.execute(
      sql`insert into enterprise_decision_case_revisions (id,organization_id,case_id,data_mode,revision_no,parent_revision_id,schema_version,payload_hash,name,state,baseline_alternative_revision_id,outcome_definition_revision_id,requirement_revision_id,cost_boundary_revision_id,review_policy_revision_id,period_start,period_end,time_zone,currency,cost_basis,deadline,payload,created_at,created_by) values (${value.id},${scope.organizationId},${value.entityId},${scope.dataMode},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${value.name},${value.state},${value.baselineAlternativeRevisionId},${value.outcomeDefinitionRevisionId},${value.requirementRevisionId},${value.costBoundaryRevisionId},${value.reviewPolicyRevisionId},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.currency},${value.costBasis},${value.deadline === null ? null : new Date(value.deadline)},${JSON.stringify(value)}::jsonb,${new Date(value.createdAt)},${value.createdBy})`,
    )
    for (const [index, id] of value.alternativeRevisionIds.entries())
      await this.database.execute(
        sql`insert into enterprise_decision_case_alternatives (organization_id,case_revision_id,data_mode,alternative_revision_id,display_order) values (${scope.organizationId},${value.id},${scope.dataMode},${id},${index})`,
      )
    for (const target of value.targets)
      if (target.type === 'service')
        await this.database.execute(
          sql`insert into enterprise_decision_case_service_targets (organization_id,case_revision_id,data_mode,service_id,service_revision_id) values (${scope.organizationId},${value.id},${scope.dataMode},${target.serviceId},${target.serviceRevisionId})`,
        )
    for (const target of value.targets)
      if (target.type !== 'service')
        await insertCaseExternalTarget(this.database, scope, value.id, target)
    await this.database.execute(
      sql`update enterprise_decision_cases set current_revision_id=${value.id},generation=generation+1,updated_at=${new Date(value.createdAt)} where id=${input.caseId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return true
  }
  private async validateTargets(
    scope: EnterpriseScope,
    targets: DecisionCaseRevision['targets'],
    period: DecisionCaseRevision['period'],
    currency: string,
    writing: boolean,
  ): Promise<void> {
    if (targets.some((target) => target.type !== 'service'))
      await assertExternalTargetStorageReady(this.database)
    const reader = new DrizzleDecisionTargetReader(this.database)
    for (const target of targets) {
      try {
        const ref = await reader.readRevision(scope, target)
        if (!ref) throw new PlatformError('NOT_FOUND')
        assertExternalTargetCompatibility(ref, period, currency)
      } catch (error) {
        if (!writing) throw new PlatformError('INTEGRITY_VIOLATION')
        throw error
      }
    }
  }
  private async validateComponentRefs(
    scope: EnterpriseScope,
    value: AlternativeRevision,
    caseValue: DecisionCaseRevision,
  ): Promise<void> {
    for (const component of value.components) {
      const target = component.target
      if (target !== null) {
        await this.validateTargets(scope, [target], value.period, value.currency, true)
        if (!caseValue.targets.some((ref) => canonicalJson(ref) === canonicalJson(target)))
          throw new PlatformError('NOT_FOUND')
      }
      const run = component.execution
      if (run !== null) {
        if (run.kind !== 'calculation_run')
          throw new PlatformError(
            'UNSUPPORTED_SCHEMA_VERSION',
            '현재 고정 계산 실행의 분류 근거가 필요합니다.',
          )
        const packet = await new DrizzleEnterpriseFixedReferenceReader(
          this.database,
        ).readCalculationRun(scope, run)
        if (
          packet.classification.status !== 'classified' ||
          run.classificationBindingRevisionIds === undefined
        )
          throw new PlatformError(
            'UNSUPPORTED_SCHEMA_VERSION',
            '기존 계산의 고정 분류 근거가 필요합니다.',
          )
        if (packet.classification.dataMode !== scope.dataMode)
          throw new PlatformError('DATA_MODE_MISMATCH')
        if (packet.classification.syntheticDependency && !value.syntheticDependency)
          throw new PlatformError('VALIDATION_FAILED', '합성 계산 의존 표시를 제거할 수 없습니다.')
      }
    }
  }
  async saveAlternative(scope: EnterpriseScope, revision: AlternativeRevision): Promise<void> {
    this.write()
    const value = alternativeRevisionSchema.parse(revision)
    if (!sameScope(scope, value)) throw new PlatformError('NOT_FOUND')
    if (computeAlternativeRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const caseValue = await this.getRevision(scope, value.caseRevisionId)
    if (!caseValue || !caseValue.alternativeRevisionIds.some((id) => sameId(id, value.id)))
      throw new PlatformError('NOT_FOUND')
    await this.policyReferences(value, caseValue.targets, true)
    await this.validateComponentRefs(scope, value, caseValue)
    const previous = await this.database.execute(
      sql`select * from enterprise_decision_alternatives where id=${value.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    if (previous.rows[0] === undefined) {
      if (value.revisionNo !== 1 || value.parentRevisionId !== null)
        throw new PlatformError('NOT_FOUND')
      await this.database.execute(
        sql`insert into enterprise_decision_alternatives (id,organization_id,case_id,data_mode,created_at,created_by) values (${value.entityId},${scope.organizationId},${caseValue.entityId},${scope.dataMode},${new Date(value.createdAt)},${value.createdBy})`,
      )
    } else if (!sameId(previous.rows[0].case_id, caseValue.entityId))
      throw new PlatformError('NOT_FOUND')
    await this.database.execute(
      sql`insert into enterprise_decision_alternative_revisions (id,organization_id,alternative_id,case_revision_id,data_mode,revision_no,parent_revision_id,schema_version,payload_hash,name,change_type,currency,period_start,period_end,time_zone,outcome_definition_revision_id,requirement_revision_id,synthetic_dependency,payload,created_at,created_by) values (${value.id},${scope.organizationId},${value.entityId},${value.caseRevisionId},${scope.dataMode},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${value.name},${value.changeType},${value.currency},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.outcomeDefinitionRevisionId},${value.requirementRevisionId},${value.syntheticDependency},${JSON.stringify(serializeAlternativeRevision(value))}::jsonb,${new Date(value.createdAt)},${value.createdBy})`,
    )
    for (const component of value.components) {
      const target = component.target
      const execution = component.execution
      await this.database.execute(
        sql`insert into enterprise_decision_alternative_components (organization_id,alternative_revision_id,data_mode,id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash) values (${scope.organizationId},${value.id},${scope.dataMode},${component.id},${target?.type === 'service' ? target.serviceId : null},${target?.type === 'service' ? target.serviceRevisionId : null},${execution?.kind ?? null},${execution?.kind === 'calculation_run' ? execution.calculationRunId : null},${execution?.kind === 'calculation_run' ? execution.scenarioRevisionId : null},${execution?.resultHash ?? null})`,
      )
      if (target !== null && target.type !== 'service')
        await insertComponentExternalTarget(this.database, scope, value.id, component.id, target)
      if (execution?.kind === 'calculation_run')
        for (const id of execution.classificationBindingRevisionIds ?? [])
          await this.database.execute(
            sql`insert into enterprise_decision_run_classification_refs (organization_id,data_mode,alternative_revision_id,component_id,binding_revision_id) values (${scope.organizationId},${scope.dataMode},${value.id},${component.id},${id})`,
          )
      for (const line of component.costLines)
        await this.database.execute(
          sql`insert into enterprise_decision_alternative_cost_refs (organization_id,alternative_revision_id,component_id,data_mode,id,economic_event_id,source_line_key,recognition_basis,inclusion,included_in_economic_event_id) values (${scope.organizationId},${value.id},${component.id},${scope.dataMode},${line.id},${line.economicEventId},${line.sourceLineKey},${line.recognitionBasis},${line.inclusion},${line.includedInEconomicEventId})`,
        )
    }
  }
  private async readAlternative(
    row: Row,
    children?: AlternativeChildRows,
  ): Promise<AlternativeRevision> {
    return memoReadonlyFixedProof(
      this.database,
      'alternative',
      {
        organizationId: row.organization_id,
        dataMode: row.data_mode,
        row,
        children: children ?? null,
      },
      () => this.readAlternativeProof(row, children),
    )
  }
  private async readAlternativeProof(
    row: Row,
    children?: AlternativeChildRows,
  ): Promise<AlternativeRevision> {
    const parsed = alternativeRevisionSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parsed.data
    if (
      !this.metadata(row, value, 'alternative_id') ||
      computeAlternativeRevisionHash(value) !== value.payloadHash ||
      !sameId(row.case_revision_id, value.caseRevisionId) ||
      !this.period(row, value.period) ||
      row.name !== value.name ||
      row.change_type !== value.changeType ||
      row.currency !== value.currency ||
      !optionalId(row.outcome_definition_revision_id, value.outcomeDefinitionRevisionId) ||
      !optionalId(row.requirement_revision_id, value.requirementRevisionId) ||
      row.synthetic_dependency !== value.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const components = children
      ? { rows: children.components }
      : await this.database.execute(
          sql`select id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash from enterprise_decision_alternative_components where alternative_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} order by id`,
        )
    const expected = value.components
      .map((component) => ({
        id: component.id,
        service_id: component.target?.type === 'service' ? component.target.serviceId : null,
        service_revision_id:
          component.target?.type === 'service' ? component.target.serviceRevisionId : null,
        execution_kind: component.execution?.kind ?? null,
        calculation_run_id:
          component.execution?.kind === 'calculation_run'
            ? component.execution.calculationRunId
            : null,
        scenario_revision_id:
          component.execution?.kind === 'calculation_run'
            ? component.execution.scenarioRevisionId
            : null,
        execution_result_hash: component.execution?.resultHash ?? null,
      }))
      .toSorted((a, b) => a.id.localeCompare(b.id))
    if (canonicalJson(components.rows) !== canonicalJson(expected))
      throw new PlatformError('INTEGRITY_VIOLATION')
    await assertComponentExternalTargetRows(this.database, value)
    const classifications = children
      ? { rows: children.classifications }
      : await this.database.execute(
          sql`select component_id,binding_revision_id from enterprise_decision_run_classification_refs where alternative_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} order by component_id,binding_revision_id`,
        )
    const expectedClassifications = value.components
      .flatMap((component) =>
        component.execution?.kind === 'calculation_run'
          ? (component.execution.classificationBindingRevisionIds ?? []).map((id) => ({
              component_id: component.id,
              binding_revision_id: id,
            }))
          : [],
      )
      .toSorted(
        (a, b) =>
          a.component_id.localeCompare(b.component_id) ||
          a.binding_revision_id.localeCompare(b.binding_revision_id),
      )
    if (canonicalJson(classifications.rows) !== canonicalJson(expectedClassifications))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const costs = children
      ? { rows: children.costs }
      : await this.database.execute(
          sql`select component_id,id,economic_event_id,source_line_key,recognition_basis,inclusion,included_in_economic_event_id from enterprise_decision_alternative_cost_refs where alternative_revision_id=${value.id} and organization_id=${value.organizationId} and data_mode=${value.dataMode} order by id`,
        )
    const expectedCosts = value.components
      .flatMap((component) =>
        component.costLines.map((line) => ({
          component_id: component.id,
          id: line.id,
          economic_event_id: line.economicEventId,
          source_line_key: line.sourceLineKey,
          recognition_basis: line.recognitionBasis,
          inclusion: line.inclusion,
          included_in_economic_event_id: line.includedInEconomicEventId,
        })),
      )
      .toSorted((a, b) => a.id.localeCompare(b.id))
    if (canonicalJson(costs.rows) !== canonicalJson(expectedCosts))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const caseValue = await this.getRevision(value, value.caseRevisionId)
    if (!caseValue) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.policyReferences(value, caseValue.targets, false)
    try {
      await this.validateComponentRefs(value, value, caseValue)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }
  async getAlternativeRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<AlternativeRevision | null> {
    const result = await this.database.execute(
      sql`select * from enterprise_decision_alternative_revisions where id=${revisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    return result.rows[0] === undefined ? null : this.readAlternative(result.rows[0])
  }
  async listAlternativeRevisions(
    scope: EnterpriseScope,
    caseRevisionId: string,
  ): Promise<readonly AlternativeRevision[]> {
    const result = await this.database.execute(
      sql`select a.* from enterprise_decision_alternative_revisions a join enterprise_decision_case_alternatives r on r.alternative_revision_id=a.id and r.case_revision_id=a.case_revision_id and r.organization_id=a.organization_id and r.data_mode=a.data_mode where a.case_revision_id=${caseRevisionId} and a.organization_id=${scope.organizationId} and a.data_mode=${scope.dataMode} order by r.display_order`,
    )
    if (result.rows.length === 0) return []
    const grouped = new Map<string, AlternativeChildRows>()
    const ids = result.rows.map((row) => {
      const id = String(row.id)
      try {
        assertEnterpriseUuid(id)
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      if (
        !sameId(row.organization_id, scope.organizationId) ||
        row.data_mode !== scope.dataMode ||
        !sameId(row.case_revision_id, caseRevisionId) ||
        grouped.has(id.toLowerCase())
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      grouped.set(id.toLowerCase(), { components: [], classifications: [], costs: [] })
      return id
    })
    // 이 목록 호출의 고정 관계 행만 모읍니다. 각 본문·현재 대상·정책·component 원천 검사는 아래에서 그대로 수행합니다.
    const requested = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )
    const components = await this.database.execute(sql`
      select alternative_revision_id,id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash
      from enterprise_decision_alternative_components where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,id`)
    const classifications = await this.database.execute(sql`
      select alternative_revision_id,component_id,binding_revision_id
      from enterprise_decision_run_classification_refs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,component_id,binding_revision_id`)
    const costs = await this.database.execute(sql`
      select alternative_revision_id,component_id,id,economic_event_id,source_line_key,recognition_basis,inclusion,included_in_economic_event_id
      from enterprise_decision_alternative_cost_refs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,id`)
    for (const [kind, rows] of [
      ['components', components.rows],
      ['classifications', classifications.rows],
      ['costs', costs.rows],
    ] as const) {
      for (const raw of rows) {
        const owner = grouped.get(String(raw.alternative_revision_id).toLowerCase())
        if (!owner) throw new PlatformError('INTEGRITY_VIOLATION')
        owner[kind].push(
          Object.fromEntries(
            Object.entries(raw).filter(([key]) => key !== 'alternative_revision_id'),
          ),
        )
      }
    }
    return Promise.all(
      result.rows.map((row) => {
        const children = grouped.get(String(row.id).toLowerCase())
        if (!children) throw new PlatformError('INTEGRITY_VIOLATION')
        return this.readAlternative(row, children)
      }),
    )
  }
}
