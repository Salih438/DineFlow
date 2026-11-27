const tryFormatter = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 2,
});

export function toMinorUnits(value: string | number) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    throw new TypeError("Money value must be finite.");
  }
  return Math.round(amount * 100);
}

export function formatTryMinorUnits(minorUnits: number) {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError("Money total exceeds the supported precision.");
  }
  return tryFormatter.format(minorUnits / 100);
}
