import type { MeasuredThroughputDto, ThroughputDto } from '@/application/dtos/scenario-overview'
import type { MeasuredThroughput } from '@/application/scenario/crossover-basis'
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

export function toMeasuredThroughputDto(measured: MeasuredThroughput): MeasuredThroughputDto {
  return {
    tokensPerGpuPerMonth: measured.tokensPerGpuPerMonth.toString(),
    approximated: measured.approximated,
  }
}
