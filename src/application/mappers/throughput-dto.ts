import type { ThroughputDto } from '@/application/dtos/scenario-overview'
import type { ScenarioThroughput } from '@/application/scenario/scenario-model'

export function toThroughputDto(throughput: ScenarioThroughput): ThroughputDto {
  return {
    tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth.toString(),
    source: throughput.source,
    ...(throughput.sourceRef === undefined ? {} : { sourceRef: throughput.sourceRef }),
    ...(throughput.measuredAt === undefined ? {} : { measuredAt: throughput.measuredAt }),
    ...(throughput.curve === undefined
      ? {}
      : {
          curve: throughput.curve.map(({ interactivity, throughput: tokensPerGpuPerMonth }) => ({
            interactivity: interactivity.toString(),
            tokensPerGpuPerMonth: tokensPerGpuPerMonth.toString(),
          })),
        }),
  }
}
