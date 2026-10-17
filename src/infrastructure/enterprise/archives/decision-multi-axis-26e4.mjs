/** Generated immutable decision multi axis archive: 26e483ad545bde266fd1681d8d289602f74b895d2cb2d90e49b815a75ec302d5. */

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

// src/domain/enterprise/alternative.ts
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
  const cost2 = calculateLaborCostReference({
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
  return cost2.status === "unknown" && cost2.reasonCode === "EMPLOYER_BURDEN_UNCONFIRMED" ? unknownCost(cost2.reasonCode, ["employerBurden"], cost2.knownPartial) : cost2;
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
    const cost2 = decisionAnalysisLaborCost(
      basis,
      input.period,
      total2.toString(),
      input.syntheticDependency
    );
    return { roleId, phases, minutes: total2.toString(), cost: cost2 };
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
  const ids = /* @__PURE__ */ new Set();
  for (const event of events) {
    assertSameEnterpriseScope(scope, event);
    if (!event.id || event.id.length > 200 || ids.has(event.id))
      throw new InvalidInputError("event.id", "현금 사건 ID가 없거나 중복되었다.");
    ids.add(event.id);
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
var invalid2 = (field) => {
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
    invalid2("exchangeRate");
  const multiplier = parseEnterpriseDecimal(model.demandMultiplier);
  if (!multiplier.isPositive() || typeof model.syntheticDependency !== "boolean" || model.segments.length < 1 || model.segments.length > DECISION_SENSITIVITY_LIMITS.maxSegments)
    invalid2("segments");
  const ids = /* @__PURE__ */ new Set(), expected = model.segments[0].alternatives.map((a) => a.id);
  if (expected.length < 2 || expected.length > DECISION_SENSITIVITY_LIMITS.maxAlternatives || new Set(expected).size !== expected.length)
    invalid2("alternatives");
  model.segments.forEach((segment, index) => {
    assertEnterpriseText(segment.id, "segmentId", 200);
    const min = parseEnterpriseDecimal(segment.min), max = parseEnterpriseDecimal(segment.max), previous = model.segments[index - 1];
    if (ids.has(segment.id) || min.isNegative() || min.compare(max) >= 0 || typeof segment.includeMin !== "boolean" || typeof segment.includeMax !== "boolean" || !index && !segment.includeMin || index === model.segments.length - 1 && !segment.includeMax || previous && (!min.equals(Decimal.parse(previous.max)) || previous.includeMax === segment.includeMin) || segment.alternatives.length !== expected.length || segment.alternatives.some((a, i) => a.id !== expected[i]))
      invalid2("segmentBoundary");
    ids.add(segment.id);
    for (const alternative of segment.alternatives) {
      assertEnterpriseText(alternative.id, "alternativeId", 200);
      if (alternative.laborBasis && alternative.roleLaborBases) invalid2("roleLaborBases");
      if (alternative.roleLaborBases) {
        if (!alternative.operating || !alternative.rolePhaseBinding) invalid2("rolePhaseBinding");
        for (const basis of alternative.roleLaborBases)
          if (basis.selection.alternativeRevisionId !== alternative.id || basis.reference.currency !== model.template.sourceCurrency || !basis.selection.phases?.length)
            invalid2("roleLaborBases");
        for (const basis of alternative.roleLaborBases) {
          const expected2 = alternative.rolePhaseBinding.phases.filter((item) => item.roleId === basis.selection.roleId).map((item) => item.phase);
          if (expected2.length !== basis.selection.phases.length || expected2.some((phase) => !basis.selection.phases.includes(phase)))
            invalid2("rolePhaseMapping");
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
          invalid2("laborBasis");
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
          invalid2("operatingScope");
      }
      if (alternative.fixedCash) {
        if (alternative.fixedCash.flows.length > DECISION_SENSITIVITY_LIMITS.maxCashEventsPerAlternative)
          invalid2("cashSupportLimit");
        assertSameEnterpriseScope(model, alternative.fixedCash);
        if (!sameEnterprisePeriod(model.template.demand.period, alternative.fixedCash.reviewPeriod) || alternative.fixedCash.currency !== model.template.sourceCurrency || alternative.fixedCash.cashBasis !== "nominal")
          invalid2("cashScope");
        evaluateInvestmentCashFlow(alternative.fixedCash);
      }
      if (typeof alternative.capacity === "object") {
        assertSameEnterpriseScope(model, alternative.capacity.pool);
        assertSameEnterpriseScope(model, alternative.capacity.usage);
        assertResourcePoolRevision(alternative.capacity.pool);
        if (!sameEnterprisePeriod(model.template.demand.period, alternative.capacity.pool.period) || alternative.capacity.usage.kind !== "demand")
          invalid2("capacityScope");
      } else if (!["unknown", "not_applicable"].includes(alternative.capacity)) invalid2("capacity");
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
    let cost2 = reason !== null ? unknownCost(reason, [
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
      cost2 = sumCosts([calculatedCost(evaluated.cost), labor]);
      if (cost2.status !== "calculated")
        reason = cost2.status === "unknown" ? cost2.reasonCode : "LABOR_ROLE_PHASE_UNCONFIRMED";
    }
    return {
      id: alternative.id,
      cost: cost2,
      costScope: "direct_only",
      costComparison: reason === null ? "comparable" : "unknown",
      capacity,
      baseline: alternative.id === baselineId
    };
  });
}

// src/domain/enterprise/decision-multi-axis-sensitivity.ts
var DECISION_MULTI_AXIS_ENGINE_VERSION = "decision-multi-axis-sensitivity/1";
var invalid3 = (field) => {
  throw new InvalidInputError(field, "명시 고정 근거와 단위·범위에 맞는 새 축 입력이 필요합니다.");
};
var positive = (value, field) => {
  const d = parseEnterpriseDecimal(value);
  if (!d.isPositive()) invalid3(field);
  return d;
};
function evaluateDecisionAxisPoint(model, scope, scenario, baselineId) {
  assertDecisionDemandModel(model);
  const wage = parseEnterpriseDecimal(scenario.wageMultiplier);
  if (wage.isNegative() || model.template.sourceCurrency !== model.template.reportCurrency || !parseEnterpriseDecimal(model.template.exchangeRate).equals(Decimal.ONE))
    invalid3("reportCurrency");
  const fixedFx = scope.fixedUsdFxRate === null ? null : positive(scope.fixedUsdFxRate, "fixedUsdFxRate");
  const fx = scenario.usdFxRate === null ? fixedFx : positive(scenario.usdFxRate, "usdFxRate");
  const utilization = scenario.gpuUtilization === null ? null : parseEnterpriseDecimal(scenario.gpuUtilization);
  if (utilization && (utilization.isNegative() || utilization.compare(Decimal.ONE) > 0))
    invalid3("gpuUtilization");
  if (new Set(scope.usdTokenComponents.map((v) => v.alternativeId)).size !== scope.usdTokenComponents.length || new Set(scope.gpuCapacity.map((v) => v.alternativeId)).size !== scope.gpuCapacity.length)
    invalid3("sourceScope");
  const million = Decimal.parse("1000000");
  const usdToken = (quote, rate) => {
    const amount = parseEnterpriseDecimal(quote.amount);
    if (amount.isNegative()) invalid3("publicPrice");
    return Money.of(
      amount.times(million).dividedBy(positive(quote.unitQuantity, "priceUnitQuantity")).times(rate),
      model.template.reportCurrency
    );
  };
  const derived = {
    ...model,
    segments: model.segments.map((segment2) => ({
      ...segment2,
      alternatives: segment2.alternatives.map((alternative) => {
        const binding = scope.usdTokenComponents.find((v) => v.alternativeId === alternative.id);
        if (!binding || !alternative.operating || scenario.usdFxRate === null || !fx || !fixedFx)
          return alternative;
        const original = alternative.operating;
        if (binding.input && !usdToken(binding.input, fixedFx).equals(original.inputPricePerMillion) || binding.output && !usdToken(binding.output, fixedFx).equals(original.outputPricePerMillion))
          invalid3("fixedPublicPrice");
        return {
          ...alternative,
          operating: {
            ...original,
            inputPricePerMillion: binding.input ? usdToken(binding.input, fx) : original.inputPricePerMillion,
            outputPricePerMillion: binding.output ? usdToken(binding.output, fx) : original.outputPricePerMillion
          }
        };
      })
    }))
  };
  const segment = decisionDemandSegment(derived, scenario.demand);
  const rows = evaluateDecisionDemandPoint(derived, segment, scenario.demand, "1", baselineId);
  const withoutLabor = {
    ...derived,
    segments: derived.segments.map((s) => ({
      ...s,
      alternatives: s.alternatives.map((a) => ({
        ...a,
        laborBasis: void 0,
        roleLaborBases: void 0,
        rolePhaseBinding: void 0,
        operating: a.operating ? { ...a.operating, humanPricePerMinute: Money.zero(model.template.reportCurrency) } : null
      }))
    }))
  };
  const nonLabor = evaluateDecisionDemandPoint(
    withoutLabor,
    decisionDemandSegment(withoutLabor, scenario.demand),
    scenario.demand,
    "1",
    baselineId
  );
  return rows.map((row, index) => {
    let cost2 = row.cost, capacity = row.capacity;
    if (scenario.usdFxRate !== null && scope.usdTokenComponents.some((v) => v.alternativeId === row.id) && (!fixedFx || !fx))
      cost2 = unknownCost("USD_FX_BASIS_UNCONFIRMED", ["publicFx"]);
    else if (!wage.equals(Decimal.ONE) && cost2.status === "calculated") {
      const other = nonLabor[index].cost;
      cost2 = other.status === "calculated" ? calculatedCost(other.value.plus(cost2.value.minus(other.value).times(wage))) : other;
    }
    if (scope.gpuAlternativeIds.includes(row.id)) {
      const basis = scope.gpuCapacity.find((v) => v.alternativeId === row.id);
      if (!basis || utilization === null) {
        cost2 = unknownCost("GPU_CAPACITY_UNCONFIRMED", ["capacity"]);
        capacity = "unknown";
      } else if (!sameEnterprisePeriod(basis.period, model.template.demand.period) || basis.unit !== model.template.demand.unit || !/^[a-f0-9]{64}$/.test(basis.sourcePin.payloadHash) || !basis.sourcePin.id) {
        cost2 = unknownCost("GPU_CAPACITY_SCOPE_MISMATCH", ["capacity"]);
        capacity = "unknown";
      } else {
        const available = positive(basis.instanceCount, "instanceCount").times(positive(basis.availableHours, "availableHours")).times(positive(basis.throughputPerInstanceHour, "throughputPerInstanceHour")).times(utilization);
        const demand = parseEnterpriseDecimal(scenario.demand).times(
          parseEnterpriseDecimal(model.demandMultiplier)
        );
        if (!segment) {
          cost2 = unknownCost("SENSITIVITY_OUTSIDE_DOMAIN", ["domain"]);
          capacity = "unknown";
        } else if (demand.compare(available) > 0) {
          cost2 = unknownCost("CAPACITY_EXCEEDED", ["capacity"]);
          capacity = "violated";
        } else {
          capacity = "feasible";
          cost2 = basis.fixedCost;
          if (!basis.costScopeCompatible) {
            const partial = cost2.status === "calculated" ? cost2.value : cost2.status === "unknown" ? cost2.knownPartial : void 0;
            cost2 = unknownCost(
              "GPU_COST_SCOPE_MISMATCH",
              ["costScope", ...cost2.status === "unknown" ? cost2.missingFields : []],
              partial
            );
          }
          const complete = cost2.status === "calculated";
          const original = cost2;
          let value = cost2.status === "calculated" ? cost2.value : cost2.status === "unknown" ? cost2.knownPartial : void 0;
          if (value) {
            if (value.currency !== model.template.reportCurrency) invalid3("gpuCurrency");
            if (scenario.usdFxRate !== null && basis.usdComponentStatus !== "not_applicable") {
              if (basis.usdComponentStatus !== "known" || !basis.usdCost || basis.usdCost.currency !== "USD" || !basis.usdFixedRate || !fx) {
                cost2 = unknownCost("GPU_USD_COMPONENT_UNCONFIRMED", ["publicFx"]);
                value = void 0;
              } else
                value = value.plus(
                  Money.of(
                    basis.usdCost.amount.times(
                      fx.minus(positive(basis.usdFixedRate, "gpuFixedFx"))
                    ),
                    value.currency
                  )
                );
            }
            if (!wage.equals(Decimal.ONE) && basis.laborComponentStatus !== "not_applicable") {
              if (basis.laborComponentStatus !== "known" || !basis.laborCost) {
                cost2 = unknownCost("GPU_LABOR_COMPONENT_UNCONFIRMED", ["labor"]);
                if (complete || !basis.knownPartialComponents || basis.knownPartialComponents.includes("personnel"))
                  value = void 0;
              } else if (value) value = value.plus(basis.laborCost.times(wage.minus(Decimal.ONE)));
            }
            if (value)
              cost2 = complete && cost2.status === "calculated" ? calculatedCost(value) : unknownCost(
                original.status === "unknown" ? original.reasonCode : cost2.status === "unknown" ? cost2.reasonCode : "GPU_COST_SCOPE_MISMATCH",
                [
                  .../* @__PURE__ */ new Set([
                    ...original.status === "unknown" ? original.missingFields : [],
                    ...cost2.status === "unknown" ? cost2.missingFields : []
                  ])
                ],
                value
              );
          }
        }
      }
    }
    return {
      ...row,
      cost: cost2,
      capacity,
      costComparison: cost2.status === "calculated" ? "comparable" : "unknown"
    };
  });
}

// src/domain/enterprise/decision-axis-sensitivity-search.ts
var fail = () => {
  throw new InvalidInputError("axis", "고정 축 범위와 계산 상한에 맞는 입력이 필요합니다.");
};
function calculateDecisionAxisSensitivity(model, scope, baselineId, options) {
  const discrete = options.axis === "assumption_scenarios";
  const resolution = options.searchResolution === null ? null : parseEnterpriseDecimal(options.searchResolution);
  const min = options.min === null ? null : parseEnterpriseDecimal(options.min);
  const max = options.max === null ? null : parseEnterpriseDecimal(options.max);
  if (discrete ? options.values.length !== 0 || resolution !== null || options.scenarios.length < 1 || options.scenarios.length > 32 : !resolution?.isPositive() || !min || !max || min.compare(max) > 0 || options.values.length < 1 || options.values.length > 32)
    fail();
  const cache = /* @__PURE__ */ new Map();
  const evaluate = (value, supplied) => {
    const normalized = parseEnterpriseDecimal(value).toString();
    const previous = cache.get(normalized);
    if (previous) return previous;
    if (cache.size >= DECISION_SENSITIVITY_LIMITS.maxEvaluations) fail();
    if (!discrete && (parseEnterpriseDecimal(normalized).compare(min) < 0 || parseEnterpriseDecimal(normalized).compare(max) > 0))
      fail();
    const scenario = supplied ?? {
      ...options.baseScenario,
      ...options.axis === "wage_multiplier" ? { wageMultiplier: normalized } : options.axis === "fx_rate" ? { usdFxRate: normalized } : { gpuUtilization: normalized }
    };
    const point = {
      value: normalized,
      segmentId: "fixed-axis",
      kind: "scenario",
      alternatives: evaluateDecisionAxisPoint(model, scope, scenario, baselineId)
    };
    cache.set(normalized, point);
    return point;
  };
  if (discrete) options.scenarios.forEach((s, i) => evaluate(String(i), s));
  else {
    options.values.forEach((v) => evaluate(v));
    evaluate(min.toString());
    evaluate(max.toString());
  }
  const difference = (point, id) => {
    const a = point.alternatives.find((v) => v.id === baselineId), b = point.alternatives.find((v) => v.id === id);
    if (!a || !b) return fail();
    return a.cost.status === "calculated" && b.cost.status === "calculated" ? b.cost.value.minus(a.cost.value).amount : null;
  };
  const ordered = () => [...cache.values()].sort(
    (a, b) => parseEnterpriseDecimal(a.value).compare(parseEnterpriseDecimal(b.value))
  );
  const pairs = ordered()[0].alternatives.filter((a) => a.id !== baselineId).map((a) => {
    const events = [], unresolvedSegments = [];
    if (!discrete) {
      const points2 = ordered();
      for (let i = 1; i < points2.length; i++) {
        let lower = parseEnterpriseDecimal(points2[i - 1].value), upper = parseEnterpriseDecimal(points2[i].value);
        let dl = difference(points2[i - 1], a.id), du = difference(points2[i], a.id);
        if (dl === null || du === null) {
          unresolvedSegments.push(`fixed-axis:${lower}:${upper}`);
          continue;
        }
        if (dl.isZero() && du.isZero()) {
          events.push({
            kind: "coincident_interval",
            value: lower.toString(),
            displayValue: lower.toString(),
            lower: lower.toString(),
            upper: upper.toString(),
            leftDifference: "0",
            rightDifference: "0"
          });
          continue;
        }
        if (dl.isZero() || du.isZero()) {
          const value2 = (dl.isZero() ? lower : upper).toString();
          if (!events.some((event) => event.kind === "contact" && event.value === value2))
            events.push({
              kind: "contact",
              value: value2,
              displayValue: value2,
              lower: value2,
              upper: value2,
              leftDifference: dl.toString(),
              rightDifference: du.toString()
            });
          continue;
        }
        if (dl.compare(Decimal.ZERO) * du.compare(Decimal.ZERO) >= 0) continue;
        let blocked = false;
        for (let n = 0; upper.minus(lower).compare(resolution) > 0; n++) {
          if (n >= DECISION_SENSITIVITY_LIMITS.maxSearchIterations) fail();
          const middle = lower.plus(upper).dividedBy(Decimal.fromInteger(2)), delta = difference(evaluate(middle.toString()), a.id);
          if (delta === null) {
            blocked = true;
            break;
          }
          if (delta.isZero()) {
            lower = middle;
            upper = middle;
            dl = delta;
            du = delta;
            break;
          }
          if (delta.compare(Decimal.ZERO) === dl.compare(Decimal.ZERO)) {
            lower = middle;
            dl = delta;
          } else {
            upper = middle;
            du = delta;
          }
        }
        if (blocked) {
          unresolvedSegments.push(`fixed-axis:${lower}:${upper}`);
          continue;
        }
        const value = lower.plus(upper).dividedBy(Decimal.fromInteger(2)).toString();
        events.push({
          kind: "crossing",
          value,
          displayValue: value,
          lower: lower.toString(),
          upper: upper.toString(),
          leftDifference: dl.toString(),
          rightDifference: du.toString()
        });
      }
    }
    if (discrete && ordered().some((p) => difference(p, a.id) === null))
      unresolvedSegments.push("declared-scenarios");
    if (!discrete && ordered().length === 1 && difference(ordered()[0], a.id) === null)
      unresolvedSegments.push(`fixed-axis:${ordered()[0].value}:${ordered()[0].value}`);
    const status = unresolvedSegments.length ? "undetermined" : events.filter((e) => e.kind === "crossing").length > 1 ? "multiple_crossings" : events.some((e) => e.kind === "crossing") ? "crossing" : events.some((e) => e.kind === "contact") ? "contact" : events.some((e) => e.kind === "coincident_interval") ? "coincident" : "none";
    return {
      baselineAlternativeId: baselineId,
      alternativeId: a.id,
      status,
      events,
      unresolvedSegments
    };
  });
  const points = ordered();
  const feasibleSegments = discrete ? [] : points.slice(1).map((p, i) => ({
    segmentId: "fixed-axis",
    min: points[i].value,
    max: p.value,
    includeMin: true,
    includeMax: true,
    alternatives: p.alternatives.map((a) => ({
      id: a.id,
      capacity: a.capacity,
      costStatus: a.cost.status === "calculated" ? "calculated" : "unknown"
    })),
    interpolation: p.alternatives.every((a) => a.cost.status === "calculated") && points[i].alternatives.every((a) => a.cost.status === "calculated") ? "continuous_with_fixed_inputs" : "unavailable"
  }));
  return {
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    interpretation: "conditional_cost",
    costScope: "direct_only",
    selectionRecommended: false,
    syntheticDependency: model.dataMode === "demo" || model.syntheticDependency,
    points,
    pairs,
    feasibleSegments,
    breakpoints: [],
    evaluations: cache.size,
    supportLimits: { ...DECISION_SENSITIVITY_LIMITS }
  };
}

// src/domain/enterprise/decision-axis-estimation-policy.ts
var fail2 = (field) => {
  throw new InvalidInputError(field, "명시한 가정 범위·허용 조합·필수 확인을 보존해야 합니다.");
};
function resolveDecisionAxisScenarios(policy, scenarioIds) {
  if (!policy.axes.length || policy.axes.length > 4 || !policy.scenarios.length || policy.scenarios.length > 32 || !scenarioIds.length || scenarioIds.length > 32 || new Set(scenarioIds).size !== scenarioIds.length || new Set(policy.axes.map((a) => a.axis)).size !== policy.axes.length || new Set(policy.scenarios.map((s) => s.id)).size !== policy.scenarios.length)
    fail2("boundedScenarios");
  for (const axis of policy.axes) {
    if (axis.interpretation !== "scenario_range" || !["wage_multiplier", "fx_rate", "gpu_utilization", "assumption_scenarios"].includes(axis.axis))
      fail2("interpretation");
    if (!axis.allowed) {
      if (!axis.reasonCode) fail2("blockedReason");
      continue;
    }
    if (axis.reasonCode !== null) fail2("blockedReason");
    if (axis.axis === "assumption_scenarios") continue;
    const values = [axis.low, axis.base, axis.high];
    if (values.some((v) => v === null) || axis.validDomain.min === null || axis.validDomain.max === null)
      fail2("axisDomain");
    const low = parseEnterpriseDecimal(values[0]), base = parseEnterpriseDecimal(values[1]), high = parseEnterpriseDecimal(values[2]), min = parseEnterpriseDecimal(axis.validDomain.min), max = parseEnterpriseDecimal(axis.validDomain.max);
    if (min.isNegative() || low.compare(base) > 0 || base.compare(high) > 0 || low.compare(min) < 0 || high.compare(max) > 0 || axis.axis === "fx_rate" && !min.isPositive() || axis.axis === "gpu_utilization" && max.compare(Decimal.ONE) > 0)
      fail2("axisDomain");
  }
  const inDomain = (axis, raw) => {
    if (raw === null) return;
    const descriptor = policy.axes.find((a) => a.axis === axis), v = parseEnterpriseDecimal(raw);
    if (!descriptor?.allowed || descriptor.validDomain.min === null || descriptor.validDomain.max === null || v.compare(parseEnterpriseDecimal(descriptor.validDomain.min)) < 0 || v.compare(parseEnterpriseDecimal(descriptor.validDomain.max)) > 0)
      fail2("scenarioDomain");
  };
  for (const scenario of policy.scenarios) {
    if (!scenario.id.trim() || !scenario.label.trim() || parseEnterpriseDecimal(scenario.demand).isNegative())
      fail2("scenario");
    inDomain("wage_multiplier", scenario.wageMultiplier);
    inDomain("fx_rate", scenario.usdFxRate);
    inDomain("gpu_utilization", scenario.gpuUtilization);
  }
  const scenarios = scenarioIds.map(
    (id) => policy.scenarios.find((s) => s.id === id) ?? fail2("allowedTuple")
  );
  return {
    interpretation: "scenario_range",
    selectionRecommended: false,
    scenarios,
    verificationChecks: policy.verificationChecks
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

// src/application/enterprise/decision-multi-axis-engine-artifact.ts
var DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH = "26e483ad545bde266fd1681d8d289602f74b895d2cb2d90e49b815a75ec302d5";

// src/application/enterprise/use-cases/evaluate-decision-multi-axis-sensitivity.ts
function copy(v) {
  if (v === null || typeof v !== "object" || v instanceof Money || v instanceof Decimal) return v;
  if (Array.isArray(v)) return v.map(copy);
  return Object.fromEntries(Object.entries(v).map(([k, value]) => [k, copy(value)]));
}
async function evaluateDecisionMultiAxisSensitivity(fixed2, policy, components, parameters, hasher) {
  const axis = policy.document.axes.find((v) => v.axis === parameters.axis);
  if (!axis?.allowed || policy.document.modelSourceManifestHash !== fixed2.sourceManifestHash || policy.document.evaluationRunId !== fixed2.selection.evaluationRunId)
    throw new PlatformError("VALIDATION_REQUIRED", "FIXED_AXIS_POLICY_REQUIRED");
  const scenes = resolveDecisionAxisScenarios(
    policy.document,
    parameters.axis === "assumption_scenarios" ? parameters.scenarioIds ?? [] : policy.document.scenarios.map((s) => s.id)
  ).scenarios;
  const base = policy.document.scenarios.find((s) => s.id === "company-axes-base/1");
  if (!base) throw new PlatformError("INTEGRITY_VIOLATION");
  const numericBase = { ...base, wageMultiplier: "1", usdFxRate: null };
  const sourceManifest = {
    format: "decision-multi-axis-source/1",
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    components: [
      "evaluateOperatingSensitivity",
      "evaluateInvestmentCashFlow",
      "summarizeResourceUsage"
    ],
    model: copy(fixed2.model),
    baselineAlternativeId: fixed2.policy.baselineAlternativeId,
    componentScope: copy(components),
    accessValidation: "required_at_caller"
  };
  const sourceManifestHash = await hasher.sha256Hex(
    canonicalJson({
      sourceManifest,
      parentModelSourceManifestHash: fixed2.sourceManifestHash,
      fixedPolicy: policy,
      components
    })
  );
  const calculated = calculateDecisionAxisSensitivity(
    fixed2.model,
    components,
    fixed2.policy.baselineAlternativeId,
    {
      axis: axis.axis,
      values: parameters.values,
      searchResolution: parameters.searchResolution,
      min: axis.validDomain.min,
      max: axis.validDomain.max,
      scenarios: scenes,
      baseScenario: numericBase
    }
  );
  const breakpointPolicy = {
    segments: axis.axis === "assumption_scenarios" ? [] : [
      {
        id: "fixed-axis",
        min: axis.validDomain.min ?? "0",
        max: axis.validDomain.max ?? String(Math.max(scenes.length - 1, 0)),
        includeMin: true,
        includeMax: true
      }
    ],
    demandMultiplier: fixed2.model.demandMultiplier,
    searchResolution: parameters.searchResolution ?? "1",
    displayPrecision: 2,
    supportLimits: calculated.supportLimits
  };
  const points = await Promise.all(
    calculated.points.map(async (point) => {
      const scenario = axis.axis === "assumption_scenarios" ? scenes[Number(point.value)] : {
        ...numericBase,
        ...axis.axis === "wage_multiplier" ? { wageMultiplier: point.value } : axis.axis === "fx_rate" ? { usdFxRate: point.value } : { gpuUtilization: point.value }
      };
      const inputManifest2 = {
        format: "decision-multi-axis-point/1",
        engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
        engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
        fixedInputManifestHash: sourceManifestHash,
        policy: {
          id: fixed2.policy.id,
          contentHash: fixed2.policy.contentHash,
          organizationId: fixed2.organizationId,
          dataMode: fixed2.dataMode,
          period: fixed2.policy.period,
          currency: fixed2.policy.currency,
          costScope: fixed2.policy.costScope
        },
        breakpointPolicy,
        values: {
          axisValue: point.value,
          demand: scenario.demand,
          wageMultiplier: scenario.wageMultiplier,
          usdFxRate: scenario.usdFxRate,
          gpuUtilization: scenario.gpuUtilization,
          scenarioId: axis.axis === "assumption_scenarios" ? scenario.id : null
        },
        segmentId: point.segmentId,
        pointKind: point.kind
      };
      return {
        ...point,
        alternatives: point.alternatives.map((a) => ({ ...a, cost: enterpriseCostToDto(a.cost) })),
        inputManifest: inputManifest2,
        inputManifestHash: await hasher.sha256Hex(canonicalJson(inputManifest2))
      };
    })
  );
  const result = {
    ...calculated,
    points,
    axisLabel: axis.label,
    axisUnit: axis.unit,
    rangeInterpretation: "scenario_range",
    scenarios: axis.axis === "assumption_scenarios" ? scenes.map((s, i) => ({
      id: s.id,
      label: policy.document.scenarios.find((v) => v.id === s.id).label,
      pointValue: String(i)
    })) : [],
    verificationChecks: policy.document.verificationChecks
  };
  const inputManifest = {
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    evaluationEngineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    policy: copy(fixed2.policy),
    sourceManifest,
    sourceManifestHash,
    breakpointPolicy,
    points: points.map((p) => ({
      value: p.value,
      segmentId: p.segmentId,
      pointKind: p.kind,
      inputManifestHash: p.inputManifestHash
    })),
    axis,
    fixedPolicy: copy(policy),
    parentModelSourceManifestHash: fixed2.sourceManifestHash
  };
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)), resultHash = await hasher.sha256Hex(canonicalJson(result));
  return {
    format: "ai-cost-dashboard/decision-multi-axis-sensitivity",
    version: 1,
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
    accessValidation: "required_at_caller",
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({
        engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
        inputManifestHash,
        resultHash
      })
    )
  };
}

// archive-entry.mjs
var money = (value) => Money.of(Decimal.parse(value.amount.toString()), value.currency);
var cost = (value) => value.status === "calculated" ? { ...value, value: money(value.value) } : value.status === "unknown" && value.knownPartial !== void 0 ? { ...value, knownPartial: money(value.knownPartial) } : value;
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
  capacity: typeof alternative.capacity === "string" ? alternative.capacity : { ...alternative.capacity, pool: { ...alternative.capacity.pool, costLines: alternative.capacity.pool.costLines.map((line) => ({ ...line, cost: cost(line.cost) })) } }
})) })) });
var evaluateArchivedDecisionMultiAxisSensitivity = (fixed2, policy, components, parameters, hasher) => evaluateDecisionMultiAxisSensitivity({ ...fixed2, model: modelCopy(fixed2.model) }, policy, { ...components, gpuCapacity: components.gpuCapacity.map((value) => ({ ...value, fixedCost: cost(value.fixedCost), usdCost: value.usdCost === null ? null : money(value.usdCost), laborCost: value.laborCost === null ? null : money(value.laborCost) })) }, parameters, hasher);
export {
  evaluateArchivedDecisionMultiAxisSensitivity
};
