/** 동작이 던진 오류를 반환한다. 오류가 발생하지 않으면 테스트를 실패로 처리한다. */
export function captureError(action: () => unknown): unknown {
  try {
    action()
  } catch (error) {
    return error
  }
  throw new Error('예상한 오류가 발생하지 않았다.')
}
