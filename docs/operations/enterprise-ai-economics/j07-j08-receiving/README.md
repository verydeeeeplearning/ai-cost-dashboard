# J07·J08 Windows 통합 수신

저장 제한 checkpoint `e23a607985c1a4fdb8c9f092aa3bcf2a435ec4c2` 뒤 지정된 source/report leaf 4개를 통합했다. receiving-only `39f2a001`·`71b15df0`는 반영하지 않았다. 사용자 `output/`과 기존 DB·증거는 보존했다. 이번 수신에서 새 디스크 DB·Next 서버·build·coverage는 실행하지 않았다.

| Worker 원본 | 통합 사본 | 범위 |
| --- | --- | --- |
| bdab44b12f4a2f93f598ec7614c01f0649185afb | 092990fe | J07 청구 fixture 가져오기·확정·정정·고정 mapping·제한 비용 비교 UI |
| 6d1d92c36de099859bdd537a09006239f7e1626f | 3d27366f | J07 원본 browser/server/quality 및 수용 경계 보고 |
| 24273521ae5e32e97d0cb082e69ad2b9b06467dd | d7444068 | J08 고정 자료 유지·부분 교체·명시 제거·CAS·새 native TC/Economic 호출 UI |
| 62b47a17fced4def4fcba8c2acc7d9d31c6109bc | 0a9147f5 | J08 원본 browser/server/quality 및 disk 보류 보고 |

[bytes-verification.json](bytes-verification.json)은 네 커밋의 271개 file blob을 각 통합 사본과 대사하고, report manifest 248개 및 native manifest 222개의 SHA256/길이를 최종 source HEAD `0a9147f5990db800e93dff3c80a13b5c374af48f`에서 확인한다. 불일치는 0개다. 한국어·긴 경로는 Git NUL 목록과 `core.longpaths=true`로 읽었다. 원본 evidence는 formatter가 수정하지 않도록 경로를 지정했다.

통합 수신 후 `pnpm typecheck`, `pnpm lint:arch`(1717modules/8975dependencies), `pnpm check:static`, 수신 source ESLint `--max-warnings 0` 및 source Prettier가 exit0이다. API client 계약은 [native 결과](native/api-client-results.json)의 2파일4PASS이며 fetch mock이다. 이 시험을 실제 Next/DB/browser 결과로 확대하지 않는다. Worker의 실제 Chromium J07 3개/J08 6개 및 별도 owning125/127 검증은 원본 checkpoint 증거로 보존하고 이번 HEAD 전체 재실행으로 표현하지 않는다. J07 build PASS를 J08 build에 전용하지 않으며 J08 build는 UNRUN이다.

저장소 전체 `pnpm format:check`와 `pnpm lint`도 exit0이다. 새 검사 JSON 한 파일의 최초 포맷 경고를 교정한 뒤 전체 검사를 다시 실행했다. [린트 원본](native/lint.log)의 282개 기존 경고는 남아 있으며 오류는 0개다. 제품 source를 제외하지 않았고, worker manifest로 바이트를 검증하는 원본 evidence 경로만 formatter에서 보존했다.

## 제품 판정과 후속

- J07 전체는 FAIL이다. 같은 청구 service의 outcome/value 고정 결합, 반사실 입력 및 새 TC/Economic/보고 manifest 복합 경로가 완성되지 않았다. 비교의 `wholeTca:false`, `saving:null`, 미확인 ROI는 유지한다.
- J08·C10 전체는 UNRUN이다. 정상 공개자료 pointer를 포함한 고객 검토, 계약·매출 typed 자료, 성공 Economic1 및 원래 compound browser 여정이 남아 있다. 빈 공개자료 배열·측정 제거 및 Economic422 결과를 정상 성공 증거로 바꾸지 않는다.
- 고객 모드의 local fixture도 합성 자료다. 현재 DB 권한 대사 시험과 실제 고객·Clerk 인수는 구분한다. CUSTOMER-01~05 및 운영 DB·외부 수입·배포 보류를 유지한다.
- 원본 32기준14PASS/12FAIL/6UNRUN 및 10여정8PASS/1FAIL/1UNRUN은 [J07 원본 보고](../ui-worker-j07-billing/README.md), [J08 원본 보고](../ui-worker-j08-materials/README.md)에 보존돼 있다. 전체55/180 완료를 선언하지 않는다. 이전 공식180 96/0/84는 역사적 checkpoint이며 최신 전체 판정은 미실행이다.

추가 디스크/빌드 실행은 부모의 정리 대상 9개 절대 경로 및 UI 빌드 순서가 대사된 뒤 새 실행 경로에서 진행한다. 기존 DB를 지우거나 junction을 변경하는 실행은 없다. 새 대상 경로는 `.data/enterprise-test-runs/<새 UUID>`이며 현재 3개의 closed DB 경로는 작업 루트 `integration-current-paths-20261008.txt`에 보존돼 있다.

추가 후속 source `59bb41aa7b7ec1bbc2fd7f129f5cdeb20f6a1eb8`→`e83df3e9`, 보고 `1705038175ac48d91af508b091ac1e09b919b5aa`→`66f16453`, 증거 교정 `ec0cdf24e3cb194fea00f1b4bbdb9b26002cd522`→`1e05ba02`도 반영했다. [추가 대사](extra-bytes-verification.json)의22/53/7개 file blob과 native44개 SHA256·길이 불일치0이다. 원본146 단위/DOM 및 worker browser 보고는 해당 baseline 증거로 보존하며 최신 whole/browser/build PASS로 전용하지 않는다.

[공통 계약](current-shared-contracts.md)에 기존 root/TC CSV/portfolio 현재 승인·예약 GET과 새 [청구→고정 native 원장](../billing-scope/ledger-materialization/README.md) 연결을 기록했다. API·DB 국소 결과와 J07/J08 전체 여정 판정은 별도다.
