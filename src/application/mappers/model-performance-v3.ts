import type { ModelPerformanceSnapshotV3 } from '@/application/reference-data/model-performance-v3'
import { modelPerformanceSubjectV3Key } from '@/application/reference-data/model-performance-v3'
import type { ModelPerformanceV3ViewDto } from '@/application/dtos/model-performance-view'
import { deepFreeze } from './deep-freeze'

/** 형식3의 단위·조건은 유지하고 Decimal만 전달용 문자열로 바꿉니다. */
export function modelPerformanceV3ViewOf(
  snapshot: ModelPerformanceSnapshotV3,
): ModelPerformanceV3ViewDto {
  const { reliabilityLimit, ...source } = snapshot.source
  return deepFreeze({
    schemaVersion: 3,
    source: {
      ...source,
      snapshotId: snapshot.snapshotId,
      snapshotHash: snapshot.contentHash,
      ...(reliabilityLimit === undefined
        ? {}
        : {
            reliabilityLimit:
              reliabilityLimit === null
                ? null
                : {
                    ...reliabilityLimit,
                    value: reliabilityLimit.value.toString(),
                  },
          }),
    },
    metrics: snapshot.metrics,
    models: snapshot.models.map((model) => ({
      ...model,
      key: modelPerformanceSubjectV3Key(snapshot.source.sourceId, model.subject),
      measurements: model.measurements.map((measurement) => ({
        ...measurement,
        value: measurement.value?.toString() ?? null,
        low: measurement.low?.toString() ?? null,
        high: measurement.high?.toString() ?? null,
        confidence:
          measurement.confidence === null
            ? null
            : {
                ...measurement.confidence,
                level: measurement.confidence.level?.toString() ?? null,
              },
        conditions: {
          ...measurement.conditions,
          successThreshold: measurement.conditions.successThreshold?.toString() ?? null,
        },
      })),
    })),
    excluded: snapshot.excluded,
  })
}
