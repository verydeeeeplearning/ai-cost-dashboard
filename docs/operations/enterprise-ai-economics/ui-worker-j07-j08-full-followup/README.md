# J07·J08 전체 후속의 독립 UI checkpoint

기준 `62b47a17fced4def4fcba8c2acc7d9d31c6109bc`, 전용 `codex/windows-enterprise-ui-v6v7` checkout에서 UI·UI-owned fixture·시험만 변경했다. source commit `59bb41aa7b7ec1bbc2fd7f129f5cdeb20f6a1eb8`와 최종 검증은 [source-handoff.json](source-handoff.json), [verification-results.json](verification-results.json)에 기록한다. 공통 API/DB/schema/UoW/auth/root/shell은 수정하지 않았다.

## 이번 구현

- 초기 고객 입력서에 실제 bundled 공개 고정자료 `gpu-prices-2026-10/aws-h100-on-demand`의 pointer를 선택할 수 있다. 기존 public metadata를 읽고 출처/기준일/`rights:unconfirmed`/`manual_reference_only`를 표시한다. 금액·관측·권리는 create body에 넣지 않는다. UUID 멱등 key는 org/fixture/전체 body에 결합하며 응답유실·재방문에 재사용한다. 이전 버전의 빈 pointer 명령도 기존 key를 유지한다. invalid JSON 초안은 남기고 저장을 막는다.
- 자료 평가 link의 Economic1 native GET을 연결한다. customer scope, run, 업무/기간, inputHash/resultHash를 대조하고 비용·knownPartial·성과·가치·ROI 및 manifest를 각각 서버 상태 그대로 표시한다. 현재 read 오류와 계보 불일치는 보호된 결과·보고 대상을 지운다. 합성 의존과 투자 가정 ROI를 실제 인수·실현 성과로 표시하지 않는다.
- Economic과 TC에서 P01로 이동할 때 dataMode를 보존한다. Economic 보고 fingerprint는 native revision payloadHash이며 resultHash로 대신하지 않는다. customer 반환 위치를 receipt의 scope로 보존하고 불완전/중복/잘못된 명시 query를 demo fallback으로 숨기지 않는다. 기존 mode 없는 demo URL은 유지한다. 이전 run의 URL receipt는 새 run으로 상속하지 않으며 embedded 출력은 자기 run의 저장 참조만 사용한다.
- 청구 mapping의 고정 outcome/value/Economic ID를 명시 입력한다. UUID 정규화 뒤 중복을 막고, 금액을 추정하지 않는다. 저장된 mapping의 Economic 조회는 scope/업무/기간/통화·ledger/boundary/outcome/definition/value hash와 고정 Economic pin을 대조한다. 초안 변경은 저장된 mapping을 바꾸지 않는다.
- 추가 native 합성 견적/가정 매출 fixture를 준비했다. `ENTERPRISE_UI_J08_FULL_FOLLOWUP=true`에만 활성화한다. 견적은 quote/체결 없음/지급 없음/해지 unknown이며 실제 계약이나 지급으로 승격하지 않는다. 매출은 assumed/synthetic이며 원매출10·할인1·환불2·인식7을 분리하고 native parser/preview/validate/confirm 타입을 사용한다. 기본 기존 3후보 순서는 유지한다.
- 실제 Next 브라우저용 2개 opt-in spec을 준비했다. 양성 공개 pointer→outcome+ledger→Economic→customer CSV/고정 보고→20 정정/옛 manifest 불변/390px, 별도 quote·revenue 자료 연결을 대상으로 한다. 두 spec과 native 추가 seed 실행은 아직 UNRUN이다.

## 증거의 범위

이번 최종 owning 회귀는 38파일·146시험 PASS이며 단위/DOM 시험이다. HTTP·DB·actor/current-rights는 mocked이며 실제 브라우저 증거가 아니다. 공개 pointer metadata는 기존 실제 bundled 자료를 읽었고 native revenue parser·domain guards는 실제 코드를 실행했다. 비용/Economic mock DTO는 UI 표시·계보·오류 소거 검증용이다. 계약·매출 native DB 생성은 실행하지 않았다.

최종22파일 lint/format, typecheck(noEmit/incremental=false), architecture1705modules8891dependencies는 PASS다. 첫 arch 호출의 CLI 경로 오타는 실제 검사 미실행이고 설치된 CLI로 재검증했다.

새 Next build·브라우저 server·DB 복제/생성은 부모의 디스크 조율 지시에 따라 실행하지 않았다. 사용자가 삭제한 `.next-platform`을 제품 결함으로 기록하지 않으며 삭제·cleanup·Junction unlink·다른 프로세스 변경도 하지 않았다. 기존 서버/API/DB 통합 증거와 이번 component-only 증거를 구분한다. [상위 확인 요청](contract-requests.md)에 root·TC CSV·portfolio-state GET의 정확한 SHA/typed 반환 계약과 J07 admission→actual TCA projection 계약을 요청했다. 현재 callable 도구에는 cross-thread 발송이 없어 final handoff로 부모에게 전달한다.

## 기존 판정 보존

기존 기준표 32기준 `14 PASS / 12 FAIL / 6 UNRUN`, 10여정 `8 PASS / 1 FAIL / 1 UNRUN`을 변경하지 않았다. J07 전체 FAIL, J08 전체 UNRUN, C10 UNRUN을 유지한다. 이번 소유 source/unit GREEN은 같은 청구서비스의 actual TC/value/Economic/report 전체 실행이나 양성 public/contract/revenue/native Economic 실브라우저 성공으로 확대하지 않는다. 전체55작업/180기준의 공식 완료 판정은 부모 소유다.

이전 handoff: J07 source `bdab44b12f4a2f93f598ec7614c01f0649185afb`, report `6d1d92c36de099859bdd537a09006239f7e1626f`; J08 source `24273521ae5e32e97d0cb082e69ad2b9b06467dd`, report `62b47a17fced4def4fcba8c2acc7d9d31c6109bc`. 수신 전용 `39f2a001`/`71b15df0`은 parent 원본이므로 다시 cherry-pick하지 않는다. 과거 실제 browser PASS와 FAIL 원본은 기존 보고서에 그대로 있으며 이번 보고의 신규 runtime 결과가 아니다.

[검증 원본](evidence/) · [보완 단위 증거](supplemental-evidence.json) · [원문/기존 보고 보존](preservation.json) · [통합 요청](contract-requests.md)

## 2026-10-09 기존 계약 확인 정정

[root·TC CSV·portfolio GET 대사](existing-contract-verification.md)에서 이미 있는 계약의 byte-exact 제품5파일과 Next 조립 차이를 확인했다. 이전 SHA/provenance 재요청을 계약 부재로 남긴 표현을 정정하고 해당 요청을 철회한다. 남은 서버 계약 요청은 actual billing→native TC 원장 projection이다. 새 대용량 실행과 공통 파일 변경은 없다.
