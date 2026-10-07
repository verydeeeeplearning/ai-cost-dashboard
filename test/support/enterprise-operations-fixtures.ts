import { randomUUID } from 'node:crypto'
import type { OperatingModelRecord } from '@/domain/enterprise/operating-revisions'
import { ORG_ID, USER_ID } from './platform-db'
export const operatingPeriod = {
  start: '2026-09-01T00:00:00Z',
  end: '2026-10-01T00:00:00Z',
  timeZone: 'UTC',
}
export function operatingRecordFixture(): OperatingModelRecord {
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
  return {
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: '2026-10-07T00:00:00.000Z',
    createdBy: USER_ID,
    kind: 'operating_model',
    serviceId: randomUUID(),
    serviceRevisionId: randomUUID(),
    name: '합성 문의 운영',
    evidenceRefs: [],
    laborDatasetRevisionId: null,
    pricing: null,
    claimBasis: 'assumption',
    model: {
      scope,
      period: operatingPeriod,
      populationId: 'monthly-inquiries',
      steps: [
        {
          id: 'review',
          executionMode: 'assist',
          predecessorStepIds: [],
          inputUnit: 'item',
          outputUnit: 'item',
          humanMinutesPerItem: '3',
          processingMinutesPerItem: '0',
          waitingMinutesPerItem: '0',
          roleId: 'operator',
          branch: null,
          retryPolicyId: 'retry',
        },
      ],
      retryPolicies: [{ id: 'retry', maxAdditionalAttempts: 1, retryFraction: '0.1' }],
      branchGroups: [],
      capacities: [
        {
          id: 'operator-capacity',
          capacitySourceId: 'monthly-operator',
          roleId: 'operator',
          availableMinutes: '160000',
        },
      ],
      assignments: [{ stepId: 'review', capacityId: 'operator-capacity', minutes: '60000' }],
    },
    assisted: {
      scope,
      demand: {
        value: '20000',
        unit: 'item',
        period: operatingPeriod,
        populationId: 'monthly-inquiries',
      },
      baselineMinutesPerItem: '8',
      reviewMinutesPerItem: '3',
      acceptedAdjustmentMinutesPerItem: '3',
      fallbackMinutesPerItem: '8',
      acceptedFraction: '0.7',
      retryPolicy: { id: 'retry', maxAdditionalAttempts: 1, retryFraction: '0.1' },
      inputTokensPerCall: '3000',
      outputTokensPerCall: '500',
      operationsMinutes: '4800',
      appliedEffectRefs: [],
    },
  }
}
