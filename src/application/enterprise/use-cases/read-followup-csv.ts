import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { enterpriseDerivedCsv } from '../enterprise-derived-csv'
import type { ReadDecisionFollowup } from './read-decision-followup'

export type FollowupCsvDependencies = Pick<
  ConstructorParameters<typeof ReadDecisionFollowup>[0],
  'unitOfWork' | 'comparisons' | 'attributions' | 'requestNow' | 'hasher'
>
export interface ReadFollowupCsvInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly decisionRecordId: string
  readonly comparisonId: string
  readonly expectedComparisonHash: string
}
export class ReadFollowupCsv {
  constructor(private readonly deps: FollowupCsvDependencies) {}
  private async read(c: RequestContext, input: ReadFollowupCsvInput) {
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      if (!tx.followupComparisons || !tx.valueAttributions)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const comparison = await this.deps.comparisons.readInSnapshot(
        c,
        input.scope,
        input,
        tx.followupComparisons,
        'internal_report',
      )
      const document = comparison.document
      if (
        document.decisionRecordId !== input.decisionRecordId ||
        document.payloadHash !== input.expectedComparisonHash
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      const attributions = await this.deps.attributions.listInSnapshot(
        c,
        input.scope,
        input,
        tx.valueAttributions,
        'internal_report',
      )
      if (
        attributions.items.some(
          (item) => item.document.comparisonPayloadHash !== document.payloadHash,
        )
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      return {
        document,
        currentRestrictions: comparison.currentRestrictions,
        attributions: attributions.items,
      }
    })
  }
  async execute(c: RequestContext, input: ReadFollowupCsvInput) {
    assertEnterpriseScope(input.scope)
    for (const key of ['caseId', 'decisionRecordId', 'comparisonId'] as const)
      assertEnterpriseUuid(input[key], key)
    if (!/^[a-f0-9]{64}$/.test(input.expectedComparisonHash))
      throw new PlatformError('MALFORMED_REQUEST')
    const first = await this.read(c, input)
    const fresh = () => ({ ...c, now: this.deps.requestNow?.() ?? new Date() })
    const next = await this.read(fresh(), input)
    if (canonicalJson(first) !== canonicalJson(next)) throw new PlatformError('STALE_REVISION')
    const pins = [
      { kind: 'followup_comparison', id: next.document.id, payloadHash: next.document.payloadHash },
      ...next.attributions.flatMap(({ document, claim }) => [
        { kind: 'value_attribution', id: document.id, payloadHash: document.payloadHash },
        { kind: 'value_claim', id: claim.id, payloadHash: claim.payloadHash },
      ]),
    ]
    const syntheticDependency =
      next.document.syntheticDependency ||
      next.attributions.some(({ claim }) => claim.syntheticDependency)
    const content = enterpriseDerivedCsv({
      scope: input.scope,
      view: 'followup',
      pins,
      syntheticDependency,
      fields: [
        ['comparison', next.document],
        ['currentRestrictions', next.currentRestrictions],
        ['valueAttributions', next.attributions],
      ],
    })
    const contentHash = await this.deps.hasher.sha256Hex(content)
    const current = await this.read(fresh(), input)
    if (canonicalJson(next) !== canonicalJson(current)) throw new PlatformError('STALE_REVISION')
    return {
      scope: input.scope,
      pins,
      syntheticDependency,
      content,
      contentHash,
      fileName: `followup-${next.document.id}.csv`,
      fingerprint: next.document.payloadHash,
    }
  }
}
