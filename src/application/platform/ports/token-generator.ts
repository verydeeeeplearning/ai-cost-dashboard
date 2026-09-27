/** 공개 링크의 원문 토큰을 생성하고, 저장 전에 해시한다. */
export interface TokenGenerator {
  randomToken(): Promise<string>
}
