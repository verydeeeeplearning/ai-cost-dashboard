import { z } from 'zod'

// InferenceX Data API v1 응답의 스키마다. 알 수 없는 필드는 허용하고(z.object의 기본 동작), 스냅숏에 사용하는 필드만
// 검사한다. 필드 정의는 공개 OpenAPI 3.1 문서(/api/openapi.json)와 2026-09-29 조회 응답을 기준으로 한다.

const nonEmpty = z.string().min(1)
export const optionsSchema = z.object({
  apiVersion: nonEmpty,
  models: z.array(
    z.object({
      name: nonEmpty,
      dbKeys: z.array(nonEmpty).min(1),
      category: z.string().optional(),
      releaseDate: z.string().optional(),
    }),
  ),
  sequences: z.array(
    z.object({
      key: nonEmpty,
      isl: z.number().positive().nullable(),
      osl: z.number().positive().nullable(),
      kind: nonEmpty,
      deprecated: z.boolean().optional(),
    }),
  ),
  hardware: z.array(
    z.object({
      key: nonEmpty,
      label: nonEmpty,
      vendor: nonEmpty,
      costPerHour: z
        .object({ h: z.number().nonnegative(), r: z.number().nonnegative() })
        .optional(),
    }),
  ),
})
export const gpuSpecsSchema = z.object({
  apiVersion: nonEmpty,
  chips: z.array(
    z.object({
      key: nonEmpty,
      label: nonEmpty,
      vendor: nonEmpty,
      memoryGB: z.number().positive(),
      scaleUpWorldSize: z.number().int().positive(),
    }),
  ),
})
export const benchmarkRowsSchema = z.array(
  z.object({
    id: z.union([z.number().int(), nonEmpty]),
    hardware: nonEmpty,
    framework: nonEmpty,
    model: nonEmpty,
    precision: nonEmpty,
    spec_method: nonEmpty,
    disagg: z.boolean(),
    benchmark_type: nonEmpty,
    isl: z.number().positive().nullable(),
    osl: z.number().positive().nullable(),
    conc: z.number().int().positive(),
    image: z.string().nullable().optional(),
    // 지표 표에는 문자열 값(예를 들어 router_name)도 있으므로, 곡선에 사용하는 숫자 지표만 검사한다.
    metrics: z.object({
      tput_per_gpu: z.number().optional(),
      mean_intvty: z.number().optional(),
      input_tput_per_gpu: z.number().optional(),
      output_tput_per_gpu: z.number().optional(),
    }),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    run_url: z.string().nullable().optional(),
  }),
)

export type InferenceXOptions = z.infer<typeof optionsSchema>
export type InferenceXGpuSpecs = z.infer<typeof gpuSpecsSchema>
export type InferenceXBenchmarkRow = z.infer<typeof benchmarkRowsSchema>[number]
