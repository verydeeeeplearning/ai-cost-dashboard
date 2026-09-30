import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { CurrentDataRepository } from '@/application/ports/current-data-repository'
import type {
  BenchmarkSnapshot,
  BenchmarkSummary,
} from '@/application/reference-data/benchmark-snapshot'
import {
  createBundledBenchmarkRepository,
  LATEST_BENCHMARK_SNAPSHOT_ID,
} from './bundled-benchmarks'
import type { JsonFetcher } from './http-reference-data'
import type { JsonBenchmarkRepository } from './json-benchmark-repository'
import { releaseIdOfSnapshot } from './release-benchmark-snapshots'

/** 릴리스 스냅숏 JSON의 경로(K4)다. */
export function benchmarkSnapshotPath(snapshotId: string): string {
  return `/api/benchmarks/snapshots/${encodeURIComponent(snapshotId)}`
}

/**
 * 공개 기준정보를 HTTP로 읽는 배포(catalogMode http)의 성능 스냅숏 저장소다(2C 5-7). 번들 스냅숏 ID는 번들 JSON을
 * 사용하고, 릴리스 스냅숏 ID는 K4로 한 번만 내려받는다. 최신 스냅숏은 현재 자료 묶음(A2)의 성능 스냅숏이고, 현재
 * 자료나 그 스냅숏을 읽지 못하면 번들 최신 스냅숏을 사용한다. 반면 시나리오가 지정한 스냅숏은 대체하지 않는다.
 */
export class HttpBenchmarkRepository implements BenchmarkRepository {
  private readonly inner: JsonBenchmarkRepository

  constructor(
    private readonly fetchJson: JsonFetcher,
    private readonly current: CurrentDataRepository,
  ) {
    this.inner = createBundledBenchmarkRepository((snapshotId) =>
      releaseIdOfSnapshot(snapshotId) === null ? undefined : () => this.load(snapshotId),
    )
  }

  getSnapshot(snapshotId?: string): Promise<BenchmarkSnapshot> {
    return snapshotId === undefined
      ? this.latest((id) => this.inner.getSnapshot(id))
      : this.inner.getSnapshot(snapshotId)
  }

  getSummary(snapshotId?: string): Promise<BenchmarkSummary> {
    return snapshotId === undefined
      ? this.latest((id) => this.inner.getSummary(id))
      : this.inner.getSummary(snapshotId)
  }

  private async latest<T>(read: (snapshotId: string) => Promise<T>): Promise<T> {
    try {
      return await read((await this.current.getCurrent()).benchmarkSnapshotId)
    } catch {
      return read(LATEST_BENCHMARK_SNAPSHOT_ID)
    }
  }

  private async load(snapshotId: string): Promise<unknown> {
    const response = await this.fetchJson(benchmarkSnapshotPath(snapshotId))
    if (response.status === 404)
      throw new ApplicationError(
        'BENCHMARK_SNAPSHOT_NOT_FOUND',
        `벤치마크 스냅숏이 없다: ${snapshotId}`,
      )
    if (response.status !== 200)
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        `벤치마크 스냅숏을 불러오지 못했다: ${snapshotId}`,
      )
    return response.body
  }
}
