/** 입력 해시를 만든다. 같은 문자열은 항상 같은 16진 문자열을 반환한다. */
export interface Hasher {
  sha256Hex(text: string): Promise<string>
}

/** 원문 바이트의 해시를 만든다. 문자열로 바꾸지 않으므로 BOM과 줄바꿈 형식도 해시에 반영한다. */
export interface ByteHasher {
  sha256HexOfBytes(bytes: Uint8Array): Promise<string>
}
