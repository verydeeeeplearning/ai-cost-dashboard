# actual Next fixture의 origin 실패 원인

**native 후보 1FAIL과 canonical 5FAIL의 직접 선행 실패는 모두 브라우저 POST의 403 ORIGIN_MISMATCH입니다.** canonical의 서로 다른 selector 오류도 각 실패 trace의 응답 원문을 읽어 같은 거부 코드와 연결했습니다. 최소 수리는 actual Next 전용 fixture의 browser/API/runner origin을 localhost로 맞추는 것입니다. 운영 requireSameOrigin을 완화할 이유는 없습니다.

실행은 fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601입니다. native는 3PASS/1FAIL, canonical은 0PASS/5FAIL이며 두 stage는 종료됐습니다. 읽기 시각은 2026-10-14T02:40:25.185600+00:00입니다. source149 동결 중 소스·시험·output·runner·DB를 수정하지 않았고 테스트·서버·빌드·그래프·DA를 실행하지 않았습니다. ZIP은 메모리에서 읽었으며 새 압축 해제본을 만들지 않았습니다.

## 1. 6개 실패의 실제 응답과 selector 대사

모든 아래 browser POST의 요청 URL/Host는 127.0.0.1:3308이고 Origin은 http://127.0.0.1:3308입니다. 각 trace의 response JSON에는 code=ORIGIN_MISMATCH, retryable=false가 있습니다. 가격·계산·권리 회수로 오류 원인을 바꾸지 않습니다.

| 시험 | 선행 browser POST | 실제 응답 | 시험의 실패 위치 |
| --- | --- | --- | --- |
| native public-api-candidates | enterprise/tca-ledgers | 403 ORIGIN_MISMATCH | public-api-candidates.spec.ts:69의 public-ledger-perceptron/perceptron-mk1.5가 보이지 않습니다. ledger 저장이 거부됐습니다. |
| canonical 양의 승인 한도 | enterprise/portfolios/d2fa0db5-35f0-4fa3-8d83-a076bc246207/previews | 403 ORIGIN_MISMATCH | canonical-approval-amount.spec.ts:37→:31의 ‘서버 조합 고정 저장’ 버튼이 disabled입니다. 선행 preview가 거부됐습니다. |
| canonical S07 전환 계약 | enterprise/contract-transition-previews | 403 ORIGIN_MISMATCH | canonical-contract-tca.spec.ts:143의 transition-cash가 없습니다. 기대 금액 6,100,000의 계산 오산을 확인한 실패가 아닙니다. |
| canonical TC/CSV | enterprise/tca-evaluations/preview | 403 ORIGIN_MISMATCH | canonical-contract-tca.spec.ts:229의 ‘서버 TC 고정 저장’이 disabled입니다. CSV·권리 과업까지 도달하지 않았습니다. |
| canonical 공급 가격 | enterprise/provider-offerings | 403 ORIGIN_MISMATCH | canonical-provider-input.spec.ts:86→:54는 201을 기대했지만 403을 받았습니다. |
| canonical service bridge | enterprise/legacy-plan-ledgers/preview | 403 ORIGIN_MISMATCH | canonical-service-bridge.spec.ts:155는 200을 기대했지만 403을 받았습니다. |

같은 canonical trace에는 브라우저 이전의 APIRequest 양성이 있습니다. URL이 http://127.0.0.1:3308인 상태에서 명시한 Origin=http://localhost:3308으로 legacy-plan-ledgers/preview가 200, workload-bindings가 201, commercial-contracts와 recognition-policies가 201, tca-ledgers가 201을 받았습니다. 브라우저 자동 Origin=127인 요청과 의도한 서버 canonical origin=localhost가 갈리는 현상을 보여 줍니다. 모든 403을 origin 오류로 단정한 것은 아닙니다. 통과한 next-http 시험의 권리/철회 거부 403은 해당 oracle의 기대 결과로 구분합니다.

## 2. 실제 URL이 정해지는 코드 연결

| 소스 | 확인한 역할 |
| --- | --- |
| fixture-suite-run.py:125~139 | stage_env는 고유 포트·출력 root·NEXT_DIST_DIR와 actual Next 플래그를 지정합니다. hostname 계약을 별도 지정하지 않습니다. |
| fixture-stage.config.ts:55 | 원 config의 base.use를 펼친 뒤 baseURL을 http://127.0.0.1:${stage.port}로 무조건 덮습니다. |
| enterprise-ui-j01-playwright.config.ts:9 | 원 native config는 enterpriseUiOrigin(3192, 'localhost')입니다. wrapper가 이 hostname 계약을 덮습니다. |
| enterprise-ui-canonical-playwright.config.ts:16 | 원 canonical config도 enterpriseUiOrigin(3193, 'localhost')입니다. wrapper가 덮습니다. |
| next-http.spec.ts:14~16 | 시험 자체의 test.use localhost 및 명시한 writes Origin 때문에 wrapper의 127 baseURL과 별개로 localhost 요청을 수행합니다. actual Next 3개 양성 시험이 통과한 차이입니다. |
| canonical-contract-tca.spec.ts:18 등 | APIRequest helper는 Origin을 localhost로 명시하지만 page에는 별도 test.use가 없어 wrapper의 127 주소를 씁니다. |
| fixture-stage-runner.mjs:21, :48 | preflight origin은 127.0.0.1입니다. dev CLI도 :39에서 --hostname 127.0.0.1을 명시합니다. |
| enterprise-ui-runtime-paths.ts:39 | enterpriseUiOrigin은 hostname 기본값 127.0.0.1이며 호출부가 localhost를 명시할 수 있습니다. 현재 env는 port만 바꿉니다. |
| enterprise-ui-next-http-entry.ts:67, canonical-next-entry.ts:70 | config/fixture module 별칭을 설치한 뒤 같은 enterprise-ui-v6v7-server를 import합니다. 실제 Next 경로에 운영 route.ts와 조합 root를 연결합니다. |
| enterprise-ui-v6v7-server.ts:545~553 | next(dev:true, hostname:'127.0.0.1', port, dir)와 실제 getRequestHandler를 사용합니다. |
| 같은 서버 :564, :836~844 | 보조 url은 new URL(req.url, http://127.0.0.1:port)입니다. actual Next 분기에서는 new Request(url)을 만드는 대신 handle(req,res)를 호출합니다. 호출 후 기록하는 nextInitUrl은 Next metadata의 initURL입니다. |
| Next next-server.js:1280~1289 | fetchHostname·port로 초기 initURL을 만들고 request metadata에 저장합니다. 실제 로그의 initURL=127은 이 초기 값입니다. |
| Next adapters/next-request.js:82~104 | Node 요청에서 상대 URL을 initURL과 결합한 뒤 new NextRequest(url, headers 등)을 만듭니다. |
| Next web/next-url.js:15~20 | 127.* loopback·[::1]·localhost hostname을 **localhost로 정규화**합니다. |
| Next spec-extension/request.js:43~50, :93~95 | NextURL을 만들고, __NEXT_NO_MIDDLEWARE_URL_NORMALIZE가 없으면 내부 url을 nextUrl.toString()으로 저장합니다. public request.url getter가 이 내부 값을 반환합니다. |
| src/infrastructure/http/origin.ts:4~7 | Origin 헤더와 new URL(request.url).origin을 정확히 비교합니다. 다르면 ORIGIN_MISMATCH입니다. |
| src/infrastructure/http/route.ts:317 | mutation body·idempotency·Bearer 처리보다 먼저 requireSameOrigin을 수행합니다. 권리 회수·잘못된 금액·저장 중복 판정 이전의 거부입니다. |

핵심은 **Node initURL·HTTP Host와 route가 받는 NextRequest.url이 같은 문자열이라고 가정할 수 없다는 점**입니다. 이 설치 버전(Next 16.3.8)의 NextURL/NextRequest 정규화가 127을 localhost로 바꾸는 실제 코드를 확인했습니다. 검토한 config/entry/stage_env에는 URL 정규화를 끄는 설정이 없습니다. 초기 URL을 서버 로그에 127로 기록하면서 Origin=localhost 요청이 통과하는 것은 모순이 아닙니다.

실제 route Request.url의 값을 직접 출력한 증거는 이번 trace에 없습니다. 따라서 “Request.url=localhost를 런타임에서 직접 관측했다”고 쓰지는 않습니다. 다만 6개 ORIGIN_MISMATCH 응답, 동일 fixture의 localhost Origin 양성, 설치 코드의 결정적 loopback 정규화 경로가 함께 **fixture hostname 불일치**를 강하게 뒷받침합니다. 임의 Host header 위조·localhost/127 자동 동등 허용·인증 우회로 해결해서는 안 됩니다.

일반 custom fixture 분기는 서버 :920의 new Request(url)을 그대로 사용하므로 URL=127과 Origin=127이 맞습니다. actual Next와 같은 helper·test 그룹을 공유한다고 이 두 전송 경로를 동일하게 취급하면 안 됩니다.

## 3. 최소 fixture 수리안

직접적인 오류 도입 위치는 fixture-stage.config.ts가 원 native/canonical config의 localhost를 127로 덮은 지점입니다. 이 두 stage의 browser baseURL을 원래 localhost 계약으로 복원하면 현재 APIRequest helper와 맞습니다. **브라우저 Origin 헤더만 localhost로 덮어쓰는 방법은 제안하지 않습니다.** 실제 탐색 URL과 서버 canonical origin을 맞춰야 합니다.

여러 actual Next stage를 같은 원인으로 다시 실패시키지 않도록 공통 origin을 fixture 계약으로 고정하는 최소 일관된 수리 위치는 다음과 같습니다. 모두 QA 동결 해제 뒤 부모가 결정해 적용할 후보이며 이 조사에서는 수정하지 않았습니다.

| 후보 파일 | 최소 연결 |
| --- | --- |
| output/.../fixture-suite-run.py | stage_env에 ENTERPRISE_UI_SERVER_HOSTNAME을 추가합니다. actual Next stage(native/canonical/lineage/billing/materials/full-followup/counter/disabled)는 localhost, 일반 custom/main 문맥은 기존 127.0.0.1 계약을 유지합니다. 고유 port와 run namespace는 유지합니다. |
| output/.../fixture-stage.config.ts | stage가 선언한 hostname과 port로 baseURL을 만듭니다. 기존 config의 localhost를 무조건 127로 덮지 않습니다. |
| output/.../fixture-stage-runner.mjs | preflight origin과 Next dev/start CLI의 hostname을 같은 stage 계약에서 만듭니다. env·plan·server-owner의 hostname/port 일치를 확인합니다. |
| test/support/enterprise-ui-runtime-paths.ts | test-only 공통 hostname reader를 추가해 enterpriseUiOrigin의 기본 host와 명시 host가 stage 계약에 맞게 처리되도록 합니다. 허용값은 localhost/127.0.0.1 등 승인된 loopback에 한정하고 누락 시 legacy 기본 계약을 보존합니다. |
| test/support/enterprise-ui-v6v7-server.ts | actual Next 생성의 hostname, 보조 Request 구성 URL과 fixture origin을 같은 reader로 연결합니다. 일반 custom stage는 127 계약을 유지해 그 branch의 sameOrigin을 깨뜨리지 않습니다. |

다음처럼 실제 stage origin의 단일 값을 선언할 수 있습니다. 이는 제안 구조이며 실행·patch가 아닙니다.

```text
actual Next stage:
  canonical hostname = localhost
  port = stage.port (현재 3308)
  browser baseURL = http://localhost:3308
  page의 자동 Origin = http://localhost:3308
  APIRequest helper Origin = http://localhost:3308
  Next hostname / Request canonical URL = localhost
  runner preflight origin = http://localhost:3308
```

소켓의 bind 주소와 HTTP origin 문자열은 별도입니다. 소켓을 127.0.0.1로 제한하면서 localhost URL로 접속하는 구성도 기존 next-http 양성에서 사용됐습니다. bind를 localhost로 바꾸면 IPv4/IPv6 해석을 실제 preflight와 맞춰야 합니다. 이 실패를 고치려고 0.0.0.0에 임의 개방하거나 사용자 포트 3192/3193로 돌아가지 않습니다. port probe와 실제 listener는 같은 소유 binding을 검사해야 합니다.

원 spec의 Origin=localhost 명시 호출은 현재 actual Next 양성 계약입니다. 다른 사이트 Origin 거부 oracle를 새 helper로 무조건 정상 origin으로 재작성하면 안 됩니다. 일반 custom stage의 기존 127 양성도 보존합니다.

**프로덕션 src/infrastructure/http/origin.ts·route.ts·proxy.ts의 보호를 변경하지 않습니다.** 정규화 disable 환경값, trustHostHeader 허용, 추가 allowlist, 403 기대값 변경, preview/저장 버튼 강제 활성화도 이 수리의 범위가 아닙니다.

## 4. 의미 있는 확인과 미완료 범위

이미 실제 RED는 native 후보 1건·canonical 5건의 응답과 trace입니다. 수리 후 부모의 고유 소유 fixture에서 다음을 확인해야 합니다.

- native의 같은 공개 가격 자료·2만 문의·세 클릭 저장·원장 1건/후보 2건·부분 가격/공수 누락·정정·과거 고정·권리 및 role oracle를 유지합니다.
- canonical 5개는 preview·계약 현금/기간비용/겹침·provider 고정·service bridge·실제 full/restricted CSV·재방문/권리 과업까지 기존 assertion 그대로 실행합니다.
- 원래 통과한 actual Next HTTP 3건과 일반 custom 양성을 보존합니다. 권리 회수에 의한 403과 ORIGIN_MISMATCH를 code로 구분합니다.
- test/unit/infrastructure/http/route-mutation.test.ts:130 이후의 누락·다른 Origin에 대한 403 ORIGIN_MISMATCH 검증을 유지합니다. 이 조사에서 실행하지 않았습니다.
- 새 browser/API/서버 journal의 URL·Origin·canonical initURL을 대사합니다. 디버깅을 위해 운영 응답에 Request.url이나 인증 값을 노출하지 않습니다.

이 6건의 선행 origin 오류를 해소하면 모든 후속 assertion이 자동 통과한다는 뜻은 아닙니다. 현재 canonical은 preview 뒤 과업을 검증하지 못했고 native 후보는 저장 이후 oracle에 도달하지 않았습니다. 새 시험·전체 QA·source149 수정은 하지 않았으며 과거 skipped baseline을 면제 근거로 쓰지 않습니다.

## 5. 실패 trace와 응답 원문 SHA-256

각 경로는 c076 실행의 해당 stage/browser 아래입니다. response SHA는 ZIP 내부 실제 응답 bytes입니다.

| trace | trace SHA-256 | 해당 ORIGIN_MISMATCH 응답 SHA-256 |
| --- | --- | --- |
| native/enterprise-ui-v6v7-public--0bfff-비용-공수-누락·서버-고정·정정·현재권리와-모바일-chromium/trace.zip | `d316464591534138210802bb1fadb605806b516490405378ef005e67d0b3158d` | `f6357910e25b3dc41d0cfbbd6784647e33c3cd904acecd26763cbfd2d04e66dc` |
| canonical/enterprise-ui-v6v7-canonic-59702-무-매핑·별도-채택-TC·원천-drawer·재방문-chromium/trace.zip | `e2f8dd284facef9c4b48b654d949e4a7103f9636c50e376481606a1b06bf5183` | `155d343352135a61028a7dd1ddeee20aa3a570150816b5834139a88c8923bd3c` |
| canonical/enterprise-ui-v6v7-canonic-74105-실제-정책-저장·네-지표·정정·취소·재방문·모바일-chromium/trace.zip | `7c3954902bf651378d5ccaad683275c765699e3b6bc4b4804c4e40a508081bec` | `349779736627abd5d35614692c64218a328fe166bb9bfc1d3e0abcc6c2e0b6a1` |
| canonical/enterprise-ui-v6v7-canonic-7abbf--restricted-파일·현재-권한·뒤로·모바일-chromium/trace.zip | `cbf7cc9a194ae41172a29fb5730a6cbd7e170c4d3e390fc8d0f4907a32d5f5ff` | `f01f13bd763f74995d99dfcc32a7f5614818070813de0c3c2e3bf988b1c64a54` |
| canonical/enterprise-ui-v6v7-canonic-d8776-하고-미산정-기준·잘못된-금액은-저장하지-않습니다-chromium/trace.zip | `f5b82a5979c223acccf01de797eb34d8711def15c9f817397dfcad065c6e851f` | `ef4315ed6a8cb07868f518e457b3371935f3a19e71a5cad315d00ce40b711ad2` |
| canonical/enterprise-ui-v6v7-canonic-e7301-정하고-독립-평가-정정-뒤-과거-금액을-보존합니다-chromium/trace.zip | `1cc7860df8ef3b18bf53fb26d45fa6ec7d54f618f6ddf89eb66642c9300abe93` | `6cd8538a65cad2064c3efe90d805287c49472488219c476506822433259cda22` |

## 읽은 소스·원자료 SHA-256

| 파일 | SHA-256 |
| --- | --- |
| src/infrastructure/http/origin.ts | `87ba7510274a1fea9dc28738b0779990bfb88c77fd1413002bee1310f3d19f64` |
| src/proxy.ts | `db3337112a13b0257aa706c3c029459256211c452e02ad6dd05b202cd07f8033` |
| test/support/enterprise-ui-runtime-paths.ts | `6bc79d1aee2f7957e5b9c20ab119f2659eb88957a6b100da0a69d182a32ae7a3` |
| test/support/enterprise-ui-v6v7-server.ts | `b83f505f75e97dea8ff372210d8219ecf4f37fb421cb1ee154fd5eedf29c05b2` |
| test/support/enterprise-ui-next-http-entry.ts | `c6e7d18ce742d532eca11e4b4de46bfd166a42e7316b86e527eccb6f7604827b` |
| test/support/enterprise-ui-canonical-next-entry.ts | `fee8b6e9617c087d111029840e92db996ade42872d5f5110cbf3ef56736a56f1` |
| test/support/enterprise-ui-j01-playwright.config.ts | `1a1be6daa6931f0760ca2a89da54ddb0f894c1157664e29fa3eeef7a138b8e42` |
| test/support/enterprise-ui-canonical-playwright.config.ts | `79a34a9624e9d7834e21a4f8b20c1140f4820857da5e2b3f96a82e0f21af45e3` |
| output/token-supply-chain-final-quality-20261013/fixture-stage.config.ts | `19bc22d16a731eb13a943043377480b7e55787fed655b1ce3a8976e92038d612` |
| output/token-supply-chain-final-quality-20261013/fixture-stage-runner.mjs | `6e87ae4a83f65bb200126dea6db8627d7a10db4512e50afcf9fbeae39301621e` |
| output/token-supply-chain-final-quality-20261013/fixture-suite-run.py | `36f8828aad6799c7ecd04d0cd65f41d963efac6410dc5fffe6b8b276a663e974` |
| node_modules/next/dist/server/web/next-url.js | `c1ae75a3ef41496af0e735514598da7abf23b7d1f2b46242bd3d884a625355cd` |
| node_modules/next/dist/server/web/spec-extension/request.js | `2490a352d271fb39e1fccce06ee6887999dffa7909ccfd5ca0cc8bab8008065b` |
| node_modules/next/dist/server/web/spec-extension/adapters/next-request.js | `006db434d9d859733b55761d53e2c47e7f1983cea9709bfbdee97c711d3ac3bd` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/native/playwright-results.json | `648d4b8885158f4a17e14a00fee8f7c368ad85647057ed3f2d136c74253d46a7` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/native/stage-proof.json | `709b5e2f44459da1c3f783ae8868708f24383274421cd981dbfd2d094ff8c33e` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/native/server.log | `b2cd46e90622d9408533005ecf75768c149837cf73b33468405f3749ffb94484` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/canonical/playwright-results.json | `f93dda048f1b2b5c350fc6ee2c4e35935a4cf78d7c895739e2c2628b5ed3d86f` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/canonical/stage-proof.json | `21bae9151761ec375f0a84f14459b4c1af4d4b8e96557e0d566bc1a6f467e6cc` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/canonical/server.log | `e94e2d4afb2d5ff3d6af162d6840477c4463ce2ade4b172f2ec7e29ded745b6b` |

이 해시는 읽기 시각의 원본입니다. 다른 작업자의 변경을 되돌리지 않았으며 보고서 외 파일을 작성하지 않았습니다.

## 6. billing/materials 및 원 baseline의 추가 대사

부모가 진행 중인 full-followup session 49525는 이 보고서에서 PASS나 종료로 기록하지 않습니다. 이미 종료된 billing/materials의 결과와 실패 ZIP만 읽었습니다.

| 현재 stage/시험 | 현재 결과와 직접 실패 | origin 관련성 |
| --- | --- | --- |
| billing-scope | billing-import의 previewed가 없음(:87). billing-demo-imports POST 403입니다. | 응답 원문의 ORIGIN_MISMATCH를 확인했습니다. Origin=127.0.0.1:3308입니다. |
| billing-measurement-regression | repair-flows.ts:4→spec:36의 ‘실적·경제성’ 버튼이 없습니다. | 해당 실패 trace에는 POST 403이 없습니다. origin 수리로 해결된다고 단정할 수 없는 별도 selector 실패입니다. |
| materials/customer-materials 부분 원장 교체 | create helper :33의 초기 입력서 not_evaluated를 찾지 못함. customer-reviews POST 403입니다. | ORIGIN_MISMATCH를 응답 원문에서 확인했습니다. |
| materials/customer-materials 품질 제출·제거 | 같은 create helper에서 초기 입력서를 찾지 못함. customer-reviews POST 403입니다. | ORIGIN_MISMATCH를 응답 원문에서 확인했습니다. |
| materials/customer-review-server | route.fetch가 201 대신 403을 받아 응답 유실 주입을 완료하지 못함(:73). 후속 HTTP 503 표시도 없음입니다. | 실제 fetch 응답이 ORIGIN_MISMATCH입니다. 이를 주입한 503 안내 자체의 결함으로 바꾸면 안 됩니다. |
| materials/customer-preparation | PASS | 서버 저장을 하지 않는 준비 계약의 양성입니다. 자료 저장 3FAIL을 면제하지 않습니다. |

billing은 0PASS/2FAIL, materials는 1PASS/3FAIL입니다. 이번 읽기로 확인한 동일 선행 origin 실패는 총 **10건(native 1 + canonical 5 + billing 1 + materials 3)**입니다. billing-measurement의 1건은 별도로 남습니다.

원 9dff610b-30d1-41a9-a0f1-1f75df77e66d/playwright-results.json도 같은 제목으로 대사했습니다. canonical 5개는 모두 skipped입니다. billing-scope·customer-materials 부분 교체·customer-review-server·customer-preparation의 과거 실패는 /__ui-fixture 응답을 JSON으로 읽다가 HTML을 받은 오류입니다. customer-materials 품질 시험은 초기 저장 확인 버튼 disabled, billing-measurement는 같은 ‘실적·경제성’ 버튼 미존재입니다. 이 과거 오류는 현재 10개 ORIGIN_MISMATCH의 같은 원인 증거가 아니며, 이전 PASS→FAIL 회귀라고 주장할 수도 없습니다. 같은 selector 증상이 과거에 있어도 원인이 동일하다고 확정하지 않습니다.

| 추가 실패 trace | trace SHA-256 | 확인한 응답과 response SHA-256 |
| --- | --- | --- |
| billing/enterprise-ui-v6v7-billing-75e33--CAS·현재head-비교·과거보존·재방문·모바일-chromium | `69281daebeac85c3cf390984f388acc1c16f53373983f703f6aa3839ede2d977` | billing-demo-imports · ORIGIN_MISMATCH · `8aac916242ab374dbf990849aa940ea13d1b55d6548ae0cf0b01a5390da8fa09` |
| billing/enterprise-ui-v6v7-billing-a5ea6-ctual-Next-저장·정정·재방문과-합성-계획-chromium | `43a40c3dbe7ab62751c8bf1a43331dee97ebbd7f81275dbb167ec6197a1858b8` | POST 403 미관찰 |
| materials/enterprise-ui-v6v7-custome-29058-UUID재시도·현재권한·재방문·mock분리·모바일-chromium | `4c6a7a6b4457308a42f4adb8647c78779f4ccae39b568ab7609d24ce0a512be6` | customer-reviews · ORIGIN_MISMATCH · `4f7318a2f4c73fa231d3b5c9c89eb22c8cae64568ca3a50ae5d6238ef3bc98ba` |
| materials/enterprise-ui-v6v7-custome-b3464-·과거-불변·응답유실·CAS-초안·현재권한·모바일-chromium | `b2e5f9691832ef5a7a7d35394b1b7e07c95184444ae728fea59b7315bde393ba` | customer-reviews · ORIGIN_MISMATCH · `9055ab0ee90e390d82b9dc6756950d047764a9477742fed84bdd2c68f66ca852` |
| materials/enterprise-ui-v6v7-custome-e61a6-시-제거는-미입수·합성-의존·과거-평가를-보존한다-chromium | `f7003e4000312a3c9dfa4be5ee6ad5a8835e9d32058c11f3ff935caf37f2e7dc` | customer-reviews · ORIGIN_MISMATCH · `264cbe2abe2c2adaf07577ffc4c1ec0ac213f47ed6950c0adb58fc50e25e257a` |

## 7. 공통 hostname의 정확한 env 전파 경로

최소 공통 수리의 연결은 다음 순서입니다. 모두 source149 동결 해제 뒤의 부모 실행 제안이며 현재 원문은 변경하지 않았습니다.

1. **fixture-suite-run.py의 stage_env(:124)**가 actual Next stage를 이미 알고 있습니다. v6에서는 ENTERPRISE_UI_NEXT_HTTP를 false로 내리므로 actual Next의 판정은 ‘모든 fixture’가 아니라 해당 실제 전송 플래그와 배정입니다. 이 함수에서 test-only ENTERPRISE_UI_SERVER_HOSTNAME=localhost를 actual Next stage에 명시합니다. 일반 custom stage는 127.0.0.1을 유지합니다.
2. **같은 파일 prepare(:158 이후)**가 env를 required-suite-plan.json의 각 stage에 저장합니다. 이 원장에 hostname을 남겨 CLI·브라우저·소유 server 기록이 같은 계약을 참조하게 합니다. 기존 c076 plan은 수정하지 않고 새 고유 run에서 만듭니다.
3. **fixture-stage-runner.mjs:34**의 env={...process.env,...stage.env,...}가 server와 Playwright 자식 모두에 stage 값을 우선 전달합니다. :21의 preflight origin, dev/start hostname 인자 및 listener probe의 소유 binding을 그 계약에 연결합니다. :86의 browser 자식도 같은 env를 받습니다.
4. **fixture-stage.config.ts:25~27, :55**는 plan의 해당 stage와 전달된 hostname이 같은지 확인하고 localhost:stage.port의 baseURL을 만듭니다. 원 native/canonical뿐 아니라 j07/j08/lineage/full-followup/counter도 j01 config를 계승하므로 동일 override 위치가 영향을 줍니다. 이 계승 config들을 각각 다시 고칠 필요는 없습니다.
5. **fixture-server-entry.ts:13~19, :29~31**은 허용 entry·포트·root·Webpack을 확인한 뒤 import합니다. hostname도 허용 loopback/plan 계약을 확인하고 server-owner.json에 실제 hostname·origin을 기록하도록 연결합니다. import 전에 env를 확정해야 합니다.
6. **test/support/enterprise-ui-runtime-paths.ts:39**는 API Origin·native test.use·Chrome navigation이 사용하는 공통 helper입니다. 설정된 hostname을 명시 host와 일치시키고, 없는 기존 실행은 legacy 기본값을 유지합니다. 검사할 수 없는 hostname을 임의 URL로 받아들이지 않습니다.
7. **enterprise-ui-v6v7-server.ts:545, :564, :954**는 같은 hostname으로 next()의 canonical 주소 및 보조 Request URL을 구성하고 의도한 loopback listener를 사용합니다. actual Next의 정규화는 그대로입니다. 일반 custom branch의 new Request URL과 Origin도 같은 stage 값으로 유지합니다.
8. **next-http-entry.ts/canonical-next-entry.ts/lineage-next-entry.ts**는 같은 server를 import하는 연결입니다. 이 entry들에 별도 hostname 하드코딩을 추가하지 않습니다. 전용 config alias·DB·합성 actor 조합과 x-ui-next-http 표시는 유지합니다.

src/app/enterprise/server/server-workspace-session.ts:12~13은 localhost/127.0.0.1을 모두 허용하고 고유 포트를 확인합니다. frontend API는 상대 경로로 같은 페이지 origin을 사용하므로 이 host 정렬을 위해 제품 파일을 바꿀 필요가 없습니다. NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT 값도 유지합니다.

fixture-suite-run.py의 self-check(:313 이후)는 dev hostname 리터럴 127을 source 문자열로 검사합니다. runner를 공통 hostname 인자로 바꾸면 해당 self-check도 실제 stage별 hostname 선택과 다른 host 거부를 검증하도록 정렬해야 합니다. 포트 범위·ID 380개·root·Webpack·소유 종료·guard oracle를 제거하는 방식은 제안하지 않습니다. 이 조사에서 self-check를 실행하지 않았습니다.

원인만 가장 좁게 제거하려면 wrapper의 actual Next baseURL override를 localhost로 되돌리는 지점이 우선입니다. 위 공통 연결은 같은 fixture 계약을 runner/APIhelper/server까지 일치시키고 다음 stage에서도 같은 불일치를 반복하지 않기 위한 범위입니다. production sameOrigin guard나 Next normalization은 그대로 유지합니다.

이 절의 fixture-suite-run.py, fixture-stage-runner.mjs, fixture-stage.config.ts, fixture-server-entry.ts의 기준 폴더는 모두 `output/token-supply-chain-final-quality-20261013/`입니다. 공통 helper와 custom fixture는 `test/support/enterprise-ui-runtime-paths.ts`, `test/support/enterprise-ui-v6v7-server.ts`입니다. 실제 수정 후보는 이 6개 파일이며, 계승한 stage config와 entry는 전파 확인 대상입니다.

| 추가로 읽은 원본 | SHA-256 |
| --- | --- |
| output/token-supply-chain-final-quality-20261013/fixture-server-entry.ts | `9be4c270e23c63875713b8d4277bbbbb8585e9c57619d9fb53dbcef27adbc64a` |
| test/support/enterprise-ui-lineage-next-entry.ts | `261b84b9657a85938017cd3059c5dfd6edfdadc09ee7761bce46ead92d050720` |
| test/support/enterprise-ui-j07-playwright.config.ts | `1441b1e97d10f29825842a7d225e0a547bb2eada6531e2b939dbc55284d052fa` |
| test/support/enterprise-ui-j08-material-playwright.config.ts | `c8cad83f61cb0d87c72630a141c71c78d2862082c51239919fad07714c4b55b5` |
| test/support/enterprise-ui-j07-j08-native-playwright.config.ts | `e1b5ac6802699bcc4c16118fd4b101174d6da914f5f6fefac2c63b49df331e30` |
| test/support/enterprise-ui-counter-shared-playwright.config.ts | `5c9fff7b9dcdb20234906bc57b7c12305b94c229ad2f545a0959c26ece6e6574` |
| output/token-supply-chain-final-quality-20261013/native/9dff610b-30d1-41a9-a0f1-1f75df77e66d/playwright-results.json | `971d488cff386a5a3a38d25c146554f328de68f7f747912da4c2221c2fb63ed9` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/billing/playwright-results.json | `1526a4b73b4a41051a07c2dc7c5bfb239c12497bd07e416aca198e6fe4e028aa` |
| output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/materials/playwright-results.json | `5d315ce5e649c3d14a1c805d8b7b319ef6be228814b0d4b5a05e45951b716b8f` |


