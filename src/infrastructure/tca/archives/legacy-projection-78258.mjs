/** Generated immutable TC archive: 78258dacb94c8d4c00c7856263ec1da458df63c8dd3002c096c485f54b962a30. */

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
var UnknownQualityTierError = class extends DomainError {
  constructor(value) {
    super("UNKNOWN_QUALITY_TIER", `정의되지 않은 품질 등급이다: '${value}'`);
  }
};
var InvalidSelectionError = class extends DomainError {
  reason;
  workloadId;
  violations;
  constructor(reason2, workloadId, message, violations = []) {
    super("INVALID_SELECTION", message);
    this.reason = reason2;
    this.workloadId = workloadId;
    this.violations = Object.freeze([...violations]);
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
    const step2 = 10n ** BigInt(SCALE - fractionDigits);
    const magnitude = absolute(this.units);
    const rounded = (magnitude + step2 / 2n) / step2;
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

// src/domain/platform/platform-error.ts
var PlatformDomainError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "PlatformDomainError";
    this.code = code;
  }
};

// src/domain/shared/input-guards.ts
var IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]*$/;
function requireNonNegative(value, field) {
  if (value.isNegative()) {
    throw new InvalidInputError(field, `${field} 값은 0 이상이어야 한다: ${value}`);
  }
}
function requirePositive(value, field) {
  if (!value.isPositive()) {
    throw new InvalidInputError(field, `${field} 값은 0보다 커야 한다: ${value}`);
  }
}
function requireAtLeast(value, minimum, field) {
  if (value.compare(minimum) < 0) {
    throw new InvalidInputError(field, `${field} 값은 ${minimum} 이상이어야 한다: ${value}`);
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
function requirePositiveInteger(value, field) {
  if (!value.isPositive() || !value.isInteger()) {
    throw new InvalidInputError(field, `${field} 값은 양의 정수여야 한다: ${value}`);
  }
}
function requireIdentifier(value, field) {
  if (!IDENTIFIER_PATTERN.test(value)) {
    throw new InvalidInputError(field, `${field} 값이 식별자 형식이 아니다: '${value}'`);
  }
}
function requireText(value, field) {
  if (value.trim() === "") {
    throw new InvalidInputError(field, `${field} 값은 비어 있을 수 없다.`);
  }
}
function requireOneOf(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new InvalidInputError(
      field,
      `${field} 값은 ${allowed.join(", ")} 중 하나여야 한다: '${value}'`
    );
  }
}

// src/domain/value-objects/vendor-price-key.ts
var VENDOR_CHANNELS = ["direct", "csp_managed", "aggregator"];
var SERVICE_TIERS = ["standard", "batch", "priority", "flex"];
var PRICE_KINDS = ["list", "contract", "aggregator"];
var DEFAULT_PRICE_MARKET = Object.freeze({
  vendorChannel: "direct",
  quantization: null,
  serviceTier: "standard",
  priceKind: "list"
});
var MARKET_FIELDS = [
  "vendorChannel",
  "quantization",
  "serviceTier",
  "priceKind"
];
var QUANTIZATION = /^[a-z0-9][a-z0-9._-]{0,31}$/;
function priceMarketOf(input = {}) {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    throw new InvalidArgumentError("가격의 시장 차원은 객체여야 한다.");
  for (const key of Object.keys(input))
    if (!MARKET_FIELDS.includes(key))
      throw new InvalidArgumentError(`가격의 시장 차원에 알 수 없는 항목(${key})이 있다.`);
  const market = { ...DEFAULT_PRICE_MARKET, ...input };
  if (!VENDOR_CHANNELS.includes(market.vendorChannel))
    throw new InvalidArgumentError("판매 경로는 direct, csp_managed, aggregator 중 하나여야 한다.");
  if (!SERVICE_TIERS.includes(market.serviceTier))
    throw new InvalidArgumentError(
      "서비스 등급은 standard, batch, priority, flex 중 하나여야 한다."
    );
  if (!PRICE_KINDS.includes(market.priceKind))
    throw new InvalidArgumentError("가격 종류는 list, contract, aggregator 중 하나여야 한다.");
  if (market.quantization !== null && (typeof market.quantization !== "string" || !QUANTIZATION.test(market.quantization)))
    throw new InvalidArgumentError("양자화는 소문자·숫자로 된 32자 이하 표기여야 한다.");
  return Object.freeze(market);
}
function sameMarket(left, right) {
  const a = priceMarketOf(left);
  const b = priceMarketOf(right);
  return a.vendorChannel === b.vendorChannel && a.quantization === b.quantization && a.serviceTier === b.serviceTier && a.priceKind === b.priceKind;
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

// src/domain/platform/catalog/price-revision.ts
var PRICE_DIMENSIONS = [
  "input_token",
  "output_token",
  "cache_read",
  "cache_write",
  "request",
  "gpu_hour",
  "gpu_month",
  "seat_month",
  "purchase"
];
function invalid(message) {
  throw new PlatformDomainError("VALIDATION_FAILED", message);
}
function boundedText(value, field) {
  if (typeof value !== "string" || value.length > 200 || /[\u0000-\u001f]/.test(value))
    invalid(`${field} 값은 제어 문자가 없는 1~200자 문자열이어야 한다.`);
  requireText(value, field);
}
function priceDecimal(value, field) {
  if (typeof value !== "string" || value.length > MAX_DECIMAL_TEXT_LENGTH)
    invalid(`${field} 값은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하의 10진 문자열이어야 한다.`);
  return Decimal.parse(value);
}
function quantity(value) {
  const result = priceDecimal(value, "unitQuantity");
  requirePositiveInteger(result, "unitQuantity");
  return result;
}
function isCatalogDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = /* @__PURE__ */ new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function knownKeys(value, keys) {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    invalid("가격 조건은 확인한 필드로 구성한 객체여야 한다.");
  if (Object.keys(value).some((key) => !keys.includes(key)))
    invalid("알려지지 않은 가격 조건은 검토해야 한다.");
}
function integer(value, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    invalid(`가격 조건의 정수 값은 ${minimum} 이상 ${maximum} 이하여야 한다.`);
}
function conditionsOf(input) {
  knownKeys(input, [
    "commitmentMonths",
    "upfrontAmount",
    "billingPeriod",
    "contextTokens",
    "utcWindows",
    "batch",
    "cacheTtlSeconds",
    "minimumSeats",
    "gpusPerUnit",
    "combinableDiscounts"
  ]);
  for (const value of [
    input.commitmentMonths,
    input.cacheTtlSeconds,
    input.minimumSeats,
    input.gpusPerUnit
  ])
    if (value !== void 0) integer(value, 1);
  if (input.upfrontAmount !== void 0) {
    requireNonNegative(priceDecimal(input.upfrontAmount, "upfrontAmount"), "upfrontAmount");
    if (input.commitmentMonths === void 0) invalid("선납 가격은 실제 약정 개월을 확인해야 한다.");
  }
  if (input.billingPeriod !== void 0 && !["hour", "month", "year", "one_time"].includes(input.billingPeriod))
    invalid("결제 주기를 확인해야 한다.");
  if (input.batch !== void 0 && typeof input.batch !== "boolean")
    invalid("배치 조건은 불리언 값이어야 한다.");
  if (input.contextTokens !== void 0) {
    knownKeys(input.contextTokens, ["from", "until"]);
    integer(input.contextTokens.from, 0);
    if (input.contextTokens.until !== null)
      integer(input.contextTokens.until, input.contextTokens.from + 1);
  }
  if (input.utcWindows !== void 0) {
    if (!Array.isArray(input.utcWindows) || input.utcWindows.length === 0)
      invalid("UTC 조건에는 1개 이상의 시간 구간이 필요하다.");
    for (const window of input.utcWindows) {
      knownKeys(window, ["weekdays", "startMinute", "endMinute", "priority"]);
      if (!Array.isArray(window.weekdays) || window.weekdays.length === 0 || new Set(window.weekdays).size !== window.weekdays.length)
        invalid("UTC 요일에는 중복 없는 1개 이상의 요일이 필요하다.");
      for (const weekday of window.weekdays) integer(weekday, 0, 6);
      integer(window.startMinute, 0, 1439);
      integer(window.endMinute, 0, 1440);
      integer(window.priority, 0);
      if (window.startMinute === window.endMinute) invalid("UTC 시간 구간이 비어 있다.");
    }
  }
  if (input.combinableDiscounts !== void 0 && (!Array.isArray(input.combinableDiscounts) || input.combinableDiscounts.some(
    (value) => !["batch", "cache", "commitment"].includes(value)
  ) || new Set(input.combinableDiscounts).size !== input.combinableDiscounts.length))
    invalid("할인 조합은 중복 없는 배치·캐시·약정 조건이어야 한다.");
  return Object.freeze({
    ...input,
    ...input.contextTokens === void 0 ? {} : { contextTokens: Object.freeze({ ...input.contextTokens }) },
    ...input.utcWindows === void 0 ? {} : {
      utcWindows: Object.freeze(
        input.utcWindows.map(
          (window) => Object.freeze({ ...window, weekdays: Object.freeze([...window.weekdays]) })
        )
      )
    },
    ...input.combinableDiscounts === void 0 ? {} : { combinableDiscounts: Object.freeze([...input.combinableDiscounts]) }
  });
}
function priceRevisionOf(input) {
  for (const field of ["id", "logicalKey", "optionId", "provider", "channel"])
    boundedText(input[field], field);
  for (const field of ["modelId", "region", "conversionFxRevisionId"])
    if (input[field] !== null) boundedText(input[field], field);
  knownKeys(
    input.scope,
    input.scope?.kind === "organization" ? ["kind", "organizationId"] : ["kind"]
  );
  if (input.scope.kind === "organization") boundedText(input.scope.organizationId, "organizationId");
  else if (input.scope.kind !== "public") invalid("가격 개정의 범위를 확인해야 한다.");
  if (!PRICE_DIMENSIONS.includes(input.dimension))
    invalid("과금 항목을 확인해야 한다.");
  quantity(input.unitQuantity);
  requireNonNegative(priceDecimal(input.rate, "rate"), "rate");
  if (!isCurrencyCode(input.currency)) invalid("통화는 대문자 3자리 코드여야 한다.");
  if (!/^[a-f0-9]{64}$/.test(input.contentHash))
    invalid("가격 내용 해시는 SHA-256 형식이어야 한다.");
  if (!Array.isArray(input.evidenceIds) || input.evidenceIds.length === 0 || new Set(input.evidenceIds).size !== input.evidenceIds.length)
    invalid("가격 개정은 중복 없는 원문 근거를 1개 이상 가져야 한다.");
  for (const id of input.evidenceIds) boundedText(id, "evidenceId");
  for (const value of [input.effectiveFrom, input.effectiveUntil])
    if (value !== null && !isCatalogDate(value))
      invalid("가격 적용일은 유효한 YYYY-MM-DD 날짜여야 한다.");
  if (input.effectiveDateStatus === "confirmed" && input.effectiveFrom === null || input.effectiveDateStatus === "unknown" && input.effectiveFrom !== null || !["confirmed", "unknown"].includes(input.effectiveDateStatus))
    invalid("가격 적용일과 확인 상태가 일치해야 한다.");
  if (input.effectiveFrom !== null && input.effectiveUntil !== null && input.effectiveFrom >= input.effectiveUntil)
    invalid("가격 적용 종료일은 시작일보다 늦어야 한다.");
  if (input.market !== void 0) marketOf(input.market);
  return Object.freeze({
    ...input,
    scope: Object.freeze({ ...input.scope }),
    conditions: conditionsOf(input.conditions),
    evidenceIds: Object.freeze([...input.evidenceIds]),
    ...input.market === void 0 ? {} : { market: Object.freeze({ ...input.market }) }
  });
}
function marketOf(market) {
  try {
    return priceMarketOf(market);
  } catch (cause) {
    return invalid(cause instanceof Error ? cause.message : "가격의 시장 차원을 확인해야 한다.");
  }
}
function pricePerQuantity(price, targetQuantity) {
  const source = quantity(price.unitQuantity);
  const target = quantity(targetQuantity);
  const rate = priceDecimal(price.rate, "rate");
  requireNonNegative(rate, "rate");
  const numerator = rate.times(target);
  const converted = numerator.dividedBy(source);
  if (!converted.times(source).equals(numerator))
    invalid("단위 환산 값을 소수 12자리로 정확하게 표현할 수 없어 검토해야 한다.");
  return converted;
}

// src/domain/platform/catalog/resolve-price.ts
function priceSelectionOf(selection) {
  validateQuery({ ...selection.query, dimension: "input_token" });
  if (new Set(selection.revisions.map(({ id }) => id)).size !== selection.revisions.length)
    throw new PlatformDomainError(
      "VALIDATION_FAILED",
      "고정 가격 선택에 같은 개정 ID를 두 번 포함할 수 없다."
    );
  const { conversionRates } = selection.query;
  return Object.freeze({
    query: Object.freeze({
      ...selection.query,
      scope: Object.freeze({ ...selection.query.scope }),
      ...conversionRates === void 0 ? {} : {
        conversionRates: Object.freeze(
          conversionRates.map((rate) => {
            requirePositive(rate.perUsd, "conversionRate");
            return Object.freeze({ ...rate });
          })
        )
      }
    }),
    revisions: Object.freeze(selection.revisions.map(priceRevisionOf))
  });
}
function validatePriceSelectionOwner(selection, optionId, modelId) {
  if (selection.query.optionId !== optionId || selection.revisions.some((price) => price.optionId !== optionId) || modelId !== void 0 && (selection.query.modelId !== modelId || selection.revisions.some((price) => price.modelId !== modelId)))
    throw new PlatformDomainError(
      "VALIDATION_FAILED",
      "가격 선택의 모델 또는 원본 소유자가 대안의 참조와 다르다."
    );
}
function incomplete(code, candidates) {
  return Object.freeze({
    status: "incomplete",
    code,
    candidateIds: Object.freeze(candidates.map(({ id }) => id))
  });
}
function resolvePrice(query, revisions) {
  const selected = resolvePriceRevision(query, revisions);
  if (selected.status === "incomplete") return selected;
  const normalized2 = normalizePriceRevision(selected.price, query.conversionRates);
  return normalized2.status === "resolved" ? Object.freeze({ ...normalized2, usedPublicFallback: selected.usedPublicFallback }) : normalized2;
}
function resolvePriceRevision(query, revisions) {
  validateQuery(query);
  const matching = revisions.filter(
    (price) => price.modelId === query.modelId && price.optionId === query.optionId && price.provider === query.provider && price.channel === query.channel && price.region === query.region && price.dimension === query.dimension && sameMarket(price.market, query.market)
  );
  const own = matching.filter(
    (price) => price.scope.kind === query.scope.kind && (price.scope.kind === "public" || query.scope.kind === "organization" && price.scope.organizationId === query.scope.organizationId)
  );
  const selected = selectPrice(query, own, false);
  if (query.scope.kind === "organization" && query.contractPolicy === "contract_then_public" && selected.status === "incomplete" && selected.code === "PRICE_MISSING")
    return selectPrice(
      query,
      matching.filter(({ scope }) => scope.kind === "public"),
      true
    );
  return selected;
}
function validateQuery(query) {
  marketOf(query.market);
  if (!isCatalogDate(query.valuationDate))
    throw new PlatformDomainError("VALIDATION_FAILED", "평가일은 유효한 YYYY-MM-DD 날짜여야 한다.");
  if (query.scope.kind === "organization") {
    requireText(query.scope.organizationId, "organizationId");
    if (!["contract_required", "contract_then_public"].includes(query.contractPolicy ?? ""))
      throw new PlatformDomainError("VALIDATION_FAILED", "계약 누락 정책을 명시해야 한다.");
  } else if (query.scope.kind !== "public")
    throw new PlatformDomainError("VALIDATION_FAILED", "가격 조회의 범위를 확인해야 한다.");
  for (const [value, minimum] of [
    [query.contextTokens, 0],
    [query.cacheTtlSeconds, 1],
    [query.commitmentMonths, 1],
    [query.gpusPerUnit, 1]
  ])
    if (value !== void 0 && (!Number.isSafeInteger(value) || value < minimum))
      throw new PlatformDomainError("VALIDATION_FAILED", "평가 조건의 수량은 유효한 정수여야 한다.");
  if (query.batch !== void 0 && typeof query.batch !== "boolean")
    throw new PlatformDomainError("VALIDATION_FAILED", "배치 조건은 불리언 값이어야 한다.");
  if (query.billingPeriod !== void 0 && !["hour", "month", "year", "one_time"].includes(query.billingPeriod))
    throw new PlatformDomainError("VALIDATION_FAILED", "결제 주기를 확인해야 한다.");
}
function conditionMatch(query, conditions) {
  if ((conditions.batch ?? false) !== (query.batch ?? false)) return "excluded";
  let unsupported = conditions.utcWindows !== void 0;
  for (const key of [
    "cacheTtlSeconds",
    "commitmentMonths",
    "billingPeriod",
    "gpusPerUnit"
  ]) {
    if (conditions[key] === void 0) continue;
    if (query[key] === void 0) unsupported = true;
    else if (query[key] !== conditions[key]) return "excluded";
  }
  const range = conditions.contextTokens;
  if (range !== void 0) {
    if (query.contextTokens === void 0) unsupported = true;
    else if (query.contextTokens < range.from || range.until !== null && query.contextTokens >= range.until)
      return "excluded";
  }
  return unsupported ? "unsupported" : "matches";
}
function selectPrice(query, candidates, usedPublicFallback) {
  const eligible = candidates.filter(
    (price) => (price.effectiveFrom === null || price.effectiveFrom <= query.valuationDate) && (price.effectiveUntil === null || query.valuationDate < price.effectiveUntil) && conditionMatch(query, price.conditions) !== "excluded"
  );
  if (eligible.length === 0) return incomplete("PRICE_MISSING", []);
  if (eligible.some(({ effectiveDateStatus }) => effectiveDateStatus === "unknown"))
    return incomplete("PRICE_EFFECTIVE_DATE_UNKNOWN", eligible);
  if (eligible.some(({ conditions }) => conditionMatch(query, conditions) === "unsupported"))
    return incomplete("PRICE_CONDITION_UNSUPPORTED", eligible);
  if (eligible.length !== 1) return incomplete("PRICE_AMBIGUOUS", eligible);
  return Object.freeze({ status: "selected", price: eligible[0], usedPublicFallback });
}
function normalizePriceRevision(price, conversionRates) {
  let currencyPerUsd = Decimal.ONE;
  if (price.currency !== "USD") {
    const rates = conversionRates?.filter(
      (rate) => rate.revisionId === price.conversionFxRevisionId && rate.currency === price.currency
    );
    if (rates?.length !== 1) return incomplete("FX_REQUIRED", [price]);
    currencyPerUsd = rates[0].perUsd;
    requirePositive(currencyPerUsd, "conversionRate");
  }
  const unitQuantity = ["input_token", "output_token", "cache_read", "cache_write"].includes(
    price.dimension
  ) ? "1000000" : "1";
  try {
    const nativeRate = pricePerQuantity(price, unitQuantity);
    const rateUsd = nativeRate.dividedBy(currencyPerUsd);
    const nativeUpfront = price.conditions.upfrontAmount === void 0 ? void 0 : Decimal.parse(price.conditions.upfrontAmount);
    const upfrontUsd = nativeUpfront?.dividedBy(currencyPerUsd);
    if (nativeRate.isPositive() && rateUsd.isZero() || nativeUpfront?.isPositive() && upfrontUsd?.isZero())
      return incomplete("PRICE_CONDITION_UNSUPPORTED", [price]);
    return Object.freeze({
      status: "resolved",
      price,
      unitQuantity,
      rateUsd,
      ...upfrontUsd === void 0 ? {} : { upfrontUsd },
      usedPublicFallback: false
    });
  } catch (error) {
    if (error instanceof PlatformDomainError && error.code === "VALIDATION_FAILED")
      return incomplete("PRICE_CONDITION_UNSUPPORTED", [price]);
    throw error;
  }
}

// src/domain/platform/catalog/resolve-gpu-price.ts
function resolveGpuAcquisition(acquisition, gpusPerUnit, selection, commitmentMonths) {
  const query = { ...selection.query };
  delete query.commitmentMonths;
  const dimension = acquisition.kind === "purchase" ? "purchase" : acquisition.billingUnit;
  const gpuCount = Number(gpusPerUnit.toString());
  let resolution = resolvePrice(
    {
      ...query,
      dimension,
      ...Number.isSafeInteger(gpuCount) ? { gpusPerUnit: gpuCount } : {},
      billingPeriod: dimension === "purchase" ? "one_time" : dimension === "gpu_hour" ? "hour" : "month",
      ...commitmentMonths.isPositive() ? { commitmentMonths: Number(commitmentMonths.toString()) } : {}
    },
    selection.revisions
  );
  if (resolution.status === "resolved") {
    const conditions = resolution.price.conditions;
    if (conditions.minimumSeats !== void 0 || commitmentMonths.isPositive() && conditions.commitmentMonths === void 0 || acquisition.kind === "purchase" && conditions.commitmentMonths !== void 0)
      resolution = Object.freeze({
        status: "incomplete",
        code: "PRICE_CONDITION_UNSUPPORTED",
        candidateIds: Object.freeze([resolution.price.id])
      });
  }
  const price = resolution.status === "resolved" ? resolution : void 0;
  const rate = price === void 0 ? {} : price.price.conditions.gpusPerUnit === void 0 ? { pricePerGpu: price.rateUsd } : { pricePerUnit: price.rateUsd };
  const common = {
    ...rate,
    ...price === void 0 ? {} : { sourceRef: price.price.id },
    priceResolution: resolution
  };
  return acquisition.kind === "purchase" ? { kind: "purchase", ...common } : {
    kind: "rental",
    billingUnit: acquisition.billingUnit,
    pricingCondition: acquisition.pricingCondition,
    ...common,
    ...price?.price.conditions.commitmentMonths === void 0 ? {} : { commitmentMonths: Decimal.fromInteger(price.price.conditions.commitmentMonths) },
    ...price?.upfrontUsd === void 0 ? {} : { upfrontPerUnit: price.upfrontUsd },
    ...acquisition.billedHoursPerMonth === void 0 ? {} : {
      billedHoursPerMonth: acquisition.billedHoursPerMonth,
      ...(acquisition.billedHoursSourceRef ?? acquisition.sourceRef) === void 0 ? {} : {
        billedHoursSourceRef: acquisition.billedHoursSourceRef ?? acquisition.sourceRef
      }
    }
  };
}

// src/domain/value-objects/cost-boundary.ts
var COST_COMPONENTS = Object.freeze([
  "compute",
  "personnel",
  "software",
  "facility",
  "maintenance"
]);
function buildCostBoundary(calculated, bundled) {
  const overlapping = calculated.filter((component) => bundled.includes(component));
  if (overlapping.length > 0) {
    throw new InvalidArgumentError(
      `같은 비용 요소를 산정 요소와 가격 포함 요소로 동시에 지정할 수 없다: ${overlapping.join(", ")}`
    );
  }
  const statusOf2 = (component) => {
    if (calculated.includes(component)) {
      return "calculated";
    }
    return bundled.includes(component) ? "bundled" : "excluded";
  };
  return Object.freeze({
    compute: statusOf2("compute"),
    personnel: statusOf2("personnel"),
    software: statusOf2("software"),
    facility: statusOf2("facility"),
    maintenance: statusOf2("maintenance")
  });
}

// src/domain/value-objects/gpu-acquisition.ts
var GPU_PRICE_SOURCES = Object.freeze([
  "org_quote",
  "public_list",
  "reference_estimate"
]);

// src/domain/value-objects/gpu-hardware.ts
var GPU_VENDORS = Object.freeze(["nvidia", "amd"]);
var FIELD = "hardwareId";
function normalizeHardwareKey(raw) {
  const [base = ""] = raw.trim().toLowerCase().split("_");
  if (base.length === 0) {
    throw new InvalidInputError(FIELD, `하드웨어 키가 비어 있다: '${raw}'`);
  }
  return base;
}

// src/domain/value-objects/quality-tier.ts
var QUALITY_TIERS = Object.freeze(["basic", "balanced", "flagship"]);
function isQualityTier(value) {
  return QUALITY_TIERS.includes(value);
}
function parseQualityTier(value) {
  if (!isQualityTier(value)) {
    throw new UnknownQualityTierError(value);
  }
  return value;
}
function compareQualityTiers(left, right) {
  const difference = QUALITY_TIERS.indexOf(left) - QUALITY_TIERS.indexOf(right);
  if (difference === 0) {
    return 0;
  }
  return difference < 0 ? -1 : 1;
}
function meetsQualityTier(offered, required2) {
  return compareQualityTiers(offered, required2) >= 0;
}

// src/domain/value-objects/throughput-curve.ts
var FIELD2 = "throughputCurve";
function createThroughputCurve(points) {
  const curve = {
    points: Object.freeze(
      points.toSorted((left, right) => left.interactivity.compare(right.interactivity)).map(({ interactivity, throughput }) => Object.freeze({ interactivity, throughput }))
    )
  };
  validateThroughputCurve(curve);
  return Object.freeze(curve);
}
function validateThroughputCurve(curve) {
  if (curve.points.length === 0) {
    throw new InvalidInputError(FIELD2, "처리량 곡선에는 측정점이 1개 이상 필요하다.");
  }
  curve.points.forEach((point, index) => {
    if (!point.interactivity.isPositive() || !point.throughput.isPositive()) {
      throw new InvalidInputError(
        FIELD2,
        `측정점의 응답 속도와 처리량은 0보다 커야 한다: ${point.interactivity}, ${point.throughput}`
      );
    }
    const previous = curve.points[index - 1];
    if (previous === void 0) {
      return;
    }
    const order = previous.interactivity.compare(point.interactivity);
    if (order === 0) {
      throw new InvalidInputError(
        FIELD2,
        `응답 속도가 같은 측정점이 두 번 있다: ${point.interactivity}`
      );
    }
    if (order > 0) {
      throw new InvalidInputError(FIELD2, "측정점은 응답 속도가 낮은 순서여야 한다.");
    }
    if (point.throughput.compare(previous.throughput) > 0) {
      throw new InvalidInputError(
        FIELD2,
        `응답 속도가 높을수록 처리량이 같거나 낮아야 한다: ${point.interactivity}`
      );
    }
  });
}
function throughputAt(curve, interactivity) {
  const [first, ...rest] = curve.points;
  if (first === void 0 || interactivity.compare(first.interactivity) <= 0) {
    return first?.throughput;
  }
  let lower = first;
  for (const upper of rest) {
    if (interactivity.compare(upper.interactivity) <= 0) {
      return lower.throughput.times(upper.interactivity.minus(interactivity)).plus(upper.throughput.times(interactivity.minus(lower.interactivity))).dividedBy(upper.interactivity.minus(lower.interactivity));
    }
    lower = upper;
  }
  return void 0;
}
function throughputWithinRange(curve, interactivity) {
  const first = curve.points[0];
  if (first === void 0 || interactivity.compare(first.interactivity) < 0) {
    return void 0;
  }
  return throughputAt(curve, interactivity);
}
function maxInteractivityOf(curve) {
  const last = curve.points.at(-1);
  if (last === void 0) {
    throw new InvalidInputError(FIELD2, "처리량 곡선에는 측정점이 1개 이상 필요하다.");
  }
  return last.interactivity;
}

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
function commitmentMonthsOf(condition) {
  return Decimal.fromInteger(COMMITMENT_MONTHS[condition]);
}
var SEAT_BILLINGS = Object.freeze(["monthly", "annual"]);
var SEAT_COMMITMENT_MONTHS = Object.freeze({
  monthly: 0,
  annual: 12
});
var ANNUAL_BILLING_MIN_MONTHS = 12;
function seatBillingOf(condition) {
  return COMMITMENT_MONTHS[condition] >= ANNUAL_BILLING_MIN_MONTHS ? "annual" : "monthly";
}
var READINESS_FIELDS = Object.freeze([
  "staffFte",
  "leadTimeWeeks",
  "commitmentMonths"
]);
function createApiOption(props) {
  const base = validateBase(props, { allowsGpuBasis: false });
  requireOneOf(props.channel, API_CHANNELS, "channel");
  validateTokenPricing(props.pricing);
  if (props.sourceOptionId !== void 0 || props.modelId !== void 0) {
    requireIdentifier(props.sourceOptionId ?? "", "sourceOptionId");
    requireIdentifier(props.modelId ?? "", "modelId");
  }
  if (props.priceSelection !== void 0)
    validatePriceSelectionOwner(
      props.priceSelection,
      props.sourceOptionId ?? props.id,
      props.modelId
    );
  if (props.priceSelection !== void 0 && props.currency !== "USD")
    throw new InvalidInputError("currency", "가격 개정의 계산 통화는 USD여야 한다.");
  const { responseSpeed } = props;
  if (responseSpeed !== void 0) {
    requirePositive(responseSpeed.interactivity, "responseSpeed");
  }
  const { cache, batch } = props.pricing;
  const option = {
    ...props,
    ...base,
    kind: "api",
    ...props.priceSelection === void 0 ? {} : { priceSelection: priceSelectionOf(props.priceSelection) },
    pricing: Object.freeze({
      ...props.pricing,
      ...cache === void 0 ? {} : { cache: Object.freeze({ ...cache }) },
      ...batch === void 0 ? {} : {
        batch: Object.freeze({
          ...batch,
          ...batch.kind !== "prices" || batch.cache === void 0 ? {} : { cache: Object.freeze({ ...batch.cache }) }
        })
      }
    }),
    ...responseSpeed === void 0 ? {} : { responseSpeed: Object.freeze({ ...responseSpeed }) }
  };
  return Object.freeze(option);
}
function createGpuOption(props) {
  const base = validateBase(props, { allowsGpuBasis: true });
  requireOneOf(props.hosting, GPU_HOSTINGS, "hosting");
  validateGpuCapacity(props.capacity);
  validateAcquisition(props.acquisition);
  let acquisition = props.acquisition;
  const priceSelection = props.priceSelection === void 0 ? void 0 : priceSelectionOf(props.priceSelection);
  if (priceSelection !== void 0) {
    validatePriceSelectionOwner(priceSelection, props.id);
    if (props.currency !== "USD")
      throw new InvalidInputError("currency", "가격 개정의 계산 통화는 USD여야 한다.");
    acquisition = resolveGpuAcquisition(
      acquisition,
      props.capacity.gpusPerUnit,
      priceSelection,
      acquisition.kind === "purchase" ? Decimal.ZERO : acquisition.commitmentMonths ?? commitmentMonthsOf(acquisition.pricingCondition)
    );
    validateAcquisition(acquisition);
  }
  if (props.acquisition.kind === "rental" && props.readiness?.commitmentMonths !== void 0) {
    throw new InvalidInputError(
      "readiness.commitmentMonths",
      "임대 대안의 약정 기간은 단가 조건으로 정한다."
    );
  }
  const { throughput, measured } = props.capacity;
  const option = {
    ...props,
    ...base,
    kind: "gpu",
    ...props.hardwareId === void 0 ? {} : { hardwareId: normalizeHardwareKey(props.hardwareId) },
    ...priceSelection === void 0 ? {} : { priceSelection },
    capacity: Object.freeze({
      ...props.capacity,
      ...throughput === void 0 ? {} : { throughput: freezeThroughput(throughput) },
      ...measured === void 0 ? {} : { measured: freezeMeasured(measured) }
    }),
    acquisition: Object.freeze({ ...acquisition })
  };
  return Object.freeze(option);
}
function createSeatOption(props) {
  const base = validateBase(props, { allowsGpuBasis: false });
  validateSeatSubscription(props.subscription);
  const selection = props.priceSelection === void 0 ? void 0 : priceSelectionOf(props.priceSelection);
  let subscription = props.subscription;
  if (selection !== void 0) {
    validatePriceSelectionOwner(selection, props.id);
    if (props.currency !== "USD")
      throw new InvalidInputError("currency", "가격 개정의 계산 통화는 USD여야 한다.");
    let resolution = resolvePrice(
      {
        ...selection.query,
        dimension: "seat_month",
        billingPeriod: subscription.billing === "annual" ? "year" : "month",
        commitmentMonths: subscription.billing === "annual" ? 12 : 1
      },
      selection.revisions
    );
    if (resolution.status === "resolved" && (resolution.price.conditions.upfrontAmount !== void 0 || subscription.billing === "annual" && resolution.price.conditions.billingPeriod !== "year" && resolution.price.conditions.commitmentMonths !== 12)) {
      resolution = Object.freeze({
        status: "incomplete",
        code: "PRICE_CONDITION_UNSUPPORTED",
        candidateIds: Object.freeze([resolution.price.id])
      });
    }
    const minimumSeats = resolution.status === "resolved" && resolution.price.conditions.minimumSeats !== void 0 ? Decimal.fromInteger(resolution.price.conditions.minimumSeats) : subscription.minimumSeats;
    subscription = {
      billing: subscription.billing,
      priceResolution: resolution,
      ...minimumSeats === void 0 ? {} : { minimumSeats },
      ...resolution.status === "resolved" ? { pricePerSeatPerMonth: resolution.rateUsd, sourceRef: resolution.price.id } : {}
    };
    validateSeatSubscription(subscription);
  }
  if (props.readiness?.commitmentMonths !== void 0) {
    throw new InvalidInputError(
      "readiness.commitmentMonths",
      "좌석형 대안의 약정 기간은 결제 방식으로 정한다."
    );
  }
  const option = {
    ...props,
    ...base,
    kind: "seat",
    ...selection === void 0 ? {} : { priceSelection: selection },
    subscription: Object.freeze({ ...subscription })
  };
  return Object.freeze(option);
}
function validateSeatSubscription(subscription) {
  requireOneOf(subscription.billing, SEAT_BILLINGS, "billing");
  if (subscription.pricePerSeatPerMonth !== void 0) {
    requireNonNegative(subscription.pricePerSeatPerMonth, "pricePerSeat");
  }
  if (subscription.minimumSeats !== void 0) {
    requirePositiveInteger(subscription.minimumSeats, "minimumSeats");
  }
}
function freezeThroughput(throughput) {
  const { curve, scaling } = throughput;
  return Object.freeze({
    ...throughput,
    ...curve === void 0 ? {} : { curve: createThroughputCurve(curve.points) },
    ...scaling === void 0 ? {} : { scaling: freezeScaling(scaling) }
  });
}
function freezeMeasured(measured) {
  return Object.freeze({
    ...measured,
    workloads: Object.freeze(
      Object.fromEntries(
        Object.entries(measured.workloads).map(([workloadId, item]) => [
          workloadId,
          Object.freeze({ ...item, curve: createThroughputCurve(item.curve.points) })
        ])
      )
    )
  });
}
function freezeScaling(scaling) {
  const { baseCurve } = scaling;
  return Object.freeze({
    ...scaling,
    ...baseCurve === void 0 ? {} : { baseCurve: createThroughputCurve(baseCurve.points) }
  });
}
function maxResponseSpeedOf(option, workloadId) {
  switch (option.kind) {
    case "api":
      return option.responseSpeed?.interactivity;
    case "gpu": {
      const { measured, throughput } = option.capacity;
      const curve = measured === void 0 ? throughput?.curve : workloadId === void 0 ? void 0 : workloadCurveOf(measured, workloadId)?.curve;
      return curve === void 0 ? void 0 : maxInteractivityOf(curve);
    }
    case "seat":
      return void 0;
  }
}
function workloadCurveOf(measured, workloadId) {
  return Object.hasOwn(measured.workloads, workloadId) ? measured.workloads[workloadId] : void 0;
}
function isHardwareOption(option) {
  return option.kind === "gpu" && option.hardwareId !== void 0;
}
function readinessOf(option) {
  const readiness = option.readiness ?? {};
  return Object.freeze({
    staffFte: statusOf(readiness.staffFte),
    leadTimeWeeks: statusOf(readiness.leadTimeWeeks),
    commitmentMonths: statusOf(pricedCommitmentOf(option) ?? readiness.commitmentMonths)
  });
}
function pricedCommitmentOf(option) {
  const priced = (value, sourceRef) => ({
    value,
    ...sourceRef === void 0 ? {} : { sourceRef }
  });
  if (option.kind === "seat") {
    const { billing, sourceRef } = option.subscription;
    return priced(Decimal.fromInteger(SEAT_COMMITMENT_MONTHS[billing]), sourceRef);
  }
  if (option.kind === "gpu" && option.acquisition.kind === "rental") {
    const { pricingCondition, sourceRef, commitmentMonths } = option.acquisition;
    return priced(commitmentMonths ?? commitmentMonthsOf(pricingCondition), sourceRef);
  }
  return void 0;
}
function statusOf(value) {
  if (value === void 0) {
    return Object.freeze({ status: "unknown" });
  }
  return Object.freeze({
    status: "known",
    value: value.value,
    ...value.sourceRef === void 0 ? {} : { sourceRef: value.sourceRef }
  });
}
function costBoundaryOf(option) {
  return buildCostBoundary(
    ["compute", ...option.recurringCosts.map((item) => item.component)],
    option.bundledComponents
  );
}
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
function validateGpuCapacity(capacity) {
  requireAtLeast(capacity.headroomFactor, Decimal.ONE, "headroomFactor");
  requirePositiveInteger(capacity.gpusPerUnit, "gpusPerUnit");
  if (capacity.throughput !== void 0) {
    requirePositive(capacity.throughput.tokensPerGpuPerMonth, "throughputPerGpu");
    requireOneOf(capacity.throughput.source, THROUGHPUT_SOURCES, "throughputSource");
    if (capacity.throughput.curve !== void 0) {
      validateThroughputCurve(capacity.throughput.curve);
    }
  }
  if (capacity.measured !== void 0) {
    if (capacity.throughput !== void 0) {
      throw new InvalidInputError(
        "measured",
        "업무별 측정 곡선과 공통 처리량을 함께 지정할 수 없다."
      );
    }
    validateMeasuredCapacity(capacity.measured);
  }
}
function validateMeasuredCapacity(measured) {
  requirePositive(measured.utilization, "utilization");
  requireBetween(measured.utilization, Decimal.ZERO, Decimal.ONE, "utilization");
  for (const [workloadId, item] of Object.entries(measured.workloads)) {
    requireIdentifier(workloadId, "measured");
    validateThroughputCurve(item.curve);
    requirePositive(item.operatingPoint, "operatingPoint");
  }
}
function validateAcquisition(acquisition) {
  requireOneOf(acquisition.kind, ["rental", "purchase"], "acquisition");
  if (acquisition.pricePerGpu !== void 0) {
    requireNonNegative(acquisition.pricePerGpu, "pricePerGpu");
  }
  if (acquisition.pricePerUnit !== void 0) {
    requireNonNegative(acquisition.pricePerUnit, "pricePerUnit");
    if (acquisition.pricePerGpu !== void 0) {
      throw new InvalidInputError("pricePerUnit", "GPU 단가와 단위 단가를 함께 지정할 수 없다.");
    }
  }
  if (acquisition.kind === "rental") {
    requireOneOf(acquisition.pricingCondition, RENTAL_PRICING_CONDITIONS, "pricingCondition");
    requireOneOf(acquisition.billingUnit, GPU_BILLING_UNITS, "billingUnit");
    if (acquisition.priceSource !== void 0) {
      requireOneOf(acquisition.priceSource, GPU_PRICE_SOURCES, "priceSource");
    }
    validateRentalTerms(acquisition);
  }
}
function validateRentalTerms(terms) {
  if (terms.commitmentMonths !== void 0)
    requirePositiveInteger(terms.commitmentMonths, "commitmentMonths");
  if (terms.upfrontPerUnit !== void 0) {
    requireNonNegative(terms.upfrontPerUnit, "upfrontPerUnit");
    if (terms.commitmentMonths === void 0)
      throw new InvalidInputError("commitmentMonths", "선납액은 실제 약정 기간이 필요하다.");
  }
  if (terms.billedHoursPerMonth !== void 0) {
    requirePositive(terms.billedHoursPerMonth, "billedHoursPerMonth");
    requireBetween(
      terms.billedHoursPerMonth,
      Decimal.ZERO,
      Decimal.fromInteger(744),
      "billedHoursPerMonth"
    );
  }
}
function validateBase(props, rules) {
  requireIdentifier(props.id, "id");
  requireText(props.name, "name");
  const qualityTier = parseQualityTier(props.qualityTier);
  requireOneOf(props.dataEnvironment, DATA_ENVIRONMENTS, "dataEnvironment");
  if (!isCurrencyCode(props.currency)) {
    throw new InvalidInputError("currency", `ISO 4217 형식이 아닌 통화 코드다: '${props.currency}'`);
  }
  validateRecurringCosts(props.recurringCosts, rules.allowsGpuBasis);
  validateBundledComponents(props.bundledComponents, props.recurringCosts);
  const { readiness } = props;
  if (readiness !== void 0) {
    validateReadiness(readiness);
  }
  return {
    qualityTier,
    recurringCosts: Object.freeze(props.recurringCosts.map((item) => Object.freeze({ ...item }))),
    bundledComponents: Object.freeze([...props.bundledComponents]),
    ...readiness === void 0 ? {} : { readiness: freezeReadiness(readiness) }
  };
}
function validateReadiness(readiness) {
  for (const field of READINESS_FIELDS) {
    const item = readiness[field];
    if (item !== void 0) {
      requireNonNegative(item.value, `readiness.${field}`);
    }
  }
}
function freezeReadiness(readiness) {
  return Object.freeze(
    Object.fromEntries(
      READINESS_FIELDS.flatMap((field) => {
        const item = readiness[field];
        return item === void 0 ? [] : [[field, Object.freeze({ ...item })]];
      })
    )
  );
}
function validateRecurringCosts(items, allowsGpuBasis) {
  const seen = /* @__PURE__ */ new Set();
  for (const item of items) {
    requireOneOf(item.component, RECURRING_COMPONENTS, "recurringCosts");
    requireOneOf(item.basis, RECURRING_COST_BASES, "recurringCosts");
    requireNonNegative(item.amount, "recurringCosts");
    if (!allowsGpuBasis && item.basis === "per_gpu_month") {
      throw new InvalidInputError(
        "recurringCosts",
        "API 대안은 GPU 수 기준 반복 비용을 사용할 수 없다."
      );
    }
    if (seen.has(item.component)) {
      throw new InvalidInputError(
        "recurringCosts",
        `같은 비용 요소의 반복 비용을 두 번 지정할 수 없다: ${item.component}`
      );
    }
    seen.add(item.component);
  }
}
function validateBundledComponents(bundled, recurringCosts) {
  for (const component of bundled) {
    requireOneOf(component, RECURRING_COMPONENTS, "bundledComponents");
    if (recurringCosts.some((item) => item.component === component)) {
      throw new InvalidInputError(
        "bundledComponents",
        `반복 비용으로 산정하는 요소를 가격 포함 요소로 지정할 수 없다: ${component}`
      );
    }
  }
}

// src/domain/value-objects/response-target.ts
var MAX_RESPONSE_OUTPUT_TOKENS = Decimal.fromInteger(1e5);
var MAX_COMPLETION_SECONDS = Decimal.fromInteger(3600);
function createResponseTarget(props) {
  const { outputTokens, completionSeconds } = props;
  requirePositive(outputTokens, "outputTokens");
  requireBetween(outputTokens, Decimal.ZERO, MAX_RESPONSE_OUTPUT_TOKENS, "outputTokens");
  requirePositive(completionSeconds, "completionSeconds");
  requireBetween(completionSeconds, Decimal.ZERO, MAX_COMPLETION_SECONDS, "completionSeconds");
  const target = {
    outputTokens,
    completionSeconds,
    interactivity: outputTokens.dividedBy(completionSeconds)
  };
  return Object.freeze(target);
}

// src/domain/value-objects/units.ts
var TOKENS_PER_MILLION = Decimal.fromInteger(1e6);
var HOURS_PER_MONTH = Decimal.fromInteger(730);
var MONTHS_PER_YEAR = Decimal.fromInteger(12);
var SECONDS_PER_HOUR = Decimal.fromInteger(3600);
var MAX_DAYS_PER_MONTH = Decimal.fromInteger(31);

// src/domain/entities/workload.ts
var DATA_REQUIREMENTS = Object.freeze(["any", "self_managed_only"]);
var USAGE_MODES = Object.freeze(["interactive", "automated"]);
var DEMAND_PROFILE_FIELDS = Object.freeze([
  "requestsPerUserPerDay",
  "inputTokensPerRequest",
  "outputTokensPerRequest",
  "multiplier",
  "workingDaysPerMonth"
]);
function createWorkload(props) {
  requireIdentifier(props.id, "id");
  requireText(props.name, "name");
  const requiredTier = parseQualityTier(props.requiredTier);
  requireOneOf(props.dataRequirement, DATA_REQUIREMENTS, "dataRequirement");
  requireOneOf(props.usageMode, USAGE_MODES, "usageMode");
  validateDemandProfile(props.demandProfile);
  const { responseTarget } = props;
  const workload = {
    ...props,
    requiredTier,
    demandProfile: Object.freeze({ ...props.demandProfile }),
    // 응답 속도는 출력 토큰 수와 완료 시간으로 다시 계산해 두 값과 어긋나지 않게 한다.
    ...responseTarget === void 0 ? {} : { responseTarget: createResponseTarget(responseTarget) }
  };
  return Object.freeze(workload);
}
function validateDemandProfile(profile) {
  requireNonNegative(profile.requestsPerUserPerDay, "requestsPerUserPerDay");
  requireNonNegative(profile.inputTokensPerRequest, "inputTokensPerRequest");
  requireNonNegative(profile.outputTokensPerRequest, "outputTokensPerRequest");
  requirePositive(profile.multiplier, "multiplier");
  requireBetween(
    profile.workingDaysPerMonth,
    Decimal.ZERO,
    MAX_DAYS_PER_MONTH,
    "workingDaysPerMonth"
  );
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

// src/domain/policies/eligibility.ts
var REQUIRED_ENVIRONMENT = Object.freeze({ any: void 0, self_managed_only: "self_managed" });
var SEAT_USAGE_MODE = "interactive";
function evaluateEligibility(workload, option) {
  const violations = [];
  if (!meetsQualityTier(option.qualityTier, workload.requiredTier)) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.tierInsufficient,
      required: workload.requiredTier,
      offered: option.qualityTier
    });
  }
  const requiredEnvironment = REQUIRED_ENVIRONMENT[workload.dataRequirement];
  if (requiredEnvironment !== void 0 && option.dataEnvironment !== requiredEnvironment) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.dataConstraint,
      required: requiredEnvironment,
      offered: option.dataEnvironment
    });
  }
  const target = workload.responseTarget;
  const offered = target === void 0 ? void 0 : maxResponseSpeedOf(option, workload.id);
  if (target !== void 0 && offered !== void 0 && offered.compare(target.interactivity) < 0) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.responseSpeedInsufficient,
      required: target.interactivity,
      offered
    });
  }
  if (option.kind === "seat" && workload.usageMode !== SEAT_USAGE_MODE) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.usageModeUnsupported,
      required: workload.usageMode,
      offered: SEAT_USAGE_MODE
    });
  }
  const measured = option.kind === "gpu" ? option.capacity.measured : void 0;
  if (measured !== void 0 && workloadCurveOf(measured, workload.id) === void 0) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.workloadCurveMissing,
      required: workload.id,
      offered: Object.keys(measured.workloads).join(",")
    });
  }
  if (violations.length > 0) {
    return Object.freeze({
      eligible: false,
      violations: Object.freeze(violations.map((violation) => Object.freeze(violation)))
    });
  }
  const unconfirmed = [
    ...target !== void 0 && offered === void 0 ? [{ code: UNCONFIRMED_CONDITION_CODES.responseSpeed, required: target.interactivity }] : [],
    ...option.kind === "seat" ? [{ code: UNCONFIRMED_CONDITION_CODES.seatUsageLimit }] : []
  ];
  return unconfirmed.length === 0 ? Object.freeze({ eligible: true }) : Object.freeze({
    eligible: true,
    unconfirmed: Object.freeze(unconfirmed.map((condition) => Object.freeze(condition)))
  });
}

// src/domain/value-objects/token-volume.ts
function tokenVolume(input, output) {
  requireNonNegative(input, "inputTokens");
  requireNonNegative(output, "outputTokens");
  const volume = { input, output };
  return Object.freeze(volume);
}
function totalTokens(volume) {
  return volume.input.plus(volume.output);
}
function sumTokenVolumes(volumes) {
  return volumes.reduce(
    (total, volume) => tokenVolume(total.input.plus(volume.input), total.output.plus(volume.output)),
    tokenVolume(Decimal.ZERO, Decimal.ZERO)
  );
}
function splitTokenVolume(total, inputShare) {
  requireBetween(inputShare, Decimal.ZERO, Decimal.ONE, "inputShare");
  const input = total.times(inputShare);
  return tokenVolume(input, total.minus(input));
}
function scaleTokenVolume(volume, factor) {
  requireNonNegative(factor, "factor");
  return tokenVolume(volume.input.times(factor), volume.output.times(factor));
}

// src/domain/services/experiment.ts
var EXPERIMENT_KINDS = Object.freeze([
  "model_routing",
  "context_reduction",
  "prompt_caching",
  "batch_processing",
  "commitment",
  "gpu_operations"
]);
var LOWEST_TIER = QUALITY_TIERS[0];
var NO_DISCOUNT = Object.freeze({
  cacheReadShare: Decimal.ZERO,
  cacheWriteShare: Decimal.ZERO,
  batchShare: Decimal.ZERO
});
function applyExperiments(input, experiments) {
  validateExperiments(input, experiments);
  const ordered = EXPERIMENT_KINDS.flatMap(
    (kind) => experiments.filter((experiment) => experiment.kind === kind)
  );
  const result = ordered.reduce(
    ({ state, scopes }, experiment) => {
      const step2 = applyExperiment(state, experiment);
      return { state: step2.state, scopes: [...scopes, step2.scope] };
    },
    { state: { input, origins: {} }, scopes: [] }
  );
  const application = {
    input: result.state.input,
    origins: Object.freeze({ ...result.state.origins }),
    scopes: Object.freeze(result.scopes)
  };
  return Object.freeze(application);
}
function validateExperiments(input, experiments) {
  const kinds = experiments.map(({ kind }) => kind);
  const duplicate = kinds.find((kind, index) => kinds.indexOf(kind) !== index);
  if (duplicate !== void 0) {
    throw new InvalidInputError("experiments", `같은 종류의 실험을 두 번 지정했다: '${duplicate}'`);
  }
  const workloadIds = new Set(input.workloads.map(({ id }) => id));
  for (const experiment of experiments) {
    const unknown2 = "workloadIds" in experiment ? experiment.workloadIds.find((id) => !workloadIds.has(id)) : void 0;
    if (unknown2 !== void 0) {
      throw new InvalidInputError(
        "workloadIds",
        `정의되지 않은 업무를 실험 범위에 지정했다: '${unknown2}'`
      );
    }
  }
}
function applyExperiment(state, experiment) {
  switch (experiment.kind) {
    case "model_routing":
      return applyModelRouting(state, experiment);
    case "context_reduction":
      return applyContextReduction(state, experiment);
    case "prompt_caching":
      return applyPromptCaching(state, experiment);
    case "batch_processing":
      return applyBatchProcessing(state, experiment);
    case "commitment":
      return applyCommitment(state, experiment);
    case "gpu_operations":
      return applyGpuOperations(state, experiment);
  }
}
function skipRuleOf(input, target) {
  switch (target.kind) {
    case "model_routing":
      return target.routedOptionId === void 0 ? (_workload, option) => option.kind === "seat" ? skip("seatOption") : void 0 : routingSkipRule(routedOptionOf(input, target.routedOptionId));
    case "context_reduction":
      return (_workload, option) => option.kind === "seat" ? skip("seatOption") : void 0;
    case "prompt_caching":
      return (_workload, option) => {
        if (option.kind !== "api") {
          return skip(option.kind === "seat" ? "seatOption" : "gpuOption");
        }
        return option.pricing.cache === void 0 && option.priceSelection === void 0 ? skip("noCachePricing") : void 0;
      };
    case "batch_processing":
      return (workload, option) => {
        if (workload.usageMode === "interactive") {
          return skip("interactiveWorkload");
        }
        if (workload.responseTarget !== void 0) {
          return skip("responseTarget");
        }
        if (option.kind !== "api") {
          return skip(option.kind === "seat" ? "seatOption" : "gpuOption");
        }
        return option.pricing.batch === void 0 && option.priceSelection === void 0 ? skip("noBatchPricing") : void 0;
      };
    case "commitment":
      return (_workload, option) => {
        if (option.kind === "api") {
          return skip("apiOption");
        }
        if (isHardwareOption(option)) {
          return skip("hardwareOption");
        }
        return option.kind === "gpu" && option.acquisition.kind === "purchase" ? skip("purchaseOption") : void 0;
      };
    case "gpu_operations":
      return (_workload, option) => {
        if (option.kind === "gpu") {
          return void 0;
        }
        return skip(option.kind === "api" ? "apiOption" : "seatOption");
      };
  }
}
function routingSkipRule(routed) {
  return (workload, option) => {
    if (option.kind === "seat") {
      return skip("seatOption");
    }
    if (option.id === routed.id) {
      return skip("sameOption");
    }
    if (compareQualityTiers(routed.qualityTier, option.qualityTier) >= 0) {
      return skip("notLowerTier");
    }
    const eligibility = evaluateEligibility({ ...workload, requiredTier: LOWEST_TIER }, routed);
    return eligibility.eligible ? void 0 : Object.freeze({
      reason: EXPERIMENT_SKIP_REASONS.routedOptionIneligible,
      violations: Object.freeze(eligibility.violations.map(({ code }) => code))
    });
  };
}
function applyModelRouting(state, experiment) {
  const { topShare } = experiment;
  requireBetween(topShare, Decimal.ZERO, Decimal.ONE, "topShare");
  if (topShare.equals(Decimal.ONE)) {
    throw new InvalidInputError("topShare", "상위 모델 비중은 1보다 작아야 한다.");
  }
  const routed = routedOptionOf(state.input, experiment.routedOptionId);
  const { applied, skipped } = partition(state, experiment.workloadIds, routingSkipRule(routed));
  const routedShare = Decimal.ONE.minus(topShare);
  const usedIds = new Set(state.input.workloads.map(({ id }) => id));
  const pairs = applied.map((workload) => {
    const routedId = uniqueId(`${workload.id}-routed`, usedIds);
    usedIds.add(routedId);
    return { workload, routedId };
  });
  const splits = new Map(pairs.map(({ workload, routedId }) => [workload.id, routedId]));
  const { input } = state;
  const next = {
    ...input,
    options: routed.kind !== "gpu" || routed.capacity.measured === void 0 ? input.options : input.options.map((option) => {
      if (option.id !== routed.id) return option;
      const measured = routed.capacity.measured;
      const aliases = pairs.flatMap(({ workload, routedId }) => {
        const curve = workloadCurveOf(measured, workload.id);
        return curve === void 0 ? [] : [[routedId, curve]];
      });
      return createGpuOption({
        ...routed,
        capacity: {
          ...routed.capacity,
          measured: {
            ...measured,
            workloads: { ...measured.workloads, ...Object.fromEntries(aliases) }
          }
        }
      });
    }),
    workloads: Object.freeze(
      input.workloads.flatMap((workload) => {
        const routedId = splits.get(workload.id);
        return routedId === void 0 ? [workload] : [workload, routedWorkload(workload, routedId, routed.qualityTier)];
      })
    ),
    demands: Object.freeze(
      input.demands.flatMap((demand) => {
        const routedId = splits.get(demand.workloadId);
        if (routedId === void 0) return [demand];
        const topRequests = demand.monthlyRequests?.times(topShare);
        return [
          {
            ...demand,
            monthly: scaleTokenVolume(demand.monthly, topShare),
            ...topRequests === void 0 ? {} : { monthlyRequests: topRequests }
          },
          {
            ...demand,
            workloadId: routedId,
            monthly: scaleTokenVolume(demand.monthly, routedShare),
            ...topRequests === void 0 ? {} : { monthlyRequests: demand.monthlyRequests.minus(topRequests) }
          }
        ];
      })
    ),
    selection: Object.freeze({
      ...input.selection,
      ...Object.fromEntries([...splits.values()].map((routedId) => [routedId, routed.id]))
    })
  };
  const impacts = pairs.flatMap(
    ({ workload, routedId }) => routingImpacts(workload, routed, routedShare, routedId)
  );
  return step(
    {
      input: next,
      origins: {
        ...state.origins,
        ...Object.fromEntries([...splits].map(([workloadId, routedId]) => [routedId, workloadId]))
      }
    },
    "model_routing",
    applied,
    skipped,
    impacts
  );
}
function routedWorkload(workload, id, offered) {
  const requiredTier = compareQualityTiers(offered, workload.requiredTier) < 0 ? offered : workload.requiredTier;
  return createWorkload({ ...workload, id, requiredTier });
}
function routingImpacts(workload, routed, routedShare, routedId) {
  const eligibility = evaluateEligibility(
    routedWorkload(workload, routedId, routed.qualityTier),
    routed
  );
  const unconfirmed = eligibility.eligible ? eligibility.unconfirmed ?? [] : [];
  return [
    ...compareQualityTiers(routed.qualityTier, workload.requiredTier) < 0 ? [
      {
        code: EXPERIMENT_IMPACT_CODES.qualityTierBelowRequired,
        workloadId: workload.id,
        share: routedShare,
        required: workload.requiredTier,
        offered: routed.qualityTier
      }
    ] : [],
    ...unconfirmed.some(({ code }) => code === UNCONFIRMED_CONDITION_CODES.responseSpeed) ? [{ code: EXPERIMENT_IMPACT_CODES.responseSpeedUnconfirmed, workloadId: workload.id }] : []
  ];
}
function applyContextReduction(state, experiment) {
  const { reduction } = experiment;
  requireBetween(reduction, Decimal.ZERO, Decimal.ONE, "reduction");
  if (reduction.isZero() || reduction.equals(Decimal.ONE)) {
    throw new InvalidInputError("reduction", "입력 토큰 감소율은 0보다 크고 1보다 작아야 한다.");
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment)
  );
  const appliedIds = new Set(applied.map(({ id }) => id));
  const kept = Decimal.ONE.minus(reduction);
  const input = {
    ...state.input,
    workloads: Object.freeze(
      state.input.workloads.map(
        (workload) => appliedIds.has(workload.id) ? createWorkload({
          ...workload,
          demandProfile: {
            ...workload.demandProfile,
            inputTokensPerRequest: workload.demandProfile.inputTokensPerRequest.times(kept)
          }
        }) : workload
      )
    ),
    demands: Object.freeze(
      state.input.demands.map(
        (demand) => appliedIds.has(demand.workloadId) ? {
          ...demand,
          monthly: tokenVolume(demand.monthly.input.times(kept), demand.monthly.output)
        } : demand
      )
    )
  };
  return step({ ...state, input }, "context_reduction", applied, skipped);
}
function applyPromptCaching(state, experiment) {
  const { readShare, writeShare } = experiment;
  requireBetween(readShare, Decimal.ZERO, Decimal.ONE, "readShare");
  requireBetween(writeShare, Decimal.ZERO, Decimal.ONE, "writeShare");
  if (readShare.plus(writeShare).compare(Decimal.ONE) > 0) {
    throw new InvalidInputError(
      "cacheShares",
      `캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다: ${readShare}, ${writeShare}`
    );
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment)
  );
  return step(
    withBilling(state, applied, (billing) => ({
      ...billing,
      cacheReadShare: readShare,
      cacheWriteShare: writeShare
    })),
    "prompt_caching",
    applied,
    skipped
  );
}
function applyBatchProcessing(state, experiment) {
  const { share } = experiment;
  requireBetween(share, Decimal.ZERO, Decimal.ONE, "share");
  if (share.isZero()) {
    throw new InvalidInputError("share", "배치 비중은 0보다 커야 한다.");
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment)
  );
  return step(
    withBilling(state, applied, (billing) => ({ ...billing, batchShare: share })),
    "batch_processing",
    applied,
    skipped
  );
}
function withBilling(state, applied, update) {
  const billing = state.input.apiBilling ?? {};
  return {
    ...state,
    input: {
      ...state.input,
      apiBilling: Object.freeze({
        ...billing,
        ...Object.fromEntries(
          applied.map(({ id }) => [
            id,
            Object.freeze(
              update((Object.hasOwn(billing, id) ? billing[id] : void 0) ?? NO_DISCOUNT)
            )
          ])
        )
      })
    }
  };
}
function applyCommitment(state, experiment) {
  const repriced = new Map(experiment.repricedOptions.map((option) => [option.id, option]));
  const options = state.input.options.map((option) => {
    const next2 = repriced.get(option.id);
    if (option.kind === "gpu" && option.acquisition.kind === "rental" && !isHardwareOption(option)) {
      if (next2?.kind !== "gpu" || next2.acquisition.kind !== "rental") {
        throw missingRepriced(option.id);
      }
      return createGpuOption({ ...option, acquisition: next2.acquisition });
    }
    if (option.kind === "seat") {
      if (next2?.kind !== "seat") {
        throw missingRepriced(option.id);
      }
      return createSeatOption({ ...option, subscription: next2.subscription });
    }
    return option;
  });
  const next = { ...state.input, options: Object.freeze(options) };
  const { applied, skipped } = partition(state, void 0, skipRuleOf(next, experiment));
  const impacts = selectedOptions(next, applied).map((option) => {
    const commitment = readinessOf(option).commitmentMonths;
    return {
      code: EXPERIMENT_IMPACT_CODES.commitmentMonths,
      optionId: option.id,
      months: commitment.status === "known" ? commitment.value : Decimal.ZERO
    };
  });
  return step({ ...state, input: next }, "commitment", applied, skipped, impacts);
}
function missingRepriced(optionId) {
  return new InvalidInputError(
    "repricedOptions",
    `새 단가 조건으로 만든 대안에 같은 종류의 대안이 없다: '${optionId}'`
  );
}
function applyGpuOperations(state, experiment) {
  const { utilization, headroomFactor } = experiment;
  if (utilization === void 0 && headroomFactor === void 0) {
    throw new InvalidInputError("gpuOperations", "가동률이나 여유율 중 하나 이상을 지정해야 한다.");
  }
  if (utilization !== void 0) {
    requireUtilization(utilization.target);
    requireUtilization(utilization.base);
  }
  if (headroomFactor !== void 0) {
    requireAtLeast(headroomFactor, Decimal.ONE, "headroomFactor");
  }
  const options = state.input.options.map(
    (option) => option.kind === "gpu" ? createGpuOption({ ...option, capacity: operatedCapacity(option.capacity, experiment) }) : option
  );
  const next = { ...state.input, options: Object.freeze(options) };
  const { applied, skipped } = partition(state, void 0, skipRuleOf(next, experiment));
  const impacts = [
    ...applied.length > 0 && utilization !== void 0 && utilization.target.compare(utilization.base) > 0 ? [
      {
        code: EXPERIMENT_IMPACT_CODES.utilizationIncreased,
        from: utilization.base,
        to: utilization.target
      }
    ] : [],
    ...headroomFactor === void 0 ? [] : selectedOptions(state.input, applied).flatMap(
      (option) => option.kind === "gpu" && headroomFactor.compare(option.capacity.headroomFactor) < 0 ? [
        {
          code: EXPERIMENT_IMPACT_CODES.headroomReduced,
          optionId: option.id,
          from: option.capacity.headroomFactor,
          to: headroomFactor
        }
      ] : []
    )
  ];
  return step({ ...state, input: next }, "gpu_operations", applied, skipped, impacts);
}
function requireUtilization(value) {
  requireBetween(value, Decimal.ZERO, Decimal.ONE, "utilization");
  if (value.isZero()) {
    throw new InvalidInputError("utilization", "가동률은 0보다 커야 한다.");
  }
}
function operatedCapacity(capacity, experiment) {
  const { utilization, headroomFactor } = experiment;
  const { throughput, measured, headroomFactorSourceRef, ...fixed } = capacity;
  const sourceRef = headroomFactor === void 0 ? headroomFactorSourceRef : experiment.headroomFactorSourceRef;
  return {
    ...fixed,
    headroomFactor: headroomFactor ?? capacity.headroomFactor,
    ...sourceRef === void 0 ? {} : { headroomFactorSourceRef: sourceRef },
    ...throughput === void 0 ? {} : {
      throughput: utilization === void 0 ? throughput : scaledThroughput(throughput, utilization)
    },
    ...measured === void 0 ? {} : {
      measured: utilization === void 0 ? measured : operatedMeasurement(measured, utilization)
    }
  };
}
function operatedMeasurement(measured, utilization) {
  if (utilization.target.equals(measured.utilization)) {
    return measured;
  }
  return {
    workloads: measured.workloads,
    utilization: utilization.target,
    ...utilization.targetSourceRef === void 0 ? {} : { utilizationSourceRef: utilization.targetSourceRef }
  };
}
function scaledThroughput(throughput, utilization) {
  if (utilization.target.equals(utilization.base)) {
    return throughput;
  }
  const scale2 = (value) => value.times(utilization.target).dividedBy(utilization.base);
  const { sourceRef, curve, ...rest } = throughput;
  return {
    ...rest,
    tokensPerGpuPerMonth: scale2(throughput.tokensPerGpuPerMonth),
    source: "estimated",
    scaling: {
      baseTokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
      ...sourceRef === void 0 ? {} : { baseSourceRef: sourceRef },
      ...curve === void 0 ? {} : { baseCurve: curve },
      baseUtilization: utilization.base,
      ...utilization.baseSourceRef === void 0 ? {} : { baseUtilizationSourceRef: utilization.baseSourceRef },
      targetUtilization: utilization.target,
      ...utilization.targetSourceRef === void 0 ? {} : { targetSourceRef: utilization.targetSourceRef }
    },
    ...curve === void 0 ? {} : {
      curve: createThroughputCurve(
        curve.points.map(({ interactivity, throughput: value }) => ({
          interactivity,
          throughput: scale2(value)
        }))
      )
    }
  };
}
function partition(state, workloadIds, skipOf) {
  const { input, origins } = state;
  const originOf = (id) => (Object.hasOwn(origins, id) ? origins[id] : void 0) ?? id;
  const inScope = input.workloads.filter(
    ({ id }) => workloadIds === void 0 || workloadIds.includes(originOf(id))
  );
  const evaluated = inScope.map((workload) => ({
    workload,
    skip: skipOf(workload, selectedOptionOf(input, workload.id))
  }));
  return {
    applied: evaluated.flatMap(({ workload, skip: skip2 }) => skip2 === void 0 ? [workload] : []),
    skipped: evaluated.flatMap(
      ({ workload, skip: skip2 }) => skip2 === void 0 ? [] : [Object.freeze({ workloadId: workload.id, ...skip2 })]
    )
  };
}
function step(state, kind, applied, skipped, impacts = []) {
  const scope = {
    kind,
    applied: Object.freeze(applied.map(({ id }) => id)),
    skipped: Object.freeze([...skipped]),
    impacts: Object.freeze(impacts.map((impact) => Object.freeze(impact)))
  };
  return { state, scope: Object.freeze(scope) };
}
function skip(reason2) {
  return Object.freeze({ reason: EXPERIMENT_SKIP_REASONS[reason2] });
}
function selectedOptionOf(input, workloadId) {
  const optionId = Object.hasOwn(input.selection, workloadId) ? input.selection[workloadId] : void 0;
  const option = input.options.find(({ id }) => id === optionId);
  if (option === void 0) {
    throw new InvalidInputError("selection", `업무가 선택한 대안이 없다: '${workloadId}'`);
  }
  return option;
}
function selectedOptions(input, applied) {
  const optionIds = new Set(applied.map(({ id }) => selectedOptionOf(input, id).id));
  return input.options.filter(({ id }) => optionIds.has(id));
}
function routedOptionOf(input, optionId) {
  const option = input.options.find(({ id }) => id === optionId);
  if (option === void 0) {
    throw new InvalidInputError("routedOptionId", `정의되지 않은 대안이다: '${optionId}'`);
  }
  if (option.kind === "seat") {
    throw new InvalidInputError(
      "routedOptionId",
      `좌석형 대안은 요청 단위로 나눠 처리할 수 없다: '${optionId}'`
    );
  }
  return option;
}
function uniqueId(base, usedIds) {
  if (!usedIds.has(base)) {
    return base;
  }
  let suffix = 2;
  while (usedIds.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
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
function costEvidenceInput(name, cost2) {
  return cost2.status === "calculated" ? evidenceInput(name, cost2.value.amount, cost2.value.currency) : evidenceInput(name, null);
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

// src/domain/services/throughput.ts
function monthlyThroughputOf(input) {
  const { tokensPerSecondPerGpu, utilization, utilizationSourceRef } = input;
  requirePositive(tokensPerSecondPerGpu, "tokensPerSecondPerGpu");
  requirePositive(utilization, "utilization");
  requireBetween(utilization, Decimal.ZERO, Decimal.ONE, "utilization");
  const result = {
    tokensPerGpuPerMonth: tokensPerSecondPerGpu.times(SECONDS_PER_HOUR).times(HOURS_PER_MONTH).times(utilization).floor(),
    evidence: createEvidence(
      FORMULA_IDS.monthlyThroughput,
      [
        evidenceInput("tokensPerSecondPerGpu", tokensPerSecondPerGpu, "tokens/s"),
        evidenceInput("utilization", utilization, "ratio", utilizationSourceRef)
      ],
      [
        { code: ASSUMPTION_CODES.secondsPerHour, value: SECONDS_PER_HOUR.toString() },
        { code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() }
      ]
    )
  };
  return Object.freeze(result);
}

// src/domain/services/gpu-sizing.ts
var EXACT_SCALE = Decimal.fromInteger(10n ** 12n);
var HALF = Decimal.parse("0.5");
function sizeGpus(input) {
  validateLoads(input.loads);
  validateGpuCapacity(input.capacity);
  const { throughput, measured } = input.capacity;
  if (measured !== void 0) {
    return sizeByWorkloadCurves(input, measured);
  }
  const hasTargets = input.loads.some(({ responseTarget }) => responseTarget !== void 0);
  return throughput?.curve !== void 0 && hasTargets ? sizeByResponseSpeed(input, throughput, throughput.curve) : sizeByFlatThroughput(input, hasTargets);
}
function sizeByFlatThroughput(input, hasTargets) {
  const { headroomFactor, gpusPerUnit, throughput } = input.capacity;
  const monthlyTokens = totalOf(input.loads);
  const assumptions = [
    ...throughput === void 0 ? [] : [{ code: ASSUMPTION_CODES.throughputSource, value: throughput.source }],
    ...hasTargets ? [{ code: ASSUMPTION_CODES.responseSpeed, value: "unconfirmed" }] : []
  ];
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizing,
    [
      evidenceInput("monthlyTokens", monthlyTokens, "tokens/month"),
      headroomInput(input.capacity),
      evidenceInput(
        "throughputPerGpu",
        throughput?.tokensPerGpuPerMonth ?? null,
        "tokens/GPU-month",
        throughput?.sourceRef
      ),
      ...scalingInputs(throughput?.scaling),
      unitInput(input.capacity)
    ],
    assumptions
  );
  if (monthlyTokens.isZero()) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence);
  }
  if (throughput === void 0) {
    return unknownSizing(REASON_CODES.missingThroughput, ["throughputPerGpu"], evidence);
  }
  return sizeGroups(
    [{ load: monthlyTokens.times(headroomFactor), throughput: throughput.tokensPerGpuPerMonth }],
    gpusPerUnit,
    evidence
  );
}
function sizeByResponseSpeed(input, throughput, curve) {
  const { headroomFactor, gpusPerUnit } = input.capacity;
  const { scaling } = throughput;
  const resolved = input.loads.map((load) => ({
    load,
    throughput: throughputFor(load, throughput.tokensPerGpuPerMonth, curve)
  }));
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizingByResponseSpeed,
    [
      ...resolved.flatMap(({ load, throughput: applied }) => [
        evidenceInput(`monthlyTokens:${load.key}`, load.monthlyTokens, "tokens/month"),
        ...load.responseTarget === void 0 ? [] : [
          evidenceInput(
            `responseSpeed:${load.key}`,
            load.responseTarget.interactivity,
            "tokens/s/user"
          )
        ],
        evidenceInput(
          `throughputPerGpu:${load.key}`,
          applied ?? null,
          "tokens/GPU-month",
          throughput.sourceRef
        ),
        ...scaling === void 0 ? [] : [
          evidenceInput(
            `baseThroughputPerGpu:${load.key}`,
            throughputFor(load, scaling.baseTokensPerGpuPerMonth, scaling.baseCurve) ?? null,
            "tokens/GPU-month",
            scaling.baseSourceRef
          )
        ]
      ]),
      ...utilizationInputs(scaling),
      headroomInput(input.capacity),
      unitInput(input.capacity)
    ],
    [{ code: ASSUMPTION_CODES.throughputSource, value: throughput.source }]
  );
  const demanding = resolved.filter(({ load }) => load.monthlyTokens.isPositive());
  if (demanding.length === 0) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence);
  }
  const supported = demanding.flatMap(
    ({ load, throughput: applied }) => applied === void 0 ? [] : [{ load, throughput: applied }]
  );
  if (supported.length < demanding.length) {
    return unknownSizing(REASON_CODES.responseSpeedUnsupported, ["throughputCurve"], evidence);
  }
  return sizeGroups(groupByThroughput(supported, headroomFactor), gpusPerUnit, evidence);
}
function sizeByWorkloadCurves(input, measured) {
  const { headroomFactor, gpusPerUnit } = input.capacity;
  const resolved = input.loads.map((load) => curveLoadOf(load, measured));
  const demanding = resolved.filter(({ load }) => load.monthlyTokens.isPositive());
  const approximated = demanding.some(({ curve }) => curve?.approximated === true);
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizingByWorkloadCurve,
    [
      ...resolved.flatMap(({ load, curve, operatingPoint, tokensPerSecond, throughput }) => [
        evidenceInput(`monthlyTokens:${load.key}`, load.monthlyTokens, "tokens/month"),
        evidenceInput(`operatingPoint:${load.key}`, operatingPoint ?? null, "tokens/s/user"),
        evidenceInput(
          `tokensPerSecondPerGpu:${load.key}`,
          tokensPerSecond ?? null,
          "tokens/s",
          curve?.sourceRef
        ),
        evidenceInput(`throughputPerGpu:${load.key}`, throughput ?? null, "tokens/GPU-month")
      ]),
      evidenceInput("utilization", measured.utilization, "ratio", measured.utilizationSourceRef),
      headroomInput(input.capacity),
      unitInput(input.capacity)
    ],
    [
      { code: ASSUMPTION_CODES.throughputSource, value: "measured" },
      { code: ASSUMPTION_CODES.secondsPerHour, value: SECONDS_PER_HOUR.toString() },
      { code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() },
      { code: ASSUMPTION_CODES.lengthMatch, value: approximated ? "nearest_scenario" : "exact" }
    ]
  );
  if (demanding.length === 0) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence);
  }
  if (demanding.some(({ curve, throughput }) => curve === void 0 || throughput?.isZero())) {
    return unknownSizing(REASON_CODES.missingThroughput, ["throughputCurve"], evidence);
  }
  const supported = demanding.flatMap(
    ({ load, throughput }) => throughput === void 0 ? [] : [{ load, throughput }]
  );
  if (supported.length < demanding.length) {
    return unknownSizing(REASON_CODES.responseSpeedUnsupported, ["throughputCurve"], evidence);
  }
  return sizeGroups(groupByThroughput(supported, headroomFactor), gpusPerUnit, evidence);
}
function measuredThroughputOf(measured, loads) {
  validateLoads(loads);
  const demanding = loads.filter(({ monthlyTokens }) => monthlyTokens.isPositive());
  const supported = demanding.flatMap((load) => {
    const { throughput } = curveLoadOf(load, measured);
    return throughput === void 0 || throughput.isZero() ? [] : [{ load, throughput }];
  });
  if (supported.length === 0 || supported.length < demanding.length) {
    return void 0;
  }
  const groups = groupByThroughput(supported, Decimal.ONE);
  const [first] = groups;
  if (first !== void 0 && groups.length === 1) {
    return first.throughput;
  }
  const tokens = groups.reduce((sum, { load }) => sum.plus(load), Decimal.ZERO);
  const gpuMonths = groups.reduce(
    (sum, { load, throughput }) => sum.plus(load.dividedBy(throughput)),
    Decimal.ZERO
  );
  return tokens.dividedBy(gpuMonths).plus(HALF).floor();
}
function curveLoadOf(load, measured) {
  const curve = workloadCurveOf(measured, load.key);
  if (curve === void 0) {
    return { load };
  }
  const operatingPoint = load.responseTarget?.interactivity ?? curve.operatingPoint;
  const tokensPerSecond = throughputWithinRange(curve.curve, operatingPoint);
  if (tokensPerSecond === void 0) {
    return { load, curve, operatingPoint };
  }
  const { tokensPerGpuPerMonth } = monthlyThroughputOf({
    tokensPerSecondPerGpu: tokensPerSecond,
    utilization: measured.utilization
  });
  return { load, curve, operatingPoint, tokensPerSecond, throughput: tokensPerGpuPerMonth };
}
function headroomInput(capacity) {
  return evidenceInput(
    "headroomFactor",
    capacity.headroomFactor,
    "factor",
    capacity.headroomFactorSourceRef
  );
}
function unitInput(capacity) {
  return evidenceInput(
    "gpusPerUnit",
    capacity.gpusPerUnit,
    "GPUs/unit",
    capacity.gpusPerUnitSourceRef
  );
}
function throughputFor(load, flat, curve) {
  if (load.responseTarget === void 0) {
    return flat;
  }
  return curve === void 0 ? void 0 : throughputAt(curve, load.responseTarget.interactivity);
}
function scalingInputs(scaling) {
  if (scaling === void 0) {
    return [];
  }
  return [
    evidenceInput(
      "baseThroughputPerGpu",
      scaling.baseTokensPerGpuPerMonth,
      "tokens/GPU-month",
      scaling.baseSourceRef
    ),
    ...utilizationInputs(scaling)
  ];
}
function utilizationInputs(scaling) {
  if (scaling === void 0) {
    return [];
  }
  return [
    evidenceInput(
      "baseUtilization",
      scaling.baseUtilization,
      "ratio",
      scaling.baseUtilizationSourceRef
    ),
    evidenceInput("targetUtilization", scaling.targetUtilization, "ratio", scaling.targetSourceRef)
  ];
}
function groupByThroughput(loads, headroomFactor) {
  const groups = /* @__PURE__ */ new Map();
  for (const { load, throughput } of loads) {
    const key = throughput.toString();
    const group = groups.get(key);
    groups.set(key, {
      throughput,
      tokens: (group?.tokens ?? Decimal.ZERO).plus(load.monthlyTokens)
    });
  }
  return [...groups.values()].map(({ throughput, tokens }) => ({
    load: tokens.times(headroomFactor),
    throughput
  }));
}
function sizeGroups(groups, gpusPerUnit, evidence) {
  const exactGpus = groups.reduce(
    (sum, { load, throughput }) => sum.plus(load.dividedBy(throughput)),
    Decimal.ZERO
  );
  return calculatedSizing(exactGpus, requiredGpusFor(groups, exactGpus), gpusPerUnit, evidence);
}
function requiredGpusFor(groups, exactGpus) {
  const ceiling = exactGpus.ceil();
  if (!canServe(groups, ceiling)) {
    return ceiling.plus(Decimal.ONE);
  }
  const fewer = ceiling.minus(Decimal.ONE);
  return !fewer.isNegative() && canServe(groups, fewer) ? fewer : ceiling;
}
function canServe(groups, gpus) {
  const scaled = groups.map(({ load, throughput }) => ({
    load: load.times(EXACT_SCALE),
    throughput: throughput.times(EXACT_SCALE)
  }));
  const common = scaled.reduce((product, { throughput }) => product.times(throughput), Decimal.ONE);
  const demand = scaled.reduce(
    (sum, { load, throughput }) => sum.plus(load.times(common.dividedBy(throughput))),
    Decimal.ZERO
  );
  return demand.compare(gpus.times(common)) <= 0;
}
function validateLoads(loads) {
  const keys = /* @__PURE__ */ new Set();
  for (const load of loads) {
    requireIdentifier(load.key, "loads");
    requireNonNegative(load.monthlyTokens, "monthlyTokens");
    if (keys.has(load.key)) {
      throw new InvalidInputError("loads", `같은 키의 부하가 두 번 있다: '${load.key}'`);
    }
    keys.add(load.key);
  }
}
function totalOf(loads) {
  return loads.reduce((sum, { monthlyTokens }) => sum.plus(monthlyTokens), Decimal.ZERO);
}
function unknownSizing(reasonCode, missingFields, evidence) {
  const sizing = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    evidence
  };
  return Object.freeze(sizing);
}
function calculatedSizing(exactGpus, requiredGpus, gpusPerUnit, evidence) {
  const units = requiredGpus.dividedBy(gpusPerUnit).ceil();
  const sizing = {
    status: "calculated",
    exactGpus,
    requiredGpus,
    units,
    provisionedGpus: units.times(gpusPerUnit),
    evidence
  };
  return Object.freeze(sizing);
}

// src/domain/services/hardware-comparison.ts
var MILLION = Decimal.fromInteger(1e6);

// src/application/dtos/scenario-input.ts
var SCENARIO_SCHEMA_VERSION = 4;
var BASE_SCENARIO_SCHEMA_VERSION = 3;
var REFERENCE_SCENARIO_SCHEMA_VERSION = 5;
var DECISION_SCENARIO_SCHEMA_VERSION = 6;
var MAX_API_OPTIONS = 50;
var REFERENCE_CONTRACT_POLICIES = Object.freeze([
  "public_only",
  "contract_required",
  "contract_then_public"
]);
var FX_SELECTION_PROVIDERS = Object.freeze(["ECB", "organization"]);
var HARDWARE_OPTION_HOSTINGS = Object.freeze(["hyperscaler", "neocloud"]);
var MAX_HARDWARE_OPTIONS = 20;
var BUDGET_MODES = ["total", "periods"];
var MAX_THROUGHPUT_CURVE_POINTS = 64;
var EXPERIMENT_SETTING_KEYS = Object.freeze({
  model_routing: "modelRouting",
  context_reduction: "contextReduction",
  prompt_caching: "promptCaching",
  batch_processing: "batchProcessing",
  commitment: "commitment",
  gpu_operations: "gpuOperations"
});
var EXPERIMENT_EXAMPLE_VALUES = Object.freeze({
  model_routing: { topShare: "0.3" },
  context_reduction: { reduction: "0.2" },
  prompt_caching: { readShare: "0.5", writeShare: "0.1" },
  batch_processing: { share: "0.5" },
  gpu_operations: { utilization: "0.85", headroomFactor: "1.1" }
});
function scenarioSchemaVersionOf(input) {
  if ((input.apiOptions?.length ?? 0) > 0 || Object.values(input.adoptedImprovements ?? {}).some((rule) => rule?.enabled === true) || (input.references?.modelPerformanceSelections?.length ?? 0) > 0)
    return DECISION_SCENARIO_SCHEMA_VERSION;
  return input.references !== void 0 ? REFERENCE_SCENARIO_SCHEMA_VERSION : (input.hardwareOptions?.length ?? 0) > 0 ? SCENARIO_SCHEMA_VERSION : BASE_SCENARIO_SCHEMA_VERSION;
}

// src/application/tca/documents.ts
var TCA_ENGINE_VERSION = "tca-1.0.0";

// src/application/engine-version.ts
var ENGINE_VERSION = "1.3.0";
var DECISION_ENGINE_VERSION = "2.0.0";
function engineVersionOf(input) {
  if (input.schemaVersion === 7) return TCA_ENGINE_VERSION;
  return scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION ? DECISION_ENGINE_VERSION : ENGINE_VERSION;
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

// src/application/dtos/result-document.ts
var RESULT_DOCUMENT_FORMAT = "ai-cost-dashboard/result";
var RESULT_DOCUMENT_VERSION = 1;
var DECISION_RESULT_DOCUMENT_VERSION = 2;

// src/application/scenario/normalize-scenario-input.ts
function normalizeScenarioBase(input) {
  const hardwareOptions = input.hardwareOptions ?? [];
  const schemaVersion = scenarioSchemaVersionOf(input);
  const adoptedImprovements = normalizeAdoptedImprovements(input.adoptedImprovements);
  return {
    schemaVersion,
    releaseId: input.releaseId,
    workloadSetId: input.workloadSetId,
    pricingCondition: input.pricingCondition,
    periods: input.periods.map((period) => ({
      periodId: period.periodId,
      employees: normalizeDecimal(period.employees)
    })).toSorted((left, right) => compareText(left.periodId, right.periodId)),
    workloads: input.workloads.map((workload) => ({
      workloadId: workload.workloadId,
      requiredTier: workload.requiredTier,
      dataRequirement: workload.dataRequirement,
      ...normalizePeriodValues("participationRates", workload.participationRates),
      ...normalizePeriodValues("users", workload.users),
      ...normalizeDemand(workload.demand),
      ...normalizeResponseTarget(workload.responseTarget)
    })).toSorted((left, right) => compareText(left.workloadId, right.workloadId)),
    selection: input.selection,
    baselineSelection: input.baselineSelection,
    throughput: input.throughput === void 0 ? null : {
      ...input.throughput,
      tokensPerGpuPerMonth: normalizeDecimal(input.throughput.tokensPerGpuPerMonth),
      ...normalizeCurve(input.throughput.curve)
    },
    budget: normalizeBudget(input.budget),
    ...hardwareOptions.length === 0 ? {} : { hardwareOptions: hardwareOptions.map(normalizeHardwareOption) },
    ...input.references === void 0 ? {} : { references: normalizeReferences(input.references) },
    ...(input.apiOptions?.length ?? 0) === 0 ? {} : {
      apiOptions: input.apiOptions.map(({ id, modelId, sourceOptionId }) => ({ id, modelId, sourceOptionId })).toSorted((left, right) => compareKey(left.id, right.id))
    },
    ...adoptedImprovements === void 0 ? {} : { adoptedImprovements }
  };
}
function normalizeReferences(references) {
  return {
    publicReleaseId: references.publicReleaseId,
    contractReleaseId: references.contractReleaseId,
    contractPolicy: references.contractPolicy,
    valuationDate: references.valuationDate,
    exchangeRateRevisionId: references.exchangeRateRevisionId,
    ...references.exchangeRate === void 0 ? {} : {
      exchangeRate: {
        rate: normalizeDecimal(references.exchangeRate.rate),
        asOf: references.exchangeRate.asOf,
        provider: references.exchangeRate.provider
      }
    },
    throughputSelections: references.throughputSelections.map((selection) => ({
      optionId: selection.optionId,
      workloadId: selection.workloadId,
      revisionId: selection.revisionId,
      utilization: normalizeDecimal(selection.utilization)
    })).toSorted(
      (left, right) => compareKey(left.optionId, right.optionId) || compareKey(left.workloadId, right.workloadId) || compareKey(left.revisionId, right.revisionId)
    ),
    // 공급업체 가격 선택은 입력한 경우에만 포함하므로, 선택이 없는 기존 입력의 계산 키는 바뀌지 않는다(2D 7-5).
    ...references.vendorPriceSelections === void 0 ? {} : {
      vendorPriceSelections: references.vendorPriceSelections.map(({ optionId, priceRevisionId }) => ({ optionId, priceRevisionId })).toSorted(
        (left, right) => compareKey(left.optionId, right.optionId) || compareKey(left.priceRevisionId, right.priceRevisionId)
      )
    },
    ...(references.modelPerformanceSelections?.length ?? 0) === 0 ? {} : {
      modelPerformanceSelections: references.modelPerformanceSelections.map((row) => ({
        ...row,
        metricIds: row.metricIds.toSorted(compareKey)
      })).toSorted(
        (left, right) => compareKey(left.modelId, right.modelId) || compareKey(left.snapshotId, right.snapshotId)
      )
    }
  };
}
function compareKey(left, right) {
  return left === right ? 0 : compareText(left, right);
}
function normalizeHardwareOption(option) {
  return {
    ...option,
    gpusPerUnit: normalizeDecimal(option.gpusPerUnit),
    price: { ...option.price, hourlyPerGpu: normalizeDecimal(option.price.hourlyPerGpu) },
    workloads: Object.fromEntries(
      Object.entries(option.workloads).map(([workloadId, curve]) => [
        workloadId,
        { curveId: curve.curveId, operatingPoint: normalizeDecimal(curve.operatingPoint) }
      ])
    )
  };
}
function normalizeRevisionInput(input) {
  return {
    ...normalizeScenarioBase(input),
    displayCurrency: input.displayCurrency ?? null,
    exchangeRate: input.exchangeRate === void 0 ? null : normalizeDecimal(input.exchangeRate),
    experiments: normalizeExperiments(input.experiments)
  };
}
function normalizeStoredScenarioInput(input) {
  const { throughput, budget, displayCurrency, exchangeRate, experiments, ...base } = normalizeRevisionInput(input);
  return {
    ...base,
    ...throughput === null ? {} : { throughput },
    ...budget === null ? {} : { budget },
    ...displayCurrency === null ? {} : { displayCurrency },
    ...exchangeRate === null ? {} : { exchangeRate },
    ...experiments === null ? {} : { experiments }
  };
}
function normalizeAdoptedImprovements(settings) {
  const active = Object.fromEntries(
    Object.entries(settings ?? {}).filter(([, rule]) => rule?.enabled === true)
  );
  if (Object.keys(active).length === 0) return void 0;
  const normalized2 = normalizeExperiments(active);
  return Object.fromEntries(
    Object.entries(normalized2).map(([key, rule]) => [
      key,
      "workloadIds" in rule ? { ...rule, workloadIds: rule.workloadIds.toSorted(compareKey) } : rule
    ])
  );
}
function normalizeExperiments(experiments) {
  if (experiments === void 0) return null;
  return {
    ...experiments.modelRouting === void 0 ? {} : {
      modelRouting: {
        ...experiments.modelRouting,
        topShare: normalizeOptionalDecimal(experiments.modelRouting.topShare)
      }
    },
    ...experiments.contextReduction === void 0 ? {} : {
      contextReduction: {
        ...experiments.contextReduction,
        reduction: normalizeOptionalDecimal(experiments.contextReduction.reduction)
      }
    },
    ...experiments.promptCaching === void 0 ? {} : {
      promptCaching: {
        ...experiments.promptCaching,
        readShare: normalizeOptionalDecimal(experiments.promptCaching.readShare),
        writeShare: normalizeOptionalDecimal(experiments.promptCaching.writeShare)
      }
    },
    ...experiments.batchProcessing === void 0 ? {} : {
      batchProcessing: {
        ...experiments.batchProcessing,
        share: normalizeOptionalDecimal(experiments.batchProcessing.share)
      }
    },
    ...experiments.commitment === void 0 ? {} : { commitment: experiments.commitment },
    ...experiments.gpuOperations === void 0 ? {} : {
      gpuOperations: {
        ...experiments.gpuOperations,
        utilization: normalizeOptionalDecimal(experiments.gpuOperations.utilization),
        headroomFactor: normalizeOptionalDecimal(experiments.gpuOperations.headroomFactor)
      }
    }
  };
}
function normalizeOptionalDecimal(text) {
  return text === "" ? text : normalizeDecimal(text);
}
function normalizePeriodValues(key, values) {
  return values === void 0 ? {} : {
    [key]: Object.fromEntries(
      Object.entries(values).map(([periodId, value]) => [periodId, normalizeDecimal(value)])
    )
  };
}
function normalizeDemand(demand) {
  const entries = Object.entries(demand ?? {}).flatMap(
    ([field, text]) => text === void 0 ? [] : [[field, normalizeDecimal(text)]]
  );
  return entries.length === 0 ? {} : { demand: Object.fromEntries(entries) };
}
function normalizeResponseTarget(target) {
  return target === void 0 ? {} : {
    responseTarget: {
      outputTokens: normalizeDecimal(target.outputTokens),
      completionSeconds: normalizeDecimal(target.completionSeconds)
    }
  };
}
function normalizeCurve(curve) {
  if (curve === void 0) return {};
  return {
    curve: curve.map((point) => ({
      interactivity: Decimal.parse(point.interactivity),
      tokensPerGpuPerMonth: normalizeDecimal(point.tokensPerGpuPerMonth)
    })).toSorted((left, right) => left.interactivity.compare(right.interactivity)).map((point) => ({ ...point, interactivity: point.interactivity.toString() }))
  };
}
function normalizeBudget(budget) {
  if (budget === void 0) return null;
  return budget.mode === "total" ? { ...budget, total: normalizeDecimal(budget.total) } : {
    ...budget,
    periods: Object.fromEntries(
      Object.entries(budget.periods).map(([periodId, amount]) => [
        periodId,
        normalizeDecimal(amount)
      ])
    )
  };
}
function normalizeDecimal(text) {
  return Decimal.parse(text).toString();
}

// src/application/scenario/required.ts
function required(value, description) {
  if (value === void 0) {
    throw new Error(`검사를 통과한 입력에 없는 값이다: ${description}`);
  }
  return value;
}

// src/application/mappers/deep-freeze.ts
function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) {
      deepFreeze(item);
    }
    Object.freeze(value);
  }
  return value;
}

// src/application/mappers/result-document.ts
function toResultDocument(report, scenario) {
  const { record, currency, overview, summary, mix } = report;
  const optionNameOf = (optionId) => required(
    overview.options.find((option) => option.optionId === optionId),
    `options.${optionId}`
  ).name;
  const document = {
    format: RESULT_DOCUMENT_FORMAT,
    version: RESULT_DOCUMENT_VERSION,
    record: {
      runId: record.runId,
      inputHash: record.inputHash,
      engineVersion: record.engineVersion,
      releaseId: record.releaseId,
      releaseTitle: record.releaseTitle,
      priceAsOf: record.priceAsOf,
      verification: record.verification
    },
    currency: {
      calculation: currency.calculation,
      display: currency.display,
      exchangeRate: currency.exchangeRate ?? null
    },
    scenario: JSON.parse(
      JSON.stringify(
        scenarioSchemaVersionOf(scenario) === DECISION_SCENARIO_SCHEMA_VERSION ? normalizeStoredScenarioInput(scenario) : scenario
      )
    ),
    workloadSet: { id: overview.workloadSet.id, name: overview.workloadSet.name },
    periods: overview.periods.map(({ periodId, label, months, employees }) => ({
      periodId,
      label,
      months,
      employees
    })),
    workloads: overview.workloads.map((workload) => workloadOf(workload, mix, optionNameOf)),
    selected: totalsOf(mix.selected, optionNameOf),
    baseline: totalsOf(mix.baseline, optionNameOf),
    comparison: {
      difference: costOf(mix.difference),
      changeRate: ratioOf(mix.changeRate),
      comparable: mix.comparability.comparable,
      issues: mix.comparability.issues.map(issueOf)
    },
    decisions: summary.statements.map(decisionOf),
    unitCosts: {
      costPerUserPerMonth: costOf(summary.kpis.costPerUserPerMonth.cost),
      costPerRequest: costOf(summary.kpis.costPerRequest.cost),
      periods: summary.budget.periods.map((period) => ({
        periodId: period.periodId,
        costPerUserPerMonth: costOf(period.costPerUserPerMonth.cost),
        costPerRequest: costOf(period.costPerRequest.cost)
      }))
    },
    budget: budgetOf(summary),
    assumptions: summary.assumptions.map(assumptionOf),
    tippingPoint: summary.tippingPoint === void 0 ? null : tippingPointOf(summary.tippingPoint),
    ...report.hardware === void 0 ? {} : { hardware: report.hardware },
    knownIssues: overview.knownIssues.map(({ id, title, detail, refs }) => ({
      id,
      title,
      detail,
      refs: [...refs]
    }))
  };
  return deepFreeze(
    scenarioSchemaVersionOf(scenario) === DECISION_SCENARIO_SCHEMA_VERSION ? {
      ...document,
      version: DECISION_RESULT_DOCUMENT_VERSION,
      decisionEvidence: required(report.decisionEvidence, "decisionEvidence")
    } : { ...document, version: RESULT_DOCUMENT_VERSION }
  );
}
function toResultDecisionEvidence(prepared, report) {
  const options = new Map(prepared.model.options.map((row) => [row.id, row]));
  const sources = new Map(prepared.release.options.map((row) => [row.id, row]));
  const selections = [
    ["selected", report.mix.selected],
    ["baseline", report.mix.baseline]
  ];
  return {
    apiOptions: (prepared.model.input.apiOptions ?? []).toSorted((left, right) => compareText(left.id, right.id)).map((row) => ({
      optionId: row.id,
      modelId: row.modelId,
      sourceOptionId: row.sourceOptionId,
      modelRevisionId: prepared.release.modelRevisions?.find((item) => item.modelId === row.modelId)?.modelRevisionId ?? null
    })),
    priceApplications: selections.flatMap(
      ([selection, mix]) => mix.periods.flatMap(
        (period) => period.options.flatMap((item) => {
          const option = options.get(item.optionId);
          if (option?.kind !== "api") return [];
          const sourceOptionId = option.sourceOptionId ?? option.id;
          const source = sources.get(sourceOptionId);
          return item.directCosts.map((direct) => {
            const priceIds = new Set(
              direct.evidence.inputs.filter((row) => row.name === "priceRevisionId").map((row) => row.value)
            );
            return {
              selection,
              periodId: period.periodId,
              workloadId: direct.workloadId,
              optionId: option.id,
              sourceOptionId,
              resolvedPrices: option.priceSelection?.revisions.filter((row) => priceIds.has(row.id)) ?? [],
              staticPriceReferences: source?.kind === "api" ? source.priceReferences ?? null : null,
              evidence: direct.evidence,
              costStatus: direct.cost.status
            };
          });
        })
      )
    ),
    processingBranches: selections.flatMap(
      ([selection, mix]) => mix.processingBranches === void 0 ? mix.periods.flatMap(
        (period) => period.options.flatMap(
          (item) => item.workloadIds.map((workloadId) => {
            const demand = required(
              prepared.model.demands.find(
                (row) => row.workloadId === workloadId && row.periodId === period.periodId
              ),
              `demands.${workloadId}.${period.periodId}`
            );
            const option = options.get(item.optionId);
            const source = sources.get(
              option?.kind === "api" ? option.sourceOptionId ?? option.id : item.optionId
            );
            return {
              selection,
              periodId: period.periodId,
              workloadId,
              optionId: item.optionId,
              modelId: option?.kind === "api" ? option.modelId ?? option.priceSelection?.query.modelId ?? (source?.kind === "api" ? source.priceReferences?.modelId ?? null : null) : null,
              monthlyInputTokens: demand.result.monthly.input.toString(),
              monthlyOutputTokens: demand.result.monthly.output.toString()
            };
          })
        )
      ) : mix.processingBranches.map((branch) => {
        const option = options.get(branch.optionId);
        const source = sources.get(
          option?.kind === "api" ? option.sourceOptionId ?? option.id : branch.optionId
        );
        return {
          ...branch,
          cost: costOf(branch.cost),
          selection,
          modelId: option?.kind === "api" ? option.modelId ?? option.priceSelection?.query.modelId ?? (source?.kind === "api" ? source.priceReferences?.modelId ?? null : null) : null
        };
      })
    ),
    adoptedImprovements: normalizeStoredScenarioInput(prepared.model.input).adoptedImprovements ?? null,
    modelPerformance: prepared.modelPerformance ?? []
  };
}
function workloadOf(workload, mix, optionNameOf) {
  const cells = mix.cells.filter((cell) => cell.workloadId === workload.workloadId);
  const selected = required(
    cells.find((cell) => cell.selected),
    `selection.${workload.workloadId}`
  );
  const baseline = required(
    cells.find((cell) => cell.baseline),
    `baselineSelection.${workload.workloadId}`
  );
  return {
    workloadId: workload.workloadId,
    name: workload.name,
    optionId: selected.optionId,
    optionName: new Set(
      mix.selected.processingBranches?.filter((branch) => branch.originalWorkloadId === workload.workloadId).map((branch) => branch.optionId)
    ).size > 1 ? "여러 처리 경로" : optionNameOf(selected.optionId),
    baselineOptionId: baseline.optionId,
    baselineOptionName: optionNameOf(baseline.optionId),
    periods: required(selected.periods, `cells.${workload.workloadId}.periods`).map(
      ({ periodId, cost: cost2 }) => ({ periodId, cost: costOf(cost2) })
    ),
    cumulative: costOf(required(selected.cumulative, `cells.${workload.workloadId}.cumulative`))
  };
}
function totalsOf(totals, optionNameOf) {
  return {
    periods: totals.periods.map(({ periodId, total, cumulative }) => ({
      periodId,
      total: costOf(total),
      cumulative: costOf(cumulative)
    })),
    options: totals.options.map(({ optionId, workloadIds, cumulative }) => ({
      optionId,
      name: optionNameOf(optionId),
      workloadIds: [...workloadIds],
      cumulative: costOf(cumulative)
    })),
    cumulative: costOf(totals.cumulative)
  };
}
function issueOf(issue2) {
  return {
    code: issue2.code,
    optionId: issue2.optionId ?? null,
    missingComponents: [...issue2.missingComponents ?? []],
    entries: (issue2.entries ?? []).map(({ optionId, value }) => ({ optionId, value }))
  };
}
function decisionOf(statement) {
  const { recommendation } = statement;
  const baseline = recommendation?.baseline;
  return {
    questionType: statement.questionType,
    status: statement.status,
    recommendation: recommendation === void 0 ? null : {
      selection: recommendation.selection.map(({ workloadId, optionId }) => ({
        workloadId,
        optionId
      })),
      total: moneyOf(recommendation.total),
      baseline: baseline === void 0 ? null : {
        difference: moneyOf(baseline.difference),
        changeRate: baseline.changeRate ?? null
      }
    },
    conditions: statement.conditions.map(({ code, subjectId, value }) => ({
      code,
      subjectId,
      value
    })),
    reasons: statement.reasons.map(({ code, subjects }) => ({ code, subjects: [...subjects] }))
  };
}
function budgetOf(summary) {
  const variance = summary.kpis.budgetVariance;
  if (variance === void 0) {
    return null;
  }
  return {
    mode: variance.mode,
    ...varianceOf(variance),
    periods: summary.budget.periods.flatMap(
      ({ periodId, budgetVariance }) => budgetVariance === void 0 ? [] : [{ periodId, ...varianceOf(budgetVariance) }]
    )
  };
}
function varianceOf(variance) {
  return {
    budget: moneyOf(variance.budget),
    forecast: costOf(variance.forecast),
    variance: costOf(variance.variance),
    varianceRate: ratioOf(variance.varianceRate)
  };
}
function assumptionOf(assumption) {
  const outcomeOf2 = ({ total, preferred }) => ({
    total: costOf(total),
    preferred
  });
  return {
    assumptionId: assumption.assumptionId,
    label: assumption.label,
    note: assumption.note,
    sourceRef: assumption.sourceRef ?? null,
    low: outcomeOf2(assumption.low),
    base: outcomeOf2(assumption.base),
    high: outcomeOf2(assumption.high),
    swing: costOf(assumption.swing),
    changesDecision: assumption.changesDecision
  };
}
function tippingPointOf(point) {
  const { throughput } = point;
  return {
    selfHostOptionId: point.selfHostOptionId,
    apiOptionId: point.apiOptionId,
    periodId: point.periodId,
    monthlyTokens: point.monthlyTokens,
    throughput: {
      tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
      source: throughput.source,
      sourceRef: throughput.sourceRef ?? null,
      measuredAt: throughput.measuredAt ?? null
    },
    operatingCostPerMonth: costOf(point.operatingCostPerMonth),
    result: searchResultOf(point.result)
  };
}
function searchResultOf(result) {
  return result.status === "found" ? {
    status: result.status,
    tokensPerGpuPerMonth: result.tokensPerGpuPerMonth,
    selfHostCost: moneyOf(result.selfHostCost),
    apiCost: moneyOf(result.apiCost),
    reasonCode: null,
    missingFields: []
  } : {
    status: result.status,
    tokensPerGpuPerMonth: null,
    selfHostCost: null,
    apiCost: null,
    reasonCode: result.reasonCode,
    missingFields: result.status === "unknown" ? [...result.missingFields] : []
  };
}
function costOf(cost2) {
  switch (cost2.status) {
    case "calculated":
      return {
        status: cost2.status,
        amount: cost2.value.amount,
        currency: cost2.value.currency,
        original: amountOf(cost2.value.original),
        reasonCode: null,
        missingFields: [],
        knownPartial: null
      };
    case "unknown":
      return {
        status: cost2.status,
        amount: null,
        currency: null,
        original: null,
        reasonCode: cost2.reasonCode,
        missingFields: [...cost2.missingFields],
        knownPartial: cost2.knownPartial === void 0 ? null : moneyOf(cost2.knownPartial)
      };
    case "not_applicable":
      return {
        status: cost2.status,
        amount: null,
        currency: null,
        original: null,
        reasonCode: cost2.reasonCode,
        missingFields: [],
        knownPartial: null
      };
  }
}
function moneyOf(money) {
  return {
    amount: money.amount,
    currency: money.currency,
    original: amountOf(money.original)
  };
}
function amountOf(money) {
  return money === void 0 ? null : { amount: money.amount, currency: money.currency };
}
function ratioOf(ratio) {
  return ratio.status === "calculated" ? { status: ratio.status, value: ratio.value, reasonCode: null } : { status: ratio.status, value: null, reasonCode: ratio.reasonCode };
}

// src/application/platform/platform-errors.ts
function fieldErrorsFromIssues(issues) {
  return Object.freeze(issues.map((issue2) => Object.freeze({ ...issue2 })));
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

// src/application/platform/calculation/result-hash.ts
function resultHashOf(document, hasher) {
  const result = Object.fromEntries(Object.entries(document).filter(([key]) => key !== "scenario"));
  return hasher.sha256Hex(canonicalJson(result));
}

// src/domain/policies/comparability.ts
function comparisonSubjectOf(option, demandBasisId) {
  const subject = {
    optionId: option.id,
    ...option.kind === "gpu" ? { pricingCondition: pricingConditionOf(option) } : {},
    boundary: costBoundaryOf(option),
    demandBasisId
  };
  return Object.freeze(subject);
}
function checkComparability(subjects) {
  const issues = [
    ...pricingConditionIssues(subjects),
    ...costBoundaryIssues(subjects),
    ...demandBasisIssues(subjects)
  ];
  return Object.freeze({ comparable: issues.length === 0, issues: Object.freeze(issues) });
}
function pricingConditionOf(option) {
  return option.acquisition.kind === "rental" ? option.acquisition.pricingCondition : "purchase";
}
function pricingConditionIssues(subjects) {
  const entries = subjects.flatMap(
    ({ optionId, pricingCondition }) => pricingCondition === void 0 || pricingCondition === "purchase" ? [] : [{ optionId, value: pricingCondition }]
  );
  return hasDifferentValues(entries) ? [
    Object.freeze({
      code: COMPARABILITY_ISSUE_CODES.pricingCondition,
      entries: freezeEntries(entries)
    })
  ] : [];
}
function costBoundaryIssues(subjects) {
  const coveredComponents = COST_COMPONENTS.filter(
    (component) => subjects.some(({ boundary }) => boundary[component] !== "excluded")
  );
  return subjects.flatMap(({ optionId, boundary }) => {
    const missingComponents = coveredComponents.filter(
      (component) => boundary[component] === "excluded"
    );
    return missingComponents.length === 0 ? [] : [
      Object.freeze({
        code: COMPARABILITY_ISSUE_CODES.costBoundary,
        optionId,
        missingComponents: Object.freeze(missingComponents)
      })
    ];
  });
}
function demandBasisIssues(subjects) {
  const entries = subjects.map(({ optionId, demandBasisId }) => ({
    optionId,
    value: demandBasisId
  }));
  return hasDifferentValues(entries) ? [
    Object.freeze({
      code: COMPARABILITY_ISSUE_CODES.demandBasis,
      entries: freezeEntries(entries)
    })
  ] : [];
}
function hasDifferentValues(entries) {
  return new Set(entries.map(({ value }) => value)).size > 1;
}
function freezeEntries(entries) {
  return Object.freeze(entries.map((entry) => Object.freeze(entry)));
}

// src/domain/shared/missing-reasons.ts
function mergeMissingReasons(reasons) {
  const reasonCodes = [...new Set(reasons.map((reason2) => reason2.reasonCode))];
  const [onlyReasonCode] = reasonCodes;
  const merged = {
    reasonCode: reasonCodes.length === 1 && onlyReasonCode !== void 0 ? onlyReasonCode : COST_AGGREGATE_REASON.incompleteComponents,
    missingFields: Object.freeze([...new Set(reasons.flatMap((reason2) => reason2.missingFields))])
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
function isCalculated(cost2) {
  return cost2.status === "calculated";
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
function rankByCost(entries) {
  const candidates = [];
  const excluded = [];
  for (const { key, cost: cost2 } of entries) {
    if (cost2.status === "calculated") {
      candidates.push({ key, amount: cost2.value });
    } else {
      excluded.push({ key, cost: cost2 });
    }
  }
  const ranked = [];
  candidates.toSorted((left, right) => left.amount.compare(right.amount)).forEach((candidate, index) => {
    const previous = ranked[index - 1];
    const tiesPrevious = previous !== void 0 && previous.amount.equals(candidate.amount);
    ranked.push({ ...candidate, rank: tiesPrevious ? previous.rank : index + 1 });
  });
  return { ranked, excluded };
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

// src/domain/platform/catalog/price-evidence.ts
function priceEvidenceInputs(resolved, query) {
  const { price } = resolved;
  const unit = price.dimension === "seat_month" ? "seat-months" : price.dimension === "request" ? "requests" : price.dimension === "purchase" ? price.conditions.gpusPerUnit === void 0 ? "GPUs" : "units" : price.dimension.startsWith("gpu_") ? (price.conditions.gpusPerUnit === void 0 ? "GPU-" : "unit-") + (price.dimension === "gpu_hour" ? "hours" : "months") : "tokens";
  const inputs = [
    evidenceInput("priceRevisionId", price.id, void 0, price.id),
    evidenceInput("nativeRate", price.rate, price.currency, price.id),
    evidenceInput("nativeUnitQuantity", price.unitQuantity, unit, price.id)
  ];
  if (price.conversionFxRevisionId !== null) {
    const rate = query.conversionRates?.find(
      (item) => item.revisionId === price.conversionFxRevisionId && item.currency === price.currency
    );
    inputs.push(
      evidenceInput("conversionFxRevisionId", price.conversionFxRevisionId, void 0, price.id),
      evidenceInput(
        "nativeCurrencyPerUsd",
        rate?.perUsd ?? null,
        price.currency + "/USD",
        price.conversionFxRevisionId
      )
    );
  }
  if (resolved.usedPublicFallback)
    inputs.push(evidenceInput("publicFallback", price.id, void 0, price.id));
  return inputs;
}

// src/domain/services/recurring-cost.ts
function calculateRecurringComponents(items, months, currency, activeGpus) {
  const components = {};
  for (const item of items) {
    if (components[item.component] !== void 0) {
      throw new InvalidInputError(
        "recurringCosts",
        `같은 비용 요소의 반복 비용을 두 번 지정할 수 없다: ${item.component}`
      );
    }
    components[item.component] = calculateRecurringCost(item, months, currency, activeGpus);
  }
  return Object.freeze(components);
}
function calculateRecurringCost(item, months, currency, activeGpus) {
  const cost2 = periodCost(item, months, currency, activeGpus);
  const inputs = [
    evidenceInput("amount", item.amount, amountUnit(item, currency), item.sourceRef),
    evidenceInput("months", months, "months"),
    ...item.basis === "per_gpu_month" ? [
      evidenceInput(
        "activeGpus",
        activeGpus?.status === "calculated" ? activeGpus.count : null,
        "GPUs"
      ),
      ...activeGpus?.status === "calculated" && activeGpus.gpuMonths !== void 0 ? [evidenceInput("activeGpuMonths", activeGpus.gpuMonths, "GPU-months")] : [],
      ...activeGpus?.status === "unknown" && activeGpus.knownGpuMonths !== void 0 ? [evidenceInput("confirmedGpuMonths", activeGpus.knownGpuMonths, "GPU-months")] : []
    ] : []
  ];
  const assumptions = [
    { code: ASSUMPTION_CODES.costBasis, value: item.basis },
    ...item.basis === "per_year" ? [{ code: ASSUMPTION_CODES.monthsPerYear, value: MONTHS_PER_YEAR.toString() }] : []
  ];
  const result = {
    cost: cost2,
    evidence: createEvidence(FORMULA_IDS.recurringCost, inputs, assumptions)
  };
  return Object.freeze(result);
}
function periodCost(item, months, currency, activeGpus) {
  switch (item.basis) {
    case "per_month":
      return calculatedCost(Money.of(item.amount.times(months), currency));
    case "per_year":
      return calculatedCost(
        Money.of(item.amount.times(months).dividedBy(MONTHS_PER_YEAR), currency)
      );
    case "per_gpu_month":
      if (activeGpus === void 0) {
        throw new InvalidInputError(
          "recurringCosts",
          "GPU 수 기준 반복 비용에는 GPU 수가 필요하다."
        );
      }
      return activeGpus.status === "calculated" ? calculatedCost(
        Money.of(
          activeGpus.gpuMonths === void 0 ? item.amount.times(activeGpus.count).times(months) : item.amount.times(activeGpus.gpuMonths),
          currency
        )
      ) : unknownCost(
        activeGpus.reasonCode,
        activeGpus.missingFields,
        activeGpus.knownGpuMonths === void 0 ? void 0 : Money.of(item.amount.times(activeGpus.knownGpuMonths), currency)
      );
  }
}
function amountUnit(item, currency) {
  switch (item.basis) {
    case "per_month":
      return `${currency}/month`;
    case "per_year":
      return `${currency}/year`;
    case "per_gpu_month":
      return `${currency}/GPU-month`;
  }
}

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
function calculateApiOptionCost(option, usages, months) {
  requirePositive(months, "months");
  const usageCosts = usages.map(
    (usage) => Object.freeze({
      key: usage.key,
      calculation: option.priceSelection === void 0 ? calculateApiCost(usage.volume, option.pricing, option.currency, usage.billing) : calculateRevisionApiCost(usage, option.priceSelection)
    })
  );
  const fixedComponents = calculateRecurringComponents(
    option.recurringCosts,
    months,
    option.currency
  );
  const fixedCost = sumCosts(Object.values(fixedComponents).map(({ cost: cost2 }) => cost2));
  const result = {
    usageCosts: Object.freeze(usageCosts),
    fixedComponents,
    fixedCost,
    total: sumCosts([...usageCosts.map(({ calculation }) => calculation.cost), fixedCost])
  };
  return Object.freeze(result);
}
function apiPriceQuery(selection, batch, inputTokensPerRequest, cacheTtlSeconds) {
  const rawContext = inputTokensPerRequest === void 0 || !inputTokensPerRequest.isInteger() ? void 0 : Number(inputTokensPerRequest.toString());
  const contextTokens = rawContext !== void 0 && Number.isSafeInteger(rawContext) ? rawContext : void 0;
  return {
    ...selection.query,
    batch,
    ...contextTokens === void 0 ? {} : { contextTokens },
    ...cacheTtlSeconds === void 0 ? {} : { cacheTtlSeconds }
  };
}
function calculateRevisionApiCost(usage, selection) {
  const billing = usage.billing ?? {
    cacheReadShare: Decimal.ZERO,
    cacheWriteShare: Decimal.ZERO,
    batchShare: Decimal.ZERO
  };
  validateBillingMix(billing);
  const { volume, inputTokensPerRequest, cacheTtlSeconds } = usage;
  if (inputTokensPerRequest !== void 0)
    requireNonNegative(inputTokensPerRequest, "contextTokens");
  if (usage.requests !== void 0) requireNonNegative(usage.requests, "requests");
  if (cacheTtlSeconds !== void 0 && (!Number.isSafeInteger(cacheTtlSeconds) || cacheTtlSeconds <= 0))
    throw new InvalidInputError("cacheTtlSeconds", "캐시 TTL은 0보다 큰 정수여야 한다.");
  const inputs = [
    evidenceInput("inputTokens", volume.input, "tokens"),
    evidenceInput("outputTokens", volume.output, "tokens"),
    evidenceInput("requestContextTokens", inputTokensPerRequest ?? null, "tokens/request"),
    evidenceInput("cacheTtlSeconds", cacheTtlSeconds?.toString() ?? null, "seconds"),
    evidenceInput("cacheReadShare", billing.cacheReadShare, "ratio"),
    evidenceInput("cacheWriteShare", billing.cacheWriteShare, "ratio"),
    evidenceInput("batchShare", billing.batchShare, "ratio"),
    evidenceInput("valuationDate", selection.query.valuationDate)
  ];
  const costs = [];
  const candidates = selection.revisions.filter(
    (price) => price.modelId === selection.query.modelId && price.optionId === selection.query.optionId && price.provider === selection.query.provider && price.channel === selection.query.channel && price.region === selection.query.region && (price.scope.kind === "public" || selection.query.scope.kind === "organization" && price.scope.organizationId === selection.query.scope.organizationId) && (price.effectiveFrom === null || price.effectiveFrom <= selection.query.valuationDate) && (price.effectiveUntil === null || selection.query.valuationDate < price.effectiveUntil)
  );
  const requestPriceExists = candidates.some((price) => price.dimension === "request");
  for (const batch of [false, true]) {
    const factor = batch ? billing.batchShare : Decimal.ONE.minus(billing.batchShare);
    const query = apiPriceQuery(selection, batch, inputTokensPerRequest, cacheTtlSeconds);
    const lines = [
      [
        "input_token",
        batch ? "batchInputPrice" : "inputPrice",
        volume.input.times(Decimal.ONE.minus(billing.cacheReadShare).minus(billing.cacheWriteShare)).times(factor)
      ],
      [
        "cache_read",
        batch ? "batchCacheReadPrice" : "cacheReadPrice",
        volume.input.times(billing.cacheReadShare).times(factor)
      ],
      [
        "cache_write",
        batch ? "batchCacheWritePrice" : "cacheWritePrice",
        volume.input.times(billing.cacheWriteShare).times(factor)
      ],
      ["output_token", batch ? "batchOutputPrice" : "outputPrice", volume.output.times(factor)]
    ];
    for (const [dimension, field, tokens] of lines) {
      const unsupportedCandidate = factor.isPositive() && candidates.some(
        (price2) => price2.dimension === dimension && (price2.conditions.batch ?? false) === batch && hasUnsupportedApiConditions(price2)
      );
      const resolved = tokens.isZero() && !unsupportedCandidate ? void 0 : resolvePrice(
        {
          ...query,
          dimension
        },
        selection.revisions
      );
      const price = resolved?.status === "resolved" ? resolved : void 0;
      costs.push(
        price !== void 0 && hasUnsupportedApiConditions(price.price) ? unknownCost("PRICE_CONDITION_UNSUPPORTED", [field]) : resolved?.status === "incomplete" ? unknownCost(resolved.code, [field]) : tokenLineCost(field, tokens, price?.rateUsd, "USD")
      );
      inputs.push(
        evidenceInput(field + "Tokens", tokens, "tokens"),
        evidenceInput(field, price?.rateUsd ?? null, "USD/1M tokens", price?.price.id)
      );
      if (price !== void 0) inputs.push(...priceEvidenceInputs(price, selection.query));
    }
    if (requestPriceExists && factor.isPositive()) {
      const field = batch ? "batchRequestPrice" : "requestPrice";
      const count = usage.requests?.times(factor);
      const resolved = resolvePrice({ ...query, dimension: "request" }, selection.revisions);
      costs.push(
        resolved.status === "resolved" && hasUnsupportedApiConditions(resolved.price) ? unknownCost("PRICE_CONDITION_UNSUPPORTED", [field]) : count?.isZero() ? calculatedCost(Money.zero("USD")) : resolved.status === "incomplete" ? unknownCost(resolved.code, [field]) : resolved.rateUsd.isZero() ? calculatedCost(Money.zero("USD")) : count === void 0 ? unknownCost(REASON_CODES.missingRequestCount, ["requests"]) : calculatedCost(Money.of(count.times(resolved.rateUsd), "USD"))
      );
      inputs.push(
        evidenceInput(batch ? "batchRequests" : "requests", count ?? null, "requests"),
        evidenceInput(
          field,
          resolved.status === "resolved" ? resolved.rateUsd : null,
          "USD/request",
          resolved.status === "resolved" ? resolved.price.id : void 0
        )
      );
      if (resolved.status === "resolved")
        inputs.push(...priceEvidenceInputs(resolved, selection.query));
    }
  }
  return Object.freeze({
    cost: sumCosts(costs),
    evidence: createEvidence(FORMULA_IDS.apiPriceRevisionCost, inputs)
  });
}
function hasUnsupportedApiConditions(price) {
  return price.conditions.upfrontAmount !== void 0 && Decimal.parse(price.conditions.upfrontAmount).isPositive() || price.conditions.minimumSeats !== void 0 || price.conditions.gpusPerUnit !== void 0;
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

// src/domain/services/seat-cost.ts
function calculateSeatCost(option, usages, employees, months) {
  for (const usage of usages) {
    requireNonNegative(usage.users, "users");
  }
  requireNonNegative(employees, "employees");
  requirePositive(months, "months");
  const { subscription, currency } = option;
  const users = usages.reduce((sum, usage) => sum.plus(usage.users), Decimal.ZERO);
  const seats = seatCountOf(users, employees, subscription.minimumSeats);
  const result = {
    seats,
    calculation: Object.freeze({
      cost: seatLineCost(
        seats,
        subscription.pricePerSeatPerMonth,
        months,
        currency,
        subscription.priceResolution?.status === "incomplete" ? subscription.priceResolution.code : void 0
      ),
      evidence: createEvidence(
        FORMULA_IDS.seatSubscription,
        [
          evidenceInput("users", users, "persons"),
          evidenceInput("employees", employees, "persons"),
          evidenceInput(
            "minimumSeats",
            subscription.minimumSeats ?? null,
            "seats",
            subscription.sourceRef
          ),
          evidenceInput("seats", seats, "seats"),
          evidenceInput(
            "pricePerSeat",
            subscription.pricePerSeatPerMonth ?? null,
            `${currency}/seat-month`,
            subscription.sourceRef
          ),
          evidenceInput("months", months, "months"),
          ...subscription.priceResolution?.status === "resolved" ? priceEvidenceInputs(subscription.priceResolution, option.priceSelection?.query ?? {}) : [],
          ...subscription.priceResolution?.status === "incomplete" ? [evidenceInput("priceResolution", subscription.priceResolution.code)] : []
        ],
        [{ code: ASSUMPTION_CODES.seatBilling, value: subscription.billing }]
      )
    })
  };
  return Object.freeze(result);
}
function seatCountOf(users, employees, minimumSeats) {
  const capped2 = users.compare(employees) > 0 ? employees : users;
  if (capped2.isZero()) {
    return Decimal.ZERO;
  }
  const seats = capped2.ceil();
  return minimumSeats !== void 0 && seats.compare(minimumSeats) < 0 ? minimumSeats : seats;
}
function seatLineCost(seats, pricePerSeatPerMonth, months, currency, reasonCode = REASON_CODES.missingPrice) {
  if (seats.isZero()) {
    return calculatedCost(Money.zero(currency));
  }
  if (pricePerSeatPerMonth === void 0) {
    return unknownCost(reasonCode, ["pricePerSeat"]);
  }
  return calculatedCost(Money.of(seats.times(pricePerSeatPerMonth).times(months), currency));
}

// src/domain/services/self-host-cost.ts
var MISSING_GPU_PRICE = Object.freeze({
  reasonCode: REASON_CODES.missingPrice,
  missingFields: Object.freeze(["pricePerGpu"])
});
function calculateSelfHostCost(option, periods) {
  const boundary = costBoundaryOf(option);
  const results = [];
  let ownedGpus = Decimal.ZERO;
  const rentalState = { elapsedMonths: Decimal.ZERO, leases: [], uncertain: false };
  for (const period of periods) {
    const periodCost2 = calculatePeriod(option, period, ownedGpus, rentalState);
    if (option.acquisition.kind === "purchase" && periodCost2.activeGpus !== void 0) {
      ownedGpus = periodCost2.activeGpus;
    }
    results.push(periodCost2);
  }
  const result = {
    optionId: option.id,
    boundary,
    periods: Object.freeze(results)
  };
  return Object.freeze(result);
}
function calculatePeriod(option, period, ownedGpus, rentalState) {
  requirePositive(period.months, "months");
  const { acquisition, currency } = option;
  const sizing = sizeGpus({ loads: period.loads, capacity: option.capacity });
  const plan = acquisition.kind === "rental" ? acquisition.commitmentMonths === void 0 ? planRental(acquisition, sizing, period.months, currency) : planCommittedRental(
    acquisition,
    sizing,
    option.capacity.gpusPerUnit,
    period.months,
    currency,
    rentalState
  ) : planPurchase(acquisition, sizing, option.capacity.gpusPerUnit, ownedGpus, currency);
  const recurring = calculateRecurringComponents(
    option.recurringCosts,
    period.months,
    currency,
    plan.activeGpus
  );
  let compute = plan.compute;
  if (option.priceSelection !== void 0) {
    const resolution = acquisition.priceResolution;
    compute = {
      ...plan.compute,
      evidence: createEvidence(
        plan.compute.evidence.formulaId,
        [
          ...plan.compute.evidence.inputs,
          evidenceInput("valuationDate", option.priceSelection.query.valuationDate),
          ...resolution?.status === "resolved" ? priceEvidenceInputs(resolution, option.priceSelection.query) : []
        ],
        plan.compute.evidence.assumptions
      )
    };
  }
  const periodCost2 = {
    periodId: period.periodId,
    sizing,
    ...plan.activeGpus.status === "calculated" ? { activeGpus: plan.activeGpus.count } : {},
    ...plan.purchasedGpus === void 0 ? {} : { purchasedGpus: plan.purchasedGpus },
    components: Object.freeze({ compute, ...recurring }),
    total: sumCosts([compute, ...Object.values(recurring)].map(({ cost: cost2 }) => cost2))
  };
  return Object.freeze(periodCost2);
}
function planCommittedRental(rental, sizing, gpusPerUnit, months, currency, state) {
  const term = rental.commitmentMonths;
  const price = unitPriceOf(rental);
  const start = state.elapsedMonths;
  const end = start.plus(months);
  state.elapsedMonths = end;
  const previous = state.leases.filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(start) > 0).sort((a, b) => a.expiresAfterMonths.compare(b.expiresAfterMonths));
  const confirmedUnitMonths = previous.reduce((sum, lease) => {
    const until = lease.expiresAfterMonths.compare(end) < 0 ? lease.expiresAfterMonths : end;
    return sum.plus(lease.units.times(until.minus(start)));
  }, Decimal.ZERO);
  let unitMonths = null;
  let newUnits = null;
  if (sizing.status === "unknown") state.uncertain = true;
  if (!state.uncertain && sizing.status === "calculated") {
    let activeUnits = previous.reduce((sum, { units }) => sum.plus(units), Decimal.ZERO);
    unitMonths = confirmedUnitMonths;
    newUnits = Decimal.ZERO;
    const renewed = [];
    const renew = (at) => {
      const shortage = sizing.units.minus(activeUnits);
      if (!shortage.isPositive()) return;
      const duration = end.minus(at);
      let cycles = duration.dividedBy(term).ceil();
      if (cycles.times(term).compare(duration) < 0) cycles = cycles.plus(Decimal.ONE);
      newUnits = newUnits.plus(shortage.times(cycles));
      unitMonths = unitMonths.plus(shortage.times(duration));
      activeUnits = activeUnits.plus(shortage);
      renewed.push({ units: shortage, expiresAfterMonths: at.plus(term.times(cycles)) });
    };
    renew(start);
    for (const lease of previous) {
      if (lease.expiresAfterMonths.compare(end) >= 0) break;
      activeUnits = activeUnits.minus(lease.units);
      renew(lease.expiresAfterMonths);
    }
    state.leases = [
      ...previous.filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(end) >= 0),
      ...renewed
    ];
  } else {
    state.leases = previous.filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(end) >= 0);
  }
  const billedHours = unitMonths === null || rental.billedHoursPerMonth === void 0 ? null : (price?.per === "gpu" ? unitMonths.times(gpusPerUnit) : unitMonths).times(
    rental.billedHoursPerMonth
  );
  const evidence = createEvidence(
    FORMULA_IDS.gpuRentCommitment,
    [
      evidenceInput("provisionedGpus", provisionedOrNull(sizing), "GPUs"),
      evidenceInput("newRentalUnits", newUnits, "units"),
      evidenceInput("rentalUnitMonths", unitMonths, "unit-months"),
      ...unitMonths === null && confirmedUnitMonths.isPositive() ? [evidenceInput("confirmedRentalUnitMonths", confirmedUnitMonths, "unit-months")] : [],
      evidenceInput("gpusPerUnit", gpusPerUnit, "GPUs/unit"),
      ...rental.billingUnit === "gpu_hour" ? [
        evidenceInput(
          price?.per === "gpu" ? "billedGpuHours" : "billedUnitHours",
          billedHours,
          price?.per === "gpu" ? "GPU-hours" : "unit-hours"
        ),
        evidenceInput(
          "billedHoursPerMonth",
          rental.billedHoursPerMonth ?? null,
          "hours/month",
          rental.billedHoursSourceRef ?? rental.sourceRef
        )
      ] : [],
      evidenceInput("commitmentMonths", term, "months", rental.sourceRef),
      evidenceInput(
        "upfrontPerUnit",
        rental.upfrontPerUnit ?? null,
        `${currency}/unit`,
        rental.sourceRef
      ),
      priceEvidenceInput(
        rental,
        price,
        currency,
        rental.billingUnit === "gpu_hour" ? "-hour" : "-month"
      ),
      evidenceInput("months", months, "months")
    ],
    [
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
      { code: ASSUMPTION_CODES.rentalRenewal, value: "same_terms" },
      ...priceSourceOf(rental)
    ]
  );
  if (unitMonths === null || newUnits === null) {
    const missing = mergeMissingReasons([
      ...sizing.status === "unknown" ? [sizing] : [],
      {
        reasonCode: REASON_CODES.missingCommitmentHistory,
        missingFields: ["rentalCommitmentHistory"]
      }
    ]);
    const hasConfirmedLease = confirmedUnitMonths.isPositive();
    return {
      activeGpus: {
        status: "unknown",
        ...missing,
        ...hasConfirmedLease ? { knownGpuMonths: confirmedUnitMonths.times(gpusPerUnit) } : {}
      },
      compute: {
        cost: hasConfirmedLease ? sumCosts([
          committedRunningCost(rental, price, confirmedUnitMonths, gpusPerUnit, currency),
          unknownCost(missing.reasonCode, missing.missingFields)
        ]) : unknownCost(missing.reasonCode, missing.missingFields),
        evidence
      }
    };
  }
  const upfront = newUnits.isZero() ? calculatedCost(Money.zero(currency)) : rental.upfrontPerUnit === void 0 ? unknownCost(REASON_CODES.missingPrice, ["upfrontPerUnit"]) : calculatedCost(Money.of(newUnits.times(rental.upfrontPerUnit), currency));
  const gpuMonths = unitMonths.times(gpusPerUnit);
  return {
    activeGpus: { status: "calculated", count: gpuMonths.dividedBy(months), gpuMonths },
    compute: {
      cost: sumCosts([
        upfront,
        committedRunningCost(rental, price, unitMonths, gpusPerUnit, currency)
      ]),
      evidence
    }
  };
}
function committedRunningCost(rental, price, unitMonths, gpusPerUnit, currency) {
  const quantity2 = price?.per === "gpu" ? unitMonths.times(gpusPerUnit) : unitMonths;
  const timeQuantity = rental.billingUnit === "gpu_month" ? quantity2 : rental.billedHoursPerMonth === void 0 ? null : quantity2.times(rental.billedHoursPerMonth);
  return quantity2.isZero() || price?.amount.isZero() ? calculatedCost(Money.zero(currency)) : price === void 0 ? unknownCost(missingGpuPrice(rental).reasonCode, missingGpuPrice(rental).missingFields) : timeQuantity === null ? unknownCost(REASON_CODES.missingPrice, ["billedHoursPerMonth"]) : calculatedCost(Money.of(price.amount.times(timeQuantity), currency));
}
function planRental(rental, sizing, months, currency) {
  const price = unitPriceOf(rental);
  const timeUnit = rental.billingUnit === "gpu_hour" ? "hour" : "month";
  const hours = rental.billedHoursPerMonth ?? HOURS_PER_MONTH;
  const evidence = createEvidence(
    FORMULA_IDS.gpuRent,
    [
      evidenceInput("provisionedGpus", provisionedOrNull(sizing), "GPUs"),
      ...price?.per === "unit" ? [
        evidenceInput(
          "rentalUnits",
          sizing.status === "calculated" ? sizing.units : null,
          "units"
        )
      ] : [],
      priceEvidenceInput(rental, price, currency, `-${timeUnit}`),
      evidenceInput("months", months, "months"),
      ...timeUnit === "hour" && rental.billedHoursPerMonth !== void 0 ? [
        evidenceInput(
          "billedHoursPerMonth",
          hours,
          "hours/month",
          rental.billedHoursSourceRef ?? rental.sourceRef
        )
      ] : []
    ],
    [
      ...timeUnit === "hour" && rental.billedHoursPerMonth === void 0 && rental.priceResolution === void 0 ? [{ code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() }] : [],
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
      ...priceSourceOf(rental)
    ]
  );
  if (sizing.status === "unknown") {
    return unknownPlan(sizing, evidence, price === void 0 ? [missingGpuPrice(rental)] : []);
  }
  const count = price?.per === "unit" ? sizing.units : sizing.provisionedGpus;
  return {
    activeGpus: { status: "calculated", count: sizing.provisionedGpus },
    compute: {
      cost: price !== void 0 && timeUnit === "hour" && rental.priceResolution !== void 0 && rental.billedHoursPerMonth === void 0 && !price.amount.isZero() && !count.isZero() ? unknownCost(REASON_CODES.missingPrice, ["billedHoursPerMonth"]) : pricedCost(
        count,
        price,
        currency,
        (amount) => (timeUnit === "hour" ? amount.times(hours) : amount).times(months),
        missingGpuPrice(rental)
      ),
      evidence
    }
  };
}
function priceSourceOf(rental) {
  return rental.priceSource === void 0 ? [] : [{ code: ASSUMPTION_CODES.priceSource, value: rental.priceSource }];
}
function planPurchase(purchase, sizing, gpusPerUnit, ownedGpus, currency) {
  const price = unitPriceOf(purchase);
  if (sizing.status === "unknown") {
    return unknownPlan(
      sizing,
      purchaseEvidence(purchase, price, sizing, ownedGpus, null, null, currency),
      price === void 0 ? [missingGpuPrice(purchase)] : []
    );
  }
  const shortfall = sizing.provisionedGpus.minus(ownedGpus);
  const purchasedGpus = shortfall.isNegative() ? Decimal.ZERO : shortfall;
  const purchasedUnits = purchasedGpus.dividedBy(gpusPerUnit);
  return {
    activeGpus: { status: "calculated", count: ownedGpus.plus(purchasedGpus) },
    purchasedGpus,
    compute: {
      cost: pricedCost(
        price?.per === "unit" ? purchasedUnits : purchasedGpus,
        price,
        currency,
        (amount) => amount,
        missingGpuPrice(purchase)
      ),
      evidence: purchaseEvidence(
        purchase,
        price,
        sizing,
        ownedGpus,
        purchasedGpus,
        purchasedUnits,
        currency
      )
    }
  };
}
function pricedCost(count, price, currency, periodPrice, missing = MISSING_GPU_PRICE) {
  if (price === void 0) {
    return count.isZero() ? calculatedCost(Money.zero(currency)) : unknownCost(missing.reasonCode, missing.missingFields);
  }
  return calculatedCost(Money.of(count.times(periodPrice(price.amount)), currency));
}
function missingGpuPrice(acquisition) {
  return acquisition.priceResolution?.status === "incomplete" ? { reasonCode: acquisition.priceResolution.code, missingFields: ["priceRevisionId"] } : MISSING_GPU_PRICE;
}
function purchaseEvidence(purchase, price, sizing, ownedGpus, purchasedGpus, purchasedUnits, currency) {
  return createEvidence(
    FORMULA_IDS.gpuPurchase,
    [
      evidenceInput("provisionedGpus", provisionedOrNull(sizing), "GPUs"),
      evidenceInput("previouslyOwnedGpus", ownedGpus, "GPUs"),
      evidenceInput("purchasedGpus", purchasedGpus, "GPUs"),
      ...price?.per === "unit" ? [evidenceInput("purchasedUnits", purchasedUnits, "units")] : [],
      priceEvidenceInput(purchase, price, currency, "")
    ],
    [{ code: ASSUMPTION_CODES.pricingCondition, value: "purchase" }]
  );
}
function unitPriceOf(acquisition) {
  if (acquisition.pricePerUnit !== void 0) {
    return { per: "unit", amount: acquisition.pricePerUnit };
  }
  return acquisition.pricePerGpu === void 0 ? void 0 : { per: "gpu", amount: acquisition.pricePerGpu };
}
function priceEvidenceInput(acquisition, price, currency, timeSuffix) {
  return price?.per === "unit" ? evidenceInput(
    "pricePerUnit",
    price.amount,
    `${currency}/unit${timeSuffix}`,
    acquisition.sourceRef
  ) : evidenceInput(
    "pricePerGpu",
    price?.amount ?? null,
    `${currency}/GPU${timeSuffix}`,
    acquisition.sourceRef
  );
}
function unknownPlan(sizing, evidence, otherMissing = []) {
  const missing = mergeMissingReasons([sizing, ...otherMissing]);
  return {
    activeGpus: {
      status: "unknown",
      reasonCode: sizing.reasonCode,
      missingFields: sizing.missingFields
    },
    compute: { cost: unknownCost(missing.reasonCode, missing.missingFields), evidence }
  };
}
function provisionedOrNull(sizing) {
  return sizing.status === "calculated" ? sizing.provisionedGpus : null;
}

// src/domain/services/shared-infrastructure.ts
var BASIS_EVIDENCE = Object.freeze({
  token_share: { formulaId: FORMULA_IDS.sharedAllocation, name: "tokens", unit: "tokens" },
  user_share: { formulaId: FORMULA_IDS.sharedUserAllocation, name: "users", unit: "persons" }
});
var SOLE_WORKLOAD_ALLOCATION = Object.freeze({
  token_share: Object.freeze({
    formulaId: FORMULA_IDS.soleWorkloadAllocation,
    basis: "sole_workload"
  }),
  user_share: Object.freeze({
    formulaId: FORMULA_IDS.soleSeatWorkloadAllocation,
    basis: "sole_workload_without_users"
  })
});
var EQUAL_WORKLOAD_ALLOCATION = Object.freeze({
  token_share: Object.freeze({
    formulaId: FORMULA_IDS.equalWorkloadAllocation,
    basis: "equal_workloads"
  }),
  user_share: Object.freeze({
    formulaId: FORMULA_IDS.equalSeatWorkloadAllocation,
    basis: "equal_workloads_without_users"
  })
});
function allocateSharedCost(total, weights, basis = "token_share") {
  const { name, unit } = BASIS_EVIDENCE[basis];
  for (const weight of weights) {
    requireNonNegative(weight.weight, name);
  }
  const totalWeight = weights.reduce((sum, weight) => sum.plus(weight.weight), Decimal.ZERO);
  const { rule, costFor } = allocationRuleOf(total, weights, totalWeight, basis);
  const allocations = weights.map((weight, index) => {
    const allocation = {
      key: weight.key,
      weight: weight.weight,
      ...totalWeight.isZero() ? {} : { share: weight.weight.dividedBy(totalWeight) },
      cost: costFor(weight, index)
    };
    return Object.freeze(allocation);
  });
  const result = {
    total,
    allocations: Object.freeze(allocations),
    evidence: createEvidence(
      rule.formulaId,
      [
        costEvidenceInput("total", total),
        ...weights.map((weight) => evidenceInput(`${name}:${weight.key}`, weight.weight, unit))
      ],
      [{ code: ASSUMPTION_CODES.allocationBasis, value: rule.basis }]
    )
  };
  return Object.freeze(result);
}
function allocationRuleOf(total, weights, totalWeight, basis) {
  if (!totalWeight.isZero() || total.status === "not_applicable") {
    return {
      rule: { formulaId: BASIS_EVIDENCE[basis].formulaId, basis },
      costFor: costAllocator(total, weights, totalWeight)
    };
  }
  if (weights.length === 1) {
    return { rule: SOLE_WORKLOAD_ALLOCATION[basis], costFor: () => total };
  }
  return {
    rule: EQUAL_WORKLOAD_ALLOCATION[basis],
    costFor: costAllocator(total, weights, Decimal.fromInteger(weights.length), () => Decimal.ONE)
  };
}
function costAllocator(total, weights, totalWeight, weightOf = ({ weight }) => weight) {
  if (totalWeight.isZero()) {
    return () => notApplicableCost(REASON_CODES.zeroAllocationWeight);
  }
  switch (total.status) {
    case "unknown":
      return () => unknownCost(total.reasonCode, total.missingFields);
    case "not_applicable":
      return () => total;
    case "calculated": {
      const amountOf3 = (weight) => total.value.times(weightOf(weight)).dividedBy(totalWeight);
      const residual = weights.reduce(
        (remaining, weight) => remaining.minus(amountOf3(weight)),
        total.value
      );
      const largestIndex = indexOfLargestWeight(weights);
      return (weight, index) => calculatedCost(index === largestIndex ? amountOf3(weight).plus(residual) : amountOf3(weight));
    }
  }
}
function indexOfLargestWeight(weights) {
  let largestIndex = 0;
  let largestWeight = Decimal.ZERO;
  weights.forEach((weight, index) => {
    if (weight.weight.compare(largestWeight) > 0) {
      largestIndex = index;
      largestWeight = weight.weight;
    }
  });
  return largestIndex;
}

// src/domain/services/tco.ts
function accumulateTco(periods) {
  return Object.freeze(
    periods.map((period, index) => {
      const included = periods.slice(0, index + 1);
      const tcoPeriod = {
        periodId: period.periodId,
        annual: period.cost,
        cumulative: sumCosts(included.map((item) => item.cost)),
        evidence: createEvidence(
          FORMULA_IDS.cumulativeTco,
          included.map((item) => costEvidenceInput(`annual:${item.periodId}`, item.cost))
        )
      };
      return Object.freeze(tcoPeriod);
    })
  );
}

// src/domain/services/mix.ts
function buildDeploymentMix(input) {
  validatePeriods(input.periods);
  const selected = selectOptions(input);
  const demandOf = demandLookup(input);
  const billingOf = billingLookup(input);
  const targetOf = (workloadId) => input.workloads.find(({ id }) => id === workloadId)?.responseTarget;
  const optionPeriods = selected.flatMap(({ option, workloadIds }) => {
    switch (option.kind) {
      case "api":
        return apiOptionPeriods(
          option,
          workloadIds,
          input.periods,
          demandOf,
          billingOf,
          input.workloads
        );
      case "gpu":
        return gpuOptionPeriods(option, workloadIds, input.periods, demandOf, targetOf);
      case "seat":
        return seatOptionPeriods(option, workloadIds, input.periods, demandOf);
    }
  });
  const periods = input.periods.map(
    ({ periodId }) => periodResult(
      periodId,
      optionPeriods.filter((entry) => entry.periodId === periodId).map(({ result: result2 }) => result2),
      input.workloads
    )
  );
  const result = {
    periods: Object.freeze(periods),
    tco: accumulateTco(periods.map(({ periodId, total }) => ({ periodId, cost: total })))
  };
  return Object.freeze(result);
}
function validatePeriods(periods) {
  requireUniqueIds(
    periods.map(({ periodId }) => periodId),
    "periods"
  );
  for (const period of periods) {
    requirePositive(period.months, "months");
    requireNonNegative(period.employees, "employees");
  }
}
function selectOptions(input) {
  requireUniqueIds(
    input.workloads.map(({ id }) => id),
    "workloads"
  );
  requireUniqueIds(
    input.options.map(({ id }) => id),
    "options"
  );
  const selectedOptionIds = new Map(
    input.workloads.map((workload) => [workload.id, selectedOptionOf2(workload, input)])
  );
  const unknownWorkloadId = Object.keys(input.selection).find((id) => !selectedOptionIds.has(id));
  if (unknownWorkloadId !== void 0) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.unknownWorkload,
      unknownWorkloadId,
      `정의되지 않은 업무의 선택이다: '${unknownWorkloadId}'`
    );
  }
  return input.options.flatMap((option) => {
    const workloadIds = input.workloads.filter((workload) => selectedOptionIds.get(workload.id) === option.id).map(({ id }) => id);
    return workloadIds.length === 0 ? [] : [{ option, workloadIds: Object.freeze(workloadIds) }];
  });
}
function selectedOptionOf2(workload, input) {
  const optionId = Object.hasOwn(input.selection, workload.id) ? input.selection[workload.id] : void 0;
  if (optionId === void 0) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.missingSelection,
      workload.id,
      `업무의 배포 방식을 선택하지 않았다: '${workload.id}'`
    );
  }
  const option = input.options.find(({ id }) => id === optionId);
  if (option === void 0) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.unknownOption,
      workload.id,
      `정의되지 않은 배포 방식을 선택했다: '${optionId}'`
    );
  }
  const eligibility = evaluateEligibility(workload, option);
  if (!eligibility.eligible) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.ineligibleOption,
      workload.id,
      `업무 조건을 충족하지 않는 배포 방식을 선택했다: '${optionId}'`,
      eligibility.violations
    );
  }
  return optionId;
}
function demandLookup(input) {
  const keyOf = (workloadId, periodId) => JSON.stringify([workloadId, periodId]);
  const workloadIds = new Set(input.workloads.map(({ id }) => id));
  const periodIds = new Set(input.periods.map(({ periodId }) => periodId));
  const volumes = /* @__PURE__ */ new Map();
  for (const demand of input.demands) {
    const { workloadId, periodId } = demand;
    if (!workloadIds.has(workloadId) || !periodIds.has(periodId)) {
      throw new InvalidInputError(
        "demands",
        `정의되지 않은 업무나 기간의 수요다: '${workloadId}', '${periodId}'`
      );
    }
    const key = keyOf(workloadId, periodId);
    if (volumes.has(key)) {
      throw new InvalidInputError(
        "demands",
        `같은 업무와 기간의 수요를 두 번 지정할 수 없다: '${workloadId}', '${periodId}'`
      );
    }
    requireNonNegative(demand.users, "users");
    volumes.set(key, demand);
  }
  const demandOf = (workloadId, periodId) => {
    const volume = volumes.get(keyOf(workloadId, periodId));
    if (volume === void 0) {
      throw new InvalidInputError(
        "demands",
        `업무와 기간의 수요가 없다: '${workloadId}', '${periodId}'`
      );
    }
    return volume;
  };
  for (const workload of input.workloads) {
    for (const period of input.periods) {
      demandOf(workload.id, period.periodId);
    }
  }
  return demandOf;
}
function billingLookup(input) {
  const billing = input.apiBilling ?? {};
  const unknownWorkloadId = Object.keys(billing).find(
    (workloadId) => !input.workloads.some(({ id }) => id === workloadId)
  );
  if (unknownWorkloadId !== void 0) {
    throw new InvalidInputError(
      "apiBilling",
      `정의되지 않은 업무의 과금 구성이다: '${unknownWorkloadId}'`
    );
  }
  return (workloadId) => Object.hasOwn(billing, workloadId) ? billing[workloadId] : void 0;
}
function apiOptionPeriods(option, workloadIds, periods, demandOf, billingOf, workloads) {
  return periods.map(({ periodId, months }) => {
    const optionCost = calculateApiOptionCost(
      option,
      workloadIds.map((workloadId) => {
        const billing = billingOf(workloadId);
        return {
          key: workloadId,
          volume: scaleTokenVolume(demandOf(workloadId, periodId).monthly, months),
          ...option.priceSelection === void 0 ? {} : {
            inputTokensPerRequest: workloads.find(({ id }) => id === workloadId).demandProfile.inputTokensPerRequest,
            ...demandOf(workloadId, periodId).monthlyRequests === void 0 ? {} : { requests: demandOf(workloadId, periodId).monthlyRequests.times(months) }
          },
          ...billing === void 0 ? {} : { billing }
        };
      }),
      months
    );
    return {
      periodId,
      result: optionPeriod({
        optionId: option.id,
        workloadIds,
        directCosts: optionCost.usageCosts.map(
          ({ key, calculation }) => Object.freeze({ workloadId: key, calculation })
        ),
        sharedComponents: optionCost.fixedComponents,
        sharedCost: optionCost.fixedCost,
        cost: optionCost.total,
        weights: allocationWeights(workloadIds, periodId, demandOf)
      })
    };
  });
}
function gpuOptionPeriods(option, workloadIds, periods, demandOf, targetOf) {
  const selfHost = calculateSelfHostCost(
    option,
    periods.map(({ periodId, months }) => ({
      periodId,
      months,
      loads: workloadIds.map((workloadId) => {
        const responseTarget = targetOf(workloadId);
        return {
          key: workloadId,
          monthlyTokens: totalTokens(demandOf(workloadId, periodId).monthly),
          ...responseTarget === void 0 ? {} : { responseTarget }
        };
      })
    }))
  );
  return selfHost.periods.map((selfHostPeriod) => ({
    periodId: selfHostPeriod.periodId,
    result: optionPeriod({
      optionId: option.id,
      workloadIds,
      directCosts: [],
      sharedComponents: selfHostPeriod.components,
      sharedCost: selfHostPeriod.total,
      cost: selfHostPeriod.total,
      selfHostPeriod,
      weights: allocationWeights(workloadIds, selfHostPeriod.periodId, demandOf)
    })
  }));
}
function seatOptionPeriods(option, workloadIds, periods, demandOf) {
  return periods.map(({ periodId, months, employees }) => {
    const weights = userWeights(workloadIds, periodId, demandOf);
    const seatSubscription = calculateSeatCost(
      option,
      weights.map(({ key, weight }) => ({ key, users: weight })),
      employees,
      months
    );
    const sharedComponents = {
      compute: seatSubscription.calculation,
      ...calculateRecurringComponents(option.recurringCosts, months, option.currency)
    };
    const sharedCost = sumCosts(
      Object.values(sharedComponents).map((calculation) => calculation.cost)
    );
    return {
      periodId,
      result: optionPeriod({
        optionId: option.id,
        workloadIds,
        directCosts: [],
        sharedComponents,
        sharedCost,
        cost: sharedCost,
        seatSubscription,
        weights,
        basis: "user_share"
      })
    };
  });
}
function allocationWeights(workloadIds, periodId, demandOf) {
  return workloadIds.map((workloadId) => ({
    key: workloadId,
    weight: totalTokens(demandOf(workloadId, periodId).monthly)
  }));
}
function userWeights(workloadIds, periodId, demandOf) {
  return workloadIds.map((workloadId) => ({
    key: workloadId,
    weight: demandOf(workloadId, periodId).users
  }));
}
function optionPeriod(parts) {
  const { selfHostPeriod, seatSubscription } = parts;
  const result = {
    optionId: parts.optionId,
    workloadIds: parts.workloadIds,
    directCosts: Object.freeze([...parts.directCosts]),
    sharedComponents: Object.freeze({ ...parts.sharedComponents }),
    sharedCost: parts.sharedCost,
    ...selfHostPeriod === void 0 ? {} : { selfHostPeriod },
    ...seatSubscription === void 0 ? {} : { seatSubscription },
    allocation: allocateSharedCost(parts.sharedCost, parts.weights, parts.basis),
    cost: parts.cost
  };
  return Object.freeze(result);
}
function periodResult(periodId, options, workloads) {
  const workloadCosts2 = options.flatMap(
    (option) => (
      // 업무 금액은 업무별 직접 비용과 공유 비용 배분액의 합이다. 공유 비용이 없는 대안(고정비가 없는 API 대안)의
      // 배분액은 적용 불가이므로, 합계에서 제외된다.
      option.allocation.allocations.map(
        (allocated) => Object.freeze({
          workloadId: allocated.key,
          optionId: option.optionId,
          cost: sumCosts([
            ...option.directCosts.filter(({ workloadId }) => workloadId === allocated.key).map(({ calculation }) => calculation.cost),
            allocated.cost
          ])
        })
      )
    )
  );
  const result = {
    periodId,
    options: Object.freeze([...options]),
    workloads: Object.freeze(
      workloads.flatMap(({ id }) => workloadCosts2.filter(({ workloadId }) => workloadId === id))
    ),
    total: sumCosts(options.map(({ cost: cost2 }) => cost2))
  };
  return Object.freeze(result);
}
function requireUniqueIds(ids, field) {
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicate !== void 0) {
    throw new InvalidInputError(field, `${field}에 같은 ID가 두 번 있다: '${duplicate}'`);
  }
}

// src/application/errors.ts
var ApplicationError = class extends Error {
  code;
  issues;
  constructor(code, message, issues = []) {
    super(message);
    this.name = "ApplicationError";
    this.code = code;
    this.issues = Object.freeze(issues.map((issue2) => Object.freeze({ ...issue2 })));
  }
};

// src/application/dtos/common.ts
var USER_INPUT_SOURCE = "user-input";

// src/application/scenario/field-issues.ts
function issue(path, code, message) {
  return { path, code, message };
}
function parseDecimal(text) {
  try {
    return Decimal.parse(text);
  } catch {
    return void 0;
  }
}
function decimalIssues(text, path, range) {
  if (text === void 0) {
    return [issue(path, "MISSING", "값이 없다")];
  }
  if (text.length > MAX_DECIMAL_TEXT_LENGTH) {
    return [issue(path, "TOO_LONG", `${MAX_DECIMAL_TEXT_LENGTH}자 이하로 입력한다`)];
  }
  const value = parseDecimal(text);
  if (value === void 0) {
    return [issue(path, "INVALID_DECIMAL", "10진 숫자 형식이 아니다")];
  }
  const tooSmall = range.positive === true && !value.isPositive() || range.min !== void 0 && value.compare(range.min) < 0;
  const tooLarge = range.max !== void 0 && value.compare(range.max) > 0;
  return tooSmall || tooLarge ? [issue(path, "OUT_OF_RANGE", "허용 범위를 벗어났다")] : [];
}
function oneOf(value, allowed) {
  return allowed.includes(value);
}

// src/application/scenario/vendor-price-selection.ts
var PATH = "references.vendorPriceSelections";
function apiSelectionOf(template) {
  return template?.kind === "api" ? template.priceSelection : void 0;
}
function vendorPriceSelectionIssues(input, release) {
  const selections = input.references?.vendorPriceSelections ?? [];
  const issues = [];
  const reported = /* @__PURE__ */ new Set();
  for (const { optionId, priceRevisionId } of selections) {
    if (reported.has(optionId)) continue;
    const path = `${PATH}.${optionId}`;
    if (selections.filter((selection2) => selection2.optionId === optionId).length > 1) {
      reported.add(optionId);
      issues.push(issue(path, "DUPLICATE", "같은 대안에 공급업체 가격을 두 번 선택했다"));
      continue;
    }
    const ownerId = input.apiOptions?.find(({ id }) => id === optionId)?.sourceOptionId ?? optionId;
    const selection = apiSelectionOf(release.options.find(({ id }) => id === ownerId));
    if (selection?.revisions.some(({ id }) => id === priceRevisionId) !== true)
      issues.push(
        issue(path, "VENDOR_PRICE_NOT_FOUND", "대안의 발행 가격에 선택한 공급업체 가격이 없다")
      );
  }
  return issues;
}
function withVendorPrice(selection, optionId, selections, valuationDate) {
  const chosen = selections.find((item) => item.optionId === optionId);
  const revision = selection.revisions.find(({ id }) => id === chosen?.priceRevisionId);
  if (revision === void 0 && valuationDate === void 0) return selection;
  return {
    ...selection,
    query: {
      ...selection.query,
      ...valuationDate === void 0 ? {} : { valuationDate },
      ...revision === void 0 ? {} : {
        provider: revision.provider,
        channel: revision.channel,
        region: revision.region,
        market: revision.market ?? {}
      }
    }
  };
}
function apiOptionIssues(input, release) {
  const options = input.apiOptions ?? [];
  if (options.length === 0) return [];
  if (input.schemaVersion !== DECISION_SCENARIO_SCHEMA_VERSION)
    return [issue("apiOptions", "UNSUPPORTED_VERSION", "구체 API 대안은 형식 6에서 입력한다")];
  if (options.length > MAX_API_OPTIONS)
    return [
      issue("apiOptions", "TOO_MANY_OPTIONS", `구체 API 대안은 ${MAX_API_OPTIONS}개까지 입력한다`)
    ];
  const known = /* @__PURE__ */ new Set([
    ...release.options.map(({ id }) => id),
    ...(input.hardwareOptions ?? []).map(({ optionId }) => optionId)
  ]);
  const issues = [];
  for (const option of options) {
    const path = `apiOptions.${option.id}`;
    if (known.has(option.id))
      issues.push(issue(`${path}.id`, "DUPLICATE_OPTION", "다른 계산 대안과 같은 ID다"));
    known.add(option.id);
    const source = release.options.find(({ id }) => id === option.sourceOptionId);
    if (source?.kind !== "api") {
      issues.push(
        issue(`${path}.sourceOptionId`, "API_SOURCE_NOT_FOUND", "발행한 API 가격 원본이 없다")
      );
      continue;
    }
    const modelId = source.priceSelection?.query.modelId ?? source.priceReferences?.modelId;
    if (modelId == null) {
      issues.push(
        issue(
          path,
          "CONCRETE_PRICE_REQUIRED",
          "묶음 참고 가격으로 구체 모델의 단가를 대신할 수 없다"
        )
      );
      continue;
    }
    if (modelId !== option.modelId)
      issues.push(
        issue(`${path}.modelId`, "API_MODEL_MISMATCH", "가격 원본과 적용할 모델이 다르다")
      );
    const selection = source.priceSelection;
    if (selection === void 0) continue;
    try {
      validatePriceSelectionOwner(selection, option.sourceOptionId, option.modelId);
    } catch (error) {
      if (!(error instanceof PlatformDomainError)) throw error;
      issues.push(
        issue(path, "API_PRICE_OWNER_MISMATCH", "가격 개정의 원본 소유자 또는 모델이 다르다")
      );
    }
    const scope = release.publication?.scope ?? { kind: "public" };
    if (selection.query.scope.kind !== scope.kind || scope.kind === "organization" && selection.query.scope.kind === "organization" && scope.organizationId !== selection.query.scope.organizationId || selection.revisions.some(
      ({ scope: priceScope }) => priceScope.kind === "organization" && (scope.kind !== "organization" || priceScope.organizationId !== scope.organizationId)
    ))
      issues.push(issue(path, "API_PRICE_SCOPE_MISMATCH", "가격 원본의 공개·조직 범위가 다르다"));
  }
  return issues;
}

// src/domain/services/demand.ts
function calculateDemand(input) {
  const audience = audienceOf(input);
  validateDemandProfile(input);
  requirePositive(input.months, "months");
  const sourced = (field, value, unit) => evidenceInput(field, value, unit, input.sourceRefs?.[field]);
  const { users } = audience;
  const requestsPerMonth = users.times(input.requestsPerUserPerDay).times(input.multiplier).times(input.workingDaysPerMonth);
  const monthly = tokenVolume(
    requestsPerMonth.times(input.inputTokensPerRequest),
    requestsPerMonth.times(input.outputTokensPerRequest)
  );
  const result = {
    users,
    monthlyRequests: requestsPerMonth,
    periodRequests: requestsPerMonth.times(input.months),
    monthly,
    period: scaleTokenVolume(monthly, input.months),
    evidence: createEvidence(audience.formulaId, [
      ...audience.inputs.map(([field, value, unit]) => sourced(field, value, unit)),
      sourced("requestsPerUserPerDay", input.requestsPerUserPerDay, "requests/user/day"),
      sourced("inputTokensPerRequest", input.inputTokensPerRequest, "tokens/request"),
      sourced("outputTokensPerRequest", input.outputTokensPerRequest, "tokens/request"),
      sourced("multiplier", input.multiplier, "factor"),
      sourced("workingDaysPerMonth", input.workingDaysPerMonth, "days/month"),
      sourced("months", input.months, "months")
    ])
  };
  return Object.freeze(result);
}
function audienceOf(input) {
  if ("users" in input) {
    requireNonNegative(input.users, "users");
    return {
      users: input.users,
      formulaId: FORMULA_IDS.periodDemandByUsers,
      inputs: [["users", input.users, "persons"]]
    };
  }
  requireNonNegative(input.employees, "employees");
  requireBetween(input.participationRate, Decimal.ZERO, Decimal.ONE, "participationRate");
  return {
    users: input.employees.times(input.participationRate),
    formulaId: FORMULA_IDS.periodDemand,
    inputs: [
      ["employees", input.employees, "persons"],
      ["participationRate", input.participationRate, "ratio"]
    ]
  };
}

// src/application/scenario/scenario-model.ts
var LOWEST_TIER2 = QUALITY_TIERS[0];
var HOSTING_NAMES = Object.freeze({
  hyperscaler: "Hyperscaler",
  neocloud: "NeoCloud"
});
var RENTAL_BUNDLED_COMPONENTS = Object.freeze([
  "facility",
  "maintenance"
]);
function buildScenarioDemand(input, release, options = {}) {
  const { adjustment } = options;
  const periods = release.periods.map((reference) => {
    const entered = Decimal.parse(
      required(
        input.periods.find(({ periodId }) => periodId === reference.periodId),
        `periods.${reference.periodId}`
      ).employees
    );
    const period = {
      periodId: reference.periodId,
      label: reference.label,
      months: reference.months.value,
      employees: adjustment?.kind === "employees_multiplier" ? entered.times(adjustment.factor) : entered
    };
    return { reference, period: Object.freeze(period) };
  });
  const workloads = release.workloads.map((template) => {
    const entry = required(
      input.workloads.find(({ workloadId }) => workloadId === template.id),
      `workloads.${template.id}`
    );
    const profile = profileOf(template, entry, adjustment);
    const { responseTarget } = entry;
    const workload = createWorkload({
      id: template.id,
      name: template.name,
      requiredTier: entry.requiredTier ?? LOWEST_TIER2,
      dataRequirement: entry.dataRequirement,
      usageMode: template.usageMode.value,
      demandProfile: profile,
      ...responseTarget === void 0 ? {} : {
        responseTarget: createResponseTarget({
          outputTokens: Decimal.parse(responseTarget.outputTokens),
          completionSeconds: Decimal.parse(responseTarget.completionSeconds)
        })
      }
    });
    return { template, entry, profile, workload };
  });
  return Object.freeze({
    periods: Object.freeze(periods.map(({ period }) => period)),
    workloadEntries: Object.freeze(
      workloads.map(
        ({ template, entry, workload }) => Object.freeze({ template, workload, requiredTier: entry.requiredTier })
      )
    ),
    workloads: Object.freeze(workloads.map(({ workload }) => workload)),
    workloadsWithoutQualityCondition: Object.freeze(
      workloads.filter(({ entry }) => entry.requiredTier === null).map(({ template }) => template.id)
    ),
    demands: Object.freeze(
      workloads.flatMap(
        ({ template, entry, profile }) => periods.map(({ reference, period }) => {
          const audience = audienceOf2(template, entry, period, adjustment);
          const demand = {
            workloadId: template.id,
            periodId: period.periodId,
            employees: period.employees,
            ..."participationRate" in audience ? { participationRate: audience.participationRate } : {},
            result: calculateDemand({
              ...profile,
              ...audience,
              months: period.months,
              sourceRefs: demandSources(template, profile, reference, period, audience)
            })
          };
          return Object.freeze(demand);
        })
      )
    )
  });
}
function buildScenarioModel(input, release, options = {}, hardware) {
  const { adjustment } = options;
  const demand = buildScenarioDemand(input, release, options);
  const throughput = throughputOf(input, release, options);
  const apiOptions = concreteApiOptionsOf(input, release);
  const valuationDate = scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION ? input.references?.valuationDate : void 0;
  const model = {
    release,
    input,
    ...demand,
    throughput,
    options: Object.freeze([
      ...release.options.map(
        (template) => optionOf(
          template,
          release,
          input.pricingCondition,
          throughput,
          vendorPricesOf(input),
          valuationDate
        )
      ),
      ...apiOptions,
      ...hardwareOptionsOf(input.hardwareOptions ?? [], {
        release,
        hardware,
        adjustment,
        selections: input.references?.throughputSelections ?? [],
        profileOf: (workloadId) => required(
          demand.workloads.find((row) => row.id === workloadId),
          `workloads.${workloadId}`
        ).demandProfile
      })
    ]),
    ...hardware === void 0 ? {} : { hardware }
  };
  return Object.freeze(model);
}
function releaseOptionsAt(input, release, pricingCondition) {
  const throughput = throughputOf(input, release, {});
  const apiOptions = concreteApiOptionsOf(input, release);
  const valuationDate = scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION ? input.references?.valuationDate : void 0;
  return Object.freeze([
    ...release.options.map(
      (template) => optionOf(
        template,
        release,
        pricingCondition,
        throughput,
        vendorPricesOf(input),
        valuationDate
      )
    ),
    ...apiOptions
  ]);
}
function concreteApiOptionsOf(input, release) {
  const issues = apiOptionIssues(input, release);
  if (issues.length > 0)
    throw new ApplicationError("INVALID_SCENARIO", "구체 API 대안의 근거가 잘못되었다.", issues);
  return (input.apiOptions ?? []).toSorted((left, right) => compareText(left.id, right.id)).map((binding) => {
    const source = required(
      release.options.find(
        (option) => option.kind === "api" && option.id === binding.sourceOptionId
      ),
      `apiOptions.${binding.id}.sourceOptionId`
    );
    return apiOptionOf(
      source,
      release,
      vendorPricesOf(input),
      binding,
      input.references?.valuationDate
    );
  });
}
function hardwareOptionsOf(inputs, context) {
  const counts = /* @__PURE__ */ new Map();
  return inputs.map((item) => {
    const source = hardwareSourceOf(item, context.hardware);
    const name = `${HOSTING_NAMES[item.hosting]} GPU · ${source.device.name}`;
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    return hardwareOptionOf(item, source, count === 1 ? name : `${name} (${count})`, context);
  });
}
function hardwareSourceOf(item, hardware) {
  const path = `hardwareOptions.${item.optionId}`;
  const snapshot = required(
    hardware?.snapshots.find(({ snapshotId }) => snapshotId === item.snapshotId),
    `${path}.snapshotId`
  );
  return {
    snapshot,
    candidate: required(
      hardware?.candidates.find(({ benchmarkModelKey }) => benchmarkModelKey === item.modelKey),
      `${path}.modelKey`
    ),
    device: required(
      snapshot.hardware.find(({ id }) => id === item.hardwareId),
      `${path}.hardwareId`
    )
  };
}
function hardwareOptionOf(item, { snapshot, candidate }, name, context) {
  const { release } = context;
  const template = rentalTemplateOf(release, item.hosting);
  const { headroomFactor } = release.gpuSizing;
  const selected = context.selections.find(({ optionId }) => optionId === item.optionId);
  const utilization = selected === void 0 ? release.gpuSizing.utilization : {
    value: Decimal.parse(selected.utilization),
    sourceRef: `benchmark-revision:${selected.revisionId}`
  };
  const { price } = item;
  const priceSourceRef = price.sourceRef ?? (price.source === "org_quote" ? USER_INPUT_SOURCE : void 0);
  return createGpuOption({
    id: item.optionId,
    name,
    hardwareId: item.hardwareId,
    qualityTier: candidate.qualityTier,
    dataEnvironment: "self_managed",
    currency: release.currency,
    hosting: item.hosting,
    recurringCosts: template?.recurringCosts.map(({ component, basis, amount, sourceRef }) => ({
      component,
      basis,
      amount,
      sourceRef
    })) ?? [],
    bundledComponents: template?.bundledComponents ?? RENTAL_BUNDLED_COMPONENTS,
    ...template === void 0 ? {} : { readiness: readinessOf2(template) },
    capacity: {
      headroomFactor: headroomFactor.value,
      ...headroomFactor.sourceRef === void 0 ? {} : { headroomFactorSourceRef: headroomFactor.sourceRef },
      gpusPerUnit: Decimal.parse(item.gpusPerUnit),
      measured: {
        workloads: Object.fromEntries(
          Object.entries(item.workloads).map(([workloadId, selection]) => [
            workloadId,
            workloadCurveOf2(selection, snapshot, context.profileOf(workloadId), context.adjustment)
          ])
        ),
        utilization: utilization.value,
        ...utilization.sourceRef === void 0 ? {} : { utilizationSourceRef: utilization.sourceRef }
      }
    },
    acquisition: {
      kind: "rental",
      pricingCondition: price.pricingCondition,
      billingUnit: "gpu_hour",
      pricePerGpu: Decimal.parse(price.hourlyPerGpu),
      ...priceSourceRef === void 0 ? {} : { sourceRef: priceSourceRef },
      priceSource: price.source
    }
  });
}
function rentalTemplateOf(release, hosting) {
  return release.options.find(
    (option) => option.kind === "gpu" && option.acquisition.kind === "rental" && option.hosting === hosting
  );
}
function workloadCurveOf2(selection, snapshot, profile, adjustment) {
  const source = required(
    snapshot.curves.find(({ id }) => id === selection.curveId),
    `curves.${selection.curveId}`
  );
  const { isl, osl } = source.key;
  const approximated = isl === null || osl === null || !profile.inputTokensPerRequest.equals(Decimal.fromInteger(isl)) || !profile.outputTokensPerRequest.equals(Decimal.fromInteger(osl));
  const factor = approximated && adjustment?.kind === "throughput_multiplier" ? adjustment.factor : void 0;
  return {
    curve: createThroughputCurve(
      source.points.map(({ interactivity, throughput }) => ({
        interactivity,
        throughput: factor === void 0 ? throughput : throughput.times(factor)
      }))
    ),
    operatingPoint: Decimal.parse(selection.operatingPoint),
    approximated,
    sourceRef: curveSourceRefOf(snapshot, source)
  };
}
function curveSourceRefOf(snapshot, curve) {
  const { key } = curve;
  const configuration = [
    key.hardwareId,
    key.framework,
    key.specDecoding,
    key.precision,
    ...key.disaggregated ? ["disaggregated"] : []
  ].join(" ");
  return [
    snapshot.source.name,
    snapshot.snapshotId,
    configuration,
    `${key.isl}/${key.osl}`,
    key.date
  ].join(" · ");
}
function profileOf(template, entry, adjustment) {
  const valueOf = (field) => {
    const entered = entry.demand?.[field];
    return entered === void 0 ? template.demandProfile[field].value : Decimal.parse(entered);
  };
  const tokens = adjustment?.kind === "workload_tokens" && adjustment.workloadId === template.id ? adjustment : {
    inputTokensPerRequest: valueOf("inputTokensPerRequest"),
    outputTokensPerRequest: valueOf("outputTokensPerRequest")
  };
  return Object.freeze({
    requestsPerUserPerDay: valueOf("requestsPerUserPerDay"),
    inputTokensPerRequest: tokens.inputTokensPerRequest,
    outputTokensPerRequest: tokens.outputTokensPerRequest,
    multiplier: valueOf("multiplier"),
    workingDaysPerMonth: valueOf("workingDaysPerMonth")
  });
}
function audienceOf2(template, entry, period, adjustment) {
  const path = `${entry.workloadId}.${period.periodId}`;
  if ("users" in template) {
    const users = Decimal.parse(required(entry.users?.[period.periodId], path));
    if (adjustment?.kind !== "users_multiplier") {
      return { users };
    }
    return { users: capped(users.times(adjustment.factor), period.employees) };
  }
  const rate = Decimal.parse(required(entry.participationRates?.[period.periodId], path));
  const participationRate = adjustment?.kind === "participation_multiplier" ? capped(rate.times(adjustment.factor), Decimal.ONE) : rate;
  return { employees: period.employees, participationRate };
}
function capped(value, limit) {
  return value.compare(limit) > 0 ? limit : value;
}
function demandSources(template, profile, reference, period, audience) {
  const defaults = template.demandProfile;
  const entries = [
    ...audienceSources(template, reference, period, audience),
    [
      "requestsPerUserPerDay",
      sourceOf(profile.requestsPerUserPerDay, defaults.requestsPerUserPerDay)
    ],
    [
      "inputTokensPerRequest",
      sourceOf(profile.inputTokensPerRequest, defaults.inputTokensPerRequest)
    ],
    [
      "outputTokensPerRequest",
      sourceOf(profile.outputTokensPerRequest, defaults.outputTokensPerRequest)
    ],
    ["multiplier", sourceOf(profile.multiplier, defaults.multiplier)],
    ["workingDaysPerMonth", sourceOf(profile.workingDaysPerMonth, defaults.workingDaysPerMonth)],
    ["months", sourceOf(period.months, reference.months)]
  ];
  return Object.fromEntries(entries.filter(([, sourceRef]) => sourceRef !== void 0));
}
function audienceSources(template, reference, period, audience) {
  const path = `${template.id}.${period.periodId}`;
  if ("users" in audience) {
    const users = "users" in template ? template.users[period.periodId] : void 0;
    return [["users", sourceOf(audience.users, required(users, `${path}.users`))]];
  }
  const rate = "participationRates" in template ? template.participationRates[period.periodId] : void 0;
  return [
    ["employees", sourceOf(period.employees, reference.employees)],
    [
      "participationRate",
      sourceOf(audience.participationRate, required(rate, `${path}.participationRates`))
    ]
  ];
}
function sourceOf(value, reference) {
  return value.equals(reference.value) ? reference.sourceRef : USER_INPUT_SOURCE;
}
function throughputOf(input, release, options) {
  const base = baseThroughputOf(input, release, options.throughput);
  const { adjustment } = options;
  if (adjustment?.kind !== "throughput_multiplier") {
    return Object.freeze(base);
  }
  const scale2 = (value) => value.times(adjustment.factor);
  return Object.freeze({
    ...base,
    tokensPerGpuPerMonth: scale2(base.tokensPerGpuPerMonth),
    ...base.curve === void 0 ? {} : {
      curve: base.curve.map((point) => ({ ...point, throughput: scale2(point.throughput) }))
    }
  });
}
function baseThroughputOf(input, release, override) {
  if (override !== void 0) {
    return { tokensPerGpuPerMonth: override, source: "estimated" };
  }
  if (input.throughput !== void 0) {
    const { tokensPerGpuPerMonth, source: source2, sourceRef: sourceRef2, measuredAt, curve } = input.throughput;
    return {
      tokensPerGpuPerMonth: Decimal.parse(tokensPerGpuPerMonth),
      source: source2,
      ...sourceRef2 === void 0 ? {} : { sourceRef: sourceRef2 },
      ...measuredAt === void 0 ? {} : { measuredAt },
      ...curve === void 0 ? {} : {
        curve: createThroughputCurve(
          curve.map((point) => ({
            interactivity: Decimal.parse(point.interactivity),
            throughput: Decimal.parse(point.tokensPerGpuPerMonth)
          }))
        ).points
      }
    };
  }
  const { value, source, sourceRef } = release.gpuSizing.throughput;
  return { tokensPerGpuPerMonth: value, source, ...sourceRef === void 0 ? {} : { sourceRef } };
}
function vendorPricesOf(input) {
  return input.references?.vendorPriceSelections ?? [];
}
function optionBaseOf(template, release) {
  return {
    id: template.id,
    name: template.name,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    currency: release.currency,
    recurringCosts: template.recurringCosts.map(({ component, basis, amount, sourceRef }) => ({
      component,
      basis,
      amount,
      sourceRef
    })),
    bundledComponents: template.bundledComponents,
    readiness: readinessOf2(template)
  };
}
function apiOptionOf(template, release, vendorPrices, binding, valuationDate) {
  const base = optionBaseOf(template, release);
  const { inputPerMillion, outputPerMillion, sourceRef, cache, batch } = template.pricing;
  const responseSpeed = responseSpeedOf(template.responseSpeed);
  return createApiOption({
    ...base,
    ...binding === void 0 ? {} : {
      id: binding.id,
      modelId: binding.modelId,
      sourceOptionId: binding.sourceOptionId,
      name: `${template.name} · ${binding.modelId}`
    },
    channel: template.channel,
    ...template.priceSelection === void 0 ? {} : {
      priceSelection: withVendorPrice(
        template.priceSelection,
        binding?.id ?? template.id,
        vendorPrices,
        valuationDate
      )
    },
    pricing: {
      inputPerMillion,
      outputPerMillion,
      sourceRef,
      ...cache === void 0 ? {} : {
        cache: {
          readPerMillion: cache.readPerMillion,
          writePerMillion: cache.writePerMillion,
          ...cache.sourceRef === void 0 ? {} : { sourceRef: cache.sourceRef }
        }
      },
      ...batch === void 0 ? {} : {
        batch: { ...batch }
      }
    },
    ...responseSpeed === void 0 ? {} : { responseSpeed }
  });
}
function optionOf(template, release, pricingCondition, throughput, vendorPrices, valuationDate) {
  if (template.kind === "api")
    return apiOptionOf(template, release, vendorPrices, void 0, valuationDate);
  const base = optionBaseOf(template, release);
  const priceSelection = template.priceSelection === void 0 ? void 0 : withVendorPrice(template.priceSelection, template.id, [], valuationDate);
  if (template.kind === "seat") {
    return createSeatOption({
      ...base,
      subscription: subscriptionOf(template, pricingCondition),
      ...priceSelection === void 0 ? {} : { priceSelection }
    });
  }
  const { curve } = throughput;
  return createGpuOption({
    ...base,
    hosting: template.hosting,
    ...priceSelection === void 0 ? {} : { priceSelection },
    capacity: {
      headroomFactor: release.gpuSizing.headroomFactor.value,
      ...release.gpuSizing.headroomFactor.sourceRef === void 0 ? {} : { headroomFactorSourceRef: release.gpuSizing.headroomFactor.sourceRef },
      gpusPerUnit: template.gpusPerUnit.value,
      ...template.gpusPerUnit.sourceRef === void 0 ? {} : { gpusPerUnitSourceRef: template.gpusPerUnit.sourceRef },
      throughput: {
        tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
        source: throughput.source,
        sourceRef: throughput.sourceRef,
        ...curve === void 0 ? {} : { curve: createThroughputCurve(curve) }
      }
    },
    acquisition: acquisitionOf(template, pricingCondition)
  });
}
function responseSpeedOf(reference) {
  if (reference?.value === void 0) {
    return void 0;
  }
  return {
    interactivity: reference.value,
    ...reference.sourceRef === void 0 ? {} : { sourceRef: reference.sourceRef }
  };
}
function readinessOf2(template) {
  return Object.fromEntries(
    READINESS_FIELDS.flatMap((field) => {
      const item = template.readiness?.[field];
      return item?.value === void 0 ? [] : [
        [
          field,
          {
            value: item.value,
            ...item.sourceRef === void 0 ? {} : { sourceRef: item.sourceRef }
          }
        ]
      ];
    })
  );
}
function acquisitionOf(template, pricingCondition) {
  const { acquisition } = template;
  if (acquisition.kind === "purchase") {
    const { pricePerGpu, pricePerUnit, sourceRef } = acquisition;
    return { kind: "purchase", pricePerGpu, pricePerUnit, sourceRef };
  }
  const price = acquisition.prices.find((item) => item.pricingCondition === pricingCondition);
  return {
    kind: "rental",
    pricingCondition,
    billingUnit: acquisition.billingUnit,
    pricePerGpu: price?.pricePerGpu,
    pricePerUnit: price?.pricePerUnit,
    ...price?.commitmentMonths === void 0 ? {} : { commitmentMonths: price.commitmentMonths },
    ...price?.upfrontPerUnit === void 0 ? {} : { upfrontPerUnit: price.upfrontPerUnit },
    ...price?.billedHoursPerMonth === void 0 ? {} : { billedHoursPerMonth: price.billedHoursPerMonth },
    sourceRef: price?.sourceRef
  };
}
function subscriptionOf(template, pricingCondition) {
  const billing = seatBillingOf(pricingCondition);
  const price = template.prices.find((item) => item.billing === billing);
  const sourceRef = price?.sourceRef ?? template.minimumSeats?.sourceRef;
  return {
    billing,
    ...price === void 0 ? {} : { pricePerSeatPerMonth: price.pricePerSeatPerMonth },
    ...template.minimumSeats === void 0 ? {} : { minimumSeats: template.minimumSeats.value },
    ...sourceRef === void 0 ? {} : { sourceRef }
  };
}
function isPriced(option, workloads = []) {
  switch (option.kind) {
    case "api":
      if (option.priceSelection !== void 0) {
        const contexts = workloads.length === 0 ? [void 0] : workloads.map(({ demandProfile }) => demandProfile.inputTokensPerRequest);
        return contexts.some(
          (context) => ["input_token", "output_token"].every((dimension) => {
            const tokens = context?.isInteger() ? Number(context.toString()) : void 0;
            const price = resolvePrice(
              {
                ...option.priceSelection.query,
                dimension,
                ...tokens === void 0 || !Number.isSafeInteger(tokens) ? {} : { contextTokens: tokens }
              },
              option.priceSelection.revisions
            );
            return price.status === "resolved" && !hasUnsupportedApiConditions(price.price);
          })
        );
      }
      return option.pricing.inputPerMillion !== void 0 && option.pricing.outputPerMillion !== void 0;
    case "gpu":
      return option.acquisition.pricePerGpu !== void 0 || option.acquisition.pricePerUnit !== void 0;
    case "seat":
      return option.subscription.pricePerSeatPerMonth !== void 0;
  }
}

// src/application/reference-data/reference-release.ts
function userBasisOf(template) {
  return "users" in template ? "users" : "participation";
}

// src/application/scenario/hardware-option-issues.ts
var CONTENT_HASH_PATTERN = /^[0-9a-f]{64}$/;
function hardwareOptionIds(input) {
  return (input.hardwareOptions ?? []).map(({ optionId }) => optionId);
}
function hardwareOptionIssues(input, release) {
  const options = input.hardwareOptions ?? [];
  if (options.length === 0) {
    return [];
  }
  if (input.schemaVersion === BASE_SCENARIO_SCHEMA_VERSION) {
    return [
      issue(
        "hardwareOptions",
        "UNSUPPORTED_VERSION",
        "하드웨어 대안은 형식 4~6에서 입력할 수 있다"
      )
    ];
  }
  if (options.length > MAX_HARDWARE_OPTIONS) {
    return [
      issue(
        "hardwareOptions",
        "TOO_MANY_OPTIONS",
        `하드웨어 대안은 ${MAX_HARDWARE_OPTIONS}개까지 추가할 수 있다`
      )
    ];
  }
  const known = new Set(release.options.map(({ id }) => id));
  const workloadIds = release.workloads.map(({ id }) => id);
  return options.flatMap((option) => {
    const duplicate = known.has(option.optionId);
    known.add(option.optionId);
    return [
      ...duplicate ? [
        issue(
          `hardwareOptions.${option.optionId}.optionId`,
          "DUPLICATE_OPTION",
          "다른 배포 방식과 같은 ID다"
        )
      ] : [],
      ...optionFieldIssues(option, `hardwareOptions.${option.optionId}`, workloadIds)
    ];
  });
}
function optionFieldIssues(option, base, workloadIds) {
  const { price } = option;
  return [
    ...oneOf(option.hosting, HARDWARE_OPTION_HOSTINGS) ? [] : [issue(`${base}.hosting`, "INVALID_VALUE", "정의되지 않은 호스팅 방식이다")],
    ...CONTENT_HASH_PATTERN.test(option.snapshotHash) ? [] : [issue(`${base}.snapshotHash`, "INVALID_VALUE", "스냅숏 내용 해시 형식이 아니다")],
    ...integerIssues(option.gpusPerUnit, `${base}.gpusPerUnit`),
    ...decimalIssues(price.hourlyPerGpu, `${base}.price.hourlyPerGpu`, { positive: true }),
    ...oneOf(price.source, GPU_PRICE_SOURCES) ? [] : [issue(`${base}.price.source`, "INVALID_VALUE", "정의되지 않은 가격 출처다")],
    ...oneOf(price.pricingCondition, RENTAL_PRICING_CONDITIONS) ? [] : [issue(`${base}.price.pricingCondition`, "INVALID_VALUE", "정의되지 않은 단가 조건이다")],
    ...workloadCurveIssues(option, base, workloadIds)
  ];
}
function integerIssues(text, path) {
  const issues = decimalIssues(text, path, { positive: true });
  if (issues.length > 0) {
    return issues;
  }
  return parseDecimal(text)?.isInteger() === true ? [] : [issue(path, "NOT_INTEGER", "정수로 입력한다")];
}
function workloadCurveIssues(option, base, workloadIds) {
  const entries = Object.entries(option.workloads);
  if (entries.length === 0) {
    return [issue(`${base}.workloads`, "MISSING", "곡선을 적용한 업무가 없다")];
  }
  return entries.flatMap(([workloadId, curve]) => {
    const path = `${base}.workloads.${workloadId}`;
    if (!workloadIds.includes(workloadId)) {
      return [issue(path, "UNKNOWN_WORKLOAD", "기준정보에 없는 업무다")];
    }
    return [
      ...curve.curveId === "" ? [issue(`${path}.curveId`, "MISSING", "곡선 ID가 없다")] : [],
      ...decimalIssues(curve.operatingPoint, `${path}.operatingPoint`, { positive: true })
    ];
  });
}

// src/application/scenario/reference-selection-issues.ts
var DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
function isCalendarDate(text) {
  const match = DATE.exec(text);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function fxSelectionIssues(input) {
  const { exchangeRateRevisionId, exchangeRate } = input.references;
  if (exchangeRateRevisionId === null && exchangeRate === void 0) return [];
  if (exchangeRate === void 0)
    return [
      issue("references.exchangeRate", "FX_SELECTION_INCOMPLETE", "선택한 환율 개정의 값이 없다")
    ];
  if (exchangeRateRevisionId === null)
    return [
      issue(
        "references.exchangeRateRevisionId",
        "FX_SELECTION_INCOMPLETE",
        "환율 값에 해당하는 개정 ID가 없다"
      )
    ];
  if (input.exchangeRate !== void 0)
    return [
      issue(
        "exchangeRate",
        "FX_SELECTION_CONFLICT",
        "환율 개정을 선택하면 사용자 입력 환율을 함께 지정할 수 없다"
      )
    ];
  if (input.displayCurrency === void 0)
    return [
      issue(
        "references.exchangeRate",
        "NOT_APPLICABLE",
        "환산하지 않는 시나리오에는 환율을 선택하지 않는다"
      )
    ];
  const issues = decimalIssues(exchangeRate.rate, "references.exchangeRate.rate", {
    positive: true
  });
  if (!isCalendarDate(exchangeRate.asOf))
    issues.push(issue("references.exchangeRate.asOf", "INVALID_DATE", "YYYY-MM-DD 날짜가 아니다"));
  if (!oneOf(exchangeRate.provider, FX_SELECTION_PROVIDERS))
    issues.push(
      issue("references.exchangeRate.provider", "INVALID_VALUE", "정의되지 않은 제공자다")
    );
  return issues;
}
function referenceSelectionIssues(input) {
  const references = input.references;
  if (input.schemaVersion !== REFERENCE_SCENARIO_SCHEMA_VERSION && input.schemaVersion !== DECISION_SCENARIO_SCHEMA_VERSION)
    return references === void 0 ? [] : [issue("references", "UNSUPPORTED_VERSION", "참조 선택은 형식 5·6에서 입력할 수 있다")];
  if (references === void 0)
    return input.schemaVersion === DECISION_SCENARIO_SCHEMA_VERSION ? [] : [issue("references", "REQUIRED", "형식 5에는 참조 선택이 필요하다")];
  const issues = [];
  if (!oneOf(references.contractPolicy, REFERENCE_CONTRACT_POLICIES))
    issues.push(issue("references.contractPolicy", "INVALID_VALUE", "정의되지 않은 정책이다"));
  else if (references.contractPolicy === "public_only" && references.contractReleaseId !== null)
    issues.push(
      issue(
        "references.contractReleaseId",
        "CONTRACT_NOT_ALLOWED",
        "공개 가격만 사용하는 정책에는 계약 버전을 선택할 수 없다"
      )
    );
  else if (references.contractPolicy !== "public_only" && references.contractReleaseId === null)
    issues.push(
      issue(
        "references.contractReleaseId",
        "CONTRACT_REQUIRED",
        "계약 정책에는 계약 버전이 필요하다"
      )
    );
  else if (input.releaseId !== (references.contractReleaseId ?? references.publicReleaseId))
    issues.push(
      issue(
        "releaseId",
        "REFERENCE_RELEASE_MISMATCH",
        "계산 기준정보는 계약 버전 또는 공개 전용의 공개 버전이어야 한다"
      )
    );
  if (!isCalendarDate(references.valuationDate))
    issues.push(issue("references.valuationDate", "INVALID_DATE", "YYYY-MM-DD 날짜가 아니다"));
  issues.push(...fxSelectionIssues(input));
  const seen = /* @__PURE__ */ new Set();
  const utilizations = /* @__PURE__ */ new Map();
  for (const selection of references.throughputSelections) {
    const path = `references.throughputSelections.${selection.optionId}.${selection.workloadId}`;
    const key = `${selection.optionId}\0${selection.workloadId}`;
    if (seen.has(key))
      issues.push(issue(path, "DUPLICATE_SELECTION", "대안·업무마다 성능 선택은 1개다"));
    seen.add(key);
    issues.push(
      ...decimalIssues(selection.utilization, `${path}.utilization`, {
        positive: true,
        max: Decimal.ONE
      })
    );
    const option = input.hardwareOptions?.find(({ optionId }) => optionId === selection.optionId);
    if (option === void 0) {
      issues.push(issue(path, "UNKNOWN_OPTION", "시나리오에 없는 하드웨어 대안이다"));
      continue;
    }
    if (!Object.hasOwn(option.workloads, selection.workloadId))
      issues.push(
        issue(path, "UNKNOWN_WORKLOAD_CURVE", "하드웨어 대안에 곡선을 선택하지 않은 업무다")
      );
    const utilization = utilizations.get(selection.optionId);
    if (utilization === void 0) utilizations.set(selection.optionId, selection.utilization);
    else if (utilization !== selection.utilization)
      issues.push(
        issue(
          `${path}.utilization`,
          "UTILIZATION_CONFLICT",
          "하드웨어 대안 1개의 성능 선택은 같은 가동률을 사용한다"
        )
      );
  }
  return issues;
}

// src/application/scenario/scenario-validation.ts
var MIN_THROUGHPUT = Decimal.ONE;
function validateScenarioFields(input, release) {
  return [
    ...input.schemaVersion === BASE_SCENARIO_SCHEMA_VERSION || input.schemaVersion === SCENARIO_SCHEMA_VERSION || input.schemaVersion === REFERENCE_SCENARIO_SCHEMA_VERSION || input.schemaVersion === DECISION_SCENARIO_SCHEMA_VERSION ? [] : [issue("schemaVersion", "UNSUPPORTED_VERSION", "지원하지 않는 시나리오 버전이다")],
    ...input.workloadSetId === release.workloadSet.id ? [] : [
      issue(
        "workloadSetId",
        "WORKLOAD_SET_MISMATCH",
        "기준정보에 적용한 업무 묶음과 다른 업무 묶음이다"
      )
    ],
    ...oneOf(input.pricingCondition, RENTAL_PRICING_CONDITIONS) ? [] : [issue("pricingCondition", "INVALID_VALUE", "정의되지 않은 단가 조건이다")],
    ...periodIssues(input, release),
    ...workloadIssues(input, release),
    ...throughputIssues(input),
    ...budgetIssues(input, release),
    ...displayCurrencyIssues(input, release),
    ...hardwareOptionIssues(input, release),
    ...apiOptionIssues(input, release),
    ...referenceSelectionIssues(input),
    ...vendorPriceSelectionIssues(input, release),
    ...selectionShapeIssues(input, release, "selection"),
    ...selectionShapeIssues(input, release, "baselineSelection")
  ];
}
function validateSelections(model) {
  return ["selection", "baselineSelection"].flatMap(
    (key) => model.workloads.flatMap((workload) => {
      const option = model.options.find(({ id }) => id === model.input[key][workload.id]);
      if (option === void 0 || evaluateEligibility(workload, option).eligible) {
        return [];
      }
      return [
        issue(
          `${key}.${workload.id}`,
          "INELIGIBLE_OPTION",
          "업무 조건을 충족하지 않는 배포 방식이다"
        )
      ];
    })
  );
}
var EMPLOYEES_RANGE = { min: Decimal.ZERO };
function periodIssues(input, release) {
  const releaseIds = release.periods.map(({ periodId }) => periodId);
  return [
    ...release.periods.flatMap(({ periodId }) => {
      const entries = input.periods.filter((period) => period.periodId === periodId);
      if (entries.length > 1) {
        return [issue(`periods.${periodId}`, "DUPLICATE", "같은 기간을 두 번 입력했다")];
      }
      return decimalIssues(entries[0]?.employees, `periods.${periodId}.employees`, EMPLOYEES_RANGE);
    }),
    ...input.periods.filter(({ periodId }) => !releaseIds.includes(periodId)).map(
      ({ periodId }) => issue(`periods.${periodId}`, "UNKNOWN_PERIOD", "기준정보에 없는 기간이다")
    )
  ];
}
function workloadIssues(input, release) {
  const releaseIds = release.workloads.map(({ id }) => id);
  const periodIds = release.periods.map(({ periodId }) => periodId);
  const employees = validEmployees(input);
  return [
    ...release.workloads.flatMap((template) => {
      const { id } = template;
      const entries = input.workloads.filter(({ workloadId }) => workloadId === id);
      const [entry] = entries;
      if (entry === void 0 || entries.length > 1) {
        return [
          entry === void 0 ? issue(`workloads.${id}`, "MISSING", "업무 입력이 없다") : issue(`workloads.${id}`, "DUPLICATE", "같은 업무를 두 번 입력했다")
        ];
      }
      const base = `workloads.${id}`;
      return [
        ...entry.requiredTier === null || oneOf(entry.requiredTier, QUALITY_TIERS) ? [] : [issue(`${base}.requiredTier`, "INVALID_VALUE", "정의되지 않은 품질 등급이다")],
        ...oneOf(entry.dataRequirement, DATA_REQUIREMENTS) ? [] : [
          issue(
            `${base}.dataRequirement`,
            "INVALID_VALUE",
            "정의되지 않은 데이터 처리 조건이다"
          )
        ],
        ...audienceIssues(entry, template, periodIds, base),
        ...userBasisOf(template) === "users" ? employeeLimitIssues(entry, periodIds, employees, base) : [],
        ...demandIssues(entry.demand, base),
        ...responseTargetIssues(entry.responseTarget, base)
      ];
    }),
    ...input.workloads.filter(({ workloadId }) => !releaseIds.includes(workloadId)).map(
      ({ workloadId }) => issue(`workloads.${workloadId}`, "UNKNOWN_WORKLOAD", "기준정보에 없는 업무다")
    )
  ];
}
var AUDIENCE_FIELDS = {
  participation: {
    field: "participationRates",
    range: { min: Decimal.ZERO, max: Decimal.ONE },
    other: "users",
    message: "참여율을 사용하는 업무에는 업무별 사용자 수를 입력하지 않는다"
  },
  users: {
    field: "users",
    range: { min: Decimal.ZERO },
    other: "participationRates",
    message: "업무별 사용자 수를 사용하는 업무에는 참여율을 입력하지 않는다"
  }
};
function audienceIssues(entry, template, periodIds, base) {
  const { field, range, other, message } = AUDIENCE_FIELDS[userBasisOf(template)];
  const entered = entry[field] ?? {};
  return [
    ...periodIds.flatMap(
      (periodId) => decimalIssues(
        Object.hasOwn(entered, periodId) ? entered[periodId] : void 0,
        `${base}.${field}.${periodId}`,
        range
      )
    ),
    ...Object.keys(entered).filter((periodId) => !periodIds.includes(periodId)).map(
      (periodId) => issue(`${base}.${field}.${periodId}`, "UNKNOWN_PERIOD", "기준정보에 없는 기간이다")
    ),
    ...entry[other] === void 0 ? [] : [issue(`${base}.${other}`, "UNEXPECTED_FIELD", message)]
  ];
}
function employeeLimitIssues(entry, periodIds, employees, base) {
  const entered = entry.users ?? {};
  return periodIds.flatMap((periodId) => {
    const users = validDecimal(
      Object.hasOwn(entered, periodId) ? entered[periodId] : void 0,
      AUDIENCE_FIELDS.users.range
    );
    const limit = employees.get(periodId);
    return users === void 0 || limit === void 0 || users.compare(limit) <= 0 ? [] : [
      issue(
        `${base}.users.${periodId}`,
        "EXCEEDS_EMPLOYEES",
        "업무 사용자 수는 기간 직원 수를 넘을 수 없다"
      )
    ];
  });
}
function validEmployees(input) {
  return new Map(
    input.periods.flatMap(({ periodId, employees }) => {
      const value = validDecimal(employees, EMPLOYEES_RANGE);
      return value === void 0 ? [] : [[periodId, value]];
    })
  );
}
function validDecimal(text, range) {
  return text === void 0 || decimalIssues(text, "", range).length > 0 ? void 0 : parseDecimal(text);
}
var DEMAND_RANGES = {
  requestsPerUserPerDay: { min: Decimal.ZERO },
  inputTokensPerRequest: { min: Decimal.ZERO },
  outputTokensPerRequest: { min: Decimal.ZERO },
  multiplier: { positive: true },
  workingDaysPerMonth: { min: Decimal.ZERO, max: MAX_DAYS_PER_MONTH }
};
function demandIssues(demand, base) {
  if (demand === void 0) {
    return [];
  }
  return Object.entries(demand).flatMap(([field, text]) => {
    const path = `${base}.demand.${field}`;
    if (!oneOf(field, DEMAND_PROFILE_FIELDS)) {
      return [issue(path, "UNKNOWN_FIELD", "정의되지 않은 수요 가정 항목이다")];
    }
    return text === void 0 ? [] : decimalIssues(text, path, DEMAND_RANGES[field]);
  });
}
function responseTargetIssues(target, base) {
  if (target === void 0) {
    return [];
  }
  const entered = (text) => text === "" ? void 0 : text;
  return [
    ...decimalIssues(entered(target.outputTokens), `${base}.responseTarget.outputTokens`, {
      positive: true,
      max: MAX_RESPONSE_OUTPUT_TOKENS
    }),
    ...decimalIssues(
      entered(target.completionSeconds),
      `${base}.responseTarget.completionSeconds`,
      { positive: true, max: MAX_COMPLETION_SECONDS }
    )
  ];
}
function throughputIssues(input) {
  const { throughput } = input;
  if (throughput === void 0) {
    return [];
  }
  return [
    ...decimalIssues(throughput.tokensPerGpuPerMonth, "throughput.tokensPerGpuPerMonth", {
      min: MIN_THROUGHPUT
    }),
    ...oneOf(throughput.source, THROUGHPUT_SOURCES) ? [] : [issue("throughput.source", "INVALID_VALUE", "정의되지 않은 처리량 출처다")],
    ...throughput.curve === void 0 ? [] : curveIssues(throughput.curve)
  ];
}
var CURVE_PATH = "throughput.curve";
function curveIssues(curve) {
  if (curve.length === 0) {
    return [issue(CURVE_PATH, "EMPTY", "처리량 곡선에는 측정점이 1개 이상 필요하다")];
  }
  if (curve.length > MAX_THROUGHPUT_CURVE_POINTS) {
    return [
      issue(
        CURVE_PATH,
        "TOO_MANY_POINTS",
        `처리량 곡선의 측정점은 ${MAX_THROUGHPUT_CURVE_POINTS}개까지 사용한다`
      )
    ];
  }
  const valueIssues = curve.flatMap((point) => [
    ...decimalIssues(point.interactivity, CURVE_PATH, { positive: true }),
    ...decimalIssues(point.tokensPerGpuPerMonth, CURVE_PATH, { min: MIN_THROUGHPUT })
  ]);
  if (valueIssues.length > 0) {
    return valueIssues.filter(
      (item, index) => valueIssues.findIndex(({ code }) => code === item.code) === index
    );
  }
  const points = curve.map((point) => ({
    interactivity: Decimal.parse(point.interactivity),
    throughput: Decimal.parse(point.tokensPerGpuPerMonth)
  })).toSorted((left, right) => left.interactivity.compare(right.interactivity));
  const neighbors = points.slice(1).map((point, index) => ({ point, previous: points[index] }));
  return [
    ...neighbors.some(({ point, previous }) => previous?.interactivity.equals(point.interactivity)) ? [issue(CURVE_PATH, "DUPLICATE_INTERACTIVITY", "응답 속도가 같은 측정점이 두 번 있다")] : [],
    ...neighbors.some(
      ({ point, previous }) => previous !== void 0 && point.throughput.compare(previous.throughput) > 0
    ) ? [issue(CURVE_PATH, "NOT_DECREASING", "응답 속도가 높을수록 처리량이 같거나 낮아야 한다")] : []
  ];
}
function budgetIssues(input, release) {
  const { budget } = input;
  if (budget === void 0) {
    return [];
  }
  const currency = budget.currency === release.currency ? [] : [issue("budget.currency", "CURRENCY_MISMATCH", "기준정보 통화와 다른 예산 통화다")];
  switch (budget.mode) {
    case "total":
      return [...currency, ...decimalIssues(budget.total, "budget.total", { min: Decimal.ZERO })];
    case "periods": {
      const periodIds = release.periods.map(({ periodId }) => periodId);
      return [
        ...currency,
        ...periodIds.flatMap(
          (periodId) => decimalIssues(
            Object.hasOwn(budget.periods, periodId) ? budget.periods[periodId] : void 0,
            `budget.periods.${periodId}`,
            { min: Decimal.ZERO }
          )
        ),
        ...Object.keys(budget.periods).filter((periodId) => !periodIds.includes(periodId)).map(
          (periodId) => issue(`budget.periods.${periodId}`, "UNKNOWN_PERIOD", "기준정보에 없는 기간이다")
        )
      ];
    }
    default:
      return oneOf(budget.mode, BUDGET_MODES) ? currency : [issue("budget.mode", "INVALID_VALUE", "정의되지 않은 예산 입력 방식이다")];
  }
}
function displayCurrencyIssues(input, release) {
  const { displayCurrency, exchangeRate } = input;
  const known = [release.currency, ...release.exchangeRates.map(({ currency }) => currency)];
  const currencyIssues = displayCurrency === void 0 || known.includes(displayCurrency) ? [] : [issue("displayCurrency", "UNKNOWN_CURRENCY", "기준정보에 환율이 없는 표시 통화다")];
  if (exchangeRate === void 0) {
    return currencyIssues;
  }
  const converts = displayCurrency !== void 0 && displayCurrency !== release.currency;
  return [
    ...currencyIssues,
    ...converts ? decimalIssues(exchangeRate, "exchangeRate", { positive: true }) : [
      issue(
        "exchangeRate",
        "NOT_APPLICABLE",
        "환산하지 않는 표시 통화에는 환율을 입력하지 않는다"
      )
    ]
  ];
}
function selectionShapeIssues(input, release, key) {
  const selection = input[key];
  const workloadIds = release.workloads.map(({ id }) => id);
  const optionIds = [
    ...release.options.map(({ id }) => id),
    ...hardwareOptionIds(input),
    ...(input.apiOptions ?? []).map(({ id }) => id)
  ];
  return [
    ...workloadIds.flatMap((workloadId) => {
      const optionId = Object.hasOwn(selection, workloadId) ? selection[workloadId] : void 0;
      if (optionId === void 0) {
        return [issue(`${key}.${workloadId}`, "MISSING", "업무의 배포 방식을 선택하지 않았다")];
      }
      return optionIds.includes(optionId) ? [] : [issue(`${key}.${workloadId}`, "UNKNOWN_OPTION", "기준정보에 없는 배포 방식이다")];
    }),
    ...Object.keys(selection).filter((workloadId) => !workloadIds.includes(workloadId)).map(
      (workloadId) => issue(`${key}.${workloadId}`, "UNKNOWN_WORKLOAD", "기준정보에 없는 업무다")
    )
  ];
}

// src/application/scenario/experiment-settings.ts
var SHARE = { min: Decimal.ZERO, max: Decimal.ONE };
var TOP_SHARE = { ...SHARE, excludeMax: true };
var REDUCTION = { ...SHARE, excludeMin: true, excludeMax: true };
var POSITIVE_SHARE = { ...SHARE, excludeMin: true };
var HEADROOM = { min: Decimal.ONE };
function assessExperiments(input, release, options = release.options) {
  const context = { input, release, options };
  return Object.freeze(EXPERIMENT_KINDS.map((kind) => assessExperiment(kind, context)));
}
function assessExperiment(kind, context) {
  const experiments = context.input.experiments ?? {};
  switch (kind) {
    case "model_routing":
      return assessModelRouting(experiments.modelRouting, context);
    case "context_reduction":
      return assessContextReduction(experiments.contextReduction, context);
    case "prompt_caching":
      return assessPromptCaching(experiments.promptCaching, context);
    case "batch_processing":
      return assessBatchProcessing(experiments.batchProcessing, context);
    case "commitment":
      return assessCommitment(experiments.commitment, context);
    case "gpu_operations":
      return assessGpuOperations(experiments.gpuOperations, context);
  }
}
function assessModelRouting(settings, context) {
  const option = context.options.find(({ id }) => id === settings?.routedOptionId);
  const target = {
    kind: "model_routing",
    ...option === void 0 || option.kind === "seat" ? {} : { routedOptionId: option.id }
  };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = pathOf("model_routing");
  const workloadIds = workloadField(settings, context, path);
  const topShare = ratioField(settings.topShare, `${path}.topShare`, TOP_SHARE);
  const routedPath = `${path}.routedOptionId`;
  const routed = settings.routedOptionId === "" ? { missing: [routedPath], issues: [] } : option === void 0 ? {
    missing: [],
    issues: [issue(routedPath, "UNKNOWN_OPTION", "기준정보에 없는 배포 방식이다")]
  } : option.kind === "seat" ? {
    missing: [],
    issues: [
      issue(routedPath, "SEAT_OPTION", "좌석형 대안은 요청을 나눠 처리할 수 없다")
    ]
  } : { value: option.id, missing: [], issues: [] };
  return assessed(target, [workloadIds, topShare, routed], [], () => ({
    kind: "model_routing",
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    topShare: required(topShare.value, `${path}.topShare`),
    routedOptionId: required(routed.value, routedPath)
  }));
}
function assessContextReduction(settings, context) {
  const target = { kind: "context_reduction" };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = pathOf("context_reduction");
  const workloadIds = workloadField(settings, context, path);
  const reduction = ratioField(settings.reduction, `${path}.reduction`, REDUCTION);
  return assessed(target, [workloadIds, reduction], [], () => ({
    kind: "context_reduction",
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    reduction: required(reduction.value, `${path}.reduction`)
  }));
}
function assessPromptCaching(settings, context) {
  const target = { kind: "prompt_caching" };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = pathOf("prompt_caching");
  const workloadIds = workloadField(settings, context, path);
  const readShare = ratioField(settings.readShare, `${path}.readShare`, SHARE);
  const writeShare = ratioField(settings.writeShare, `${path}.writeShare`, SHARE);
  const exceeded = readShare.value !== void 0 && writeShare.value !== void 0 && readShare.value.plus(writeShare.value).compare(Decimal.ONE) > 0;
  return assessed(
    target,
    [workloadIds, readShare, writeShare],
    exceeded ? [issue(path, "SHARE_SUM_EXCEEDED", "캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다")] : [],
    () => ({
      kind: "prompt_caching",
      workloadIds: required(workloadIds.value, `${path}.workloadIds`),
      readShare: required(readShare.value, `${path}.readShare`),
      writeShare: required(writeShare.value, `${path}.writeShare`)
    })
  );
}
function assessBatchProcessing(settings, context) {
  const target = { kind: "batch_processing" };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = pathOf("batch_processing");
  const workloadIds = workloadField(settings, context, path);
  const share = ratioField(settings.share, `${path}.share`, POSITIVE_SHARE);
  return assessed(target, [workloadIds, share], [], () => ({
    kind: "batch_processing",
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    share: required(share.value, `${path}.share`)
  }));
}
function assessCommitment(settings, context) {
  const target = { kind: "commitment" };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = `${pathOf("commitment")}.pricingCondition`;
  const { pricingCondition } = settings;
  if (pricingCondition === "") {
    return notReady(target, [path], []);
  }
  if (!RENTAL_PRICING_CONDITIONS.includes(pricingCondition)) {
    return notReady(target, [], [issue(path, "INVALID_VALUE", "정의되지 않은 단가 조건이다")]);
  }
  if (pricingCondition === context.input.pricingCondition) {
    return notReady(
      target,
      [],
      [issue(path, "SAME_PRICING_CONDITION", "시나리오와 같은 단가 조건이다")]
    );
  }
  return assessed(target, [], [], () => ({
    kind: "commitment",
    pricingCondition,
    repricedOptions: releaseOptionsAt(context.input, context.release, pricingCondition)
  }));
}
function assessGpuOperations(settings, context) {
  const target = { kind: "gpu_operations" };
  if (settings?.enabled !== true) {
    return disabled(target);
  }
  const path = pathOf("gpu_operations");
  const utilizationPath = `${path}.utilization`;
  const headroomPath = `${path}.headroomFactor`;
  if (settings.utilization === "" && settings.headroomFactor === "") {
    return notReady(target, [utilizationPath, headroomPath], []);
  }
  const utilization = settings.utilization === "" ? void 0 : ratioField(settings.utilization, utilizationPath, POSITIVE_SHARE);
  const headroom = settings.headroomFactor === "" ? void 0 : ratioField(settings.headroomFactor, headroomPath, HEADROOM);
  const fields = [utilization, headroom].filter((field) => field !== void 0);
  const reference = context.release.gpuSizing;
  return assessed(target, fields, [], () => {
    const headroomFactor = headroom === void 0 ? void 0 : required(headroom.value, headroomPath);
    const headroomSource = headroomFactor === void 0 ? void 0 : sourceOf(headroomFactor, reference.headroomFactor);
    return {
      kind: "gpu_operations",
      ...utilization === void 0 ? {} : {
        utilization: {
          target: required(utilization.value, utilizationPath),
          base: reference.utilization.value,
          targetSourceRef: USER_INPUT_SOURCE,
          ...reference.utilization.sourceRef === void 0 ? {} : { baseSourceRef: reference.utilization.sourceRef }
        }
      },
      ...headroomFactor === void 0 ? {} : { headroomFactor },
      ...headroomSource === void 0 ? {} : { headroomFactorSourceRef: headroomSource }
    };
  });
}
function pathOf(kind) {
  return `experiments.${EXPERIMENT_SETTING_KEYS[kind]}`;
}
function workloadField(settings, context, base) {
  const path = `${base}.workloadIds`;
  const { workloadIds } = settings;
  const known = context.release.workloads.map(({ id }) => id);
  const issues = [
    ...workloadIds.every((id) => known.includes(id)) ? [] : [issue(path, "UNKNOWN_WORKLOAD", "기준정보에 없는 업무다")],
    ...workloadIds.some((id, index) => workloadIds.indexOf(id) !== index) ? [issue(path, "DUPLICATE", "같은 업무를 두 번 골랐다")] : []
  ];
  if (issues.length > 0) {
    return { missing: [], issues };
  }
  return workloadIds.length === 0 ? { missing: [path], issues: [] } : { value: Object.freeze([...workloadIds]), missing: [], issues: [] };
}
function ratioField(text, path, range) {
  if (text === "") {
    return { missing: [path], issues: [] };
  }
  const issues = decimalIssues(text, path, {
    min: range.min,
    ...range.max === void 0 ? {} : { max: range.max }
  });
  if (issues.length > 0) {
    return { missing: [], issues };
  }
  const value = Decimal.parse(text);
  const excluded = range.excludeMin === true && value.equals(range.min) || range.excludeMax === true && range.max !== void 0 && value.equals(range.max);
  return excluded ? { missing: [], issues: [issue(path, "OUT_OF_RANGE", "허용 범위를 벗어났다")] } : { value, missing: [], issues: [] };
}
function disabled(target) {
  return Object.freeze({
    kind: target.kind,
    status: "disabled",
    missing: Object.freeze([]),
    issues: Object.freeze([]),
    target: Object.freeze(target)
  });
}
function assessed(target, fields, extraIssues, build) {
  const missing = fields.flatMap((field) => field.missing);
  const issues = [...fields.flatMap((field) => field.issues), ...extraIssues];
  if (missing.length > 0 || issues.length > 0) {
    return notReady(target, missing, issues);
  }
  return Object.freeze({
    kind: target.kind,
    status: "ready",
    missing: Object.freeze([]),
    issues: Object.freeze([]),
    target: Object.freeze(target),
    experiment: Object.freeze(build())
  });
}
function notReady(target, missing, issues) {
  return Object.freeze({
    kind: target.kind,
    status: issues.length > 0 ? "invalid" : "needs_input",
    missing: Object.freeze([...missing]),
    issues: Object.freeze([...issues]),
    target: Object.freeze(target)
  });
}

// src/application/scenario/adopted-improvements.ts
function assessAdoptedImprovements(input, release, options = release.options) {
  const rules = input.adoptedImprovements ?? {};
  const known = Object.values(EXPERIMENT_SETTING_KEYS);
  const issues = Object.keys(rules).filter((key) => !known.includes(key)).map((key) => ({
    path: `adoptedImprovements.${key}`,
    code: "UNKNOWN_IMPROVEMENT",
    message: "정의되지 않은 개선 종류다."
  }));
  const assessments = assessExperiments({ ...input, experiments: rules }, release, options);
  for (const assessment of assessments) {
    issues.push(
      ...assessment.issues.map((issue2) => ({
        ...issue2,
        path: issue2.path.replace(/^experiments/, "adoptedImprovements")
      }))
    );
    issues.push(
      ...assessment.missing.map((path) => ({
        path: path.replace(/^experiments/, "adoptedImprovements"),
        code: "MISSING",
        message: "채택할 규칙의 값을 입력한다."
      }))
    );
  }
  if (issues.length > 0)
    throw new ApplicationError("INVALID_SCENARIO", "채택할 개선 규칙을 확인한다.", issues);
  return assessments;
}

// src/application/scenario/mix-evaluation.ts
function evaluateMix(model, selection, role) {
  const input = mixInputOf(model, selection);
  if (role === "baseline") return evaluateMixInput(input);
  const experiments = assessAdoptedImprovements(model.input, model.release, model.options).flatMap(
    ({ experiment }) => experiment === void 0 ? [] : [experiment]
  );
  if (experiments.length === 0) return evaluateMixInput(input);
  const application = applyExperiments(input, experiments);
  return evaluateExperimentApplication(application, selection, input.options);
}
function evaluateExperimentApplication(application, selection, originalOptions) {
  const { input } = application;
  const measurementMissing = application.scopes.filter(({ kind }) => kind === "context_reduction").flatMap(
    ({ applied }) => applied.flatMap((workloadId) => {
      const option = originalOptions.find(({ id }) => id === input.selection[workloadId]);
      return option?.kind === "gpu" && (option.capacity.measured !== void 0 || option.capacity.throughput?.source === "measured") ? [`measurements.${workloadId}.changedContext`] : [];
    })
  );
  const missing = application.scopes.flatMap(
    (scope) => scope.kind === "commitment" || scope.kind === "gpu_operations" ? scope.applied.length === 0 ? [`adoptedImprovements.${scope.kind}`] : [] : scope.skipped.map(
      ({ workloadId }) => `adoptedImprovements.${scope.kind}.${(Object.hasOwn(application.origins, workloadId) ? application.origins[workloadId] : void 0) ?? workloadId}`
    )
  );
  if (missing.length > 0 || measurementMissing.length > 0) {
    const cumulative = unknownCost(
      measurementMissing.length > 0 ? "MEASURED_CONTEXT_UNSUPPORTED" : "ADOPTED_IMPROVEMENT_NOT_APPLICABLE",
      [...missing, ...measurementMissing]
    );
    const periods = input.periods.map(({ periodId }) => ({
      periodId,
      options: [],
      workloads: [],
      total: cumulative
    }));
    return Object.freeze({
      selection,
      application,
      cumulative,
      result: {
        periods,
        tco: accumulateTco(periods.map(({ periodId, total }) => ({ periodId, cost: total })))
      }
    });
  }
  return Object.freeze({ ...evaluateMixInput(application.input), selection, application });
}
function evaluateSingleChange(model, selected, workloadId, optionId) {
  return selected.selection[workloadId] === optionId ? selected : evaluateMix(model, { ...selected.selection, [workloadId]: optionId }, "candidate");
}
function mixInputOf(model, selection) {
  return {
    workloads: model.workloads,
    options: model.options,
    periods: model.periods.map(({ periodId, months, employees }) => ({
      periodId,
      months,
      employees
    })),
    demands: model.demands.map(({ workloadId, periodId, result: demand }) => ({
      workloadId,
      periodId,
      monthly: demand.monthly,
      users: demand.users,
      monthlyRequests: demand.monthlyRequests
    })),
    selection
  };
}
function evaluateMixInput(input) {
  const result = buildDeploymentMix(input);
  const evaluation = {
    selection: input.selection,
    result,
    cumulative: sumCosts(result.periods.map(({ total }) => total))
  };
  return Object.freeze(evaluation);
}
function workloadPeriodCosts(result, workloadId, origins = {}) {
  return result.periods.map(({ workloads }) => {
    const costs = workloads.filter((item) => item.workloadId === workloadId || origins[item.workloadId] === workloadId).map(({ cost: cost2 }) => cost2);
    return costs.length === 0 ? unknownCost("WORKLOAD_COST_NOT_ESTIMATED", [workloadId]) : sumCosts(costs);
  });
}
function workloadCumulative(result, workloadId, origins = {}) {
  return sumCosts(workloadPeriodCosts(result, workloadId, origins));
}
function preferenceOf(selection, baseline) {
  if (selection.status !== "calculated" || baseline.status !== "calculated") {
    return "undetermined";
  }
  return selection.value.compare(baseline.value) <= 0 ? "selection" : "baseline";
}
function comparabilityOf(model, selections, demandBasisId) {
  const selectedIds = new Set(selections.flatMap((selection) => Object.values(selection)));
  const options = model.options.filter(({ id }) => selectedIds.has(id));
  const result = {
    ...checkComparability(options.map((option) => comparisonSubjectOf(option, demandBasisId))),
    optionIds: Object.freeze(options.map(({ id }) => id))
  };
  return Object.freeze(result);
}

// src/application/mappers/domain-dto.ts
function toMoneyDto(money) {
  return Object.freeze({ amount: money.amount.toString(), currency: money.currency });
}
function toCostValueDto(cost2, moneyDto = toMoneyDto) {
  switch (cost2.status) {
    case "calculated":
      return Object.freeze({ status: "calculated", value: moneyDto(cost2.value) });
    case "unknown":
      return Object.freeze({
        status: "unknown",
        reasonCode: cost2.reasonCode,
        missingFields: Object.freeze([...cost2.missingFields]),
        ...cost2.knownPartial === void 0 ? {} : { knownPartial: moneyDto(cost2.knownPartial) }
      });
    case "not_applicable":
      return Object.freeze({ status: "not_applicable", reasonCode: cost2.reasonCode });
  }
}
function toRatioDto(ratio) {
  return ratio.status === "calculated" ? Object.freeze({ status: "calculated", value: ratio.value.toString() }) : Object.freeze({ status: ratio.status, reasonCode: ratio.reasonCode });
}
function toEvidenceDto(evidence) {
  return Object.freeze({
    formulaId: evidence.formulaId,
    inputs: Object.freeze(evidence.inputs.map((input) => Object.freeze({ ...input }))),
    assumptions: Object.freeze(evidence.assumptions.map((item) => Object.freeze({ ...item })))
  });
}

// src/application/mappers/money-display.ts
var SOURCE_CURRENCY_DISPLAY = Object.freeze({
  money: (value) => toMoneyDto(value),
  cost: (value) => toCostValueDto(value)
});
function moneyDisplayOf(rate) {
  if (rate === void 0) {
    return SOURCE_CURRENCY_DISPLAY;
  }
  const money = (value) => Object.freeze({ ...toMoneyDto(rate.convert(value)), original: toMoneyDto(value) });
  return Object.freeze({ money, cost: (value) => toCostValueDto(value, money) });
}

// src/application/reference-data/scope-release.ts
function scopeRelease(release, workloadSetId) {
  const set = release.workloadSets.find(({ id }) => id === workloadSetId);
  if (set === void 0) {
    return void 0;
  }
  const scoped = {
    releaseId: release.releaseId,
    title: release.title,
    currency: release.currency,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    sourceNote: release.sourceNote,
    ...release.publication === void 0 ? {} : { publication: release.publication },
    ...release.modelRevisions === void 0 ? {} : { modelRevisions: release.modelRevisions },
    gpuSizing: release.gpuSizing,
    options: release.options,
    exchangeRates: release.exchangeRates,
    knownIssues: release.knownIssues,
    workloadSet: summaryOf(set),
    workloadSets: Object.freeze(release.workloadSets.map(summaryOf)),
    periods: set.periods,
    workloads: set.workloads,
    defaults: Object.freeze({
      ...release.defaults,
      selection: set.selection,
      baselineSelection: set.baselineSelection
    }),
    assumptionRanges: Object.freeze(
      release.assumptionRanges.filter(({ workloadSetIds }) => workloadSetIds.includes(set.id)).map(({ assumptionId, label, note, sourceRef, low, high }) => {
        const range = {
          assumptionId,
          label,
          note,
          ...sourceRef === void 0 ? {} : { sourceRef },
          low,
          high
        };
        return Object.freeze(range);
      })
    )
  };
  return Object.freeze(scoped);
}
function summaryOf({ id, name, description }) {
  return Object.freeze({ id, name, description });
}

// src/domain/value-objects/exchange-rate.ts
var ExchangeRate = class _ExchangeRate {
  from;
  to;
  value;
  constructor(from, to, value) {
    this.from = from;
    this.to = to;
    this.value = value;
  }
  /** 두 통화는 ISO 4217 형식이고 서로 달라야 하며, 환율은 0보다 커야 한다. */
  static of(from, to, value) {
    for (const currency of [from, to]) {
      if (!isCurrencyCode(currency)) {
        throw new InvalidCurrencyError(currency);
      }
    }
    if (from === to) {
      throw new InvalidArgumentError(`환산 기준 통화와 대상 통화가 같다: ${from}`);
    }
    requirePositive(value, "exchangeRate");
    return new _ExchangeRate(from, to, value);
  }
  /** 근거에 기록하는 환율 단위다. 예를 들어 'KRW/USD'는 1달러당 원화 금액이다. */
  get unit() {
    return `${this.to}/${this.from}`;
  }
  /** 환산 기준 통화의 금액을 대상 통화로 환산한다. 다른 통화의 금액은 거부한다. */
  convert(money) {
    if (money.currency !== this.from) {
      throw new CurrencyMismatchError(this.from, money.currency);
    }
    return Money.of(money.amount.times(this.value), this.to);
  }
};

// src/domain/services/currency-conversion.ts
function currencyConversionOf(record, override) {
  const reference = record.rate;
  const rate = override === void 0 ? reference : ExchangeRate.of(reference.from, reference.to, override.value);
  const inputs = override === void 0 ? [evidenceInput("exchangeRate", reference.value, reference.unit, record.sourceRef)] : [
    evidenceInput("exchangeRate", rate.value, rate.unit, override.sourceRef),
    evidenceInput("referenceExchangeRate", reference.value, reference.unit, record.sourceRef)
  ];
  return Object.freeze({
    rate,
    evidence: createEvidence(FORMULA_IDS.currencyConversion, inputs, [
      { code: ASSUMPTION_CODES.exchangeRateAsOf, value: record.asOf }
    ])
  });
}

// src/application/scenario/display-currency.ts
var fxRevisionSourceRef = (revisionId) => `fx-revision:${revisionId}`;
function currencyConversionFor(input, release) {
  const { displayCurrency, exchangeRate } = input;
  if (displayCurrency === void 0 || displayCurrency === release.currency) {
    return void 0;
  }
  const selection = input.references?.exchangeRate;
  const revisionId = input.references?.exchangeRateRevisionId ?? null;
  if (selection !== void 0 && revisionId !== null)
    return currencyConversionOf({
      rate: ExchangeRate.of(release.currency, displayCurrency, Decimal.parse(selection.rate)),
      asOf: selection.asOf,
      sourceRef: fxRevisionSourceRef(revisionId)
    });
  const record = required(
    release.exchangeRates.find(({ currency }) => currency === displayCurrency),
    `exchangeRates.${displayCurrency}`
  );
  return currencyConversionOf(
    {
      rate: ExchangeRate.of(release.currency, record.currency, record.rate),
      asOf: record.asOf,
      sourceRef: record.sourceRef
    },
    exchangeRate === void 0 ? void 0 : { value: Decimal.parse(exchangeRate), sourceRef: USER_INPUT_SOURCE }
  );
}

// src/application/scenario/hardware-references.ts
async function loadHardwareReferences(input, sources) {
  const options = input.hardwareOptions ?? [];
  if (options.length === 0) {
    return void 0;
  }
  const { benchmarks, candidates } = sources;
  if (benchmarks === void 0 || candidates === void 0) {
    throw new ApplicationError(
      "REFERENCE_DATA_UNAVAILABLE",
      "하드웨어 대안의 벤치마크 자료를 조회할 수 없다."
    );
  }
  const snapshotIds = [...new Set(options.map(({ snapshotId }) => snapshotId))];
  const [snapshots, candidateList] = await Promise.all([
    Promise.all(snapshotIds.map((snapshotId) => snapshotOf(benchmarks, snapshotId))),
    candidates.listCandidates()
  ]);
  const found = snapshots.filter((snapshot) => snapshot !== void 0);
  return {
    references: { snapshots: found, candidates: candidateList },
    issues: [
      ...options.flatMap((option) => referenceIssues(option, found, candidateList)),
      ...selectionIssues(input, found)
    ]
  };
}
function selectionIssues(input, snapshots) {
  return (input.references?.throughputSelections ?? []).flatMap((selection) => {
    const option = input.hardwareOptions?.find(({ optionId }) => optionId === selection.optionId);
    const workload = option?.workloads[selection.workloadId];
    const snapshot = snapshots.find(({ snapshotId }) => snapshotId === option?.snapshotId);
    if (option === void 0 || workload === void 0 || snapshot === void 0) return [];
    const curve = snapshot.curves.find(({ id }) => id === workload.curveId);
    return curve === void 0 || curve.revisionId === selection.revisionId ? [] : [
      issue(
        `references.throughputSelections.${selection.optionId}.${selection.workloadId}.revisionId`,
        "REVISION_MISMATCH",
        "선택한 성능 개정이 하드웨어 대안의 발행 곡선과 다르다"
      )
    ];
  });
}
async function snapshotOf(benchmarks, snapshotId) {
  try {
    return await benchmarks.getSnapshot(snapshotId);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "BENCHMARK_SNAPSHOT_NOT_FOUND") {
      return void 0;
    }
    throw error;
  }
}
function referenceIssues(option, snapshots, candidates) {
  const path = `hardwareOptions.${option.optionId}`;
  const snapshot = snapshots.find(({ snapshotId }) => snapshotId === option.snapshotId);
  if (snapshot === void 0) {
    return [issue(`${path}.snapshotId`, "UNKNOWN_SNAPSHOT", "벤치마크 스냅숏이 없다")];
  }
  return [
    ...snapshot.contentHash === option.snapshotHash ? [] : [
      issue(
        `${path}.snapshotHash`,
        "SNAPSHOT_HASH_MISMATCH",
        "스냅숏의 내용 해시가 입력과 다르다"
      )
    ],
    ...candidates.some(({ benchmarkModelKey }) => benchmarkModelKey === option.modelKey) ? [] : [issue(`${path}.modelKey`, "UNKNOWN_MODEL", "자체 운영 후보 모델이 아니다")],
    ...snapshot.hardware.some(({ id }) => id === option.hardwareId) ? [] : [issue(`${path}.hardwareId`, "UNKNOWN_HARDWARE", "스냅숏에 없는 하드웨어다")],
    ...Object.entries(option.workloads).flatMap(([workloadId, { curveId }]) => {
      const curvePath = `${path}.workloads.${workloadId}.curveId`;
      const curve = snapshot.curves.find(({ id }) => id === curveId);
      if (curve === void 0) {
        return [issue(curvePath, "UNKNOWN_CURVE", "스냅숏에 없는 곡선이다")];
      }
      return measures(curve, option) ? [] : [
        issue(
          curvePath,
          "CURVE_MISMATCH",
          "하드웨어 대안의 모델·하드웨어·정밀도로 측정한 고정 길이 곡선이 아니다"
        )
      ];
    })
  ];
}
function measures(curve, option) {
  const { key } = curve;
  return key.model === option.modelKey && key.hardwareId === option.hardwareId && key.precision === option.precision && key.benchmarkType === "fixed" && key.isl !== null && key.osl !== null;
}

// src/application/reference-data/model-performance-snapshot.ts
var EPOCH_MODEL_PERFORMANCE_METRIC_IDS = Object.freeze([
  "eci",
  "gpqa_diamond",
  "swe_bench_verified",
  "otis_mock_aime"
]);
var ARTIFICIAL_ANALYSIS_METRICS = Object.freeze([
  { id: "artificial_analysis_intelligence_index", name: "AA Intelligence Index", kind: "index" },
  { id: "artificial_analysis_coding_index", name: "AA Coding Index", kind: "index" },
  { id: "artificial_analysis_agentic_index", name: "AA Agentic Index", kind: "index" },
  {
    id: "artificial_analysis_finance_and_accounting_index",
    name: "AA Finance & Accounting Index",
    kind: "index"
  },
  {
    id: "artificial_analysis_strategy_and_ops_index",
    name: "AA Strategy & Ops Index",
    kind: "index"
  },
  { id: "artificial_analysis_legal_index", name: "AA Legal Index", kind: "index" },
  {
    id: "artificial_analysis_healthcare_and_medical_index",
    name: "AA Healthcare & Medical Index",
    kind: "index"
  },
  { id: "artificial_analysis_engineering_index", name: "AA Engineering Index", kind: "index" },
  { id: "artificial_analysis_economics_index", name: "AA Economics Index", kind: "index" }
]);
var MODEL_PERFORMANCE_METRIC_IDS = Object.freeze([
  ...EPOCH_MODEL_PERFORMANCE_METRIC_IDS,
  ...ARTIFICIAL_ANALYSIS_METRICS.map((row) => row.id)
]);
function subjectKey(subject) {
  return subject.kind === "catalog" ? `catalog:${subject.catalogModelId}` : `self_host_candidate:${subject.benchmarkModelKey}`;
}
function performanceOf(snapshot, subject) {
  const key = subjectKey(subject);
  return snapshot.models.find((model) => subjectKey(model.subject) === key);
}

// src/application/scenario/model-performance-references.ts
async function loadModelPerformanceReferences(input, dependencies, release, publicOnly = false) {
  const rows = input.references?.modelPerformanceSelections ?? [];
  const snapshots = /* @__PURE__ */ new Map();
  const evidence = [];
  const context = typeof dependencies.performanceContext === "function" ? dependencies.performanceContext() : dependencies.performanceContext;
  for (const [index, row] of rows.entries()) {
    const invalid2 = () => new ApplicationError("INVALID_SCENARIO", "고정한 성능 근거를 확인할 수 없다.", [
      {
        path: `references.modelPerformanceSelections.${index}`,
        code: "MODEL_PERFORMANCE_REFERENCE_INVALID",
        message: "스냅숏·모델 개정·지표·접근 범위를 확인한다."
      }
    ]);
    let snapshot = snapshots.get(row.snapshotId);
    if (snapshot === void 0) {
      if (dependencies.modelPerformance === void 0) throw invalid2();
      try {
        snapshot = await dependencies.modelPerformance.getSnapshot(row.snapshotId, context);
      } catch {
        throw invalid2();
      }
      snapshots.set(row.snapshotId, snapshot);
    }
    const scope = snapshot.source.scope;
    if (publicOnly && scope?.kind !== "public")
      throw new ApplicationError(
        "SHARE_STATE_PRIVATE_REFERENCE_BLOCKED",
        "내부 성능 근거는 공개 주소로 공유할 수 없다."
      );
    const model = performanceOf(snapshot, { kind: "catalog", catalogModelId: row.modelId });
    if (snapshot.schemaVersion !== 2 || snapshot.snapshotId !== row.snapshotId || snapshot.contentHash !== row.snapshotHash || snapshot.source.withdrawal !== void 0 || scope === void 0 || scope.kind === "organization" && (context === void 0 || context.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() || !context.actorUserId) || model?.modelRevisionId !== row.modelRevisionId || release !== void 0 && !release.modelRevisions?.some(
      (item) => item.modelId === row.modelId && item.modelRevisionId === row.modelRevisionId
    ) || row.metricIds.length === 0 || row.metricIds.some(
      (id) => !snapshot.metrics.some((metric) => metric.id === id) || !model.scores.some((score2) => score2.metric === id)
    ))
      throw invalid2();
    const metricIds = new Set(row.metricIds);
    const { current: _current, withdrawal: _withdrawal, ...source } = snapshot.source;
    void _current;
    void _withdrawal;
    evidence.push({
      modelId: row.modelId,
      modelRevisionId: row.modelRevisionId,
      snapshotId: row.snapshotId,
      snapshotHash: row.snapshotHash,
      scope,
      source,
      sourceModel: model.sourceModel,
      scores: model.scores.filter((score2) => metricIds.has(score2.metric)).toSorted((a, b) => compareText(a.metric, b.metric)).map((score2) => ({
        metric: score2.metric,
        value: score2.value.toString(),
        low: score2.low?.toString() ?? null,
        high: score2.high?.toString() ?? null,
        conditions: score2.conditions ?? null
      })),
      metrics: snapshot.metrics.filter((metric) => metricIds.has(metric.id)).toSorted((a, b) => compareText(a.id, b.id))
    });
  }
  return evidence.toSorted(
    (a, b) => compareText(a.modelId, b.modelId) || compareText(a.snapshotId, b.snapshotId)
  );
}

// src/application/scenario/prepare-scenario.ts
async function prepareScenario(input, dependencies, options = {}) {
  const release = scopeOf(
    await dependencies.referenceData.getRelease(input.releaseId),
    input.workloadSetId
  );
  rejectIssues([...validateScenarioFields(input, release), ...options.validate?.(release) ?? []]);
  const modelPerformance = await loadModelPerformanceReferences(input, dependencies, release);
  const hardware = await loadHardwareReferences(input, dependencies);
  rejectIssues(hardware?.issues ?? []);
  const model = buildScenarioModel(input, release, {}, hardware?.references);
  rejectIssues([...validateSelections(model), ...options.validateModel?.(model) ?? []]);
  assessAdoptedImprovements(input, release, model.options);
  const conversion = currencyConversionFor(input, release);
  const assumptions = calculationHashAssumptions(
    input,
    conversion,
    options.extraInput?.(release, model) ?? null
  );
  const engineVersion = options.engineVersion ?? engineVersionOf(input);
  const inputHash = await dependencies.hasher.sha256Hex(
    canonicalJson({
      engineVersion,
      releaseId: release.releaseId,
      ...assumptions
    })
  );
  const record = {
    runId: `run-${inputHash.slice(0, 16)}`,
    releaseId: release.releaseId,
    releaseTitle: release.title,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    engineVersion,
    inputHash,
    ...conversion === void 0 ? {} : { conversion: toEvidenceDto(conversion.evidence) }
  };
  return Object.freeze({
    release,
    model,
    record: Object.freeze(record),
    display: moneyDisplayOf(conversion?.rate),
    ...modelPerformance.length === 0 ? {} : { modelPerformance },
    ...conversion === void 0 ? {} : { conversion }
  });
}
function scopeOf(release, workloadSetId) {
  const scoped = scopeRelease(release, workloadSetId);
  if (scoped === void 0) {
    throw new ApplicationError("INVALID_SCENARIO", "시나리오 입력이 규칙을 벗어났다.", [
      {
        path: "workloadSetId",
        code: "UNKNOWN_WORKLOAD_SET",
        message: "기준정보에 없는 업무 묶음이다"
      }
    ]);
  }
  return scoped;
}
function rejectIssues(issues) {
  if (issues.length > 0) {
    throw new ApplicationError("INVALID_SCENARIO", "시나리오 입력이 규칙을 벗어났다.", issues);
  }
}
function normalizeScenario(input, conversion) {
  return { ...normalizeScenarioBase(input), ...normalizeDisplay(input, conversion) };
}
function calculationHashAssumptions(input, conversion, extraInput = null) {
  return { scenario: normalizeScenario(input, conversion), extraInput };
}
function normalizeDisplay(input, conversion) {
  return conversion === void 0 ? {} : {
    display: {
      currency: conversion.rate.to,
      exchangeRate: conversion.rate.value.toString(),
      userInput: input.exchangeRate !== void 0
    }
  };
}

// src/application/mappers/result-hardware.ts
function toResultHardwareOptions(overview, summary) {
  const entries = overview.options.flatMap(
    ({ hardwareOption, ...option }) => hardwareOption === void 0 ? [] : [{ option, hardware: hardwareOption }]
  );
  if (entries.length === 0) {
    return void 0;
  }
  const nameOf = (optionId) => overview.options.find((option) => option.optionId === optionId)?.name ?? optionId;
  return entries.map(
    ({ option, hardware }) => hardwareOptionOf2(
      option,
      hardware,
      summary.hardwareTippingPoints?.find(({ optionId }) => optionId === option.optionId),
      nameOf
    )
  );
}
function hardwareOptionOf2(option, hardware, tipping, nameOf) {
  const { price } = hardware;
  return {
    optionId: option.optionId,
    name: option.name,
    hardwareId: hardware.hardwareId,
    hardwareName: option.hardware ?? hardware.hardwareId,
    vendor: hardware.vendor,
    hosting: hostingOf(option),
    modelKey: hardware.modelKey,
    modelName: option.model,
    precision: hardware.precision,
    gpusPerUnit: hardware.gpusPerUnit,
    price: {
      hourlyPerGpu: moneyOf(price.hourlyPerGpu),
      source: price.source,
      pricingCondition: price.pricingCondition,
      entryId: price.entryId ?? null,
      sourceRef: price.sourceRef ?? null,
      asOf: price.asOf ?? null
    },
    snapshot: { ...hardware.snapshot },
    workloads: hardware.workloads.map(({ runUrl, range, measuredLength, ...curve }) => ({
      ...curve,
      range: { ...range },
      measuredLength: { ...measuredLength },
      runUrl: runUrl ?? null
    })),
    tippingPoint: tipping === void 0 ? null : tippingPointOf2(tipping, nameOf)
  };
}
function hostingOf(option) {
  const { hosting } = option;
  if (hosting !== "hyperscaler" && hosting !== "neocloud") {
    throw new Error(`options.${option.optionId}.hosting`);
  }
  return hosting;
}
function tippingPointOf2(tipping, nameOf) {
  return {
    apiOptionId: tipping.apiOptionId,
    apiOptionName: nameOf(tipping.apiOptionId),
    periodId: tipping.periodId,
    monthlyTokens: tipping.monthlyTokens,
    measured: tipping.measured === void 0 ? null : { ...tipping.measured },
    selfHostCost: costOf(tipping.selfHostCost),
    apiCost: costOf(tipping.apiCost),
    operatingCostPerMonth: costOf(tipping.operatingCostPerMonth),
    status: tipping.status,
    result: searchResultOf(tipping.result)
  };
}

// src/application/mappers/mix-dto.ts
function toMixTotalsDto(evaluation, display) {
  const { result } = evaluation;
  return Object.freeze({
    selection: Object.freeze({ ...evaluation.selection }),
    periods: Object.freeze(
      result.periods.map((period) => {
        const tco = required(
          result.tco.find((item) => item.periodId === period.periodId),
          `tco.${period.periodId}`
        );
        return Object.freeze({
          periodId: period.periodId,
          total: display.cost(period.total),
          cumulative: display.cost(tco.cumulative),
          cumulativeEvidence: toEvidenceDto(tco.evidence),
          options: Object.freeze(
            period.options.map((option) => toOptionPeriodDto(option, display))
          )
        });
      })
    ),
    options: Object.freeze(selectedOptionTotals(result, display)),
    cumulative: display.cost(evaluation.cumulative),
    ...evaluation.application === void 0 ? {} : {
      processingBranches: evaluation.application.input.demands.map((demand) => {
        const application = evaluation.application;
        const originOf = (id) => (Object.hasOwn(application.origins, id) ? application.origins[id] : void 0) ?? id;
        const originalWorkloadId = originOf(demand.workloadId);
        const requests = application.input.demands.filter(
          (row) => row.periodId === demand.periodId && originOf(row.workloadId) === originalWorkloadId
        ).reduce((total, row) => total.plus(row.monthlyRequests ?? Decimal.ZERO), Decimal.ZERO);
        const period = required(
          result.periods.find((row) => row.periodId === demand.periodId),
          `periods.${demand.periodId}`
        );
        return {
          periodId: demand.periodId,
          workloadId: demand.workloadId,
          originalWorkloadId,
          optionId: required(
            evaluation.application.input.selection[demand.workloadId],
            `selection.${demand.workloadId}`
          ),
          monthlyInputTokens: demand.monthly.input.toString(),
          monthlyOutputTokens: demand.monthly.output.toString(),
          monthlyRequests: demand.monthlyRequests?.toString() ?? null,
          requestShare: demand.monthlyRequests === void 0 || requests.isZero() ? null : demand.monthlyRequests.dividedBy(requests).toString(),
          cost: display.cost(
            period.workloads.find((row) => row.workloadId === demand.workloadId)?.cost ?? period.total
          )
        };
      })
    }
  });
}
function selectedOptionTotals(result, display) {
  const optionIds = [
    ...new Set(result.periods.flatMap(({ options }) => options.map(({ optionId }) => optionId)))
  ];
  return optionIds.map((optionId) => {
    const periods = result.periods.flatMap(
      ({ options }) => options.filter((option) => option.optionId === optionId)
    );
    return Object.freeze({
      optionId,
      workloadIds: Object.freeze([...new Set(periods.flatMap(({ workloadIds }) => workloadIds))]),
      cumulative: display.cost(sumCosts(periods.map(({ cost: cost2 }) => cost2)))
    });
  });
}
function toOptionPeriodDto(option, display) {
  const { selfHostPeriod, seatSubscription } = option;
  const dto = {
    optionId: option.optionId,
    workloadIds: Object.freeze([...option.workloadIds]),
    cost: display.cost(option.cost),
    sharedCost: display.cost(option.sharedCost),
    directCosts: Object.freeze(
      option.directCosts.map(
        ({ workloadId, calculation }) => Object.freeze({
          workloadId,
          cost: display.cost(calculation.cost),
          evidence: toEvidenceDto(calculation.evidence)
        })
      )
    ),
    components: componentDtos(option, display),
    allocations: Object.freeze(
      option.allocation.allocations.map(
        (allocation) => Object.freeze({
          workloadId: allocation.key,
          ...allocation.share === void 0 ? {} : { share: allocation.share.toString() },
          cost: display.cost(allocation.cost)
        })
      )
    ),
    allocationEvidence: toEvidenceDto(option.allocation.evidence),
    ...selfHostPeriod === void 0 ? {} : {
      sizingEvidence: toEvidenceDto(selfHostPeriod.sizing.evidence),
      ...selfHostPeriod.activeGpus === void 0 ? {} : { activeGpus: selfHostPeriod.activeGpus.toString() },
      ...selfHostPeriod.purchasedGpus === void 0 ? {} : { purchasedGpus: selfHostPeriod.purchasedGpus.toString() }
    },
    ...seatSubscription === void 0 ? {} : { seats: seatSubscription.seats.toString() }
  };
  return Object.freeze(dto);
}
function workloadOptionEvidence(option, workloadId) {
  const direct = option.directCosts.filter((cost2) => cost2.workloadId === workloadId).map(({ calculation }) => toEvidenceDto(calculation.evidence));
  if (option.sharedCost.status === "not_applicable") {
    return direct;
  }
  const { selfHostPeriod } = option;
  return [
    ...direct,
    ...selfHostPeriod === void 0 ? [] : [toEvidenceDto(selfHostPeriod.sizing.evidence)],
    ...COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component];
      return calculation === void 0 ? [] : [toEvidenceDto(calculation.evidence)];
    }),
    toEvidenceDto(option.allocation.evidence)
  ];
}
function componentDtos(option, display) {
  return Object.freeze(
    COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component];
      return calculation === void 0 ? [] : [
        Object.freeze({
          component,
          cost: display.cost(calculation.cost),
          evidence: toEvidenceDto(calculation.evidence)
        })
      ];
    })
  );
}
function toComparabilityDto(comparability) {
  return Object.freeze({
    comparable: comparability.comparable,
    optionIds: Object.freeze([...comparability.optionIds]),
    issues: Object.freeze(
      comparability.issues.map(
        (issue2) => Object.freeze(
          issue2.code === "COST_BOUNDARY" ? {
            code: issue2.code,
            optionId: issue2.optionId,
            missingComponents: Object.freeze([...issue2.missingComponents])
          } : {
            code: issue2.code,
            entries: Object.freeze(issue2.entries.map((entry) => Object.freeze({ ...entry })))
          }
        )
      )
    )
  });
}

// src/domain/services/baseline-kind.ts
var BASELINE_KINDS = Object.freeze(["closed_api_all", "single_option", "custom"]);
function identifyBaseline(options) {
  const optionIds = Object.freeze([...new Set(options.map(({ id }) => id))]);
  const closedApiOnly = options.length > 0 && options.every((option) => option.kind === "api" && option.channel === "closed");
  const kind = closedApiOnly ? "closed_api_all" : optionIds.length === 1 ? "single_option" : "custom";
  return Object.freeze({ kind, optionIds });
}

// src/application/scenario/baseline-identity.ts
function baselineIdentityOf(model) {
  const { baselineSelection } = model.input;
  const identity = identifyBaseline(
    model.workloads.map(({ id }) => {
      const optionId = required(baselineSelection[id], `baselineSelection.${id}`);
      return required(
        model.options.find((option) => option.id === optionId),
        `options.${optionId}`
      );
    })
  );
  return { kind: identity.kind, optionIds: [...identity.optionIds] };
}

// src/domain/services/baseline-comparison.ts
function compareWithBaseline(target, baseline) {
  if (target.status === "calculated" && baseline.status === "calculated") {
    const difference = target.value.minus(baseline.value);
    return comparison(
      calculatedCost(difference),
      baseline.value.isZero() ? { status: "not_applicable", reasonCode: REASON_CODES.zeroBaseline } : { status: "calculated", value: difference.amount.dividedBy(baseline.value.amount) }
    );
  }
  const notApplicable = [target, baseline].find(
    (cost2) => cost2.status === "not_applicable"
  );
  if (notApplicable !== void 0) {
    return comparison(notApplicableCost(notApplicable.reasonCode), {
      status: "not_applicable",
      reasonCode: notApplicable.reasonCode
    });
  }
  const merged = mergeMissingReasons(
    [target, baseline].filter((cost2) => cost2.status === "unknown")
  );
  return comparison(unknownCost(merged.reasonCode, merged.missingFields), {
    status: "unknown",
    reasonCode: merged.reasonCode
  });
}
function comparison(difference, changeRate) {
  return Object.freeze({ difference, changeRate: Object.freeze(changeRate) });
}

// src/domain/services/dominance.ts
function judgeDominance(candidates, pinned) {
  const priced = candidates.flatMap(
    ({ optionId, qualityTier, cost: cost2, unconfirmed = [] }) => cost2.status === "calculated" ? [{ optionId, qualityTier, amount: cost2.value, unconfirmed }] : []
  );
  return candidates.map(({ optionId }) => {
    const own = priced.find((item) => item.optionId === optionId);
    const dominator = own === void 0 ? void 0 : cheapest(priced.filter((other) => other.optionId !== optionId && dominates(other, own)));
    const judgment = dominator === void 0 ? { optionId, shown: true } : { optionId, dominatedBy: dominator.optionId, shown: pinned.has(optionId) };
    return Object.freeze(judgment);
  });
}
function dominates(other, own) {
  if (!other.unconfirmed.every((code) => own.unconfirmed.includes(code))) {
    return false;
  }
  const cost2 = other.amount.compare(own.amount);
  const tier = compareQualityTiers(other.qualityTier, own.qualityTier);
  return cost2 <= 0 && tier >= 0 && (cost2 < 0 || tier > 0);
}
function cheapest(items) {
  return items.reduce(
    (best, item) => best === void 0 || item.amount.compare(best.amount) < 0 ? item : best,
    void 0
  );
}

// src/application/use-cases/build-deployment-mix.ts
function buildMixView({ model, record, display }) {
  const { selection, baselineSelection } = model.input;
  const selected = evaluateMix(model, selection, "selected");
  const baseline = evaluateMix(model, baselineSelection, "baseline");
  const comparison2 = compareWithBaseline(selected.cumulative, baseline.cumulative);
  return deepFreeze({
    record,
    cells: model.workloads.flatMap((workload) => workloadCells(model, selected, workload, display)),
    selected: toMixTotalsDto(selected, display),
    baseline: toMixTotalsDto(baseline, display),
    baselineIdentity: baselineIdentityOf(model),
    difference: display.cost(comparison2.difference),
    changeRate: toRatioDto(comparison2.changeRate),
    comparability: toComparabilityDto(
      comparabilityOf(
        model,
        [selected.application?.input.selection ?? selection, baselineSelection],
        record.inputHash
      )
    )
  });
}
function workloadCells(model, selected, workload, display) {
  const drafts = model.options.map((option) => mixCell(model, selected, workload, option, display));
  const pinned = [model.input.selection[workload.id], model.input.baselineSelection[workload.id]];
  const judgments = judgeDominance(
    drafts.flatMap(
      ({ cell, option, totalIfSelected }) => totalIfSelected === void 0 ? [] : [
        {
          optionId: option.id,
          qualityTier: option.qualityTier,
          cost: totalIfSelected,
          unconfirmed: cell.unconfirmed.map(({ code }) => code)
        }
      ]
    ),
    new Set(pinned.filter((optionId) => optionId !== void 0))
  );
  return drafts.map(({ cell }) => {
    const judgment = judgments.find(({ optionId }) => optionId === cell.optionId);
    return {
      ...cell,
      ...judgment?.dominatedBy === void 0 ? {} : { dominatedBy: judgment.dominatedBy },
      shownWhenDominantOnly: judgment?.shown ?? false
    };
  });
}
function toUnconfirmedDto(condition) {
  return "required" in condition ? { code: condition.code, required: condition.required.toString() } : { code: condition.code };
}
function mixCell(model, selected, workload, option, display) {
  const eligibility = evaluateEligibility(workload, option);
  const isSelected = model.input.selection[workload.id] === option.id;
  const cell = {
    workloadId: workload.id,
    optionId: option.id,
    eligible: eligibility.eligible,
    violations: eligibility.eligible ? [] : eligibility.violations.map(({ code, required: required2, offered }) => ({
      code,
      required: required2.toString(),
      offered: offered.toString()
    })),
    unconfirmed: eligibility.eligible ? (eligibility.unconfirmed ?? []).map(toUnconfirmedDto) : [],
    selected: isSelected,
    baseline: model.input.baselineSelection[workload.id] === option.id
  };
  if (!eligibility.eligible) {
    return { cell, option };
  }
  const candidate = evaluateSingleChange(model, selected, workload.id, option.id);
  return {
    cell: {
      ...cell,
      periods: candidate.result.periods.flatMap(
        (period) => cellPeriods(model, period, workload.id, display, candidate.application?.origins)
      ),
      cumulative: display.cost(
        workloadCumulative(candidate.result, workload.id, candidate.application?.origins)
      ),
      totalIfSelected: display.cost(candidate.cumulative),
      deltaIfSelected: display.cost(
        compareWithBaseline(candidate.cumulative, selected.cumulative).difference
      )
    },
    option,
    totalIfSelected: candidate.cumulative
  };
}
function cellPeriods(model, period, workloadId, display, origins = {}) {
  const branches = period.workloads.filter(
    (item) => item.workloadId === workloadId || origins[item.workloadId] === workloadId
  );
  return branches.length === 0 ? [{ periodId: period.periodId, cost: display.cost(period.total), evidence: [] }] : [
    {
      periodId: period.periodId,
      cost: display.cost(sumCosts(branches.map(({ cost: cost2 }) => cost2))),
      evidence: [
        ...model.demands.filter(
          (demand) => demand.workloadId === workloadId && demand.periodId === period.periodId
        ).map((demand) => toEvidenceDto(demand.result.evidence)),
        ...branches.flatMap(
          (branch) => period.options.filter((option) => option.optionId === branch.optionId).flatMap((option) => workloadOptionEvidence(option, branch.workloadId))
        )
      ]
    }
  ];
}

// src/application/mappers/hardware-option-dto.ts
function toHardwareOptionDto(model, item, option) {
  const { snapshot, device } = hardwareSourceOf(item, model.hardware);
  const measured = required(option.capacity.measured, `options.${option.id}.measured`);
  return {
    hardwareId: item.hardwareId,
    vendor: device.vendor,
    modelKey: item.modelKey,
    precision: item.precision,
    gpusPerUnit: item.gpusPerUnit,
    price: priceOf(item, option.currency),
    snapshot: {
      name: snapshot.source.name,
      snapshotId: snapshot.snapshotId,
      contentHash: item.snapshotHash,
      retrievedAt: snapshot.source.retrievedAt
    },
    workloads: model.workloads.flatMap((workload) => {
      const selection = item.workloads[workload.id];
      const applied = workloadCurveOf(measured, workload.id);
      if (selection === void 0 || applied === void 0) {
        return [];
      }
      const curve = required(
        snapshot.curves.find(({ id }) => id === selection.curveId),
        `curves.${selection.curveId}`
      );
      const { isl, osl, date } = curve.key;
      const target = workload.responseTarget?.interactivity;
      return [
        {
          workloadId: workload.id,
          curveId: curve.id,
          operatingPoint: (target ?? applied.operatingPoint).toString(),
          operatingPointSource: target === void 0 ? "input" : "workload_target",
          range: {
            min: required(curve.points[0], `curves.${curve.id}.points`).interactivity.toString(),
            max: required(
              curve.points.at(-1),
              `curves.${curve.id}.points`
            ).interactivity.toString()
          },
          measuredLength: {
            isl: required(isl ?? void 0, `curves.${curve.id}.isl`),
            osl: required(osl ?? void 0, `curves.${curve.id}.osl`)
          },
          approximated: applied.approximated,
          measuredAt: date,
          ...curve.runUrl === void 0 ? {} : { runUrl: curve.runUrl },
          sourceRef: curveSourceRefOf(snapshot, curve)
        }
      ];
    })
  };
}
function priceOf(item, currency) {
  const { price } = item;
  return {
    hourlyPerGpu: SOURCE_CURRENCY_DISPLAY.money(
      Money.of(Decimal.parse(price.hourlyPerGpu), currency)
    ),
    source: price.source,
    pricingCondition: price.pricingCondition,
    ...price.entryId === void 0 ? {} : { entryId: price.entryId },
    ...price.sourceRef === void 0 ? {} : { sourceRef: price.sourceRef },
    ...price.asOf === void 0 ? {} : { asOf: price.asOf }
  };
}

// src/application/mappers/throughput-dto.ts
function toThroughputDto(throughput) {
  return {
    tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth.toString(),
    source: throughput.source,
    ...throughput.sourceRef === void 0 ? {} : { sourceRef: throughput.sourceRef },
    ...throughput.measuredAt === void 0 ? {} : { measuredAt: throughput.measuredAt },
    ...throughput.curve === void 0 ? {} : {
      curve: throughput.curve.map(({ interactivity, throughput: tokensPerGpuPerMonth }) => ({
        interactivity: interactivity.toString(),
        tokensPerGpuPerMonth: tokensPerGpuPerMonth.toString()
      }))
    }
  };
}
function toMeasuredThroughputDto(measured) {
  return {
    tokensPerGpuPerMonth: measured.tokensPerGpuPerMonth.toString(),
    approximated: measured.approximated
  };
}

// src/application/use-cases/calculate-scenario.ts
function toScenarioOverview({
  release,
  model,
  record
}) {
  const { pricingCondition } = model.input;
  return deepFreeze({
    record,
    currency: release.currency,
    sourceNote: release.sourceNote,
    workloadSet: release.workloadSet,
    workloadSets: release.workloadSets,
    pricingCondition,
    periods: model.periods.map((period) => ({
      periodId: period.periodId,
      label: period.label,
      months: period.months.toString(),
      employees: period.employees.toString()
    })),
    workloads: model.workloadEntries.map((entry) => workloadOverview(model, entry)),
    options: [
      ...release.options.flatMap(
        (template) => model.options.filter(({ id }) => id === template.id).map(
          (option) => optionOverview(template, option, pricingCondition, pricedIn(model, option))
        )
      ),
      ...(model.input.apiOptions ?? []).map((item) => {
        const template = required(
          release.options.find(({ id }) => id === item.sourceOptionId),
          `apiOptions.${item.id}.sourceOptionId`
        );
        const option = required(
          model.options.find(({ id }) => id === item.id),
          `apiOptions.${item.id}`
        );
        return optionOverview(
          { ...template, id: option.id, name: option.name, model: item.modelId },
          option,
          pricingCondition,
          pricedIn(model, option)
        );
      }),
      ...(model.input.hardwareOptions ?? []).map((item) => hardwareOptionOverview(model, item))
    ],
    throughput: toThroughputDto(model.throughput),
    exchangeRates: release.exchangeRates.map((rate) => ({
      currency: rate.currency,
      rate: rate.rate.toString(),
      asOf: rate.asOf,
      sourceRef: rate.sourceRef,
      ...rate.note === void 0 ? {} : { note: rate.note }
    })),
    knownIssues: release.knownIssues.map((issue2) => ({ ...issue2, refs: [...issue2.refs] }))
  });
}
function workloadOverview(model, { template, workload, requiredTier }) {
  return {
    workloadId: workload.id,
    name: template.name,
    description: template.description,
    userBasis: userBasisOf(template),
    requiredTier,
    defaultRequiredTier: template.requiredTier.value,
    dataRequirement: workload.dataRequirement,
    usageMode: sourcedText(template.usageMode),
    demandProfile: {
      requestsPerUserPerDay: demandAssumption(template, workload, "requestsPerUserPerDay"),
      inputTokensPerRequest: demandAssumption(template, workload, "inputTokensPerRequest"),
      outputTokensPerRequest: demandAssumption(template, workload, "outputTokensPerRequest"),
      multiplier: demandAssumption(template, workload, "multiplier"),
      workingDaysPerMonth: demandAssumption(template, workload, "workingDaysPerMonth")
    },
    ...workload.responseTarget === void 0 ? {} : {
      responseTarget: {
        outputTokens: workload.responseTarget.outputTokens.toString(),
        completionSeconds: workload.responseTarget.completionSeconds.toString(),
        interactivity: workload.responseTarget.interactivity.toString()
      }
    },
    demand: model.demands.filter(({ workloadId }) => workloadId === workload.id).map((demand) => ({
      periodId: demand.periodId,
      employees: demand.employees.toString(),
      ...demand.participationRate === void 0 ? {} : { participationRate: demand.participationRate.toString() },
      users: demand.result.users.toString(),
      monthlyInputTokens: demand.result.monthly.input.toString(),
      monthlyOutputTokens: demand.result.monthly.output.toString(),
      monthlyTotalTokens: totalTokens(demand.result.monthly).toString(),
      evidence: toEvidenceDto(demand.result.evidence)
    }))
  };
}
function pricedIn(model, option) {
  const selected = model.workloads.filter(({ id }) => model.input.selection[id] === option.id);
  return selected.length === 0 ? isPriced(option, model.workloads) : selected.every((workload) => isPriced(option, [workload]));
}
function hardwareOptionOverview(model, item) {
  const option = required(
    model.options.find(
      (candidate2) => candidate2.kind === "gpu" && candidate2.id === item.optionId
    ),
    `options.${item.optionId}`
  );
  const { candidate, device } = hardwareSourceOf(item, model.hardware);
  return {
    optionId: option.id,
    name: option.name,
    model: candidate.benchmarkModelName,
    kind: "gpu",
    hosting: item.hosting,
    hardware: device.name,
    qualityTier: option.qualityTier,
    dataEnvironment: option.dataEnvironment,
    pricingCondition: item.price.pricingCondition,
    priced: pricedIn(model, option),
    boundary: costBoundaryOf(option),
    readiness: readinessOverview(rentalTemplateOf(model.release, item.hosting)?.readiness, option),
    responseSpeed: { status: "unknown" },
    hardwareOption: toHardwareOptionDto(model, item, option)
  };
}
function sourcedText(sourced) {
  return {
    value: sourced.value,
    ...sourced.sourceRef === void 0 ? {} : { sourceRef: sourced.sourceRef },
    ...sourced.note === void 0 ? {} : { note: sourced.note }
  };
}
function demandAssumption(template, workload, field) {
  const reference = template.demandProfile[field];
  const value = workload.demandProfile[field];
  return {
    value: value.toString(),
    defaultValue: reference.value.toString(),
    ...reference.sourceRef === void 0 ? {} : { sourceRef: reference.sourceRef },
    userInput: !value.equals(reference.value)
  };
}
function pairOf(template, option) {
  if (template.kind === "api" && option.kind === "api") {
    return { kind: "api", template, option };
  }
  if (template.kind === "gpu" && option.kind === "gpu") {
    return { kind: "gpu", template, option };
  }
  if (template.kind === "seat" && option.kind === "seat") {
    return { kind: "seat", template, option };
  }
  throw new Error(`기준정보와 계산용 대안의 종류가 다르다: '${template.id}'`);
}
function optionOverview(template, option, pricingCondition, priced) {
  const pair = pairOf(template, option);
  const common = {
    optionId: template.id,
    name: template.name,
    model: template.model,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    priced,
    boundary: costBoundaryOf(option),
    readiness: readinessOverview(template.readiness, option),
    responseSpeed: responseSpeedOverview(pair)
  };
  switch (pair.kind) {
    case "api":
      return {
        ...common,
        kind: "api",
        channel: pair.template.channel,
        fixedCostAllocation: pair.option.recurringCosts.some((cost2) => !cost2.amount.isZero())
      };
    case "gpu":
      return {
        ...common,
        kind: "gpu",
        hosting: pair.template.hosting,
        hardware: pair.template.hardware,
        pricingCondition: pair.template.acquisition.kind === "rental" ? pricingCondition : "purchase"
      };
    case "seat":
      return {
        ...common,
        kind: "seat",
        subscription: subscriptionOverview(pair.template, pair.option, pricingCondition)
      };
  }
}
function subscriptionOverview(template, option, pricingCondition) {
  const { minimumSeats } = template;
  return {
    billing: option.subscription.billing,
    pricingCondition,
    prices: template.prices.map((price) => ({
      billing: price.billing,
      pricePerSeatPerMonth: SOURCE_CURRENCY_DISPLAY.money(
        Money.of(price.pricePerSeatPerMonth, option.currency)
      ),
      ...price.sourceRef === void 0 ? {} : { sourceRef: price.sourceRef },
      ...price.note === void 0 ? {} : { note: price.note }
    })),
    ...minimumSeats === void 0 ? {} : {
      minimumSeats: sourcedText({
        value: minimumSeats.value.toString(),
        sourceRef: minimumSeats.sourceRef,
        note: minimumSeats.note
      })
    }
  };
}
function responseSpeedOverview(pair) {
  const reference = pair.kind === "api" ? pair.template.responseSpeed : void 0;
  const described = reference?.note === void 0 ? {} : { note: reference.note };
  const speed = maxResponseSpeedOf(pair.option);
  if (speed === void 0) {
    const related = reference?.sourceRef === void 0 ? {} : { sourceRef: reference.sourceRef };
    return { status: "unknown", ...related, ...described };
  }
  const sourceRef = responseSpeedSourceOf(pair);
  return {
    status: "known",
    value: speed.toString(),
    ...sourceRef === void 0 ? {} : { sourceRef },
    ...described
  };
}
function responseSpeedSourceOf(pair) {
  switch (pair.kind) {
    case "api":
      return pair.option.responseSpeed?.sourceRef;
    case "gpu":
      return pair.option.capacity.throughput?.sourceRef;
    case "seat":
      return void 0;
  }
}
function readinessOverview(references, option) {
  const statuses = readinessOf(option);
  const item = (field) => {
    const status = statuses[field];
    const reference = references?.[field];
    const described = reference?.note === void 0 ? {} : { note: reference.note };
    if (status.status === "unknown") {
      const related = reference?.sourceRef === void 0 ? {} : { sourceRef: reference.sourceRef };
      return { status: "unknown", ...related, ...described };
    }
    return {
      status: "known",
      value: status.value.toString(),
      ...status.sourceRef === void 0 ? {} : { sourceRef: status.sourceRef },
      ...described
    };
  };
  return {
    staffFte: item("staffFte"),
    leadTimeWeeks: item("leadTimeWeeks"),
    commitmentMonths: item("commitmentMonths")
  };
}

// src/application/scenario/default-scenario.ts
function createDefaultScenario(release) {
  return {
    schemaVersion: BASE_SCENARIO_SCHEMA_VERSION,
    releaseId: release.releaseId,
    workloadSetId: release.workloadSet.id,
    pricingCondition: release.defaults.pricingCondition,
    periods: release.periods.map((period) => ({
      periodId: period.periodId,
      employees: period.employees.value.toString()
    })),
    workloads: release.workloads.map((workload) => ({
      workloadId: workload.id,
      requiredTier: workload.requiredTier.value,
      dataRequirement: workload.dataRequirement.value,
      ...audienceOf3(workload)
    })),
    selection: { ...release.defaults.selection },
    baselineSelection: { ...release.defaults.baselineSelection }
  };
}
function audienceOf3(workload) {
  return "users" in workload ? { users: textsOf(workload.users) } : { participationRates: textsOf(workload.participationRates) };
}
function textsOf(values) {
  return Object.fromEntries(
    Object.entries(values).map(([periodId, { value }]) => [periodId, value.toString()])
  );
}

// src/application/scenario/example-organization.ts
function isExampleOrganization(input, release) {
  return canonicalJson(conditionsOf2(input)) === canonicalJson(conditionsOf2(createDefaultScenario(release)));
}
function conditionsOf2(input) {
  return normalized({
    workloadSetId: input.workloadSetId,
    periods: input.periods,
    workloads: input.workloads.map((workload) => ({
      workloadId: workload.workloadId,
      requiredTier: workload.requiredTier,
      dataRequirement: workload.dataRequirement,
      participationRates: workload.participationRates,
      users: workload.users,
      demand: workload.demand,
      responseTarget: workload.responseTarget
    }))
  });
}
function normalized(value) {
  if (typeof value === "string") {
    try {
      return Decimal.parse(value).toString();
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) {
    return value.map(normalized);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).flatMap(
        ([key, item]) => item === void 0 ? [] : [[key, normalized(item)]]
      )
    );
  }
  return value;
}

// src/application/mappers/search-dto.ts
function toThresholdResultDto(result, display) {
  if (result.status !== "found") {
    return notFoundDto(result);
  }
  return {
    status: "found",
    tokensPerGpuPerMonth: result.tokensPerGpuPerMonth.toString(),
    selfHostCost: display.money(result.selfHostCost),
    apiCost: display.money(result.apiCost)
  };
}
function notFoundDto(result) {
  return result.status === "not_found" ? { status: "not_found", reasonCode: result.reasonCode } : { status: "unknown", reasonCode: result.reasonCode, missingFields: [...result.missingFields] };
}

// src/domain/services/sensitivity.ts
function rankSensitivity(inputs) {
  const entries = inputs.map((input) => {
    const entry = {
      ...input,
      swing: swingOf([input.low.total, input.base.total, input.high.total]),
      changesDecision: [input.low, input.high].some(
        (outcome) => outcome.preferredOptionId !== input.base.preferredOptionId
      )
    };
    return Object.freeze(entry);
  });
  const ranked = entries.flatMap((entry) => isCalculated(entry.swing) ? [{ entry, swing: entry.swing.value }] : []).toSorted((left, right) => right.swing.compare(left.swing)).map(({ entry }) => entry);
  const unranked = entries.filter((entry) => !isCalculated(entry.swing));
  return Object.freeze([...ranked, ...unranked]);
}
function swingOf(totals) {
  const amounts = totals.filter(isCalculated).map((total) => total.value);
  if (amounts.length === totals.length) {
    return calculatedCost(largest(amounts).minus(smallest(amounts)));
  }
  const notApplicable = totals.find(
    (total) => total.status === "not_applicable"
  );
  if (notApplicable !== void 0) {
    return notApplicableCost(notApplicable.reasonCode);
  }
  const merged = mergeMissingReasons(
    totals.filter((total) => total.status === "unknown")
  );
  return unknownCost(merged.reasonCode, merged.missingFields);
}
function largest(amounts) {
  return amounts.reduce((max, amount) => amount.compare(max) > 0 ? amount : max);
}
function smallest(amounts) {
  return amounts.reduce((min, amount) => amount.compare(min) < 0 ? amount : min);
}

// src/domain/shared/integer-search.ts
var TWO = Decimal.fromInteger(2);
function firstIntegerWhere(lower, upper, satisfies) {
  if (lower.compare(upper) > 0 || !satisfies(upper)) {
    return void 0;
  }
  let low = lower;
  let high = upper;
  while (low.compare(high) < 0) {
    const middle = low.plus(high).dividedBy(TWO).floor();
    if (satisfies(middle)) {
      high = middle;
    } else {
      low = middle.plus(Decimal.ONE);
    }
  }
  return high;
}

// src/application/scenario/assumption-assessment.ts
function outcomeOf(model) {
  const selected = evaluateMix(model, model.input.selection, "selected").cumulative;
  const baseline = evaluateMix(model, model.input.baselineSelection, "baseline").cumulative;
  return Object.freeze({ total: selected, preference: preferenceOf(selected, baseline) });
}
function outcomeWith(model, options) {
  return outcomeOf(buildScenarioModel(model.input, model.release, options, model.hardware));
}
function assessAssumptions(model, base) {
  const outcomes = model.release.assumptionRanges.map((range) => ({
    range,
    low: outcomeWith(model, { adjustment: range.low }),
    base,
    high: outcomeWith(model, { adjustment: range.high })
  }));
  const sensitivity = (outcome) => ({
    total: outcome.total,
    preferredOptionId: outcome.preference
  });
  return rankSensitivity(
    outcomes.map(({ range, low, high }) => ({
      assumptionId: range.assumptionId,
      low: sensitivity(low),
      base: sensitivity(base),
      high: sensitivity(high)
    }))
  ).map((entry) => {
    const outcome = required(
      outcomes.find(({ range }) => range.assumptionId === entry.assumptionId),
      `assumptionRanges.${entry.assumptionId}`
    );
    return Object.freeze({ ...outcome, swing: entry.swing, changesDecision: entry.changesDecision });
  });
}
function throughputAssessmentOf(assessments) {
  for (const assessment of assessments) {
    const { low, high } = assessment.range;
    if (low.kind === "throughput_multiplier" && high.kind === "throughput_multiplier") {
      return Object.freeze({ ...assessment, lowFactor: low.factor, highFactor: high.factor });
    }
  }
  return void 0;
}
function throughputConditions(model, assessment, subjectIds) {
  const step2 = model.release.defaults.crossover.thresholdStep;
  const base = model.throughput.tokensPerGpuPerMonth;
  const count = firstIntegerWhere(
    base.times(assessment.lowFactor).dividedBy(step2).ceil(),
    base.times(assessment.highFactor).dividedBy(step2).floor(),
    (candidate) => outcomeWith(model, { throughput: candidate.times(step2) }).preference === assessment.high.preference
  );
  if (count === void 0) {
    return [];
  }
  const atLeast = assessment.base.preference === assessment.high.preference;
  const found = count.times(step2);
  const value = (atLeast && found.compare(base) > 0 ? base : found).toString();
  const code = atLeast ? DECISION_CONDITION_CODES.throughputAtLeast : DECISION_CONDITION_CODES.throughputBelow;
  return subjectIds.map((subjectId) => Object.freeze({ code, subjectId, value }));
}

// src/application/scenario/recommended-mix.ts
var EXHAUSTIVE_SEARCH_LIMIT = 1e3;
function searchRecommendedMix(model, options = {}) {
  const { candidates, excluded } = candidatesOf(model);
  const combinations = candidates.reduce((count, { optionIds }) => count * optionIds.length, 1);
  const limit = options.exhaustiveLimit ?? EXHAUSTIVE_SEARCH_LIMIT;
  const best = combinations <= limit ? exhaustiveSearch(model, candidates) : coordinateSearch(model, candidates);
  if (best === void 0) {
    return void 0;
  }
  const recommendation = {
    selection: best.selection,
    evaluation: best.evaluation,
    total: best.total,
    method: combinations <= limit ? "exhaustive" : "coordinate",
    excluded: Object.freeze(excluded)
  };
  return Object.freeze(recommendation);
}
function candidatesOf(model) {
  const excluded = [];
  const candidates = model.workloads.map((workload) => {
    const eligible = model.options.filter((option) => {
      const eligibility = evaluateEligibility(workload, option);
      if (!eligibility.eligible) {
        return false;
      }
      if ((eligibility.unconfirmed ?? []).length > 0) {
        excluded.push({
          workloadId: workload.id,
          optionId: option.id,
          reason: "UNCONFIRMED_CONDITION"
        });
        return false;
      }
      if (hasOtherPricingCondition(option, model.input.pricingCondition)) {
        excluded.push({ workloadId: workload.id, optionId: option.id, reason: "PRICING_CONDITION" });
        return false;
      }
      return true;
    });
    const current = model.input.selection[workload.id];
    return {
      workloadId: workload.id,
      optionIds: eligible.length === 0 && current !== void 0 ? [current] : eligible.map(({ id }) => id)
    };
  });
  return { candidates, excluded };
}
function hasOtherPricingCondition(option, pricingCondition) {
  return option.kind === "gpu" && option.acquisition.kind === "rental" && option.acquisition.pricingCondition !== pricingCondition;
}
var SAVINGS_OPPORTUNITY_LIMIT = 5;
function listSavingsOpportunities(model, selected) {
  if (selected.cumulative.status !== "calculated") {
    return [];
  }
  const base = selected.cumulative.value;
  const opportunities = candidatesOf(model).candidates.flatMap(({ workloadId, optionIds }) => {
    const fromOptionId = selected.selection[workloadId] ?? "";
    return optionIds.flatMap((toOptionId) => {
      if (toOptionId === fromOptionId) {
        return [];
      }
      const changed = evaluateSingleChange(model, selected, workloadId, toOptionId).cumulative;
      if (changed.status !== "calculated") {
        return [];
      }
      const reduction = base.minus(changed.value);
      return !reduction.isZero() && !reduction.isNegative() ? [{ workloadId, fromOptionId, toOptionId, reduction }] : [];
    });
  });
  return Object.freeze(
    opportunities.map((item, index) => ({ item, index })).sort((a, b) => b.item.reduction.compare(a.item.reduction) || a.index - b.index).slice(0, SAVINGS_OPPORTUNITY_LIMIT).map(({ item }) => Object.freeze(item))
  );
}
function exhaustiveSearch(model, candidates) {
  let best;
  const visit = (index, partial) => {
    const next = candidates[index];
    if (next === void 0) {
      best = better(best, score(model, { ...partial }));
      return;
    }
    for (const optionId of next.optionIds) {
      visit(index + 1, { ...partial, [next.workloadId]: optionId });
    }
  };
  visit(0, {});
  return best;
}
function coordinateSearch(model, candidates) {
  let current = score(model, startingSelection(model, candidates));
  for (; ; ) {
    let improved = false;
    for (const { workloadId, optionIds } of candidates) {
      for (const optionId of optionIds) {
        const base = current?.selection ?? startingSelection(model, candidates);
        if (base[workloadId] === optionId) {
          continue;
        }
        const next = better(current, score(model, { ...base, [workloadId]: optionId }));
        if (next !== current) {
          current = next;
          improved = true;
        }
      }
    }
    if (!improved) {
      return current;
    }
  }
}
function startingSelection(model, candidates) {
  return Object.fromEntries(
    candidates.map(({ workloadId, optionIds }) => {
      const current = model.input.selection[workloadId];
      const start = current !== void 0 && optionIds.includes(current) ? current : optionIds[0] ?? current;
      return [workloadId, start ?? ""];
    })
  );
}
function score(model, selection) {
  const evaluation = evaluateMix(model, selection, "candidate");
  if (evaluation.cumulative.status !== "calculated") {
    return void 0;
  }
  const changes = model.workloads.filter(
    ({ id }) => selection[id] !== model.input.selection[id]
  ).length;
  return { selection, evaluation, total: evaluation.cumulative.value, changes };
}
function better(current, next) {
  if (next === void 0) {
    return current;
  }
  if (current === void 0) {
    return next;
  }
  const order = next.total.compare(current.total);
  if (order !== 0) {
    return order < 0 ? next : current;
  }
  return next.changes < current.changes ? next : current;
}

// src/domain/services/crossover.ts
var ONE_MONTH = Decimal.ONE;
var MONTHLY_PERIOD_ID = "month";
var MONTHLY_USAGE_KEY = "monthly-usage";
function monthlyCostsAt(model, monthlyTokens) {
  validateModel(model);
  requireNonNegative(monthlyTokens, "monthlyTokens");
  const costs = {
    api: apiMonthlyCost(model, monthlyTokens),
    selfHost: selfHostMonthlyCost(model.selfHost, monthlyTokens, model.usageMix)
  };
  return Object.freeze(costs);
}
function findThroughputThreshold(input) {
  validateModel(input);
  requirePositive(input.monthlyTokens, "monthlyTokens");
  requirePositive(input.step, "step");
  requireAtLeast(input.maxThroughput, input.step, "maxThroughput");
  const selfHostAt = (tokensPerGpuPerMonth2) => selfHostMonthlyCost(
    withThroughput(input.selfHost, tokensPerGpuPerMonth2),
    input.monthlyTokens,
    input.usageMix
  );
  const missing = missingReasonOf({
    api: apiMonthlyCost(input, input.monthlyTokens),
    selfHost: selfHostAt(input.step)
  });
  if (missing !== void 0) {
    return unknownResult(missing);
  }
  const apiCost = amountOf2(apiMonthlyCost(input, input.monthlyTokens));
  const selfHostCostAt = (tokensPerGpuPerMonth2) => amountOf2(selfHostAt(tokensPerGpuPerMonth2));
  const stepCount = firstIntegerWhere(
    Decimal.ONE,
    stepCountWithin(input.maxThroughput, input.step),
    (count) => selfHostCostAt(count.times(input.step)).compare(apiCost) <= 0
  );
  if (stepCount === void 0) {
    return notFound(thresholdNotFoundReason(input, apiCost, selfHostCostAt));
  }
  const tokensPerGpuPerMonth = stepCount.times(input.step);
  const found = {
    status: "found",
    tokensPerGpuPerMonth,
    selfHostCost: selfHostCostAt(tokensPerGpuPerMonth),
    apiCost
  };
  return Object.freeze(found);
}
function thresholdNotFoundReason(input, apiCost, selfHostCostAt) {
  const fixedCost = amountOf2(selfHostMonthlyCost(input.selfHost, Decimal.ZERO, input.usageMix));
  if (fixedCost.compare(apiCost) >= 0) {
    return SEARCH_REASON_CODES.fixedCostExceeds;
  }
  const minimumCost = selfHostCostAt(
    input.monthlyTokens.times(input.selfHost.capacity.headroomFactor)
  );
  return minimumCost.compare(apiCost) > 0 ? SEARCH_REASON_CODES.minCapacityCostExceeds : SEARCH_REASON_CODES.notFoundInRange;
}
function stepCountWithin(maxThroughput, step2) {
  const count = maxThroughput.dividedBy(step2).floor();
  return count.times(step2).compare(maxThroughput) > 0 ? count.minus(Decimal.ONE) : count;
}
function validateModel(model) {
  requireBetween(model.inputShare, Decimal.ZERO, Decimal.ONE, "inputShare");
  validateUsageMix(model.usageMix);
  if (model.api.currency !== model.selfHost.currency) {
    throw new InvalidInputError(
      "currency",
      `통화가 다른 대안은 환산 없이 비교할 수 없다: ${model.api.currency}, ${model.selfHost.currency}`
    );
  }
  requireRental(model.selfHost);
}
function validateUsageMix(usageMix) {
  if (usageMix === void 0) {
    return;
  }
  const keys = /* @__PURE__ */ new Set();
  for (const { key, weight, demandProfile } of usageMix) {
    requireIdentifier(key, "usageMix");
    requireNonNegative(weight, "usageMix");
    if (demandProfile !== void 0) {
      requireNonNegative(demandProfile.inputTokensPerRequest, "inputTokensPerRequest");
      requireNonNegative(demandProfile.outputTokensPerRequest, "outputTokensPerRequest");
    }
    if (keys.has(key)) {
      throw new InvalidInputError("usageMix", `같은 키의 업무가 두 번 있다: '${key}'`);
    }
    keys.add(key);
  }
  requirePositive(totalWeightOf(usageMix), "usageMix");
}
function totalWeightOf(usageMix) {
  return usageMix.reduce((sum, { weight }) => sum.plus(weight), Decimal.ZERO);
}
function loadsOf(monthlyTokens, usageMix, forceSplit = false) {
  if (usageMix === void 0 || !forceSplit && usageMix.every(({ responseTarget }) => responseTarget === void 0)) {
    return [{ key: MONTHLY_USAGE_KEY, monthlyTokens }];
  }
  const totalWeight = totalWeightOf(usageMix);
  const lastWeighted = usageMix.findLastIndex(({ weight }) => weight.isPositive());
  let assigned = Decimal.ZERO;
  return usageMix.map(({ key, weight, responseTarget }, index) => {
    const share = index === lastWeighted ? maxOf(monthlyTokens.minus(assigned), Decimal.ZERO) : monthlyTokens.times(weight).dividedBy(totalWeight);
    assigned = assigned.plus(share);
    return {
      key,
      monthlyTokens: share,
      ...responseTarget === void 0 ? {} : { responseTarget }
    };
  });
}
function maxOf(left, right) {
  return left.compare(right) >= 0 ? left : right;
}
function requireRental(option) {
  if (option.acquisition.kind !== "rental") {
    throw new InvalidInputError(
      "acquisition",
      "GPU 구매 대안은 구매한 기간에 비용이 몰리므로 월 비용 전환 지점 분석을 지원하지 않는다."
    );
  }
}
function apiMonthlyCost(model, monthlyTokens) {
  return apiMonthlyResult(model.api, model.inputShare, monthlyTokens, model.usageMix).total;
}
function apiMonthlyResult(api, inputShare, monthlyTokens, usageMix) {
  if (api.priceSelection !== void 0 && usageMix !== void 0) {
    const usages = loadsOf(monthlyTokens, usageMix, true).map((load, index) => {
      const profile = usageMix[index].demandProfile;
      const tokensPerRequest = profile?.inputTokensPerRequest.plus(profile.outputTokensPerRequest);
      const share = tokensPerRequest?.isPositive() ? profile.inputTokensPerRequest.dividedBy(tokensPerRequest) : inputShare;
      return {
        key: load.key,
        volume: splitTokenVolume(load.monthlyTokens, share),
        ...profile === void 0 ? {} : { inputTokensPerRequest: profile.inputTokensPerRequest },
        ...tokensPerRequest?.isPositive() ? { requests: load.monthlyTokens.dividedBy(tokensPerRequest) } : {}
      };
    });
    return calculateApiOptionCost(api, usages, ONE_MONTH);
  }
  const usage = { key: MONTHLY_USAGE_KEY, volume: splitTokenVolume(monthlyTokens, inputShare) };
  return calculateApiOptionCost(api, [usage], ONE_MONTH);
}
function selfHostMonthlyCost(option, monthlyTokens, usageMix) {
  return selfHostMonthlyPeriod(option, monthlyTokens, usageMix).total;
}
function selfHostMonthlyPeriod(option, monthlyTokens, usageMix) {
  const [period] = calculateSelfHostCost(option, [
    {
      periodId: MONTHLY_PERIOD_ID,
      months: ONE_MONTH,
      loads: loadsOf(monthlyTokens, usageMix, option.capacity.measured !== void 0)
    }
  ]).periods;
  if (period === void 0) {
    throw new InvalidArgumentError("1개월 비용 계산 결과가 없다.");
  }
  return period;
}
function withThroughput(option, tokensPerGpuPerMonth) {
  const { measured, ...capacity } = option.capacity;
  const current = measured === void 0 ? capacity.throughput : void 0;
  const curve = current?.curve === void 0 ? void 0 : createThroughputCurve(
    current.curve.points.map((point) => ({
      interactivity: point.interactivity,
      throughput: point.throughput.times(tokensPerGpuPerMonth).dividedBy(current.tokensPerGpuPerMonth)
    }))
  );
  return createGpuOption({
    ...option,
    capacity: {
      ...capacity,
      throughput: {
        tokensPerGpuPerMonth,
        source: "estimated",
        ...curve === void 0 ? {} : { curve }
      }
    }
  });
}
function missingReasonOf(costs) {
  const unknowns = [costs.api, costs.selfHost].filter(
    (cost2) => cost2.status === "unknown"
  );
  return unknowns.length === 0 ? void 0 : mergeMissingReasons(unknowns);
}
function amountOf2(cost2) {
  if (cost2.status !== "calculated") {
    throw new InvalidArgumentError(`탐색 중에 산정하지 못한 비용이 있다: ${cost2.reasonCode}`);
  }
  return cost2.value;
}
function unknownResult(reason2) {
  const result = {
    status: "unknown",
    reasonCode: reason2.reasonCode,
    missingFields: Object.freeze([...reason2.missingFields])
  };
  return Object.freeze(result);
}
function notFound(reasonCode) {
  return Object.freeze({ status: "not_found", reasonCode });
}

// src/application/scenario/crossover-basis.ts
var CROSSOVER_OPTION_PATH = "crossover.selfHostOptionId";
function crossoverOptionIssues(model, optionId, apiOptionId) {
  const option = model.options.find(({ id }) => id === optionId);
  if (option?.kind !== "gpu" || option.acquisition.kind !== "rental") {
    return [issue(CROSSOVER_OPTION_PATH, "UNSUPPORTED_OPTION", "GPU 임대 대안만 분석할 수 있다")];
  }
  return peerApiOptions(model.options, option.qualityTier).some(
    (api) => apiOptionId === void 0 || api.id === apiOptionId
  ) ? [] : [issue(CROSSOVER_OPTION_PATH, "NO_API_OPTION", "같은 품질 등급의 API 대안이 없다")];
}
function crossoverBasisOf(model, selfHostOptionId, operatingCosts, context = {}) {
  const rental = required(
    model.options.find(
      (option) => isRentalWithId(option, selfHostOptionId)
    ),
    `options.${selfHostOptionId}`
  );
  const selfHost = withOperatingCosts(rental, operatingCosts);
  const apiOptions = peerApiOptions(model.options, selfHost.qualityTier).filter(
    (api) => context.apiOptionId === void 0 || api.id === context.apiOptionId
  );
  const workloadIds = model.workloads.filter(
    (workload) => (context.workloadId === void 0 || workload.id === context.workloadId) && evaluateEligibility(workload, selfHost).eligible && apiOptions.some((api) => evaluateEligibility(workload, api).eligible)
  ).map(({ id }) => id);
  const volumes = model.periods.map((period) => ({
    period,
    volume: sumTokenVolumes(
      model.demands.filter(
        (demand) => demand.periodId === period.periodId && workloadIds.includes(demand.workloadId)
      ).map(({ result }) => result.monthly)
    )
  }));
  const shareSource = volumes.findLast(({ volume }) => totalTokens(volume).isPositive());
  if (shareSource === void 0) {
    return void 0;
  }
  const usageMix = model.workloads.filter(({ id }) => workloadIds.includes(id)).map(({ id, responseTarget, demandProfile }) => {
    const demand = model.demands.find(
      ({ workloadId, periodId }) => workloadId === id && periodId === shareSource.period.periodId
    );
    return Object.freeze({
      key: id,
      weight: demand === void 0 ? Decimal.ZERO : totalTokens(demand.result.monthly),
      demandProfile: Object.freeze({
        inputTokensPerRequest: demandProfile.inputTokensPerRequest,
        outputTokensPerRequest: demandProfile.outputTokensPerRequest
      }),
      ...responseTarget === void 0 ? {} : { responseTarget }
    });
  });
  const basis = {
    selfHost,
    apiOptions: Object.freeze(apiOptions),
    workloadIds: Object.freeze(workloadIds),
    usagePresets: Object.freeze(
      volumes.map(
        ({ period, volume }) => Object.freeze({
          periodId: period.periodId,
          label: period.label,
          monthlyTokens: totalTokens(volume)
        })
      )
    ),
    inputShare: shareSource.volume.input.dividedBy(totalTokens(shareSource.volume)),
    usageMix: Object.freeze(usageMix),
    operatingCostPerMonth: operatingCostPerMonthOf(operatingCosts, selfHost.currency)
  };
  return Object.freeze(basis);
}
function measuredThroughputAt(basis) {
  const { measured } = basis.selfHost.capacity;
  if (measured === void 0) {
    return void 0;
  }
  const tokensPerGpuPerMonth = measuredThroughputOf(
    measured,
    basis.usageMix.map(({ key, weight, responseTarget }) => ({
      key,
      monthlyTokens: weight,
      ...responseTarget === void 0 ? {} : { responseTarget }
    }))
  );
  if (tokensPerGpuPerMonth === void 0) {
    return void 0;
  }
  const approximated = basis.usageMix.some(
    ({ key, weight }) => weight.isPositive() && workloadCurveOf(measured, key)?.approximated === true
  );
  return Object.freeze({ tokensPerGpuPerMonth, approximated });
}
function isRentalWithId(option, optionId) {
  return option.id === optionId && option.kind === "gpu" && option.acquisition.kind === "rental";
}
function withOperatingCosts(option, operatingCosts) {
  const components = new Set(operatingCosts.map(({ component }) => component));
  return createGpuOption({
    ...option,
    recurringCosts: [
      ...option.recurringCosts.filter(({ component }) => !components.has(component)),
      ...operatingCosts
    ],
    bundledComponents: option.bundledComponents.filter((component) => !components.has(component))
  });
}
function operatingCostsOf(defaults, monthlyOverride) {
  if (monthlyOverride !== void 0) {
    return [{ component: "personnel", basis: "per_month", amount: monthlyOverride }];
  }
  return defaults.map(({ component, basis, amount, sourceRef }) => ({
    component,
    basis,
    amount,
    sourceRef
  }));
}
function operatingCostPerMonthOf(operatingCosts, currency) {
  return sumCosts(
    Object.values(calculateRecurringComponents(operatingCosts, Decimal.ONE, currency)).map(
      ({ cost: cost2 }) => cost2
    )
  );
}
function peerApiOptions(options, tier) {
  return options.filter(
    (option) => option.kind === "api" && option.qualityTier === tier
  );
}
function cheapestByCost(items, costOf2) {
  return rankByCost(items.map((key) => ({ key, cost: costOf2(key) }))).ranked[0]?.key ?? items[0];
}
function cheapestApiAt(basis, monthlyTokens) {
  const cheapest2 = cheapestByCost(
    basis.apiOptions,
    (api) => monthlyCostsAt(
      { api, selfHost: basis.selfHost, inputShare: basis.inputShare, usageMix: basis.usageMix },
      monthlyTokens
    ).api
  );
  return required(cheapest2, "apiOptions");
}

// src/domain/policies/decision-gate.ts
function evaluateDecisionGate(input) {
  const blockingReasons = [
    reasonIfAny(
      DECISION_GATE_REASON_CODES.incompleteCost,
      input.selectedCosts.filter(({ cost: cost2 }) => cost2.status === "unknown").map(({ subjectId }) => subjectId)
    ),
    ...input.comparability.comparable ? [] : [
      reason(
        DECISION_GATE_REASON_CODES.notComparable,
        input.comparability.issues.map(({ code }) => code)
      )
    ],
    reasonIfAny(
      DECISION_GATE_REASON_CODES.qualityConditionMissing,
      input.workloadsWithoutQualityCondition
    )
  ].flat();
  if (blockingReasons.length > 0) {
    return gate("comparison_only", blockingReasons);
  }
  const conditions = [
    ...reasonIfAny(DECISION_GATE_REASON_CODES.priceUnverified, input.unverifiedPriceReleases),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.qualityTierBelowRequired,
      input.qualityTierBelowRequired ?? []
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.estimatedThroughput,
      input.throughputSensitiveOptions
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.throughputApproximated,
      input.approximatedThroughputOptions
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.responseSpeedUnconfirmed,
      input.responseSpeedUnconfirmed
    ),
    ...reasonIfAny(DECISION_GATE_REASON_CODES.seatUsageLimit, input.seatSubscriptionOptions)
  ];
  return conditions.length > 0 ? gate("conditional", conditions) : gate("recommend", []);
}
function reasonIfAny(code, subjects) {
  return subjects.length === 0 ? [] : [reason(code, subjects)];
}
function reason(code, subjects) {
  return Object.freeze({ code, subjects: Object.freeze([...new Set(subjects)]) });
}
function gate(status, reasons) {
  return Object.freeze({ status, reasons: Object.freeze([...reasons]) });
}

// src/domain/services/budget-comparison.ts
function compareWithBudget(forecast, budget) {
  const evidence = createEvidence(FORMULA_IDS.budgetVariance, [
    costEvidenceInput("forecast", forecast),
    evidenceInput("budget", budget.amount, budget.currency)
  ]);
  switch (forecast.status) {
    case "calculated": {
      const variance = forecast.value.minus(budget);
      return Object.freeze({
        variance: calculatedCost(variance),
        varianceRate: Object.freeze(
          budget.isZero() ? { status: "not_applicable", reasonCode: REASON_CODES.zeroBudget } : { status: "calculated", value: variance.amount.dividedBy(budget.amount) }
        ),
        evidence
      });
    }
    case "unknown": {
      const partial = forecast.knownPartial;
      if (partial !== void 0 && partial.currency !== budget.currency) {
        throw new CurrencyMismatchError(partial.currency, budget.currency);
      }
      return Object.freeze({
        variance: unknownCost(forecast.reasonCode, forecast.missingFields),
        varianceRate: Object.freeze({
          status: "unknown",
          reasonCode: forecast.reasonCode
        }),
        evidence
      });
    }
    case "not_applicable":
      return Object.freeze({
        variance: forecast,
        varianceRate: Object.freeze({
          status: "not_applicable",
          reasonCode: forecast.reasonCode
        }),
        evidence
      });
  }
}

// src/domain/services/decision-statement.ts
var DECISION_QUESTION_TYPES = Object.freeze([
  "budget",
  "deployment_mix",
  "savings"
]);
var FORBIDDEN_EXPRESSIONS = Object.freeze(["최적", "정확", "실시간", "검증 완료"]);
function composeDecisionStatement(input) {
  const statement = {
    questionType: input.questionType,
    status: input.gate.status,
    ...input.gate.status === "comparison_only" ? {} : { recommendation: recommendationOf(input) },
    conditions: Object.freeze([...input.conditions]),
    reasons: input.gate.reasons
  };
  return Object.freeze(statement);
}
function recommendationOf(input) {
  if (input.total.status !== "calculated") {
    throw new InvalidArgumentError(
      `결론을 표시하는 상태에서는 총비용이 산정 값이어야 한다: ${input.total.status}`
    );
  }
  const baseline = baselineDifferenceOf(input.baseline);
  const recommendation = {
    selection: Object.freeze([...input.selection]),
    total: input.total.value,
    ...baseline === void 0 ? {} : { baseline }
  };
  return Object.freeze(recommendation);
}
function baselineDifferenceOf(comparison2) {
  if (comparison2?.difference.status !== "calculated") {
    return void 0;
  }
  const { changeRate } = comparison2;
  const difference = {
    difference: comparison2.difference.value,
    ...changeRate.status === "calculated" ? { changeRate: changeRate.value } : {}
  };
  return Object.freeze(difference);
}

// src/domain/services/unit-cost.ts
function calculateMonthlyCostPerUser(total, periods) {
  const userMonths = periods.reduce((sum, { users, months }) => {
    requireNonNegative(users, "users");
    requirePositive(months, "months");
    return sum.plus(users.times(months));
  }, Decimal.ZERO);
  const result = {
    cost: unitCost(total, userMonths, REASON_CODES.zeroUsers),
    evidence: createEvidence(FORMULA_IDS.monthlyCostPerUser, [
      costEvidenceInput("total", total),
      evidenceInput("userMonths", userMonths, "user-months")
    ])
  };
  return Object.freeze(result);
}
function calculateCostPerRequest(total, requests) {
  requireNonNegative(requests, "requests");
  const result = {
    cost: unitCost(total, requests, REASON_CODES.zeroRequests),
    evidence: createEvidence(FORMULA_IDS.costPerRequest, [
      costEvidenceInput("total", total),
      evidenceInput("requests", requests, "requests")
    ])
  };
  return Object.freeze(result);
}
function unitCost(total, units, zeroReason) {
  if (units.isZero()) {
    return notApplicableCost(zeroReason);
  }
  switch (total.status) {
    case "calculated":
      return calculatedCost(total.value.dividedBy(units));
    case "unknown":
      return unknownCost(total.reasonCode, total.missingFields);
    case "not_applicable":
      return total;
  }
}

// src/application/use-cases/compose-decision-summary.ts
function composeSummary({ model, record, display }) {
  const { selection, baselineSelection } = model.input;
  const selected = evaluateMix(model, selection, "selected");
  const baseline = evaluateMix(model, baselineSelection, "baseline");
  const processingSelection = selected.application?.input.selection ?? selection;
  const impacts = selected.application?.scopes.flatMap(({ impacts: impacts2 }) => impacts2) ?? [];
  const originalWorkloadId = (id) => (Object.hasOwn(selected.application?.origins ?? {}, id) ? selected.application?.origins[id] : void 0) ?? id;
  const comparison2 = compareWithBaseline(selected.cumulative, baseline.cumulative);
  const comparability = comparabilityOf(
    model,
    [processingSelection, baselineSelection],
    record.inputHash
  );
  const assessments = assessAssumptions(model, outcomeOf(model));
  const sensitivity = throughputSensitivityOf(model, assessments, selected);
  const statements = DECISION_QUESTION_TYPES.map((questionType) => {
    const comparesBaseline = questionType !== "budget";
    const gate2 = evaluateDecisionGate({
      selectedCosts: [
        ...workloadCosts(model, selected),
        ...comparesBaseline ? workloadCosts(model, baseline) : []
      ],
      comparability: comparesBaseline ? comparability : comparabilityOf(model, [processingSelection], record.inputHash),
      workloadsWithoutQualityCondition: model.workloadsWithoutQualityCondition,
      throughputSensitiveOptions: comparesBaseline ? sensitivity.comparisonOptions : sensitivity.budgetOptions,
      approximatedThroughputOptions: approximatedOptionsIn(
        model,
        comparesBaseline ? [processingSelection, baselineSelection] : [processingSelection],
        selected.application?.origins
      ),
      responseSpeedUnconfirmed: [
        ...responseSpeedUnconfirmedIn(
          model,
          comparesBaseline ? [processingSelection, baselineSelection] : [processingSelection]
        ),
        ...impacts.flatMap(
          (impact) => impact.code === "RESPONSE_SPEED_UNCONFIRMED" ? [originalWorkloadId(impact.workloadId)] : []
        )
      ],
      qualityTierBelowRequired: impacts.flatMap(
        (impact) => impact.code === "QUALITY_TIER_BELOW_REQUIRED" ? [originalWorkloadId(impact.workloadId)] : []
      ),
      seatSubscriptionOptions: optionIdsOfKind(
        model,
        comparesBaseline ? [selection, baselineSelection] : [selection],
        "seat"
      ),
      unverifiedPriceReleases: model.release.verification === "unverified" ? [model.release.releaseId] : []
    });
    return toStatementDto(
      composeDecisionStatement({
        questionType,
        gate: gate2,
        selection: model.workloads.map(({ id }) => ({
          workloadId: id,
          optionId: required(selection[id], `selection.${id}`)
        })),
        total: selected.cumulative,
        conditions: gate2.status === "conditional" && comparesBaseline ? sensitivity.conditions : [],
        ...comparesBaseline ? { baseline: comparison2 } : {}
      }),
      display
    );
  });
  const tippingPoint = tippingPointOf3(model, display);
  const hardwareTippingPoints = hardwareTippingPointsOf(model, display);
  const recommendedMix = recommendedMixOf(model, selected, display);
  return deepFreeze({
    record,
    exampleOrganization: isExampleOrganization(model.input, model.release),
    statements,
    comparability: toComparabilityDto(comparability),
    workloadsWithoutQualityCondition: [...model.workloadsWithoutQualityCondition],
    budget: {
      periods: summaryPeriods(model, selected, display),
      cumulative: display.cost(selected.cumulative)
    },
    kpis: summaryKpis(model, selected, display),
    savings: {
      baseline: baselineIdentityOf(model),
      baselineCumulative: display.cost(baseline.cumulative),
      difference: display.cost(comparison2.difference),
      changeRate: toRatioDto(comparison2.changeRate)
    },
    ...tippingPoint === void 0 ? {} : { tippingPoint },
    ...hardwareTippingPoints === void 0 ? {} : { hardwareTippingPoints },
    assumptions: assessments.map((assessment) => toAssumptionDto(assessment, display)),
    ...recommendedMix === void 0 ? {} : { recommendedMix },
    savingsOpportunities: listSavingsOpportunities(model, selected).map((item) => ({
      workloadId: item.workloadId,
      fromOptionId: item.fromOptionId,
      toOptionId: item.toOptionId,
      reduction: display.money(item.reduction)
    }))
  });
}
function recommendedMixOf(model, selected, display) {
  const recommendation = searchRecommendedMix(model);
  if (recommendation === void 0) {
    return void 0;
  }
  const current = model.input.selection;
  return {
    selection: model.workloads.map(({ id }) => ({
      workloadId: id,
      optionId: required(recommendation.selection[id], `recommendation.${id}`)
    })),
    total: display.money(recommendation.total),
    differenceFromSelected: display.cost(
      compareWithBaseline(recommendation.evaluation.cumulative, selected.cumulative).difference
    ),
    changes: model.workloads.flatMap(({ id }) => {
      const fromOptionId = required(current[id], `selection.${id}`);
      const toOptionId = required(recommendation.selection[id], `recommendation.${id}`);
      return fromOptionId === toOptionId ? [] : [{ workloadId: id, fromOptionId, toOptionId }];
    }),
    method: recommendation.method
  };
}
function summaryPeriods(model, selected, display) {
  const { budget } = model.input;
  return selected.result.tco.map((period) => {
    const { employees, months } = required(
      model.periods.find(({ periodId }) => periodId === period.periodId),
      `periods.${period.periodId}`
    );
    const budgetAmount = budget?.mode === "periods" ? budget.periods[period.periodId] : void 0;
    return {
      periodId: period.periodId,
      total: display.cost(period.annual),
      cumulative: display.cost(period.cumulative),
      costPerUserPerMonth: toUnitCostDto(
        calculateMonthlyCostPerUser(period.annual, [{ users: employees, months }]),
        display
      ),
      costPerRequest: toUnitCostDto(
        calculateCostPerRequest(period.annual, requestsIn(model, [period.periodId])),
        display
      ),
      ...budgetAmount === void 0 ? {} : {
        budgetVariance: toBudgetVarianceDto(
          period.annual,
          moneyOf2(model, budgetAmount),
          display
        )
      }
    };
  });
}
function summaryKpis(model, selected, display) {
  const { budget } = model.input;
  const periodIds = model.periods.map(({ periodId }) => periodId);
  return {
    costPerUserPerMonth: toUnitCostDto(
      calculateMonthlyCostPerUser(
        selected.cumulative,
        model.periods.map(({ employees, months }) => ({ users: employees, months }))
      ),
      display
    ),
    costPerRequest: toUnitCostDto(
      calculateCostPerRequest(selected.cumulative, requestsIn(model, periodIds)),
      display
    ),
    ...budget === void 0 ? {} : {
      budgetVariance: {
        mode: budget.mode,
        ...toBudgetVarianceDto(
          selected.cumulative,
          Money.of(totalBudget(budget), model.release.currency),
          display
        )
      }
    }
  };
}
function requestsIn(model, periodIds) {
  return model.demands.filter(({ periodId }) => periodIds.includes(periodId)).reduce((sum, { result }) => sum.plus(result.periodRequests), Decimal.ZERO);
}
function totalBudget(budget) {
  return budget.mode === "total" ? Decimal.parse(budget.total) : Object.values(budget.periods).reduce(
    (sum, amount) => sum.plus(Decimal.parse(amount)),
    Decimal.ZERO
  );
}
function moneyOf2(model, amount) {
  return Money.of(Decimal.parse(amount), model.release.currency);
}
function toUnitCostDto({ cost: cost2, evidence }, display) {
  return { cost: display.cost(cost2), evidence: toEvidenceDto(evidence) };
}
function toBudgetVarianceDto(forecast, budget, display) {
  const comparison2 = compareWithBudget(forecast, budget);
  return {
    budget: display.money(budget),
    forecast: display.cost(forecast),
    variance: display.cost(comparison2.variance),
    varianceRate: toRatioDto(comparison2.varianceRate),
    evidence: toEvidenceDto(comparison2.evidence)
  };
}
function workloadCosts(model, evaluation) {
  return model.workloads.map(({ id }) => ({
    subjectId: id,
    cost: workloadCumulative(evaluation.result, id, evaluation.application?.origins)
  }));
}
function throughputSensitivityOf(model, assessments, selected) {
  const selection = selected.application?.input.selection ?? model.input.selection;
  const selectedIds = new Set(Object.values(selection));
  const options = selected.application?.input.options ?? model.options;
  const throughput = model.throughput.source === "estimated" || options.some(
    (option) => selectedIds.has(option.id) && option.kind === "gpu" && option.capacity.throughput?.source === "estimated"
  ) ? throughputAssessmentOf(assessments) : void 0;
  if (throughput === void 0) {
    return { budgetOptions: [], comparisonOptions: [], conditions: [] };
  }
  const { baselineSelection } = model.input;
  const comparisonOptions = throughput.changesDecision ? commonThroughputOptionIds(model, [selection, baselineSelection]) : [];
  return {
    budgetOptions: isZeroCost(throughput.swing) ? [] : commonThroughputOptionIds(model, [selection]),
    comparisonOptions,
    conditions: throughput.changesDecision ? throughputConditions(model, throughput, comparisonOptions) : []
  };
}
function responseSpeedUnconfirmedIn(model, selections) {
  return model.workloads.filter(
    (workload) => selections.some((selection) => {
      const option = model.options.find(({ id }) => id === selection[workload.id]);
      if (option === void 0) {
        return false;
      }
      const eligibility = evaluateEligibility(workload, option);
      return eligibility.eligible && (eligibility.unconfirmed ?? []).some(
        ({ code }) => code === UNCONFIRMED_CONDITION_CODES.responseSpeed
      );
    })
  ).map(({ id }) => id);
}
function gpuOptionIds(model, selections) {
  return optionIdsOfKind(model, selections, "gpu");
}
function commonThroughputOptionIds(model, selections) {
  return gpuOptionIds(model, selections).filter((optionId) => {
    const option = model.options.find(({ id }) => id === optionId);
    return option?.kind === "gpu" && option.capacity.measured === void 0;
  });
}
function approximatedOptionsIn(model, selections, origins = {}) {
  return model.options.filter(
    (option) => selections.some(
      (selection) => Object.entries(selection).some(([id, optionId]) => {
        if (option.kind !== "gpu" || optionId !== option.id) {
          return false;
        }
        const { measured } = option.capacity;
        const origin = (Object.hasOwn(origins, id) ? origins[id] : void 0) ?? id;
        return measured !== void 0 && workloadCurveOf(measured, origin)?.approximated === true;
      })
    )
  ).map(({ id }) => id);
}
function optionIdsOfKind(model, selections, kind) {
  const selectedIds = new Set(selections.flatMap((selection) => Object.values(selection)));
  return model.options.filter((option) => option.kind === kind && selectedIds.has(option.id)).map(({ id }) => id);
}
function isZeroCost(cost2) {
  return cost2.status === "calculated" && cost2.value.isZero();
}
function tippingPointOf3(model, display) {
  const defaults = model.release.defaults.crossover;
  const selfHostOptionId = [
    ...commonThroughputOptionIds(model, [model.input.selection]),
    defaults.selfHostOptionId
  ].find((optionId) => crossoverOptionIssues(model, optionId).length === 0);
  if (selfHostOptionId === void 0) {
    return void 0;
  }
  const basis = crossoverBasisOf(model, selfHostOptionId, operatingCostsOf(defaults.operatingCosts));
  if (basis === void 0) {
    return void 0;
  }
  const point = comparisonPointOf(basis);
  return {
    selfHostOptionId: basis.selfHost.id,
    apiOptionId: point.api.id,
    periodId: point.usage.periodId,
    monthlyTokens: point.usage.monthlyTokens.toString(),
    throughput: toThroughputDto(model.throughput),
    operatingCostPerMonth: display.cost(basis.operatingCostPerMonth),
    result: thresholdOf(model, basis, point, display)
  };
}
function hardwareTippingPointsOf(model, display) {
  const hardware = model.options.filter(isHardwareOption);
  if (hardware.length === 0) {
    return void 0;
  }
  const operatingCosts = operatingCostsOf(model.release.defaults.crossover.operatingCosts);
  return hardware.flatMap((option) => {
    const basis = crossoverOptionIssues(model, option.id).length === 0 ? crossoverBasisOf(model, option.id, operatingCosts) : void 0;
    if (basis === void 0) {
      return [];
    }
    const point = comparisonPointOf(basis);
    const { selfHost, inputShare, usageMix } = basis;
    const costs = monthlyCostsAt(
      { api: point.api, selfHost, inputShare, usageMix },
      point.usage.monthlyTokens
    );
    const measured = measuredThroughputAt(basis);
    return [
      {
        optionId: option.id,
        apiOptionId: point.api.id,
        periodId: point.usage.periodId,
        monthlyTokens: point.usage.monthlyTokens.toString(),
        ...measured === void 0 ? {} : { measured: toMeasuredThroughputDto(measured) },
        selfHostCost: display.cost(costs.selfHost),
        apiCost: display.cost(costs.api),
        operatingCostPerMonth: display.cost(basis.operatingCostPerMonth),
        status: tippingStatusOf(costs),
        result: thresholdOf(model, basis, point, display)
      }
    ];
  });
}
function comparisonPointOf(basis) {
  const usage = required(
    basis.usagePresets.findLast(({ monthlyTokens }) => monthlyTokens.isPositive()),
    "usagePresets"
  );
  return { usage, api: cheapestApiAt(basis, usage.monthlyTokens) };
}
function thresholdOf(model, basis, { usage, api }, display) {
  const { thresholdStep, maxThroughput } = model.release.defaults.crossover;
  return toThresholdResultDto(
    findThroughputThreshold({
      api,
      selfHost: basis.selfHost,
      inputShare: basis.inputShare,
      usageMix: basis.usageMix,
      monthlyTokens: usage.monthlyTokens,
      step: thresholdStep,
      maxThroughput
    }),
    display
  );
}
function tippingStatusOf({ selfHost, api }) {
  if (selfHost.status !== "calculated" || api.status !== "calculated") {
    return "unknown";
  }
  return selfHost.value.compare(api.value) <= 0 ? "met" : "not_met";
}
function toStatementDto(statement, display) {
  const { recommendation } = statement;
  const baseline = recommendation?.baseline;
  return {
    questionType: statement.questionType,
    status: statement.status,
    ...recommendation === void 0 ? {} : {
      recommendation: {
        selection: recommendation.selection.map((item) => ({ ...item })),
        total: display.money(recommendation.total),
        ...baseline === void 0 ? {} : {
          baseline: {
            difference: display.money(baseline.difference),
            ...baseline.changeRate === void 0 ? {} : { changeRate: baseline.changeRate.toString() }
          }
        }
      }
    },
    conditions: statement.conditions.map((condition) => ({ ...condition })),
    reasons: statement.reasons.map(({ code, subjects }) => ({ code, subjects: [...subjects] }))
  };
}
function toAssumptionDto(assessment, display) {
  const { range } = assessment;
  const outcome = ({ total, preference }) => ({
    total: display.cost(total),
    preferred: preference
  });
  return {
    assumptionId: range.assumptionId,
    label: range.label,
    note: range.note,
    ...range.sourceRef === void 0 ? {} : { sourceRef: range.sourceRef },
    low: outcome(assessment.low),
    base: outcome(assessment.base),
    high: outcome(assessment.high),
    swing: display.cost(assessment.swing),
    changesDecision: assessment.changesDecision
  };
}

// src/application/use-cases/build-report.ts
function reportOf(prepared) {
  const overview = toScenarioOverview(prepared);
  const summary = composeSummary(prepared);
  const hardware = toResultHardwareOptions(overview, summary);
  const report = {
    record: prepared.record,
    currency: currencyOf(prepared),
    overview,
    summary,
    mix: buildMixView(prepared),
    ...hardware === void 0 ? {} : { hardware }
  };
  return deepFreeze({
    ...report,
    ...prepared.record.engineVersion === DECISION_ENGINE_VERSION ? { decisionEvidence: toResultDecisionEvidence(prepared, report) } : {}
  });
}
function currencyOf({ release, model, conversion }) {
  if (conversion === void 0) {
    return { calculation: release.currency, display: release.currency };
  }
  const { rate } = conversion;
  const reference = required(
    release.exchangeRates.find(({ currency }) => currency === rate.to),
    `exchangeRates.${rate.to}`
  );
  const selection = model.input.references?.exchangeRate;
  const revisionId = model.input.references?.exchangeRateRevisionId ?? null;
  return {
    calculation: release.currency,
    display: rate.to,
    exchangeRate: {
      value: rate.value.toString(),
      unit: rate.unit,
      userInput: model.input.exchangeRate !== void 0,
      reference: {
        value: reference.rate.toString(),
        asOf: reference.asOf,
        sourceRef: reference.sourceRef
      },
      ...selection === void 0 || revisionId === null ? {} : {
        selected: {
          revisionId,
          asOf: selection.asOf,
          provider: selection.provider,
          sourceRef: fxRevisionSourceRef(revisionId)
        }
      }
    }
  };
}

// src/domain/enterprise/context.ts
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

// src/application/tca/legacy-plan-replay.ts
var hashPattern = /^[a-f0-9]{64}$/;
var same = (a, b) => a.toLowerCase() === b.toLowerCase();
function integrity(message) {
  throw new PlatformError("INTEGRITY_VIOLATION", message);
}
function manifestOf(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return integrity("고정 계산 manifest가 객체여야 합니다.");
  const allowed = /* @__PURE__ */ new Set([
    "scenarioRevisionId",
    "catalogReleaseId",
    "publicReleaseId",
    "contractReleaseId",
    "resolvedReferenceRevisionIds",
    "engineVersion",
    "engineArtifactHash",
    "exchangeRateRevisionId",
    "valuationDate",
    "projectionPolicy",
    "inputHash"
  ]);
  const value = raw;
  if (Object.keys(value).some((key) => !allowed.has(key)))
    return integrity("고정 계산 manifest에 미등록 필드가 있습니다.");
  for (const key of [
    "scenarioRevisionId",
    "catalogReleaseId",
    "engineVersion",
    "engineArtifactHash",
    "valuationDate"
  ]) {
    if (typeof value[key] !== "string" || value[key].length === 0 || value[key].length > 500)
      return integrity("고정 계산 manifest의 필수 문자열이 유효해야 합니다.");
  }
  for (const key of ["contractReleaseId", "exchangeRateRevisionId"]) {
    if (value[key] !== null && (typeof value[key] !== "string" || value[key].length === 0))
      return integrity("고정 계산 manifest의 nullable 참조가 유효해야 합니다.");
  }
  if (value.publicReleaseId !== void 0 && (typeof value.publicReleaseId !== "string" || value.publicReleaseId.length === 0) || !Array.isArray(value.resolvedReferenceRevisionIds) || value.resolvedReferenceRevisionIds.some(
    (item) => typeof item !== "string" || item.length === 0
  ) || value.projectionPolicy !== "constant_at_valuation" || typeof value.inputHash !== "string" || !hashPattern.test(value.inputHash))
    return integrity("고정 계산 manifest의 참조·정책·입력 해시가 유효해야 합니다.");
  if (typeof value.scenarioRevisionId !== "string")
    return integrity("scenarioRevisionId가 문자열이어야 합니다.");
  assertEnterpriseUuid(value.scenarioRevisionId, "scenarioRevisionId");
  return raw;
}
async function replayFixedLegacyPlan(scope, source, selection, dependencies) {
  assertEnterpriseScope(scope);
  if (!["selected", "baseline"].includes(selection)) throw new PlatformError("MALFORMED_REQUEST");
  const { revision, run } = source;
  for (const id of [scope.organizationId, source.projectId, source.scenarioId, revision.id, run.id])
    assertEnterpriseUuid(id);
  if (!same(revision.organizationId, scope.organizationId) || !same(run.organizationId, scope.organizationId) || !same(run.revisionId, revision.id) || !same(revision.scenarioId, source.scenarioId))
    throw new PlatformError("NOT_FOUND");
  if (run.status !== "completed" || run.resultDocument === null || run.resultHash === null || run.inputHash === null)
    throw new PlatformError(
      "VALIDATION_FAILED",
      "완료된 원본 실행만 새 투영으로 고정할 수 있습니다."
    );
  if (![ENGINE_VERSION, DECISION_ENGINE_VERSION].includes(run.engineVersion))
    throw new PlatformError("ENGINE_VERSION_UNAVAILABLE");
  if (!hashPattern.test(dependencies.projectionArtifactHash))
    return integrity("등록된 신규 projection artifact 해시가 필요합니다.");
  const input = dependencies.parseScenario(revision.input);
  const document = dependencies.parseResult(run.resultDocument);
  const manifest = manifestOf(run.manifest);
  const [rawInputHash, normalizedInputHash, resultHash, documentHash] = await Promise.all([
    dependencies.hasher.sha256Hex(canonicalJson(revision.input)),
    dependencies.hasher.sha256Hex(canonicalJson(normalizeRevisionInput(input))),
    resultHashOf(document, dependencies.hasher),
    dependencies.hasher.sha256Hex(canonicalJson(run.resultDocument))
  ]);
  if (!hashPattern.test(revision.inputHash) || revision.inputHash !== rawInputHash && revision.inputHash !== normalizedInputHash || resultHash !== run.resultHash || document.version !== run.resultSchemaVersion || document.record.engineVersion !== run.engineVersion || document.record.inputHash !== run.inputHash || document.record.runId !== run.calculationKey || engineVersionOf(input) !== run.engineVersion || canonicalJson(normalizeRevisionInput(document.scenario)) !== canonicalJson(normalizeRevisionInput(input)) || !same(manifest.scenarioRevisionId, revision.id) || manifest.catalogReleaseId !== input.releaseId || run.catalogReleaseId !== input.releaseId || revision.referenceReleaseId !== input.releaseId || manifest.engineVersion !== run.engineVersion || manifest.engineArtifactHash !== run.engineArtifactHash || manifest.inputHash !== run.inputHash)
    return integrity("고정 입력·결과·manifest·원본 실행 열이 일치해야 합니다.");
  const metadata = await dependencies.catalogMetadata.get(input.releaseId);
  if (!hashPattern.test(metadata.contentHash) || metadata.releaseId !== input.releaseId || canonicalJson(manifest.resolvedReferenceRevisionIds) !== canonicalJson(["release:" + input.releaseId + "@" + metadata.contentHash]))
    return integrity("고정 릴리스 원문 해시가 원본 실행과 다릅니다.");
  const prepared = await prepareScenario(input, dependencies);
  const exchangeRateRevisionId = prepared.conversion === void 0 ? null : input.references?.exchangeRateRevisionId ?? (input.exchangeRate === void 0 ? "release:" + input.releaseId + "#" + prepared.conversion.rate.to : "user-input");
  const valuationDate = run.engineVersion === DECISION_ENGINE_VERSION && input.references !== void 0 ? input.references.valuationDate : prepared.record.priceAsOf;
  if (prepared.record.inputHash !== run.inputHash || manifest.exchangeRateRevisionId !== exchangeRateRevisionId || manifest.valuationDate !== valuationDate)
    return integrity("고정 native 입력·환산 참조·기준일이 일치해야 합니다.");
  const replayedDocument = toResultDocument(reportOf(prepared), input);
  if (await resultHashOf(replayedDocument, dependencies.hasher) !== run.resultHash)
    throw new PlatformError(
      "ENGINE_VERSION_UNAVAILABLE",
      "현재 등록 엔진이 원본 결과를 정확히 재현하지 못합니다."
    );
  const mix = evaluateMix(
    prepared.model,
    selection === "selected" ? input.selection : input.baselineSelection,
    selection
  );
  return Object.freeze({
    projectId: source.projectId,
    scenarioId: source.scenarioId,
    scenarioRevisionId: revision.id,
    sourceRunId: run.id,
    revisionInputHash: revision.inputHash,
    nativeInputHash: run.inputHash,
    sourceResultHash: run.resultHash,
    sourceDocumentHash: documentHash,
    sourceManifestHash: await dependencies.hasher.sha256Hex(canonicalJson(run.manifest)),
    sourceEngineVersion: run.engineVersion,
    sourceEngineArtifactTag: run.engineArtifactHash,
    projectionArtifactHash: dependencies.projectionArtifactHash,
    referenceSnapshot: { releaseId: metadata.releaseId, contentHash: metadata.contentHash },
    calculationCurrency: prepared.release.currency,
    selection,
    origins: mix.application?.origins ?? {},
    nativePeriods: prepared.model.periods.map((period) => ({
      periodId: period.periodId,
      months: period.months.toString()
    })),
    nativeMix: mix.result,
    nativeOptions: mix.application?.input.options ?? prepared.model.options
  });
}

// src/domain/tca/legacy-plan-source-rows.ts
function category(component, option) {
  switch (component) {
    case "compute":
      return option.kind === "api" ? "model_api" : option.kind === "seat" ? "ai_seats" : "compute";
    case "personnel":
      return "personnel";
    case "software":
      return "platform";
    case "facility":
      return "facility_energy";
    case "maintenance":
      return "maintenance_support";
  }
}
function sameAmount(left, right) {
  if (left.status !== right.status) return false;
  if (left.status === "calculated" && right.status === "calculated")
    return left.value.equals(right.value);
  if (left.status === "unknown" && right.status === "unknown") {
    const partialEqual = left.knownPartial === void 0 ? right.knownPartial === void 0 : right.knownPartial !== void 0 && left.knownPartial.equals(right.knownPartial);
    const missing = (value) => [...new Set(value)].toSorted().join("\0");
    return partialEqual && missing(left.missingFields) === missing(right.missingFields);
  }
  return left.status === "not_applicable" && right.status === "not_applicable";
}
function projectLegacyPlanSourceRows(mix, options, selection) {
  if (!["selected", "baseline"].includes(selection))
    throw new InvalidInputError("selection", "고정 선택·기준안을 지정해야 한다.");
  const knownOptions = new Map(options.map((option) => [option.id, option]));
  if (knownOptions.size !== options.length)
    throw new InvalidInputError("options", "고정 배포 대안의 ID는 중복될 수 없다.");
  const periods = /* @__PURE__ */ new Set();
  return Object.freeze(
    mix.periods.map((period) => {
      if (periods.has(period.periodId))
        throw new InvalidInputError("periodId", "같은 구형 기간을 두 번 투영할 수 없다.");
      periods.add(period.periodId);
      const rows = [];
      const declaredScopes = [];
      const seenOptions = /* @__PURE__ */ new Set();
      for (const result of period.options) {
        const option = knownOptions.get(result.optionId);
        if (!option || seenOptions.has(option.id))
          throw new InvalidInputError("optionId", "동일 고정 대안의 결과를1회만 연결해야 한다.");
        seenOptions.add(option.id);
        const workloadKeys = new Set(result.workloadIds);
        if (workloadKeys.size !== result.workloadIds.length)
          throw new InvalidInputError("workloadIds", "원천 업무 key는 중복될 수 없다.");
        const before = rows.length;
        const directKeys = /* @__PURE__ */ new Set();
        for (const direct of result.directCosts) {
          if (option.kind !== "api" || !workloadKeys.has(direct.workloadId) || directKeys.has(direct.workloadId))
            throw new InvalidInputError("directCosts", "고정 API 업무의 직접 비용을1회만 연결한다.");
          directKeys.add(direct.workloadId);
          rows.push({
            source: {
              selection,
              periodId: period.periodId,
              optionId: option.id,
              part: "direct",
              workloadKey: direct.workloadId,
              component: "compute"
            },
            optionKind: option.kind,
            categoryId: "model_api",
            recurrence: "metered",
            legacyComponent: "compute",
            sourceWorkloadKeys: [direct.workloadId],
            calculation: direct.calculation,
            legacySeatCompute: false
          });
        }
        const scope = costBoundaryOf(option);
        for (const component of COST_COMPONENTS) {
          const calculation = result.sharedComponents[component];
          declaredScopes.push({
            optionId: option.id,
            component,
            status: scope[component],
            hasNativeCalculation: calculation !== void 0 || component === "compute" && directKeys.size > 0
          });
          if (calculation === void 0) continue;
          if (scope[component] !== "calculated")
            throw new InvalidInputError(
              "sharedComponents",
              "가격 포함·제외 항목을 새 금액으로 더하지 않는다."
            );
          rows.push({
            source: {
              selection,
              periodId: period.periodId,
              optionId: option.id,
              part: "shared",
              workloadKey: null,
              component
            },
            optionKind: option.kind,
            categoryId: category(component, option),
            recurrence: component === "compute" && option.kind === "gpu" && option.acquisition.kind === "purchase" ? "one_time" : "recurring",
            legacyComponent: component,
            sourceWorkloadKeys: [...result.workloadIds],
            calculation,
            legacySeatCompute: option.kind === "seat" && component === "compute"
          });
        }
        if (!sameAmount(sumCosts(rows.slice(before).map((row) => row.calculation.cost)), result.cost))
          throw new InvalidInputError("sourceAmount", "구형 대안 합계와 원천 요소별 합계가 다르다.");
      }
      if (period.options.length > 0 && !sameAmount(sumCosts(rows.map((row) => row.calculation.cost)), period.total))
        throw new InvalidInputError(
          "sourceAmount",
          "원천 요소 합계와 구형 선택 조합 합계가 다르다."
        );
      return Object.freeze({
        periodId: period.periodId,
        originalTotal: period.total,
        rows: Object.freeze(
          rows.map(
            (row) => Object.freeze({
              ...row,
              source: Object.freeze(row.source),
              sourceWorkloadKeys: Object.freeze([...row.sourceWorkloadKeys])
            })
          )
        ),
        declaredScopes: Object.freeze(declaredScopes.map((scope) => Object.freeze(scope)))
      });
    })
  );
}

// src/domain/tca/legacy-plan-projection.ts
var hash = /^[a-f0-9]{64}$/;
function assertLegacyPlanProjection(p) {
  assertEnterpriseScope(p);
  for (const key of [
    "id",
    "createdBy",
    "projectId",
    "scenarioId",
    "scenarioRevisionId",
    "sourceRunId"
  ])
    assertEnterpriseUuid(p[key], key);
  assertEnterpriseTimestamp(p.createdAt, "createdAt");
  if (p.format !== "ai-cost-dashboard/legacy-plan-projection" || p.version !== 1 || !["1.3.0", "2.0.0"].includes(p.sourceEngineVersion) || !["selected", "baseline"].includes(p.selection) || p.quantityBasis !== "declared_assumption" || p.syntheticDependency !== true)
    throw new InvalidInputError("projection", "고정 구형 실행과 합성 가정 분류가 필요하다.");
  for (const key of [
    "payloadHash",
    "revisionInputHash",
    "nativeInputHash",
    "sourceResultHash",
    "sourceDocumentHash",
    "sourceManifestHash",
    "projectionArtifactHash"
  ])
    if (!hash.test(p[key])) throw new InvalidInputError(key, "고정 SHA256이 필요하다.");
  if (!hash.test(p.referenceSnapshot.contentHash) || p.referenceSnapshot.releaseId.length === 0 || p.sourceEngineArtifactTag.length === 0)
    throw new InvalidInputError("source", "원래 고정 릴리스와 opaque 엔진 태그가 필요하다.");
  const classifications = new Map(p.classificationRevisions.map((c) => [c.id, c]));
  if (classifications.size === 0 || classifications.size !== p.classificationRevisions.length)
    throw new InvalidInputError("classifications", "명시적 업무 등록이 필요하다.");
  for (const c of classifications.values()) {
    assertEnterpriseUuid(c.id);
    assertEnterpriseUuid(c.projectWorkloadId);
    if (!hash.test(c.hash) || c.templateWorkloadId.length === 0)
      throw new InvalidInputError("classification", "고정 등록 해시가 필요하다.");
  }
  const periods = new Map(p.periods.map((x) => [x.periodId, x]));
  if (periods.size === 0 || periods.size !== p.periods.length)
    throw new InvalidInputError("periods", "기간별 명시적 달력 연결이 필요하다.");
  for (const period of periods.values()) {
    assertEnterprisePeriod(period.servicePeriod);
    if (period.cashDate !== null) assertEnterpriseTimestamp(period.cashDate, "cashDate");
    if (period.periodId.length === 0 || period.mappingReason.trim().length === 0 || !parseEnterpriseDecimal(period.nativeMonths).isPositive() || !["calendar_months", "explicit_assumption"].includes(period.mappingPolicy))
      throw new InvalidInputError("period", "기간 연결 이유가 필요하다.");
  }
  for (const p2 of periods.values())
    if (p2.mappingPolicy === "calendar_months") {
      const parts = (at) => {
        const values = new Intl.DateTimeFormat("en-GB", {
          timeZone: p2.servicePeriod.timeZone,
          year: "numeric",
          month: "numeric",
          day: "numeric",
          hour: "numeric",
          minute: "numeric",
          second: "numeric",
          hourCycle: "h23"
        }).formatToParts(new Date(at));
        const get = (key) => Number(values.find((x) => x.type === key)?.value);
        if (get("day") !== 1 || get("hour") !== 0 || get("minute") !== 0 || get("second") !== 0 || new Date(at).getUTCMilliseconds() !== 0)
          throw new InvalidInputError(
            "mappingPolicy",
            "같은 달력 개월은 명시한 시간대의 월 시작에서만 연결한다."
          );
        return { year: get("year"), month: get("month") };
      };
      const a = parts(p2.servicePeriod.start), b = parts(p2.servicePeriod.end);
      if (!parseEnterpriseDecimal(p2.nativeMonths).equals(
        parseEnterpriseDecimal(String((b.year - a.year) * 12 + b.month - a.month))
      ))
        throw new InvalidInputError("nativeMonths", "달력 개월과 원래 계산 기간이 같아야 한다.");
    }
  const rows = /* @__PURE__ */ new Set();
  for (const row of p.rows) {
    if (!hash.test(row.rowKey) || rows.has(row.rowKey) || row.source.selection !== p.selection || !periods.has(row.source.periodId))
      throw new InvalidInputError("row", "동일 고정 원천 행을 한 번만 저장한다.");
    rows.add(row.rowKey);
    assertEnterpriseUuid(row.economicEventId);
    assertEnterprisePeriod(row.servicePeriod);
    if (row.cashDate !== null) assertEnterpriseTimestamp(row.cashDate, "cashDate");
    if (row.classificationRevisionIds.length === 0 || new Set(row.classificationRevisionIds).size !== row.classificationRevisionIds.length || row.classificationRevisionIds.some((id) => !classifications.has(id)) || row.projectWorkloadIds.length !== row.classificationRevisionIds.length || row.classificationRevisionIds.some(
      (id, i) => classifications.get(id).projectWorkloadId !== row.projectWorkloadIds[i]
    ))
      throw new InvalidInputError(
        "row.classifications",
        "같은 고정 등록과 업무 참조를 대사해야 한다."
      );
  }
}

// src/application/tca/build-legacy-plan-projection.ts
function stableProjectionEventUuid(hash2) {
  if (!/^[a-f0-9]{64}$/.test(hash2)) throw new PlatformError("INTEGRITY_VIOLATION");
  return hash2.slice(0, 8) + "-" + hash2.slice(8, 12) + "-8" + hash2.slice(13, 16) + "-8" + hash2.slice(17, 20) + "-" + hash2.slice(20, 32);
}
async function buildLegacyPlanProjection(source, replay, input, hasher) {
  for (const registration2 of source.classifications)
    assertSameEnterpriseScope(source.scope, registration2);
  if (source.scope.organizationId.toLowerCase() !== source.revision.organizationId.toLowerCase())
    throw new PlatformError("INTEGRITY_VIOLATION");
  if (source.run.id !== replay.sourceRunId || source.revision.id !== replay.scenarioRevisionId || source.projectId !== replay.projectId)
    throw new PlatformError("INTEGRITY_VIOLATION");
  const mappings = new Map(input.periods.map((p) => [p.periodId, p]));
  if (mappings.size !== input.periods.length || mappings.size !== replay.nativePeriods.length || replay.nativePeriods.some((p) => mappings.get(p.periodId)?.nativeMonths !== p.months))
    throw new PlatformError(
      "VALIDATION_FAILED",
      "원래 기간 수·개월과 달력 연결을 명시적으로 대사해야 합니다."
    );
  const registration = new Map(source.classifications.map((c) => [c.templateWorkloadId, c]));
  const periods = projectLegacyPlanSourceRows(
    replay.nativeMix,
    replay.nativeOptions,
    replay.selection
  );
  const rows = [];
  for (const p of periods)
    for (const row of p.rows) {
      const originalKeys = [...new Set(row.sourceWorkloadKeys.map((k) => replay.origins[k] ?? k))];
      const refs = originalKeys.map((k) => registration.get(k));
      if (refs.length === 0 || refs.some((r) => !r))
        throw new PlatformError("INTEGRITY_VIOLATION", "계산 업무의 원래 등록이 없습니다.");
      const rowKey = await hasher.sha256Hex(canonicalJson(row.source));
      const { selection: _selection, ...eventSource } = row.source;
      void _selection;
      const eventHash = await hasher.sha256Hex(
        canonicalJson({
          scope: { organizationId: source.scope.organizationId, dataMode: source.scope.dataMode },
          sourceRunId: source.run.id,
          source: eventSource
        })
      );
      const mapping = mappings.get(p.periodId);
      rows.push({
        ...row,
        rowKey,
        economicEventId: stableProjectionEventUuid(eventHash),
        classificationRevisionIds: refs.map((r) => r.id),
        projectWorkloadIds: refs.map((r) => r.projectWorkloadId),
        servicePeriod: mapping.servicePeriod,
        cashDate: mapping.cashDate
      });
    }
  const {
    nativeMix: _mix,
    nativeOptions: _options,
    nativePeriods: _periods,
    origins: _origins,
    ...proof
  } = replay;
  void _mix;
  void _options;
  void _periods;
  void _origins;
  const body = {
    organizationId: source.scope.organizationId,
    dataMode: source.scope.dataMode,
    ...proof,
    id: input.id,
    createdAt: input.createdAt,
    createdBy: input.createdBy,
    format: "ai-cost-dashboard/legacy-plan-projection",
    version: 1,
    sourceEngineVersion: proof.sourceEngineVersion,
    classificationRevisions: source.classifications.map((c) => ({
      id: c.id,
      hash: c.payloadHash,
      projectWorkloadId: c.projectWorkloadId,
      templateWorkloadId: c.templateWorkloadId
    })),
    periods: replay.nativePeriods.map((p) => mappings.get(p.periodId)),
    rows,
    declaredScopes: periods.flatMap(
      (p) => p.declaredScopes.map((s) => ({ ...s, periodId: p.periodId }))
    ),
    quantityBasis: "declared_assumption",
    syntheticDependency: true
  };
  const result = {
    ...body,
    payloadHash: await hasher.sha256Hex(canonicalJson(JSON.parse(JSON.stringify(body))))
  };
  assertLegacyPlanProjection(result);
  return result;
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
  const normalized2 = (typeof value === "string" ? parseEnterpriseDecimal(value) : value).toString();
  const negative = normalized2.startsWith("-"), unsigned = negative ? normalized2.slice(1) : normalized2;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  return rational((negative ? -1n : 1n) * BigInt(whole + fraction), 10n ** BigInt(fraction.length));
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

// src/domain/tca/charge-units.ts
var rounding = Object.freeze({ scale: 12, mode: "half_even" });
var CHARGE_UNIT_SUPPORT = Object.freeze({
  maxDecimalTextLength: MAX_DECIMAL_TEXT_LENGTH,
  maxFactorIntegerDigits: MAX_DECIMAL_TEXT_LENGTH,
  maxUnitTextLength: 200,
  rounding
});
function unknown(reason2, field) {
  return Object.freeze({
    cost: unknownCost(reason2, [field]),
    exactAmount: null,
    rounding,
    appliedConversionPins: Object.freeze([])
  });
}
function validUnit(unit) {
  return unit !== null && typeof unit === "object" && [unit.id, unit.dimension].every(
    (value) => typeof value === "string" && value.length > 0 && value.length <= CHARGE_UNIT_SUPPORT.maxUnitTextLength && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value)
  );
}
function sameUnit(a, b) {
  return a.id === b.id && a.dimension === b.dimension;
}
function fixedAdoptedPin(pin) {
  if (!pin || pin.adopted !== true || typeof pin.payloadHash !== "string" || !/^[a-f0-9]{64}$/.test(pin.payloadHash))
    return false;
  try {
    assertEnterpriseUuid(pin.revisionId);
    return true;
  } catch {
    return false;
  }
}
function positiveFactor(factor) {
  if (!factor || ![factor.numerator, factor.denominator].every(
    (value) => typeof value === "string" && value.length <= CHARGE_UNIT_SUPPORT.maxFactorIntegerDigits && /^[0-9]+$/.test(value)
  ))
    return null;
  const numerator = BigInt(factor.numerator), denominator = BigInt(factor.denominator);
  return numerator > 0n && denominator > 0n ? rational(numerator, denominator) : null;
}
function parsedDecimal(value) {
  if (typeof value !== "string") return null;
  try {
    return decimalRational(value);
  } catch {
    return null;
  }
}
function calculateChargeAmount(input) {
  if (input.quantity === null) return unknown("CHARGE_QUANTITY_MISSING", "quantity");
  if (input.rate === null) return unknown("CHARGE_RATE_MISSING", "rate");
  if (!(input.rate.price instanceof Money)) return unknown("CHARGE_RATE_MISSING", "rate.price");
  if (input.currency === null || !isCurrencyCode(input.currency))
    return unknown("CHARGE_CURRENCY_INVALID", "currency");
  const quantity2 = parsedDecimal(input.quantity.value);
  if (quantity2 === null || quantity2.numerator < 0n)
    return unknown("CHARGE_QUANTITY_INVALID", "quantity.value");
  if (input.rate.per === null) return unknown("CHARGE_DENOMINATOR_INVALID", "rate.per");
  const per = parsedDecimal(input.rate.per.quantity);
  if (per === null || per.numerator <= 0n)
    return unknown("CHARGE_DENOMINATOR_INVALID", "rate.per.quantity");
  if (!validUnit(input.quantity.unit)) return unknown("CHARGE_UNIT_INVALID", "quantity.unit");
  if (!validUnit(input.rate.per.unit)) return unknown("CHARGE_UNIT_INVALID", "rate.per.unit");
  if (input.quantity.unit.dimension !== input.rate.per.unit.dimension)
    return unknown("CHARGE_DIMENSION_MISMATCH", "rate.per.unit.dimension");
  let unitFactor = rational(1n), fxFactor = rational(1n);
  const pins = [];
  if (sameUnit(input.quantity.unit, input.rate.per.unit)) {
    if (input.unitConversion !== null)
      return unknown("CHARGE_UNEXPECTED_CONVERSION", "unitConversion");
  } else {
    if (input.unitConversion === null)
      return unknown("CHARGE_UNIT_CONVERSION_REQUIRED", "unitConversion");
    const conversion = input.unitConversion;
    const factor = positiveFactor(conversion.factor);
    if (!validUnit(conversion.fromUnit) || !validUnit(conversion.toUnit) || !sameUnit(input.quantity.unit, conversion.fromUnit) || !sameUnit(input.rate.per.unit, conversion.toUnit) || !fixedAdoptedPin(conversion.evidence) || factor === null)
      return unknown("CHARGE_UNIT_CONVERSION_INVALID", "unitConversion");
    unitFactor = factor;
    pins.push(conversion.evidence);
  }
  if (input.rate.price.currency === input.currency) {
    if (input.fxConversion !== null) return unknown("CHARGE_UNEXPECTED_CONVERSION", "fxConversion");
  } else {
    if (input.fxConversion === null) return unknown("CHARGE_FX_REQUIRED", "fxConversion");
    const conversion = input.fxConversion;
    const factor = positiveFactor(conversion.factor);
    if (conversion.fromCurrency !== input.rate.price.currency || conversion.toCurrency !== input.currency || !fixedAdoptedPin(conversion.evidence) || factor === null)
      return unknown("CHARGE_FX_INVALID", "fxConversion");
    fxFactor = factor;
    pins.push(conversion.evidence);
  }
  const exact = multiplyRational(
    multiplyRational(
      multiplyRational(quantity2, unitFactor),
      rational(per.denominator, per.numerator)
    ),
    multiplyRational(decimalRational(input.rate.price.amount), fxFactor)
  );
  return Object.freeze({
    cost: calculatedCost(Money.of(roundRational12(exact), input.currency)),
    exactAmount: Object.freeze({
      numerator: exact.numerator.toString(),
      denominator: exact.denominator.toString()
    }),
    rounding,
    appliedConversionPins: Object.freeze(pins.map((pin) => Object.freeze({ ...pin })))
  });
}

// src/domain/tca/unit-charge-line.ts
function cost(value) {
  return value.status === "calculated" ? {
    status: value.status,
    value: { amount: value.value.amount.toString(), currency: value.value.currency }
  } : value.status === "unknown" ? {
    status: value.status,
    reasonCode: value.reasonCode,
    missingFields: value.missingFields,
    knownPartial: value.knownPartial === void 0 ? void 0 : {
      amount: value.knownPartial.amount.toString(),
      currency: value.knownPartial.currency
    }
  } : value;
}
function comparable(value) {
  return {
    cost: cost(value.cost),
    exactAmount: value.exactAmount,
    rounding: value.rounding,
    appliedConversionPins: value.appliedConversionPins.map((p) => ({
      revisionId: p.revisionId,
      payloadHash: p.payloadHash,
      adopted: p.adopted
    }))
  };
}
function assertUnitChargeLine(value, amount) {
  const fail = () => new InvalidInputError(
    "unitCharge",
    "명시 단위 계산과 고정 변환 근거가 저장 금액과 일치해야 한다."
  );
  if (value.format !== "ai-cost-dashboard/unit-charge" || value.version !== 1 || value.input.rate?.price !== null && value.input.rate?.price !== void 0 && !(value.input.rate.price instanceof Money))
    throw fail();
  const expected = calculateChargeAmount(value.input);
  if (JSON.stringify(comparable(expected)) !== JSON.stringify(comparable(value.calculation)) || JSON.stringify(cost(expected.cost)) !== JSON.stringify(cost(amount)))
    throw fail();
  const conversions = [value.input.unitConversion, value.input.fxConversion].filter(
    (c) => c !== null
  );
  if (conversions.length !== value.conversionFacts.length) throw fail();
  for (const [index, conversion] of conversions.entries()) {
    const fact = value.conversionFacts[index];
    if (fact.evidence.revisionId !== conversion.evidence.revisionId || (fact.document.kind === "unit" ? value.input.unitConversion !== conversion : value.input.fxConversion !== conversion) || JSON.stringify(fact.document.factor) !== JSON.stringify(conversion.factor))
      throw fail();
    if (fact.document.kind === "unit") {
      const c = value.input.unitConversion;
      if (JSON.stringify(fact.document.fromUnit) !== JSON.stringify(c.fromUnit) || JSON.stringify(fact.document.toUnit) !== JSON.stringify(c.toUnit))
        throw fail();
    } else {
      const c = value.input.fxConversion;
      if (fact.document.fromCurrency !== c.fromCurrency || fact.document.toCurrency !== c.toCurrency)
        throw fail();
    }
  }
}

// src/domain/enterprise/decision-fact-lineage.ts
function assertDecisionFactIdentity(value) {
  if (!value || [value.sourceRecordKey, value.sourceRevision].some(
    (v) => typeof v !== "string" || !v.trim() || v.length > 512 || v.includes("\0") || !v.isWellFormed()
  ))
    throw new InvalidInputError("factIdentity", "고정 원천 키와 개정이 필요합니다.");
}

// src/domain/tca/decision-fact-cost-source.ts
function assertDecisionFactCostSource(source) {
  const hash2 = (value) => {
    if (!/^[a-f0-9]{64}$/.test(value))
      throw new InvalidInputError("sourceDecisionFact", "고정 원천 해시가 필요합니다.");
  };
  if (!["decision-fact-costs/1", "decision-fact-costs/2"].includes(source.policyVersion) || source.policyVersion === "decision-fact-costs/2" !== (source.reconciliation !== void 0) || source.dependencies.length > 1e3 || source.history.length < 1 || source.history.length > 256 || source.limitations.length > 100)
    throw new InvalidInputError(
      "sourceDecisionFact",
      "지원하는 정책과 원천 참조 범위가 필요합니다."
    );
  if (source.reconciliation) {
    const reconciliation = source.reconciliation;
    if (reconciliation.policyVersion !== "decision-cost-reconciliation/1" || reconciliation.inputs.length < 1 || reconciliation.inputs.length > 256)
      throw new InvalidInputError("reconciliation", "고정 대사 정책과 참여 원천이 필요합니다.");
    hash2(reconciliation.resultHash);
    const ids = new Set(reconciliation.inputs.map((input) => input.fact.recordId));
    if (ids.size !== reconciliation.inputs.length || !ids.has(source.fact.recordId))
      throw new InvalidInputError("reconciliation", "중복 없는 참여 원천과 주 원천이 필요합니다.");
    for (const input of reconciliation.inputs)
      assertDecisionFactCostSource({
        ...input,
        policyVersion: "decision-fact-costs/1",
        inputFingerprint: source.inputFingerprint,
        dependencies: source.dependencies
      });
  }
  hash2(source.inputFingerprint);
  hash2(source.mapping.payloadHash);
  assertEnterpriseUuid(source.mapping.revisionId);
  for (const pin of [source.fact, ...source.dependencies, ...source.history]) {
    assertDecisionFactIdentity(pin);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(pin.sourceId))
      throw new InvalidInputError("sourceId", "등록한 원천 식별자가 필요합니다.");
    hash2(pin.payloadHash);
  }
  for (const pin of [source.fact, ...source.dependencies]) assertEnterpriseUuid(pin.recordId);
  for (const limit of source.limitations)
    if (!/^[A-Z][A-Z0-9_]{0,99}$/.test(limit))
      throw new InvalidInputError("limitations", "정의한 입력 제한 코드가 필요합니다.");
  if (!source.history.some(
    (pin) => pin.sourceId === source.fact.sourceId && pin.sourceRecordKey === source.fact.sourceRecordKey && pin.sourceRevision === source.fact.sourceRevision && pin.payloadHash === source.fact.payloadHash
  ))
    throw new InvalidInputError("history", "주 원천은 고정 정정 이력에 포함되어야 합니다.");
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
  const fail = (field) => {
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
  for (const hash2 of [
    source.model.hash,
    source.model.sourceManifestHash,
    source.sourceEvaluation.fingerprint,
    source.analysisEngineArtifactHash,
    source.projectionHash
  ])
    if (!/^[a-f0-9]{64}$/.test(hash2)) fail("sourceDecisionModel.hash");
  if (source.format !== "ai-cost-dashboard/decision-model-cost-source" || !(source.version === 1 && source.projectionPolicyVersion === DECISION_MODEL_COST_POLICY || source.version === 2 && source.projectionPolicyVersion === DECISION_MODEL_LABOR_COST_POLICY || source.version === 3 && source.projectionPolicyVersion === DECISION_MODEL_ROLE_LABOR_COST_POLICY) || source.costScope !== "direct_only" || source.recognitionBasis !== "period_cost" || source.purpose !== "conditional_operating_estimate" || !DECISION_MODEL_COST_ROW_KINDS.includes(source.rowKind))
    fail("sourceDecisionModel");
  const demand = source.baseDemand, value = parseEnterpriseDecimal(demand.value), multiplier = parseEnterpriseDecimal(demand.multiplier), total = parseEnterpriseDecimal(demand.total);
  if (value.isNegative() || !multiplier.isPositive() || !value.times(multiplier).equals(total) || !["item", "request"].includes(demand.unit) || !demand.populationId.trim() || demand.populationId.length > 200)
    fail("sourceDecisionModel.baseDemand");
  const classification = source.fixedCostClassification;
  if (source.rowKind === "fixed_cost" && classification === null)
    fail("sourceDecisionModel.fixedCostClassification");
  if (classification) {
    if (!TCA_CATEGORIES.includes(classification.categoryId) || !classification.policyVersion.trim() || classification.policyVersion.length > 200 || !classification.reason.trim() || classification.reason.length > 2e3)
      fail("sourceDecisionModel.fixedCostClassification");
    assertEnterpriseEvidenceRef(classification.evidence, scope);
  }
}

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
function assertCostLineRevision(line) {
  assertEnterpriseScope(line);
  assertEnterpriseRevision(line);
  assertEnterpriseProvenance(line.provenance);
  if (![1, 2, 3, 4].includes(line.schemaVersion))
    throw new InvalidInputError("schemaVersion", "지원하지 않는 비용 행 형식이다.");
  if (line.schemaVersion === 2 !== (line.unitCharge !== void 0))
    throw new InvalidInputError("unitCharge", "v2에만 명시 단위 계산을 저장한다.");
  if (line.schemaVersion === 3 !== (line.sourceDecisionFact !== void 0))
    throw new InvalidInputError("sourceDecisionFact", "v3에만 자동 수집 원천을 고정합니다.");
  if (line.schemaVersion === 4 !== (line.sourceDecisionModel !== void 0))
    throw new InvalidInputError(
      "sourceDecisionModel",
      "v4에만 고정 운영 모델의 조건부 직접비 원천을 저장합니다."
    );
  if (line.sourceDecisionModel !== void 0) {
    const source = line.sourceDecisionModel;
    assertDecisionModelCostSource(source, line);
    const category2 = source.rowKind === "personnel" ? "personnel" : source.rowKind === "fixed_cost" ? source.fixedCostClassification.categoryId : "model_api";
    if (line.origin !== "engine_projection" || line.provenance.sourceKind !== "user_assumption" || line.evidenceLevel !== "assumed" || line.chargeType !== "charge" || !(line.originalAmount.status === "calculated" || (source.version === 2 || source.version === 3) && source.rowKind === "personnel" && line.originalAmount.status === "unknown" && (line.originalAmount.reasonCode === "EMPLOYER_BURDEN_UNCONFIRMED" && line.originalAmount.missingFields.length === 1 && line.originalAmount.missingFields[0] === "employerBurden" || source.version === 3 && line.originalAmount.reasonCode === "LABOR_ROLE_PHASE_UNCONFIRMED" && line.originalAmount.missingFields.every(
      (field) => field === "employerBurden" || field.startsWith("rolePhase.")
    )) && line.originalAmount.knownPartial !== void 0) || line.evidence.length !== 0 || line.sourceProjection !== void 0 || line.unitCharge !== void 0 || line.sourceDecisionFact !== void 0 || line.fx !== null || line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.cashDate !== null || line.recognitionPolicy !== "as_reported" || line.categoryId !== category2 || line.inclusion !== "separate" || line.includedInLineId !== null || line.scope.kind !== "unallocated" || line.assumptions.length === 0)
      throw new InvalidInputError(
        "sourceDecisionModel",
        "모델의 직접비 추정을 청구 원천·현금·재환산·다른 분류와 혼합할 수 없습니다."
      );
  }
  if (line.sourceDecisionFact !== void 0) {
    assertDecisionFactCostSource(line.sourceDecisionFact);
    if (line.origin !== "organization_record" || line.evidence.length !== 0 || line.sourceProjection !== void 0 || line.fx !== null || line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.recognitionPolicy !== "as_reported")
      throw new InvalidInputError(
        "sourceDecisionFact",
        "고정 수집 원천과 다른 비용 생성·환산 경로를 혼합할 수 없습니다."
      );
  }
  if (line.unitCharge !== void 0) {
    if (line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.fx !== null || line.sourceProjection !== void 0)
      throw new InvalidInputError("unitCharge", "명시 계산과 구형 계산·환산을 중복 적용할 수 없다.");
    assertUnitChargeLine(line.unitCharge, line.originalAmount);
  }
  assertEnterpriseUuid(line.boundaryRevisionId, "boundaryRevisionId");
  assertEnterpriseUuid(line.economicEventId, "economicEventId");
  if (typeof line.sourceLineKey !== "string" || line.sourceLineKey.trim().length === 0 || line.sourceLineKey.length > 200)
    throw new InvalidInputError("sourceLineKey", "원천 비용 행 식별자가 필요하다.");
  const components = TCA_LEGACY_COMPONENTS[line.categoryId];
  const projectedSeatCompute = line.origin === "engine_projection" && line.sourceProjection !== void 0 && line.categoryId === "ai_seats" && line.legacyComponent === "compute";
  if (!components?.includes(line.legacyComponent) && !projectedSeatCompute)
    throw new InvalidInputError(
      "legacyComponent",
      "관리 분류에 대응하는 기존 집계 요소 하나를 지정해야 한다."
    );
  if (![
    "engine_projection",
    "public_rate_estimate",
    "organization_record",
    "manual_assumption"
  ].includes(line.origin) || !["observed", "reported", "reference", "assumed", "mixed"].includes(line.evidenceLevel) || !["charge", "tax", "credit", "refund", "adjustment"].includes(line.chargeType) || !["one_time", "recurring", "metered"].includes(line.recurrence) || !["as_reported", "calendar_days", "equal_months"].includes(line.recognitionPolicy) || ![
    "separate",
    "included_in_other",
    "allocation_decomposition",
    "excluded",
    "unresolved"
  ].includes(line.inclusion))
    throw new InvalidInputError("line", "비용 행의 출처·인식·부호·포함 정책이 유효해야 한다.");
  if (line.originalAmount.status === "calculated" && !(line.originalAmount.value instanceof Money))
    throw new InvalidInputError("originalAmount", "금액은 Money여야 한다.");
  if (line.originalAmount.status === "unknown" && (!/^[A-Z][A-Z0-9_]*$/.test(line.originalAmount.reasonCode) || !Array.isArray(line.originalAmount.missingFields)))
    throw new InvalidInputError("originalAmount", "미산정 사유와 누락 항목이 필요하다.");
  if (!["calculated", "unknown", "not_applicable"].includes(line.originalAmount.status))
    throw new InvalidInputError("originalAmount", "금액 상태가 유효하지 않다.");
  const known = knownLineAmount(line.originalAmount);
  if (known !== void 0 && (!(known instanceof Money) || ["charge", "tax"].includes(line.chargeType) && known.isNegative() || ["credit", "refund"].includes(line.chargeType) && known.amount.isPositive()))
    throw new InvalidInputError(
      "chargeType",
      "금액 부호는 청구·세금·크레딧·환불 유형과 일치해야 한다."
    );
  assertEnterprisePeriod(line.servicePeriod);
  if (line.cashDate !== null) assertEnterpriseTimestamp(line.cashDate, "cashDate");
  if (line.includedInLineId !== null)
    assertEnterpriseUuid(line.includedInLineId, "includedInLineId");
  if (["included_in_other", "allocation_decomposition"].includes(line.inclusion) !== (line.includedInLineId !== null))
    throw new InvalidInputError("includedInLineId", "포함·분해 관계에만 부모 비용 행이 필요하다.");
  if (line.inclusion === "included_in_other" && line.originalAmount.status !== "not_applicable")
    throw new InvalidInputError(
      "originalAmount",
      "단가에 포함된 설명 행은 합산 금액 대신 적용 불가 상태를 사용한다."
    );
  if (line.scope.kind === "direct_workload")
    assertEnterpriseUuid(line.scope.projectWorkloadId, "projectWorkloadId");
  else if (line.scope.kind === "shared_pool")
    assertEnterpriseRevisionRef({
      entityId: line.scope.resourceId,
      revisionId: line.scope.resourceRevisionId
    });
  else if (line.scope.kind !== "unallocated")
    throw new InvalidInputError("scope", "비용의 직접·공유·미배분 범위를 지정해야 한다.");
  if (typeof line.ownerRole !== "string" || line.ownerRole.trim().length === 0 || line.ownerRole.length > 200)
    throw new InvalidInputError("ownerRole", "담당 역할이 필요하다.");
  if (line.taxRecoverable !== null && typeof line.taxRecoverable !== "boolean")
    throw new InvalidInputError(
      "taxRecoverable",
      "세금 회수 가능 여부를 명시하거나 미확인으로 둔다."
    );
  line.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, line));
  if (line.origin === "manual_assumption" && line.assumptions.length === 0)
    throw new InvalidInputError("assumptions", "수동 가정의 설명이 필요하다.");
  if (line.sourceProjection !== void 0) {
    assertEnterpriseUuid(line.sourceProjection.projectionId, "sourceProjection.projectionId");
    if (line.origin !== "engine_projection" || !/^[a-f0-9]{64}$/.test(line.sourceProjection.rowKey) || line.evidence.length !== 0 || line.provenance.syntheticDependency !== true || line.evidenceLevel !== "assumed")
      throw new InvalidInputError(
        "sourceProjection",
        "고정 계획 투영은 등록 proof와 합성 가정 분류가 필요하다."
      );
  }
  if (line.origin !== "manual_assumption" && line.evidence.length === 0 && line.sourceProjection === void 0 && line.sourceDecisionFact === void 0 && line.sourceDecisionModel === void 0)
    throw new InvalidInputError("evidence", "계산·공시·조직 비용에는 고정 근거가 필요하다.");
  if (["observed", "reported"].includes(line.evidenceLevel) && ["public_rate_estimate", "manual_assumption"].includes(line.origin))
    throw new InvalidInputError(
      "evidenceLevel",
      "공개 추정과 수동 가정을 고객 관측·보고 비용으로 바꿀 수 없다."
    );
  for (const text of [...line.tags, ...line.assumptions])
    if (typeof text !== "string" || text.trim().length === 0 || text.length > 2e3)
      throw new InvalidInputError("assumptions", "태그와 가정 설명은 비어 있을 수 없다.");
  const rateFields = [line.quantity, line.rate, line.rateUnitQuantity];
  if (rateFields.some((value) => value !== null) && !rateFields.every((value) => value !== null))
    throw new InvalidInputError("rate", "사용량·단가·단가 분모를 함께 지정해야 한다.");
  if (line.quantity !== null && (parseEnterpriseDecimal(line.quantity.value).isNegative() || line.quantity.unit.trim().length === 0 || !parseEnterpriseDecimal(line.rateUnitQuantity).isPositive()))
    throw new InvalidInputError("quantity", "사용량은 0 이상이며 단가 분모와 단위가 필요하다.");
  if (line.fx !== null) {
    assertEnterpriseUuid(line.fx.revisionId, "fx.revisionId");
    if (!parseEnterpriseDecimal(line.fx.rate).isPositive())
      throw new InvalidInputError("fx.rate", "환산율은 양수여야 한다.");
  }
}

// src/application/tca/project-legacy-plan-cost-lines.ts
async function projectLegacyPlanCostLines(projection, boundary, periodIds, server) {
  assertSameEnterpriseScope(projection, boundary);
  if (boundary.target.type !== "project" || boundary.target.projectId !== projection.projectId || periodIds.length === 0 || new Set(periodIds).size !== periodIds.length || periodIds.some((id) => !projection.periods.some((p) => p.periodId === id)))
    throw new PlatformError("VALIDATION_FAILED");
  const periods = projection.periods.filter((p) => periodIds.includes(p.periodId)).toSorted((a, b) => Date.parse(a.servicePeriod.start) - Date.parse(b.servicePeriod.start));
  if (periods.some(
    (p, i) => i > 0 && Date.parse(periods[i - 1].servicePeriod.end) > Date.parse(p.servicePeriod.start)
  ))
    throw new PlatformError(
      "VALIDATION_FAILED",
      "겹치는 구형 계획 기간을 한 원장에 중복 합산할 수 없습니다."
    );
  let fx = null;
  if (projection.calculationCurrency !== boundary.reportingCurrency) {
    const fixed = server.fixedFx;
    if (!fixed || fixed.revisionId !== boundary.fxPolicyRevisionId || fixed.from !== projection.calculationCurrency || fixed.to !== boundary.reportingCurrency || !Decimal.parse(fixed.rate).isPositive() || Date.parse(fixed.createdAt) > Date.parse(server.createdAt))
      throw new PlatformError(
        "VALIDATION_FAILED",
        "A fixed reporting-currency FX revision is required."
      );
    if (fixed.scope !== "public" || fixed.organizationId !== null || fixed.provider !== "ECB")
      throw new PlatformError(
        "UNSUPPORTED_SCHEMA_VERSION",
        "Organization FX requires a fixed data-mode classification."
      );
    fx = {
      revisionId: fixed.revisionId,
      fromCurrency: fixed.from,
      toCurrency: fixed.to,
      rate: fixed.rate
    };
  }
  const rows = projection.rows.filter((r) => periodIds.includes(r.source.periodId));
  const lines = [];
  for (const row of rows) {
    const value = {
      organizationId: projection.organizationId,
      dataMode: projection.dataMode,
      id: server.uuid(),
      entityId: server.uuid(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: "0".repeat(64),
      createdBy: server.createdBy,
      createdAt: server.createdAt,
      boundaryRevisionId: boundary.id,
      economicEventId: row.economicEventId,
      sourceLineKey: "legacy:" + row.rowKey,
      categoryId: row.categoryId,
      legacyComponent: row.legacyComponent,
      tags: ["legacy_plan", row.optionKind, row.source.part],
      origin: "engine_projection",
      provenance: { sourceKind: "user_assumption", syntheticDependency: true },
      evidenceLevel: "assumed",
      chargeType: "charge",
      originalAmount: row.calculation.cost,
      fx,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: row.servicePeriod,
      cashDate: row.cashDate,
      recognitionPolicy: "as_reported",
      recurrence: row.recurrence,
      inclusion: "separate",
      includedInLineId: null,
      scope: row.source.part === "direct" ? { kind: "direct_workload", projectWorkloadId: row.projectWorkloadIds[0] } : { kind: "unallocated" },
      ownerRole: "plan_owner",
      taxRecoverable: null,
      evidence: [],
      assumptions: [
        "명시적 업무 등록에 연결한 합성 계획 비용이며 실측 청구가 아닙니다.",
        "금액은 원래 산식의 기간 비용이며 구매 현금 총액으로 환산하지 않았습니다.",
        ...fx ? [
          "Original currency amounts are preserved; reporting conversion uses the separately fixed boundary FX policy."
        ] : [],
        projection.periods.find((p) => p.periodId === row.source.periodId).mappingReason
      ],
      sourceProjection: { projectionId: projection.id, rowKey: row.rowKey }
    };
    const wire = JSON.parse(JSON.stringify(value));
    delete wire.payloadHash;
    const line = { ...value, payloadHash: await server.hasher.sha256Hex(canonicalJson(wire)) };
    assertCostLineRevision(line);
    lines.push(line);
  }
  return lines;
}

// archive-entry.mjs
function typed(value) {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Decimal || value instanceof Money) return value;
  if (value.constructor?.name === "Decimal" && typeof value.toString === "function") return Decimal.parse(value.toString());
  if (value.constructor?.name === "Money" && value.amount?.constructor?.name === "Decimal") return Money.of(Decimal.parse(value.amount.toString()), value.currency);
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(typed);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, typed(item)]));
}
function port(value) {
  if (value === void 0) return void 0;
  return new Proxy(value, { get(target, key) {
    const item = Reflect.get(target, key);
    return typeof item === "function" ? async (...args) => typed(await item.apply(target, args)) : typed(item);
  } });
}
async function replayArchivedLegacyPlan(scope, source, selection, deps) {
  const bound = { ...deps, referenceData: port(deps.referenceData), benchmarks: port(deps.benchmarks), candidates: port(deps.candidates), ...deps.modelPerformance ? { modelPerformance: port(deps.modelPerformance) } : {} };
  return replayFixedLegacyPlan(scope, source, selection, bound);
}
async function buildArchivedLegacyPlanProjection(source, replay, input, hasher) {
  return buildLegacyPlanProjection(typed(source), typed(replay), input, hasher);
}
async function projectArchivedLegacyPlanCostLines(projection, boundary, periodIds, server) {
  return projectLegacyPlanCostLines(typed(projection), typed(boundary), periodIds, server);
}
export {
  buildArchivedLegacyPlanProjection,
  projectArchivedLegacyPlanCostLines,
  replayArchivedLegacyPlan
};
