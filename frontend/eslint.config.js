import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

/**
 * ESLint flat configuration.
 *
 * IPO
 *   INPUT    every `.ts` / `.tsx` file under `src/`.
 *   PROCESS  the recommended TypeScript and React-hooks rule sets, plus the
 *            project-specific rules below.
 *   OUTPUT   lint diagnostics; `npm run lint` exits non-zero on any error.
 */
export default tseslint.config(
  { ignores: ["dist", "node_modules", "src/contracts/iotaTokenAbi.ts"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],

      // Unused variables are errors, but a leading underscore marks a
      // deliberate discard (an unused callback parameter, for instance).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // `any` defeats the type safety this project relies on to keep balances
      // as bigint. Errors rather than warns.
      "@typescript-eslint/no-explicit-any": "error",

      // PRECISION GUARD. The single most important lint rule in this project.
      //
      // `Number(...)` and `parseFloat(...)` on a uint256 silently corrupt the
      // value: a double carries 53 bits of mantissa against the 256 bits the
      // chain uses. Banning the globals outright means the mistake cannot be
      // made by accident anywhere in the codebase; the few places where a
      // small, provably-safe integer really must become a Number carry an
      // explicit eslint-disable line explaining why it is safe there.
      "no-restricted-globals": [
        "error",
        {
          name: "parseFloat",
          message:
            "parseFloat loses precision on 256-bit values. Use ethers.parseUnits / formatUnits and keep the value as bigint.",
        },
        {
          name: "parseInt",
          message:
            "parseInt loses precision on 256-bit values. Use BigInt(...) for chain values.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='Number']",
          message:
            "Number() loses precision on 256-bit values (doubles carry only 53 bits of mantissa). Keep chain values as bigint and format with ethers.formatUnits. If the value is provably small, add an eslint-disable-next-line with a justification.",
        },
      ],
    },
  },
);
