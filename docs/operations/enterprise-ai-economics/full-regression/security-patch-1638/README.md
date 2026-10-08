# Production 의존성 보안 패치

129c1fba 기준 pnpm audit --prod는 low1/moderate4/high3/critical0, 총8건이었다. Next와 eslint-config-next를16.3.6→16.3.8로, 해당 하위 source-map-js를1.2.1→1.2.2, sharp를0.35.4→0.35.5로 정확히 고정했다. root package/lock만 변경하며 전역 설정·인증·환경파일은 변경하지 않았다. lock 변경은 이 패키지군과 플랫폼 binary/peer-resolution이다.

수정 후 production audit exit0/취약점0, 실제 webpack+Next 생성 validator+TypeScript build exit0, 원본 tsconfig bytes 복원, 실제 native route/DB fixture 3파일15시험 PASS, typecheck/lint/format/arch1713·8928/check:static exit0이다. 기존 lint282warnings은 남아 있다. TC a9065b9 및 과거 bundle와 billing parser93bfcbf SHA가 그대로 검증됐다. 데이터/actor/auth는 합성 fixture이므로 실고객/Clerk/TCP 브라우저/운영 완료 증거가 아니다. 최근 whole는 별도 재실행하며 원래180은96/0/84를 유지한다.

원문 출처: [Next maintainer advisory](https://github.com/vercel/next.js/security/advisories/GHSA-cjq9-62q9-8jv4), [source-map-js1.2.2 release](https://github.com/7rulnik/source-map-js/releases/tag/v1.2.2), [sharp0.35.5 release](https://github.com/lovell/sharp/releases/tag/v0.35.5). native audit·install·build·검사 bytes/hash는 manifest에 보존한다. 앞선 full maxWorkers1 collection 정체의 원인을 해당 취약점으로 확정하지 않았다.
