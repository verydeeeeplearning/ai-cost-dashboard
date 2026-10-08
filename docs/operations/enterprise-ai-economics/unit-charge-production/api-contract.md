# 단위 청구 UI 서버 계약

기존 protected POST `/api/organizations/:organizationId/enterprise/tca-ledgers`와 POST `/:ledgerId/revisions`가 선택 `unitCharges` 배열을 받는다. dataMode·boundary·lines 계약과 수정 expectedRevisionId/expectedGeneration을 유지한다. GET `/:ledgerId?dataMode=demo&revisionId=fixed` 및 고정 원장 GET은 같은 v2 자료를 반환한다. private,no-store이며 mutation Origin/Bearer/UUID Idempotency-Key가 필요하다. 저장 후 GET으로 재조회한다.

unitCharges 항목은 기존 수동 행의 categoryId/sourceLineKey/legacyComponent/tags/chargeType/servicePeriod/cashDate/recognitionPolicy/recurrence/inclusion/includedInLineKey/scope/ownerRole/taxRecoverable/evidence/assumptions와 `charge`를 받는다. originalAmount/quantity/rate/rateUnitQuantity/fx/unitCharge/result/hash/provenance는 받지 않는다. 계산이 필요한 부분은 다음 형태다.

```json
{
  "charge": {
    "quantity": { "value": "2000000", "unit": { "id": "token", "dimension": "tokens" } },
    "rate": {
      "price": { "amount": "1200", "currency": "KRW" },
      "per": { "quantity": "1000000", "unit": { "id": "token", "dimension": "tokens" } }
    },
    "currency": "KRW",
    "unitConversion": null,
    "fxConversion": null
  }
}
```

위 금액은 서버가2400KRW로 계산한다. quantity/rate/unit/per/currency의 null과 잘못된 분모·다른 차원은 unknown 사유로 저장한다. 숫자 문자열을 number로 바꾸지 않는다. 단위 ID를 별칭으로 자동 변환하지 않는다. 목표 통화는 boundary.reportingCurrency와 일치해야 한다.

변환이 필요한 경우 unitConversion/fxConversion에는 기존 EnterpriseEvidenceRef만 보낸다. organization/dataMode/revisionId/applicabilityRevisionId를 가진 고정 참조이며 client가 factor/adopted/hash를 보내지 않는다. 해당 capture 원문은 아래 문서의 canonical JSON·UTF-8 bytes여야 한다.

```json
{
  "format": "ai-cost-dashboard/charge-conversion",
  "version": 1,
  "kind": "unit",
  "fromUnit": { "id": "GB", "dimension": "storage" },
  "toUnit": { "id": "GiB", "dimension": "storage" },
  "factor": { "numerator": "1000000000", "denominator": "1073741824" }
}
```

FX 문서는 kind:fx/fromCurrency/toCurrency/factor다. 실제 공개 발행 환율을 변환 원문으로 임의 재라벨하지 않는다. 기존 공개 가격·환율 API와 v1 원통화 FX 경로는 유지한다. 단위 변환 원문 수집 HTTP가 이 checkpoint에서 추가된 것은 아니며 기존 native 근거 use-case/repository로 검증했다. UI에서 임의 factor를 채워 성공시키지 않는다.

반환 `revision.lines[].schemaVersion=2`, `unitCharge={format,version,input,calculation,conversionFacts}`와 `originalAmount`를 사용한다. calculation의 cost/exactAmount/rounding/appliedConversionPins는 고정 서버 결과다. quantity를 수정하면 새 ledger 개정·hash·TC 평가가 필요하며 기존 저장 run은 바꾸지 않는다. 잘못된 확장 필드400, 범위·변환 원문·현재 처리 권리422/403, 다른 모드 근거404, stale409 경계를 유지한다. unknown은 기능 오류나0원으로 표시하지 않는다.
