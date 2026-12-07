import eslint from "@electron-toolkit/eslint-config";
import eslintConfigPrettier from "@electron-toolkit/eslint-config-prettier";

export default [
    {
        ignores: ["build/**", "**/node_modules", "**/dist", "**/out"]
    },
    eslint,
    eslintConfigPrettier
];
