const FALLBACK = '/projects'
const LOCAL_ORIGIN = 'https://local.invalid'

/** 로그인 뒤 이동 주소는 같은 사이트의 절대 경로만 허용한다. */
export function safeReturnPath(value: string | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\u0000-\u001f]/.test(value)
  ) {
    return FALLBACK
  }
  try {
    return new URL(value, LOCAL_ORIGIN).origin === LOCAL_ORIGIN ? value : FALLBACK
  } catch {
    return FALLBACK
  }
}
