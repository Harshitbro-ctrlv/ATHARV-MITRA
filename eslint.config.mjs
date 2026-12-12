import js from "@eslint/js";
import ts from "typescript-eslint";
export default ts.config(
  {
    ignores: [
      "**/dist/**",
      "**/.expo/**",
      "**/node_modules/**",
      "**/.vercel/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
);
