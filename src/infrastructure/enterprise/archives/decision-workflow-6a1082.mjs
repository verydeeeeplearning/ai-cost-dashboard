/** Immutable decision workflow archive: 6a10824356da286de8c2510b692ae36fc8f939e65b8ac4c8be55a35e1e8fdf87. */

// src/application/mappers/canonical-json.ts
function canonicalJson(value) {
  return JSON.stringify(
    value,
    (_key, item) => item !== null && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(
      Object.entries(item).toSorted(([left], [right]) => compareText(left, right))
    ) : item
  );
}
function compareText(left, right) {
  return left < right ? -1 : 1;
}

// src/domain/errors/domain-error.ts
var DomainError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
};
var InvalidArgumentError = class extends DomainError {
  constructor(message) {
    super("INVALID_ARGUMENT", message);
  }
};
var InvalidInputError = class extends DomainError {
  field;
  constructor(field, message) {
    super("INVALID_INPUT", message);
    this.field = field;
  }
};
var InvalidDecimalError = class extends DomainError {
  constructor(input) {
    super("INVALID_DECIMAL", `지원하지 않는 10진수 형식이다: '${input}'`);
  }
};
var DivisionByZeroError = class extends DomainError {
  constructor() {
    super("DIVISION_BY_ZERO", "0으로 나눌 수 없다.");
  }
};
var InvalidCurrencyError = class extends DomainError {
  constructor(currency) {
    super("INVALID_CURRENCY", `ISO 4217 형식이 아닌 통화 코드다: '${currency}'`);
  }
};
var CurrencyMismatchError = class extends DomainError {
  constructor(left, right) {
    super("CURRENCY_MISMATCH", `통화가 다른 금액은 환산 없이 계산할 수 없다: ${left}, ${right}`);
  }
};

// src/domain/value-objects/decimal.ts
var DECIMAL_SCALE = 12;
var MAX_DECIMAL_TEXT_LENGTH = 40;
var SCALE = DECIMAL_SCALE;
var UNITS_PER_ONE = 10n ** BigInt(SCALE);
var DECIMAL_PATTERN = new RegExp(String.raw`^(-?)(\d+)(?:\.(\d{1,${SCALE}}))?$`);
var Decimal = class _Decimal {
  static ZERO = new _Decimal(0n);
  static ONE = new _Decimal(UNITS_PER_ONE);
  units;
  constructor(units) {
    this.units = units;
  }
  /** '-12.5' 형식의 문자열만 허용한다. 지수 표기, 부호 '+', 자릿수 구분 쉼표는 거부한다. */
  static parse(text2) {
    const match = DECIMAL_PATTERN.exec(text2);
    if (match === null) {
      throw new InvalidDecimalError(text2);
    }
    const [, sign = "", integerDigits = "0", fractionDigits = ""] = match;
    const magnitude = BigInt(integerDigits) * UNITS_PER_ONE + BigInt(fractionDigits.padEnd(SCALE, "0"));
    return new _Decimal(sign === "-" ? -magnitude : magnitude);
  }
  static fromInteger(value) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) {
      throw new InvalidDecimalError(String(value));
    }
    return new _Decimal(BigInt(value) * UNITS_PER_ONE);
  }
  plus(other) {
    return new _Decimal(this.units + other.units);
  }
  minus(other) {
    return new _Decimal(this.units - other.units);
  }
  times(other) {
    return new _Decimal(divideHalfEven(this.units * other.units, UNITS_PER_ONE));
  }
  dividedBy(divisor) {
    if (divisor.units === 0n) {
      throw new DivisionByZeroError();
    }
    return new _Decimal(divideHalfEven(this.units * UNITS_PER_ONE, divisor.units));
  }
  /** 이 값 이상인 가장 작은 정수를 반환한다. */
  ceil() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units > 0n ? truncated + UNITS_PER_ONE : truncated);
  }
  /** 이 값 이하인 가장 큰 정수를 반환한다. */
  floor() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units < 0n ? truncated - UNITS_PER_ONE : truncated);
  }
  compare(other) {
    if (this.units === other.units) {
      return 0;
    }
    return this.units < other.units ? -1 : 1;
  }
  equals(other) {
    return this.units === other.units;
  }
  isZero() {
    return this.units === 0n;
  }
  isNegative() {
    return this.units < 0n;
  }
  isPositive() {
    return this.units > 0n;
  }
  isInteger() {
    return this.units % UNITS_PER_ONE === 0n;
  }
  /**
   * 표시용 문자열을 만든다. 계산용 half-even 규칙과 달리, 정확한 중간값은 0에서 먼 쪽으로 반올림한다.
   * 따라서 이 결과를 다시 계산 입력으로 사용하지 않는다.
   */
  toFixed(fractionDigits) {
    if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > SCALE) {
      throw new InvalidArgumentError(
        `표시 자릿수는 0 이상 ${SCALE} 이하의 정수여야 한다: ${fractionDigits}`
      );
    }
    const step = 10n ** BigInt(SCALE - fractionDigits);
    const magnitude = absolute(this.units);
    const rounded = (magnitude + step / 2n) / step;
    const text2 = formatFixed(rounded, fractionDigits);
    return this.units < 0n && rounded !== 0n ? `-${text2}` : text2;
  }
  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString() {
    const text2 = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, "");
    return this.units < 0n ? `-${text2}` : text2;
  }
  /** JSON 직렬화에도 정규 문자열을 사용한다. 내부의 BigInt 값은 JSON으로 직렬화할 수 없기 때문이다. */
  toJSON() {
    return this.toString();
  }
};
function divideHalfEven(numerator, denominator) {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) {
    return quotient;
  }
  const twiceRemainder = absolute(remainder) * 2n;
  const divisor = absolute(denominator);
  const roundsAwayFromZero = twiceRemainder > divisor || twiceRemainder === divisor && quotient % 2n !== 0n;
  if (!roundsAwayFromZero) {
    return quotient;
  }
  const resultIsNegative = numerator < 0n !== denominator < 0n;
  return resultIsNegative ? quotient - 1n : quotient + 1n;
}
function absolute(value) {
  return value < 0n ? -value : value;
}
function formatFixed(magnitude, fractionDigits) {
  if (fractionDigits === 0) {
    return magnitude.toString();
  }
  const factor = 10n ** BigInt(fractionDigits);
  const fraction = (magnitude % factor).toString().padStart(fractionDigits, "0");
  return `${magnitude / factor}.${fraction}`;
}

// src/domain/shared/reason-codes.ts
var COST_AGGREGATE_REASON = Object.freeze({
  noComponents: "NO_COMPONENTS",
  allComponentsNotApplicable: "ALL_COMPONENTS_NOT_APPLICABLE",
  incompleteComponents: "INCOMPLETE_COMPONENTS"
});
var REASON_CODES = Object.freeze({
  missingPrice: "MISSING_PRICE",
  missingRequestCount: "MISSING_REQUEST_COUNT",
  missingThroughput: "MISSING_THROUGHPUT",
  missingCommitmentHistory: "MISSING_COMMITMENT_HISTORY",
  zeroUsers: "ZERO_USERS",
  zeroRequests: "ZERO_REQUESTS",
  zeroAllocationWeight: "ZERO_ALLOCATION_WEIGHT",
  zeroBaseline: "ZERO_BASELINE",
  zeroBudget: "ZERO_BUDGET",
  responseSpeedUnsupported: "RESPONSE_SPEED_UNSUPPORTED"
});
var SEARCH_REASON_CODES = Object.freeze({
  noCrossoverInRange: "NO_CROSSOVER_IN_RANGE",
  fixedCostExceeds: "FIXED_COST_EXCEEDS",
  minCapacityCostExceeds: "MIN_CAPACITY_COST_EXCEEDS",
  notFoundInRange: "NOT_FOUND_IN_RANGE"
});
var ELIGIBILITY_VIOLATION_CODES = Object.freeze({
  tierInsufficient: "TIER_INSUFFICIENT",
  dataConstraint: "DATA_CONSTRAINT",
  responseSpeedInsufficient: "RESPONSE_SPEED_INSUFFICIENT",
  usageModeUnsupported: "USAGE_MODE_UNSUPPORTED",
  workloadCurveMissing: "WORKLOAD_CURVE_MISSING"
});
var UNCONFIRMED_CONDITION_CODES = Object.freeze({
  responseSpeed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT"
});
var COMPARABILITY_ISSUE_CODES = Object.freeze({
  pricingCondition: "PRICING_CONDITION",
  costBoundary: "COST_BOUNDARY",
  demandBasis: "DEMAND_BASIS"
});
var DECISION_GATE_REASON_CODES = Object.freeze({
  incompleteCost: "INCOMPLETE_COST",
  notComparable: "NOT_COMPARABLE",
  qualityConditionMissing: "QUALITY_CONDITION_MISSING",
  estimatedThroughput: "ESTIMATED_THROUGHPUT",
  throughputApproximated: "THROUGHPUT_APPROXIMATED",
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT",
  priceUnverified: "PRICE_UNVERIFIED",
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED"
});
var DECISION_CONDITION_CODES = Object.freeze({
  throughputAtLeast: "THROUGHPUT_AT_LEAST",
  throughputBelow: "THROUGHPUT_BELOW"
});
var SELECTION_ERROR_REASONS = Object.freeze({
  missingSelection: "MISSING_SELECTION",
  unknownWorkload: "UNKNOWN_WORKLOAD",
  unknownOption: "UNKNOWN_OPTION",
  ineligibleOption: "INELIGIBLE_OPTION"
});
var EXPERIMENT_SKIP_REASONS = Object.freeze({
  /** 좌석형 대안은 요청 수와 토큰 수로 비용이 바뀌지 않는다. */
  seatOption: "SEAT_OPTION",
  /** GPU 대안은 캐시와 배치 처리의 효과를 산정할 근거가 없다. */
  gpuOption: "GPU_OPTION",
  /** API 대안은 단가 조건과 GPU 운영 조건이 없다. */
  apiOption: "API_OPTION",
  /** GPU 구매 대안은 단가 조건이 없다. */
  purchaseOption: "PURCHASE_OPTION",
  /** 하드웨어 비교에서 추가한 대안은 입력한 단가 조건 1개의 가격만 있다. */
  hardwareOption: "HARDWARE_OPTION",
  noCachePricing: "NO_CACHE_PRICING",
  noBatchPricing: "NO_BATCH_PRICING",
  /** 사람이 응답을 기다리는 업무는 배치로 처리하지 않는다. */
  interactiveWorkload: "INTERACTIVE_WORKLOAD",
  /** 응답 속도 목표가 있는 업무는 배치로 처리하지 않는다. */
  responseTarget: "RESPONSE_TARGET",
  /** 하위 대안이 현재 선택한 대안과 같다. */
  sameOption: "SAME_OPTION",
  /** 하위 대안의 품질 등급이 현재 선택한 대안보다 낮지 않다. */
  notLowerTier: "NOT_LOWER_TIER",
  /** 하위 대안이 품질 등급 외의 업무 조건(데이터 처리, 사용 방식, 응답 속도)을 충족하지 않는다. */
  routedOptionIneligible: "ROUTED_OPTION_INELIGIBLE"
});
var EXPERIMENT_IMPACT_CODES = Object.freeze({
  /** 요구 품질 등급보다 낮은 대안으로 처리하는 요청이 있다. */
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED",
  /** 하위 대안의 응답 속도 자료가 없어 응답 속도 목표 충족 여부를 확인하지 못했다. */
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  /** 새 단가 조건이 요구하는 약정 기간이다. */
  commitmentMonths: "COMMITMENT_MONTHS",
  /** GPU 가동률을 높이면 요청 대기 시간이 늘 수 있다. */
  utilizationIncreased: "UTILIZATION_INCREASED",
  /** 여유율을 낮추면 수요 증가에 대응할 용량이 줄어든다. */
  headroomReduced: "HEADROOM_REDUCED"
});

// src/domain/shared/missing-reasons.ts
function mergeMissingReasons(reasons) {
  const reasonCodes = [...new Set(reasons.map((reason) => reason.reasonCode))];
  const [onlyReasonCode] = reasonCodes;
  const merged = {
    reasonCode: reasonCodes.length === 1 && onlyReasonCode !== void 0 ? onlyReasonCode : COST_AGGREGATE_REASON.incompleteComponents,
    missingFields: Object.freeze([...new Set(reasons.flatMap((reason) => reason.missingFields))])
  };
  return Object.freeze(merged);
}

// src/domain/value-objects/cost-value.ts
var REASON_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
function calculatedCost(value) {
  const cost2 = { status: "calculated", value };
  return Object.freeze(cost2);
}
function unknownCost(reasonCode, missingFields, knownPartial) {
  assertReasonCode(reasonCode);
  const cost2 = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...knownPartial === void 0 ? {} : { knownPartial }
  };
  return Object.freeze(cost2);
}
function notApplicableCost(reasonCode) {
  assertReasonCode(reasonCode);
  const cost2 = { status: "not_applicable", reasonCode };
  return Object.freeze(cost2);
}
function sumCosts(values) {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents);
  }
  const unknowns = values.filter((cost2) => cost2.status === "unknown");
  const knownTotal = addAll(values.flatMap(knownAmountOf));
  if (unknowns.length > 0) {
    const merged = mergeMissingReasons(unknowns);
    return unknownCost(merged.reasonCode, merged.missingFields, knownTotal);
  }
  if (knownTotal === void 0) {
    const notApplicables = values.filter((cost2) => cost2.status === "not_applicable");
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable)
    );
  }
  return calculatedCost(knownTotal);
}
function knownAmountOf(cost2) {
  if (cost2.status === "calculated") {
    return [cost2.value];
  }
  if (cost2.status === "unknown" && cost2.knownPartial !== void 0) {
    return [cost2.knownPartial];
  }
  return [];
}
function addAll(amounts) {
  const [first, ...rest] = amounts;
  return first === void 0 ? void 0 : rest.reduce((total, amount) => total.plus(amount), first);
}
function commonReason(costs, fallback) {
  const [first, ...rest] = costs;
  if (first === void 0 || rest.some((cost2) => cost2.reasonCode !== first.reasonCode)) {
    return fallback;
  }
  return first.reasonCode;
}
function assertReasonCode(reasonCode) {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`);
  }
}

// src/domain/value-objects/money.ts
var CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
function isCurrencyCode(value) {
  return CURRENCY_CODE_PATTERN.test(value);
}
var Money = class _Money {
  amount;
  currency;
  constructor(amount, currency) {
    this.amount = amount;
    this.currency = currency;
  }
  /** 통화 코드는 ISO 4217 형식(대문자 3자리)이어야 한다. 차이 계산을 위해 음수 금액을 허용한다. */
  static of(amount, currency) {
    if (!isCurrencyCode(currency)) {
      throw new InvalidCurrencyError(currency);
    }
    return new _Money(amount, currency);
  }
  static zero(currency) {
    return _Money.of(Decimal.ZERO, currency);
  }
  plus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.plus(other.amount), this.currency);
  }
  minus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.minus(other.amount), this.currency);
  }
  times(factor) {
    return new _Money(this.amount.times(factor), this.currency);
  }
  dividedBy(divisor) {
    return new _Money(this.amount.dividedBy(divisor), this.currency);
  }
  compare(other) {
    this.assertSameCurrency(other);
    return this.amount.compare(other.amount);
  }
  equals(other) {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }
  isZero() {
    return this.amount.isZero();
  }
  isNegative() {
    return this.amount.isNegative();
  }
  toString() {
    return `${this.amount.toString()} ${this.currency}`;
  }
  assertSameCurrency(other) {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
};

// src/domain/enterprise/context.ts
var ENTERPRISE_QUANTITY_UNITS = [
  "item",
  "request",
  "token",
  "gpu_hour",
  "person_minute",
  "person_hour"
];
var ENTERPRISE_RECOGNITION_BASES = [
  "cash",
  "period_cost",
  "commitment",
  "incremental",
  "avoidable"
];
var ENTERPRISE_SOURCE_KINDS = [
  "official_price",
  "public_benchmark",
  "public_statistics",
  "editorial_assessment",
  "organization_invoice",
  "telemetry",
  "labor_record",
  "commercial_contract",
  "user_assumption",
  "synthetic_fixture"
];
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var FIXED_PUBLIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
var TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
var validatedTimeZones = /* @__PURE__ */ new Set();
var TIME_ZONE_CACHE_LIMIT = 128;
function assertEnterpriseUuid(value, field = "id") {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new InvalidInputError(field, "식별자는 유효한 UUID여야 한다.");
  }
}
function assertEnterpriseScope(scope) {
  assertEnterpriseUuid(scope.organizationId, "organizationId");
  if (scope.dataMode !== "demo" && scope.dataMode !== "customer") {
    throw new InvalidInputError("dataMode", "자료 모드는 demo 또는 customer여야 한다.");
  }
}
function assertSameEnterpriseScope(expected, actual) {
  assertEnterpriseScope(expected);
  assertEnterpriseScope(actual);
  if (expected.organizationId.toLowerCase() !== actual.organizationId.toLowerCase()) {
    throw new InvalidInputError("organizationId", "다른 조직의 내부 자료를 참조할 수 없다.");
  }
  if (expected.dataMode !== actual.dataMode) {
    throw new InvalidInputError("dataMode", "다른 자료 모드의 내부 개정을 참조할 수 없다.");
  }
}
function assertEnterpriseTimestamp(value, field) {
  const match = typeof value === "string" ? TIMESTAMP_PATTERN.exec(value) : null;
  if (match === null) {
    throw new InvalidInputError(field, "시각은 UTC 또는 명시적 오프셋이 있는 ISO 날짜여야 한다.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offset = match[8] ?? "";
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const daysInMonth = days[month - 1] ?? 0;
  const invalidOffset = offset !== "Z" && (Number(offset.slice(1, 3)) > 23 || Number(offset.slice(4, 6)) > 59);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59 || invalidOffset || !Number.isFinite(Date.parse(value))) {
    throw new InvalidInputError(field, "존재하지 않는 날짜 또는 시각이다.");
  }
}
function assertEnterprisePeriod(period) {
  assertEnterpriseTimestamp(period.start, "period.start");
  assertEnterpriseTimestamp(period.end, "period.end");
  if (Date.parse(period.end) <= Date.parse(period.start)) {
    throw new InvalidInputError("period.end", "기간의 종료는 시작보다 뒤여야 한다.");
  }
  if (typeof period.timeZone !== "string" || period.timeZone.trim() !== period.timeZone || /^[+-]/.test(period.timeZone)) {
    throw new InvalidInputError("period.timeZone", "기간의 시간대는 IANA 시간대여야 한다.");
  }
  if (!validatedTimeZones.has(period.timeZone)) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: period.timeZone });
    } catch {
      throw new InvalidInputError("period.timeZone", "기간의 시간대는 유효한 IANA 시간대여야 한다.");
    }
    if (validatedTimeZones.size >= TIME_ZONE_CACHE_LIMIT)
      validatedTimeZones.delete(validatedTimeZones.values().next().value);
    validatedTimeZones.add(period.timeZone);
  }
}
function parseEnterpriseDecimal(value, field = "value") {
  if (typeof value !== "string" || value.length > MAX_DECIMAL_TEXT_LENGTH) {
    throw new InvalidInputError(
      field,
      `10진수 문자열은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하여야 한다.`
    );
  }
  try {
    return Decimal.parse(value);
  } catch {
    throw new InvalidInputError(field, "소수점 이하 12자리까지의 10진수 문자열이어야 한다.");
  }
}
function assertEnterpriseQuantity(quantity) {
  if (parseEnterpriseDecimal(quantity.value).isNegative()) {
    throw new InvalidInputError("value", "수량은 0 이상이어야 한다.");
  }
  if (!ENTERPRISE_QUANTITY_UNITS.includes(quantity.unit)) {
    throw new InvalidInputError("unit", "지원하지 않는 수량 단위다.");
  }
  if (typeof quantity.populationId !== "string" || quantity.populationId.trim().length === 0 || quantity.populationId.length > 200) {
    throw new InvalidInputError("populationId", "수량의 모집단 식별자가 필요하다.");
  }
  assertEnterprisePeriod(quantity.period);
}
function assertEnterpriseEvidenceRef(ref, scope) {
  assertEnterpriseScope(scope);
  if (!ENTERPRISE_SOURCE_KINDS.includes(ref.dataType)) {
    throw new InvalidInputError("dataType", "근거의 자료 유형이 유효하지 않다.");
  }
  if (ref.scope === "public") {
    for (const field of ["revisionId", "applicabilityRevisionId"]) {
      if (typeof ref[field] !== "string" || !FIXED_PUBLIC_ID_PATTERN.test(ref[field]) || /^(latest|current|head)$/i.test(ref[field])) {
        throw new InvalidInputError(field, "공개 근거는 정확한 고정 개정 ID가 필요하다.");
      }
    }
    return;
  }
  if (ref.scope !== "organization") {
    throw new InvalidInputError("scope", "근거 범위는 public 또는 organization이어야 한다.");
  }
  assertSameEnterpriseScope(scope, ref);
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  assertEnterpriseUuid(ref.applicabilityRevisionId, "applicabilityRevisionId");
}

// src/domain/enterprise/revision.ts
function assertEnterpriseRevisionRef(ref) {
  assertEnterpriseUuid(ref.entityId, "entityId");
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  if (ref.entityId.toLowerCase() === ref.revisionId.toLowerCase()) {
    throw new InvalidInputError("revisionId", "영속 식별자와 개정 식별자는 달라야 한다.");
  }
}
function assertEnterpriseRevision(revision) {
  assertEnterpriseRevisionRef({ entityId: revision.entityId, revisionId: revision.id });
  for (const field of ["revisionNo", "schemaVersion"]) {
    if (!Number.isSafeInteger(revision[field]) || revision[field] < 1) {
      throw new InvalidInputError(field, "개정 번호와 스키마 버전은 양의 안전한 정수여야 한다.");
    }
  }
  if (revision.revisionNo === 1 ? revision.parentRevisionId !== null : revision.parentRevisionId === null) {
    throw new InvalidInputError(
      "parentRevisionId",
      "첫 개정은 부모가 없고 후속 개정에는 부모 개정이 필요하다."
    );
  }
  if (revision.parentRevisionId !== null) {
    assertEnterpriseUuid(revision.parentRevisionId, "parentRevisionId");
    const parentId = revision.parentRevisionId.toLowerCase();
    if (parentId === revision.id.toLowerCase() || parentId === revision.entityId.toLowerCase()) {
      throw new InvalidInputError("parentRevisionId", "부모는 별도 개정의 식별자여야 한다.");
    }
  }
  if (typeof revision.payloadHash !== "string" || !/^[a-f0-9]{64}$/.test(revision.payloadHash)) {
    throw new InvalidInputError("payloadHash", "개정 원문 해시는 소문자 SHA-256 형식이어야 한다.");
  }
  assertEnterpriseTimestamp(revision.createdAt, "createdAt");
  assertEnterpriseUuid(revision.createdBy, "createdBy");
}
function assertEnterpriseProvenance(provenance) {
  if (!ENTERPRISE_SOURCE_KINDS.includes(provenance.sourceKind)) {
    throw new InvalidInputError("sourceKind", "자료의 원천 유형이 유효하지 않다.");
  }
  if (typeof provenance.syntheticDependency !== "boolean" || provenance.sourceKind === "synthetic_fixture" && !provenance.syntheticDependency) {
    throw new InvalidInputError(
      "syntheticDependency",
      "합성 자료와 합성 의존은 true로 기록해야 한다."
    );
  }
}

// src/domain/tca/cost-boundary-revision.ts
var TCA_CATEGORIES = [
  "model_api",
  "ai_seats",
  "compute",
  "facility_energy",
  "data_search",
  "platform",
  "personnel",
  "security_controls",
  "model_development",
  "change_management",
  "maintenance_support"
];
function assertCostBoundaryRevision(boundary) {
  assertEnterpriseScope(boundary);
  assertEnterpriseRevision(boundary);
  assertEnterprisePeriod(boundary.period);
  if (boundary.schemaVersion !== 1 || boundary.taxonomyVersion !== "tca-taxonomy/1" || !isCurrencyCode(boundary.reportingCurrency) || !["nominal_cash", "period_cost"].includes(boundary.recognitionBasis) || !["exclude", "include_nonrecoverable", "reported"].includes(boundary.taxPolicy))
    throw new InvalidInputError(
      "boundary",
      "비용 경계의 형식·분류·통화·인식·세금 정책이 유효해야 한다."
    );
  if (boundary.target.type === "service")
    assertEnterpriseRevisionRef({
      entityId: boundary.target.serviceId,
      revisionId: boundary.target.serviceRevisionId
    });
  else if (boundary.target.type === "project") {
    assertEnterpriseUuid(boundary.target.projectId, "projectId");
    const ids = /* @__PURE__ */ new Set();
    for (const id of boundary.target.workloadIds) {
      assertEnterpriseUuid(id, "workloadIds");
      if (ids.has(id.toLowerCase()))
        throw new InvalidInputError("workloadIds", "업무를 중복 지정할 수 없다.");
      ids.add(id.toLowerCase());
    }
  } else throw new InvalidInputError("target", "고정 업무 또는 프로젝트 범위가 필요하다.");
  for (const field of ["fxPolicyRevisionId", "allocationPolicyRevisionId"])
    if (boundary[field] !== null) assertEnterpriseUuid(boundary[field], field);
  const categories = /* @__PURE__ */ new Set();
  for (const category of boundary.categoryScope) {
    if (!TCA_CATEGORIES.includes(category.categoryId) || categories.has(category.categoryId) || !["included", "excluded", "not_applicable", "unknown"].includes(category.status))
      throw new InvalidInputError("categoryScope", "분류와 포함 상태는 중복 없이 지정해야 한다.");
    categories.add(category.categoryId);
    if (typeof category.ownerRole !== "string" || category.ownerRole.trim().length === 0 || category.ownerRole.length > 200)
      throw new InvalidInputError("ownerRole", "경계를 확인할 담당 역할이 필요하다.");
    if ((category.status === "excluded" || category.status === "not_applicable") && (typeof category.reason !== "string" || category.reason.trim().length === 0))
      throw new InvalidInputError("reason", "제외 또는 적용 불가에는 사유가 필요하다.");
  }
  const inputs = /* @__PURE__ */ new Set();
  for (const input of boundary.expectedInputs) {
    if (typeof input.key !== "string" || input.key.trim().length === 0 || input.key.length > 200 || inputs.has(input.key) || !TCA_CATEGORIES.includes(input.categoryId) || typeof input.required !== "boolean")
      throw new InvalidInputError(
        "expectedInputs",
        "필요한 입력의 이름·분류·필수 여부가 유효해야 한다."
      );
    inputs.add(input.key);
    if (!boundary.categoryScope.some(
      (category) => category.categoryId === input.categoryId && category.status === "included"
    ))
      throw new InvalidInputError("expectedInputs", "필요 입력은 포함한 분류에 연결해야 한다.");
  }
}

// src/domain/enterprise/business-service.ts
function assertEnterpriseText(value, field, maxLength = 200) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength)
    throw new InvalidInputError(field, `필수 문장은 1~${maxLength}자여야 한다.`);
}
function assertOptionalEnterpriseUuid(value, field) {
  if (value !== null) assertEnterpriseUuid(value, field);
}
function assertUniqueEnterpriseUuids(values, field) {
  const ids = /* @__PURE__ */ new Set();
  for (const id of values) {
    assertEnterpriseUuid(id, field);
    if (ids.has(id.toLowerCase()))
      throw new InvalidInputError(field, "같은 UUID를 중복 참조할 수 없다.");
    ids.add(id.toLowerCase());
  }
}

// src/domain/enterprise/evidence-source.ts
function enterpriseEvidenceScopeKey(context) {
  if (context.scope === "public") return "public";
  assertEnterpriseScope(context);
  return `org:${context.organizationId.toLowerCase()}:${context.dataMode}`;
}
function assertEvidenceContext(context, sourceKind) {
  if (context.scope !== "public" && context.scope !== "organization")
    throw new InvalidInputError("context", "공개 또는 조직 자료 범위가 필요합니다.");
  enterpriseEvidenceScopeKey(context);
  if (sourceKind !== void 0 && (!ENTERPRISE_SOURCE_KINDS.includes(sourceKind) || context.scope === "public" && ["organization_invoice", "telemetry", "labor_record", "commercial_contract"].includes(
    sourceKind
  )))
    throw new InvalidInputError("sourceKind", "조직 원천 자료를 공개 기준으로 바꿀 수 없습니다.");
}

// src/domain/enterprise/workload-result-binding.ts
function assertWorkloadFixedIdentifier(value, field) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value) || /^(latest|current|head)$/i.test(value))
    throw new InvalidInputError(field, "alias가 아닌 명시 등록 고정 식별자가 필요합니다.");
}
function assertWorkloadHash(value, field) {
  if (!/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError(field, "고정 SHA256 hash가 필요합니다.");
}
function assertWorkloadResultTarget(value) {
  assertWorkloadFixedIdentifier(value.configurationKey, "configurationKey");
  assertWorkloadFixedIdentifier(value.packRevisionId, "packRevisionId");
  assertWorkloadHash(value.configurationHash, "configurationHash");
  assertWorkloadHash(value.packHash, "packHash");
  assertEnterpriseText(value.cohortId, "cohortId", 200);
  if (value.split !== null) assertWorkloadFixedIdentifier(value.split, "split");
  if (value.holdout !== null && typeof value.holdout !== "boolean")
    throw new InvalidInputError("holdout", "holdout 여부 또는 미확인이 필요합니다.");
}
function assertWorkloadResultBinding(value, scope = value) {
  assertEnterpriseScope(value);
  assertSameEnterpriseScope(scope, value);
  assertWorkloadResultTarget(value.target);
  assertEnterprisePeriod(value.period);
  for (const field of [
    "definitionRevisionId",
    "requirementRevisionId",
    "serviceId",
    "rightsRevisionId",
    "sourceStateRevisionId"
  ])
    assertEnterpriseUuid(value[field], field);
  assertEnterpriseUuid(value.result.revisionId, "result.revisionId");
  assertEnterpriseUuid(value.sourceRevisionId, "sourceRevisionId");
  assertEvidenceContext(value.sourceContext);
  if (value.sourceContext.scope === "organization")
    assertSameEnterpriseScope(value, value.sourceContext);
  else if (value.result.kind !== "evidence")
    throw new InvalidInputError(
      "sourceContext",
      "내부 dataset/fact를 공개 원천 라벨로 바꿀 수 없습니다."
    );
  if (value.result.kind === "fact") {
    assertEnterpriseText(value.result.sourceId, "result.sourceId", 200);
    assertEnterpriseText(value.result.sourceRecordKey, "result.sourceRecordKey", 200);
    assertEnterpriseText(value.result.sourceRevision, "result.sourceRevision", 200);
  }
  for (const field of [
    "definitionHash",
    "requirementHash",
    "sourceHash",
    "targetHash",
    "rightsHash"
  ])
    assertWorkloadHash(value[field], field);
  assertWorkloadHash(value.result.payloadHash, "result.payloadHash");
  if (value.metadataHash !== null) assertWorkloadHash(value.metadataHash, "metadataHash");
  if (value.format !== "workload-result-binding" || value.version !== 1 || !["dataset", "fact", "evidence"].includes(value.result.kind) || !["direct", "related", "incompatible", "unknown"].includes(value.applicability) || !["item", "request"].includes(value.unit))
    throw new InvalidInputError("binding", "결과 binding의 형식·적용성·단위가 유효해야 합니다.");
  if (value.applicability === "direct" && value.metadataHash === null)
    throw new InvalidInputError(
      "metadataHash",
      "직접 적용에는 등록 metadata의 고정 hash가 필요합니다."
    );
  assertEnterpriseText(value.populationId, "populationId", 200);
  assertEnterpriseTimestamp(value.checkedAt, "checkedAt");
  if (value.reasonCodes.length > 100)
    throw new InvalidInputError("reasonCodes", "한정된 확인 이유가 필요합니다.");
  for (const reason of value.reasonCodes) assertEnterpriseText(reason, "reasonCodes", 200);
}

// src/domain/enterprise/operating-model.ts
function assertOperatingIdentifier(value, field) {
  if (typeof value !== "string" || value.trim().length === 0 || value !== value.trim() || value.length > 200) {
    throw new InvalidInputError(field, "식별자는 공백 없이 1~200자여야 한다.");
  }
}
function nonnegativeOperatingDecimal(value, field) {
  const decimal = parseEnterpriseDecimal(value, field);
  if (decimal.isNegative()) throw new InvalidInputError(field, "원량은 0 이상이어야 한다.");
  return decimal;
}
function operatingFraction(value, field) {
  const fraction = nonnegativeOperatingDecimal(value, field);
  if (fraction.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, "비율은 0 이상 1 이하여야 한다.");
  return fraction;
}
function assertAppliedEffectsOnce(effects) {
  const ids = /* @__PURE__ */ new Set();
  for (const effect of effects) {
    assertOperatingIdentifier(effect.effectId, "effectId");
    if (!["engine", "ledger", "operating_model"].includes(effect.appliedBy) || ids.has(effect.effectId)) {
      throw new InvalidInputError(
        "appliedEffectRefs",
        "같은 효과를 여러 계산 계층에 중복 적용할 수 없다."
      );
    }
    ids.add(effect.effectId);
  }
}

// src/domain/enterprise/decision-case.ts
function decisionTargetRevision(target) {
  switch (target.type) {
    case "service":
      return { entityId: target.serviceId, revisionId: target.serviceRevisionId };
    case "resource":
      return { entityId: target.resourceId, revisionId: target.resourceRevisionId };
    case "contract":
      return { entityId: target.contractId, revisionId: target.contractRevisionId };
    case "portfolio":
      return { entityId: target.portfolioId, revisionId: target.portfolioRevisionId };
    default:
      throw new InvalidInputError(
        "target.type",
        "서비스·자원·계약·포트폴리오 대상 유형이 필요하다."
      );
  }
}
function assertDecisionTarget(target, scope) {
  assertSameEnterpriseScope(scope, target);
  assertEnterpriseRevisionRef(decisionTargetRevision(target));
}
function assertDecisionCaseRevision(revision) {
  assertEnterpriseRevision(revision);
  assertSameEnterpriseScope(revision, revision);
  assertEnterpriseText(revision.name, "name", 100);
  assertEnterpriseText(revision.purpose, "purpose", 2e3);
  assertEnterpriseText(revision.ownerRole, "ownerRole");
  if (![
    "operating_model",
    "provider",
    "resource",
    "contract",
    "portfolio",
    "demand",
    "investment",
    "termination"
  ].includes(revision.decisionType) || !["draft", "reviewing", "closed"].includes(revision.state))
    throw new InvalidInputError("decisionType", "안건 유형과 상태가 유효해야 한다.");
  assertEnterprisePeriod(revision.period);
  if (!isCurrencyCode(revision.currency) || !["cash", "period_cost"].includes(revision.costBasis))
    throw new InvalidInputError("costBasis", "비교 통화와 현금·기간 원가 기준이 필요하다.");
  for (const field of [
    "baselineAlternativeRevisionId",
    "outcomeDefinitionRevisionId",
    "requirementRevisionId",
    "costBoundaryRevisionId",
    "reviewPolicyRevisionId"
  ])
    assertOptionalEnterpriseUuid(revision[field], field);
  assertUniqueEnterpriseUuids(revision.alternativeRevisionIds, "alternativeRevisionIds");
  if (revision.baselineAlternativeRevisionId !== null && !revision.alternativeRevisionIds.some(
    (id) => id.toLowerCase() === revision.baselineAlternativeRevisionId?.toLowerCase()
  ))
    throw new InvalidInputError(
      "baselineAlternativeRevisionId",
      "기준안은 고정 대안 목록에 있어야 한다."
    );
  if (revision.state !== "draft" && (revision.targets.length === 0 || revision.baselineAlternativeRevisionId === null || revision.alternativeRevisionIds.length < 2))
    throw new InvalidInputError(
      "alternativeRevisionIds",
      "검토 안건에는 대상·기준안과 2개 이상의 고정 대안이 필요하다."
    );
  const targetIds = /* @__PURE__ */ new Set();
  for (const target of revision.targets) {
    assertDecisionTarget(target, revision);
    const key = `${target.type}:${decisionTargetRevision(target).entityId.toLowerCase()}`;
    if (targetIds.has(key))
      throw new InvalidInputError("targets", "대상 자원을 중복 등록할 수 없다.");
    targetIds.add(key);
  }
  if (revision.deadline !== null) assertEnterpriseTimestamp(revision.deadline, "deadline");
  const constraintIds = /* @__PURE__ */ new Set();
  for (const constraint of revision.constraints) {
    if (constraint.kind === "budget" ? constraint.costScope !== void 0 && !["full_tca", "direct_only"].includes(constraint.costScope) : Object.hasOwn(constraint, "costScope"))
      throw new InvalidInputError(
        "constraint.costScope",
        "비용 범위는 예산 제약에만 지정할 수 있다."
      );
    assertEnterpriseUuid(constraint.id, "constraint.id");
    if (constraintIds.has(constraint.id.toLowerCase()) || !["budget", "human_minutes", "quality"].includes(constraint.kind) || !["lte", "gte"].includes(constraint.operator) || typeof constraint.required !== "boolean")
      throw new InvalidInputError("constraints", "제약 유형·연산과 중복 없는 식별자가 필요하다.");
    constraintIds.add(constraint.id.toLowerCase());
    if (constraint.kind === "quality")
      operatingFraction(constraint.threshold, "constraint.threshold");
    else nonnegativeOperatingDecimal(constraint.threshold, "constraint.threshold");
  }
}

// src/domain/enterprise/public-evidence-selection.ts
function object(value, keys) {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some((key) => !keys.includes(key)))
    throw new InvalidInputError("publicEvidenceTransfer", "허용한 고정 참조 필드만 필요합니다.");
}
function text(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 500 || /[\u0000-\u001f]/.test(value))
    throw new InvalidInputError(
      "publicEvidenceTransfer",
      "고정 참조는 제어 문자가 없는 문자열이어야 합니다."
    );
}
function hash(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError("publicEvidenceTransfer", "SHA-256 고정 해시가 필요합니다.");
}
function assertPublicEvidenceTransfer(value) {
  object(value, [
    "format",
    "version",
    "selection",
    "selectionHash",
    "previewHash",
    "referenceManifestHash"
  ]);
  if (value.format !== "token-supply-chain-evidence-transfer" || value.version !== 1)
    throw new InvalidInputError("publicEvidenceTransfer", "지원하는 전달 형식과 버전이 필요합니다.");
  hash(value.selectionHash);
  hash(value.previewHash);
  hash(value.referenceManifestHash);
  const selection = value.selection;
  if (selection.kind === "model_endpoint") {
    object(selection, ["kind", "performance", "catalog"]);
    object(selection.performance, ["sourceKey", "snapshotId", "snapshotHash"]);
    object(selection.catalog, ["releaseId", "modelId", "sourceOptionId", "priceRevisionId"]);
    if (!["epoch", "artificial-analysis"].includes(selection.performance.sourceKey))
      throw new InvalidInputError("sourceKey", "지원하는 공개 성능 출처가 필요합니다.");
    hash(selection.performance.snapshotHash);
    text(selection.performance.snapshotId);
    Object.values(selection.catalog).forEach(text);
  } else if (selection.kind === "gpu_recipe") {
    object(selection, ["kind", "benchmark", "price"]);
    object(selection.benchmark, [
      "snapshotId",
      "contentHash",
      "modelKey",
      "scenarioId",
      "precision",
      "hardwareId",
      "curveId"
    ]);
    hash(selection.benchmark.contentHash);
    Object.values(selection.benchmark).forEach(text);
    if (selection.price !== null) {
      object(selection.price, ["catalogId", "entryId"]);
      Object.values(selection.price).forEach(text);
    }
  } else
    throw new InvalidInputError(
      "selection.kind",
      "공개 모델 endpoint 또는 GPU recipe가 필요합니다."
    );
}

// src/domain/enterprise/alternative.ts
function assertFixedEvaluationRunRef(ref) {
  if (ref.kind === "calculation_run") {
    assertEnterpriseUuid(ref.calculationRunId, "calculationRunId");
    assertEnterpriseUuid(ref.scenarioRevisionId, "scenarioRevisionId");
    const bindings = ref.classificationBindingRevisionIds ?? [];
    const ids = /* @__PURE__ */ new Set();
    for (const id of bindings) {
      assertEnterpriseUuid(id, "classificationBindingRevisionIds");
      if (ids.has(id.toLowerCase()))
        throw new InvalidInputError(
          "classificationBindingRevisionIds",
          "분류 근거 개정을 중복 참조할 수 없다."
        );
      ids.add(id.toLowerCase());
    }
  } else if (ref.kind === "economic_evaluation_run")
    assertEnterpriseUuid(ref.economicEvaluationRunId, "economicEvaluationRunId");
  else
    throw new InvalidInputError(
      "execution.kind",
      "과거 계산 실행 또는 경제성 평가 실행을 명시해야 한다."
    );
  if (!/^[a-f0-9]{64}$/.test(ref.resultHash))
    throw new InvalidInputError("resultHash", "고정 실행의 SHA-256 결과 해시가 필요하다.");
}
function assertEnterpriseCostValue(cost2, currency) {
  if (cost2.status === "calculated") {
    if (!(cost2.value instanceof Money) || cost2.value.currency !== currency)
      throw new InvalidInputError("cost.currency", "금액은 선언한 비교 통화와 같아야 한다.");
  } else if (cost2.status === "unknown") {
    if (!/^[A-Z][A-Z0-9_]*$/.test(cost2.reasonCode) || !Array.isArray(cost2.missingFields))
      throw new InvalidInputError("cost", "미확인 사유와 누락 항목이 필요하다.");
    if (cost2.knownPartial !== void 0 && (!(cost2.knownPartial instanceof Money) || cost2.knownPartial.currency !== currency))
      throw new InvalidInputError("cost.knownPartial", "부분합은 비교 통화의 금액이어야 한다.");
  } else if (cost2.status !== "not_applicable" || !/^[A-Z][A-Z0-9_]*$/.test(cost2.reasonCode))
    throw new InvalidInputError("cost.status", "비용의 상태와 사유가 유효해야 한다.");
}
function sameEnterprisePeriod(left, right) {
  return left.timeZone === right.timeZone && Date.parse(left.start) === Date.parse(right.start) && Date.parse(left.end) === Date.parse(right.end);
}
function assertAlternativeRevision(alternative) {
  if (alternative.publicEvidenceTransfer !== void 0)
    assertPublicEvidenceTransfer(alternative.publicEvidenceTransfer);
  assertEnterpriseRevision(alternative);
  assertSameEnterpriseScope(alternative, alternative);
  assertEnterpriseUuid(alternative.caseRevisionId, "caseRevisionId");
  assertEnterpriseText(alternative.name, "name", 100);
  assertEnterprisePeriod(alternative.period);
  if (!isCurrencyCode(alternative.currency) || ![
    "status_quo",
    "human",
    "saas",
    "api",
    "managed",
    "self_hosted",
    "hybrid",
    "reduce",
    "terminate",
    "defer"
  ].includes(alternative.changeType) || !["direct_only", "full_tca", "unknown"].includes(alternative.costCoverage))
    throw new InvalidInputError("alternative", "대안의 변경 방식·비용 범위·통화가 유효해야 한다.");
  assertOptionalEnterpriseUuid(
    alternative.outcomeDefinitionRevisionId,
    "outcomeDefinitionRevisionId"
  );
  assertOptionalEnterpriseUuid(alternative.requirementRevisionId, "requirementRevisionId");
  if (alternative.qualityRatio !== null) operatingFraction(alternative.qualityRatio, "qualityRatio");
  if (typeof alternative.syntheticDependency !== "boolean")
    throw new InvalidInputError("syntheticDependency", "합성 의존을 명시해야 한다.");
  alternative.missingCostFields.forEach((field) => assertEnterpriseText(field, "missingCostFields"));
  for (const assumption of alternative.assumptions) {
    assertEnterpriseText(assumption.field, "assumption.field");
    assertEnterpriseText(assumption.statement, "assumption.statement", 2e3);
  }
  alternative.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, alternative));
  if (alternative.workloadResultBindings !== void 0) {
    if (alternative.workloadResultBindings.length > 100)
      throw new InvalidInputError("workloadResultBindings", "등록 결과 참조는 100개 이하입니다.");
    const seen = /* @__PURE__ */ new Set();
    for (const binding of alternative.workloadResultBindings) {
      assertWorkloadResultBinding(binding, alternative);
      const key = `${binding.result.kind}:${binding.result.revisionId.toLowerCase()}`;
      if (seen.has(key) || binding.definitionRevisionId.toLowerCase() !== alternative.outcomeDefinitionRevisionId?.toLowerCase() || binding.requirementRevisionId.toLowerCase() !== alternative.requirementRevisionId?.toLowerCase() || !sameEnterprisePeriod(binding.period, alternative.period))
        throw new InvalidInputError(
          "workloadResultBindings",
          "같은 정의·요구·기간의 중복 없는 결과 참조가 필요합니다."
        );
      seen.add(key);
    }
  }
  if (alternative.outcome.status === "calculated") {
    const outcome = alternative.outcome;
    assertEnterpriseQuantity(outcome.quantity);
    assertEnterpriseUuid(outcome.definitionRevisionId, "outcome.definitionRevisionId");
    if (outcome.definitionRevisionId.toLowerCase() !== alternative.outcomeDefinitionRevisionId?.toLowerCase() || !sameEnterprisePeriod(outcome.quantity.period, alternative.period) || !["item", "request"].includes(outcome.quantity.unit) || typeof outcome.cohortComplete !== "boolean" || !["joint_quality_slo", "completion", "draft_acceptance"].includes(outcome.measurementKind) || !["assumed", "observed"].includes(outcome.confidence))
      throw new InvalidInputError(
        "outcome",
        "결과는 같은 정의·기간과 명시적 완료 정책을 사용해야 한다."
      );
  } else if (!["unknown", "not_applicable"].includes(alternative.outcome.status) || !/^[A-Z][A-Z0-9_]*$/.test(alternative.outcome.reasonCode))
    throw new InvalidInputError("outcome", "결과 분모의 미확인·적용 불가 사유가 필요하다.");
  const componentIds = /* @__PURE__ */ new Set();
  const lineIds = /* @__PURE__ */ new Set();
  const eventBases = /* @__PURE__ */ new Set();
  const includedEvents = /* @__PURE__ */ new Set();
  const lines = [];
  const effects = [];
  let syntheticDependency = false;
  for (const component of alternative.components) {
    assertEnterpriseUuid(component.id, "component.id");
    if (componentIds.has(component.id.toLowerCase()))
      throw new InvalidInputError("components", "구성 요소를 중복 참조할 수 없다.");
    componentIds.add(component.id.toLowerCase());
    assertEnterprisePeriod(component.period);
    if (Date.parse(component.period.start) < Date.parse(alternative.period.start) || Date.parse(component.period.end) > Date.parse(alternative.period.end) || component.period.timeZone !== alternative.period.timeZone)
      throw new InvalidInputError(
        "component.period",
        "구성 요소는 대안의 비교 기간 안에 있어야 한다."
      );
    if (component.target !== null) assertDecisionTarget(component.target, alternative);
    if (component.execution !== null) assertFixedEvaluationRunRef(component.execution);
    if (component.humanMinutes !== null)
      nonnegativeOperatingDecimal(component.humanMinutes, "humanMinutes");
    effects.push(...component.appliedEffectRefs);
    for (const line of component.costLines) {
      assertEnterpriseUuid(line.id, "line.id");
      assertEnterpriseUuid(line.economicEventId, "economicEventId");
      assertEnterpriseText(line.sourceLineKey, "sourceLineKey");
      assertOptionalEnterpriseUuid(line.includedInEconomicEventId, "includedInEconomicEventId");
      assertEnterprisePeriod(line.period);
      if (!sameEnterprisePeriod(line.period, component.period) || !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) || !["included", "excluded", "unknown"].includes(line.inclusion))
        throw new InvalidInputError("costLines", "비용 표현의 기간·인식·포함 관계가 유효해야 한다.");
      if (line.inclusion === "excluded")
        assertEnterpriseText(line.exclusionReason ?? "", "exclusionReason");
      assertEnterpriseCostValue(line.cost, alternative.currency);
      assertEnterpriseProvenance(line.provenance);
      syntheticDependency ||= line.provenance.syntheticDependency;
      if (lineIds.has(line.id.toLowerCase()))
        throw new InvalidInputError("costLines", "원천 비용 행을 중복 포함할 수 없다.");
      lineIds.add(line.id.toLowerCase());
      const key = `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`;
      if (line.inclusion !== "excluded" && eventBases.has(key))
        throw new InvalidInputError(
          "economicEventId",
          "같은 원천 사건의 같은 비용 표현을 여러 구성에 합산할 수 없다."
        );
      if (line.inclusion !== "excluded") eventBases.add(key);
      if (line.inclusion === "included") includedEvents.add(key);
      lines.push(line);
    }
  }
  assertAppliedEffectsOnce(effects);
  for (const line of lines) {
    if (line.inclusion === "included" && line.includedInEconomicEventId !== null && includedEvents.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`))
      throw new InvalidInputError(
        "includedInEconomicEventId",
        "포함 부모 비용과 자식 비용을 동시에 더할 수 없다."
      );
  }
  if (syntheticDependency && !alternative.syntheticDependency)
    throw new InvalidInputError(
      "syntheticDependency",
      "합성 입력의 의존 표시를 대안에서 제거할 수 없다."
    );
}

// src/domain/enterprise/decision-evaluation.ts
var ENTERPRISE_DECISION_ENGINE_VERSION = "enterprise-decision-1.0.0";
function comparison(caseRevision, alternative, baseline) {
  const differences = [];
  if (!sameEnterprisePeriod(caseRevision.period, alternative.period))
    differences.push("PERIOD_DIFFERENT");
  if (caseRevision.currency !== alternative.currency) differences.push("CURRENCY_DIFFERENT");
  if (caseRevision.outcomeDefinitionRevisionId !== alternative.outcomeDefinitionRevisionId)
    differences.push("OUTCOME_DEFINITION_DIFFERENT");
  if (caseRevision.requirementRevisionId !== alternative.requirementRevisionId)
    differences.push("REQUIREMENT_DIFFERENT");
  if (!sameEnterprisePeriod(caseRevision.period, baseline.period))
    differences.push("BASELINE_PERIOD_DIFFERENT");
  if (caseRevision.outcomeDefinitionRevisionId !== baseline.outcomeDefinitionRevisionId || caseRevision.requirementRevisionId !== baseline.requirementRevisionId)
    differences.push("BASELINE_DEFINITION_DIFFERENT");
  if (baseline.costCoverage !== "unknown" && alternative.costCoverage !== "unknown" && baseline.costCoverage !== alternative.costCoverage)
    differences.push("COST_SCOPE_DIFFERENT");
  let providerScopeUnconfirmed = false;
  if (caseRevision.decisionType === "provider") {
    const supportScope = (value) => {
      const read = (field) => {
        const entries = value.assumptions.filter((assumption) => assumption.field === field);
        if (entries.length !== 1) return null;
        const statement = entries[0].statement.trim();
        return statement.length === 0 || /^(?:unknown|unconfirmed|unspecified|미확인|미정|\?)$/i.test(statement) ? null : statement;
      };
      const supportPlan = read("supportPlan");
      const includedServiceIds = read("includedServiceIds");
      return supportPlan === null || includedServiceIds === null ? null : { supportPlan, includedServiceIds };
    };
    const scope = supportScope(alternative), baselineScope = supportScope(baseline);
    providerScopeUnconfirmed = scope === null || baselineScope === null;
    if (scope && baselineScope) {
      if (scope.supportPlan !== baselineScope.supportPlan)
        differences.push("PROVIDER_SUPPORT_SCOPE_DIFFERENT");
      if (scope.includedServiceIds !== baselineScope.includedServiceIds)
        differences.push("PROVIDER_INCLUDED_SERVICES_DIFFERENT");
    }
  }
  const outcome = alternative.outcome;
  if (outcome.status === "calculated" && baseline.outcome.status === "calculated" && (outcome.quantity.populationId !== baseline.outcome.quantity.populationId || outcome.quantity.unit !== baseline.outcome.quantity.unit || outcome.measurementKind !== baseline.outcome.measurementKind))
    differences.push("DENOMINATOR_DIFFERENT");
  if (differences.length > 0) return { status: "different", differences };
  if (providerScopeUnconfirmed)
    return { status: "unknown", differences: ["PROVIDER_SUPPORT_SCOPE_UNCONFIRMED"] };
  if (caseRevision.requirementRevisionId === null || caseRevision.outcomeDefinitionRevisionId === null || outcome.status !== "calculated" || !outcome.cohortComplete || baseline.outcome.status !== "calculated" || !baseline.outcome.cohortComplete || baseline.costCoverage === "unknown" || alternative.costCoverage === "unknown")
    return { status: "unknown", differences: ["COMPARISON_SCOPE_UNCONFIRMED"] };
  return {
    status: outcome.confidence === "assumed" || alternative.assumptions.length > 0 ? "assumed" : "exact",
    differences: []
  };
}
function costsOf(alternative) {
  const entries = alternative.components.flatMap((component) => component.costLines);
  const costs = {};
  for (const basis of ENTERPRISE_RECOGNITION_BASES) {
    const lines = entries.filter((line) => line.recognitionBasis === basis);
    costs[basis] = lines.length === 0 ? unknownCost("COST_SCOPE_UNCONFIRMED", [basis]) : sumCosts(
      lines.map(
        (line) => line.inclusion === "excluded" ? notApplicableCost("COST_EXCLUDED") : line.inclusion === "unknown" ? unknownCost("INCLUSION_UNCONFIRMED", [line.sourceLineKey]) : line.cost
      )
    );
  }
  return costs;
}
function constraintsOf(constraints, totalCost, humanMinutes, qualityRatio, costCoverage, hasCostBoundary, periodComparable) {
  return constraints.map((constraint) => {
    const value = constraint.kind === "budget" ? totalCost.status === "calculated" && periodComparable && costCoverage === (constraint.costScope ?? "full_tca") && ((constraint.costScope ?? "full_tca") !== "full_tca" || hasCostBoundary) ? totalCost.value.amount : null : constraint.kind === "human_minutes" ? humanMinutes : qualityRatio === null ? null : parseEnterpriseDecimal(qualityRatio);
    if (value === null)
      return { constraintId: constraint.id, status: "undetermined", required: constraint.required };
    const compare = value.compare(parseEnterpriseDecimal(constraint.threshold));
    return {
      constraintId: constraint.id,
      status: (constraint.operator === "lte" ? compare <= 0 : compare >= 0) ? "satisfied" : "violated",
      required: constraint.required
    };
  });
}
function evaluateDecisionCase(caseRevision, alternatives) {
  assertDecisionCaseRevision(caseRevision);
  if (caseRevision.baselineAlternativeRevisionId === null || alternatives.length !== caseRevision.alternativeRevisionIds.length)
    throw new InvalidInputError("alternatives", "고정 기준안과 대안 목록 전체가 필요하다.");
  const alternativeIds = /* @__PURE__ */ new Set();
  for (const alternative of alternatives) {
    assertAlternativeRevision(alternative);
    assertSameEnterpriseScope(caseRevision, alternative);
    if (alternative.caseRevisionId.toLowerCase() !== caseRevision.id.toLowerCase() || !caseRevision.alternativeRevisionIds.some(
      (id) => id.toLowerCase() === alternative.id.toLowerCase()
    ) || alternativeIds.has(alternative.id.toLowerCase()))
      throw new InvalidInputError(
        "alternatives",
        "대안은 같은 안건의 중복 없는 고정 개정이어야 한다."
      );
    alternativeIds.add(alternative.id.toLowerCase());
    if (alternative.currency !== caseRevision.currency)
      throw new InvalidInputError("currency", "다른 통화의 대안에는 고정 환산 정책이 필요하다.");
    for (const component of alternative.components) {
      if (component.target !== null && !caseRevision.targets.some(
        (target) => target.type === component.target?.type && decisionTargetRevision(target).revisionId.toLowerCase() === decisionTargetRevision(component.target).revisionId.toLowerCase()
      ))
        throw new InvalidInputError(
          "component.target",
          "구성의 대상 개정은 안건의 고정 대상에 포함돼야 한다."
        );
    }
  }
  const baseline = alternatives.find(
    (alternative) => alternative.id.toLowerCase() === caseRevision.baselineAlternativeRevisionId?.toLowerCase()
  );
  if (!baseline)
    throw new InvalidInputError("baselineAlternativeRevisionId", "기준안의 고정 개정이 없다.");
  const ordered = caseRevision.alternativeRevisionIds.map(
    (id) => alternatives.find((alternative) => alternative.id.toLowerCase() === id.toLowerCase())
  );
  const baselineCostKnown = baseline.costCoverage !== "unknown" && baseline.missingCostFields.length === 0 && costsOf(baseline)[caseRevision.costBasis].status === "calculated";
  const alternativeResults = ordered.map((alternative) => {
    const costs = costsOf(alternative);
    let totalCost = costs[caseRevision.costBasis];
    const missingFields = [...alternative.missingCostFields];
    if (alternative.costCoverage === "unknown") missingFields.push("costCoverage");
    if (alternative.costCoverage === "unknown" && totalCost.status === "calculated")
      totalCost = unknownCost("COST_SCOPE_UNCONFIRMED", ["costCoverage"], totalCost.value);
    if (totalCost.status === "unknown")
      missingFields.push(
        ...totalCost.missingFields.length === 0 ? ["totalCost"] : totalCost.missingFields
      );
    if (alternative.missingCostFields.length > 0 && totalCost.status === "calculated")
      totalCost = unknownCost("COST_FIELDS_MISSING", alternative.missingCostFields, totalCost.value);
    const comparability = comparison(caseRevision, alternative, baseline);
    const minuteValues = alternative.components.map((component) => component.humanMinutes);
    const knownPartialHumanMinutes = minuteValues.reduce(
      (sum, value) => value === null ? sum : sum.plus(parseEnterpriseDecimal(value)),
      Decimal.ZERO
    );
    const humanMinutes = minuteValues.length === 0 || minuteValues.some((value) => value === null) ? null : knownPartialHumanMinutes;
    if (humanMinutes === null) missingFields.push("humanMinutes");
    const comparable = comparability.status === "exact" || comparability.status === "assumed";
    const fullTca = alternative.costCoverage === "full_tca" && caseRevision.costBoundaryRevisionId !== null && totalCost.status === "calculated" && missingFields.length === 0 && comparable;
    let unitCost = unknownCost("OUTCOME_COST_UNCONFIRMED", ["outcome", "costBoundary"]);
    if (fullTca && alternative.outcome.status === "calculated" && alternative.outcome.cohortComplete) {
      const quantity = parseEnterpriseDecimal(alternative.outcome.quantity.value);
      unitCost = quantity.isZero() ? unknownCost("ZERO_OUTCOME_DENOMINATOR", ["outcome.quantity"]) : totalCost.status === "calculated" ? calculatedCost(totalCost.value.dividedBy(quantity)) : unitCost;
    } else if (alternative.outcome.status === "not_applicable")
      unitCost = notApplicableCost(alternative.outcome.reasonCode);
    if (alternative.outcome.status !== "calculated" || !alternative.outcome.cohortComplete)
      missingFields.push("outcome");
    const constraintResults = constraintsOf(
      caseRevision.constraints,
      totalCost,
      humanMinutes,
      alternative.qualityRatio,
      alternative.costCoverage,
      caseRevision.costBoundaryRevisionId !== null,
      sameEnterprisePeriod(caseRevision.period, alternative.period)
    );
    for (const constraint of constraintResults) {
      if (constraint.required && constraint.status === "undetermined")
        missingFields.push(`constraint:${constraint.constraintId}`);
    }
    return {
      alternativeRevisionId: alternative.id,
      costs,
      totalCost,
      totalCostScope: alternative.costCoverage,
      humanMinutes,
      knownPartialHumanMinutes,
      unitCost,
      comparability,
      completeness: {
        status: missingFields.length === 0 ? "complete" : "partial",
        missingFields: [...new Set(missingFields)].sort()
      },
      constraintResults,
      claimEligibility: {
        directCostComparison: comparable && baselineCostKnown && totalCost.status === "calculated",
        fullTca,
        realizedRoi: false
      }
    };
  });
  return {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    syntheticDependency: ordered.some((alternative) => alternative.syntheticDependency),
    inputManifest: {
      engineVersion: ENTERPRISE_DECISION_ENGINE_VERSION,
      caseRevisionId: caseRevision.id,
      casePayloadHash: caseRevision.payloadHash,
      baselineAlternativeRevisionId: baseline.id,
      alternativeRevisions: ordered.map((alternative) => ({
        id: alternative.id,
        payloadHash: alternative.payloadHash,
        components: alternative.components.map((component) => ({
          id: component.id,
          target: component.target === null ? null : { ...component.target },
          execution: component.execution === null ? null : { ...component.execution },
          economicEventIds: [
            ...new Set(component.costLines.map((line) => line.economicEventId))
          ].sort()
        }))
      })),
      outcomeDefinitionRevisionId: caseRevision.outcomeDefinitionRevisionId,
      requirementRevisionId: caseRevision.requirementRevisionId,
      costBoundaryRevisionId: caseRevision.costBoundaryRevisionId,
      reviewPolicyRevisionId: caseRevision.reviewPolicyRevisionId
    },
    alternativeResults,
    completeness: alternativeResults.every((result) => result.completeness.status === "complete") ? "complete" : "partial"
  };
}

// src/domain/enterprise/decision-workflow-evaluation.ts
var DECISION_WORKFLOW_ENGINE_VERSION = "decision-workflow/1";
var basisOf = (cost2) => cost2.boundary.recognitionBasis === "nominal_cash" ? "cash" : "period_cost";
var same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
function scopeKey(boundary) {
  return JSON.stringify({
    taxonomy: boundary.taxonomyVersion,
    tax: boundary.taxPolicy,
    fx: boundary.fxPolicyRevisionId,
    allocation: boundary.allocationPolicyRevisionId,
    categories: TCA_CATEGORIES.map((id) => [
      id,
      boundary.categoryScope.find((c) => c.categoryId === id)?.status ?? "unknown"
    ])
  });
}
function coverage(cost2) {
  if (!cost2 || TCA_CATEGORIES.some((id) => {
    const category = cost2.boundary.categoryScope.find((c) => c.categoryId === id);
    return !category || category.status === "unknown";
  }))
    return "unknown";
  return cost2.result.excludedCategories.length > 0 ? "direct_only" : "full_tca";
}
function evaluateDecisionWorkflow(input) {
  const { caseRevision, alternatives, costs } = input;
  const original = evaluateDecisionCase(caseRevision, alternatives);
  const byAlternative = /* @__PURE__ */ new Map();
  for (const cost2 of costs) {
    const alternative = alternatives.find((a) => same(a.id, cost2.alternativeRevisionId));
    const boundary = cost2.boundary;
    assertCostBoundaryRevision(boundary);
    assertSameEnterpriseScope(caseRevision, boundary);
    if (!alternative || boundary.target.type !== "service" || !sameEnterprisePeriod(caseRevision.period, boundary.period) || !sameEnterprisePeriod(alternative.period, boundary.period) || boundary.reportingCurrency !== caseRevision.currency || cost2.result.recognitionBasis !== boundary.recognitionBasis || caseRevision.targets.length !== 1 || !caseRevision.targets.some(
      (target) => target.type === "service" && boundary.target.type === "service" && same(target.serviceId, boundary.target.serviceId) && same(target.serviceRevisionId, boundary.target.serviceRevisionId)
    ))
      throw new InvalidInputError("costs", "같은 업무·개정·기간·통화의 고정 TCA가 필요합니다.");
    assertEnterpriseCostValue(cost2.result.total, caseRevision.currency);
    const entries = byAlternative.get(alternative.id) ?? [];
    if (entries.some((v) => basisOf(v) === basisOf(cost2)))
      throw new InvalidInputError("costs", "대안별 인식 기준은 한 번만 연결합니다.");
    entries.push(cost2);
    byAlternative.set(alternative.id, entries);
  }
  const selected = (id) => byAlternative.get(id)?.find((v) => basisOf(v) === caseRevision.costBasis);
  const baseline = selected(caseRevision.baselineAlternativeRevisionId);
  const resolved = alternatives.map((alternative) => {
    const entries = byAlternative.get(alternative.id) ?? [], cost2 = selected(alternative.id);
    const outcome = cost2?.outcome;
    const compatibleOutcome = outcome?.status !== "calculated" || same(outcome.definitionRevisionId, caseRevision.outcomeDefinitionRevisionId);
    const humanValues = alternative.components.map((c) => c.humanMinutes);
    return {
      ...alternative,
      syntheticDependency: alternative.syntheticDependency || entries.some((v) => v.result.syntheticDependency),
      costCoverage: coverage(cost2),
      missingCostFields: cost2 ? cost2.result.completeness.missingFields : ["tcaEvaluation"],
      outcome: outcome && compatibleOutcome ? outcome : { status: "unknown", reasonCode: "TCA_OUTCOME_UNCONFIRMED" },
      components: [
        {
          id: alternative.id,
          target: caseRevision.targets[0] ?? null,
          execution: null,
          period: alternative.period,
          appliedEffectRefs: [],
          humanMinutes: humanValues.length === 0 || humanValues.some((v) => v === null) ? null : humanValues.reduce((sum, value) => sum.plus(Decimal.parse(value)), Decimal.ZERO).toString(),
          costLines: entries.map((entry) => ({
            id: entry.boundary.id,
            economicEventId: entry.boundary.entityId,
            sourceLineKey: `tca:${entry.boundary.id}`,
            recognitionBasis: basisOf(entry),
            period: entry.boundary.period,
            inclusion: "included",
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: entry.result.total,
            provenance: {
              sourceKind: "user_assumption",
              syntheticDependency: entry.result.syntheticDependency
            }
          }))
        }
      ]
    };
  });
  const evaluated = evaluateDecisionCase(
    {
      ...caseRevision,
      costBoundaryRevisionId: baseline?.boundary.id ?? caseRevision.costBoundaryRevisionId
    },
    resolved
  );
  const alternativeResults = evaluated.alternativeResults.map(
    (result) => {
      const cost2 = selected(result.alternativeRevisionId);
      const differences = [...result.comparability.differences];
      if (cost2 && baseline && scopeKey(cost2.boundary) !== scopeKey(baseline.boundary))
        differences.push("TCA_BOUNDARY_SCOPE_DIFFERENT");
      if (cost2?.outcome.status === "calculated" && baseline?.outcome.status === "calculated" && Decimal.parse(cost2.outcome.quantity.value).compare(
        Decimal.parse(baseline.outcome.quantity.value)
      ) !== 0)
        differences.push("DENOMINATOR_QUANTITY_DIFFERENT");
      const comparable = differences.length === 0 && ["exact", "assumed"].includes(result.comparability.status);
      const fullTca = result.claimEligibility.fullTca && caseRevision.costBasis === "period_cost" && comparable && result.unitCost.status === "calculated" && result.constraintResults.every((c) => !c.required || c.status === "satisfied");
      return {
        ...result,
        comparability: differences.length > 0 ? { status: "different", differences } : result.comparability,
        unitCost: fullTca ? result.unitCost : unknownCost("FULL_TCA_COMPARISON_UNCONFIRMED", ["fullTca"]),
        claimEligibility: {
          directCostComparison: result.claimEligibility.directCostComparison && comparable,
          fullTca,
          realizedRoi: false
        }
      };
    }
  );
  let fullTcaRanking = null;
  if (alternativeResults.length >= 2 && alternativeResults.every(
    (r) => r.claimEligibility.fullTca && r.totalCost.status === "calculated"
  )) {
    const ranked = [...alternativeResults].sort(
      (a, b) => a.totalCost.status === "calculated" && b.totalCost.status === "calculated" ? a.totalCost.value.amount.compare(b.totalCost.value.amount) : 0
    );
    fullTcaRanking = [];
    for (const [index, row] of ranked.entries()) {
      const previous = ranked[index - 1];
      if (previous?.totalCost.status === "calculated" && row.totalCost.status === "calculated" && previous.totalCost.value.equals(row.totalCost.value))
        fullTcaRanking.at(-1).push(row.alternativeRevisionId);
      else fullTcaRanking.push([row.alternativeRevisionId]);
    }
  }
  return {
    ...evaluated,
    inputManifest: original.inputManifest,
    alternativeResults,
    fullTcaRanking,
    selectionRecommended: false
  };
}

// src/application/enterprise/mappers/alternative.ts
function enterpriseCostFromDto(value) {
  const amount = (input) => Money.of(parseEnterpriseDecimal(input.amount), input.currency);
  return value.status === "calculated" ? calculatedCost(amount(value.value)) : value.status === "not_applicable" ? notApplicableCost(value.reasonCode) : unknownCost(
    value.reasonCode,
    value.missingFields,
    value.knownPartial === void 0 ? void 0 : amount(value.knownPartial)
  );
}
function enterpriseCostToDto(value) {
  const amount = (input) => ({ amount: input.amount.toString(), currency: input.currency });
  return value.status === "calculated" ? { status: "calculated", value: amount(value.value) } : value.status === "not_applicable" ? { status: "not_applicable", reasonCode: value.reasonCode } : {
    status: "unknown",
    reasonCode: value.reasonCode,
    missingFields: [...value.missingFields],
    ...value.knownPartial === void 0 ? {} : { knownPartial: amount(value.knownPartial) }
  };
}

// src/application/enterprise/decision-workflow-engine-artifact.ts
var DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH = "6a10824356da286de8c2510b692ae36fc8f939e65b8ac4c8be55a35e1e8fdf87";

// src/application/enterprise/use-cases/evaluate-decision-workflow.ts
async function evaluateFixedDecisionWorkflow(input, hasher) {
  const evaluated = evaluateDecisionWorkflow({
    ...input,
    costs: input.tcaInputs.map(({ alternativeRevisionId, record, boundary }) => ({
      alternativeRevisionId,
      boundary,
      outcome: record.document.result.outcome,
      result: {
        ...record.document.result,
        total: enterpriseCostFromDto(record.document.result.total),
        unallocated: enterpriseCostFromDto(record.document.result.unallocated),
        rows: record.document.result.rows.map((row) => ({
          ...row,
          cost: enterpriseCostFromDto(row.cost)
        }))
      }
    }))
  });
  const inputManifest = {
    engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
    engineArtifactHash: DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH,
    comparisonScope: {
      period: input.caseRevision.period,
      currency: input.caseRevision.currency,
      costBasis: input.caseRevision.costBasis,
      outcomeDefinitionRevisionId: input.caseRevision.outcomeDefinitionRevisionId,
      requirementRevisionId: input.caseRevision.requirementRevisionId
    },
    caseInput: evaluated.inputManifest,
    tcaInputs: input.tcaInputs.map(({ alternativeRevisionId, record, boundary }) => ({
      alternativeRevisionId,
      runId: record.id,
      fingerprint: record.document.fingerprint,
      inputHash: record.document.inputHash,
      resultHash: record.document.resultHash,
      engineVersion: record.document.engineVersion,
      engineArtifactHash: record.document.engineArtifactHash ?? null,
      policyVersion: record.document.policyVersion,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash
    })).sort(
      (a, b) => a.alternativeRevisionId.localeCompare(b.alternativeRevisionId) || a.runId.localeCompare(b.runId)
    )
  };
  const result = {
    ...evaluated,
    inputManifest,
    alternativeResults: evaluated.alternativeResults.map((alternative) => ({
      ...alternative,
      costs: Object.fromEntries(
        Object.entries(alternative.costs).map(([basis, cost2]) => [
          basis,
          enterpriseCostToDto(cost2)
        ])
      ),
      totalCost: enterpriseCostToDto(alternative.totalCost),
      unitCost: enterpriseCostToDto(alternative.unitCost),
      humanMinutes: alternative.humanMinutes?.toString() ?? null,
      knownPartialHumanMinutes: alternative.knownPartialHumanMinutes.toString()
    }))
  };
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)), resultHash = await hasher.sha256Hex(canonicalJson(result));
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
      inputManifestHash,
      resultHash
    })
  );
  return {
    format: "ai-cost-dashboard/decision-workflow-evaluation",
    version: 1,
    engineVersion: DECISION_WORKFLOW_ENGINE_VERSION,
    engineArtifactHash: DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH,
    inputManifestHash,
    resultHash,
    fingerprint,
    result
  };
}

// archive-decision-workflow-6a1082-entry.mjs
var money = (value) => Money.of(Decimal.parse(value.amount.toString()), value.currency);
var cost = (value) => value.status === "calculated" ? { ...value, value: money(value.value) } : value.status === "unknown" && value.knownPartial !== void 0 ? { ...value, knownPartial: money(value.knownPartial) } : value;
var evaluateArchivedDecisionWorkflow = (input, hasher) => evaluateFixedDecisionWorkflow({ ...input, alternatives: input.alternatives.map((alternative) => ({ ...alternative, components: alternative.components.map((component) => ({ ...component, costLines: component.costLines.map((line) => ({ ...line, cost: cost(line.cost) })) })) })) }, hasher);
export {
  evaluateArchivedDecisionWorkflow
};
