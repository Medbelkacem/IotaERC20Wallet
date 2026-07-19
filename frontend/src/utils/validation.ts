import { getAddress, parseUnits, ZeroAddress } from "ethers";
import type { ValidationResult } from "@/types";
import { formatTokenAmount } from "@/utils/format";

/**
 * Input validation for the transfer form.
 *
 * IPO
 *   INPUT    raw strings straight from `<input>` elements, plus the connected
 *            account's balance for the overdraft check.
 *   PROCESS  shape -> semantic -> checksum -> range, rejecting at the first
 *            failure with a message a non-expert can act on.
 *   OUTPUT   a `ValidationResult` carrying either a canonical, typed value
 *            (checksummed address, or `bigint` base units) or an error string.
 *
 * WHAT THIS LAYER IS AND IS NOT
 * -----------------------------
 * These checks are NOT a security boundary. An attacker skips the page and
 * calls the contract directly, so the contract's own `require` statements are
 * the only authoritative guards. This layer exists so an HONEST user gets an
 * instant, readable answer instead of paying gas for a transaction that was
 * always going to revert.
 *
 * That still makes correctness matter in both directions: a validator that
 * wrongly ACCEPTS costs the user a failed transaction, and one that wrongly
 * REJECTS makes their funds look stuck.
 */

/**
 * Structural address check.
 *
 * Deliberately identical to the specification's regex. It verifies shape only
 * and says nothing about whether the address is checksummed or real.
 */
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;

/**
 * Decimal amount shape: digits, optionally one dot, optionally more digits.
 * Anchored, so nothing else is permitted anywhere in the string.
 *
 * This runs BEFORE `parseUnits`, and the ordering is the important part.
 * `parseUnits` accepts a leading minus and returns a negative bigint rather
 * than throwing:
 *
 *     parseUnits("-5", 18)  ===  -5000000000000000000n
 *
 * Relying on `parseUnits` alone to reject negatives would let a negative amount
 * reach the balance comparison, where `-5n <= balance` holds, and only the
 * contract's own arithmetic would stop it — after the user had already been
 * asked to sign. This regex is what actually enforces non-negativity.
 *
 * It also rejects scientific notation ("1e18"), hex ("0x10"), a leading "+",
 * and internal whitespace. `parseUnits` treats all of those as errors too, but
 * with messages no end user can act on.
 */
const AMOUNT_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Validates and canonicalises a recipient address.
 *
 * Three checks, in increasing strictness:
 *
 *  1. SHAPE     — the regex above. Catches truncated pastes, a missing `0x`,
 *                 and non-hex characters.
 *  2. ZERO      — `address(0)` passes both the regex and the checksum test, so
 *                 it needs a rule of its own. Sending there is a burn with no
 *                 burn accounting: the tokens leave the sender, `totalSupply`
 *                 still counts them, and supply diverges from the sum of
 *                 balances. The contract rejects it too.
 *  3. CHECKSUM  — EIP-55 encodes a checksum in the CASE of the hex letters.
 *                 `getAddress` verifies it and throws on mismatch, catching a
 *                 single mistyped character that the shape regex cannot
 *                 possibly detect.
 *
 * A caveat worth understanding about step 3: an all-lowercase (or
 * all-uppercase) address carries no checksum information, so `getAddress`
 * cannot validate it — it merely returns the correctly-cased form. Checksum
 * protection exists only for mixed-case input, which is what every block
 * explorer and wallet produces.
 *
 * @param input - Raw text from the recipient field.
 * @returns The EIP-55 checksummed address, or an actionable error.
 */
export function validateAddress(input: string): ValidationResult<string> {
  const value = input.trim();

  if (value === "") {
    return { ok: false, error: "Recipient address is required." };
  }

  if (!ADDRESS_PATTERN.test(value)) {
    return {
      ok: false,
      error: "Not a valid address: expected 0x followed by 40 hexadecimal characters.",
    };
  }

  if (value.toLowerCase() === ZeroAddress.toLowerCase()) {
    return {
      ok: false,
      error:
        "Refusing to send to the zero address — tokens sent there are unrecoverable, and the contract rejects it.",
    };
  }

  try {
    return { ok: true, value: getAddress(value) };
  } catch {
    return {
      ok: false,
      error:
        "Address checksum failed (EIP-55). At least one character is wrong — re-copy the address rather than editing it.",
    };
  }
}

/**
 * Validates an amount and converts it to raw base units.
 *
 * The conversion uses `parseUnits`, which is the exact inverse of
 * `formatUnits`: it shifts the decimal point by string manipulation and never
 * touches floating point. `Number(input) * 10 ** decimals` would be the wrong
 * way to do this — the multiplication leaves the safe-integer range
 * immediately and the result is an approximation.
 *
 * Zero is deliberately ACCEPTED. ERC-20 requires zero-value transfers to
 * succeed and emit the event; rejecting them here would make the frontend
 * stricter than the standard for no benefit.
 *
 * @param input - Raw text from the amount field.
 * @param balance - The sender's balance in base units, for the overdraft check.
 * @param decimals - Token decimals (18 for IotaToken).
 * @param symbol - Token symbol, used only in error messages.
 * @returns The amount in base units as a `bigint`, or an actionable error.
 */
export function validateAmount(
  input: string,
  balance: bigint,
  decimals: number,
  symbol: string,
): ValidationResult<bigint> {
  const value = input.trim();

  if (value === "") {
    return { ok: false, error: "Amount is required." };
  }

  if (!AMOUNT_PATTERN.test(value)) {
    return {
      ok: false,
      error:
        "Enter a positive decimal number, e.g. 12.5 — no signs, exponents, or other characters.",
    };
  }

  let raw: bigint;
  try {
    raw = parseUnits(value, decimals);
  } catch {
    // The realistic cause once the regex has passed: more decimal places than
    // the token supports. `parseUnits` refuses rather than truncating, which is
    // the correct behaviour — silently dropping digits would be precision loss
    // wearing a different hat — but its message is not user-facing.
    return {
      ok: false,
      error: `Too many decimal places. ${symbol} supports at most ${decimals}.`,
    };
  }

  // Unreachable while the regex above is in place, since it admits no sign
  // character. Retained because `parseUnits` genuinely does return negatives,
  // and this invariant should not silently depend on a regex that someone may
  // later relax to accept, say, thousands separators.
  if (raw < 0n) {
    return { ok: false, error: "Amount cannot be negative." };
  }

  // Overdraft, caught client-side. The contract enforces this too — that is the
  // authoritative check. This one exists so an honest user gets an instant
  // answer. Note it is a bigint comparison: with `number`, an amount one base
  // unit over the balance would compare EQUAL and slip through.
  if (raw > balance) {
    return {
      ok: false,
      error:
        `Insufficient funds: you hold ${formatTokenAmount(balance, decimals)} ${symbol}, ` +
        `which is less than ${formatTokenAmount(raw, decimals)} ${symbol}.`,
    };
  }

  return { ok: true, value: raw };
}

/**
 * Reports whether a string is a structurally valid, non-zero, checksum-correct
 * address. A thin predicate wrapper over {@link validateAddress} for call sites
 * that need a boolean rather than a message.
 *
 * @param input - Candidate address.
 * @returns True when the address would pass full validation.
 */
export function isValidAddress(input: string): boolean {
  return validateAddress(input).ok;
}
