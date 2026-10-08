# Parser/mapping 고정 및 원문 보존 만료의 통합 계약

2026-10-08 확인. 상태는 **구현 예정**이며 현재 API나 완료 증거를 뜻하지 않습니다. 현재 source/capture/captureRights/processingRights/applicability ID·hash와 rawBytesHash는 TC manifest에 고정됩니다. parser/mapping 변환의 immutable revision 연결 및 raw retention의 실행 경로는 아직 없습니다. 권리 만료는 raw retention 만료를 대체하지 않습니다. CUSTOMER-01~05는 계속 보류입니다.

## 고정 변환 사슬

변환은 원문 capture와 별도 immutable parser revision/version/artifact hash, mapping revision/hash 및 normalized output hash를 연결합니다. 서버 parser 실행과 mapping 확인에서 동일 transaction에 저장하며 client가 parser hash나 원문 hash를 정할 수 없습니다. TC manifest의 각 evidence binding에 해당 변환의 parser/mapping/input/output refs를 포함하고 저장·복원 시 원문/정규화 출력·필드 경로를 대사합니다. 직접 수동 가정이나 link-only 원천은 명시적인 transformation_not_applicable 사유를 유지합니다. 오래된 고정 결과에 새 변환 metadata를 소급 주입하지 않습니다. CSV의 mapping 개정은 새 변환과 새 evaluation inputHash를 만들며 과거 보고·승인을 바꾸지 않습니다.

예정 DTO: transformation {revisionId,payloadHash, parser:{revisionId,version,artifactHash,payloadHash}, mapping:{revisionId,payloadHash}, input:{captureRevisionId,rawBytesHash}, output:{evidenceRevisionId,normalizedHash}}. 정확 schema/API 등록은 구현 checkpoint에서 확정합니다.

## 원문 보존 만료

별도 immutable retention policy 및 실행 event로 만료 시점·scope·capture/blob·hash·byteLength·정책 revision을 고정합니다. 만료 전 또는 보존 hold가 있는 원문은 폐기하지 않습니다. 명시적 로컬 합성 만료 명령만 구현·검증하며 운영 자료에 실행하지 않습니다. 같은 blob을 참조하는 capture의 보존 조건 모두를 대사하고, 같은 transaction에서 원문 bytes 폐기·증빙 event·감사·멱등을 기록합니다.

원문 bytes는 실제로 제거하지만 원래 capture ID/raw hash/byteLength, normalized evidence, 고정 evaluation/승인/보고 JSON과 파일 hash는 유지합니다. strict reader는 등록된 만료 event를 검증한 경우만 원문 부재를 허용하며 임의 null/삭제는 INTEGRITY_VIOLATION입니다. GET은 저장이나 폐기를 만들지 않습니다. 만료 뒤 원문 다운로드는 명시적 unavailable이고 새 재파싱은 거부합니다. 재수집은 새 capture/blob identity를 만들며 과거 폐기 원문을 되살리지 않습니다. 백업 복원도 같은 만료 event·무원문·불변 문서를 대사합니다.

## 소유권과 검증

통합 담당만 공통 port/UoW/schema/numbered SQL/journal/backup/manifest/감사/API 등록을 수정합니다. source-next의0039·0040 자동 계획 bridge 뒤에 migration 번호를 확정합니다. worker는 독립 fixture/수용 반례를 추가할 수 있으며 공통 DTO를 복제하지 않습니다. parser/mapping 정정 후 과거 문서 불변, 자기일치 변환 hash 위조, 현재 권리 회수, 만료 전 거부·정확 만료·hold·공유 blob·조직/mode 격리·rollback·재전송·원문 부재와 백업 strict 복원을 검증합니다. 실제 고객 파싱·보존 운영은 보류이고 로컬 합성 제품 경로는 완료 대상입니다.


## 2026-10-08 보존 단계의 실제 구현

원문 보존의 로컬 합성 서버/API/정식0042/strict backup 단계는 [evidence-retention-consumer](evidence-retention-consumer/README.md)와 [정확API](evidence-retention-consumer/api-contract.md)를 따른다. 위의 parser/mapping 고정 변환 사슬은 여전히 구현 예정이다. 보존 단계의 native PostgreSQL 두 세션·브라우저 UI와 고객/운영은 별도 미실행이며 이 문서 전체를 완료로 올리지 않는다.
