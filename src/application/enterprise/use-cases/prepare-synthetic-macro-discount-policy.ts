import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseEvidenceRef, EnterprisePeriod } from '@/domain/enterprise/context'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type {
  DecisionMacroInvestmentSelection,
  FixedDecisionMacroPolicy,
} from '../dtos/decision-macro-investment'
import { investmentToJson } from '../dtos/investment-json'
import { evidenceOrganizationContext } from '../evidence-access'
import { COMPANY_MACRO_CASH_METHOD, macroCashSourceBody } from '../fixed-macro-cash-source'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'
import { publicSourceProfileBoundary } from '../public-source-profile-context'
import { COMPANY_MACRO_METHOD } from '../public-macro-reference'
import type { EnterpriseDecisions } from './decisions'
import type { PreparePublicMacroReference } from './prepare-public-macro-reference'
import type { ReadDecisionMacroInvestment } from './read-decision-macro-investment'
import { RecordEnterpriseApplicability } from './record-applicability'

export class PrepareSyntheticMacroDiscountPolicy {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      evidence: EnterpriseEvidenceCommandDependencies
      decisions: EnterpriseDecisions
      source: PreparePublicMacroReference
      reader: ReadDecisionMacroInvestment
      cashFlow: (
        pin: DecisionMacroInvestmentSelection & {
          caseRevisionId: string
          serviceId: string
          serviceRevisionId: string
          period: EnterprisePeriod
          currency: string
          evidence: EnterpriseEvidenceRef
        },
      ) => InvestmentCashFlowInput | null
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext) {
    return { ...c, now: this.deps.requestNow?.() ?? new Date() }
  }
  async execute(
    c: RequestContext,
    input: DecisionMacroInvestmentSelection,
    transaction?: ObservationTransactionalPorts,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
      const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        this.fresh(c),
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        { now: () => this.fresh(c).now.toISOString() },
        tx,
        'process',
      )
      if (evaluation.document.fingerprint !== input.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const revision = await tx.cases.getRevision(scope, evaluation.caseRevisionId),
        current = await tx.cases.getById(scope, input.caseId),
        alternative = await tx.cases.getAlternativeRevision(scope, input.alternativeRevisionId)
      if (
        !revision ||
        !current ||
        current.archivedAt !== null ||
        current.currentRevisionId !== revision.id ||
        !alternative ||
        alternative.caseRevisionId !== revision.id
      )
        throw new PlatformError('STALE_REVISION')
      const targets = revision.targets.filter((target) => target.type === 'service')
      if (targets.length !== 1 || targets[0]?.type !== 'service')
        throw new PlatformError('VALIDATION_REQUIRED', 'MACRO_TARGET_AMBIGUOUS')
      const target = targets[0]
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.write',
        references: [
          {
            kind: 'organization',
            organizationId: input.organizationId,
            dataKind: 'organization_reference',
          },
          { kind: 'organization', organizationId: input.organizationId, dataKind: 'value' },
        ],
      })
      const publicReference = await this.deps.source.readInSnapshot(this.fresh(c), tx, 'process')
      if (!publicReference)
        throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_MACRO_CAPTURE_NOT_READY')
      const base = await this.deps.evidence.hasher.sha256Hex(
        canonicalJson({
          policy: 'synthetic-company-financial-plan/1',
          ...input,
          caseRevisionId: revision.id,
          period: revision.period,
          currency: revision.currency,
        }),
      )
      const id = async (key: string) => {
        const h = await this.deps.evidence.hasher.sha256Hex(`${base}:${key}`)
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
      }
      const cashId = await id('cash-input'),
        cashApplicabilityId = await id('cash-applicability'),
        policyId = await id('discount-policy'),
        macroApplicabilityId = await id('macro-applicability')
      const context = evidenceOrganizationContext(scope)
      if (await tx.evidence.getEvidence(context, policyId))
        return this.deps.reader.readInSnapshot(this.fresh(c), { ...input, policyId }, tx)
      const cash = this.deps.cashFlow({
        ...input,
        caseRevisionId: revision.id,
        serviceId: target.serviceId,
        serviceRevisionId: target.serviceRevisionId,
        period: revision.period,
        currency: revision.currency,
        evidence: {
          ...scope,
          scope: 'organization',
          dataType: 'synthetic_fixture',
          revisionId: cashId,
          applicabilityRevisionId: cashApplicabilityId,
        },
      })
      if (!cash)
        throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_CASH_FLOW_PROFILE_NOT_AVAILABLE')
      const body: FixedDecisionMacroPolicy = {
        ...input,
        format: 'ai-cost-dashboard/fixed-macro-discount-policy',
        version: 1,
        caseRevisionId: revision.id,
        serviceId: target.serviceId,
        serviceRevisionId: target.serviceRevisionId,
        input: cash,
        cashFlowInputHash: await this.deps.evidence.hasher.sha256Hex(
          canonicalJson(investmentToJson(cash)),
        ),
        macroEvidence: {
          ref: {
            scope: 'public',
            dataType: 'public_statistics',
            revisionId: publicReference.id,
            applicabilityRevisionId: macroApplicabilityId,
          },
          evidenceHash: publicReference.payloadHash,
        },
        adoptionReason:
          '합성 기업 재무 시스템의 고정 운영 순현금 계획이 과거 연 3%를 시연 할인 정책으로 명시 채택합니다. 실제 지급·기업 WACC·수요 전망이 아닙니다.',
        dataReferences: [
          {
            kind: 'organization',
            organizationId: input.organizationId,
            dataKind: 'organization_reference',
          },
          { kind: 'organization', organizationId: input.organizationId, dataKind: 'value' },
          { kind: 'public' },
        ],
        syntheticDependency: true,
      }
      const save = async (method: string, evidenceId: string, payload: unknown) => {
        const text = canonicalJson(payload),
          bytes = new TextEncoder().encode(text)
        return prepareElectricityEvidence(this.fresh(c), scope, tx, this.deps.evidence, {
          context,
          evidenceId,
          bytes,
          rawBytesHash: await this.deps.evidence.hasher.sha256Hex(text),
          source: {
            sourceId: await id(`${method}:source`),
            revisionId: await id(`${method}:source-revision`),
            fields: {
              sourceKind: 'synthetic_fixture',
              publisher: '합성 기업 재무 시스템',
              sourceLocation: 'document:synthetic-company-financial-plan:1',
              accessMethod: 'documented_api',
              sourceUnit: cash.currency,
              sourceSchemaVersion: method,
              catalogSourceId: null,
            },
            rights: {
              evidenceLocation: 'document:synthetic-company-financial-plan:1',
              permissions: {
                read: 'allowed',
                store: 'allowed',
                process: 'allowed',
                internal_report: 'allowed',
                external_report: 'denied',
                redistribute: 'denied',
              },
              validFrom: null,
              validUntil: null,
              attribution: '합성 회사의 명시 고정 재무 계획·가정입니다.',
              restrictions: [
                '실제 지급·실현 재무 성과·기업 WACC·고객 수요로 표시하지 않습니다.',
                '운영 순현금은 회사의 합성 시스템 계획이며 연 원가를 나누거나 가격에서 역산한 값이 아닙니다.',
              ],
            },
          },
          mimeType: 'application/json',
          encoding: 'utf-8',
          reasonCode: 'FIXED_MACRO_POLICY_READY',
          fields: {
            obtainedBy: 'reported',
            method,
            population: target.serviceId,
            measurementBoundary: publicSourceProfileBoundary(input),
            originalUnit: cash.currency,
            completeness: 'partial',
            missingScope: '실제 기업 현금·미래금리·WACC 미확인',
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        })
      }
      const fixedCash = await save(COMPANY_MACRO_CASH_METHOD, cashId, macroCashSourceBody(body))
      const applicability = async (
        evidenceContext: { scope: 'public' } | typeof context,
        evidenceRevisionId: string,
        applicabilityId: string,
      ) => {
        let next = 0
        return new RecordEnterpriseApplicability({
          ...this.deps.evidence,
          clock: { now: () => this.fresh(c).now.toISOString() },
          ids: { next: () => (++next === 1 ? applicabilityId : this.deps.evidence.ids.next()) },
        }).execute(
          c.actor,
          context,
          {
            evidenceContext,
            evidenceRevisionId,
            target: {
              type: 'business_service',
              entityId: target.serviceId,
              revisionId: target.serviceRevisionId,
            },
            status: 'approximate',
            reviewedAs: 'general_reference',
            differences: ['고정 합성 회사 재무 계획·과거 참고 금리'],
            reason: body.adoptionReason,
          },
          tx,
        )
      }
      await applicability(context, fixedCash.id, cashApplicabilityId)
      await applicability({ scope: 'public' }, publicReference.id, macroApplicabilityId)
      const fixedBody = {
        ...body,
        cashFlowSource: { revisionId: fixedCash.id, payloadHash: fixedCash.payloadHash },
      }
      await save(COMPANY_MACRO_METHOD, policyId, investmentToJson(fixedBody))
      return this.deps.reader.readInSnapshot(this.fresh(c), { ...input, policyId }, tx)
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
