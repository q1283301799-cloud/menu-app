// v3.150 ESLint 门禁配置（flat config）
// 目标：拦住真实语法/逻辑隐患（重复 key、不可达代码、条件赋值、finally 返回、非法 typeof、NaN 比较等），
// 不对历史前端全局脚本强加 no-undef / no-unused-vars 这类会淹没真实问题的规则（跨文件全局由测试兜底）。
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      'android/build/**',
      'android/ci-debug.apk',
      'android/menu*.apk',
      'release/**',
      'dist-desktop/**',
      'desktop/node_modules/**',
      'desktop/dist/**',
      'desktop/electron-win.zip',
    ],
  },
  js.configs.recommended,
  {
    files: ['android/app/assets/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        // Android WebView 注入桥（各模块共享的全局符号较多，保留浏览器内置 + 显式桥名）
        androidBridge: 'readonly',
        AndroidBridge: 'readonly',
        MenuNative: 'readonly',
        __menuNative: 'readonly',
      },
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-prototype-builtins': 'off',
      'no-useless-escape': 'off',
      'no-control-regex': 'off',
      'no-irregular-whitespace': 'off',
      'no-sparse-arrays': 'off',
      'no-cond-assign': ['error', 'except-parens'],
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-fallthrough': 'off',
      'no-redeclare': 'off',
      'no-var': 'off',
      'no-invalid-regexp': 'error',
    },
  },
  {
    files: ['desktop/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-control-regex': 'off',
      'no-irregular-whitespace': 'off',
      'no-prototype-builtins': 'off',
      'no-useless-escape': 'off',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    files: ['tests/**/*.mjs', 'scripts/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-control-regex': 'off',
      'no-irregular-whitespace': 'off',
      'no-sparse-arrays': 'off',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-prototype-builtins': 'off',
      'no-useless-escape': 'off',
    },
  },
  {
    files: ['android/app/assets/js/i18n-auto.js'],
    rules: {
      // 自动生成的翻译字典是单行大对象，关闭会逐项扫描的重复 key 之外的格式类性能规则即可
      'no-dupe-keys': 'error',
    },
  },
];