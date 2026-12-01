/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-preset-angular",
  setupFilesAfterEnv: ["<rootDir>/src/test-setup.ts"],
  globalSetup: "jest-preset-angular/global-setup",
  testEnvironment: "jsdom",
  testMatch: ["<rootDir>/tests/**/*.spec.ts"],
  modulePathIgnorePatterns: ["<rootDir>/dist/"],
  // Resolve the vanilla dep to its built dist so build-time constants like
  // __SDK_VERSION__ are pre-substituted. Pointing at the source would require
  // also recreating tsup's `define` injection inside jest.
  moduleNameMapper: {
    "^@magicx-eng/ai-autocomplete-vanilla$": "<rootDir>/../vanilla/dist/index.mjs",
  },
  transform: {
    "^.+\\.(ts|js|html|svg)$": [
      "jest-preset-angular",
      {
        tsconfig: "<rootDir>/tsconfig.spec.json",
        stringifyContentPathRegex: "\\.html$",
      },
    ],
  },
};
