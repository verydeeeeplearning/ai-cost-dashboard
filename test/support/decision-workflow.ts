import { randomUUID } from 'node:crypto'
import type {
  DecisionWorkflowIdentity,
  DecisionWorkflowRevision,
} from '@/domain/enterprise/decision-workflow'
import { decisionWorkflowRevisionHash } from '@/infrastructure/persistence/decision-workflow-schema'
import { ORG_ID, USER_ID } from './platform-db'

export function workflowFixture() {
  const identity: DecisionWorkflowIdentity = {
    organizationId: ORG_ID,
    dataMode: 'demo',
    id: randomUUID(),
    kind: 'work_item',
    naturalKey: `signal:${randomUUID()}`,
    generation: 0,
    currentRevisionId: null,
    createdBy: USER_ID,
    createdAt: '2026-10-10T00:00:00.000Z',
    updatedAt: '2026-10-10T00:00:00.000Z',
  }
  const value: DecisionWorkflowRevision = {
    organizationId: ORG_ID,
    dataMode: 'demo',
    id: randomUUID(),
    entityId: identity.id,
    kind: 'work_item',
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: identity.createdAt,
    createdBy: USER_ID,
    caseRevisionId: null,
    evaluationRunId: null,
    decisionRecordId: null,
    syntheticDependency: true,
    fields: {
      state: 'open',
      title: '합성 상담 운영비 검토',
      ownerRole: 'FinOps',
      assigneeUserId: null,
      dueAt: null,
      deferUntil: null,
      reason: '합성 비용 변화',
      signalKeys: ['synthetic-cost-change'],
    },
  }
  return { identity, revision: { ...value, payloadHash: decisionWorkflowRevisionHash(value) } }
}
