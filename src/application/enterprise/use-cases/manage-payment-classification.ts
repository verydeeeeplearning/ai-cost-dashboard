import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
import { requirePaymentClassificationEvents } from '@/domain/enterprise/payment-classification'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
} from '../ports/enterprise-unit-of-work'
import type {
  CreatePaymentClassificationInput,
  PaymentClassificationListInput,
} from '../dtos/payment-classification'
import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { EnterpriseDecisions } from './decisions'
import { readDecisionReviewEvaluation } from './manage-decision-review'
const present = <T>(value: T | null | undefined): T => {
  if (value == null) throw new PlatformError('NOT_FOUND')
  return value
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export class ManagePaymentClassification {
  private readonly decisions: EnterpriseDecisions
  constructor(
    private readonly deps: ConstructorParameters<typeof EnterpriseDecisions>[0] & {
      requestNow?: () => Date
    },
  ) {
    this.decisions = new EnterpriseDecisions(deps)
  }
  private async fixed(
    c: RequestContext,
    input: PaymentClassificationListInput & { contractVersion?: 'token-supply-chain/1' },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    storedTarget = false,
  ) {
    const evaluation = await readDecisionReviewEvaluation(
      this.decisions,
      c,
      input,
      tx,
      purpose,
      storedTarget,
    )
    if (evaluation.document.fingerprint !== input.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const revision = present(await tx.cases.getRevision(input.scope, evaluation.caseRevisionId))
    if (!same(revision.entityId, input.caseId)) throw new PlatformError('NOT_FOUND')
    const alternatives = await tx.cases.listAlternativeRevisions(input.scope, revision.id),
      contracts: CommercialContractRevision[] = []
    for (const target of alternatives.flatMap((alternative) =>
      alternative.components.flatMap((component) =>
        component.target?.type === 'contract' ? [component.target] : [],
      ),
    )) {
      if (contracts.some((contract) => same(contract.id, target.contractRevisionId))) continue
      const contract = present(
        await tx.commercialContracts.getRevision(input.scope, target.contractRevisionId),
      )
      if (!same(contract.entityId, target.contractId))
        throw new PlatformError('INTEGRITY_VIOLATION')
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'commercial_contract.read',
      })
      await requireEvidenceReferenceAccess(
        tx,
        c,
        input.scope,
        [...contract.evidence, ...contract.paymentEvents.flatMap((event) => event.evidence)],
        evidenceTargets([target]),
        purpose,
      )
      contracts.push(contract)
    }
    return { evaluation, revision, contracts }
  }
  private async classified(
    c: RequestContext,
    input: PaymentClassificationListInput & { contractVersion?: 'token-supply-chain/1' },
    document: PaymentClassificationDocument,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    const fixed = await this.fixed(c, input, tx, purpose, true)
    if (
      !same(document.caseRevisionId, fixed.revision.id) ||
      !same(document.evaluationRunId, fixed.evaluation.id) ||
      document.evaluationFingerprint !== input.fingerprint
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    requirePaymentClassificationEvents(document, fixed.contracts)
    for (const line of document.lines) {
      const contract = present(
        fixed.contracts.find((item) => same(item.id, line.contractRevisionId)),
      )
      await requireEvidenceReferenceAccess(
        tx,
        c,
        input.scope,
        line.evidence,
        evidenceTargets([
          {
            ...input.scope,
            type: 'contract',
            contractId: contract.entityId,
            contractRevisionId: contract.id,
          },
        ]),
        purpose,
      )
    }
    return fixed
  }
  async readInSnapshot(
    c: RequestContext,
    input: PaymentClassificationListInput & {
      classificationId: string
      contractVersion?: 'token-supply-chain/1'
    },
    tx: EnterpriseReadPorts,
  ) {
    const document = present(
      await tx.paymentClassifications?.getById(input.scope, input.classificationId),
    )
    await this.classified(c, input, document, tx, 'read')
    return document
  }
  async listInSnapshot(
    c: RequestContext,
    input: PaymentClassificationListInput & { contractVersion?: 'token-supply-chain/1' },
    tx: EnterpriseReadPorts,
  ) {
    const fixed = await this.fixed(c, input, tx, 'read')
    if (!tx.paymentClassifications) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const documents = await tx.paymentClassifications.list(input.scope, {
      caseRevisionId: fixed.revision.id,
      evaluationRunId: fixed.evaluation.id,
      evaluationFingerprint: input.fingerprint,
      limit: 100,
    })
    if (documents.length === 100)
      throw new PlatformError('VALIDATION_REQUIRED', 'PAYMENT_CLASSIFICATION_LIST_LIMIT')
    for (const document of documents) await this.classified(c, input, document, tx, 'read')
    return {
      ...input.scope,
      caseId: input.caseId,
      caseRevisionId: fixed.revision.id,
      evaluationRunId: fixed.evaluation.id,
      fingerprint: input.fingerprint,
      candidates: documents.map(({ id, createdAt, payloadHash, lines, syntheticDependency }) => ({
        id,
        title: `고정 지급 분류 (${lines.length}건)`,
        createdAt,
        payloadHash,
        lineCount: lines.length,
        syntheticDependency,
      })),
    }
  }
  async list(c: RequestContext, input: PaymentClassificationListInput) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.listInSnapshot(c, input, tx))
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.listInSnapshot({ ...c, now: this.deps.requestNow?.() ?? c.now }, input, tx),
    )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    return second
  }
  async read(
    c: RequestContext,
    input: {
      scope: PaymentClassificationListInput['scope']
      caseId: string
      classificationId: string
    },
  ) {
    const work = async (tx: EnterpriseReadPorts, now: Date) => {
      const document = present(
        await tx.paymentClassifications?.getById(input.scope, input.classificationId),
      )
      return this.readInSnapshot(
        { ...c, now },
        {
          ...input,
          evaluationRunId: document.evaluationRunId,
          fingerprint: document.evaluationFingerprint,
        },
        tx,
      )
    }
    const first = await this.deps.unitOfWork.readSnapshot((tx) => work(tx, c.now)),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        work(tx, this.deps.requestNow?.() ?? c.now),
      )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    return second
  }
  async authorizeReplay(
    c: RequestContext,
    input: CreatePaymentClassificationInput,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'commercial_contracts')
    if (input.scope.dataMode !== 'demo' || !tx.paymentClassifications)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'commercial_contract.manage',
    })
    const fixed = await this.fixed(
      c,
      { ...input, fingerprint: input.evaluationFingerprint },
      tx,
      'process',
    )
    const draft: PaymentClassificationDocument = {
      ...input.scope,
      id: this.deps.ids.next(),
      schemaVersion: 1,
      policyVersion: 'fixed-payment-classification/1',
      caseRevisionId: fixed.revision.id,
      evaluationRunId: fixed.evaluation.id,
      evaluationFingerprint: input.evaluationFingerprint,
      parentClassificationId: input.parentClassificationId,
      payloadHash: '0'.repeat(64),
      lines: input.lines,
      createdAt: c.now.toISOString(),
      createdBy: actor.userId,
      syntheticDependency: true,
    }
    await this.classified(
      c,
      { ...input, fingerprint: input.evaluationFingerprint },
      draft,
      tx,
      'process',
    )
    if (input.parentClassificationId)
      await this.readInSnapshot(
        c,
        {
          ...input,
          fingerprint: input.evaluationFingerprint,
          classificationId: input.parentClassificationId,
        },
        tx,
      )
    return { actor, draft }
  }
  async create(
    c: RequestContext,
    input: CreatePaymentClassificationInput,
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const { actor, draft } = await this.authorizeReplay(c, input, tx)
      const unsigned: Record<string, unknown> = { ...draft }
      delete unsigned.payloadHash
      const document = {
        ...draft,
        payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(unsigned)),
      }
      await tx.paymentClassifications!.insert(document)
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.payment_classification_recorded',
          targetId: document.id,
          afterRevisionId: document.id,
          details: {
            evaluationRunId: document.evaluationRunId,
            fingerprint: document.evaluationFingerprint,
            lineCount: document.lines.length,
          },
        },
        tx.audit,
      )
      return document
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
