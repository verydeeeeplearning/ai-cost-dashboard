import { InvalidInputError } from '@/domain/errors/domain-error'
import type { Decimal } from './decimal'

export const GPU_VENDORS = Object.freeze(['nvidia', 'amd'] as const)
export type GpuVendor = (typeof GPU_VENDORS)[number]

/**
 * GPU 하드웨어 1종이다. id는 InferenceX의 기본 하드웨어 키(예를 들어 h100, b200, mi355x)이며, 워크북의 A100은
 * a100이다. 임대 단위는 한 번에 임대하는 GPU 수의 선택지다(예를 들어 1, 8, 72).
 */
export interface GpuHardware {
  readonly id: string
  readonly vendor: GpuVendor
  readonly name: string
  /** GPU 1개의 메모리(GB)다. */
  readonly memoryGb: Decimal
  readonly rentalUnits: readonly Decimal[]
}

export type GpuHardwareProps = GpuHardware

export interface HardwareCatalog {
  /** 목록 순서의 하드웨어다. */
  list(): readonly GpuHardware[]
  /** 키를 정규화해 찾는다. 목록에 없으면, undefined다. */
  find(key: string): GpuHardware | undefined
  /** 키를 정규화해 찾는다. 목록에 없으면, 입력 오류다. */
  require(key: string): GpuHardware
}

const FIELD = 'hardwareId'

/**
 * 하드웨어 키를 기본 키로 정규화한다. 소문자로 바꾸고, 첫 밑줄 뒤의 접미사(메모리 형식, 프레임워크, 추측 디코딩
 * 표시)를 제거한다. 예를 들어 h200_sxm과 mi355x_atom_mtp는 h200과 mi355x다.
 */
export function normalizeHardwareKey(raw: string): string {
  const [base = ''] = raw.trim().toLowerCase().split('_')
  if (base.length === 0) {
    throw new InvalidInputError(FIELD, `하드웨어 키가 비어 있다: '${raw}'`)
  }
  return base
}

/** 하드웨어 목록을 만든다. 목록 자료는 인프라 계층이 주입하고, 기본 키가 겹치면, 거부한다. */
export function createHardwareCatalog(items: readonly GpuHardwareProps[]): HardwareCatalog {
  const hardware = items.map(createGpuHardware)
  const byId = new Map<string, GpuHardware>()
  for (const item of hardware) {
    if (byId.has(item.id)) {
      throw new InvalidInputError(FIELD, `같은 하드웨어 키가 두 번 있다: ${item.id}`)
    }
    byId.set(item.id, item)
  }
  const list = Object.freeze(hardware)
  const find = (key: string) => byId.get(normalizeHardwareKey(key))
  return Object.freeze({
    list: () => list,
    find,
    require: (key: string) => {
      const found = find(key)
      if (found === undefined) {
        throw new InvalidInputError(FIELD, `목록에 없는 하드웨어다: ${key}`)
      }
      return found
    },
  })
}

function createGpuHardware(props: GpuHardwareProps): GpuHardware {
  if (!(GPU_VENDORS as readonly string[]).includes(props.vendor)) {
    throw new InvalidInputError('vendor', `지원하지 않는 공급사다: ${props.vendor}`)
  }
  if (props.name.trim().length === 0) {
    throw new InvalidInputError('name', '하드웨어 이름이 비어 있다.')
  }
  if (!props.memoryGb.isPositive()) {
    throw new InvalidInputError('memoryGb', 'GPU 메모리는 0보다 커야 한다.')
  }
  if (
    props.rentalUnits.length === 0 ||
    props.rentalUnits.some((unit) => !unit.isPositive() || !unit.isInteger())
  ) {
    throw new InvalidInputError('rentalUnits', '임대 단위는 1개 이상의 양의 정수여야 한다.')
  }
  return Object.freeze({
    id: normalizeHardwareKey(props.id),
    vendor: props.vendor,
    name: props.name,
    memoryGb: props.memoryGb,
    rentalUnits: Object.freeze([...props.rentalUnits]),
  })
}
