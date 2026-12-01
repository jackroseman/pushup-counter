/**
 * Ban hard-coded colors and typography/spacing/radius sizes outside src/ui/tokens.ts.
 * Import color, type, space, radius, hit, or gutter from src/ui instead.
 */
'use strict';

const COLOR_RE = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?)\(\s*[\d.]+(?:\s*,\s*[\d.]+){2,3}(?:\s*[,/]\s*[\d.%]+)?\s*\))$/i;

const SIZE_PROPS = new Set([
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'padding',
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'paddingHorizontal',
  'paddingVertical',
  'paddingStart',
  'paddingEnd',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
  'marginStart',
  'marginEnd',
  'borderRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'gap',
  'rowGap',
  'columnGap',
]);

function allowedFile(filename) {
  const n = filename.replace(/\\/g, '/');
  if (n.endsWith('/src/ui/tokens.ts')) return true;
  if (n.includes('/__tests__/') || n.includes('/eslint-rules/')) return true;
  if (n.includes('/web/')) return true;
  if (n.includes('/modules/')) return true;
  if (n.includes('/scripts/')) return true;
  return false;
}

function colorMessage(value) {
  return `Use a color token from src/ui/tokens (found ${JSON.stringify(value)}).`;
}

function sizeMessage(prop, value) {
  return `Use a space, type, radius, hit, or gutter token from src/ui/tokens for "${prop}" (found ${value}).`;
}

function propName(node) {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return null;
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow hard-coded colors and style sizes outside the token module',
    },
    schema: [],
    messages: {
      color: '{{message}}',
      size: '{{message}}',
    },
  },
  create(context) {
    const filename = context.getFilename ? context.getFilename() : context.filename;
    if (allowedFile(filename)) return {};

    function checkColor(node, raw) {
      if (typeof raw !== 'string') return;
      const value = raw.trim();
      if (!COLOR_RE.test(value)) return;
      context.report({ node, messageId: 'color', data: { message: colorMessage(value) } });
    }

    function checkSize(node, name, value) {
      if (!SIZE_PROPS.has(name)) return;
      if (typeof value !== 'number' || !Number.isFinite(value)) return;
      if (value === 0) return;
      context.report({ node, messageId: 'size', data: { message: sizeMessage(name, value) } });
    }

    return {
      Literal(node) {
        if (typeof node.value === 'string') checkColor(node, node.value);
      },
      Property(node) {
        const name = propName(node.key);
        if (!name || node.shorthand || node.computed) return;
        if (node.value.type === 'Literal' && typeof node.value.value === 'number') {
          checkSize(node.value, name, node.value.value);
        }
        if (node.value.type === 'UnaryExpression' && node.value.operator === '-' &&
            node.value.argument.type === 'Literal' && typeof node.value.argument.value === 'number') {
          checkSize(node.value, name, -node.value.argument.value);
        }
      },
      JSXAttribute(node) {
        const name = node.name && node.name.type === 'JSXIdentifier' ? node.name.name : null;
        if (!name || !node.value) return;
        if (node.value.type === 'Literal' && typeof node.value.value === 'string') {
          checkColor(node.value, node.value.value);
        }
        if (
          node.value.type === 'JSXExpressionContainer' &&
          node.value.expression.type === 'Literal' &&
          typeof node.value.expression.value === 'number' &&
          SIZE_PROPS.has(name)
        ) {
          checkSize(node.value.expression, name, node.value.expression.value);
        }
      },
    };
  },
};
