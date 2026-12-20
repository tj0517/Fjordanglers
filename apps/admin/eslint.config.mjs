import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { supabaseBoundary } from "../../eslint.boundaries.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // No exceptions in this app: data only through @fa/db and @fa/core.
  supabaseBoundary(),
  globalIgnores([".next/**", "next-env.d.ts"]),
]);

export default eslintConfig;
