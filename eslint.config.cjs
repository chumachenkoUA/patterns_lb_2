const globals = require("globals");

module.exports = [
  {
    ignores: [
      "node_modules/",
      ".husky/_/**"
    ]
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.es2021
      }
    },
    rules: {
      "no-console": "off"
    }
  },
  {
    files: ["public/refactoring.js"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.commonjs
      }
    }
  }
];
