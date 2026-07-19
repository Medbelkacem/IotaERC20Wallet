/**
 * Application footer.
 *
 * IPO
 *   INPUT    none.
 *   PROCESS  none.
 *   OUTPUT   a static `<footer>` landmark restating the precision guarantee.
 *
 * The note is not decoration. It states, on the surface the user actually
 * looks at, the invariant the entire codebase is built to preserve.
 */
export function Footer(): JSX.Element {
  return (
    <footer className="mt-8 border-t border-edge pt-5 text-[11px] leading-relaxed text-content-faint">
      <p>
        Balances are read as raw <code className="font-mono text-content-muted">uint256</code> and
        handled as <code className="font-mono text-content-muted">bigint</code> end to end. No
        chain value is ever converted to a JavaScript{" "}
        <code className="font-mono text-content-muted">Number</code> — a double carries 53 bits of
        mantissa against the 256 bits the chain uses.
      </p>
      <p className="mt-2">
        This contract implements the transfer half of ERC-20 only. It has no{" "}
        <code className="font-mono text-content-muted">approve</code> or{" "}
        <code className="font-mono text-content-muted">transferFrom</code>, and is therefore not
        fully ERC-20 compliant. See the README for the full scope and threat model.
      </p>
    </footer>
  );
}
