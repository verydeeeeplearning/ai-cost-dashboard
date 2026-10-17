/** Generated immutable decision analysis archive: e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83. */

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
  static parse(text) {
    const match = DECIMAL_PATTERN.exec(text);
    if (match === null) {
      throw new InvalidDecimalError(text);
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
    const text = formatFixed(rounded, fractionDigits);
    return this.units < 0n && rounded !== 0n ? `-${text}` : text;
  }
  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString() {
    const text = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, "");
    return this.units < 0n ? `-${text}` : text;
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
function assertSameEnterpriseQuantityBasis(left, right) {
  assertEnterpriseQuantity(left);
  assertEnterpriseQuantity(right);
  if (left.unit !== right.unit || left.populationId !== right.populationId || left.period.timeZone !== right.period.timeZone || Date.parse(left.period.start) !== Date.parse(right.period.start) || Date.parse(left.period.end) !== Date.parse(right.period.end)) {
    throw new InvalidInputError(
      "quantity",
      "단위·기간·모집단이 다른 수량은 명시적 대응 없이 합칠 수 없다."
    );
  }
}
function assertEnterpriseMoney(value) {
  const amount = parseEnterpriseDecimal(value.amount, "amount");
  if (typeof value.currency !== "string" || !isCurrencyCode(value.currency)) {
    throw new InvalidInputError("currency", "금액에는 대문자 3자리 통화 코드가 필요하다.");
  }
  if (!ENTERPRISE_RECOGNITION_BASES.includes(value.recognitionBasis)) {
    throw new InvalidInputError("recognitionBasis", "금액의 인식 기준이 필요하다.");
  }
  return Money.of(amount, value.currency);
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

// src/domain/enterprise/business-service.ts
function assertEnterpriseText(value, field, maxLength = 200) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength)
    throw new InvalidInputError(field, `필수 문장은 1~${maxLength}자여야 한다.`);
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
function assertRetryPolicy(policy) {
  assertOperatingIdentifier(policy.id, "retryPolicy.id");
  if (!Number.isSafeInteger(policy.maxAdditionalAttempts) || policy.maxAdditionalAttempts < 0 || policy.maxAdditionalAttempts > 100) {
    throw new InvalidInputError(
      "maxAdditionalAttempts",
      "추가 재시도 상한은 0~100의 정수여야 한다."
    );
  }
  operatingFraction(policy.retryFraction, "retryFraction");
}
function assertAppliedEffectsOnce(effects) {
  const ids2 = /* @__PURE__ */ new Set();
  for (const effect of effects) {
    assertOperatingIdentifier(effect.effectId, "effectId");
    if (!["engine", "ledger", "operating_model"].includes(effect.appliedBy) || ids2.has(effect.effectId)) {
      throw new InvalidInputError(
        "appliedEffectRefs",
        "같은 효과를 여러 계산 계층에 중복 적용할 수 없다."
      );
    }
    ids2.add(effect.effectId);
  }
}

// src/domain/enterprise/alternative.ts
function assertEnterpriseCostValue(cost3, currency) {
  if (cost3.status === "calculated") {
    if (!(cost3.value instanceof Money) || cost3.value.currency !== currency)
      throw new InvalidInputError("cost.currency", "금액은 선언한 비교 통화와 같아야 한다.");
  } else if (cost3.status === "unknown") {
    if (!/^[A-Z][A-Z0-9_]*$/.test(cost3.reasonCode) || !Array.isArray(cost3.missingFields))
      throw new InvalidInputError("cost", "미확인 사유와 누락 항목이 필요하다.");
    if (cost3.knownPartial !== void 0 && (!(cost3.knownPartial instanceof Money) || cost3.knownPartial.currency !== currency))
      throw new InvalidInputError("cost.knownPartial", "부분합은 비교 통화의 금액이어야 한다.");
  } else if (cost3.status !== "not_applicable" || !/^[A-Z][A-Z0-9_]*$/.test(cost3.reasonCode))
    throw new InvalidInputError("cost.status", "비용의 상태와 사유가 유효해야 한다.");
}
function sameEnterprisePeriod(left, right) {
  return left.timeZone === right.timeZone && Date.parse(left.start) === Date.parse(right.start) && Date.parse(left.end) === Date.parse(right.end);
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
  const cost3 = { status: "calculated", value };
  return Object.freeze(cost3);
}
function unknownCost(reasonCode, missingFields, knownPartial) {
  assertReasonCode(reasonCode);
  const cost3 = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...knownPartial === void 0 ? {} : { knownPartial }
  };
  return Object.freeze(cost3);
}
function notApplicableCost(reasonCode) {
  assertReasonCode(reasonCode);
  const cost3 = { status: "not_applicable", reasonCode };
  return Object.freeze(cost3);
}
function sumCosts(values) {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents);
  }
  const unknowns = values.filter((cost3) => cost3.status === "unknown");
  const knownTotal = addAll(values.flatMap(knownAmountOf));
  if (unknowns.length > 0) {
    const merged = mergeMissingReasons(unknowns);
    return unknownCost(merged.reasonCode, merged.missingFields, knownTotal);
  }
  if (knownTotal === void 0) {
    const notApplicables = values.filter((cost3) => cost3.status === "not_applicable");
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable)
    );
  }
  return calculatedCost(knownTotal);
}
function knownAmountOf(cost3) {
  if (cost3.status === "calculated") {
    return [cost3.value];
  }
  if (cost3.status === "unknown" && cost3.knownPartial !== void 0) {
    return [cost3.knownPartial];
  }
  return [];
}
function addAll(amounts) {
  const [first, ...rest] = amounts;
  return first === void 0 ? void 0 : rest.reduce((total, amount) => total.plus(amount), first);
}
function commonReason(costs, fallback) {
  const [first, ...rest] = costs;
  if (first === void 0 || rest.some((cost3) => cost3.reasonCode !== first.reasonCode)) {
    return fallback;
  }
  return first.reasonCode;
}
function assertReasonCode(reasonCode) {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`);
  }
}

// src/domain/enterprise/discount-factor.ts
var DISCOUNT_SUPPORT_V1 = Object.freeze({
  maxFlows: 1e4,
  maxPeriodIndex: 1200,
  maxDatedDays: 36500,
  maxDistinctDatedDays: 1200,
  internalDigits: 48,
  maxRootIterations: 512,
  maxAbsoluteAmount: "1000000000000000000000000",
  minimumRate: "-0.9",
  maximumRate: "1"
});
var scale = 10n ** 12n;
function rational(numerator, denominator = 1n) {
  if (denominator === 0n) throw new InvalidInputError("denominator", "유리수 분모는 0일 수 없다.");
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  let a = numerator < 0n ? -numerator : numerator, b = denominator;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return { numerator: numerator / a, denominator: denominator / a };
}
function decimalRational(value) {
  const normalized = (typeof value === "string" ? parseEnterpriseDecimal(value) : value).toString();
  const negative = normalized.startsWith("-"), unsigned = negative ? normalized.slice(1) : normalized;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  return rational((negative ? -1n : 1n) * BigInt(whole + fraction), 10n ** BigInt(fraction.length));
}
function addRational(a, b) {
  return rational(
    a.numerator * b.denominator + b.numerator * a.denominator,
    a.denominator * b.denominator
  );
}
function multiplyRational(a, b) {
  return rational(a.numerator * b.numerator, a.denominator * b.denominator);
}
function roundRational12(value) {
  const negative = value.numerator < 0n;
  const scaled = (negative ? -value.numerator : value.numerator) * scale;
  let units = scaled / value.denominator;
  const twiceRemainder = scaled % value.denominator * 2n;
  if (twiceRemainder > value.denominator || twiceRemainder === value.denominator && units % 2n !== 0n)
    units += 1n;
  const text = `${negative && units !== 0n ? "-" : ""}${units / scale}.${(units % scale).toString().padStart(12, "0")}`;
  return Decimal.parse(text);
}
function exactPower(base, exponent) {
  return rational(base.numerator ** BigInt(exponent), base.denominator ** BigInt(exponent));
}
function actual365FixedDays(originDate, at) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(originDate)) return null;
  try {
    assertEnterpriseTimestamp(`${originDate}T00:00:00Z`, "originDate");
    assertEnterpriseTimestamp(at, "at");
  } catch {
    return null;
  }
  const milliseconds = Date.parse(at) - Date.parse(`${originDate}T00:00:00Z`);
  const day = 864e5;
  return milliseconds % day === 0 ? milliseconds / day : null;
}
function rootInterval(target, degree, iterations) {
  const precisionScale = 10n ** BigInt(DISCOUNT_SUPPORT_V1.internalDigits);
  const numerator = target.numerator * precisionScale ** BigInt(degree);
  const floorTarget = numerator / target.denominator;
  const upperBits = Math.ceil(floorTarget.toString(2).length / degree);
  let lower = 0n, upper = 1n << BigInt(upperBits);
  let steps = 0;
  while (upper - lower > 1n && steps < iterations) {
    const middle = (lower + upper) / 2n;
    if (middle ** BigInt(degree) <= floorTarget) lower = middle;
    else upper = middle;
    steps++;
  }
  if (upper - lower > 1n) return null;
  const exact = lower ** BigInt(degree) * target.denominator === numerator;
  return {
    lower: rational(lower, precisionScale),
    upper: rational(exact ? lower : upper, precisionScale)
  };
}
function discountInterval(policy, time, options = {}) {
  const unknown = (reasonCode) => ({
    status: "unknown",
    reasonCode
  });
  if (policy.version !== 1 || !["periodic_discrete", "dated_effective_annual"].includes(policy.kind))
    return unknown("UNSUPPORTED_DISCOUNT_POLICY");
  if (policy.rate === null) return unknown("MISSING_DISCOUNT_RATE");
  const rate = parseEnterpriseDecimal(policy.rate, "rate");
  if (rate.compare(Decimal.fromInteger(-1)) <= 0) return unknown("INVALID_DISCOUNT_BASE");
  if (rate.isNegative() && !policy.allowNegativeRate) return unknown("NEGATIVE_RATE_NOT_ADOPTED");
  if (rate.compare(Decimal.parse(DISCOUNT_SUPPORT_V1.minimumRate)) < 0 || rate.compare(Decimal.parse(DISCOUNT_SUPPORT_V1.maximumRate)) > 0)
    return unknown("DISCOUNT_SUPPORT_LIMIT");
  const base = addRational(rational(1n), decimalRational(rate.toString()));
  const inverse = rational(base.denominator, base.numerator);
  if (policy.kind === "periodic_discrete") {
    const period = time.periodIndex;
    if (period === void 0 || !Number.isSafeInteger(period) || period < 0)
      return unknown("UNSUPPORTED_DISCOUNT_TIME");
    if (period > DISCOUNT_SUPPORT_V1.maxPeriodIndex) return unknown("DISCOUNT_SUPPORT_LIMIT");
    const factor = exactPower(inverse, period);
    return { status: "calculated", interval: { lower: factor, upper: factor } };
  }
  if (policy.dayCount !== "actual_365_fixed" || policy.timeZone !== "UTC")
    return unknown("UNSUPPORTED_DISCOUNT_POLICY");
  const days = actual365FixedDays(policy.originDate, time.at);
  if (days === null || days < 0) return unknown("UNSUPPORTED_DISCOUNT_TIME");
  if (days > DISCOUNT_SUPPORT_V1.maxDatedDays) return unknown("DISCOUNT_SUPPORT_LIMIT");
  const years = Math.floor(days / 365), remainder = days % 365;
  const integer = exactPower(inverse, years);
  if (remainder === 0) return { status: "calculated", interval: { lower: integer, upper: integer } };
  const iterations = options.maxRootIterations ?? DISCOUNT_SUPPORT_V1.maxRootIterations;
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations > DISCOUNT_SUPPORT_V1.maxRootIterations)
    return unknown("DISCOUNT_SUPPORT_LIMIT");
  const fraction = rootInterval(exactPower(inverse, remainder), 365, iterations);
  if (fraction === null) return unknown("DISCOUNT_PRECISION_FAILED");
  return {
    status: "calculated",
    interval: {
      lower: multiplyRational(integer, fraction.lower),
      upper: multiplyRational(integer, fraction.upper)
    }
  };
}

// src/domain/enterprise/labor-cost-reference.ts
function invalid(field) {
  throw new InvalidInputError(
    field,
    "임금 통계의 모집단·기간·시간 분모·부담 범위를 확인해야 합니다."
  );
}
function nonnegative(value, field) {
  const d = parseEnterpriseDecimal(value, field);
  if (d.isNegative()) invalid(field);
  return d;
}
function fixed(value) {
  assertEnterpriseText(value.id, "referenceId", 200);
  assertEnterpriseText(value.sourceRef, "sourceRef", 1e3);
  if (/^(latest|current|head)$/i.test(value.id.trim()) || !/^[a-f0-9]{64}$/.test(value.contentHash))
    invalid("reference");
}
function population(value) {
  for (const key of ["occupation", "industry", "companySize", "region"])
    assertEnterpriseText(value[key], key, 200);
}
var timeBasis = (value) => {
  if (!["paid", "worked", "productive"].includes(value)) invalid("timeBasis");
};
function validate(input) {
  const ref = input.reference;
  fixed(ref);
  fixed(input.selectionPolicy);
  assertEnterpriseText(input.selectionPolicy.reason, "selectionReason", 1e3);
  assertEnterpriseText(input.roleId, "roleId", 200);
  assertEnterprisePeriod(input.period);
  assertEnterprisePeriod(ref.sourcePeriod);
  population(input.population);
  population(ref.population);
  timeBasis(input.timeBasis);
  timeBasis(ref.timeBasis);
  if (!isCurrencyCode(ref.currency) || !["month", "hour"].includes(ref.unit) || !["included", "excluded", "unknown"].includes(ref.employerBurden) || typeof input.syntheticDependency !== "boolean" || typeof ref.syntheticDependency !== "boolean")
    invalid("reference");
  if (input.minutes !== null) nonnegative(input.minutes, "minutes");
  if (!ref.payComponents.length || new Set(ref.payComponents).size !== ref.payComponents.length)
    invalid("payComponents");
  ref.payComponents.forEach((value) => assertEnterpriseText(value, "payComponent", 200));
  for (const key of ["low", "base", "high"])
    if (ref.values[key] !== null) nonnegative(ref.values[key], key);
  if (ref.values.low === null !== (ref.values.high === null) || ref.values.low !== null && ref.rangeBasis === null)
    invalid("rangeBasis");
  if (ref.rangeBasis) {
    if (!["published_interval", "scenario"].includes(ref.rangeBasis.kind)) invalid("rangeBasis");
    assertEnterpriseText(ref.rangeBasis.sourceRef, "rangeSource", 1e3);
    assertEnterpriseText(ref.rangeBasis.policyRevisionId, "rangePolicy", 200);
  }
  const ordered = [ref.values.low, ref.values.base, ref.values.high].filter((v) => v !== null).map((v) => nonnegative(v, "wage"));
  if (ordered.some((v, index) => index > 0 && v.compare(ordered[index - 1]) < 0))
    invalid("rangeOrder");
  if (ref.unit === "hour" && ref.monthlyHours !== null) invalid("hourlyReferenceDenominator");
  if (ref.monthlyHours) {
    const hours = ref.monthlyHours;
    timeBasis(hours.timeBasis);
    assertEnterprisePeriod(hours.sourcePeriod);
    assertEnterpriseText(hours.sourceRef, "hoursSource", 1e3);
    if (hours.value !== null) nonnegative(hours.value, "monthlyHours");
  }
  if (input.burdenPolicy) {
    fixed(input.burdenPolicy);
    if (input.burdenPolicy.rate !== null && nonnegative(input.burdenPolicy.rate, "burdenRate").compare(Decimal.ONE) > 0)
      invalid("burdenRate");
  }
  if (input.timeConversion) {
    const conversion = input.timeConversion;
    fixed(conversion);
    timeBasis(conversion.from);
    timeBasis(conversion.to);
    const share = nonnegative(conversion.targetShareOfSource, "targetShareOfSource");
    const bases = ["paid", "worked", "productive"];
    if (!share.isPositive() || share.compare(Decimal.ONE) > 0 || bases.indexOf(conversion.to) <= bases.indexOf(conversion.from))
      invalid("timeConversion");
  }
}
function calculateLaborCostReference(input) {
  validate(input);
  const ref = input.reference, missing = (reason2, partial) => unknownCost(reason2, [reason2], partial);
  const warnings = ["PUBLIC_WAGE_ESTIMATE_NOT_PAYROLL", "REFERENCE_PERIOD_ASSUMPTION"];
  const differences = ["occupation", "industry", "companySize", "region"].filter(
    (key) => input.population[key] !== ref.population[key]
  );
  let reason = differences.length ? "LABOR_POPULATION_MISMATCH" : null;
  let denominator = Decimal.ONE;
  if (ref.unit === "month") {
    const hours = ref.monthlyHours;
    if (!hours || hours.value === null || !nonnegative(hours.value, "hours").isPositive())
      reason ??= "LABOR_DENOMINATOR_UNCONFIRMED";
    else if (hours.timeBasis !== ref.timeBasis || !sameEnterprisePeriod(hours.sourcePeriod, ref.sourcePeriod))
      reason ??= "LABOR_DENOMINATOR_SCOPE_MISMATCH";
    else denominator = nonnegative(hours.value, "hours");
  }
  let timeShare = Decimal.ONE;
  if (ref.timeBasis !== input.timeBasis) {
    if (!input.timeConversion || input.timeConversion.from !== ref.timeBasis || input.timeConversion.to !== input.timeBasis)
      reason ??= "LABOR_TIME_BASIS_MISMATCH";
    else {
      timeShare = nonnegative(input.timeConversion.targetShareOfSource, "timeShare");
      warnings.push("TIME_BASIS_ASSUMPTION");
    }
  } else if (input.timeConversion !== null) invalid("redundantTimeConversion");
  const requested = input.burdenPolicy?.rate ?? null;
  const applied = ref.employerBurden === "included" ? "0" : ref.employerBurden === "excluded" ? requested : null;
  if (ref.employerBurden === "included" && requested !== null)
    warnings.push("EMPLOYER_BURDEN_ALREADY_INCLUDED");
  const money2 = (value) => Money.of(roundRational12(value), ref.currency);
  const quantities = {
    hourly: rational(1n),
    cost: input.minutes === null ? null : multiplyRational(decimalRational(input.minutes), rational(1n, 60n))
  };
  const values = (quantity) => Object.fromEntries(
    ["low", "base", "high"].map((key) => {
      if (reason) return [key, missing(reason)];
      if (quantity === null) return [key, missing("LABOR_MINUTES_UNCONFIRMED")];
      const amount = ref.values[key];
      if (amount === null)
        return [key, missing(key === "base" ? "WAGE_UNCONFIRMED" : "LABOR_RANGE_UNCONFIRMED")];
      const divisor = multiplyRational(decimalRational(denominator), decimalRational(timeShare));
      const gross = multiplyRational(
        multiplyRational(
          decimalRational(amount),
          rational(divisor.denominator, divisor.numerator)
        ),
        quantity
      );
      if (applied === null) return [key, missing("EMPLOYER_BURDEN_UNCONFIRMED", money2(gross))];
      const loaded = multiplyRational(gross, addRational(rational(1n), decimalRational(applied)));
      const value = money2(loaded);
      return [
        key,
        loaded.numerator !== 0n && value.amount.isZero() ? missing("LABOR_PRECISION_UNSUPPORTED") : calculatedCost(value)
      ];
    })
  );
  return {
    engineVersion: "labor-cost-reference/1",
    roleId: input.roleId,
    referenceId: ref.id,
    referenceHash: ref.contentHash,
    referencePeriod: { ...ref.sourcePeriod },
    period: { ...input.period },
    hourly: values(quantities.hourly),
    cost: values(quantities.cost),
    appliedBurdenRate: applied,
    rangeMeaning: ref.rangeBasis?.kind ?? null,
    scopeDifferences: differences,
    warnings,
    syntheticDependency: input.syntheticDependency || ref.syntheticDependency,
    claims: {
      actualSalary: false,
      cashSavings: false,
      realizedRoi: false
    }
  };
}

// src/domain/enterprise/decision-analysis-labor-cost.ts
function decisionAnalysisLaborCost(basis, period, minutes, syntheticDependency) {
  const cost3 = calculateLaborCostReference({
    roleId: basis.selection.roleId,
    period,
    minutes,
    timeBasis: basis.selection.timeBasis,
    population: basis.selection.population,
    syntheticDependency,
    reference: basis.reference,
    selectionPolicy: {
      id: `public-labor-model:${basis.selection.alternativeRevisionId}`,
      contentHash: basis.pinHash,
      sourceRef: basis.reference.sourceRef,
      reason: basis.selection.reason
    },
    burdenPolicy: null,
    timeConversion: null
  }).cost.base;
  return cost3.status === "unknown" && cost3.reasonCode === "EMPLOYER_BURDEN_UNCONFIRMED" ? unknownCost(cost3.reasonCode, ["employerBurden"], cost3.knownPartial) : cost3;
}

// src/domain/enterprise/operating-time.ts
function calculateAssistedOperatingTime(input) {
  assertEnterpriseScope(input.scope);
  assertEnterpriseQuantity(input.demand);
  if (input.demand.unit !== "item" && input.demand.unit !== "request")
    throw new InvalidInputError("demand.unit", "고유 업무량은 건 또는 요청 단위여야 한다.");
  assertRetryPolicy(input.retryPolicy);
  assertAppliedEffectsOnce(input.appliedEffectRefs);
  const inquiries = nonnegativeOperatingDecimal(input.demand.value, "demand.value");
  const fraction = operatingFraction(input.acceptedFraction, "acceptedFraction");
  const retryFraction = operatingFraction(input.retryPolicy.retryFraction, "retryFraction");
  let retryMultiplier = Decimal.ONE;
  let attemptFraction = Decimal.ONE;
  for (let attempt = 0; attempt < input.retryPolicy.maxAdditionalAttempts; attempt++) {
    attemptFraction = attemptFraction.times(retryFraction);
    retryMultiplier = retryMultiplier.plus(attemptFraction);
  }
  const calls = inquiries.times(retryMultiplier);
  const acceptedItems = inquiries.times(fraction);
  const fallbackItems = inquiries.minus(acceptedItems);
  const baselineMinutes = inquiries.times(
    nonnegativeOperatingDecimal(input.baselineMinutesPerItem, "baselineMinutesPerItem")
  );
  const reviewMinutes = inquiries.times(
    nonnegativeOperatingDecimal(input.reviewMinutesPerItem, "reviewMinutesPerItem")
  );
  const acceptedAdjustmentMinutes = acceptedItems.times(
    nonnegativeOperatingDecimal(
      input.acceptedAdjustmentMinutesPerItem,
      "acceptedAdjustmentMinutesPerItem"
    )
  );
  const fallbackMinutes = fallbackItems.times(
    nonnegativeOperatingDecimal(input.fallbackMinutesPerItem, "fallbackMinutesPerItem")
  );
  const operationsMinutes = nonnegativeOperatingDecimal(
    input.operationsMinutes,
    "operationsMinutes"
  );
  const alternativeMinutes = reviewMinutes.plus(acceptedAdjustmentMinutes).plus(fallbackMinutes).plus(operationsMinutes);
  return {
    inquiries,
    calls,
    inputTokens: calls.times(
      nonnegativeOperatingDecimal(input.inputTokensPerCall, "inputTokensPerCall")
    ),
    outputTokens: calls.times(
      nonnegativeOperatingDecimal(input.outputTokensPerCall, "outputTokensPerCall")
    ),
    acceptedItems,
    fallbackItems,
    baselineMinutes,
    reviewMinutes,
    acceptedAdjustmentMinutes,
    fallbackMinutes,
    operationsMinutes,
    alternativeMinutes,
    netMinutes: baselineMinutes.minus(alternativeMinutes)
  };
}

// src/domain/enterprise/decision-labor-phase.ts
var DECISION_LABOR_PHASES = [
  "review",
  "accepted_adjustment",
  "fallback",
  "operations"
];

// src/domain/enterprise/decision-role-labor.ts
function calculateDecisionRoleLabor(input) {
  if (!sameEnterprisePeriod(input.period, input.assisted.demand.period))
    throw new InvalidInputError("period", "역할별 공수는 같은 고정 운영 기간을 사용해야 합니다.");
  const alternativeId = input.roles[0]?.basis.selection.alternativeRevisionId;
  if (input.roles.some((role) => role.basis.selection.alternativeRevisionId !== alternativeId))
    throw new InvalidInputError(
      "alternativeRevisionId",
      "다른 대안의 역할 임금을 한 대안 비용으로 합산할 수 없습니다."
    );
  const time = calculateAssistedOperatingTime(input.assisted);
  const minutes = {
    review: time.reviewMinutes,
    accepted_adjustment: time.acceptedAdjustmentMinutes,
    fallback: time.fallbackMinutes,
    operations: time.operationsMinutes
  };
  const usedPhases = /* @__PURE__ */ new Set(), usedRoles = /* @__PURE__ */ new Set();
  const rows = input.roles.map(({ basis, phases }) => {
    const roleId = basis.selection.roleId;
    if (!input.declaredRoles.includes(roleId) || usedRoles.has(roleId) || !phases.length)
      throw new InvalidInputError(
        "roleId",
        "선언된 역할에 한 임금 근거와 명시 공수 구성이 필요합니다."
      );
    usedRoles.add(roleId);
    let total2 = Decimal.ZERO;
    for (const phase of phases) {
      if (!DECISION_LABOR_PHASES.includes(phase) || usedPhases.has(phase))
        throw new InvalidInputError("phase", "동일 공수 구성은 한 역할에만 귀속할 수 있습니다.");
      usedPhases.add(phase);
      total2 = total2.plus(minutes[phase]);
    }
    const cost3 = decisionAnalysisLaborCost(
      basis,
      input.period,
      total2.toString(),
      input.syntheticDependency
    );
    return { roleId, phases, minutes: total2.toString(), cost: cost3 };
  });
  const unassignedPhases = DECISION_LABOR_PHASES.filter(
    (phase) => !usedPhases.has(phase) && !minutes[phase].isZero()
  );
  const subtotal = sumCosts(rows.map((row) => row.cost));
  let total = subtotal;
  if (unassignedPhases.length) {
    const partial = subtotal.status === "calculated" ? subtotal.value : subtotal.status === "unknown" ? subtotal.knownPartial : void 0;
    total = unknownCost(
      "LABOR_ROLE_PHASE_UNCONFIRMED",
      [
        ...subtotal.status === "unknown" ? subtotal.missingFields : [],
        ...unassignedPhases.map((phase) => `rolePhase.${phase}`)
      ],
      partial
    );
  }
  return { rows, total, totalMinutes: time.alternativeMinutes.toString(), unassignedPhases };
}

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

// src/application/platform/platform-errors.ts
function fieldErrorsFromIssues(issues) {
  return Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
}
var PlatformError = class extends Error {
  code;
  publicMessage;
  fieldErrors;
  details;
  status;
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = "PlatformError";
    this.code = code;
    this.publicMessage = message ?? null;
    this.fieldErrors = fieldErrorsFromIssues(options.fieldErrors ?? []);
    this.details = options.details === void 0 ? null : Object.freeze({ ...options.details });
    this.status = options.status ?? null;
  }
};

// src/domain/enterprise/decision-estimation-policy.ts
function invalid2(field) {
  throw new InvalidInputError(
    field,
    "추정의 고정 근거·적용 범위·시나리오 조합과 확인 항목을 점검해야 합니다."
  );
}
var order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function ids(values, field) {
  if (new Set(values).size !== values.length) invalid2(field);
  values.forEach((v) => assertEnterpriseText(v, field, 200));
}
function fixed2(id, hash) {
  assertEnterpriseText(id, "referenceId", 200);
  if (/^(latest|current|head)$/i.test(id.trim()) || !/^[a-f0-9]{64}$/.test(hash))
    invalid2("fixedReference");
}
function nonnegative2(value, field) {
  const d = parseEnterpriseDecimal(value, field);
  if (d.isNegative()) invalid2(field);
  return d;
}
function prepareDecisionEstimation(input) {
  const policy = structuredClone(input);
  assertEnterpriseScope(policy);
  assertEnterprisePeriod(policy.period);
  fixed2(policy.id, policy.contentHash);
  if (!isCurrencyCode(policy.currency) || !["direct_only", "full_tca"].includes(policy.costScope) || typeof policy.syntheticDependency !== "boolean" || policy.alternativeIds.length < 2 || policy.alternativeIds.length > 100 || policy.parameters.length === 0 || policy.parameters.length > 32 || policy.scenarios.length === 0 || policy.scenarios.length > 100 || policy.checks.length > 200 || policy.couplingRules.length > 100)
    invalid2("supportLimit");
  ids(policy.alternativeIds, "alternativeId");
  ids(
    policy.parameters.map((v) => v.id),
    "parameterId"
  );
  ids(
    policy.scenarios.map((v) => v.id),
    "scenarioId"
  );
  ids(
    policy.checks.map((v) => v.id),
    "checkId"
  );
  ids(
    policy.couplingRules.map((v) => v.id),
    "couplingId"
  );
  if (!policy.alternativeIds.includes(policy.baselineAlternativeId))
    invalid2("baselineAlternativeId");
  const parameters = new Map(policy.parameters.map((v) => [v.id, v]));
  for (const parameter of policy.parameters) {
    for (const key of ["label", "unit", "reason"])
      assertEnterpriseText(parameter[key], key, 1e3);
    const entries = ["low", "base", "high"].map(
      (key) => parameter.values[key] === null ? null : parseEnterpriseDecimal(parameter.values[key], key)
    );
    const known = entries.filter((v) => v !== null);
    if (known.some((v, index) => index > 0 && v.compare(known[index - 1]) < 0))
      invalid2("rangeOrder");
    const min = parameter.validDomain.min === null ? null : parseEnterpriseDecimal(parameter.validDomain.min), max = parameter.validDomain.max === null ? null : parseEnterpriseDecimal(parameter.validDomain.max);
    if (min && max && min.compare(max) > 0 || known.some((v) => min && v.compare(min) < 0 || max && v.compare(max) > 0))
      invalid2("validDomain");
    const basis = parameter.basis;
    if (known.length && !basis) invalid2("rangeBasis");
    if (basis) {
      fixed2(basis.referenceId, basis.referenceHash);
      assertEnterpriseText(basis.sourceRef, "sourceRef", 1e3);
      if (!["scenario_range", "source_range", "statistical_interval"].includes(basis.kind))
        invalid2("rangeBasis");
      if (basis.kind === "statistical_interval") {
        const confidence = nonnegative2(basis.confidenceLevel ?? "0", "confidenceLevel");
        if (!Number.isSafeInteger(basis.sampleSize) || basis.sampleSize < 2 || !confidence.isPositive() || confidence.compare(Decimal.ONE) >= 0)
          invalid2("statisticalInterval");
        assertEnterpriseText(basis.method ?? "", "method", 1e3);
        assertEnterpriseText(basis.populationId ?? "", "populationId", 200);
      } else if (basis.sampleSize !== void 0 || basis.confidenceLevel !== void 0 || basis.method !== void 0 || basis.populationId !== void 0)
        invalid2("statisticalMetadata");
    }
  }
  for (const check of policy.checks) {
    for (const key of ["question", "ownerRole", "method"])
      assertEnterpriseText(check[key], key, 1e3);
    ids(check.parameterIds, "checkParameterId");
    if (check.parameterIds.some((id) => !parameters.has(id)) || typeof check.mandatory !== "boolean" || !["cost_input", "quality", "security", "capacity", "other"].includes(check.category) || !["satisfied", "violated", "unconfirmed", "not_applicable", "restricted"].includes(
      check.resolution
    ))
      invalid2("check");
    if (check.effort.days !== null) nonnegative2(check.effort.days, "days");
    if (check.effort.cost !== null) nonnegative2(check.effort.cost, "confirmationCost");
  }
  for (const group of policy.couplingRules) {
    ids(group.parameterIds, "couplingParameterId");
    if (group.parameterIds.length < 2 || group.parameterIds.some((id) => !parameters.has(id)) || !group.allowedTuples.length || group.allowedTuples.length > 100 || group.allowedTuples.some(
      (tuple) => tuple.length !== group.parameterIds.length || tuple.some((v) => !["low", "base", "high"].includes(v))
    ))
      invalid2("couplingRule");
  }
  const scenarios = policy.scenarios.map((scenario) => {
    if (Object.keys(scenario.selections).length !== parameters.size || Object.entries(scenario.selections).some(
      ([id, value]) => !parameters.has(id) || !["low", "base", "high"].includes(value)
    ))
      invalid2("scenarioSelections");
    for (const group of policy.couplingRules)
      if (!group.allowedTuples.some(
        (tuple) => group.parameterIds.every((id, index) => scenario.selections[id] === tuple[index])
      ))
        invalid2("incompatibleScenario");
    const values = Object.fromEntries(
      policy.parameters.toSorted((a, b) => order(a.id, b.id)).map((parameter) => {
        const value = parameter.values[scenario.selections[parameter.id]];
        return [parameter.id, value === null ? null : parseEnterpriseDecimal(value).toString()];
      })
    );
    const missingParameterIds = Object.keys(values).filter((id) => values[id] === null);
    return {
      id: scenario.id,
      state: missingParameterIds.length ? "unknown" : "ready",
      values,
      missingParameterIds
    };
  });
  return { policy, scenarios };
}

// src/domain/enterprise/sensitivity.ts
function evaluateOperatingSensitivity(scope, alternatives, scenarios, baselineId) {
  if (alternatives.length === 0 || scenarios.length === 0 || alternatives.length > 100 || scenarios.length > 100)
    throw new InvalidInputError(
      "sensitivity",
      "민감도에는 1~100개의 대안과 공통 시나리오가 필요하다."
    );
  const alternativeIds = /* @__PURE__ */ new Set();
  for (const alternative of alternatives) {
    assertOperatingIdentifier(alternative.id, "alternativeId");
    assertSameEnterpriseScope(scope, alternative.assumptions.scope);
    if (alternativeIds.has(alternative.id))
      throw new InvalidInputError("alternativeId", "대안 식별자가 중복됐다.");
    alternativeIds.add(alternative.id);
  }
  if (!alternativeIds.has(baselineId))
    throw new InvalidInputError("baselineId", "기준안이 대안 목록에 없다.");
  const scenarioIds = /* @__PURE__ */ new Set();
  const reportCurrency = scenarios[0].reportCurrency;
  const evaluated = scenarios.map((scenario) => {
    assertOperatingIdentifier(scenario.id, "scenarioId");
    if (scenarioIds.has(scenario.id))
      throw new InvalidInputError("scenarioId", "공통 시나리오 식별자가 중복됐다.");
    scenarioIds.add(scenario.id);
    const exchangeRate = nonnegativeOperatingDecimal(scenario.exchangeRate, "exchangeRate");
    if (exchangeRate.isZero() || !isCurrencyCode(scenario.reportCurrency) || !isCurrencyCode(scenario.sourceCurrency) || scenario.reportCurrency !== reportCurrency || scenario.sourceCurrency === scenario.reportCurrency && !exchangeRate.equals(Decimal.ONE))
      throw new InvalidInputError("exchangeRate", "환율과 보고 통화가 일관돼야 한다.");
    const rows = alternatives.map((alternative) => {
      assertSameEnterpriseQuantityBasis(scenario.demand, {
        ...alternative.assumptions.demand,
        value: scenario.demand.value
      });
      const operating = calculateAssistedOperatingTime({
        ...alternative.assumptions,
        demand: scenario.demand
      });
      const amounts = [
        alternative.inputPricePerMillion,
        alternative.outputPricePerMillion,
        alternative.humanPricePerMinute,
        alternative.additionalCost
      ];
      if (amounts.some((amount) => amount.currency !== scenario.sourceCurrency || amount.isNegative()))
        throw new InvalidInputError(
          "prices",
          "가격은 공통 시나리오의 원통화와 같고 0 이상이어야 한다."
        );
      const million = Decimal.fromInteger(1e6);
      const sourceCost = alternative.inputPricePerMillion.times(operating.inputTokens.dividedBy(million)).plus(alternative.outputPricePerMillion.times(operating.outputTokens.dividedBy(million))).plus(alternative.humanPricePerMinute.times(operating.alternativeMinutes)).plus(alternative.additionalCost);
      return {
        id: alternative.id,
        operating,
        cost: Money.of(sourceCost.amount.times(exchangeRate), reportCurrency)
      };
    });
    const baseline = rows.find((row) => row.id === baselineId);
    return {
      id: scenario.id,
      alternatives: rows.map((row) => ({
        ...row,
        differenceFromBaseline: row.cost.minus(baseline.cost)
      }))
    };
  });
  const differenceRanges = alternatives.filter((alternative) => alternative.id !== baselineId).map((alternative) => {
    const differences = evaluated.map(
      (scenario) => scenario.alternatives.find((row) => row.id === alternative.id).differenceFromBaseline
    );
    return {
      alternativeId: alternative.id,
      minimum: differences.reduce((left, right) => left.compare(right) <= 0 ? left : right),
      maximum: differences.reduce((left, right) => left.compare(right) >= 0 ? left : right)
    };
  });
  return {
    interpretation: "scenario_range",
    claimBasis: "conditional_cost",
    scenarios: evaluated,
    differenceRanges
  };
}

// src/domain/enterprise/contract-cash-schedule.ts
var MAX_ENTERPRISE_CASH_EVENTS = 1e4;
function assertCashEvents(scope, currency, events) {
  assertEnterpriseScope(scope);
  Money.zero(currency);
  if (events.length > MAX_ENTERPRISE_CASH_EVENTS)
    throw new InvalidInputError("events", "현금 사건은 10000개 이하여야 한다.");
  const ids2 = /* @__PURE__ */ new Set();
  for (const event of events) {
    assertSameEnterpriseScope(scope, event);
    if (!event.id || event.id.length > 200 || ids2.has(event.id))
      throw new InvalidInputError("event.id", "현금 사건 ID가 없거나 중복되었다.");
    ids2.add(event.id);
    assertEnterpriseTimestamp(event.at, "event.at");
    assertEnterpriseRevisionRef(event.originRevision);
    Money.zero(currency).plus(event.amount);
    if (!["payment", "refund", "sale", "operating_net"].includes(event.kind) || !["paid", "due"].includes(event.paymentStatus) || !["hypothesis", "confirmed"].includes(event.confidence)) {
      throw new InvalidInputError("event", "현금 사건의 종류·지급 상태·근거 수준을 확인해야 한다.");
    }
    if (event.kind === "payment" && event.amount.amount.isPositive() || (event.kind === "refund" || event.kind === "sale") && event.amount.isNegative())
      throw new InvalidInputError(
        "amount",
        "지급은 음수 유출이고 환급·매각은 양수 유입이어야 한다."
      );
    if (event.evidence.length === 0)
      throw new InvalidInputError("evidence", "현금 사건은 고정 근거가 필요하다.");
    for (const ref of event.evidence) assertEnterpriseEvidenceRef(ref, scope);
  }
}
function cashEventsInPeriod(scope, period, currency, events) {
  assertEnterprisePeriod(period);
  assertCashEvents(scope, currency, events);
  const start = Date.parse(period.start), end = Date.parse(period.end);
  return events.filter((event) => Date.parse(event.at) >= start && Date.parse(event.at) < end).toSorted(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

// src/domain/enterprise/investment-cash-flow.ts
function undiscountedPayback(flows, currency) {
  const dates = /* @__PURE__ */ new Map();
  for (const flow of flows) {
    const instant = Date.parse(flow.at), previous = dates.get(instant);
    dates.set(instant, {
      at: new Date(instant).toISOString(),
      total: (previous?.total ?? Money.zero(currency)).plus(flow.amount)
    });
  }
  let total = Money.zero(currency), at = null, hadDeficit = false;
  for (const [, group] of [...dates.entries()].toSorted((a, b) => a[0] - b[0])) {
    total = total.plus(group.total);
    if (total.isNegative()) hadDeficit = true;
    if (hadDeficit && !total.isNegative() && at === null) at = group.at;
  }
  return { total, at };
}
function npvOf(input, flows) {
  const missing = (code, fields = ["policy"]) => unknownCost(code, fields);
  if (flows.length === 0) {
    const policyCheck = discountInterval(input.policy, {
      periodIndex: 0,
      at: input.policy.kind === "dated_effective_annual" ? `${input.policy.originDate}T00:00:00Z` : input.reviewPeriod.start
    });
    return policyCheck.status === "unknown" ? missing(policyCheck.reasonCode) : calculatedCost(Money.zero(input.currency));
  }
  const limit = Decimal.parse(DISCOUNT_SUPPORT_V1.maxAbsoluteAmount);
  const maxDates = /* @__PURE__ */ new Set();
  let lower = rational(0n), upper = rational(0n);
  const groups = /* @__PURE__ */ new Map();
  for (const flow of flows) {
    if (flow.amount.amount.compare(limit) > 0 || flow.amount.amount.compare(limit.times(Decimal.fromInteger(-1))) < 0)
      return missing("DISCOUNT_SUPPORT_LIMIT", ["flows.amount"]);
    const days = input.policy.kind === "dated_effective_annual" ? actual365FixedDays(input.policy.originDate, flow.at) : null;
    if (days !== null) maxDates.add(days);
    if (maxDates.size > DISCOUNT_SUPPORT_V1.maxDistinctDatedDays)
      return missing("DISCOUNT_SUPPORT_LIMIT", ["flows.at"]);
    const key = input.policy.kind === "periodic_discrete" ? `period:${flow.periodIndex}` : `day:${days}:${days === null ? flow.at : ""}`;
    const previous = groups.get(key);
    groups.set(key, {
      flow,
      amount: (previous?.amount ?? Money.zero(input.currency)).plus(flow.amount)
    });
  }
  for (const { flow, amount: groupAmount } of groups.values()) {
    const factor = discountInterval(input.policy, flow);
    if (factor.status === "unknown") return missing(factor.reasonCode);
    const amount = decimalRational(groupAmount.amount);
    const bounds = groupAmount.isNegative() ? { lower: factor.interval.upper, upper: factor.interval.lower } : factor.interval;
    lower = addRational(lower, multiplyRational(amount, bounds.lower));
    upper = addRational(upper, multiplyRational(amount, bounds.upper));
  }
  const roundedLower = roundRational12(lower), roundedUpper = roundRational12(upper);
  if (!roundedLower.equals(roundedUpper)) return missing("DISCOUNT_PRECISION_FAILED");
  return calculatedCost(Money.of(roundedLower, input.currency));
}
function evaluateInvestmentCashFlow(input) {
  assertEnterpriseRevisionRef(input.baselineRevision);
  if (!["nominal", "real"].includes(input.cashBasis) || input.cashBasis !== input.rateBasis)
    throw new InvalidInputError("rateBasis", "현금과 할인율의 명목·실질 기준이 같아야 한다.");
  if (typeof input.operatingCostsIncluded !== "boolean")
    throw new InvalidInputError(
      "operatingCostsIncluded",
      "순현금의 운영비 포함 여부를 선언해야 한다."
    );
  const selected = cashEventsInPeriod(
    input,
    input.reviewPeriod,
    input.currency,
    input.flows
  );
  const selectedIds = new Set(selected.map((flow) => flow.id));
  const nominal = undiscountedPayback(selected, input.currency);
  return {
    npv: input.operatingCostsIncluded ? npvOf(input, selected) : unknownCost("OPERATING_CASH_SCOPE_UNCONFIRMED", ["operatingCostsIncluded"]),
    cashTotal: nominal.total,
    cashBasis: input.cashBasis,
    paybackAt: nominal.at,
    flows: selected,
    excludedFlows: input.flows.filter((flow) => !selectedIds.has(flow.id))
  };
}

// src/domain/enterprise/resource-pool.ts
function assertResourcePoolRevision(pool) {
  assertEnterpriseRevision(pool);
  assertSameEnterpriseScope(pool, pool);
  assertEnterprisePeriod(pool.period);
  const basis = {
    value: "0",
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period
  };
  assertEnterpriseQuantity(basis);
  Money.zero(pool.currency);
  if (!pool.name.trim() || !["planned", "available", "retired"].includes(pool.lifecycle) || !["gpu", "api_commitment", "software", "support"].includes(pool.kind))
    throw new InvalidInputError("pool", "자원 이름·유형·가용 상태가 필요하다.");
  if (pool.capacity !== null) assertSameEnterpriseQuantityBasis(basis, pool.capacity);
  for (const line of pool.costLines) {
    assertEnterpriseUuid(line.id, "costLine.id");
    assertEnterpriseUuid(line.economicEventId, "economicEventId");
    assertEnterpriseProvenance(line.provenance);
    if (!line.sourceLineKey.trim() || !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) || !["included", "excluded", "unknown"].includes(line.inclusion) || line.inclusion === "excluded" && !line.exclusionReason?.trim())
      throw new InvalidInputError(
        "costLine",
        "공유 원천의 비용 기준·포함·제외 사유를 확인해야 한다."
      );
    if (line.includedInEconomicEventId !== null)
      assertEnterpriseUuid(line.includedInEconomicEventId, "includedInEconomicEventId");
    assertEnterpriseCostValue(line.cost, pool.currency);
    if (!sameEnterprisePeriod(pool.period, line.period))
      throw new InvalidInputError("cost.period", "원천 비용의 기간이 자원 기간과 다르다.");
  }
}
function summarizeResourceUsage(pool, usages) {
  assertResourcePoolRevision(pool);
  const basis = {
    value: "0",
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period
  };
  const totals = {
    demand: null,
    reservation: null,
    actual: null
  };
  const sourceIds = /* @__PURE__ */ new Set(), revisions = /* @__PURE__ */ new Set();
  for (const usage of usages) {
    assertEnterpriseRevision(usage);
    assertSameEnterpriseScope(pool, usage);
    assertEnterpriseUuid(usage.serviceRevisionId, "serviceRevisionId");
    assertEnterpriseUuid(usage.sourceUsageId, "sourceUsageId");
    if (usage.poolRevisionId.toLowerCase() !== pool.id.toLowerCase() || !["demand", "reservation", "actual"].includes(usage.kind))
      throw new InvalidInputError("usage", "같은 자원 개정의 수요·예약·실사용 구분이 필요하다.");
    assertSameEnterpriseQuantityBasis(basis, usage.quantity);
    const source = `${usage.kind}:${usage.sourceUsageId.toLowerCase()}`;
    if (sourceIds.has(source) || revisions.has(usage.id.toLowerCase()))
      throw new InvalidInputError("usage", "같은 원천 사용을 두 번 집계할 수 없다.");
    sourceIds.add(source);
    revisions.add(usage.id.toLowerCase());
    totals[usage.kind] = (totals[usage.kind] ?? Decimal.ZERO).plus(
      Decimal.parse(usage.quantity.value)
    );
  }
  const capacity = pool.capacity === null ? null : Decimal.parse(pool.capacity.value);
  return {
    ...totals,
    capacity,
    utilization: totals.actual === null || capacity === null || capacity.isZero() || pool.lifecycle !== "available" ? null : totals.actual.dividedBy(capacity),
    capacityStatus: pool.lifecycle !== "available" || capacity === null || totals.demand === null ? "unknown" : totals.demand.compare(capacity) > 0 ? "violated" : "feasible",
    technicalSloValidated: false
  };
}

// src/domain/enterprise/decision-sensitivity-economics.ts
var DECISION_SENSITIVITY_LIMITS = {
  maxAlternatives: 16,
  maxSegments: 32,
  maxEvaluations: 1024,
  maxSearchIterations: 96,
  maxCashEventsPerAlternative: 128
};
var DECISION_DEMAND_ENGINE_VERSION = "decision-demand-sensitivity/1";
var invalid3 = (field) => {
  throw new InvalidInputError(field, "고정 수요 구간·공통 비용 범위·계산 상한을 확인해야 합니다.");
};
function assertDecisionDemandModel(model) {
  assertSameEnterpriseScope(model, model);
  assertEnterpriseText(model.axisUnit, "axisUnit", 100);
  assertEnterpriseQuantity(model.template.demand);
  Money.zero(model.template.sourceCurrency);
  Money.zero(model.template.reportCurrency);
  const fx = parseEnterpriseDecimal(model.template.exchangeRate);
  if (!fx.isPositive() || model.template.sourceCurrency === model.template.reportCurrency && !fx.equals(Decimal.ONE))
    invalid3("exchangeRate");
  const multiplier = parseEnterpriseDecimal(model.demandMultiplier);
  if (!multiplier.isPositive() || typeof model.syntheticDependency !== "boolean" || model.segments.length < 1 || model.segments.length > DECISION_SENSITIVITY_LIMITS.maxSegments)
    invalid3("segments");
  const ids2 = /* @__PURE__ */ new Set(), expected = model.segments[0].alternatives.map((a) => a.id);
  if (expected.length < 2 || expected.length > DECISION_SENSITIVITY_LIMITS.maxAlternatives || new Set(expected).size !== expected.length)
    invalid3("alternatives");
  model.segments.forEach((segment, index) => {
    assertEnterpriseText(segment.id, "segmentId", 200);
    const min = parseEnterpriseDecimal(segment.min), max = parseEnterpriseDecimal(segment.max), previous = model.segments[index - 1];
    if (ids2.has(segment.id) || min.isNegative() || min.compare(max) >= 0 || typeof segment.includeMin !== "boolean" || typeof segment.includeMax !== "boolean" || !index && !segment.includeMin || index === model.segments.length - 1 && !segment.includeMax || previous && (!min.equals(Decimal.parse(previous.max)) || previous.includeMax === segment.includeMin) || segment.alternatives.length !== expected.length || segment.alternatives.some((a, i) => a.id !== expected[i]))
      invalid3("segmentBoundary");
    ids2.add(segment.id);
    for (const alternative of segment.alternatives) {
      assertEnterpriseText(alternative.id, "alternativeId", 200);
      if (alternative.laborBasis && alternative.roleLaborBases) invalid3("roleLaborBases");
      if (alternative.roleLaborBases) {
        if (!alternative.operating || !alternative.rolePhaseBinding) invalid3("rolePhaseBinding");
        for (const basis of alternative.roleLaborBases)
          if (basis.selection.alternativeRevisionId !== alternative.id || basis.reference.currency !== model.template.sourceCurrency || !basis.selection.phases?.length)
            invalid3("roleLaborBases");
        for (const basis of alternative.roleLaborBases) {
          const expected2 = alternative.rolePhaseBinding.phases.filter((item) => item.roleId === basis.selection.roleId).map((item) => item.phase);
          if (expected2.length !== basis.selection.phases.length || expected2.some((phase) => !basis.selection.phases.includes(phase)))
            invalid3("rolePhaseMapping");
        }
        calculateDecisionRoleLabor({
          period: model.template.demand.period,
          assisted: alternative.operating.assumptions,
          declaredRoles: alternative.rolePhaseBinding.phases.map((p) => p.roleId),
          roles: alternative.roleLaborBases.map((basis) => ({
            basis,
            phases: basis.selection.phases
          })),
          syntheticDependency: model.syntheticDependency
        });
      }
      if (alternative.laborBasis) {
        const basis = alternative.laborBasis;
        if (!alternative.operating || basis.selection.alternativeRevisionId !== alternative.id || basis.reference.currency !== model.template.sourceCurrency || basis.reference.employerBurden !== "excluded" || model.template.sourceCurrency !== model.template.reportCurrency)
          invalid3("laborBasis");
        decisionAnalysisLaborCost(
          basis,
          model.template.demand.period,
          "0",
          model.syntheticDependency
        );
      }
      if (alternative.operating) {
        assertSameEnterpriseScope(model, alternative.operating.assumptions.scope);
        if (alternative.operating.id !== alternative.id || !sameEnterprisePeriod(
          model.template.demand.period,
          alternative.operating.assumptions.demand.period
        ) || !alternative.operating.additionalCost.isZero())
          invalid3("operatingScope");
      }
      if (alternative.fixedCash) {
        if (alternative.fixedCash.flows.length > DECISION_SENSITIVITY_LIMITS.maxCashEventsPerAlternative)
          invalid3("cashSupportLimit");
        assertSameEnterpriseScope(model, alternative.fixedCash);
        if (!sameEnterprisePeriod(model.template.demand.period, alternative.fixedCash.reviewPeriod) || alternative.fixedCash.currency !== model.template.sourceCurrency || alternative.fixedCash.cashBasis !== "nominal")
          invalid3("cashScope");
        evaluateInvestmentCashFlow(alternative.fixedCash);
      }
      if (typeof alternative.capacity === "object") {
        assertSameEnterpriseScope(model, alternative.capacity.pool);
        assertSameEnterpriseScope(model, alternative.capacity.usage);
        assertResourcePoolRevision(alternative.capacity.pool);
        if (!sameEnterprisePeriod(model.template.demand.period, alternative.capacity.pool.period) || alternative.capacity.usage.kind !== "demand")
          invalid3("capacityScope");
      } else if (!["unknown", "not_applicable"].includes(alternative.capacity)) invalid3("capacity");
    }
  });
}
function decisionDemandSegment(model, value) {
  const q = parseEnterpriseDecimal(value);
  return model.segments.find(
    (s) => (q.compare(Decimal.parse(s.min)) > 0 || s.includeMin && q.equals(Decimal.parse(s.min))) && (q.compare(Decimal.parse(s.max)) < 0 || s.includeMax && q.equals(Decimal.parse(s.max)))
  );
}
function evaluateDecisionDemandPoint(model, segment, value, exchangeRate, baselineId) {
  const demand = {
    ...model.template.demand,
    value: parseEnterpriseDecimal(value).times(Decimal.parse(model.demandMultiplier)).toString()
  };
  return (segment?.alternatives ?? model.segments[0].alternatives).map((alternative) => {
    const capacity = typeof alternative.capacity === "object" ? summarizeResourceUsage(alternative.capacity.pool, [
      { ...alternative.capacity.usage, quantity: demand }
    ]).capacityStatus : alternative.capacity;
    let reason = !segment ? "SENSITIVITY_OUTSIDE_DOMAIN" : capacity === "violated" ? "CAPACITY_EXCEEDED" : capacity === "unknown" ? "CAPACITY_UNCONFIRMED" : !alternative.operating || !alternative.fixedCash ? "SENSITIVITY_INPUT_UNCONFIRMED" : null;
    const fixedExpense = alternative.fixedCash ? evaluateInvestmentCashFlow(alternative.fixedCash).cashTotal.times(Decimal.fromInteger(-1)) : null;
    if (fixedExpense?.isNegative()) reason ??= "SIGNED_FIXED_COST_UNSUPPORTED";
    let cost3 = reason !== null ? unknownCost(reason, [
      reason === "CAPACITY_EXCEEDED" || reason === "CAPACITY_UNCONFIRMED" ? "capacity" : "sensitivityInput"
    ]) : calculatedCost(
      evaluateOperatingSensitivity(
        model,
        [{ ...alternative.operating, additionalCost: fixedExpense }],
        [{ ...model.template, id: "point", demand, exchangeRate }],
        alternative.id
      ).scenarios[0].alternatives[0].cost
    );
    if (reason === null && (alternative.laborBasis || alternative.roleLaborBases)) {
      const evaluated = evaluateOperatingSensitivity(
        model,
        [
          {
            ...alternative.operating,
            humanPricePerMinute: Money.zero(model.template.sourceCurrency),
            additionalCost: fixedExpense
          }
        ],
        [{ ...model.template, id: "labor-point", demand, exchangeRate }],
        alternative.id
      ).scenarios[0].alternatives[0];
      const labor = alternative.roleLaborBases ? calculateDecisionRoleLabor({
        period: demand.period,
        assisted: { ...alternative.operating.assumptions, demand },
        declaredRoles: alternative.rolePhaseBinding.phases.map((p) => p.roleId),
        roles: alternative.roleLaborBases.map((basis) => ({
          basis,
          phases: basis.selection.phases
        })),
        syntheticDependency: model.syntheticDependency
      }).total : decisionAnalysisLaborCost(
        alternative.laborBasis,
        demand.period,
        evaluated.operating.alternativeMinutes.toString(),
        model.syntheticDependency
      );
      cost3 = sumCosts([calculatedCost(evaluated.cost), labor]);
      if (cost3.status !== "calculated")
        reason = cost3.status === "unknown" ? cost3.reasonCode : "LABOR_ROLE_PHASE_UNCONFIRMED";
    }
    return {
      id: alternative.id,
      cost: cost3,
      costScope: "direct_only",
      costComparison: reason === null ? "comparable" : "unknown",
      capacity,
      baseline: alternative.id === baselineId
    };
  });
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

// src/domain/tca/decision-model-cost-source.ts
var DECISION_MODEL_COST_POLICY = "decision-model-costs/1";
var DECISION_MODEL_ROLE_LABOR_COST_POLICY = "decision-model-costs/3";
var DECISION_MODEL_LABOR_COST_POLICY = "decision-model-costs/2";
var DECISION_MODEL_COST_ROW_KINDS = [
  "input_tokens",
  "output_tokens",
  "personnel",
  "fixed_cost"
];
function assertDecisionModelCostSource(source, scope) {
  const fail3 = (field) => {
    throw new InvalidInputError(field, "고정 운영 모델의 직접비 추정 원천을 확인해야 합니다.");
  };
  for (const id of [
    source.model.id,
    source.sourceEvaluation.id,
    source.case.id,
    source.case.revisionId,
    source.alternativeRevisionId
  ])
    assertEnterpriseUuid(id);
  for (const hash of [
    source.model.hash,
    source.model.sourceManifestHash,
    source.sourceEvaluation.fingerprint,
    source.analysisEngineArtifactHash,
    source.projectionHash
  ])
    if (!/^[a-f0-9]{64}$/.test(hash)) fail3("sourceDecisionModel.hash");
  if (source.format !== "ai-cost-dashboard/decision-model-cost-source" || !(source.version === 1 && source.projectionPolicyVersion === DECISION_MODEL_COST_POLICY || source.version === 2 && source.projectionPolicyVersion === DECISION_MODEL_LABOR_COST_POLICY || source.version === 3 && source.projectionPolicyVersion === DECISION_MODEL_ROLE_LABOR_COST_POLICY) || source.costScope !== "direct_only" || source.recognitionBasis !== "period_cost" || source.purpose !== "conditional_operating_estimate" || !DECISION_MODEL_COST_ROW_KINDS.includes(source.rowKind))
    fail3("sourceDecisionModel");
  const demand = source.baseDemand, value = parseEnterpriseDecimal(demand.value), multiplier = parseEnterpriseDecimal(demand.multiplier), total = parseEnterpriseDecimal(demand.total);
  if (value.isNegative() || !multiplier.isPositive() || !value.times(multiplier).equals(total) || !["item", "request"].includes(demand.unit) || !demand.populationId.trim() || demand.populationId.length > 200)
    fail3("sourceDecisionModel.baseDemand");
  const classification = source.fixedCostClassification;
  if (source.rowKind === "fixed_cost" && classification === null)
    fail3("sourceDecisionModel.fixedCostClassification");
  if (classification) {
    if (!TCA_CATEGORIES.includes(classification.categoryId) || !classification.policyVersion.trim() || classification.policyVersion.length > 200 || !classification.reason.trim() || classification.reason.length > 2e3)
      fail3("sourceDecisionModel.fixedCostClassification");
    assertEnterpriseEvidenceRef(classification.evidence, scope);
  }
}

// src/domain/tca/charge-units.ts
var rounding = Object.freeze({ scale: 12, mode: "half_even" });
var CHARGE_UNIT_SUPPORT = Object.freeze({
  maxDecimalTextLength: MAX_DECIMAL_TEXT_LENGTH,
  maxFactorIntegerDigits: MAX_DECIMAL_TEXT_LENGTH,
  maxUnitTextLength: 200,
  rounding
});

// src/domain/tca/cost-line.ts
var TCA_LEGACY_COMPONENTS = {
  model_api: ["compute"],
  ai_seats: ["software"],
  compute: ["compute"],
  facility_energy: ["facility"],
  data_search: ["compute", "software"],
  platform: ["software"],
  personnel: ["personnel"],
  security_controls: ["software", "personnel"],
  model_development: ["compute", "personnel"],
  change_management: ["personnel", "software"],
  maintenance_support: ["maintenance"]
};
function knownLineAmount(value) {
  return value.status === "calculated" ? value.value : value.status === "unknown" ? value.knownPartial : void 0;
}

// src/application/enterprise/decision-analysis-engine-artifact.ts
var DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH = "e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83";

// src/application/enterprise/dtos/operating-records.ts
function operatingToJson(value) {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  if (value instanceof Decimal) return value.toString();
  if (value instanceof Money) return { amount: value.amount.toString(), currency: value.currency };
  if (Array.isArray(value)) return value.map(operatingToJson);
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).filter(([, item]) => item !== void 0).map(([key, item]) => [key, operatingToJson(item)])
    );
  throw new Error("지원하지 않는 운영 자료 형식입니다.");
}

// src/application/enterprise/project-decision-model-candidate-costs.ts
async function projectDecisionModelCandidateCosts(fixed3, selection, hasher) {
  if (selection.recognitionBasis !== "period_cost")
    throw new PlatformError("VALIDATION_REQUIRED", "MODEL_PERIOD_COST_ONLY");
  assertDecisionDemandModel(fixed3.model);
  const { policy } = prepareDecisionEstimation(fixed3.policy);
  assertSameEnterpriseScope(fixed3, fixed3.model);
  assertSameEnterpriseScope(fixed3, policy);
  const model = fixed3.model, demandParameter = policy.parameters.find((p) => p.id === "demand"), base = demandParameter?.values.base;
  if (!(fixed3.version === 1 && fixed3.modelPolicy === "decision-analysis-model/1" || fixed3.version === 2 && fixed3.modelPolicy === "decision-analysis-model/2" || fixed3.version === 3 && fixed3.modelPolicy === "decision-analysis-model/3") || policy.costScope !== "direct_only" || base === null || base === void 0 || model.template.sourceCurrency !== model.template.reportCurrency || model.template.exchangeRate !== "1" || policy.currency !== model.template.reportCurrency || !sameEnterprisePeriod(policy.period, model.template.demand.period) || demandParameter?.unit !== model.axisUnit || !["item", "request"].includes(model.template.demand.unit))
    throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
  const segment = decisionDemandSegment(model, base);
  if (!segment || fixed3.version === 1 && segment.alternatives.some((a) => a.laborBasis) || canonicalJson(segment.alternatives.map((a) => a.id)) !== canonicalJson(policy.alternativeIds))
    throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
  const selected = /* @__PURE__ */ new Map();
  for (const entry of selection.fixedCostClassifications) {
    const { alternativeRevisionId, ...classification } = entry;
    if (selected.has(alternativeRevisionId) || !policy.alternativeIds.includes(alternativeRevisionId))
      throw new PlatformError("VALIDATION_REQUIRED");
    const alternative = segment.alternatives.find((a) => a.id === alternativeRevisionId);
    if (!alternative?.fixedCash?.flows.some(
      (flow) => flow.evidence.some((ref) => canonicalJson(ref) === canonicalJson(classification.evidence))
    ))
      throw new PlatformError("VALIDATION_REQUIRED", "CLASSIFICATION_EVIDENCE_NOT_IN_MODEL");
    selected.set(alternativeRevisionId, classification);
  }
  const totalDemand = parseEnterpriseDecimal(base).times(parseEnterpriseDecimal(model.demandMultiplier)).toString();
  const baseDemand = {
    value: parseEnterpriseDecimal(base).toString(),
    multiplier: model.demandMultiplier,
    total: totalDemand,
    unit: model.template.demand.unit,
    populationId: model.template.demand.populationId
  };
  const currency = model.template.reportCurrency, period = policy.period;
  const common = {
    model: { id: fixed3.id, hash: fixed3.payloadHash, sourceManifestHash: fixed3.sourceManifestHash },
    sourceEvaluation: {
      id: fixed3.selection.evaluationRunId,
      fingerprint: fixed3.evaluationFingerprint
    },
    case: { id: fixed3.selection.caseId, revisionId: fixed3.selection.caseRevisionId },
    projectionPolicyVersion: fixed3.version === 3 ? DECISION_MODEL_ROLE_LABOR_COST_POLICY : fixed3.version === 2 ? DECISION_MODEL_LABOR_COST_POLICY : DECISION_MODEL_COST_POLICY,
    analysisEngineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    baseDemand,
    costScope: "direct_only",
    recognitionBasis: "period_cost",
    purpose: "conditional_operating_estimate"
  };
  const hash = (value) => hasher.sha256Hex(canonicalJson(operatingToJson(value)));
  const point = evaluateDecisionDemandPoint(model, segment, base, "1", policy.baselineAlternativeId);
  const alternatives = [];
  for (const alternative of segment.alternatives) {
    const oracle = point.find((p) => p.id === alternative.id).cost, classification = selected.get(alternative.id) ?? null;
    const source = {
      ...common,
      alternativeRevisionId: alternative.id,
      fixedCostClassification: classification
    };
    const laborPartial = (alternative.laborBasis || alternative.roleLaborBases) && oracle.status === "unknown" && ["EMPLOYER_BURDEN_UNCONFIRMED", "LABOR_ROLE_PHASE_UNCONFIRMED"].includes(oracle.reasonCode) && oracle.knownPartial !== void 0;
    if (oracle.status !== "calculated" && !laborPartial || !alternative.operating || !alternative.fixedCash) {
      const missing2 = oracle.status === "unknown" ? oracle.missingFields : ["modelCost"];
      const projectionHash2 = await hash({
        ...source,
        state: "unknown",
        oracleTotal: oracle,
        missingFields: missing2
      });
      alternatives.push({
        alternativeRevisionId: alternative.id,
        projectionHash: projectionHash2,
        status: "unknown",
        rows: [],
        total: oracle,
        oracleTotal: oracle,
        unclassifiedFixedCost: null,
        missingFields: missing2,
        eligibleForMaterialization: false
      });
      continue;
    }
    const fixedExpense = evaluateInvestmentCashFlow(alternative.fixedCash).cashTotal.times(
      Decimal.fromInteger(-1)
    );
    const evaluated = evaluateOperatingSensitivity(
      fixed3,
      [
        {
          ...alternative.operating,
          ...alternative.laborBasis || alternative.roleLaborBases ? { humanPricePerMinute: Money.zero(currency) } : {},
          additionalCost: fixedExpense
        }
      ],
      [
        {
          ...model.template,
          id: "fixed-model-base",
          demand: { ...model.template.demand, value: totalDemand }
        }
      ],
      alternative.id
    ).scenarios[0].alternatives[0];
    const roleLabor = alternative.roleLaborBases ? calculateDecisionRoleLabor({
      period,
      assisted: {
        ...alternative.operating.assumptions,
        demand: { ...model.template.demand, value: totalDemand }
      },
      declaredRoles: alternative.rolePhaseBinding.phases.map((item) => item.roleId),
      roles: alternative.roleLaborBases.map((basis) => ({
        basis,
        phases: basis.selection.phases
      })),
      syntheticDependency: model.syntheticDependency
    }) : null;
    const laborCost = roleLabor ? roleLabor.total : alternative.laborBasis ? decisionAnalysisLaborCost(
      alternative.laborBasis,
      period,
      evaluated.operating.alternativeMinutes.toString(),
      model.syntheticDependency
    ) : calculatedCost(
      alternative.operating.humanPricePerMinute.times(evaluated.operating.alternativeMinutes)
    );
    const laborAmount = knownLineAmount(laborCost);
    if (!laborAmount) throw new PlatformError("INTEGRITY_VIOLATION");
    const million = Decimal.fromInteger(1e6);
    const amounts = [
      {
        kind: "input_tokens",
        categoryId: "model_api",
        amount: alternative.operating.inputPricePerMillion.times(
          evaluated.operating.inputTokens.dividedBy(million)
        )
      },
      {
        kind: "output_tokens",
        categoryId: "model_api",
        amount: alternative.operating.outputPricePerMillion.times(
          evaluated.operating.outputTokens.dividedBy(million)
        )
      },
      {
        kind: "personnel",
        categoryId: "personnel",
        amount: laborAmount
      }
    ];
    const direct = amounts.reduce((sum, row) => sum.plus(row.amount), Money.zero(currency));
    const oracleAmount = knownLineAmount(oracle);
    if (!oracleAmount || !direct.plus(fixedExpense).equals(oracleAmount) || !alternative.laborBasis && !alternative.roleLaborBases && !evaluated.cost.equals(oracleAmount))
      throw new PlatformError("INTEGRITY_VIOLATION", "MODEL_COMPONENT_SUM_MISMATCH");
    const unclassifiedFixedCost = !fixedExpense.isZero() && classification === null ? fixedExpense : null;
    if (classification && !fixedExpense.isZero())
      amounts.push({
        kind: "fixed_cost",
        categoryId: classification.categoryId,
        amount: fixedExpense
      });
    const missing = [
      ...laborCost.status === "unknown" ? laborCost.missingFields : [],
      ...unclassifiedFixedCost === null ? [] : ["fixedCostClassification"]
    ];
    const total = alternative.laborBasis || alternative.roleLaborBases ? sumCosts([
      ...amounts.map(
        (row) => row.kind === "personnel" ? laborCost : calculatedCost(row.amount)
      ),
      ...unclassifiedFixedCost === null ? [] : [
        unknownCost("FIXED_COST_CLASSIFICATION_UNCONFIRMED", ["fixedCostClassification"])
      ]
    ]) : unclassifiedFixedCost === null ? calculatedCost(evaluated.cost) : unknownCost("FIXED_COST_CLASSIFICATION_UNCONFIRMED", missing, direct);
    const projectionHash = await hash({
      ...source,
      period,
      currency,
      amounts,
      ...roleLabor ? { roleLaborRows: roleLabor.rows } : {},
      total,
      oracleTotal: oracle,
      unclassifiedFixedCost,
      missingFields: missing
    });
    const rows = amounts.map((row) => {
      const sourceDecisionModel = {
        ...source,
        format: "ai-cost-dashboard/decision-model-cost-source",
        version: fixed3.version,
        projectionHash,
        rowKind: row.kind
      };
      assertDecisionModelCostSource(sourceDecisionModel, fixed3);
      return {
        schemaVersion: 4,
        sourceLineKey: `decision-model:${projectionHash}:${row.kind}`,
        categoryId: row.categoryId,
        legacyComponent: TCA_LEGACY_COMPONENTS[row.categoryId][0],
        tags: [`decision-model-cost/${fixed3.version}`, "direct_only", row.kind],
        origin: "engine_projection",
        provenance: {
          sourceKind: "user_assumption",
          syntheticDependency: fixed3.dataMode === "demo" || model.syntheticDependency
        },
        evidenceLevel: "assumed",
        chargeType: "charge",
        originalAmount: row.kind === "personnel" ? laborCost : calculatedCost(row.amount),
        fx: null,
        quantity: null,
        rate: null,
        rateUnitQuantity: null,
        servicePeriod: period,
        cashDate: null,
        recognitionPolicy: "as_reported",
        recurrence: row.kind === "fixed_cost" ? "one_time" : "metered",
        inclusion: "separate",
        includedInLineId: null,
        scope: { kind: "unallocated" },
        taxRecoverable: null,
        evidence: [],
        assumptions: [
          "고정 운영 모델의 기준 수요에 따른 조건부 직접비 추정입니다. 실제 청구·회피현금·실현 절감이 아닙니다.",
          ...alternative.laborBasis || alternative.roleLaborBases ? [
            "공개 임금 참조를 명시적으로 적용했습니다. 확인된 임금 부분만 포함하며 사용자 부담금과 실제 급여는 미확인입니다."
          ] : [],
          ...classification ? [classification.reason] : []
        ],
        sourceDecisionModel
      };
    });
    alternatives.push({
      alternativeRevisionId: alternative.id,
      projectionHash,
      ...roleLabor ? { roleLaborRows: roleLabor.rows } : {},
      status: missing.length ? "incomplete" : "projected",
      rows,
      total,
      oracleTotal: oracle,
      unclassifiedFixedCost,
      missingFields: missing,
      // 미분류 고정비는 미확인으로 남기고 확인된 행만 부분 원장에 저장합니다.
      eligibleForMaterialization: rows.length > 0
    });
  }
  const body = {
    organizationId: fixed3.organizationId,
    dataMode: fixed3.dataMode,
    format: "ai-cost-dashboard/decision-model-cost-projection",
    version: 1,
    policyVersion: common.projectionPolicyVersion,
    analysisEngineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    model: common.model,
    sourceEvaluation: common.sourceEvaluation,
    case: common.case,
    costScope: "direct_only",
    recognitionBasis: "period_cost",
    period,
    currency,
    baseDemand,
    selection: {
      recognitionBasis: "period_cost",
      fixedCostClassifications: selection.fixedCostClassifications.toSorted(
        (a, b) => policy.alternativeIds.indexOf(a.alternativeRevisionId) - policy.alternativeIds.indexOf(b.alternativeRevisionId)
      )
    },
    alternatives,
    claimEligibility: {
      fullTca: false,
      avoidedCash: false,
      realizedSavings: false
    }
  };
  return { ...body, projectionHash: await hash(body) };
}

// src/domain/enterprise/actuals-comparison.ts
function assertActualBasis(a) {
  assertEnterpriseScope(a);
  assertEnterpriseUuid(a.serviceId);
  assertEnterprisePeriod(a.period);
  assertEnterpriseMoney({ amount: "0", currency: a.currency, recognitionBasis: a.recognitionBasis });
  if (!a.scopeKey.trim()) throw new InvalidInputError("scopeKey", "명시적 비용 범위가 필요합니다.");
}

// src/domain/shared/input-guards.ts
function requireNonNegative(value, field) {
  if (value.isNegative()) {
    throw new InvalidInputError(field, `${field} 값은 0 이상이어야 한다: ${value}`);
  }
}
function requireBetween(value, minimum, maximum, field) {
  if (value.compare(minimum) < 0 || value.compare(maximum) > 0) {
    throw new InvalidInputError(
      field,
      `${field} 값은 ${minimum} 이상 ${maximum} 이하여야 한다: ${value}`
    );
  }
}

// src/domain/value-objects/vendor-price-key.ts
var DEFAULT_PRICE_MARKET = Object.freeze({
  vendorChannel: "direct",
  quantization: null,
  serviceTier: "standard",
  priceKind: "list"
});

// src/domain/value-objects/cost-boundary.ts
var COST_COMPONENTS = Object.freeze([
  "compute",
  "personnel",
  "software",
  "facility",
  "maintenance"
]);

// src/domain/value-objects/gpu-acquisition.ts
var GPU_PRICE_SOURCES = Object.freeze([
  "org_quote",
  "public_list",
  "reference_estimate"
]);

// src/domain/value-objects/gpu-hardware.ts
var GPU_VENDORS = Object.freeze(["nvidia", "amd"]);

// src/domain/value-objects/quality-tier.ts
var QUALITY_TIERS = Object.freeze(["basic", "balanced", "flagship"]);

// src/domain/entities/deployment-option.ts
var DATA_ENVIRONMENTS = Object.freeze(["provider_managed", "self_managed"]);
var API_CHANNELS = Object.freeze(["closed", "open"]);
var GPU_HOSTINGS = Object.freeze(["hyperscaler", "neocloud", "on_premise"]);
var RECURRING_COMPONENTS = Object.freeze([
  "personnel",
  "software",
  "facility",
  "maintenance"
]);
var RECURRING_COST_BASES = Object.freeze([
  "per_month",
  "per_year",
  "per_gpu_month"
]);
var THROUGHPUT_SOURCES = Object.freeze(["estimated", "measured"]);
var RENTAL_PRICING_CONDITIONS = Object.freeze([
  "on_demand",
  "reserved_1_month",
  "reserved_1_year",
  "reserved_3_year"
]);
var GPU_BILLING_UNITS = Object.freeze(["gpu_hour", "gpu_month"]);
var COMMITMENT_MONTHS = Object.freeze({
  on_demand: 0,
  reserved_1_month: 1,
  reserved_1_year: 12,
  reserved_3_year: 36
});
var SEAT_BILLINGS = Object.freeze(["monthly", "annual"]);
var SEAT_COMMITMENT_MONTHS = Object.freeze({
  monthly: 0,
  annual: 12
});
var READINESS_FIELDS = Object.freeze([
  "staffFte",
  "leadTimeWeeks",
  "commitmentMonths"
]);
function validateTokenPricing(pricing) {
  if (pricing.inputPerMillion !== void 0) {
    requireNonNegative(pricing.inputPerMillion, "inputPrice");
  }
  if (pricing.outputPerMillion !== void 0) {
    requireNonNegative(pricing.outputPerMillion, "outputPrice");
  }
  if (pricing.cache !== void 0) {
    requireNonNegative(pricing.cache.readPerMillion, "cacheReadPrice");
    requireNonNegative(pricing.cache.writePerMillion, "cacheWritePrice");
  }
  if (pricing.batch !== void 0) {
    if (pricing.batch.kind === "prices") {
      const { inputPerMillion, outputPerMillion, cache } = pricing.batch;
      if (inputPerMillion !== void 0) requireNonNegative(inputPerMillion, "batchInputPrice");
      if (outputPerMillion !== void 0) requireNonNegative(outputPerMillion, "batchOutputPrice");
      if (cache !== void 0) {
        requireNonNegative(cache.readPerMillion, "batchCacheReadPrice");
        requireNonNegative(cache.writePerMillion, "batchCacheWritePrice");
      }
    } else
      requireBetween(pricing.batch.discountRate, Decimal.ZERO, Decimal.ONE, "batchDiscountRate");
  }
}

// src/domain/value-objects/evidence.ts
var FORMULA_ID_PATTERN = /^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/;
var ASSUMPTION_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
function evidenceInput(name, value, unit, sourceRef) {
  const input = {
    name,
    value: value instanceof Decimal ? value.toString() : value,
    ...unit === void 0 ? {} : { unit },
    ...sourceRef === void 0 ? {} : { sourceRef }
  };
  return Object.freeze(input);
}
function createEvidence(formulaId, inputs, assumptions = []) {
  if (!FORMULA_ID_PATTERN.test(formulaId)) {
    throw new InvalidArgumentError(`산식 ID 형식이 아니다: '${formulaId}'`);
  }
  if (inputs.length === 0) {
    throw new InvalidArgumentError("계산 근거에는 입력값이 1개 이상 필요하다.");
  }
  const invalidAssumption = assumptions.find(({ code }) => !ASSUMPTION_CODE_PATTERN.test(code));
  if (invalidAssumption !== void 0) {
    throw new InvalidArgumentError(
      `가정 코드는 대문자 스네이크 표기여야 한다: '${invalidAssumption.code}'`
    );
  }
  const evidence = {
    formulaId,
    inputs: Object.freeze(inputs.map((input) => Object.freeze({ ...input }))),
    assumptions: Object.freeze(assumptions.map((assumption) => Object.freeze({ ...assumption })))
  };
  return Object.freeze(evidence);
}

// src/domain/value-objects/units.ts
var TOKENS_PER_MILLION = Decimal.fromInteger(1e6);
var HOURS_PER_MONTH = Decimal.fromInteger(730);
var MONTHS_PER_YEAR = Decimal.fromInteger(12);
var SECONDS_PER_HOUR = Decimal.fromInteger(3600);
var MAX_DAYS_PER_MONTH = Decimal.fromInteger(31);

// src/domain/services/formula-ids.ts
var FORMULA_IDS = Object.freeze({
  periodDemand: "demand.period_tokens",
  periodDemandByUsers: "demand.period_tokens_by_users",
  apiTokenCost: "api.token_cost",
  apiTokenCostDiscounted: "api.token_cost_discounted",
  apiTokenCostBatchPrices: "api.token_cost_batch_prices",
  apiPriceRevisionCost: "api.price_revision_cost",
  gpuSizing: "capacity.gpu_count",
  gpuSizingByResponseSpeed: "capacity.gpu_count_by_response_speed",
  gpuSizingByWorkloadCurve: "capacity.gpu_count_by_workload_curve",
  monthlyThroughput: "capacity.monthly_throughput",
  hardwareOperatingThroughput: "hardware.operating_point_throughput",
  hardwareCurveMetrics: "hardware.curve_metrics",
  gpuRent: "self_host.gpu_rent",
  gpuRentCommitment: "self_host.gpu_rent_commitment",
  gpuPurchase: "self_host.gpu_purchase",
  recurringCost: "recurring.component_cost",
  cumulativeTco: "tco.cumulative",
  sharedAllocation: "shared.token_share_allocation",
  sharedUserAllocation: "shared.user_share_allocation",
  soleWorkloadAllocation: "shared.sole_workload_allocation",
  soleSeatWorkloadAllocation: "shared.sole_workload_seat_allocation",
  equalWorkloadAllocation: "shared.equal_workload_allocation",
  equalSeatWorkloadAllocation: "shared.equal_workload_seat_allocation",
  seatSubscription: "seat.subscription_cost",
  costPerUser: "unit.cost_per_user",
  monthlyCostPerUser: "unit.monthly_cost_per_user",
  costPerRequest: "unit.cost_per_request",
  budgetVariance: "budget.variance",
  currencyConversion: "currency.conversion"
});
var ASSUMPTION_CODES = Object.freeze({
  hoursPerMonth: "HOURS_PER_MONTH",
  secondsPerHour: "SECONDS_PER_HOUR",
  monthsPerYear: "MONTHS_PER_YEAR",
  pricingCondition: "PRICING_CONDITION",
  rentalRenewal: "RENTAL_RENEWAL_POLICY",
  throughputSource: "THROUGHPUT_SOURCE",
  responseSpeed: "RESPONSE_SPEED",
  costBasis: "COST_BASIS",
  allocationBasis: "ALLOCATION_BASIS",
  seatBilling: "SEAT_BILLING",
  exchangeRateAsOf: "EXCHANGE_RATE_AS_OF",
  priceSource: "PRICE_SOURCE",
  interpolation: "INTERPOLATION",
  lengthMatch: "LENGTH_MATCH"
});

// src/domain/services/api-cost.ts
function calculateApiCost(volume, pricing, currency, billing) {
  validateTokenPricing(pricing);
  if (billing !== void 0) {
    validateBillingMix(billing);
    if (!isPlainBilling(billing)) {
      return calculateConditionedApiCost(volume, pricing, currency, billing);
    }
  }
  const priceUnit = `${currency}/1M tokens`;
  const result = {
    cost: sumCosts([
      tokenLineCost("inputPrice", volume.input, pricing.inputPerMillion, currency),
      tokenLineCost("outputPrice", volume.output, pricing.outputPerMillion, currency)
    ]),
    evidence: createEvidence(FORMULA_IDS.apiTokenCost, [
      evidenceInput("inputTokens", volume.input, "tokens"),
      evidenceInput("outputTokens", volume.output, "tokens"),
      evidenceInput("inputPrice", pricing.inputPerMillion ?? null, priceUnit, pricing.sourceRef),
      evidenceInput("outputPrice", pricing.outputPerMillion ?? null, priceUnit, pricing.sourceRef)
    ])
  };
  return Object.freeze(result);
}
function calculateConditionedApiCost(volume, pricing, currency, billing) {
  const { cacheReadShare, cacheWriteShare, batchShare } = billing;
  const { cache, batch } = pricing;
  const explicit = batch?.kind === "prices" ? batch : void 0;
  const priceUnit = `${currency}/1M tokens`;
  const result = {
    cost: discountedTokenCost(volume, pricing, currency, billing),
    evidence: createEvidence(
      explicit === void 0 ? FORMULA_IDS.apiTokenCostDiscounted : FORMULA_IDS.apiTokenCostBatchPrices,
      [
        evidenceInput("inputTokens", volume.input, "tokens"),
        evidenceInput("outputTokens", volume.output, "tokens"),
        evidenceInput("inputPrice", pricing.inputPerMillion ?? null, priceUnit, pricing.sourceRef),
        evidenceInput(
          "outputPrice",
          pricing.outputPerMillion ?? null,
          priceUnit,
          pricing.sourceRef
        ),
        evidenceInput("cacheReadShare", cacheReadShare, "ratio"),
        evidenceInput("cacheWriteShare", cacheWriteShare, "ratio"),
        evidenceInput("cacheReadPrice", cache?.readPerMillion ?? null, priceUnit, cache?.sourceRef),
        evidenceInput(
          "cacheWritePrice",
          cache?.writePerMillion ?? null,
          priceUnit,
          cache?.sourceRef
        ),
        evidenceInput("batchShare", batchShare, "ratio"),
        ...explicit === void 0 ? [
          evidenceInput(
            "batchDiscountRate",
            batch?.discountRate ?? null,
            "ratio",
            batch?.sourceRef
          )
        ] : [
          evidenceInput(
            "batchInputPrice",
            explicit.inputPerMillion ?? null,
            priceUnit,
            explicit.sourceRef
          ),
          evidenceInput(
            "batchOutputPrice",
            explicit.outputPerMillion ?? null,
            priceUnit,
            explicit.sourceRef
          ),
          evidenceInput(
            "batchCacheReadPrice",
            explicit.cache?.readPerMillion ?? null,
            priceUnit,
            explicit.cache?.sourceRef ?? explicit.sourceRef
          ),
          evidenceInput(
            "batchCacheWritePrice",
            explicit.cache?.writePerMillion ?? null,
            priceUnit,
            explicit.cache?.sourceRef ?? explicit.sourceRef
          )
        ]
      ]
    )
  };
  return Object.freeze(result);
}
function discountedTokenCost(volume, pricing, currency, billing) {
  const { cacheReadShare, cacheWriteShare, batchShare } = billing;
  const lines = (factor, selected = pricing, batchPrices = false) => [
    tokenLineCost(
      batchPrices ? "batchInputPrice" : "inputPrice",
      volume.input.times(Decimal.ONE.minus(cacheReadShare).minus(cacheWriteShare)).times(factor),
      selected.inputPerMillion,
      currency
    ),
    tokenLineCost(
      batchPrices ? "batchCacheReadPrice" : "cacheReadPrice",
      volume.input.times(cacheReadShare).times(factor),
      selected.cache?.readPerMillion,
      currency
    ),
    tokenLineCost(
      batchPrices ? "batchCacheWritePrice" : "cacheWritePrice",
      volume.input.times(cacheWriteShare).times(factor),
      selected.cache?.writePerMillion,
      currency
    ),
    tokenLineCost(
      batchPrices ? "batchOutputPrice" : "outputPrice",
      volume.output.times(factor),
      selected.outputPerMillion,
      currency
    )
  ];
  if (batchShare.isZero()) {
    return sumCosts(lines(Decimal.ONE));
  }
  if (pricing.batch === void 0) {
    return sumCosts([
      ...lines(Decimal.ONE.minus(batchShare)),
      unknownCost(REASON_CODES.missingPrice, ["batchDiscountRate"])
    ]);
  }
  if (pricing.batch.kind === "prices")
    return sumCosts([
      ...lines(Decimal.ONE.minus(batchShare)),
      ...lines(batchShare, pricing.batch, true)
    ]);
  return sumCosts(lines(Decimal.ONE.minus(batchShare.times(pricing.batch.discountRate))));
}
function validateBillingMix(billing) {
  requireBetween(billing.cacheReadShare, Decimal.ZERO, Decimal.ONE, "cacheReadShare");
  requireBetween(billing.cacheWriteShare, Decimal.ZERO, Decimal.ONE, "cacheWriteShare");
  requireBetween(billing.batchShare, Decimal.ZERO, Decimal.ONE, "batchShare");
  if (billing.cacheReadShare.plus(billing.cacheWriteShare).compare(Decimal.ONE) > 0) {
    throw new InvalidInputError(
      "cacheShares",
      `캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다: ${billing.cacheReadShare}, ${billing.cacheWriteShare}`
    );
  }
}
function isPlainBilling(billing) {
  return billing.cacheReadShare.isZero() && billing.cacheWriteShare.isZero() && billing.batchShare.isZero();
}
function tokenLineCost(priceField, tokens, pricePerMillion, currency) {
  if (tokens.isZero()) {
    return calculatedCost(Money.zero(currency));
  }
  if (pricePerMillion === void 0) {
    return unknownCost(REASON_CODES.missingPrice, [priceField]);
  }
  return calculatedCost(
    Money.of(tokens.times(pricePerMillion).dividedBy(TOKENS_PER_MILLION), currency)
  );
}

// src/domain/value-objects/token-volume.ts
function tokenVolume(input, output) {
  requireNonNegative(input, "inputTokens");
  requireNonNegative(output, "outputTokens");
  const volume = { input, output };
  return Object.freeze(volume);
}

// src/domain/enterprise/decision-cost-drivers.ts
var DECISION_COST_DRIVER_POLICY = "decision-cost-drivers/sequential-api/1";
var DECISION_COST_DRIVER_ORDER = ["throughput", "model_mix", "retry", "cache"];
var fail = (field, message) => {
  throw new InvalidInputError(field, message);
};
var nonnegative3 = (value) => {
  const number = parseEnterpriseDecimal(value);
  if (number.isNegative()) fail("quantity", "수량과 단가는 음수가 될 수 없습니다.");
  return number;
};
function assertDecisionCostGraphPins(values) {
  const keys = /* @__PURE__ */ new Set();
  for (const value of values) {
    const key = `${value.kind}:${value.id}`;
    if (![
      "decision_fact",
      "input_snapshot",
      "tca_evaluation",
      "public_reference",
      "reconciliation",
      "policy"
    ].includes(value.kind) || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.id) || !/^[a-f0-9]{64}$/.test(value.payloadHash) || keys.has(key))
      fail("pins", "고정 참조의 종류·ID·hash와 중복 여부를 확인해야 합니다.");
    keys.add(key);
  }
}
function validate2(group) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(group.key) || !["separate", "included_in_throughput"].includes(group.retryRepresentation) || !["separate", "included_in_model_mix"].includes(group.cacheRepresentation) || group.models.length === 0 || group.models.length > 100 || new Set(group.models.map((v) => v.key)).size !== group.models.length)
    fail("group", "모델 집단과 중복 없는 모델 구성이 필요합니다.");
  if (group.fixedCost !== null) parseEnterpriseDecimal(group.fixedCost);
  const modelKeys = group.models.map((v) => v.key).sort().join("|");
  for (const model of group.models) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(model.key))
      fail("model", "모델 키가 필요합니다.");
    for (const value of [
      model.inputTokensPerRequest,
      model.outputTokensPerRequest,
      model.inputPerMillion,
      model.outputPerMillion,
      model.cacheReadPerMillion
    ])
      if (value !== null) nonnegative3(value);
  }
  for (const state of [group.before, group.after]) {
    if (state.requests !== null) nonnegative3(state.requests);
    for (const values of [state.modelShares, state.retryRequests, state.cachedInputTokens]) {
      if (values === null) continue;
      if (Object.keys(values).sort().join("|") !== modelKeys)
        fail("models", "같은 모델 집단의 값을 명시해야 합니다.");
      Object.values(values).forEach(nonnegative3);
    }
    if (state.modelShares !== null && !Object.values(state.modelShares).reduce((a, v) => a.plus(nonnegative3(v)), Decimal.ZERO).equals(Decimal.ONE))
      fail("shares", "모델 구성 비율 합은 1이어야 합니다.");
  }
  for (const factor of DECISION_COST_DRIVER_ORDER)
    assertDecisionCostGraphPins(group.factorSources[factor]);
}
function cost(group, state, currency) {
  if (state.requests === null || state.modelShares === null || group.fixedCost === null || state.cachedInputTokens === null || group.retryRepresentation === "separate" && state.retryRequests === null)
    return null;
  let total = parseEnterpriseDecimal(group.fixedCost);
  for (const model of group.models) {
    const requests = nonnegative3(state.requests).times(nonnegative3(state.modelShares[model.key])).plus(
      group.retryRepresentation === "separate" ? nonnegative3(state.retryRequests[model.key]) : Decimal.ZERO
    );
    const input = requests.times(nonnegative3(model.inputTokensPerRequest)), output = requests.times(nonnegative3(model.outputTokensPerRequest)), cached = nonnegative3(state.cachedInputTokens[model.key]);
    if (cached.compare(input) > 0) return null;
    const pricing = {
      inputPerMillion: model.inputPerMillion === null ? void 0 : nonnegative3(model.inputPerMillion),
      outputPerMillion: model.outputPerMillion === null ? void 0 : nonnegative3(model.outputPerMillion),
      cache: model.cacheReadPerMillion === null ? void 0 : {
        readPerMillion: nonnegative3(model.cacheReadPerMillion),
        writePerMillion: Decimal.ZERO
      }
    };
    const calculations = [
      calculateApiCost(tokenVolume(input.minus(cached), output), pricing, currency),
      calculateApiCost(tokenVolume(cached, Decimal.ZERO), pricing, currency, {
        cacheReadShare: Decimal.ONE,
        cacheWriteShare: Decimal.ZERO,
        batchShare: Decimal.ZERO
      })
    ];
    for (const calculation of calculations) {
      if (calculation.cost.status !== "calculated") return null;
      total = total.plus(calculation.cost.value.amount);
    }
  }
  return total;
}
function decomposeDecisionCostDrivers(raw) {
  const input = structuredClone(raw);
  if (!isCurrencyCode(input.currency) || input.groups.length > 100 || new Set(input.groups.map((v) => v.key)).size !== input.groups.length)
    fail("input", "통화와 중복 없는 비용 집단이 필요합니다.");
  for (const total of [input.opening, input.closing]) {
    if (typeof total.complete !== "boolean") fail("complete", "총액의 완전 여부를 명시해야 합니다.");
    if (total.amount !== null) parseEnterpriseDecimal(total.amount);
    if (total.complete && total.amount === null)
      fail("total", "완전한 총액에는 확인된 금액이 필요합니다.");
  }
  input.groups.forEach(validate2);
  const states = input.groups.map((v) => structuredClone(v.before));
  const steps = DECISION_COST_DRIVER_ORDER.map((factor) => {
    const groups = input.groups.map((group, index) => {
      const previous = structuredClone(states[index]), sources = group.factorSources[factor];
      const included = factor === "retry" && group.retryRepresentation === "included_in_throughput" || factor === "cache" && group.cacheRepresentation === "included_in_model_mix";
      let reasonCode = included ? "ALREADY_INCLUDED" : sources.length === 0 ? "SOURCE_UNAVAILABLE" : null;
      if (reasonCode === null) {
        if (factor === "throughput") states[index].requests = group.after.requests;
        if (factor === "model_mix") {
          states[index].modelShares = group.after.modelShares;
          if (group.cacheRepresentation === "included_in_model_mix")
            states[index].cachedInputTokens = group.after.cachedInputTokens;
        }
        if (factor === "retry") states[index].retryRequests = group.after.retryRequests;
        if (factor === "cache") states[index].cachedInputTokens = group.after.cachedInputTokens;
      }
      const before = cost(group, previous, input.currency), after = cost(group, states[index], input.currency);
      if (reasonCode === null && (before === null || after === null))
        reasonCode = "COUNTERFACTUAL_INPUT_UNAVAILABLE";
      return {
        key: group.key,
        amount: reasonCode === null ? after.minus(before).toString() : null,
        reasonCode,
        beforeCost: before?.toString() ?? null,
        afterCost: after?.toString() ?? null,
        before: previous,
        after: structuredClone(states[index]),
        sources
      };
    });
    const known = groups.filter((v) => v.amount !== null), sum = known.reduce((a, v) => a.plus(parseEnterpriseDecimal(v.amount)), Decimal.ZERO);
    const missing = groups.some((v) => v.reasonCode !== null && v.reasonCode !== "ALREADY_INCLUDED");
    return {
      factor,
      amount: !missing && known.length ? sum.toString() : null,
      knownPartial: known.length ? sum.toString() : null,
      reasonCodes: [...new Set(groups.flatMap((v) => v.reasonCode ? [v.reasonCode] : []))],
      groups
    };
  });
  const opening = input.opening.complete ? input.opening.amount : null, closing = input.closing.complete ? input.closing.amount : null;
  const knownContribution = steps.reduce(
    (a, v) => v.knownPartial === null ? a : a.plus(parseEnterpriseDecimal(v.knownPartial)),
    Decimal.ZERO
  );
  const residual = opening === null || closing === null ? null : parseEnterpriseDecimal(closing).minus(parseEnterpriseDecimal(opening)).minus(knownContribution);
  return {
    policyVersion: DECISION_COST_DRIVER_POLICY,
    order: DECISION_COST_DRIVER_ORDER,
    currency: input.currency,
    opening,
    closing,
    openingKnownPartial: input.opening.complete ? null : input.opening.amount,
    closingKnownPartial: input.closing.complete ? null : input.closing.amount,
    steps,
    knownContribution: knownContribution.toString(),
    residual: residual?.toString() ?? null,
    reconstructedClosing: residual === null ? null : parseEnterpriseDecimal(opening).plus(knownContribution).plus(residual).toString(),
    residualMeaning: "unattributed",
    causalAttribution: false,
    comparisonAvailable: opening !== null && closing !== null
  };
}
function decisionCostTrend(raw) {
  if (raw.length > 366 || new Set(raw.map((v) => v.key)).size !== raw.length)
    fail("points", "기간 지점은 중복 없이 366개까지 허용합니다.");
  const points = structuredClone(raw);
  return points.map((point) => {
    assertActualBasis(point);
    assertEnterprisePeriod(point.coveredPeriod);
    assertDecisionCostGraphPins(point.pins);
    if (!point.key.trim() || typeof point.complete !== "boolean" || !["observed", "forecast", "budget"].includes(point.kind) || point.pins.length === 0 || point.complete && point.amount === null)
      fail("point", "기간 지점에는 상태와 고정 근거가 필요합니다.");
    if (point.amount !== null) parseEnterpriseDecimal(point.amount);
    if (point.kind === "observed" ? !["reported_cost", "invoiced_cost", "usage_estimate"].includes(point.representation) : point.representation !== point.kind)
      fail("representation", "청구·사용량 추정·전망·예산의 표시 기준을 구분해야 합니다.");
    if (point.period.timeZone !== point.coveredPeriod.timeZone || Date.parse(point.coveredPeriod.start) < Date.parse(point.period.start) || Date.parse(point.coveredPeriod.end) > Date.parse(point.period.end))
      fail("period", "관측·전망 구간은 고정 기간 안에 있어야 합니다.");
    if (point.kind === "observed") {
      if (point.dataThrough !== null) {
        assertEnterpriseTimestamp(point.dataThrough, "dataThrough");
        if (Date.parse(point.dataThrough) < Date.parse(point.coveredPeriod.end))
          fail("dataThrough", "도착 기준 이후의 기간을 관측으로 표시할 수 없습니다.");
      }
    } else if (point.dataThrough !== null)
      fail("dataThrough", "전망·예산에는 관측 도착시각을 붙이지 않습니다.");
    if (points.some(
      (other) => other.key !== point.key && (other.kind === point.kind || other.kind !== "budget" && point.kind !== "budget") && other.organizationId === point.organizationId && other.dataMode === point.dataMode && other.serviceId === point.serviceId && other.currency === point.currency && other.recognitionBasis === point.recognitionBasis && other.scopeKey === point.scopeKey && Date.parse(other.coveredPeriod.start) < Date.parse(point.coveredPeriod.end) && Date.parse(point.coveredPeriod.start) < Date.parse(other.coveredPeriod.end)
    ))
      fail("period", "같은 비용 범위의 기간을 중복 표시할 수 없습니다.");
    return {
      ...point,
      amount: point.complete ? point.amount : null,
      knownPartial: point.complete ? null : point.amount,
      partialPeriod: point.coveredPeriod.start !== point.period.start || point.coveredPeriod.end !== point.period.end
    };
  });
}

// src/application/enterprise/decision-cost-graphs.ts
var DECISION_COST_GRAPH_ENGINE = "decision-cost-graphs/1";
var basisMatches = (a, b) => a.organizationId === b.organizationId && a.dataMode === b.dataMode && a.serviceId === b.serviceId && a.currency === b.currency && a.recognitionBasis === b.recognitionBasis && a.scopeKey === b.scopeKey && a.period.timeZone === b.period.timeZone;
async function createDecisionCostGraphs(raw, hasher) {
  const input = structuredClone(raw);
  assertActualBasis(input.before);
  assertActualBasis(input.after);
  if (typeof input.syntheticDependency !== "boolean" || !["same_period", "sequential_periods"].includes(input.periodPolicy))
    throw new PlatformError("MALFORMED_REQUEST");
  const samePeriod = Date.parse(input.before.period.start) === Date.parse(input.after.period.start) && Date.parse(input.before.period.end) === Date.parse(input.after.period.end);
  const comparable = basisMatches(input.before, input.after) && input.waterfall.currency === input.before.currency && (input.periodPolicy === "same_period" ? samePeriod : Date.parse(input.before.period.end) <= Date.parse(input.after.period.start));
  if (input.trend.some((v) => !basisMatches(input.after, v)))
    throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
  const sourcePins = [
    ...input.openingPins,
    ...input.closingPins,
    ...input.trend.flatMap((v) => v.pins),
    ...input.waterfall.groups.flatMap((v) => Object.values(v.factorSources).flat())
  ];
  const unique = /* @__PURE__ */ new Map();
  for (const pin of sourcePins) {
    const key = `${pin.kind}:${pin.id}`;
    if (!/^[a-f0-9]{64}$/.test(pin.payloadHash) || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(pin.id) || unique.has(key) && unique.get(key).payloadHash !== pin.payloadHash)
      throw new PlatformError("INTEGRITY_VIOLATION");
    unique.set(key, pin);
  }
  assertDecisionCostGraphPins([...unique.values()]);
  if (input.waterfall.opening.amount !== null && input.openingPins.length === 0 || input.waterfall.closing.amount !== null && input.closingPins.length === 0 || sourcePins.some((v) => v.kind === "reconciliation") && !input.reconciliationPolicy?.trim())
    throw new PlatformError("INTEGRITY_VIOLATION");
  const trend = decisionCostTrend(input.trend);
  const computed = decomposeDecisionCostDrivers(input.waterfall);
  const waterfall = comparable ? computed : {
    ...computed,
    opening: null,
    closing: null,
    openingKnownPartial: input.waterfall.opening.amount,
    closingKnownPartial: input.waterfall.closing.amount,
    steps: [],
    knownContribution: null,
    residual: null,
    reconstructedClosing: null,
    comparisonAvailable: false
  };
  const inputManifest = {
    ...input,
    engineVersion: DECISION_COST_GRAPH_ENGINE,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    policyVersion: DECISION_COST_DRIVER_POLICY,
    formulaIds: [FORMULA_IDS.apiTokenCost, FORMULA_IDS.apiTokenCostDiscounted],
    pins: [...unique.values()].sort(
      (a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`)
    )
  };
  const result = {
    beforeBasis: input.before,
    afterBasis: input.after,
    trend,
    waterfall,
    comparisonRestriction: comparable ? null : "COMPARISON_SCOPE_MISMATCH",
    syntheticDependency: input.syntheticDependency,
    causalAttribution: false
  };
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)), resultHash = await hasher.sha256Hex(canonicalJson(result));
  return {
    format: "ai-cost-dashboard/decision-cost-graphs",
    version: 1,
    engineVersion: DECISION_COST_GRAPH_ENGINE,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    inputManifest,
    inputManifestHash,
    resultHash,
    fingerprint: await hasher.sha256Hex(canonicalJson({ inputManifestHash, resultHash })),
    result,
    accessValidation: "required_at_hydration_and_return",
    persisted: false
  };
}

// src/domain/enterprise/decision-sensitivity.ts
function fail2(field) {
  throw new InvalidInputError(
    field,
    "민감도의 유효 범위·탐색 정밀도·유한 계산 상한을 확인해야 합니다."
  );
}
function difference(point, a, b) {
  const left = point.alternatives.find((v) => v.id === a), right = point.alternatives.find((v) => v.id === b);
  return left.cost.status === "calculated" && right.cost.status === "calculated" ? right.cost.value.minus(left.cost.value).amount : null;
}
function calculateDecisionSensitivity(model, baselineId, exchangeRate, options) {
  assertDecisionDemandModel(model);
  const resolution = parseEnterpriseDecimal(options.searchResolution), limit = options.maxEvaluations ?? DECISION_SENSITIVITY_LIMITS.maxEvaluations;
  if (!resolution.isPositive() || !Number.isSafeInteger(limit) || limit < 1 || limit > DECISION_SENSITIVITY_LIMITS.maxEvaluations || options.points.length > limit || !model.segments[0].alternatives.some((a) => a.id === baselineId))
    fail2("supportLimit");
  const cache = /* @__PURE__ */ new Map();
  const evaluate = (segment, value, kind = "scenario") => {
    const key = `${segment?.id ?? "outside"}:${value.toString()}:${kind}`;
    let point = cache.get(key);
    if (!point) {
      if (cache.size >= limit) fail2("maxEvaluations");
      point = {
        value: value.toString(),
        segmentId: segment?.id ?? null,
        kind,
        alternatives: evaluateDecisionDemandPoint(
          model,
          segment,
          value.toString(),
          exchangeRate,
          baselineId
        )
      };
      cache.set(key, point);
    }
    return point;
  };
  const sections = model.segments.flatMap((segment) => {
    const min = Decimal.parse(segment.min), max = Decimal.parse(segment.max);
    const boundaries = /* @__PURE__ */ new Map([
      [min.toString(), min],
      [max.toString(), max]
    ]);
    for (const a of segment.alternatives) {
      if (typeof a.capacity !== "object" || a.capacity.pool.capacity === null) continue;
      const capacity = Decimal.parse(a.capacity.pool.capacity.value).dividedBy(
        Decimal.parse(model.demandMultiplier)
      );
      if (capacity.compare(min) > 0 && capacity.compare(max) < 0)
        boundaries.set(capacity.toString(), capacity);
    }
    const cuts = [...boundaries.values()].toSorted((a, b) => a.compare(b));
    return cuts.slice(0, -1).map((lower, i) => ({ segment, lower, upper: cuts[i + 1] }));
  });
  for (const value of options.points) {
    const q = parseEnterpriseDecimal(value);
    if (q.isNegative()) fail2("points");
    evaluate(decisionDemandSegment(model, value), q);
  }
  const pairs = [];
  const feasibleSegments = sections.map((section) => {
    const midpoint = section.lower.plus(section.upper).dividedBy(Decimal.fromInteger(2));
    const point = evaluate(section.segment, midpoint);
    return {
      segmentId: section.segment.id,
      min: section.lower.toString(),
      max: section.upper.toString(),
      includeMin: section.lower.equals(Decimal.parse(section.segment.min)) ? section.segment.includeMin : false,
      includeMax: section.upper.equals(Decimal.parse(section.segment.max)) ? section.segment.includeMax : true,
      alternatives: point.alternatives.map((a) => ({
        id: a.id,
        capacity: a.capacity,
        costStatus: a.cost.status
      })),
      interpolation: point.alternatives.every((a) => a.cost.status === "calculated") ? "continuous_with_fixed_inputs" : "unavailable"
    };
  });
  const breakpoints = model.segments.slice(1).map((next, i) => {
    const value = Decimal.parse(next.min), previous = model.segments[i];
    const left = evaluate(previous, value, "boundary_limit"), right = evaluate(next, value, "boundary_limit");
    return {
      value: value.toString(),
      leftSegmentId: previous.id,
      rightSegmentId: next.id,
      alternatives: left.alternatives.map((a, index) => {
        const b = right.alternatives[index];
        return {
          id: a.id,
          continuity: a.cost.status !== "calculated" || b.cost.status !== "calculated" ? "unknown" : a.cost.value.equals(b.cost.value) ? "continuous" : "discontinuous"
        };
      })
    };
  });
  for (const alternative of model.segments[0].alternatives.filter((a) => a.id !== baselineId)) {
    const events = [], unresolvedSegments = [];
    const add = (kind, value, lower, upper, left, right) => {
      events.push({
        kind,
        value: value.toString(),
        displayValue: value.toFixed(2),
        lower: lower.toString(),
        upper: upper.toString(),
        leftDifference: left.toString(),
        rightDifference: right.toString()
      });
    };
    for (const section of sections) {
      let lower = section.lower, upper = section.upper;
      const mid = lower.plus(upper).dividedBy(Decimal.fromInteger(2)), middle = evaluate(section.segment, mid);
      if (difference(middle, baselineId, alternative.id) === null) {
        unresolvedSegments.push(`${section.segment.id}:${lower}:${upper}`);
        continue;
      }
      let dl = difference(
        evaluate(section.segment, lower, "boundary_limit"),
        baselineId,
        alternative.id
      ), du = difference(
        evaluate(section.segment, upper, "boundary_limit"),
        baselineId,
        alternative.id
      );
      if (dl === null || du === null) {
        unresolvedSegments.push(`${section.segment.id}:${lower}:${upper}`);
        continue;
      }
      if (dl.isZero() && du.isZero()) {
        add("coincident_interval", lower, lower, upper, dl, du);
        continue;
      }
      if (dl.compare(Decimal.ZERO) * du.compare(Decimal.ZERO) >= 0) continue;
      let iterations = 0;
      while (upper.minus(lower).compare(resolution) > 0) {
        if (++iterations > DECISION_SENSITIVITY_LIMITS.maxSearchIterations) fail2("searchIterations");
        const q = lower.plus(upper).dividedBy(Decimal.fromInteger(2));
        if (q.equals(lower) || q.equals(upper)) break;
        const delta = difference(evaluate(section.segment, q), baselineId, alternative.id);
        if (delta === null) fail2("unexpectedUnknown");
        if (delta.isZero()) {
          lower = q;
          upper = q;
          dl = delta;
          du = delta;
          break;
        }
        if (dl.compare(Decimal.ZERO) === delta.compare(Decimal.ZERO)) {
          lower = q;
          dl = delta;
        } else {
          upper = q;
          du = delta;
        }
      }
      const crossingValue = lower.plus(upper).dividedBy(Decimal.fromInteger(2));
      evaluate(section.segment, crossingValue);
      add("crossing", crossingValue, lower, upper, dl, du);
    }
    for (const [segment, q] of [
      [model.segments[0], Decimal.parse(model.segments[0].min)],
      [model.segments.at(-1), Decimal.parse(model.segments.at(-1).max)]
    ]) {
      const endpoint = difference(evaluate(segment, q), baselineId, alternative.id);
      const inside = difference(
        evaluate(
          segment,
          Decimal.parse(segment.min).plus(Decimal.parse(segment.max)).dividedBy(Decimal.fromInteger(2))
        ),
        baselineId,
        alternative.id
      );
      if (endpoint?.isZero() && inside && !inside.isZero())
        add("contact", q, q, q, endpoint, inside);
    }
    for (let i = 1; i < model.segments.length; i++) {
      const previous = model.segments[i - 1], next = model.segments[i], q = Decimal.parse(next.min);
      const left = difference(evaluate(previous, q, "boundary_limit"), baselineId, alternative.id), right = difference(evaluate(next, q, "boundary_limit"), baselineId, alternative.id);
      if (left === null || right === null) continue;
      if (!left.equals(right)) {
        if (left.compare(Decimal.ZERO) * right.compare(Decimal.ZERO) < 0)
          add("discontinuous_switch", q, q, q, left, right);
      } else if (left.isZero()) {
        const before = difference(
          evaluate(previous, Decimal.parse(previous.min).plus(q).dividedBy(Decimal.fromInteger(2))),
          baselineId,
          alternative.id
        );
        const after = difference(
          evaluate(next, Decimal.parse(next.max).plus(q).dividedBy(Decimal.fromInteger(2))),
          baselineId,
          alternative.id
        );
        if (before && after && !before.isZero() && !after.isZero())
          add(
            before.compare(Decimal.ZERO) === after.compare(Decimal.ZERO) ? "contact" : "crossing",
            q,
            q,
            q,
            before,
            after
          );
      }
    }
    events.sort((a, b) => Decimal.parse(a.value).compare(Decimal.parse(b.value)));
    const crossings = events.filter((v) => v.kind === "crossing").length;
    pairs.push({
      baselineAlternativeId: baselineId,
      alternativeId: alternative.id,
      status: unresolvedSegments.length ? "undetermined" : crossings > 1 ? "multiple_crossings" : crossings === 1 ? "crossing" : events.some((v) => v.kind === "contact") ? "contact" : events.some((v) => v.kind === "coincident_interval") ? "coincident" : events.some((v) => v.kind === "discontinuous_switch") ? "switch_only" : "none",
      events,
      unresolvedSegments
    });
  }
  return {
    engineVersion: "decision-sensitivity-search/1",
    interpretation: "conditional_cost",
    costScope: "direct_only",
    selectionRecommended: false,
    syntheticDependency: model.dataMode === "demo" || model.syntheticDependency,
    points: [...cache.values()],
    pairs,
    feasibleSegments,
    breakpoints,
    evaluations: cache.size,
    supportLimits: { ...DECISION_SENSITIVITY_LIMITS, maxEvaluations: limit }
  };
}

// src/application/enterprise/decision-scenario-manifest.ts
function decisionScenarioManifest(policy, point, fixedInputManifestHash, engineVersion) {
  return {
    format: "decision-scenario-input/1",
    engineVersion,
    fixedInputManifestHash,
    policy: {
      id: policy.id,
      contentHash: policy.contentHash,
      organizationId: policy.organizationId,
      dataMode: policy.dataMode,
      period: policy.period,
      currency: policy.currency,
      costScope: policy.costScope
    },
    scenarioId: point.id,
    values: point.values
  };
}

// src/application/enterprise/mappers/alternative.ts
function enterpriseCostToDto(value) {
  const amount = (input) => ({ amount: input.amount.toString(), currency: input.currency });
  return value.status === "calculated" ? { status: "calculated", value: amount(value.value) } : value.status === "not_applicable" ? { status: "not_applicable", reasonCode: value.reasonCode } : {
    status: "unknown",
    reasonCode: value.reasonCode,
    missingFields: [...value.missingFields],
    ...value.knownPartial === void 0 ? {} : { knownPartial: amount(value.knownPartial) }
  };
}

// src/application/enterprise/use-cases/evaluate-decision-sensitivity.ts
function fixedCopy(value) {
  if (value instanceof Money || value instanceof Decimal || value === null || typeof value !== "object")
    return value;
  if (Array.isArray(value)) return value.map((v) => fixedCopy(v));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixedCopy(v)]));
}
var DecisionDemandScenarioEvaluator = class {
  constructor(model, hasher) {
    this.hasher = hasher;
    this.model = fixedCopy(model);
    assertDecisionDemandModel(this.model);
  }
  hasher;
  model;
  prepared(input) {
    const { policy } = prepareDecisionEstimation(input), model = this.model;
    assertSameEnterpriseScope(policy, model);
    if (policy.checks.some((v) => v.resolution === "restricted"))
      throw new PlatformError("EVIDENCE_ACCESS_REVOKED");
    const demand = policy.parameters.find((v) => v.id === "demand"), fx = policy.parameters.find((v) => v.id === "fx");
    if (policy.costScope !== "direct_only" || policy.currency !== model.template.reportCurrency || !sameEnterprisePeriod(policy.period, model.template.demand.period) || policy.parameters.length !== 2 || demand?.unit !== model.axisUnit || fx?.unit !== `${model.template.reportCurrency}/${model.template.sourceCurrency}` || demand.validDomain.min !== model.segments[0].min || demand.validDomain.max !== model.segments.at(-1).max || policy.alternativeIds.length !== model.segments[0].alternatives.length || model.segments[0].alternatives.some((v) => !policy.alternativeIds.includes(v.id)))
      throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
    return policy;
  }
  sourceManifest(policy) {
    return {
      format: "decision-demand-source/1",
      engineVersion: DECISION_DEMAND_ENGINE_VERSION,
      engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
      components: [
        "evaluateOperatingSensitivity",
        "evaluateInvestmentCashFlow",
        "summarizeResourceUsage"
      ],
      model: fixedCopy(this.model),
      baselineAlternativeId: policy.baselineAlternativeId,
      accessValidation: "required_at_caller"
    };
  }
  async evaluate(input, scenarios) {
    const policy = this.prepared(input), points = structuredClone(scenarios);
    if (points.length > 100 || new Set(points.map((v) => v.id)).size !== points.length)
      throw new PlatformError("VALIDATION_REQUIRED");
    const rows = points.map((point) => {
      if (point.state !== "ready" || typeof point.values.demand !== "string" || typeof point.values.fx !== "string" || !parseEnterpriseDecimal(point.values.fx).isPositive())
        throw new PlatformError("VALIDATION_REQUIRED");
      return evaluateDecisionDemandPoint(
        this.model,
        decisionDemandSegment(this.model, point.values.demand),
        point.values.demand,
        point.values.fx,
        policy.baselineAlternativeId
      );
    });
    const sourceText = canonicalJson(this.sourceManifest(policy)), fixedInputManifestHash = await this.hasher.sha256Hex(sourceText);
    return Promise.all(
      points.map(async (point, index) => ({
        scenarioId: point.id,
        engineVersion: DECISION_DEMAND_ENGINE_VERSION,
        engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
        fixedInputManifestHash,
        inputManifestHash: await this.hasher.sha256Hex(
          canonicalJson(
            decisionScenarioManifest(
              policy,
              point,
              fixedInputManifestHash,
              DECISION_DEMAND_ENGINE_VERSION
            )
          )
        ),
        syntheticDependency: policy.dataMode === "demo" || policy.syntheticDependency || this.model.syntheticDependency,
        alternatives: rows[index]
      }))
    );
  }
  async analyze(input, options) {
    const policy = this.prepared(input), exchangeRate = this.model.template.exchangeRate;
    const fx = policy.parameters.find((v) => v.id === "fx");
    if (Object.values(fx.values).some(
      (v) => v === null || !parseEnterpriseDecimal(v).equals(parseEnterpriseDecimal(exchangeRate))
    ))
      throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
    const calculated = calculateDecisionSensitivity(
      this.model,
      policy.baselineAlternativeId,
      exchangeRate,
      options
    );
    const sourceManifest = this.sourceManifest(policy), sourceText = canonicalJson(sourceManifest);
    const breakpointPolicy = {
      segments: this.model.segments.map(({ id, min, max, includeMin, includeMax }) => ({
        id,
        min,
        max,
        includeMin,
        includeMax
      })),
      demandMultiplier: this.model.demandMultiplier,
      searchResolution: parseEnterpriseDecimal(options.searchResolution).toString(),
      displayPrecision: 2,
      supportLimits: calculated.supportLimits
    };
    const sourceManifestHash = await this.hasher.sha256Hex(sourceText);
    const points = await Promise.all(
      calculated.points.map(async (point) => {
        const inputManifest = {
          format: "decision-sensitivity-point/1",
          engineVersion: DECISION_DEMAND_ENGINE_VERSION,
          engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          fixedInputManifestHash: sourceManifestHash,
          policy: {
            id: policy.id,
            contentHash: policy.contentHash,
            organizationId: policy.organizationId,
            dataMode: policy.dataMode,
            period: policy.period,
            currency: policy.currency,
            costScope: policy.costScope
          },
          breakpointPolicy,
          values: { demand: point.value, fx: exchangeRate },
          segmentId: point.segmentId,
          pointKind: point.kind
        };
        return {
          ...point,
          alternatives: point.alternatives.map((v) => ({
            ...v,
            cost: enterpriseCostToDto(v.cost)
          })),
          inputManifest,
          inputManifestHash: await this.hasher.sha256Hex(canonicalJson(inputManifest))
        };
      })
    );
    return {
      policy,
      sourceManifest,
      sourceManifestHash,
      breakpointPolicy,
      result: { ...calculated, points }
    };
  }
};
async function evaluateDecisionSensitivity(policy, evaluator, options, hasher) {
  const analyzed = await evaluator.analyze(policy, options);
  const inputManifest = {
    engineVersion: analyzed.result.engineVersion,
    evaluationEngineVersion: DECISION_DEMAND_ENGINE_VERSION,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    policy: analyzed.policy,
    sourceManifest: analyzed.sourceManifest,
    sourceManifestHash: analyzed.sourceManifestHash,
    breakpointPolicy: analyzed.breakpointPolicy,
    points: analyzed.result.points.map((v) => ({
      value: v.value,
      segmentId: v.segmentId,
      pointKind: v.kind,
      inputManifestHash: v.inputManifestHash
    }))
  };
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)), resultHash = await hasher.sha256Hex(canonicalJson(analyzed.result));
  return {
    format: "ai-cost-dashboard/decision-sensitivity",
    version: 1,
    engineVersion: analyzed.result.engineVersion,
    engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    accessValidation: "required_at_caller",
    inputManifest,
    inputManifestHash,
    result: analyzed.result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({
        engineVersion: analyzed.result.engineVersion,
        inputManifestHash,
        resultHash
      })
    )
  };
}

// archive-entry.mjs
var createArchivedDecisionCostGraphs = createDecisionCostGraphs;
var money = (value) => Money.of(Decimal.parse(value.amount.toString()), value.currency);
var cost2 = (value) => value.status === "calculated" ? { ...value, value: money(value.value) } : value.status === "unknown" && value.knownPartial !== void 0 ? { ...value, knownPartial: money(value.knownPartial) } : value;
var modelCopy = (model) => ({ ...model, segments: model.segments.map((segment) => ({ ...segment, alternatives: segment.alternatives.map((alternative) => ({
  ...alternative,
  operating: alternative.operating === null ? null : {
    ...alternative.operating,
    inputPricePerMillion: money(alternative.operating.inputPricePerMillion),
    outputPricePerMillion: money(alternative.operating.outputPricePerMillion),
    humanPricePerMinute: money(alternative.operating.humanPricePerMinute),
    additionalCost: money(alternative.operating.additionalCost)
  },
  fixedCash: alternative.fixedCash === null ? null : { ...alternative.fixedCash, flows: alternative.fixedCash.flows.map((flow) => ({ ...flow, amount: money(flow.amount) })) },
  capacity: typeof alternative.capacity === "string" ? alternative.capacity : { ...alternative.capacity, pool: { ...alternative.capacity.pool, costLines: alternative.capacity.pool.costLines.map((line) => ({ ...line, cost: cost2(line.cost) })) } }
})) })) });
async function projectArchivedDecisionModelCandidateCosts(fixed3, selection, hasher) {
  return operatingToJson(await projectDecisionModelCandidateCosts({ ...fixed3, model: modelCopy(fixed3.model) }, selection, hasher));
}
var ArchivedDecisionDemandScenarioEvaluator = class extends DecisionDemandScenarioEvaluator {
  constructor(model, hasher) {
    super(modelCopy(model), hasher);
  }
};
async function evaluateArchivedDecisionSensitivity(policy, evaluator, options, hasher) {
  if (!(evaluator instanceof ArchivedDecisionDemandScenarioEvaluator)) throw new Error("보관 엔진의 실행기가 필요합니다.");
  return evaluateDecisionSensitivity(policy, evaluator, options, hasher);
}
export {
  ArchivedDecisionDemandScenarioEvaluator,
  createArchivedDecisionCostGraphs,
  evaluateArchivedDecisionSensitivity,
  projectArchivedDecisionModelCandidateCosts
};
