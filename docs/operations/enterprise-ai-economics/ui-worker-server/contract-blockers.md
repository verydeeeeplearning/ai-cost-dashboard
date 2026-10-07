# 계약·조립 의존성

현재 UI-server 기준선은 a6d35e6+772b4b4입니다. 새 공통 blob 반영은 통합 담당의 정확 SHA/파일 목록을 기다립니다.

- TC process 회수 성공 멱등 replay: 계약403, 실제422 `VALIDATION_BLOCKED`. `src/application/tca/evaluations.ts`의 `authorizeReplay`→`fixed(...process)`→공통 `requireTcaEvidenceAccess`에서 발생합니다. UI가 상태 코드를 바꾸거나 backend를 수정하지 않았습니다. strict403 시험과 실제 요청·응답을 보존했습니다.
- Measurement dataset GET: `{revision,outcome,syntheticDependency}`이며 `generation`이 없습니다. UI는 고정 `revision.revisionNo`로 CAS generation을 구성합니다. 공통 `MeasurementDatasetViewDto`와 GET projection 일치를 요청했습니다.
- Operations: 0033/UoW/domain/ports의 checkpoint는 기준선에 있습니다. 최종 `src/application/enterprise/use-cases/enterprise-operations.ts`, `src/infrastructure/http/routes/enterprise-operations-api.ts`는 이 checkout에 없습니다. checkpoint975afbd/최종7cd733d(통합769e030/f2d561a), 조립bf0cd78 계약은 읽었습니다. 최종 common 선택 반영 전 실제 S05/수요/재투입 서버 연결은 unrun입니다.
- S03: `770df04`의 `service-outcomes.ts`, `enterprise-service-outcomes-api.ts`, 서비스 revise optional lifecycleState/outcomeDefinitionRevisionIds/requirementRevisionId 계약은 전달받았으며 현재 기준선에 없어 공통 projection/import 반영을 기다립니다. 기존11화면 S03는 browser demo 증거입니다.
- TC `5ec3cdf` engine artifact hash는 현재 기준선에 없습니다. 새 manifest/hash 요구와 과거 결과 복원을 이 UI 증거로 확대하지 않습니다.
- Investments: 공통 `investmentToJson`은 `unknown`, read는 resource/contract/portfolio union입니다. 엄격 JSON typed projection을 요청했습니다. 직접 domain Money를 JSON DTO로 복제하지 않았습니다. fixture는 기존 투자 factory를 등록하지만 투자 서버 저장·승인 UI 증거는 unrun입니다.
- 공통 `PlatformApiClient.download`는 GET만 지원합니다. UI own `EnterprisePostFileClient`로 POST CSV를 연결했습니다. 401 refresh/same body, 403 full→restricted 자동전환 금지, 취소·파일headers를 검증했습니다. 공통 account bootstrap/auth composition은 미실행입니다.

운영 Next API registration·Clerk current actor·customer hold/root/query/nav는 통합 소유 파일 그대로입니다. 실제 브라우저 Next page와 leaf handler를 localhost 전용 합성 harness에서 연결했습니다. 실제 고객 인증/운영DB 인수와 구분합니다.
