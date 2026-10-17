import { resolveBillingEconomicEvent } from '@/application/tca/fixed-economic-events'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import 'server-only'
import { sql } from 'drizzle-orm'
import type { BillingLedgerMaterializationRepository } from '@/application/enterprise/ports/billing-ledger-materialization-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import {
  projectBillingLedgerLine,
  type BillingLedgerMaterialization,
} from '@/domain/enterprise/billing-ledger-materialization'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { parseBillingLedgerMaterialization } from '@/infrastructure/persistence/billing-ledger-materialization-schema'
import {
  parseBillingMappingRevision,
  billingDocumentHash,
} from '@/infrastructure/persistence/billing-scope-mapping-schema'
import { toTcaRevisionPayload } from '@/infrastructure/persistence/tca-ledger-schema'
import { DrizzleCostLedgerStore } from './tca-ledger-store'
import { DrizzleSupportChargeRepository } from './support-charge-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { DrizzleBillingAdmissionReader } from './billing-admission-reader'
import type { PlatformDatabase } from './platform-database'
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
function fail(): never {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
/** 현재 청구 head를 소급 적용하지 않고 고정 원천과 서버 투영을 대사한다. */
export class DrizzleBillingLedgerMaterializationRepository implements BillingLedgerMaterializationRepository {
  private readonly cache = new Map<string, Promise<BillingLedgerMaterialization | null>>()
  private readonly lineBindings = new Map<string, BillingLedgerMaterialization>()
  private readonly store: DrizzleCostLedgerStore
  private readonly evidence: DrizzleEnterpriseEvidenceRepository
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {
    this.store = new DrizzleCostLedgerStore(db, false, new DrizzleSupportChargeRepository(db))
    this.evidence = new DrizzleEnterpriseEvidenceRepository(db)
  }
  private load(
    scope: EnterpriseScope,
    id: string,
    ancestors: ReadonlySet<string> = new Set(),
  ): Promise<BillingLedgerMaterialization | null> {
    const key = `${scope.organizationId}:${scope.dataMode}:${id}`
    if (ancestors.has(id) || ancestors.size >= 100) fail()
    let pending = this.cache.get(key)
    if (!pending) {
      pending = this.loadUncached(scope, id, new Set([...ancestors, id])).then((v) => {
        if (!v) this.cache.delete(key)
        return v
      })
      this.cache.set(key, pending)
    }
    return pending
  }
  private async loadUncached(scope: EnterpriseScope, id: string, ancestors: ReadonlySet<string>) {
    const row = (
      await this.db.execute(
        sql`select * from billing_ledger_materializations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    if (!row) return null
    const v = parseBillingLedgerMaterialization(row.payload)
    if (
      v.id !== row.id ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.ledgerId !== row.ledger_id ||
      v.ledgerRevisionId !== row.ledger_revision_id ||
      v.boundaryRevisionId !== row.boundary_revision_id ||
      v.binding.mapping.id !== row.mapping_revision_id ||
      v.generation !== row.generation ||
      v.payloadHash !== row.payload_hash ||
      v.bindingHash !== row.binding_hash ||
      v.createdBy !== row.created_by ||
      v.createdAt !== new Date(row.created_at as Date).toISOString()
    )
      fail()
    await this.sources(v, ancestors)
    for (const line of v.lines)
      this.lineBindings.set(`${v.organizationId}:${v.dataMode}:${line.costLineRevisionId}`, v)
    return v
  }
  private async sources(
    v: BillingLedgerMaterialization,
    ancestors: ReadonlySet<string> = new Set(),
  ) {
    const m = v.binding.mapping,
      row = (
        await this.db.execute(
          sql`select * from enterprise_billing_mapping_revisions where organization_id=${v.organizationId} and data_mode=${v.dataMode} and id=${m.id}`,
        )
      ).rows[0]
    if (!row) fail()
    const mapping = parseBillingMappingRevision(row.payload)
    if (
      !same(m, mapping) ||
      mapping.id !== row.id ||
      mapping.entityId !== row.entity_id ||
      mapping.payloadHash !== row.payload_hash ||
      mapping.serviceId !== row.service_id ||
      mapping.service.id !== row.service_revision_id ||
      mapping.organizationId !== row.organization_id ||
      mapping.dataMode !== row.data_mode ||
      mapping.revisionNo !== row.revision_no ||
      mapping.parentRevisionId !== row.parent_revision_id ||
      mapping.schemaVersion !== row.schema_version ||
      mapping.createdBy !== row.created_by ||
      mapping.createdAt !== new Date(row.created_at as Date).toISOString() ||
      Date.parse(mapping.createdAt) > Date.parse(v.createdAt) ||
      m.ledger.id === v.ledgerRevisionId
    )
      fail()
    const plan = await this.store.getLedgerRevision(v, m.ledger.id),
      boundary = await this.store.getBoundaryRevision(v, m.boundary.id)
    if (
      !plan ||
      !boundary ||
      plan.payloadHash !== m.ledger.payloadHash ||
      boundary.payloadHash !== m.boundary.payloadHash ||
      plan.boundaryRevisionId !== boundary.id ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== m.serviceId ||
      boundary.target.serviceRevisionId !== m.service.id ||
      !same(boundary.period, m.period) ||
      boundary.reportingCurrency !== m.currency ||
      boundary.recognitionBasis !== m.recognitionBasis
    )
      fail()
    await this.verifyLedger(plan, ancestors)
    const selected = m.costLines.map((ref) =>
      plan.lines.find((l) => l.id === ref.id && l.payloadHash === ref.payloadHash),
    )
    if (
      selected.some(
        (l) =>
          !l ||
          l.categoryId !== v.binding.categoryId ||
          l.legacyComponent !== v.binding.legacyComponent ||
          l.ownerRole !== v.binding.ownerRole,
      )
    )
      fail()
    for (const [table, ref, entityId] of [
      ['business_service_revisions', m.service, m.serviceId],
      ['outcome_definition_revisions', m.definition, null],
    ] as const) {
      const source = (
        await this.db.execute(
          sql`select * from ${sql.identifier(table)} where organization_id=${v.organizationId} and data_mode=${v.dataMode} and id=${ref.id}`,
        )
      ).rows[0]
      if (!source || source.payload_hash !== ref.payloadHash) fail()
      const p = source.payload as Record<string, unknown>,
        unsigned = { ...p }
      delete unsigned.payloadHash
      if (
        billingDocumentHash(unsigned) !== ref.payloadHash ||
        p.organizationId !== v.organizationId ||
        p.dataMode !== v.dataMode ||
        p.id !== ref.id ||
        (entityId !== null && p.entityId !== entityId) ||
        (table === 'outcome_definition_revisions' &&
          (p.serviceId !== m.serviceId || !same(p.period, m.period)))
      )
        fail()
    }
    if (
      v.binding.admissions.length !== m.admissions.length ||
      v.binding.processingRights.length !== m.admissions.length ||
      new Set(v.binding.headImportIds).size !== v.binding.headImportIds.length ||
      !same([...v.binding.headImportIds].sort(), v.binding.admissions.map((a) => a.importId).sort())
    )
      fail()
    const reader = new DrizzleBillingAdmissionReader(this.db, { evidence: this.evidence })
    for (const [i, a] of v.binding.admissions.entries()) {
      const fixed = await reader.admission(v, a.id),
        pin = m.admissions[i],
        app = m.applicability[i],
        processing = v.binding.processingRights[i]
      if (
        !fixed ||
        !pin ||
        !same(fixed, a) ||
        a.id !== pin.id ||
        a.payloadHash !== pin.payloadHash ||
        a.organizationId !== v.organizationId ||
        a.dataMode !== v.dataMode ||
        a.provider !== m.provider ||
        a.externalAccountId !== m.externalAccountId ||
        a.costKind !== m.costKind ||
        !app ||
        !processing ||
        processing.admissionId !== a.id
      )
        fail()
      const rights = await this.evidence.getRightsRevision(
        { ...v, scope: 'organization' },
        processing.id,
      )
      const binding = await this.evidence.readFixedEvidenceBinding(
        { ...v, scope: 'organization' },
        a.evidence.id,
        app.id,
        m.service.id,
      )
      if (
        !rights ||
        rights.payloadHash !== processing.payloadHash ||
        rights.sourceRevisionId !== a.source.id ||
        (['read', 'process', 'internal_report'] as const).some(
          (use) => rights.permissions[use] !== 'allowed',
        ) ||
        (rights.validFrom !== null && Date.parse(rights.validFrom) > Date.parse(v.createdAt)) ||
        (rights.validUntil !== null && Date.parse(rights.validUntil) <= Date.parse(v.createdAt)) ||
        Date.parse(rights.createdAt) > Date.parse(v.createdAt) ||
        !binding ||
        binding.applicability.payloadHash !== app.payloadHash ||
        binding.applicability.target.type !== 'business_service' ||
        binding.applicability.target.entityId !== m.serviceId
      )
        fail()
    }
    const selectedRows = v.binding.admissions.flatMap((a) =>
      a.rows
        .filter((r) => m.components.includes(r.original.component as never))
        .map((r) => ({ a, r })),
    )
    if (
      selectedRows.length !== v.binding.rows.length ||
      new Set(v.binding.rows.map((r) => `${r.mappedEconomicEventId}:${r.original.component}`))
        .size !== v.binding.rows.length ||
      new Set(v.binding.rows.map((r) => r.economicEventId)).size !== v.binding.rows.length
    )
      fail()
    for (const row of v.binding.rows) {
      const original = selectedRows.find(({ r }) => r.recordId === row.recordId),
        rule = m.rowRules.find((r) => r.sourceRecordId === row.original.sourceRecordId)
      if (
        !original ||
        !same(original.r.original, row.original) ||
        original.a.importId !== row.importId ||
        original.a.rawBytesHash !== row.sourceHash ||
        original.a.parser.version !== row.parserVersion ||
        rule?.economicEventId !== row.mappedEconomicEventId ||
        row.original.currency !== m.currency ||
        Date.parse(`${row.original.periodStart}T00:00:00Z`) < Date.parse(m.period.start) ||
        Date.parse(`${row.original.periodEnd}T00:00:00Z`) > Date.parse(m.period.end)
      )
        fail()
      if (v.version === 2) {
        let event
        try {
          event = await resolveBillingEconomicEvent(
            {
              scope: v,
              serviceId: m.serviceId,
              provider: m.provider,
              externalAccountId: m.externalAccountId,
              period: {
                start: `${row.original.periodStart}T00:00:00.000Z`,
                end: `${row.original.periodEnd}T00:00:00.000Z`,
                timeZone: 'UTC',
              },
              component: row.original.component as 'charge' | 'tax' | 'credit' | 'refund',
              mappedEconomicEventId: row.mappedEconomicEventId,
              planLines: selected.map((l) => l!),
            },
            new Sha256Hasher(),
          )
        } catch {
          fail()
        }
        if (
          !same(event.identity, row.economicEventIdentity) ||
          event.economicEventId !== row.economicEventId
        )
          fail()
      }
    }
  }
  async insert(value: BillingLedgerMaterialization) {
    if (!this.writable) fail()
    const v = parseBillingLedgerMaterialization(value)
    await this.sources(v)
    await this.db.execute(
      sql`insert into billing_ledger_materializations(id,organization_id,data_mode,ledger_id,ledger_revision_id,boundary_revision_id,mapping_revision_id,generation,binding_hash,payload_hash,payload,created_at,created_by) values(${v.id},${v.organizationId},${v.dataMode},${v.ledgerId},${v.ledgerRevisionId},${v.boundaryRevisionId},${v.binding.mapping.id},${v.generation},${v.bindingHash},${v.payloadHash},${JSON.stringify(v)}::jsonb,${v.createdAt},${v.createdBy})`,
    )
  }
  async getById(scope: EnterpriseScope, id: string, ancestors: ReadonlySet<string> = new Set()) {
    const v = await this.load(scope, id, ancestors)
    if (!v) return null
    const ledger = await this.store.getLedgerRevision(scope, v.ledgerRevisionId)
    if (!ledger) fail()
    await this.checkLedger(v, ledger)
    return v
  }
  async getByLedgerRevision(
    scope: EnterpriseScope,
    revisionId: string,
    ancestors: ReadonlySet<string> = new Set(),
  ) {
    const row = (
      await this.db.execute(
        sql`select id from billing_ledger_materializations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and ledger_revision_id=${revisionId}`,
      )
    ).rows[0]
    return row ? this.getById(scope, String(row.id), ancestors) : null
  }
  private async checkLine(v: BillingLedgerMaterialization, line: CostLineRevision) {
    const index = v.binding.rows.findIndex(
        (r) => r.recordId === v.lines.find((l) => l.costLineRevisionId === line.id)?.recordId,
      ),
      fixed = v.lines[index]
    if (
      index < 0 ||
      !fixed ||
      fixed.costLineRevisionId !== line.id ||
      fixed.payloadHash !== line.payloadHash ||
      line.createdAt !== v.createdAt ||
      line.createdBy !== v.createdBy ||
      line.organizationId !== v.organizationId ||
      line.dataMode !== v.dataMode
    )
      fail()
    const projected = projectBillingLedgerLine(
      v.binding,
      index,
      v.id,
      v.bindingHash,
      {
        id: line.id,
        entityId: line.entityId,
        revisionNo: line.revisionNo,
        parentRevisionId: line.parentRevisionId,
        schemaVersion: line.schemaVersion,
        payloadHash: line.payloadHash,
        createdAt: line.createdAt,
        createdBy: line.createdBy,
        organizationId: line.organizationId,
        dataMode: line.dataMode,
      },
      v.boundaryRevisionId,
    )
    if (!same(toTcaRevisionPayload(line), toTcaRevisionPayload(projected))) fail()
  }
  private async checkLedger(v: BillingLedgerMaterialization, ledger: CostLedgerRevision) {
    if (
      ledger.entityId !== v.ledgerId ||
      ledger.id !== v.ledgerRevisionId ||
      ledger.boundaryRevisionId !== v.boundaryRevisionId ||
      ledger.revisionNo !== v.generation ||
      ledger.lines.length !== v.lines.length ||
      ledger.createdAt !== v.createdAt ||
      ledger.createdBy !== v.createdBy
    )
      fail()
    const boundary = await this.store.getBoundaryRevision(v, v.boundaryRevisionId)
    if (
      !boundary ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceRevisionId !== v.binding.mapping.service.id ||
      !same(boundary.period, v.binding.mapping.period) ||
      boundary.reportingCurrency !== v.binding.mapping.currency ||
      boundary.recognitionBasis !== v.binding.mapping.recognitionBasis ||
      boundary.recognitionBasis !== 'period_cost'
    )
      fail()
    const sourceBoundary = await this.store.getBoundaryRevision(v, v.binding.mapping.boundary.id)
    if (
      !sourceBoundary ||
      (
        [
          'target',
          'period',
          'reportingCurrency',
          'recognitionBasis',
          'taxonomyVersion',
          'taxPolicy',
          'fxPolicyRevisionId',
          'allocationPolicyRevisionId',
          'categoryScope',
        ] as const
      ).some((key) => !same(boundary[key], sourceBoundary[key])) ||
      !same(
        boundary.expectedInputs,
        v.binding.rows.map((r) => ({
          key: 'billing:' + r.recordId,
          categoryId: v.binding.categoryId,
          required: true,
        })),
      )
    )
      fail()
    for (const line of ledger.lines) await this.checkLine(v, line)
  }
  async verifyLedger(ledger: CostLedgerRevision, ancestors: ReadonlySet<string> = new Set()) {
    const v = await this.getByLedgerRevision(ledger, ledger.id, ancestors)
    if (v) {
      await this.checkLedger(v, ledger)
      return
    }
    // A new composed ledger may reference an immutable billing line without changing its original proof.
    await this.verifyLines(ledger.lines, ancestors)
  }
  /** Current adoption only: do not rewrite or invalidate a historical v1 read. */
  async validateEconomicEvents(ledger: CostLedgerRevision) {
    if (
      !ledger.lines.some(
        (l) =>
          l.sourceLineKey.startsWith('billing:') || l.tags.some((t) => t.startsWith('billing_')),
      )
    )
      return
    const seen = new Set<string>()
    for (const line of ledger.lines) {
      let eventId = line.economicEventId.toLowerCase()
      if (
        line.sourceLineKey.startsWith('billing:') ||
        line.tags.some((t) => t.startsWith('billing_'))
      ) {
        await this.verifyLine(line)
        const proof = this.lineBindings.get(`${line.organizationId}:${line.dataMode}:${line.id}`)
        if (!proof) fail()
        const row = proof.binding.rows.find((r) =>
          proof.lines.some((l) => l.recordId === r.recordId && l.costLineRevisionId === line.id),
        )
        if (!row) fail()
        if (proof.version === 2) eventId = row.economicEventId
        else {
          const m = proof.binding.mapping
          const plan = await this.store.getLedgerRevision(proof, m.ledger.id)
          if (!plan) fail()
          try {
            const event = await resolveBillingEconomicEvent(
              {
                scope: proof,
                serviceId: m.serviceId,
                provider: m.provider,
                externalAccountId: m.externalAccountId,
                period: {
                  start: `${row.original.periodStart}T00:00:00.000Z`,
                  end: `${row.original.periodEnd}T00:00:00.000Z`,
                  timeZone: 'UTC',
                },
                component: row.original.component as 'charge' | 'tax' | 'credit' | 'refund',
                mappedEconomicEventId: row.mappedEconomicEventId,
                planLines: m.costLines.map((pin) =>
                  plan.lines.find((l) => l.id === pin.id && l.payloadHash === pin.payloadHash)!,
                ),
              },
              new Sha256Hasher(),
            )
            eventId = event.economicEventId
          } catch {
            throw new PlatformError('VALIDATION_BLOCKED', 'BILLING_ECONOMIC_EVENT_UNCONFIRMED')
          }
        }
      }
      if (line.inclusion === 'separate' || line.inclusion === 'unresolved') {
        if (seen.has(eventId))
          throw new PlatformError('VALIDATION_FAILED', 'DUPLICATE_ECONOMIC_EVENT')
        seen.add(eventId)
      }
    }
  }
  /** 같은 검증 호출의 조회만 묶습니다. 없는 binding은 다음 호출에 저장하지 않습니다. */
  async verifyLines(
    lines: readonly CostLineRevision[],
    ancestors: ReadonlySet<string> = new Set(),
  ) {
    const groups = new Map<string, CostLineRevision[]>()
    for (const line of lines) {
      const key = canonicalJson([line.organizationId, line.dataMode])
      const group = groups.get(key) ?? []
      group.push(line)
      groups.set(key, group)
    }
    for (const group of groups.values()) {
      const scope = group[0]!
      const ids = [...new Set(group.map((line) => line.id))]
      const bindings = new Map<string, Set<string>>()
      for (let offset = 0; offset < ids.length; offset += 500) {
        const chunk = ids.slice(offset, offset + 500)
        const result = await this.db.execute(sql`
          select id,organization_id,data_mode,payload->'lines' as bound_lines from billing_ledger_materializations
          where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and (${sql.join(
            chunk.map(
              (id) =>
                sql`payload->'lines' @> ${JSON.stringify([{ costLineRevisionId: id }])}::jsonb`,
            ),
            sql` or `,
          )})
        `)
        for (const row of result.rows) {
          if (
            row.organization_id !== scope.organizationId ||
            row.data_mode !== scope.dataMode ||
            !Array.isArray(row.bound_lines)
          )
            fail()
          let matched = false
          for (const binding of row.bound_lines) {
            if (typeof binding !== 'object' || binding === null) fail()
            const id = (binding as Record<string, unknown>).costLineRevisionId
            if (typeof id !== 'string' || !chunk.includes(id)) continue
            matched = true
            const found = bindings.get(id) ?? new Set<string>()
            found.add(String(row.id))
            bindings.set(id, found)
          }
          if (!matched) fail()
        }
      }
      for (const line of group) {
        const matching = bindings.get(line.id)
        if (!matching?.size) {
          if (
            line.sourceLineKey.startsWith('billing:') ||
            line.tags.some((tag) => tag.startsWith('billing_'))
          )
            fail()
          continue
        }
        for (const id of matching) {
          const value = await this.load(line, id, ancestors)
          if (!value) fail()
          await this.checkLine(value, line)
        }
      }
    }
  }
  async verifyLine(line: CostLineRevision, ancestors: ReadonlySet<string> = new Set()) {
    const cached = this.lineBindings.get(`${line.organizationId}:${line.dataMode}:${line.id}`)
    if (cached) {
      await this.checkLine(cached, line)
      return
    }
    const row = (
      await this.db.execute(
        sql`select id from billing_ledger_materializations where organization_id=${line.organizationId} and data_mode=${line.dataMode} and payload->'lines' @> ${JSON.stringify([{ costLineRevisionId: line.id }])}::jsonb`,
      )
    ).rows[0]
    if (!row) {
      if (
        line.sourceLineKey.startsWith('billing:') ||
        line.tags.some((t) => t.startsWith('billing_'))
      )
        fail()
      return
    }
    const v = await this.load(line, String(row.id), ancestors)
    if (!v) fail()
    await this.checkLine(v, line)
  }
}
