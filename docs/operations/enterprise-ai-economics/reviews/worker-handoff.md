# E05-6 leaf handoff

worker 기준 a355e3fbeedf35f1656df817c528307e97612ead / codex/windows-enterprise-reviews. 신규12개 source/test와 전용 reports만 작성했다. 공통 UoW/ReadPorts/audit registry/migration/schema index/journal/backup/container/Next/UI/공식 progress는 수정하지 않았다. 이전 investments/operations/mapping checkout도 수정하지 않았다.

전사 목록과 네 고정 보고 형식 Portfolio1/Decision1/TC3/Economic1, 허용 CSV, HTML print를 구현했다. 현재 DB 역할·모든 내부 참조·source read/internal_report/state의 교집합을 재확인한다. 제한 document와 모든 금액 파생값을 함께 제거하고 전체 출력은403이다. Cursor는 org/mode/actor/filter/sort/asOf/stable seek/15분 expiry를 HMAC으로 서명한다. 검색은 현재 허용된 이름 projection에 적용한다. GET writes0이다.

변경 파일 그룹: application dtos/enterprise-reviews, ports/enterprise-review-reader, use-cases/list-enterprise-reviews 및 export-portfolio-review; infrastructure db/repositories/enterprise-review-reader, persistence/enterprise-review-schema, enterprise/enterprise-review-cursor, http/routes/enterprise-reviews-api; support enterprise-reviews 및 enterprise-reviews-fixed-engines; unit와 HTTP owning enterprise-reviews 시험; docs/operations/enterprise-ai-economics/reviews의6개 계약·제안·manifest·증거·보고 파일.

34 owning 시험과 typecheck/scopedlint/format/arch/db:check/Graft PASS. 실제 PGlite와 정식135table migrations·공통 typed UoW·stored reader·evaluator를 사용했다. 업무 자료·actor/config/key·PDF latency adapter는 합성/시험 대체다. 공개 bundled workbook files는 실제 parser/load 경로를 보존했다. 금액 canary·role/source 회수·source expiry·cursor 변조·metadata hash 대사·fingerprint409·CSV 식 injection·GET 무쓰기를 확인했다.

통합 담당 연결: 같은 tx DB+common readonly ports+observation read Pick을 DrizzleEnterpriseReviewReader에 주입하는 별도 read UoW, 서버 HMAC key/keyId, 현재 authorization clock,4개 Next handler 등록. Handler는 list/readReport/exportCsv/printableReport다. common-contract-proposal.md에 정확한 constructor/포트/경로를 적었다. Economic1 expectedFingerprint는 저장 revision payloadHash이며 원래 document fingerprint인 것처럼 표시하지 않는다.

남은 범위: 실제 PDF renderer/bytes, durable export receipt·감사·idempotency·같은tx UoW/번호 migration, 외부 share 용도/취소 계약, 승인·budget_linked read 양성 합성 회귀, 실제 브라우저/P01 돌아오기·mobile 검증. durable-export-proposal.sql은 미실행이며0037번호를 점유하지 않는다. 실고객 인수·모델호출·발송·배포·merge/push는 수행하지 않았다.

이 세션에서 thread 송신 tool이 노출되지 않아 common 계약은 전용 proposal 파일 및 commentary/비동기 질문으로 전달했다. 부모는 이 handoff와 최종 SHA를 통합 담당에게 전달할 수 있다. tool 실행은 정상이며 외부 연결 blocker는 없다.

19 PASS/6 UNRUN은 worker 증거 항목 수이다. E05-6에는 primary 수용기준 code가 없고 EE-UX-01은 보조 연결이므로 공식180기준의 완료 수로 집계하지 않는다.
