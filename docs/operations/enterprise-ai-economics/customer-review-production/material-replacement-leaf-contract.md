# J08 부분 자료 교체의 독립 leaf 계약

기반은 초기 서버 저장 `2f79529243005171a883ac27aaf1bcbb42c272ff`다. parent가 app 담당을 배정한다. integration이 추가 worker/session을 만들지 않는다. 이 문서는 역할 경계와 필수 불변식이며 최종 DTO를 이미 구현했다고 주장하지 않는다.

app 소유 권장 파일은 새 `src/domain/enterprise/customer-review-materials.ts`, `src/application/enterprise/use-cases/revise-customer-review-materials.ts`, 새 material 저장·typed resolver·평가 링크 포트, 자체 DTO/단위 시험이다. 기존 초기 생성 leaf의 필요한 backward-compatible 타입 확장은 app 소유 안에서 제안할 수 있지만, 초기 schemaVersion1의 빈 DTO/해시/기존 prepare 동작은 유지한다. SQL/Drizzle/strict storage reader/공통 audit registry/UoW/backup/composition/API 등록과 현재 자료 resolver adapter는 integration 소유다.

초기 review는 immutable creation receipt다. 부분 교체는 별도 불변 material revision과 head/CAS로 저장하고 `reviewId`·초기 `reviewRevisionId`를 고정한다. expectedRevisionId/generation, 서버 UUID/clock/hash, org/customer/actor/command UUID 범위의 멱등을 정의한다. 감사 실패나 저장소 실패는 동일 transaction 전체 rollback한다. 같은 키와 다른 body는 충돌이며 같은 키 재전송도 현재 접근을 확인한다. 초기 empty 문서나 과거 고정 평가의 bytes를 바꾸지 않는다.

클라이언트가 원문 숫자, syntheticDependency=false, 제공 완료, 권리 허용, 승인 완료나 resultHash를 선언하지 않는다. 명령은 requirement key와 지원되는 typed 자료의 고정 ID/hash를 연결한다. material resolver가 actual typed reader로 org/mode/service/기간/스키마/hash를 대사하고, 그 자료가 실제 제공하는 필드와 lineage, 합성 의존성, 고정 원천·권리 참조를 반환한다. 요구 필드 이름만 붙였다고 충족으로 올리지 않는다. 지원하지 않거나 의미가 다른 자료는 명시 unknown/missing이다. 현 template의 `requirements[].key/requiredFields`가 요구 필드의 기준이다.

새 저장·계산은 current read/process(보고서 소비는 internal_report 포함)와 현재 source state를 다시 확인한다. 이미 고정한 문서의 조회는 현재 read와 고정 manifest만 검사하며 process 권한을 소급 요구하지 않는다. 과거 문서 불변과 현재 접근 차단은 별개다. 제출한 자료/미제출 자료/남은 합성 의존성을 서버가 산출한다. 기존 fixture는 audit_only 참조이며 그 금액·관측·승인·권리를 고객 내부 값으로 자동 복사하지 않는다.

계산은 fixed material manifest를 실제 typed TC/Economic1(필요시 해당 case의 다른 등록된 typed evaluator) dispatcher에 전달하고 새 고정 run과 연결한다. leaf가 새 비용·ROI 산식을 복제하거나 fixture의 결과를 새 평가로 붙이지 않는다. 입력이 부족하면 결과와 nextInput이 unknown/partial이며 비용·분모·편익을 0으로 채우지 않는다. 평가 링크 포트는 engine이 저장한 run의 ID/inputHash/resultHash/engineVersion과 입력 material manifest 및 미제출·합성 의존성 대사를 요구한다. 초기 세부 DTO와 지원 material 종류는 구현 후 정확히 전달한다.

필수 leaf 검증은 일부 제공→나머지 missing/합성 유지, 같은 키 replay/body 충돌, stale head에서 초안 보존, 잘못된 org/mode/service/기간/hash/field 거부, write/process 회수와 read-only 과거 조회의 구분, 감사 실패 rollback, 새 평가 link와 이전 고정 결과 불변이다. typed resolver/engine 포트의 mock 시험을 production 연결 완료로 확대하지 않는다. 실제 고객 입력/외부 연결은 CUSTOMER-01~05 보류이며 synthetic customer-mode fixture로 로컬 경계를 검증한다.

leaf의 최종 포트/파일/API 제안과 checkpoint SHA가 오면 integration이 다음 numbered migration과 strict restore·same-tx 조립을 이어간다. 이미 전달된 초기 POST/GET은 UI가 연결할 수 있다. 부분 교체 API는 leaf 구현 전에 가짜 endpoint로 노출하지 않는다.
