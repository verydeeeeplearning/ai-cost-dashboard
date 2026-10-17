import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseScope, assertSameEnterpriseScope } from '@/domain/enterprise/context'
import {
  assertDecisionApplicationCoverage,
  type DecisionApplicationCoverageDocument,
} from '@/domain/enterprise/decision-application-coverage'
import type {
  RecordDecisionApplicationCoverageInput,
  DecisionApplicationCoverageFeedEntry,
} from '../dtos/decision-application-coverage'
import type {
  DecisionApplicationCoverageUnitOfWork,
  DecisionApplicationCoverageWritePorts,
} from '../ports/decision-application-coverages'

export class RecordDecisionApplicationCoverage {
  constructor(
    private readonly deps: {
      unitOfWork: DecisionApplicationCoverageUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      writerEnabled: boolean
    },
  ) {}
  private async perform(
    c: RequestContext,
    input: RecordDecisionApplicationCoverageInput,
    transaction?: DecisionApplicationCoverageWritePorts,
    replay = false,
  ) {
    assertEnterpriseScope(input.scope)
    if (!this.deps.writerEnabled || input.scope.dataMode !== 'demo')
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (!input.feedId.trim() || input.feedId.length > 200)
      throw new PlatformError('MALFORMED_REQUEST')
    const work = async (tx: DecisionApplicationCoverageWritePorts) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references: [
          { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'project' },
        ],
      })
      const entry = await tx.sources.readFeed(c, input.scope, input.feedId)
      assertSameEnterpriseScope(input.scope, entry)
      if (entry.caseId !== input.caseId) throw new PlatformError('NOT_FOUND')
      await tx.sources.requireCurrentSource(c, entry, 'process')
      const existing = await tx.coverages.findProducerEvent(
        input.scope,
        entry.caseId,
        entry.producerEventKey,
      )
      if (existing) {
        const {
          id: _id,
          schemaVersion: _version,
          policyVersion: _policy,
          payloadHash: _hash,
          createdAt: _createdAt,
          createdBy: _createdBy,
          ...savedEntry
        } = existing
        if (canonicalJson(savedEntry) !== canonicalJson(entry))
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return existing
      }
      if (replay) throw new PlatformError('INTEGRITY_VIOLATION')
      const unsigned = {
        ...entry,
        id: this.deps.ids.next(),
        schemaVersion: 1 as const,
        policyVersion: 'decision-application-coverage/1' as const,
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
      }
      const document: DecisionApplicationCoverageDocument = {
        ...unsigned,
        payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(unsigned)),
      }
      assertDecisionApplicationCoverage(document)
      await tx.coverages.insert(document)
      await tx.audit.recordCoverage({ ...c, actor }, document)
      return document
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  execute(
    c: RequestContext,
    input: RecordDecisionApplicationCoverageInput,
    transaction?: DecisionApplicationCoverageWritePorts,
  ) {
    return this.perform(c, input, transaction)
  }
  async authorizeReplay(
    c: RequestContext,
    input: RecordDecisionApplicationCoverageInput,
    transaction: DecisionApplicationCoverageWritePorts,
  ) {
    await this.perform(c, input, transaction, true)
  }
}
export type { DecisionApplicationCoverageFeedEntry }
