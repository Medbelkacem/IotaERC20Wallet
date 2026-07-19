# IotaERC20Wallet

A production-quality ERC-20 token wallet: a hand-written Solidity token, a
TypeScript Hardhat toolchain, and a React + ethers.js v6 frontend that performs
on-chain value transfers with exact 256-bit arithmetic.

The project is organised around an **Input → Process → Output (IPO)** split, and
is written to demonstrate three specific defences: **overdraft**, **underflow**,
and **precision loss**.

---

## Table of contents

- [Project overview](#project-overview)
- [Architecture](#architecture)
- [Folder structure](#folder-structure)
- [Installation](#installation)
- [Deploy the contract](#deploy-the-contract)
- [Run the frontend](#run-the-frontend)
- [MetaMask setup](#metamask-setup)
- [Usage](#usage)
- [Screenshots](#screenshots)
- [Testing](#testing)
- [Security features](#security-features)
- [IPO architecture](#ipo-architecture)
- [Limitations](#limitations)
- [Future improvements](#future-improvements)

---

## Project overview

`IotaToken` is a minimal ERC-20 token exposing an encapsulated balance ledger, a
gasless `balanceOf` getter, and a `transfer` that moves value and emits the
mandatory `Transfer` event. The wallet frontend connects through MetaMask, reads
balances, submits transfers, and updates itself from on-chain events.

| | |
|---|---|
| **Contract** | Solidity 0.8.24, no external dependencies |
| **Toolchain** | Hardhat + TypeScript, Hardhat Ignition, TypeChain |
| **Tests** | 48 tests, **100 % statement / branch / function / line coverage** |
| **Frontend** | React 18, Vite 6, TypeScript, TailwindCSS 3, ethers v6 |
| **Lint** | ESLint 9 flat config — 0 errors, 0 warnings |

### Scope: what is deliberately missing

This is the **transfer half** of ERC-20. `approve`, `allowance` and
`transferFrom` are **not** implemented. Stated plainly rather than glossed over:

- The contract is **not fully ERC-20 compliant**. A DEX router, or any contract
  that pulls tokens via `transferFrom`, cannot use it.
- It **is** sufficient for a wallet. MetaMask's *Import token* flow needs only
  `balanceOf`, `decimals` and `symbol`, all of which are present.

The omission is scope, not oversight. Adding `approve` also means inheriting the
ERC-20 approval race condition, which deserves its own treatment rather than
being smuggled in.

### Why OpenZeppelin is not used

OpenZeppelin is the correct default for production tokens, so its absence is a
decision that needs justifying rather than assuming.

The specification for this contract requires a *minimal* token with a
hand-written `transfer`, a `private balances` ledger, and no delegated spending.
Inheriting OpenZeppelin's `ERC20` would contradict that on three counts: it
brings `approve` / `allowance` / `transferFrom` along with their approval race
condition; it routes all movement through `_update`, so the hand-written
transfer logic this project exists to demonstrate would never execute; and it
would add a dependency whose code is not exercised. Shipping an unused
dependency is not "production ready" — it is surface area with no purpose.

Its other common primitives were each considered and are genuinely inapplicable:

| Primitive | Why not |
|---|---|
| `Ownable` | There is no privileged role to protect. |
| `ReentrancyGuard` | The contract makes no external calls — no re-entrant path exists. |
| `Pausable` | A pause switch is a centralisation vector the trust model rejects. |

### Trust model

There is no owner, no admin, no pause switch, and no mint after construction.
The entire supply is created once in the constructor and assigned to the
deployer. From that moment, the only way any balance changes is its holder
calling `transfer`.

Nobody — the deployer included — can move tokens they do not hold, freeze an
account, or inflate the supply. Those powers are absent from the bytecode, which
is a materially stronger guarantee than a promise not to exercise them.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  FRONTEND (React + TypeScript + ethers v6)                   │
│                                                              │
│  components/   presentation only — no chain access           │
│       ↑                                                      │
│  hooks/        useWallet · useToken · useTransfer · useToast  │
│       ↑                                                      │
│  services/     ethereum.ts (provider) · tokenService.ts       │
│       ↑                                                      │
│  utils/        validation · format · errors                   │
└───────────────────────────┬──────────────────────────────────┘
                            │ ethers v6 · EIP-1193
┌───────────────────────────▼──────────────────────────────────┐
│  MetaMask — holds keys, signs transactions                    │
└───────────────────────────┬──────────────────────────────────┘
                            │ JSON-RPC
┌───────────────────────────▼──────────────────────────────────┐
│  IotaToken.sol — balances ledger · balanceOf · transfer        │
└──────────────────────────────────────────────────────────────┘
```

Each layer depends only on the one beneath it. Components never import
`ethers`; the service layer never imports React. That separation is what lets
the validation rules be stated once and enforced everywhere.

---

## Folder structure

```
IotaERC20Wallet/
├── contracts/
│   └── IotaToken.sol              the ERC-20 core
├── ignition/
│   └── modules/IotaToken.ts       Ignition deployment module
├── scripts/
│   └── deploy.ts                  imperative deploy + frontend wiring
├── test/
│   └── IotaToken.test.ts          48 tests, 100 % coverage
├── frontend/
│   ├── src/
│   │   ├── components/            Header, WalletStatus, BalanceCard,
│   │   │   │                      TransferCard, TransactionHistory,
│   │   │   │                      Footer, ToastProvider, ToastViewport
│   │   │   └── ui/                Card, Button, Input, Skeleton
│   │   ├── hooks/                 useWallet, useToken, useTransfer,
│   │   │                          useToast, toastContext
│   │   ├── services/              ethereum.ts, tokenService.ts
│   │   ├── utils/                 validation.ts, format.ts, errors.ts
│   │   ├── contracts/             iotaTokenAbi.ts, IotaTokenContract.ts
│   │   ├── types/index.ts         shared types (all chain values = bigint)
│   │   ├── config.ts              env validation
│   │   ├── App.tsx                the dashboard
│   │   └── main.tsx               entry point
│   ├── tailwind.config.js
│   ├── vite.config.ts
│   ├── eslint.config.js
│   └── package.json
├── hardhat.config.ts
├── package.json
├── .env.example
└── README.md
```

---

## Installation

Requires **Node.js 18+**. No API keys are needed for local development.

```bash
# 1. Contract toolchain
npm install

# 2. Frontend
npm run frontend:install

# 3. (Optional) environment — every command below works without it
cp .env.example .env
```

Verify the install:

```bash
npm test          # 48 passing
npm run coverage  # 100 % across all four metrics
```

---

## Deploy the contract

### Local (recommended for development)

```bash
# Terminal 1 — persistent local chain
npm run node

# Terminal 2 — deploy
npm run deploy:local
```

The deploy script reads the contract's state back to confirm the deployment
landed, then generates two files that wire the frontend to it:

| File | Contents | Committed? |
|---|---|---|
| `frontend/.env.local` | contract address, chain id, network name | No — environment state |
| `frontend/src/contracts/iotaTokenAbi.ts` | ABI, from the compiled artifact | Yes — so a fresh clone builds |

Generating these rather than pasting an address by hand is what stops the
frontend from silently pointing at a dead chain from a previous session.

### Local via Hardhat Ignition

```bash
npm run ignition:local
```

Ignition journals every step to `ignition/deployments/`, so a partially-failed
deployment resumes rather than redeploying contracts that already exist. That
matters on a live network where a dropped transaction is routine. Note that
Ignition does **not** write `frontend/.env.local` — use `npm run deploy:local`
for the frontend workflow, or copy the printed address in manually.

### Sepolia testnet

Set `SEPOLIA_RPC_URL` and `PRIVATE_KEY` in `.env`, then:

```bash
npm run deploy:sepolia      # or: npm run ignition:sepolia
```

> **Security.** A private key is a bearer credential — anyone holding it controls
> the funds, irreversibly. Use a throwaway account holding only testnet value.
> Never a key that controls anything on mainnet. `.env` is gitignored.

---

## Run the frontend

```bash
npm run frontend:dev      # http://localhost:5173
```

Other commands:

```bash
npm run frontend:build    # type-check + production bundle
npm run frontend:lint     # ESLint
```

If the contract has not been deployed yet, the app renders a **Configuration
required** card naming the exact commands to run — rather than failing at the
first contract call with an opaque decoding error.

---

## MetaMask setup

1. Install [MetaMask](https://metamask.io/download/).
2. **Add the local network** — Settings → Networks → Add network manually:

   | Field | Value |
   |---|---|
   | Network name | Hardhat Local |
   | RPC URL | `http://127.0.0.1:8545` |
   | Chain ID | `31337` |
   | Currency symbol | ETH |

3. **Import a funded account.** `npm run node` prints twenty accounts with their
   private keys. Copy the first one and import it via Account → Import account.

   > These keys are publicly known and printed by every Hardhat installation.
   > They are safe on a local chain and catastrophic anywhere else.

4. **Connect** in the app, and optionally import the token into MetaMask itself
   using the contract address shown in the Wallet card.

If MetaMask is on the wrong chain, the app detects it and offers a one-click
switch rather than failing silently.

---

## Usage

1. **Connect MetaMask** — the header button. A previously-approved session is
   restored automatically on reload, without a popup.
2. **View your balance** — shown twice: a human-readable figure, and the exact
   `uint256` beneath it. That pairing is deliberate; see
   [precision loss](#3-precision-loss).
3. **Send tokens** — enter a recipient and amount. Validation runs on submit and
   on blur.
4. **Estimate the fee** (optional) — shows gas limit, gas price, and total fee.
   A successful estimate also proves the transfer would not revert.
5. **Confirm in MetaMask** — a toast tracks the transaction from signature
   through broadcast to confirmation.
6. **Watch it update** — balance and history refresh from the on-chain
   `Transfer` event, including for **incoming** transfers this page never
   initiated.

---

## Screenshots

> _Placeholder — add captures here._

| View | File |
|---|---|
| Dashboard, connected | `docs/screenshot-dashboard.png` |
| Transfer with gas estimate | `docs/screenshot-transfer.png` |
| Validation error state | `docs/screenshot-validation.png` |
| Transaction history | `docs/screenshot-history.png` |

---

## Testing

```bash
npm test              # 48 passing
npm run coverage      # coverage report
npm run test:gas      # with a gas report
```

Current coverage:

```
----------------|----------|----------|----------|----------|
File            |  % Stmts | % Branch |  % Funcs |  % Lines |
----------------|----------|----------|----------|----------|
 contracts/     |      100 |      100 |      100 |      100 |
  IotaToken.sol |      100 |      100 |      100 |      100 |
----------------|----------|----------|----------|----------|
```

The suite is organised by threat rather than by function:

| Group | Tests | Covers |
|---|---|---|
| Deployment | 11 | metadata, supply scaling, mint event, constructor guards, overflow boundary |
| `balanceOf` | 5 | untouched accounts, zero address, non-mutation |
| Transfer success | 6 | balance movement, events, return value, supply conservation |
| Overdraft | 5 | zero balance, off-by-one, post-spend, state rollback, no event |
| Underflow / overflow | 4 | no wrap, uint256-max amounts, supply invariant |
| Zero address | 4 | rejection, check ordering, supply integrity |
| Edge cases | 8 | exact drain, zero-value, one base unit, self-transfer, event values |
| Precision | 5 | exactness beyond `MAX_SAFE_INTEGER`, dust, round-trips |

Three tests are deliberate **negative controls** — they assert that the naive
approach really is broken, so the guards are demonstrated to be necessary rather
than merely asserted:

- *demonstrates the loss that a `Number` round-trip would have caused*
- *distinguishes two amounts that collapse to the same double*
- *reverts rather than wrapping when the scaled supply overflows*

---

## Security features

### 1. Overdraft

**The attack.** Send more than you hold, and either mint value from nothing or
push another account's balance below zero.

**The defence.**

```solidity
require(balances[msg.sender] >= amount, "Insufficient funds");
```

Two details carry weight:

- **`>=`, not `>`.** Draining an account to exactly zero must be legal. An
  off-by-one here would strand every holder's final token forever.
- **Checked before any state is written.** A revert unwinds the whole call
  frame, so there is no partial application — no debit without the credit.

**Defence in depth, not instead of.** `validateAmount` runs the same comparison
client-side, and `estimateGas` simulates the call before MetaMask opens. Neither
is a security control — an attacker skips the page entirely. The contract check
is the only authoritative one; the frontend checks exist so an *honest* user
gets an instant, readable answer instead of paying gas for a doomed
transaction.

### 2. Underflow

**The attack.** Before Solidity 0.8, unsigned subtraction wrapped silently:

```
uint256 balance = 0;
balance -= 1;     // pre-0.8: 2**256 - 1
                  // An attacker mints the entire address space from an
                  // empty account.
```

**The defence.** Solidity ≥0.8.0 inserts an overflow/underflow check on every
arithmetic operation and reverts with `Panic(0x11)` on wrap.
`balances[msg.sender] -= amount` therefore cannot produce a huge number.
**SafeMath is redundant and is deliberately not used.**

This makes the `require` above technically unnecessary *for safety* — the
subtraction would revert anyway. It is kept for two reasons:

1. **Error quality.** A wallet can surface `"Insufficient funds"`. It can only
   show a user a bare `Panic(0x11)`.
2. **Defence in depth.** The guard states the invariant at the top of the
   function, where it survives refactoring, rather than depending on a compiler
   behaviour a future `unchecked` block could switch off.

### 3. Overflow

The same 0.8.x checked arithmetic covers addition. `balances[to] += amount`
cannot overflow in practice — it would require the sum of all balances to exceed
`2**256-1`, and `totalSupply` is fixed far below that at construction — but the
check backstops it regardless.

The constructor's `initialSupplyWhole_ * 10**decimals` is checked the same way,
so an absurd supply reverts instead of wrapping. The test suite pins the exact
boundary: `floor((2**256-1) / 10**18)` deploys, and one more than that reverts.

### 4. Precision loss

**The attack.** This one is not an attacker — it is the language.

A `uint256` holds up to 78 decimal digits. A JavaScript `Number` is an IEEE-754
double with a 53-bit mantissa, exact for integers only up to
`Number.MAX_SAFE_INTEGER` = 9007199254740991 (~15.9 digits). **One token at 18
decimals is 10¹⁸ — already about 111× past that ceiling.**

So `Number(rawBalance)` does not throw, does not warn, and does not round
predictably. It silently returns a nearby value:

```js
const raw = 1234567890123456789n;   // exact, from the chain

Number(raw)                          // prints   1234567890123456800
BigInt(Number(raw))                  // actually 1234567890123456768
                                     //          ← 21 units LOW
```

Note that the printed form lies too. `1234567890123456800` is merely the
shortest string that round-trips to the same double; the value actually stored
is `1234567890123456768`. The corruption is invisible in the arithmetic *and* in
the output.

Concretely, this is a balance check that passes when it must not:

```js
const balance = parseUnits("100", 18);                    // 100000000000000000000n
const amount  = parseUnits("100.000000000000000001", 18); // 100000000000000000001n

amount > balance                       // true  — correct, rejected
Number(amount) > Number(balance)       // FALSE — both doubles are identical
```

The `Number` path accepts an overdraft. The contract then reverts, and the user
has paid gas for a transaction the wallet told them was fine.

**The defence, in four layers.**

1. **Types.** Every chain value in `src/types/index.ts` is typed `bigint`.
   Assigning one to a `number` is a compile error, not a runtime corruption.
2. **A typed contract handle.** `src/contracts/IotaTokenContract.ts` declares
   `balanceOf` as returning `Promise<bigint>`, replacing ethers' `any`-typed
   index signature. The type checker now enforces the rule.
3. **A lint rule.** `eslint.config.js` bans `Number()`, `parseInt` and
   `parseFloat` outright via `no-restricted-syntax` and `no-restricted-globals`.
   The three places where a provably-bounded value must become a number — chain
   id and `decimals` (a uint8) — carry an explicit `eslint-disable-next-line`
   with a written justification. There are no others.
4. **A single conversion point.** `src/utils/format.ts` is the only module that
   turns a raw value into display text, and the conversion is one-way. Nothing
   there feeds back into a calculation.

Scaling happens **exactly once, at the display edge**:

```
UserReadable = InternalInteger / 10^decimals
```

implemented as `ethers.formatUnits(raw, decimals)`, which shifts the decimal
point by string manipulation and never touches floating point. Its inverse,
`ethers.parseUnits`, converts user input back the same way.

The contract holds up its end by returning **raw** values from `balanceOf`. A
contract-side "friendly" division would truncate: a 0.9-token balance would be
reported as `0` and the remainder permanently discarded.

The UI shows both renderings side by side — the human figure and the exact
base-unit integer — so the distinction is visible rather than taken on trust.

### 5. Address validation

Three checks, in increasing strictness (`src/utils/validation.ts`):

| Check | Catches |
|---|---|
| `/^0x[a-fA-F0-9]{40}$/` | truncated pastes, missing `0x`, non-hex characters |
| explicit zero-address rule | `address(0)`, which passes both other checks |
| `ethers.getAddress` (EIP-55) | a single mistyped character |

EIP-55 encodes a checksum in the **case** of the hex letters, so `getAddress`
detects a typo the shape regex cannot possibly see. One caveat worth
understanding: an all-lowercase address carries no checksum information, so it
can only be normalised, not validated. Checksum protection exists for mixed-case
input — which is what every block explorer and wallet produces.

The zero address needs its own rule because it is structurally valid and
correctly checksummed. Sending there is a burn with no burn accounting: the
tokens leave the sender, `totalSupply` still counts them, and supply diverges
from the sum of balances. The contract rejects it too.

### 6. Amount validation

Validated against `/^(?:\d+(?:\.\d*)?|\.\d+)$/` **before** `parseUnits`, and
that order is deliberate:

```js
ethers.parseUnits("-5", 18)   // -5000000000000000000n — no error thrown
```

`parseUnits` accepts a leading minus. Relying on it to reject negatives would
let a negative amount reach the balance comparison, where `-5n <= balance`
holds, and only the contract's arithmetic would stop it — after the user had
been asked to sign. **The regex is what actually enforces non-negativity.** A
redundant `raw < 0n` guard follows anyway, so the invariant does not silently
depend on a regex someone may later relax.

The regex also rejects scientific notation, hex, a leading `+`, and internal
whitespace. Excess decimal places are caught by `parseUnits` itself, which
throws rather than truncating — silently dropping digits would be precision loss
wearing a different hat.

**Zero is accepted.** ERC-20 requires zero-value transfers to succeed and emit
the event. Rejecting them looks like tidy validation and is actually a
compatibility bug: a contract looping over recipients to pay dividends would
revert mid-batch on any zero-share holder.

### 7. Encapsulation

`balances` is `private`, not `public`. A `public` mapping would auto-generate a
getter with a signature identical to `balanceOf`, giving two public names for
one piece of state; keeping storage private means the ERC-20 surface is the only
read path, so it cannot drift from the internal representation.

Note precisely what `private` does and does not mean: it restricts access from
other *contracts*, not from observers. The mapping is readable by anyone via
`eth_getStorageAt`. Solidity visibility is an API boundary, never a
confidentiality mechanism. **There are no secrets on a public chain.**

---

## IPO architecture

Every module documents its own Input → Process → Output. Two worked examples:

### `transfer` (contract)

```
INPUT     to, amount, and the implicit msg.sender
   ↓
PROCESS   authorise (balance check) → validate recipient → debit → credit
   ↓
OUTPUT    Transfer event + bool return
```

**On authentication.** The brief asks `transfer` to verify `msg.sender` is the
sender. Worth being precise: **there is nothing to verify.** `msg.sender` is
written by the EVM when the call frame is created, derived from a transaction
whose ECDSA signature was already validated at the protocol level. It cannot be
forged or overridden by the caller.

Authentication is *inherited*, not implemented. A guard like
`require(msg.sender != address(0))` would be theatre — it can never fail, and it
would cost gas on every transfer. What the contract must supply is
**authorisation**: the balance check.

### Transfer flow (frontend, `useTransfer.ts`)

```
INPUT     recipient string, amount string
   ↓
VALIDATE  regex → zero address → EIP-55 checksum
          shape → parseUnits → non-negative → within balance
   ↓
CONVERT   decimal string → bigint base units
   ↓
SIGN      MetaMask prompt
   ↓
BROADCAST transaction hash surfaced immediately
   ↓
CONFIRM   await inclusion; check receipt status and replacement
   ↓
OUTPUT    toast notification; balance and history refresh from the
          on-chain Transfer event
```

**The balance is never updated optimistically.** A pending transaction can be
dropped, replaced, or reverted, so showing a decremented balance before
confirmation would show a state that may never exist. After confirmation the app
re-reads `balanceOf` rather than computing `balance - amount` locally — that
subtraction assumes nothing else touched the account, which is false the moment a
second transaction lands in the same block.

### Event subscription — two things that surprise people

- **Argument shape.** Given a filter *object*, ethers v6 calls the listener with
  a single `ContractEventPayload` — *not* the decoded arguments spread out.
  Writing `(from, to, value) => …` against a filtered subscription binds `from`
  to the payload and leaves the rest `undefined`, silently. This app's listener
  takes no parameters and re-reads state, which sidesteps the issue and is more
  robust anyway.
- **Latency.** Over an injected wallet provider this is **polling**, roughly
  every 4 seconds — not a push subscription. Incoming transfers appear within a
  few seconds. The sender never waits on it, because the send path refreshes
  directly once its own transaction is mined.

History needs **two queries** — one for outgoing, one for incoming — because
`from` and `to` are indexed as separate topics and topic positions are AND-ed,
so a single filter cannot express "from me OR to me". Self-transfers and the
mint match both and are de-duplicated on `(txHash, logIndex)`.

---

## Limitations

- **Not fully ERC-20 compliant** — no `approve` / `transferFrom`, as described
  under [Scope](#scope-what-is-deliberately-missing).
- **Fixed supply, no burn.** The only supply event is the constructor mint.
- **History look-back is bounded** to 5,000 blocks and 50 entries, because
  public RPCs cap `eth_getLogs` ranges. Older transfers are not shown. A
  production wallet uses an indexer rather than raw log queries.
- **`decimals` is `constant`.** Fine at 18, but a token needing different
  precision requires a source change, not a constructor argument.
- **Event delivery is polled**, not pushed — see above.
- **`disconnect` clears local state only.** EIP-1193 has no disconnect method, so
  a site cannot revoke its own permission; the user must do that from within
  MetaMask.
- **No frontend unit tests.** The contract has 100 % coverage and the service
  layer was verified end-to-end against a live chain, but the React components
  and hooks have no automated tests. See below.

## Future improvements

- **Frontend test suite** — Vitest + React Testing Library over the validation
  utilities and hooks; the validators in particular are pure functions with an
  obvious test surface.
- **`approve` / `transferFrom`**, with `increaseAllowance` / `decreaseAllowance`
  to sidestep the approval race condition.
- **EIP-2612 `permit`** — gasless approvals via signed messages.
- **Indexer-backed history** (The Graph, or a small server) to replace the
  bounded `eth_getLogs` scan.
- **WalletConnect** alongside the injected provider, for mobile wallets.
- **Multi-token support** — the service layer is already parameterised by
  address and decimals; only the config is single-token.
- **Batch transfers** — one transaction, many recipients.
- **A formal audit and fuzz/invariant testing** (Echidna or Foundry) to
  complement the unit tests, asserting the supply invariant across arbitrary
  call sequences.

---

## Licence

MIT.
