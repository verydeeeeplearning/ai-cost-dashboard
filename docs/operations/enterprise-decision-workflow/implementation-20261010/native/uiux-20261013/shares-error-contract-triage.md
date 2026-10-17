# 공유·최종 화면 오류 표시 계약 조사

2026-10-14 source149 동결 중 읽기 전용 조사입니다. 제품·시험·runner·DA를 변경하거나 실행하지 않았습니다. 부모 QA와 타인 변경을 보존했습니다. 앞선 `evidence-rights-revocation-triage.md`, `evidence-alert-repair.md`의 일반 문구와 HTTP 검증 분리 원칙을 재사용합니다.

## 완료된 shares 실패

현재 실행은 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601`입니다. 조사 시점 `fixture-shares.log`는 첫 시험 PASS, 두 번째·세 번째 FAIL을 기록하고 뒤 시험은 진행 상태였습니다. 전체 shares 결과는 확정하지 않습니다.

### 권리 회수 시험

`test/e2e/enterprise-local-shares/shares.spec.ts:146`의 실패 지점은 **:160**입니다. error-context.md는 alert에 `403`을 기대했으나 다음 문구를 받았다고 기록합니다.

> 현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요.

기대 숫자와 한국어 오류 표시의 차이가 실제 실패 원인입니다. trace.network는 익명 GET401, 생성POST201, 조회GET200 양성 이후 권리 회수의 마지막 GET403을 기록합니다. 권리 없는 조회가200으로 성공한 증거는 없습니다. 초기 화면 metadata 양성은 시험에서 확인하고 권리를 회수했습니다.

단, :160 중단 뒤 metadata 제거·다운로드 버튼 비활성·실제 download403·counts 불변·작성자 취소 가능·증거 저장은 **이 실행에서 미검증**입니다. “조회403을 봤다”는 이유로 해당 후속 보안 oracle까지 통과로 올리지 않습니다. snapshot에는 alert만 보였지만 전체 원문·금액·캐시 비노출을 이를 통해 모두 확정하지 않습니다.

### 감사 실패·동일 명령 재시도 시험

`shares.spec.ts:170`도 별도 error-context가 생겼습니다. **:179**에서 `500` 숫자를 기대하지만 실제 alert는 다음 문구입니다.

> 서버 오류로 처리 결과를 확인하지 못했습니다. 표시 결과를 초기화했습니다. 현재 기록을 조회하고 필요한 경우 같은 요청으로 다시 확인하세요.

trace는 해당 생성 POST500을 기록합니다. 현재 실패는 숫자 assertion의 표시 계약 불일치입니다. 이후 rollback counts, 같은 요청 key/bodyHash, 취소 실패·재시도·최종 사건 수 검사는 :179에서 중단돼 아직 확인하지 못했습니다. 같은 시험의 **:194**에도 `500` 기대가 있으나 이 실행에서는 도달하지 않았습니다. :194의 FAIL을 확정하지 않습니다.

## 실제 제품 계약

`src/presentation/enterprise/server-command-error-view.tsx:10`은401/403을 권한·초기화·재확인 문구로, :18은500이상 상태를 서버 오류·초기화·현재 기록 조회와 같은 요청 확인 안내로 표시합니다. ServerCommandErrorView는 alert에 업무 문장, 별도 details에 code/HTTP/requestId를 둡니다.

`src/app/enterprise/server/server-review-share-client.tsx:49`의 명령 clear는view/downloaded를 비우고 :119에서 오류 컴포넌트를 사용합니다. 다운로드는view.receipt가 없으면 비활성이고 취소는shareId를 기준으로 별도 행동입니다. `useServerCommand`는실제 PlatformApiError.status/code를 유지하며 표시만한국어로변환합니다. 따라서 숫자를alert에 되돌리는제품수리가 필요하다는근거는없습니다. 실제clear/취소동작의동적완료는중단된후속시험을끝까지확인해야합니다.

## final 화면의 잠재 불일치: FAIL 미확정

`test/e2e/enterprise-ui-final/screens.spec.ts:223`은 운영 저장의 alert에 `HTTP 403`, :234는 서버 실패의 alert에 `HTTP 503`을 기대합니다. 운영 panel도같은ServerCommandErrorView/useServerCommand를사용하므로현재표시계약과정적으로맞지않습니다. 403은위권한안내,503은위서버오류안내가alert에표시되고숫자는기술상세에보존됩니다.

해당후속시험은조사요청시실행중또는미실행이므로 **예상되는표시assertion불일치**로만기록합니다. 실제FAIL·HTTP우회·입력손실을확정하지않습니다. 해당시험의결과제거·저장버튼차단·입력0.65보존·권리복원재조회·503뒤입력보존과회복은유지해야합니다.

## 최소 대응 제안

부모QA 종료후 별도수정승인이있다면완료된실패의alert assertion만해당권한/서버오류의정확한전체업무문구로맞추는최소시험수리를검토할수있습니다. 기술status 검사가필요하면실제응답status나노출된오류상세를별도로확인합니다. 아무alert가있으면통과시키거나실제HTTP403/500·download·metadata제거·counts·동일key/body·원본bytes/hash 검사를완화/제거하지않습니다. 현재동결중에는어떤수정도하지않았습니다.

## 조사 시점 hash

- shares.spec.ts: `13b1d01a8fd3bc5922cc406e93fece2d628dd0e7441745798a5155b54c6ea687`
- final/screens.spec.ts: `5c9961fa040ad1a055735e7178a9d24372e62d6226b3605442d26d3524dc30ae`
- server-command-error-view.tsx: `a9d9d964d9e4a751dcc7a730f0efcee0af201af635d2c5e3495ed659d1cd20b2`

실행source149 전체명세와현재파일의독립완전대사는이hash만으로주장하지않습니다. 기록된실패trace와현재소스계약을대조한결과입니다.
