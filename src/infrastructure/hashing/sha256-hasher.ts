import type { ByteHasher, Hasher } from '@/application/ports/hasher'

// FIPS 180-4의 SHA-256 상수다. 처음 64개 소수의 세제곱근 소수 부분의 첫 32비트다.
const ROUND_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

// 처음 8개 소수의 제곱근 소수 부분의 첫 32비트다.
const INITIAL_HASH = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]

/**
 * 입력 해시를 만드는 SHA-256 구현이다. 보안 목적이 아니라 같은 입력을 같은 계산 실행 ID로 식별하는 데 사용한다.
 * WebCrypto는 보안 컨텍스트(HTTPS, localhost)에서만 동작하므로, 모든 실행 환경에서 같은 결과를 내도록 직접 계산한다.
 */
export class Sha256Hasher implements Hasher, ByteHasher {
  async sha256Hex(text: string): Promise<string> {
    return sha256Hex(new TextEncoder().encode(text))
  }

  async sha256HexOfBytes(bytes: Uint8Array): Promise<string> {
    return sha256Hex(bytes)
  }
}

function sha256Hex(message: Uint8Array): string {
  const hash = Uint32Array.from(INITIAL_HASH)
  const words = new Uint32Array(64)
  for (const block of paddedBlocks(message)) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = block.getUint32(index * 4)
    }
    for (let index = 16; index < 64; index += 1) {
      const early = at(words, index - 15)
      const late = at(words, index - 2)
      const sigma0 = rotateRight(early, 7) ^ rotateRight(early, 18) ^ (early >>> 3)
      const sigma1 = rotateRight(late, 17) ^ rotateRight(late, 19) ^ (late >>> 10)
      words[index] = at(words, index - 16) + sigma0 + at(words, index - 7) + sigma1
    }
    compress(hash, words)
  }
  return [...hash].map((word) => word.toString(16).padStart(8, '0')).join('')
}

/** 메시지 뒤에 1비트, 0비트, 64비트 메시지 길이를 붙여 64바이트 블록으로 나눈다. */
function paddedBlocks(message: Uint8Array): DataView[] {
  const length = Math.ceil((message.length + 9) / 64) * 64
  const padded = new Uint8Array(length)
  padded.set(message)
  padded[message.length] = 0x80
  const view = new DataView(padded.buffer)
  const bitLength = message.length * 8
  view.setUint32(length - 8, Math.floor(bitLength / 2 ** 32))
  view.setUint32(length - 4, bitLength >>> 0)
  return Array.from(
    { length: length / 64 },
    (_, index) => new DataView(padded.buffer, index * 64, 64),
  )
}

/** 블록 하나로 해시 상태를 갱신한다. 변수 이름은 FIPS 180-4의 표기(a~h)를 따른다. */
function compress(hash: Uint32Array, words: Uint32Array): void {
  const state = Uint32Array.from(hash)
  for (let index = 0; index < 64; index += 1) {
    const a = at(state, 0)
    const b = at(state, 1)
    const c = at(state, 2)
    const d = at(state, 3)
    const e = at(state, 4)
    const f = at(state, 5)
    const g = at(state, 6)
    const h = at(state, 7)
    const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
    const choice = (e & f) ^ (~e & g)
    const first = h + sum1 + choice + at(ROUND_CONSTANTS, index) + at(words, index)
    const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
    const majority = (a & b) ^ (a & c) ^ (b & c)
    state.set([first + sum0 + majority, a, b, c, d + first, e, f, g])
  }
  for (let index = 0; index < 8; index += 1) {
    hash[index] = at(hash, index) + at(state, index)
  }
}

/** 형식화 배열의 범위 안 색인만 읽으므로 값이 항상 있다. Uint32Array는 대입할 때 32비트로 자른다. */
function at(array: Uint32Array, index: number): number {
  return array[index] as number
}

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits))
}
