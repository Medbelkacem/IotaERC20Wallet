import {
  formatEther,
  formatUnits,
  ZeroAddress,
  type BrowserProvider,
  type ContractTransactionResponse,
  type EventLog,
  type JsonRpcSigner,
  type Log,
} from "ethers";
import { getReadContract, getWriteContract } from "@/contracts/IotaTokenContract";
import { HISTORY_LOOKBACK_BLOCKS, HISTORY_MAX_ENTRIES } from "@/config";
import type {
  GasEstimate,
  TokenBalance,
  TokenMetadata,
  TransferDirection,
  TransferRecord,
} from "@/types";

/**
 * IotaToken contract service.
 *
 * IPO
 *   INPUT    a provider (reads) or a signer (writes), plus call arguments
 *            already validated by the utils layer.
 *   PROCESS  encode the call, dispatch it, decode the result.
 *   OUTPUT   typed domain objects — never raw ethers structures — so the UI
 *            never has to know how ethers shapes a log.
 *
 * PRECISION CONTRACT
 * ------------------
 * Every value crossing this boundary in either direction is a `bigint`. There
 * is no `Number()` and no `parseFloat` anywhere in this file. Formatted strings
 * are produced alongside raw values purely for display, and are never read
 * back, compared, or fed into arithmetic.
 */

/**
 * Reads the token's immutable metadata.
 *
 * Fetched concurrently: four independent `eth_call`s have no ordering
 * relationship, and issuing them in series would cost four round trips for no
 * reason.
 *
 * @param provider - Connected provider.
 * @returns Name, symbol, decimals and total supply.
 */
export async function fetchTokenMetadata(provider: BrowserProvider): Promise<TokenMetadata> {
  const contract = getReadContract(provider);

  const [name, symbol, decimals, totalSupply] = await Promise.all([
    contract.name(),
    contract.symbol(),
    contract.decimals(),
    contract.totalSupply(),
  ]);

  return {
    name,
    symbol,
    // `decimals` is a uint8 — 0 to 255 — so this narrowing is exact. It is the
    // only bigint-to-number conversion in the service layer, and it is safe
    // precisely because the type bounds it.
    // eslint-disable-next-line no-restricted-syntax -- uint8 is bounded at 255; conversion is exact
    decimals: Number(decimals),
    totalSupply,
  };
}

/**
 * Reads an account's token balance.
 *
 * `balanceOf` is a `view` function, so this is a free `eth_call`: it executes
 * on a single node and never enters a block. There is therefore no reason to
 * cache aggressively or to guess at a balance locally — re-reading is cheap
 * and always correct.
 *
 * @param provider - Connected provider.
 * @param address - Account to query.
 * @param decimals - Token decimals, for the formatted representation.
 * @returns The balance in both raw and formatted form.
 */
export async function fetchBalance(
  provider: BrowserProvider,
  address: string,
  decimals: number,
): Promise<TokenBalance> {
  const contract = getReadContract(provider);
  const raw = await contract.balanceOf(address);

  return { raw, formatted: formatUnits(raw, decimals) };
}

/**
 * Estimates the gas cost of a transfer, without signing or broadcasting.
 *
 * Two things come out of this call:
 *
 *  1. A cost estimate — `gasLimit * feePerGas`, computed entirely in bigint
 *     because a wei-denominated product is far outside safe-integer range.
 *  2. A free correctness check. `estimateGas` simulates the call against
 *     current state, so a transfer that would revert fails HERE — before the
 *     wallet prompt appears — rather than by burning gas on a transaction that
 *     reverts on-chain.
 *
 * @param signer - Connected signer.
 * @param to - Validated, checksummed recipient.
 * @param amount - Amount in base units.
 * @returns The gas estimate.
 * @throws When the transfer would revert, or fee data is unavailable.
 */
export async function estimateTransferGas(
  signer: JsonRpcSigner,
  to: string,
  amount: bigint,
): Promise<GasEstimate> {
  const contract = getWriteContract(signer);

  const gasLimit = await contract.transfer.estimateGas(to, amount);

  const provider = signer.provider;
  const feeData = await provider.getFeeData();

  // EIP-1559 chains report maxFeePerGas; legacy chains only gasPrice.
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (gasPrice === null || gasPrice === undefined) {
    throw new Error("The network did not report a gas price.");
  }

  const totalFeeWei = gasLimit * gasPrice;

  return {
    gasLimit,
    gasPrice,
    totalFeeWei,
    totalFeeEth: formatEther(totalFeeWei),
  };
}

/**
 * Submits a transfer, prompting the wallet for a signature.
 *
 * Returns as soon as the transaction is broadcast — it does NOT wait for
 * confirmation. The caller decides how to present the pending state, then
 * awaits `tx.wait()` itself. Blocking here would hide the transaction hash
 * until the transaction was mined, and the hash is the one thing a user needs
 * while they are waiting.
 *
 * @param signer - Connected signer.
 * @param to - Validated, checksummed recipient.
 * @param amount - Amount in base units. Zero is permitted by ERC-20.
 * @returns The broadcast transaction response.
 */
export async function submitTransfer(
  signer: JsonRpcSigner,
  to: string,
  amount: bigint,
): Promise<ContractTransactionResponse> {
  const contract = getWriteContract(signer);
  return contract.transfer(to, amount);
}

/**
 * Classifies a transfer relative to the connected account.
 *
 * @param from - Sender address.
 * @param to - Recipient address.
 * @param account - The connected account.
 * @returns The direction, distinguishing mints and self-transfers.
 */
function classifyDirection(from: string, to: string, account: string): TransferDirection {
  const lowerAccount = account.toLowerCase();
  const isOutgoing = from.toLowerCase() === lowerAccount;
  const isIncoming = to.toLowerCase() === lowerAccount;

  if (from === ZeroAddress) return "mint";
  if (isOutgoing && isIncoming) return "self";
  return isOutgoing ? "out" : "in";
}

/** Type guard distinguishing a decoded `EventLog` from a bare `Log`. */
function isEventLog(log: Log | EventLog): log is EventLog {
  return "args" in log;
}

/**
 * Normalises a decoded `Transfer` log into a `TransferRecord`.
 *
 * @param log - A decoded event log.
 * @param account - The connected account, for direction classification.
 * @param decimals - Token decimals, for the formatted amount.
 * @param timestamp - Block timestamp, or null when not yet resolved.
 * @returns The normalised record.
 */
function toTransferRecord(
  log: EventLog,
  account: string,
  decimals: number,
  timestamp: number | null,
): TransferRecord {
  const from = log.args[0] as string;
  const to = log.args[1] as string;
  const value = log.args[2] as bigint;

  return {
    // Uniqueness needs both parts: one transaction can emit several Transfer
    // logs, so the hash alone would collide and React would reuse the wrong row.
    id: `${log.transactionHash}-${log.index}`,
    txHash: log.transactionHash,
    from,
    to,
    value,
    valueFormatted: formatUnits(value, decimals),
    blockNumber: log.blockNumber,
    timestamp,
    direction: classifyDirection(from, to, account),
    status: "confirmed",
  };
}

/**
 * Loads recent `Transfer` events involving an account, newest first.
 *
 * WHY TWO QUERIES: `from` and `to` are `indexed` in the event, so a node can
 * filter them server-side — this is what makes history practical without an
 * indexer. But topic positions are AND-ed together, so a single filter cannot
 * express "from me OR to me". Two queries are issued and merged.
 *
 * Self-transfers match both filters and are de-duplicated by log id.
 *
 * @param provider - Connected provider.
 * @param account - Account whose history to load.
 * @param decimals - Token decimals, for formatted amounts.
 * @returns Up to `HISTORY_MAX_ENTRIES` records, newest first.
 */
export async function fetchTransferHistory(
  provider: BrowserProvider,
  account: string,
  decimals: number,
): Promise<TransferRecord[]> {
  const contract = getReadContract(provider);

  const latestBlock = BigInt(await provider.getBlockNumber());
  const fromBlock =
    latestBlock > HISTORY_LOOKBACK_BLOCKS ? latestBlock - HISTORY_LOOKBACK_BLOCKS : 0n;

  const [sent, received] = await Promise.all([
    contract.queryFilter(contract.filters.Transfer(account, null), fromBlock, "latest"),
    contract.queryFilter(contract.filters.Transfer(null, account), fromBlock, "latest"),
  ]);

  const deduped = new Map<string, EventLog>();
  for (const log of [...sent, ...received]) {
    if (isEventLog(log)) {
      deduped.set(`${log.transactionHash}-${log.index}`, log);
    }
  }

  const ordered = [...deduped.values()]
    .sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index)
    .slice(0, HISTORY_MAX_ENTRIES);

  // Resolve block timestamps concurrently, and only for the blocks actually
  // being rendered. Several transfers commonly share a block, so the results
  // are cached by block number rather than fetched once per log.
  const uniqueBlocks = [...new Set(ordered.map((log) => log.blockNumber))];
  const timestamps = new Map<number, number | null>();

  await Promise.all(
    uniqueBlocks.map(async (blockNumber) => {
      try {
        const block = await provider.getBlock(blockNumber);
        timestamps.set(blockNumber, block?.timestamp ?? null);
      } catch {
        // A pruned or unavailable block should degrade the timestamp column,
        // not fail the entire history load.
        timestamps.set(blockNumber, null);
      }
    }),
  );

  return ordered.map((log) =>
    toTransferRecord(log, account, decimals, timestamps.get(log.blockNumber) ?? null),
  );
}

/**
 * Subscribes to live `Transfer` events involving an account.
 *
 * TWO THINGS THAT SURPRISE PEOPLE HERE:
 *
 *  1. ARGUMENT SHAPE. When `on()` is given a filter OBJECT (as below), ethers
 *     v6 invokes the listener with a SINGLE `ContractEventPayload`, not with
 *     the decoded arguments spread out. Writing `(from, to, value) => …`
 *     against a filtered subscription binds `from` to the payload and leaves
 *     `to` and `value` as `undefined` — it does not throw, it just quietly
 *     produces nothing. This callback therefore takes no parameters and the
 *     caller re-reads state, which is the more robust shape regardless: the
 *     chain, not the event payload, is the source of truth.
 *
 *  2. LATENCY. Over an injected wallet provider this is POLLING, not a push
 *     subscription — roughly a four-second default interval. Incoming
 *     transfers therefore appear within a few seconds rather than instantly.
 *     The sender never waits on it, because the transfer flow refreshes
 *     directly once its own transaction is mined.
 *
 * @param provider - Connected provider.
 * @param account - Account to watch.
 * @param onTransfer - Invoked on any transfer touching the account.
 * @returns A cleanup function that removes both subscriptions.
 */
export function subscribeToTransfers(
  provider: BrowserProvider,
  account: string,
  onTransfer: () => void,
): () => void {
  const contract = getReadContract(provider);

  const outgoing = contract.filters.Transfer(account, null);
  const incoming = contract.filters.Transfer(null, account);

  const handler = (): void => {
    onTransfer();
  };

  void contract.on(outgoing, handler);
  void contract.on(incoming, handler);

  return () => {
    // `off` returns a promise in ethers v6. Nothing awaits cleanup, so the
    // rejection is swallowed explicitly rather than surfacing as an unhandled
    // promise rejection during unmount.
    void contract.off(outgoing, handler).catch(() => undefined);
    void contract.off(incoming, handler).catch(() => undefined);
  };
}
