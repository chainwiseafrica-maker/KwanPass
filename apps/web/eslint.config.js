import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "scripts/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // The pages are large function components. Unused names are still errors; args prefixed with _ are intentional.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Existing code passes error values through catch without annotating the unknown type at every site.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);
