import { randomUUID } from 'node:crypto'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import type { FixedLegacyReplaySource } from '@/application/tca/legacy-plan-replay'
import { FakeReferenceDataRepository, syntheticScenario } from './application'

/** 실제 native CalculateRevision으로 완료한 합성 원본이며 DB/현재 권한 증거는 아니다. */
export async function legacyReplayFixture() {
  const referenceData = new FakeReferenceDataRepository()
  const hasher = new NodeSha256Hasher()
  const input = syntheticScenario()
  const scope = { organizationId: randomUUID(), dataMode: 'demo' as const }
  const now = new Date('2026-10-08T00:00:00.000Z')
  const catalogHash = await hasher.sha256Hex(
    canonicalJson(await referenceData.getRelease(input.releaseId)),
  )
  const catalogMetadata = {
    get: async (releaseId: string) => ({
      releaseId,
      scope: 'public' as const,
      status: 'published' as const,
      contentHash: catalogHash,
      loadedAt: now.toISOString(),
    }),
  }
  const dependencies = {
    referenceData,
    hasher,
    catalogMetadata,
    projectionArtifactHash: '2'.repeat(64),
    parseScenario: (raw: unknown) => scenarioInputSchema.parse(raw),
    parseResult: parseResultDocument,
  }
  const revisionId = randomUUID()
  const requester = randomUUID()
  const scenarioId = randomUUID()
  const run = await new CalculateRevision({
    ...dependencies,
    timer: { nowMs: () => 1 },
    commitSha: 'development',
  }).execute({
    id: randomUUID(),
    organizationId: scope.organizationId,
    revisionId,
    input,
    requestedBy: requester,
    requestId: randomUUID(),
    createdAt: now,
  })
  const source: FixedLegacyReplaySource = {
    projectId: randomUUID(),
    scenarioId,
    revision: {
      id: revisionId,
      organizationId: scope.organizationId,
      scenarioId,
      number: 1,
      parentRevisionId: null,
      input,
      inputSchemaVersion: input.schemaVersion ?? 3,
      inputHash: await revisionInputHash(input, hasher),
      inputSizeBytes: new TextEncoder().encode(canonicalJson(input)).byteLength,
      referenceReleaseId: input.releaseId,
      note: '합성 unit fixture',
      assumptions: { owner: 'demo', memo: '', openItems: [] },
      source: 'editor',
      createdBy: requester,
      createdAt: now,
      requestId: randomUUID(),
    },
    run,
  }
  return { input, scope, source, dependencies }
}
