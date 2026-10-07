# 영속 출력 API 계약

기존 조직 인증·Same-Origin·Idempotency-Key를 사용한다. 새 인증·public bearer URL은 발급하지 않는다. 아래 경로의 `organizationId`는 UUID이고 고객 연결은 보류다.

## 명시 저장

`POST /api/organizations/{organizationId}/enterprise/review-exports`

```json
{
  "dataMode": "demo",
  "logicalCommandId": "서버가 검증하는 명령 UUID",
  "kind": "portfolio",
  "runId": "이미 저장된 고정 실행 UUID",
  "expectedFingerprint": "고정 실행의 64자리 소문자 hex",
  "projection": "full",
  "artifactFormat": "pdf",
  "returnPath": "/enterprise/synthetic-server/screens/reviews"
}
```

`kind`는 portfolio/decision/tca/economic, `projection`은 full/restricted, 형식은 pdf/csv다. `permitted` 자동 전환은 명령에 허용하지 않는다. returnPath/returnFilter/returnPeriod는 선택이며 같은 조직·고정 기간·허용된 복귀 경로만 받는다. 클라이언트 금액·hash·actor·timestamp·storageReference는 받지 않는다. 최대 요청16KiB, 완성 파일10MiB다.

201 응답은 [typed receipt](../../../../src/application/enterprise/ports/enterprise-review-export.ts)의 값이다. 서버 ID/actor/logicalCommandId/commandHash/fixed/engineRefs/projectionHash/contentHash/outputPolicy/artifactFormat/storageReference/returnPosition/syntheticDependency/createdAt을 포함한다. 원문·금액·파일 bytes는 응답 metadata에 없다. MIME·bytes는 별도 artifact다. 같은 actor/org/mode/logicalCommandId에 다른 canonical command는409, 잘못된 fingerprint409, 현재 금액 출력 권한 회수403, writer 비활성422, 크기 초과413다. GET404와 유효하지 않은 본문400/422는 기존 공통 계약을 따른다.

## 재방문과 다운로드

- `GET /api/organizations/{organizationId}/enterprise/review-exports/{exportId}?dataMode=demo`: 원래 receipt.
- `GET /api/organizations/{organizationId}/enterprise/review-exports/{exportId}/download?dataMode=demo`: 저장한 원본 파일.

GET에는 dataMode만 받으며 중복·미등록 query는400이다. 현재 권한을 새 snapshot에서 확인한 뒤 원본을 복원하고 receipt/감사/멱등을 작성하지 않는다. 다운로드는 private/no-store, nosniff, 안전한 export UUID 파일명, Content-Type 및 Content-Hash/Fixed-Fingerprint/Projection-Hash/Output-Policy headers를 제공한다. PDF는 반드시 ArrayBuffer/Uint8Array로 전달하며 `response.text()`로 바꾸지 않는다.

정확 파일 hash는 response bytes의 SHA256와 receipt.contentHash를 대사한다. 원래 fingerprint와 projectionHash는 서로 다른 값이다. Economic1은 revision payload hash를 고정 fingerprint로 사용한다. 원래 기간·정책·필터·선택 위치를 receipt.returnPosition에서 복원한다.

## 조립 위치와 UI 연결

factory는 `src/infrastructure/http/routes/enterprise-review-exports-api.ts`의 `createEnterpriseReviewExportRoutes`, 반환키는 create/receiptRead/download다. common composition의 `enterpriseReviewExportDependencies()`와 3thinNext 경로가 연결한다. 별도 `DrizzleEnterpriseReviewExportUnitOfWork`는 readSnapshot/writeSnapshot/run과 reviewExports 포트를 사용하며 기존 read-only ReviewUnitOfWork를 넓히지 않는다.

S09/P01 클라이언트는 현재 고정 run/fingerprint와 명시 projection을 저장한다. 로딩·중단·오류 때 이전 허용 선택/초안을 보존하고, 성공 receipt ID로 재방문/다운로드한다. 고정 파일과 현재 입력 preview를 섞지 않는다. 기존 canonical PF-Q4는 품질미확인·승인전·합성으로 유지한다. 새로운 UI 연결·공유 취소·전체 고객/실적 인정은 이 API 시험만으로 완료하지 않는다.
