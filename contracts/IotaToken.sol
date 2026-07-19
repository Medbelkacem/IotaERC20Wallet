// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title IotaToken
 * @author IotaERC20Wallet
 * @notice A minimal, self-contained ERC-20 token implementing the value-transfer
 *         core of the standard: an encapsulated balance ledger, a gasless
 *         `balanceOf` getter, and a `transfer` that moves value and emits the
 *         mandatory `Transfer` event.
 *
 * @dev ================= IPO ARCHITECTURE =================
 *
 *      INPUT      `to`, `amount`, and the implicit, protocol-authenticated
 *                 `msg.sender`.
 *      PROCESS    validate (authorisation + recipient) -> debit -> credit.
 *      OUTPUT     the `Transfer` log, plus a `bool` return for ERC-20
 *                 compatibility.
 *
 *      Every state-mutating function in this contract is documented against
 *      that three-stage split, and the stages are physically separated in the
 *      function bodies by `--- Checks / Effects / Output ---` markers.
 *
 * @dev ================= WHY NOT OpenZeppelin ERC20? =================
 *
 *      OpenZeppelin is the correct default for production tokens and this
 *      omission is a deliberate, documented decision rather than an oversight.
 *
 *      The specification for this contract requires a *minimal* token with a
 *      hand-written `transfer`, a `private balances` ledger, and no delegated
 *      spending. Inheriting OpenZeppelin's ERC20 base contract
 *      would contradict that on three counts: it brings `approve`,
 *      `allowance` and `transferFrom` along with their approval race
 *      condition; it routes all movement through `_update`, so the
 *      hand-written transfer logic this project exists to demonstrate would
 *      never execute; and it would add a dependency whose code is not
 *      exercised. Shipping an unused dependency is not "production ready" —
 *      it is surface area with no purpose.
 *
 *      OpenZeppelin's other common primitives were each considered and are
 *      genuinely not applicable here:
 *        - `Ownable`          — there is no privileged role to protect.
 *        - `ReentrancyGuard`  — this contract makes no external calls, so
 *                               there is no re-entrant path to guard.
 *        - `Pausable`         — a pause switch is a centralisation vector the
 *                               trust model below explicitly rejects.
 *
 * @dev ================= SCOPE AND COMPLIANCE =================
 *
 *      This is the *transfer half* of ERC-20. `approve`, `allowance` and
 *      `transferFrom` are NOT implemented. Stated plainly rather than glossed
 *      over:
 *
 *        - This contract is NOT fully ERC-20 compliant. A DEX router, or any
 *          contract that pulls tokens via `transferFrom`, cannot use it.
 *        - It IS sufficient for a wallet. MetaMask's "Import token" flow needs
 *          only `balanceOf`, `decimals` and `symbol`, all of which are present.
 *
 * @dev ================= TRUST MODEL =================
 *
 *      There is no owner, no admin, no pause switch, and no mint function
 *      after construction. The entire supply is created once in the
 *      constructor and assigned to the deployer. From that moment, the only
 *      way any balance changes is its holder calling `transfer`.
 *
 *      Nobody — the deployer included — can move tokens they do not hold,
 *      freeze an account, or inflate the supply. Those powers are absent from
 *      the bytecode, which is a materially stronger guarantee than a promise
 *      not to exercise them.
 */
contract IotaToken {
    // =====================================================================
    // Errors
    //
    // Custom errors are ~50 gas cheaper than equivalent revert strings and are
    // ABI-decodable by clients. Constructor-only failures use them exclusively;
    // `transfer` additionally keeps human-readable require strings, because a
    // wallet can surface "Insufficient funds" to a user but can do nothing
    // useful with an opaque 4-byte selector.
    // =====================================================================

    /// @notice Thrown when the token name is empty.
    error EmptyName();

    /// @notice Thrown when the token symbol is empty.
    error EmptySymbol();

    /// @notice Thrown when the requested initial supply is zero.
    error ZeroInitialSupply();

    // =====================================================================
    // Token metadata
    // =====================================================================

    /// @notice Human-readable token name, e.g. "Iota Token".
    string public name;

    /// @notice Short ticker symbol, e.g. "IOTA".
    string public symbol;

    /**
     * @notice Number of decimal places used for *display*.
     *
     * @dev 18 is the ERC-20 convention, inherited from wei (1 ether == 10**18 wei).
     *
     *      CRITICAL: `decimals` changes nothing on-chain. Every balance and
     *      every `amount` in this contract is a plain unsigned integer — the
     *      EVM has no fractional type. A balance of 1500000000000000000 is
     *      *rendered* as "1.5 IOTA" by a client that knows decimals == 18; the
     *      contract itself only ever sees 1500000000000000000.
     *
     *      This split is the entire basis of the precision-loss defence
     *      documented in the README. All arithmetic happens in exact integers,
     *      and the divide-by-10**18 is a presentation concern performed once,
     *      at the very edge, on a string.
     *
     *      `constant` rather than a storage variable: reads are inlined by the
     *      compiler at ~3 gas instead of ~2100 for a cold SLOAD.
     */
    uint8 public constant decimals = 18;

    /// @notice Total tokens in existence. Fixed at construction — no mint, no burn.
    uint256 public totalSupply;

    // =====================================================================
    // Ledger
    // =====================================================================

    /**
     * @notice The account ledger: address -> raw integer balance.
     *
     * @dev ENCAPSULATION. `private`, not `public`, and that is deliberate. A
     *      `public` mapping would auto-generate a getter with a signature
     *      identical to `balanceOf`, giving two public names for one piece of
     *      state. Keeping storage private and exposing exactly one accessor
     *      means the ERC-20 surface is the *only* read path, so it can never
     *      drift from the internal representation.
     *
     *      Note precisely what `private` does and does not mean: it restricts
     *      access from other *contracts*, not from observers. The mapping's
     *      contents are readable by anyone via `eth_getStorageAt`. Solidity
     *      visibility is an API boundary, never a confidentiality mechanism.
     *      There are no secrets on a public chain.
     *
     *      Unset keys read as 0, so every address that has never held this
     *      token already has a well-defined balance of zero — no
     *      initialisation step, and no "account not found" case to handle.
     */
    mapping(address => uint256) private balances;

    // =====================================================================
    // Events
    // =====================================================================

    /**
     * @notice Emitted on every successful transfer, including the initial mint
     *         and zero-value transfers.
     *
     * @param from  Sender. `address(0)` denotes a mint.
     * @param to    Recipient.
     * @param value Amount moved, in base units.
     *
     * @dev The signature is mandated verbatim by ERC-20.
     *
     *      `from` and `to` are `indexed` so clients can filter server-side.
     *      This is what lets the frontend ask an RPC node for "every transfer
     *      touching my address" instead of downloading and scanning every log
     *      the contract ever emitted.
     *
     *      `value` is intentionally NOT indexed. Indexed parameters are stored
     *      as 32-byte topics for filtering; non-indexed ones live in the
     *      cheaper data section. Nobody filters logs by exact amount, so paying
     *      topic prices for it would be waste.
     */
    event Transfer(address indexed from, address indexed to, uint256 value);

    // =====================================================================
    // Construction
    // =====================================================================

    /**
     * @notice Deploys the token and mints the entire supply to the deployer.
     *
     * @param name_                Display name. Must be non-empty.
     * @param symbol_              Ticker symbol. Must be non-empty.
     * @param initialSupplyWhole_  Supply in WHOLE tokens, scaled by
     *                             10**decimals here. Passing 1_000_000 yields a
     *                             raw supply of 1_000_000 * 10**18.
     *
     * @dev INPUT    constructor arguments, plus the deploying `msg.sender`.
     *      PROCESS  validate -> scale -> assign the whole supply to the deployer.
     *      OUTPUT   contract state, plus a mint `Transfer` event.
     *
     *      The scaling multiplication is checked arithmetic like everything
     *      else under 0.8.x, so an absurd `initialSupplyWhole_` reverts on
     *      overflow rather than wrapping to a small number and silently
     *      minting garbage.
     *
     *      The mint emits `Transfer` from the zero address. That is the ERC-20
     *      convention for supply creation and it is not cosmetic: indexers and
     *      block explorers reconstruct balances purely by replaying Transfer
     *      logs. Omitting this event would make every holder's balance appear
     *      to come from nowhere, and the reconstructed ledger would never
     *      reconcile with on-chain state.
     */
    constructor(string memory name_, string memory symbol_, uint256 initialSupplyWhole_) {
        // --- Checks ---
        if (bytes(name_).length == 0) revert EmptyName();
        if (bytes(symbol_).length == 0) revert EmptySymbol();
        if (initialSupplyWhole_ == 0) revert ZeroInitialSupply();

        // --- Effects ---
        name = name_;
        symbol = symbol_;

        uint256 supply = initialSupplyWhole_ * (10 ** uint256(decimals));
        totalSupply = supply;
        balances[msg.sender] = supply;

        // --- Output ---
        emit Transfer(address(0), msg.sender, supply);
    }

    // =====================================================================
    // Reads
    //
    // `view` functions cost zero gas when called over `eth_call`: they execute
    // on a single node and never enter a block.
    // =====================================================================

    /**
     * @notice Returns the raw integer balance of `owner`.
     *
     * @param owner Account to query. Any address is valid, including one that
     *              has never been touched (returns 0) and the zero address.
     *
     * @return The exact balance in base units, unscaled and unrounded.
     *
     * @dev INPUT    `owner`.
     *      PROCESS  a single mapping lookup.
     *      OUTPUT   the raw `uint256`.
     *
     *      `view` is enforced by the compiler: this function cannot write
     *      storage, cannot emit an event, and cannot call a non-view function.
     *      "Gasless getter that does not mutate state" is therefore a
     *      compile-time guarantee, not a convention the author must remember
     *      to honour.
     *
     *      The return value is deliberately RAW. No division by 10**decimals
     *      happens here, because integer division truncates: a contract-side
     *      "friendly" conversion would report a 0.9-token balance as 0 and
     *      permanently discard the remainder. Scaling belongs at the display
     *      edge, where it can be performed losslessly on a decimal string.
     */
    function balanceOf(address owner) public view returns (uint256) {
        return balances[owner];
    }

    // =====================================================================
    // Writes
    // =====================================================================

    /**
     * @notice Moves `amount` base units from the caller to `to`.
     *
     * @param to     Recipient. Must not be the zero address.
     * @param amount Quantity in BASE UNITS, not whole tokens.
     *
     * @return success Always `true` — see "Return value" below.
     *
     * @dev INPUT    `to`, `amount`, and the implicit `msg.sender`.
     *      PROCESS  authorise -> validate recipient -> debit -> credit.
     *      OUTPUT   `Transfer` event and the boolean return.
     *
     * @dev AUTHENTICATION
     *      The requirement is to "verify msg.sender is the sender". Worth being
     *      precise: there is nothing to verify. `msg.sender` is written by the
     *      EVM itself when the call frame is created, derived from a
     *      transaction whose ECDSA signature was already validated at the
     *      protocol level before execution began. It cannot be forged,
     *      spoofed, or overridden by the caller.
     *
     *      Authentication is therefore INHERITED, not implemented. A guard such
     *      as `require(msg.sender != address(0))` would be theatre: it can
     *      never fail, and it would cost gas on every single transfer.
     *
     *      What the contract must supply is AUTHORISATION — given an
     *      authenticated identity, may it do this? That is the balance check.
     *
     * @dev THREAT 1 — OVERDRAFT
     *      The `require` below is the whole defence: an account can never send
     *      value it does not hold. Note it is `>=` and not `>`, so draining an
     *      account to exactly zero is legal. An off-by-one here would strand
     *      every holder's final token forever.
     *
     * @dev THREAT 2 — UNDERFLOW
     *      Since Solidity 0.8.0, every arithmetic operation carries an implicit
     *      overflow/underflow check and reverts with `Panic(0x11)` on wrap.
     *      `balances[msg.sender] -= amount` therefore CANNOT produce a huge
     *      number by wrapping past zero — the class of bug that, pre-0.8,
     *      turned a one-unit overdraft into an attacker minting ~2**256 tokens
     *      from nothing. SafeMath is redundant and is deliberately not used.
     *
     *      That makes the explicit `require` unnecessary for SAFETY — the
     *      subtraction would revert regardless. It is kept for two reasons.
     *      First, error quality: a wallet can surface "Insufficient funds" but
     *      can only show a user a bare `Panic(0x11)`. Second, defence in depth:
     *      the guard states the invariant at the top of the function, where it
     *      survives refactoring, rather than depending on a compiler behaviour
     *      that a future `unchecked` block could switch off.
     *
     * @dev THREAT 3 — ZERO ADDRESS
     *      Sending to `address(0)` is a burn with no burn accounting: the
     *      tokens leave the sender, land at an address whose private key nobody
     *      holds, and `totalSupply` still counts them. Supply and the sum of
     *      balances silently diverge. This is a RECIPIENT check only —
     *      `balanceOf(address(0))` remains callable, since reading a
     *      guaranteed-zero balance harms nothing.
     *
     * @dev ZERO-VALUE TRANSFERS
     *      `amount == 0` is explicitly permitted, changes no balance, and still
     *      emits the event. This is required by ERC-20 ("Transfers of 0 values
     *      MUST be treated as normal transfers and fire the Transfer event"),
     *      and it matters in practice: a contract looping over recipients to
     *      pay dividends would revert mid-batch on any zero-share holder if
     *      zero-transfers threw. Rejecting them looks like tidy validation and
     *      is in fact a compatibility bug.
     *
     * @dev SELF-TRANSFER
     *      `to == msg.sender` is safe. The debit and the credit target the same
     *      storage slot and net to zero, because the write-back of the debit
     *      completes before the credit reads the slot. The balance is unchanged
     *      and the event still fires — correct, if pointless.
     *
     * @dev RETURN VALUE
     *      ERC-20 specifies a `bool`, so one is returned for compatibility, but
     *      it is always `true`: every failure path above reverts. This is the
     *      right design. A function returning `false` on failure would let a
     *      caller that ignores the return value — which is most of them —
     *      proceed as though the transfer had succeeded. Reverting makes
     *      failure impossible to overlook, because it unwinds the caller too.
     */
    function transfer(address to, uint256 amount) public returns (bool success) {
        // --- Checks ---
        require(to != address(0), "Transfer to the zero address");
        require(balances[msg.sender] >= amount, "Insufficient funds");

        // --- Effects ---
        // Debit before credit. This function makes no external calls, so there
        // is no re-entrancy to exploit today; the ordering is kept because it
        // is the habit that must hold the day this contract grows a hook, a
        // callback, or an ERC-777-style receiver notification.
        //
        // Neither operation can overflow. The subtraction is guarded by the
        // require above, and the addition would require the sum of all balances
        // to exceed 2**256-1, which `totalSupply` is fixed well below at
        // construction. The 0.8.x checked arithmetic backstops both regardless.
        balances[msg.sender] -= amount;
        balances[to] += amount;

        // --- Output ---
        emit Transfer(msg.sender, to, amount);

        return true;
    }
}
