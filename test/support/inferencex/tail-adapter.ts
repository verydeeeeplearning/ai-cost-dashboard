/** 공개 자료를 대체하지 않는 명시적 합성 parser→normalizer 시험 행이다. */
export function syntheticInferenceXTailRow(
  metrics: Record<string, unknown> = { ttft_p99_ms: '900', itl_p99_ms: '80' },
) {
  return {
    id: 'synthetic-tail-bridge-001',
    hardware: 'b200',
    framework: 'synthetic-framework',
    model: 'synthetic-model',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    benchmark_type: 'single_turn',
    isl: 1024,
    osl: 1024,
    conc: 8,
    date: '2026-10-01',
    run_url: 'https://example.test/synthetic-tail-run',
    metrics: { tput_per_gpu: 100, mean_intvty: 60, ...metrics },
    syntheticDependency: true,
    rawNote: '원시 행 해시에는 이 비정규화 메타데이터도 포함한다.',
  }
}
