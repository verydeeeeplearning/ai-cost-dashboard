# Actual Next 후보 저장·확대 시험 조사

2026-10-14 source149 동결 중 읽기 전용 조사입니다. 제품·시험·fixture·서버·빌드를 변경하거나 실행하지 않았습니다. 현재 c076 native stage는 actual Next HTTP3PASS/후보 브라우저1FAIL로 종료됐습니다.

## 후보 실패의 실제 원인 범위

`public-api-candidates.spec.ts:23`은 첫 후보 저장 helper **:69**에서 `public-ledger-perceptron/perceptron-mk1.5`가 보이지 않아 실패했습니다. 실패는 새 한국어 안내에서 옛 숫자를 찾는 assertion이 아닙니다.

trace network를 읽으면 공개 가격 GET200 뒤 **tca-ledgers POST403**이 있습니다. 해당 response resource의 실제 JSON은 다음 오류 code를 포함합니다.

```text
ORIGIN_MISMATCH
다른 사이트에서 보낸 요청이라 처리하지 않았다.
retryable: false
```

즉 후보 저장이 서버에서 origin 검사로 거부됐고, UI의 권한 안내는 이403의 공통 표시입니다. process 권리 회수·실제 고객 연결·공개 가격 수집 실패·성능 지연으로 원인을 바꾸면 안 됩니다. snapshot에는 원래 문의2만/input2000/output500과 두 고정 가격 후보가 남고 ledger는 생성되지 않았습니다. 실패 전에 실제 공개 가격의 네 observations, unknown 적용일/지역, 부분 가격 양성 등을 시험이 확인했습니다.

## Origin 문맥의 대사

실패 요청의 trace는 URL `http://127.0.0.1:3308/.../tca-ledgers`, Host127.0.0.1:3308, Origin `http://127.0.0.1:3308`, Referer도 같은 host를 기록합니다. 브라우저 관점에서는 같은 origin입니다. 제품 `src/infrastructure/http/origin.ts`는 Origin을 서버 Request.url.origin과 **정확히 일치**시킵니다. 실제 서버 쪽 Request.url이 어떤 host로 해석됐는지는 response에 없어 이 trace만으로 직접 값까지 확정하지 못했습니다.

통과한 `next-http.spec.ts:15~18`은 native HTTP origin/baseURL을 **localhost**로 명시합니다. 반면 public-api-candidates는 별도 test.use host 지정 없이 fixture stage의127.0.0.1 baseURL로 브라우저를 엽니다. 세 actual HTTP 시험이 localhost 문맥으로 성공한 점과 브라우저127.0.0.1에서 ORIGIN_MISMATCH가 나온 점은 **native fixture의 host 문맥 불일치**를 먼저 검토할 근거입니다. UI 저장의 동시 세 클릭만으로 권리403을 설명하지 않습니다.

최소 후속 조사·수리 후보는 native browser baseURL과 서버 canonical Request origin을 같은 localhost 또는 동일 검증 host로 맞추는 것입니다. 이는 부모 QA 종료 뒤 별도 승인과 서버 Request origin 대사를 거쳐 확정해야 합니다. 제품 requireSameOrigin을 제거하거나127.0.0.1/localhost를 무조건 같은 사이트로 허용하는 수리는 금지합니다. fixture/host를 맞춘 뒤 같은 세 클릭의 원장1건/후보2건·partial 비용/공수 누락·정정·과거 고정 불변·process/read 회수·role·counts·현재 공개 가격 원문 oracle을 그대로 실행해야 합니다. 이후 HTTP403 숫자 안내 assertion은 이전 오류 표시 조사와 같은 잠재 차이지만 현재 시험은 그 위치까지 도달하지 않았습니다.

## native-zoom 보조 로그

v6 `native-zoom.spec.ts:17`의 완료된 실패는 `launchPersistentContext: Target page, context or browser has been closed`입니다. 로그는 고유 namespace의 긴 profile 경로와 `GPUPersistentCache` 생성 실패(error0x3), cache file 열기 실패를 기록합니다. 이는 브라우저 시작/프로필 저장 문제의 직접 관측이며 실제200% reflow 실패 증거가 아닙니다.

긴 namespace 경로가 유일 원인인지 Windows 권한·캐시·Chromium 종료의 다른 원인인지 현재 로그만으로 확정하지 않습니다. 최소 후속안은 기존 자료를 보존하고 guard에 포함한 고유 짧은 profile 경로로 독립 실행 범위를 설계해 startup 증거를 대사하는 것입니다. 기존 profile 삭제·기본 temp로 숨기기·guard root 누락·zoom 시험 skip·CSS 확대를 실제 toolbar 확대 대신 PASS로 기록하는 방법은 제외합니다.

## 현재 판정

native 후보는 **실제 origin 입력 거부로 저장 미완료**, zoom은 **브라우저 startup 실패로 과업 미검증**입니다. 두 항목 모두 고객 데이터 연결이나 성능 최적화 재개를 요구하는 근거가 없습니다. 기존41개 실패를 면제 근거로 쓰지 않고, 본문·표·실적·비용·정정·권리 oracle을 보존한 검증 환경 대사를 우선합니다. 이번 조사에서 새 실행이나 source149 변경은 없습니다.
