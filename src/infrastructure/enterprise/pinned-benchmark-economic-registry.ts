import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublicEconomicInputReader,
  PublishedPublicEconomicBindingReader,
  PublicEconomicReferenceRequest,
} from '@/application/enterprise/ports/public-economic-references'
import type { PublicEconomicSourcePlan } from '@/application/enterprise/use-cases/prepare-public-economic-sources'
import { BundledPublicEconomicRegistry } from './bundled-public-economic-registry'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import snapshot from '../reference-data/benchmarks/2026-09-29-inferencex.json'

export const PINNED_CAPACITY_BENCHMARK = {
  kind: 'benchmark' as const,
  revisionId: 'inferencex-2026-09-29',
  itemId: '["minimaxm3","h100","vllm","fp8","none",false,"fixed",8192,1024,"2026-06-15"]',
}
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
const normalizedHash = hash(snapshot)
const marker = publishedPublicEconomicSourceMarker(
  `${snapshot.snapshotId}:${hash(PINNED_CAPACITY_BENCHMARK.itemId)}`,
  normalizedHash,
)

/** 하나의 고정 곡선만 등록합니다. 나머지 곡선의 이용권을 함께 승인하지 않습니다. */
export function preparePinnedCapacityBenchmarkSource(): PublicEconomicSourcePlan {
  const curve = snapshot.curves.find((c) => c.id === PINNED_CAPACITY_BENCHMARK.itemId)
  if (!curve) throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    revisionId: snapshot.snapshotId,
    normalizedHash,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'public_benchmark',
        publisher: 'InferenceX',
        sourceLocation: curve.runUrl ?? snapshot.source.apiBaseUrl,
        accessMethod: 'link',
        sourceUnit: 'tokens_per_second_per_gpu',
        sourceSchemaVersion: marker,
        catalogSourceId: null,
      },
    },
    rights: {
      evidenceLocation: 'https://inferencex.semianalysis.com/about',
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'allowed',
        internal_report: 'allowed',
        external_report: 'unconfirmed',
        redistribute: 'unconfirmed',
      },
      validFrom: null,
      validUntil: null,
      attribution: `SemiAnalysis InferenceX™ · ${snapshot.snapshotId} · 조회 ${snapshot.source.retrievedAt}`,
      restrictions: [
        '2026-10-16 공식 About의 자체 분석 이용 안내를 확인했습니다. 선택한 고정 곡선의 내부 용량 계획에 한정합니다.',
        '고객 품질·현재 공급 가용성·전체 응답시간·배치 토폴로지를 확인하지 않습니다. 앱 코드를 복사하지 않으며 외부 보고·원시 자료 재배포 권리는 미확인입니다.',
      ],
    },
  }
}
export class PinnedBenchmarkEconomicRegistry implements PublicEconomicInputReader {
  private readonly reader = new BundledPublicEconomicRegistry()
  constructor(private readonly bindings: PublishedPublicEconomicBindingReader) {}
  async list() {
    return []
  }
  private matches(r: PublicEconomicReferenceRequest) {
    return (
      r.kind === 'benchmark' &&
      r.revisionId === PINNED_CAPACITY_BENCHMARK.revisionId &&
      r.itemId === PINNED_CAPACITY_BENCHMARK.itemId
    )
  }
  async readFixed(r: PublicEconomicReferenceRequest) {
    if (!this.matches(r)) return null
    const metadata = await this.reader.readFixed(r)
    if (!metadata) return null
    if (
      r.expectedNormalizedHash !== undefined &&
      r.expectedNormalizedHash !== metadata.normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { ...metadata, sourceRevisionId: await this.bindings.findSourceRevision(marker) }
  }
  async readInput(r: PublicEconomicReferenceRequest) {
    return (await this.readFixed(r)) ? this.reader.readInput(r) : null
  }
  async listFixedItems(r: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (r.kind !== 'benchmark' || r.revisionId !== PINNED_CAPACITY_BENCHMARK.revisionId) return []
    if (!Number.isSafeInteger(r.limit) || r.limit < 1 || r.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const metadata = await this.readFixed(PINNED_CAPACITY_BENCHMARK)
    if (!metadata || Object.entries(r.conditions).some(([k, v]) => metadata.conditions[k] !== v))
      return []
    return [{ ...PINNED_CAPACITY_BENCHMARK, expectedNormalizedHash: metadata.normalizedHash }]
  }
}
