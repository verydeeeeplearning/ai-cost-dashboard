/** 입력 해시를 만든다. 같은 문자열은 항상 같은 16진 문자열을 반환한다. */
export interface Hasher {
  sha256Hex(text: string): Promise<string>
}
