import {
  Contract,
  type BaseContract,
  type BaseContractMethod,
  type ContractTransactionResponse,
  type DeferredTopicFilter,
  type Provider,
  type Signer,
} from "ethers";
import { IOTA_TOKEN_ABI } from "@/contracts/iotaTokenAbi";
import { CONTRACT_ADDRESS } from "@/config";

/**
 * Typed handle for the IotaToken contract.
 *
 * IPO
 *   INPUT    a provider (reads) or signer (writes).
 *   PROCESS  bind the ABI to the configured address.
 *   OUTPUT   a contract object whose methods carry real types.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * ethers' `Contract` exposes methods through a string index signature, so
 * `contract.balanceOf(...)` is typed as `ContractMethod | undefined` and its
 * result as `any`. Under this project's `noUncheckedIndexedAccess` and the
 * `no-explicit-any` lint rule, that is both a compile error and a real loss:
 * an untyped `balanceOf` could return anything, and the single most important
 * invariant here is that it returns a `bigint`.
 *
 * Declaring the surface explicitly restores that. `balanceOf` is now known to
 * return `Promise<bigint>`, so assigning it to a `number` is a compile error
 * rather than a runtime corruption — the precision rule becomes something the
 * type checker enforces instead of something a reviewer has to notice.
 *
 * The shape is an INTERSECTION rather than an `interface … extends BaseContract`
 * because `BaseContract` declares `filters` with an index signature. An
 * interface would have to widen to stay assignable; an intersection narrows
 * cleanly, so `filters.Transfer` resolves to the specific typed factory.
 *
 * These declarations must match `contracts/IotaToken.sol`. They are checked
 * against it at runtime by ethers (a missing function throws on call) and in
 * CI by the contract test suite.
 */

/** An address accepted by the contract API. */
type AddressInput = string;

/**
 * `BaseContractMethod<Args, ReturnType, TransactionResponse>`.
 *
 * The third parameter is what a state-mutating call resolves to when sent as a
 * transaction; the second is what it returns under `staticCall`. For `transfer`
 * that distinction is real: the Solidity function returns `bool`, but sending
 * it yields a transaction response, and the boolean is only observable via a
 * static call.
 */
export type IotaTokenContract = BaseContract & {
  /** Token name, e.g. "Iota Token". */
  name: BaseContractMethod<[], string, string>;

  /** Ticker symbol, e.g. "IOTA". */
  symbol: BaseContractMethod<[], string, string>;

  /** Decimal places. uint8 on-chain, so the value is bounded at 255. */
  decimals: BaseContractMethod<[], bigint, bigint>;

  /** Total supply in base units. */
  totalSupply: BaseContractMethod<[], bigint, bigint>;

  /**
   * Raw balance of an account, in base units.
   *
   * Typed `Promise<bigint>` deliberately — this is the value the whole
   * precision argument rests on, and the type is what keeps it exact.
   */
  balanceOf: BaseContractMethod<[AddressInput], bigint, bigint>;

  /** Moves `amount` base units from the caller to `to`. */
  transfer: BaseContractMethod<
    [AddressInput, bigint],
    boolean,
    ContractTransactionResponse
  >;

  filters: {
    /**
     * Builds a `Transfer` event filter.
     *
     * Passing `null` for a position leaves it unconstrained. Because topic
     * positions are AND-ed, "from me OR to me" needs two separate filters.
     */
    Transfer: (
      from?: AddressInput | null,
      to?: AddressInput | null,
    ) => DeferredTopicFilter;
  };
};

/**
 * Creates a read-only contract handle.
 *
 * @param provider - A connected provider.
 * @returns The typed contract, bound for `eth_call` reads.
 */
export function getReadContract(provider: Provider): IotaTokenContract {
  // The cast is the single point where the ABI's dynamic shape becomes the
  // static type declared above. Confining it here means no other module has to
  // reason about ethers' index signatures.
  return new Contract(CONTRACT_ADDRESS, IOTA_TOKEN_ABI, provider) as unknown as IotaTokenContract;
}

/**
 * Creates a write-capable contract handle bound to a signer.
 *
 * @param signer - The connected signer.
 * @returns The typed contract, able to send transactions.
 */
export function getWriteContract(signer: Signer): IotaTokenContract {
  return new Contract(CONTRACT_ADDRESS, IOTA_TOKEN_ABI, signer) as unknown as IotaTokenContract;
}
