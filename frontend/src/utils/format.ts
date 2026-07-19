import { formatEther, formatUnits } from "ethers";

/**
 * Display formatting.
 *
 * IPO
 *   INPUT    exact on-chain values (`bigint`) and addresses.
 *   PROCESS  scale and truncate for human reading.
 *   OUTPUT   strings, for rendering only.
 *
 * THE ONE RULE THIS MODULE EXISTS TO ENFORCE
 * ------------------------------------------
 * This is the ONLY place in the application where a raw 256-bit value becomes
 * display text, and the conversion is one-way. Nothing here feeds back into a
 * calculation; the formatted output is never re-parsed and never compared.
 *
 * Why that matters: a `uint256` holds up to 78 decimal digits, while a
 * JavaScript `number` is an IEEE-754 double with a 53-bit mantissa, exact for
 * integers only up to 9007199254740991 (~15.9 digits). One token at 18
 * decimals is 10**18 — already about 111x past that ceiling. `Number(raw)`
 * does not throw, does not warn, and does not round predictably; it silently
 * returns a nearby value.
 *
 * `formatUnits` avoids that entirely by shifting the decimal point through
 * string manipulation, so it is exact for any uint256. Its inverse,
 * `parseUnits`, is used in the validation layer for the same reason.
 */

/**
 * Formats a raw token amount as a decimal string.
 *
 * @param raw - Amount in base units. Exact.
 * @param decimals - Token decimals (18 for IotaToken).
 * @returns The full-precision decimal string, e.g. "1234.5".
 */
export function formatTokenAmount(raw: bigint, decimals: number): string {
  return formatUnits(raw, decimals);
}

/**
 * Formats a raw token amount for compact display, capping the fractional part.
 *
 * Truncates rather than rounds, and never re-parses the value into a number.
 * The full-precision string remains available via {@link formatTokenAmount};
 * this is purely a display convenience for cards where an 18-decimal tail would
 * overflow the layout.
 *
 * A caller that shows a truncated value should also expose the exact figure
 * somewhere — this app renders the raw base units directly beneath the balance
 * for exactly that reason.
 *
 * @param raw - Amount in base units.
 * @param decimals - Token decimals.
 * @param maxFractionDigits - Fractional digits to retain. Default 6.
 * @returns A truncated decimal string with trailing zeros removed.
 */
export function formatTokenAmountCompact(
  raw: bigint,
  decimals: number,
  maxFractionDigits = 6,
): string {
  const full = formatUnits(raw, decimals);
  const dotIndex = full.indexOf(".");

  if (dotIndex === -1) {
    return full;
  }

  const whole = full.slice(0, dotIndex);
  const fraction = full.slice(dotIndex + 1);

  // Truncate, never round. Rounding a balance upward could display more than
  // the account actually holds, which then fails validation on "Max".
  const truncated = fraction.slice(0, maxFractionDigits).replace(/0+$/, "");

  if (truncated === "") {
    // The value has a fractional part, but it is entirely below the display
    // precision. Signal that rather than showing a misleading whole number.
    const hasHiddenValue = /[1-9]/.test(fraction);
    return hasHiddenValue ? `${whole}.${"0".repeat(maxFractionDigits - 1)}…` : whole;
  }

  return `${whole}.${truncated}`;
}

/**
 * Adds thousands separators to the integer part of a decimal string.
 *
 * Operates on the STRING, not on a parsed number, so it is safe for values of
 * any magnitude. Converting to a `number` to call `toLocaleString` would
 * reintroduce exactly the precision loss this module exists to avoid.
 *
 * @param value - A decimal string, e.g. "1234567.89".
 * @returns The same value with grouped integer digits, e.g. "1,234,567.89".
 */
export function groupDigits(value: string): string {
  const [whole = "", fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/**
 * Formats a wei value as ETH, for gas-fee display.
 *
 * @param wei - Value in wei.
 * @param maxFractionDigits - Fractional digits to retain. Default 8.
 * @returns A truncated ETH string.
 */
export function formatEthAmount(wei: bigint, maxFractionDigits = 8): string {
  const full = formatEther(wei);
  const dotIndex = full.indexOf(".");

  if (dotIndex === -1) {
    return full;
  }

  const whole = full.slice(0, dotIndex);
  const fraction = full.slice(dotIndex + 1).slice(0, maxFractionDigits).replace(/0+$/, "");

  return fraction === "" ? whole : `${whole}.${fraction}`;
}

/**
 * Formats a gas price in gwei.
 *
 * @param weiPerGas - Price per gas unit, in wei.
 * @returns A gwei string truncated to 3 decimal places.
 */
export function formatGwei(weiPerGas: bigint): string {
  const full = formatUnits(weiPerGas, 9);
  const dotIndex = full.indexOf(".");

  if (dotIndex === -1) {
    return full;
  }

  const trimmed = full.slice(0, dotIndex + 4).replace(/\.?0+$/, "");
  return trimmed === "" ? "0" : trimmed;
}

/**
 * Abbreviates an address for display: `0x1234…abcd`.
 *
 * @param address - Full address.
 * @param leading - Leading characters to keep, including "0x". Default 6.
 * @param trailing - Trailing characters to keep. Default 4.
 * @returns The shortened address, or the input unchanged if already short.
 */
export function shortenAddress(address: string, leading = 6, trailing = 4): string {
  if (address.length <= leading + trailing + 1) {
    return address;
  }
  return `${address.slice(0, leading)}…${address.slice(-trailing)}`;
}

/**
 * Abbreviates a transaction hash for display.
 *
 * @param hash - Full 32-byte transaction hash.
 * @returns The shortened hash.
 */
export function shortenHash(hash: string): string {
  return shortenAddress(hash, 10, 8);
}

/**
 * Renders a Unix timestamp as a short local date-time string.
 *
 * @param unixSeconds - Seconds since the epoch, from a block header. Null while
 *                      the block is still being resolved.
 * @returns A localised string, or an em dash when the timestamp is unknown.
 */
export function formatTimestamp(unixSeconds: number | null): string {
  if (unixSeconds === null) {
    return "—";
  }

  return new Date(unixSeconds * 1_000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Renders a timestamp as a coarse relative age, e.g. "3m ago".
 *
 * @param unixSeconds - Seconds since the epoch, or null.
 * @param nowMs - Current time in milliseconds. Injectable for testability.
 * @returns A short relative string, or an em dash when unknown.
 */
export function formatRelativeTime(unixSeconds: number | null, nowMs: number = Date.now()): string {
  if (unixSeconds === null) {
    return "—";
  }

  const deltaSeconds = Math.floor(nowMs / 1_000) - unixSeconds;

  if (deltaSeconds < 0) return "just now";
  if (deltaSeconds < 60) return `${deltaSeconds}s ago`;
  if (deltaSeconds < 3_600) return `${Math.floor(deltaSeconds / 60)}m ago`;
  if (deltaSeconds < 86_400) return `${Math.floor(deltaSeconds / 3_600)}h ago`;

  return `${Math.floor(deltaSeconds / 86_400)}d ago`;
}
