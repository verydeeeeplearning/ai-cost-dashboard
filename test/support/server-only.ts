/**
 * Vitest와 tsx에서 server-only 패키지를 대신하는 빈 모듈이다. server-only는 Next.js 서버 번들(react-server 조건)에서만 빈
 * 모듈로 해석되고, 다른 실행 환경에서는 가져오는 즉시 예외를 발생시킨다. 따라서 vitest.config.mts의 별칭(resolve.alias)으로
 * server-only를 빈 모듈에 연결한다.
 */
export {}
