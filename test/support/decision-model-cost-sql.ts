import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createDecisionPlanningBrowserFixture } from './decision-workspace-browser-fixture'
import { fixture } from '../unit/domain/tca/ledger-fixture'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import { decisionCostDraftId } from '@/application/enterprise/decision-service-costs'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  computeTcaRevisionHash,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { DrizzleCostLedgerStore } from '@/infrastructure/db/repositories/tca-ledger-store'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
/** 실제 저장 원천을 사용하며 SQL 시험은 codec/reader를 우회해 DB trigger를 직접 확인합니다. */
export async function createDecisionModelCostSqlFixture() {
  const f = await createDecisionPlanningBrowserFixture()
  try {
    const installed = await f.f.database.client.query<{ available: boolean }>(
      "select to_regprocedure('validate_tca_decision_model_source(uuid,uuid,text,jsonb,timestamp with time zone)') is not null as available",
    )
    if (
      !installed.rows[0]!.available &&
      existsSync('drizzle/0068_decision_model_cost_sources.sql')
    ) {
      const migration = readFileSync('drizzle/0068_decision_model_cost_sources.sql', 'utf8')
      for (const [index, statement] of migration.split('--> statement-breakpoint').entries()) {
        try {
          await f.f.database.client.exec(statement)
        } catch (error) {
          const details = error as {
            message?: string
            position?: string
            internalPosition?: string
            internalQuery?: string
          }
          throw new Error(
            JSON.stringify({
              statement: index,
              message: details.message,
              position: details.position,
            }),
          )
        }
      }
    }
    const model = f.model
    const fixedCostClassifications = model.model.segments[0]!.alternatives.filter(
      (a) => a.fixedCash,
    ).map((a) => ({
      alternativeRevisionId: a.id,
      categoryId: 'platform' as const,
      policyVersion: 'synthetic-platform-fixed-cost/1',
      reason: '합성 고정비를 기간 플랫폼 운영비로 분류하는 명시 가정입니다.',
      evidence: a.fixedCash!.flows[0]!.evidence[0]!,
    }))
    const projection = await projectDecisionModelCandidateCosts(
      model,
      { recognitionBasis: 'period_cost', fixedCostClassifications },
      f.deps.hasher,
    )
    const base = fixture().boundary
    const rawBoundary: CostBoundaryRevision = {
      ...base,
      ...f.bootstrap.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      createdAt: model.createdAt,
      createdBy: model.createdBy,
      period: model.policy.period,
      target: {
        type: 'service',
        serviceId: f.planning.service.service.id,
        serviceRevisionId: f.planning.service.revision.id,
      },
      reportingCurrency: model.policy.currency,
      expectedInputs: projection.alternatives[0]!.rows.map((r) => ({
        key: r.sourceLineKey,
        categoryId: r.categoryId,
        required: true,
      })),
    }
    const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
    await new DrizzleCostLedgerStore(f.f.database.db, true).insertBoundaryRevision(boundary)
    const lines: CostLineRevision[] = projection.alternatives[0]!.rows.map((row) => ({
      ...row,
      ...f.bootstrap.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      createdAt: model.createdAt,
      createdBy: model.createdBy,
      payloadHash: 'f'.repeat(64),
      boundaryRevisionId: boundary.id,
      economicEventId: randomUUID(),
      ownerRole: '안건 담당자',
    }))
    const partialProjection = await projectDecisionModelCandidateCosts(
      model,
      { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
      f.deps.hasher,
    )
    const rawPartialBoundary: CostBoundaryRevision = {
      ...rawBoundary,
      id: randomUUID(),
      entityId: randomUUID(),
      expectedInputs: partialProjection.alternatives[0]!.rows.map((r) => ({
        key: r.sourceLineKey,
        categoryId: r.categoryId,
        required: true,
      })),
    }
    const partialBoundary = {
      ...rawPartialBoundary,
      payloadHash: computeTcaRevisionHash(rawPartialBoundary),
    }
    await new DrizzleCostLedgerStore(f.f.database.db, true).insertBoundaryRevision(partialBoundary)
    const partialLines: CostLineRevision[] = partialProjection.alternatives[0]!.rows.map(
      (row, index) => ({ ...lines[index]!, ...row, boundaryRevisionId: partialBoundary.id }),
    )
    for (const line of [...lines, ...partialLines]) {
      const eventId = await decisionCostDraftId(
        model.sourceManifestHash,
        `decision-model:event:` +
          line.sourceDecisionModel!.alternativeRevisionId +
          ':' +
          line.sourceDecisionModel!.rowKind,
        f.deps.hasher,
      )
      Object.assign(line, { economicEventId: eventId })
    }
    const wire = (line: CostLineRevision) => toTcaRevisionPayload(line)
    async function insert(
      p: Record<string, unknown>,
      executor: Pick<typeof f.f.database.client, 'query'> = f.f.database.client,
    ) {
      const body: Record<string, unknown> = { ...p, id: randomUUID(), entityId: randomUUID() }
      delete body.payloadHash
      const value: Record<string, unknown> = {
        ...body,
        payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex'),
      }
      const amount = value.originalAmount as {
        status: string
        value: { amount: string; currency: string }
      }
      await executor.query(
        `insert into tca_cost_line_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency,projection_id,projection_row_key) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,null,null)`,
        [
          value.id,
          value.organizationId,
          value.dataMode,
          value.entityId,
          value.revisionNo,
          value.parentRevisionId,
          value.schemaVersion,
          value.payloadHash,
          JSON.stringify(value),
          value.createdBy,
          value.createdAt,
          value.boundaryRevisionId,
          value.economicEventId,
          value.sourceLineKey,
          value.categoryId,
          value.inclusion,
          value.includedInLineId,
          amount.status,
          amount.value.amount,
          amount.value.currency,
        ],
      )
      return value
    }
    async function insertDuplicateLedger() {
      const ledgerId = randomUUID(),
        revisionId = randomUUID()
      await f.f.database.client.transaction(async (tx) => {
        // 행 검증은 통과시킨 뒤 membership의 실제 경제사건 중복 제약을 확인합니다.
        const classified = await insert(wire(lines[0]!), tx)
        const unclassified = await insert(
          { ...wire(partialLines[0]!), boundaryRevisionId: boundary.id },
          tx,
        )
        const members = [classified, unclassified]
        await tx.query(
          'insert into tca_ledgers(id,organization_id,data_mode,current_revision_id,generation,created_by,created_at,updated_at) values($1,$2,$3,null,0,$4,$5,$5)',
          [ledgerId, model.organizationId, model.dataMode, model.createdBy, model.createdAt],
        )
        const body = {
          organizationId: model.organizationId,
          dataMode: model.dataMode,
          id: revisionId,
          entityId: ledgerId,
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          createdAt: model.createdAt,
          createdBy: model.createdBy,
          boundaryRevisionId: boundary.id,
          lines: members,
        }
        const revision = {
          ...body,
          payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex'),
        }
        await tx.query(
          'insert into tca_ledger_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id) values($1,$2,$3,$4,1,null,1,$5,$6::jsonb,$7,$8,$9)',
          [
            revisionId,
            model.organizationId,
            model.dataMode,
            ledgerId,
            revision.payloadHash,
            JSON.stringify(revision),
            model.createdBy,
            model.createdAt,
            boundary.id,
          ],
        )
        for (const [position, line] of members.entries())
          await tx.query(
            'insert into tca_ledger_lines(organization_id,data_mode,ledger_revision_id,boundary_revision_id,line_revision_id,line_entity_id,parent_line_entity_id,source_line_key,economic_event_id,inclusion,position) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
            [
              model.organizationId,
              model.dataMode,
              revisionId,
              boundary.id,
              line.id,
              line.entityId,
              line.includedInLineId,
              line.sourceLineKey,
              line.economicEventId,
              line.inclusion,
              position,
            ],
          )
        await tx.query(
          'update tca_ledgers set current_revision_id=$1,generation=1,updated_at=$2 where id=$3',
          [revisionId, model.createdAt, ledgerId],
        )
      })
    }
    return {
      ...f,
      boundary,
      lines,
      partialBoundary,
      partialLines,
      partialProjection,
      wire,
      insert,
      insertDuplicateLedger,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
