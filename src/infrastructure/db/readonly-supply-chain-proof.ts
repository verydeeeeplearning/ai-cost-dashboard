import 'server-only'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import type { PlatformDatabase } from './repositories/platform-database'
import { memoReadonlyFixedProof } from './readonly-query-snapshot'

/** 현재 접근 판단은 호출자가 수행하고, 같은 전체 입력·문서의 고정 재현만 공유합니다. */
export async function verifyReadonlySupplyChainProof(
  database: PlatformDatabase,
  input: DecisionSupplyChainDraftInput,
  document: SupplyChainComparisonDto,
): Promise<void> {
  await memoReadonlyFixedProof(
    database,
    'supply_chain',
    { kind: 'artifact_reproduction/1', input, document },
    async () => {
      await reproduceSupplyChainAtArtifact(input, document, new NodeSha256Hasher())
    },
  )
}
