// Lint for the code outside apps/web and apps/admin (packages/*, whatsapp-bridge, .agents) — before
// FA-A.01 the single config at the repo root linted it together with the app. Each app lints itself with its own
// config (apps/web/eslint.config.mjs); this one runs as `//#lint:repo`, a dependency of `lint`.
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { coreBoundary, supabaseBoundary } from "./eslint.boundaries.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React is a dependency of apps/web, not of the root: pin the version eslint-plugin-react
    // detected when this config linted the app too (react 19.2.3).
    // The Next rules look for the app's pages/app directory; it is in apps/web now.
    settings: { react: { version: "19.2" }, next: { rootDir: "apps/web" } },
  },
  supabaseBoundary({ dirs: ["packages/", "apps/"], allowDirs: ["packages/db/**"] }),
  coreBoundary(),
  globalIgnores([
    // Apps with a config of their own. Not "apps/**": a new app is inside the Supabase boundary
    // before it has one.
    "apps/web/**",
    "apps/admin/**",
    "**/.next/**",
    "docs/**",
    "supabase/**",
    ".fa-proofs/**",
  ]),
]);

export default eslintConfig;
