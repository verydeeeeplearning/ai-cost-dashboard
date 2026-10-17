import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { ReadSupplyChainEvaluation } from '@/application/enterprise/use-cases/read-supply-chain-evaluation'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  decideEnterpriseSourceUse,
  type EnterpriseSourceRightsRevision,
} from '@/domain/enterprise/source-rights'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

it('두 readonly snapshot 사이에 원천 권리가 만료되면 고정 원값을 바꾸지 않고 응답을 거부합니다', async () => {
  const hasher = {
    sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
  }
  const sha = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
  const source = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const result = await createSupplyChainComparison(hasher, source)
  const input = await createSupplyChainDraftInput(hasher, source, {
    engineArtifactHash: 'd'.repeat(64),
    scenarioIds: [],
    scenarioSelection: 'explicit',
  })
  const receipt = {
    jobId: uid(200),
    resultId: uid(201),
    resultPayloadHash: 'a'.repeat(64),
    inputHash: await sha(input),
    resultHash: await sha({ analysisKind: 'supply_chain_comparison', document: result }),
    projectionHash: result.projectionHash,
    sourceManifestHash: result.sourceManifestHash,
    engineArtifactHash: input.engineArtifactHash,
  }
  const inputManifest = { input, receipt },
    inputManifestHash = await sha(inputManifest),
    resultHash = await sha(result)
  const stored: StoredSupplyChainEvaluation = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    id: uid(202),
    caseRevisionId: input.caseRevisionId,
    createdAt: '2026-10-13T00:00:00.000Z',
    createdBy: uid(81),
    document: {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: input.engineArtifactHash,
      inputManifest,
      inputManifestHash,
      resultHash,
      reviewOnly: true,
      result,
      fingerprint: await sha({
        engineVersion: 'token-supply-chain/1',
        inputManifestHash,
        resultHash,
      }),
    },
  }
  const original = canonicalJson(stored)
  let now = new Date(stored.createdAt)
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(81),
      verifiedEmail: null,
      memberships: [{ organizationId: input.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: uid(203),
    now,
  }
  const rights: EnterpriseSourceRightsRevision = {
    id: uid(204),
    entityId: uid(205),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: stored.createdAt,
    createdBy: uid(81),
    sourceKind: 'synthetic_fixture',
    sourceRevisionId: uid(206),
    checkedAt: stored.createdAt,
    evidenceLocation: 'document:synthetic-terms/1',
    validFrom: null,
    validUntil: '2026-10-13T00:00:01.000Z',
    attribution: null,
    restrictions: [],
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
  }
  const requireAccess = vi.fn(async (c: RequestContext) => {
    if (!decideEnterpriseSourceUse(rights, 'read', c.now.toISOString()).allowed)
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  })
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => {}) },
    evaluations: { getSupplyChainById: vi.fn(async () => stored) },
  } as unknown as EnterpriseReadPorts
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => {
      const value = await work(tx)
      now = new Date('2026-10-13T00:00:02.000Z')
      return value
    },
  } as EnterpriseUnitOfWork
  const deps = { unitOfWork, resolver: { requireAccess }, requestNow: () => now }
  await expect(
    new ReadSupplyChainEvaluation(deps).execute(context, {
      scope: { organizationId: input.organizationId, dataMode: input.dataMode },
      caseId: input.caseId,
      evaluationRunId: stored.id,
    }),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  expect(requireAccess).toHaveBeenCalledTimes(2)
  expect(canonicalJson(stored)).toBe(original)
})
