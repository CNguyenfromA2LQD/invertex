import globals from 'globals';

export default [
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, google: 'readonly', katex: 'readonly', renderMathInElement: 'readonly' },
    },
    rules: {
      'no-undef': 'error',
      'no-redeclare': 'error',
      'no-import-assign': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-restricted-syntax': ['error',
        { selector: "CallExpression[callee.object.name='window'][callee.property.name='addEventListener'][arguments.0.value='keydown']", message: 'Đăng ký phím qua app/keyboard.js (onKey) thay vì window.addEventListener("keydown").' },
      ],
    },
  },
];
