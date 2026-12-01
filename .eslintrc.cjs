module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended-type-checked",
    "plugin:@typescript-eslint/stylistic-type-checked",
    "plugin:react-hooks/recommended",
    "plugin:react/recommended",
    "plugin:react/jsx-runtime",
    "prettier",
  ],
  ignorePatterns: ["dist", ".eslintrc.cjs"],
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    project: ["./tsconfig.json", "./tsconfig.node.json"],
    tsconfigRootDir: __dirname,
  },
  plugins: ["react-refresh"],
  rules: {
    "react-refresh/only-export-components": [
      "warn",
      { allowConstantExport: true },
    ],
    "@typescript-eslint/consistent-indexed-object-style": "off",
    "@typescript-eslint/no-unsafe-call": "off",
    "@typescript-eslint/no-unsafe-assignment": "off",
    "@typescript-eslint/no-unsafe-argument": "off",
    "@typescript-eslint/no-unsafe-member-access": "off",
    "@typescript-eslint/no-misused-promises": [
      "error",
      {
        checksVoidReturn: false,
      },
    ],
    "no-console": "error",
    // typescript-eslint 8 changed these defaults or added these rules to its presets. They keep
    // their typescript-eslint 7 behaviour here, so the upgrade changes no code. Adopt them later
    // on purpose.
    "@typescript-eslint/no-unused-vars": ["error", { caughtErrors: "none" }],
    "@typescript-eslint/no-unused-expressions": "off",
    "@typescript-eslint/prefer-regexp-exec": "off",
    "@typescript-eslint/prefer-find": "off",
    // typescript-eslint 8 also finds more cases for these. Some of their fixes change how types
    // are inferred, so they are off until the code is updated on purpose.
    "@typescript-eslint/prefer-nullish-coalescing": "off",
    "@typescript-eslint/no-unnecessary-type-assertion": "off",
    "@typescript-eslint/no-base-to-string": "off",
    "@typescript-eslint/unbound-method": "off",
    "@typescript-eslint/prefer-optional-chain": "off",
  },
  settings: {
    react: {
      version: "detect",
    },
  },
};
