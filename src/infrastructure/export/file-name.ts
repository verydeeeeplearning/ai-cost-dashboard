const UNSAFE_FILE_NAME_PATTERN = /[^A-Za-z0-9._-]+/g

/** 내보내는 파일의 이름이다. 운영체제에서 파일 이름에 사용할 수 없는 문자는 하이픈으로 바꾼다. */
export function exportFileName(baseName: string, extension: string): string {
  return `${baseName.replace(UNSAFE_FILE_NAME_PATTERN, '-')}.${extension}`
}
