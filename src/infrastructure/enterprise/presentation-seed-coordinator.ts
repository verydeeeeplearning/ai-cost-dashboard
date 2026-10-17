import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PresentationCaseBinding,
  PresentationSeedReceipt,
} from '@/application/enterprise/dtos/presentation-cases'
import type { FilePresentationCaseCatalog } from './file-presentation-case-catalog'
import { parsePresentationSeedReceipt, readPresentationDataset } from './presentation-case-catalog'

export interface PresentationPreparationStep {
  readonly id: string
  readonly inputHash: string
  readonly caseKeys: readonly string[]
  readonly execute: () => Promise<readonly PresentationCaseBinding[]>
}
type Input = Pick<
  PresentationSeedReceipt,
  'organizationId' | 'dataMode' | 'sessionId' | 'datasetVersion' | 'services'
>

/** 기존 seed 명령의 멱등성을 사용하며 단계 전후의 참조만 원자적으로 보존합니다. */
export async function preparePresentationSeed(
  deps: {
    readonly catalog: Pick<FilePresentationCaseCatalog, 'inspect' | 'save'>
    readonly verify: (binding: PresentationCaseBinding) => Promise<void>
    readonly now: () => string
  },
  input: Input,
  steps: readonly PresentationPreparationStep[],
) {
  const dataset = readPresentationDataset()
  const allKeys = steps.flatMap((step) => [...step.caseKeys])
  if (
    input.datasetVersion !== dataset.version ||
    input.services.length !== 12 ||
    dataset.services.some((s) => !input.services.some((pin) => pin.key === s.key)) ||
    steps.length === 0 ||
    steps.length > 160 ||
    steps.some(
      (step) =>
        !/^[a-z][a-z0-9-]{0,23}$/.test(step.id) ||
        step.id === 'services' ||
        !/^[a-f0-9]{64}$/.test(step.inputHash),
    ) ||
    new Set(steps.map((step) => step.id)).size !== steps.length ||
    new Set(allKeys).size !== allKeys.length ||
    allKeys.some((key) => !dataset.cases.some((row) => row.key === key))
  )
    throw new PlatformError('MALFORMED_REQUEST')
  const initial = parsePresentationSeedReceipt({
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    sessionId: input.sessionId,
    datasetVersion: input.datasetVersion,
    services: input.services,
    format: 'enterprise-presentation-seed/1',
    createdAt: deps.now(),
    state: 'preparing',
    completedSteps: ['services'],
    bindings: [],
  })
  let cursor = await deps.catalog.inspect(initial)
  if (cursor) {
    const saved = cursor.receipt
    const pins = (value: Input['services']) => [...value].sort((a, b) => a.key.localeCompare(b.key))
    if (canonicalJson(pins(saved.services)) !== canonicalJson(pins(initial.services)))
      throw new PlatformError('FINGERPRINT_CHANGED')
    const markers = new Set(['services'])
    let incomplete = false
    for (const step of steps) {
      const done = `done:${step.id}:${step.inputHash}`
      const running = `running:${step.id}:${step.inputHash}`
      markers.add(done)
      markers.add(running)
      const previous = saved.completedSteps.filter(
        (marker) =>
          marker.startsWith(`done:${step.id}:`) || marker.startsWith(`running:${step.id}:`),
      )
      if (previous.some((marker) => marker !== done && marker !== running))
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (previous.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
      if (previous.includes(done)) {
        if (
          incomplete ||
          step.caseKeys.some((key) => !saved.bindings.some((b) => b.catalogKey === key))
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      } else {
        if (incomplete && previous.includes(running)) throw new PlatformError('INTEGRITY_VIOLATION')
        incomplete = true
        if (step.caseKeys.some((key) => saved.bindings.some((b) => b.catalogKey === key)))
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    if (
      !saved.completedSteps.includes('services') ||
      new Set(saved.completedSteps).size !== saved.completedSteps.length ||
      saved.completedSteps.some((marker) => !markers.has(marker)) ||
      saved.bindings.some((binding) => !allKeys.includes(binding.catalogKey))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (saved.state === 'ready' && incomplete) throw new PlatformError('FINGERPRINT_CHANGED')
    for (const binding of saved.bindings) await deps.verify(binding)
  } else {
    cursor = await deps.catalog.save(initial, 0)
  }
  for (const step of steps) {
    const done = `done:${step.id}:${step.inputHash}`
    const running = `running:${step.id}:${step.inputHash}`
    if (cursor.receipt.completedSteps.includes(done)) continue
    cursor = await deps.catalog.save(
      {
        ...cursor.receipt,
        state: 'preparing',
        completedSteps: [
          ...cursor.receipt.completedSteps.filter((marker) => marker !== running),
          running,
        ],
      },
      cursor.generation,
    )
    try {
      const bindings = await step.execute()
      if (
        bindings.length !== step.caseKeys.length ||
        new Set(bindings.map((binding) => binding.catalogKey)).size !== bindings.length ||
        bindings.some((binding) => !step.caseKeys.includes(binding.catalogKey))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const receipt = parsePresentationSeedReceipt({
        ...cursor.receipt,
        bindings: [...cursor.receipt.bindings, ...bindings],
        completedSteps: [
          ...cursor.receipt.completedSteps.filter((marker) => marker !== running),
          done,
        ],
      })
      for (const binding of bindings) await deps.verify(binding)
      cursor = await deps.catalog.save(receipt, cursor.generation)
    } catch (error) {
      try {
        await deps.catalog.save({ ...cursor.receipt, state: 'failed' }, cursor.generation)
      } catch (saveError) {
        throw new AggregateError(
          [error, saveError],
          '단계 실패와 준비 기록 저장 실패를 함께 보존합니다.',
        )
      }
      throw error
    }
  }
  return cursor.receipt.bindings.length === dataset.cases.length
    ? deps.catalog.save({ ...cursor.receipt, state: 'ready' }, cursor.generation)
    : cursor
}
