/** Format a validated signed micros string without floating point arithmetic. */
export function formatSignedUsd(micros: string): string {
  const value = BigInt(micros);
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const whole = magnitude / 1_000_000n;
  const fraction = String(magnitude % 1_000_000n).padStart(6, '0');
  return `${negative ? '-' : ''}$${whole}.${fraction}`;
}
