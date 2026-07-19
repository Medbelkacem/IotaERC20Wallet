/// <reference types="vite/client" />

/**
 * Type declarations for the build-time environment variables this app reads.
 *
 * Declaring them makes `import.meta.env.VITE_CONTRACT_ADDRESS` a typed
 * `string | undefined` rather than `any`, so the validation in `config.ts` is
 * checked by the compiler instead of merely hoped for.
 */
interface ImportMetaEnv {
  /** Address of the deployed IotaToken contract. Written by scripts/deploy.ts. */
  readonly VITE_CONTRACT_ADDRESS?: string;
  /** Chain id the contract is deployed to, as a decimal string. */
  readonly VITE_CHAIN_ID?: string;
  /** Human-readable network name, e.g. "localhost" or "sepolia". */
  readonly VITE_NETWORK_NAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
