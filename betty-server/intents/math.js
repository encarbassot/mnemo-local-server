const MATH_RE = /^[\d\s\+\-\*\/\%\(\)\.\^,]+$|^(sqrt|abs|pow|round|floor|ceil|log|sin|cos|tan|PI|E)[\d\s\+\-\*\/\%\(\)\.\^,]*$/i;

export default async function mathIntent(text) {
  const original = text.trim().replace(/[.,!?]+$/, '');

  const normalized = original
    .toLowerCase()
    .replace(/\band\s+a\s+half\b/g, '.5')
    .replace(/\ba\s+half\b/g, '0.5')
    .replace(/\bhalf\b/g, '0.5')
    .replace(/\band\s+a\s+quarter\b/g, '.25')
    .replace(/\ba\s+quarter\b/g, '0.25')
    .replace(/\bplus\b/g, '+')
    .replace(/\bminus\b/g, '-')
    .replace(/\btimes\b|\bmultiplied by\b/g, '*')
    .replace(/\bdivided by\b/g, '/')
    .replace(/\bto the power of\b|\bto the\b/g, '^')
    .replace(/\bsquare root of\b/g, 'sqrt(')
    .trim();

  const open  = (normalized.match(/\(/g) || []).length;
  const close = (normalized.match(/\)/g) || []).length;
  const expr  = normalized + ')'.repeat(Math.max(0, open - close));

  if (MATH_RE.test(expr)) {
    try {
      const result = Function('Math', `"use strict"; return (${expr.replace(/\^/g, '**')})`)(Math);
      if (typeof result === 'number' && isFinite(result)) {
        const value = String(+result.toPrecision(10)).replace(/\.?0+$/, '');
        return `${original} is equal to ${value}`;
      }
    } catch { /* fall through */ }
  }

  return null;
}
