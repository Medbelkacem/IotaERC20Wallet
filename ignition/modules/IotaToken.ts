import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Hardhat Ignition deployment module for {@link IotaToken}.
 *
 * IPO
 *   INPUT    module parameters (`name`, `symbol`, `initialSupplyWhole`),
 *            overridable per deployment via a parameters file.
 *   PROCESS  Ignition plans the deployment, submits it, and journals every
 *            step to `ignition/deployments/<chain-id>/`.
 *   OUTPUT   a deployed `IotaToken` future, returned for downstream modules.
 *
 * Why Ignition rather than only an imperative script: Ignition records what it
 * has already done. Re-running a partially-failed deployment resumes from the
 * journal instead of redeploying contracts that already exist, which is what
 * makes recovery from a dropped transaction safe on a live network.
 *
 * Usage:
 *   npx hardhat ignition deploy ignition/modules/IotaToken.ts --network localhost
 *
 * With overridden parameters:
 *   npx hardhat ignition deploy ignition/modules/IotaToken.ts \
 *     --network sepolia --parameters ./ignition/params.json
 *
 * where `params.json` is shaped:
 *   { "IotaTokenModule": { "name": "Iota Token", "symbol": "IOTA",
 *                          "initialSupplyWhole": "1000000" } }
 */
const IotaTokenModule = buildModule("IotaTokenModule", (m) => {
  const name = m.getParameter("name", "Iota Token");
  const symbol = m.getParameter("symbol", "IOTA");

  // Supply in WHOLE tokens. The constructor scales this by 10**18, so this is
  // 1,000,000 IOTA == 1_000_000 * 10**18 base units.
  //
  // Declared as a bigint: this value is multiplied by 10**18 on-chain, and the
  // product is far outside JavaScript's safe-integer range. Passing a `number`
  // here would be the first link in exactly the precision-loss chain this
  // project sets out to prevent.
  const initialSupplyWhole = m.getParameter("initialSupplyWhole", 1_000_000n);

  const token = m.contract("IotaToken", [name, symbol, initialSupplyWhole]);

  return { token };
});

export default IotaTokenModule;
