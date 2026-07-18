/**
 * icu.js — a compact, dependency-free ICU MessageFormat engine.
 *
 * Runs unchanged in the browser (as an ES module) and under Node.js (for tests).
 * It relies only on the platform `Intl` object for locale data, so there is no
 * bundled CLDR: pluralization, number and date formatting come straight from the
 * engine's own `Intl.PluralRules`, `Intl.NumberFormat` and `Intl.DateTimeFormat`.
 *
 * Supported syntax
 * ----------------
 *   Hello {name}!                        argument substitution
 *   {count, number}                      locale number
 *   {pct, number, percent}               percent
 *   {price, number, currency}            currency (defaults to USD)
 *   {price, number, ::currency/EUR .00}  number skeleton
 *   {when, date, long}                   date (short|medium|long|full)
 *   {when, time, short}                  time
 *   {n, plural, one {# item} other {# items}}
 *   {n, plural, offset:1 =0 {none} one {you and 1 other} other {you and # others}}
 *   {pos, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}
 *   {gender, select, male {he} female {she} other {they}}
 *   Escaping with apostrophes: '{' is a literal brace, '' is a literal apostrophe.
 *
 * The parser throws {@link ICUError} with a character `offset` so a UI can point
 * at the exact problem (unbalanced braces, a missing `other` clause, an unknown
 * argument type, ...).
 */

/** Error thrown for any parse or format problem. Carries an optional `offset`. */
export class ICUError extends Error {
  constructor(message, offset) {
    super(offset == null ? message : `${message} (at offset ${offset})`);
    this.name = 'ICUError';
    /** Zero-based character offset into the source pattern, or null. */
    this.offset = offset ?? null;
    /** The bare message without the appended offset, for custom rendering. */
    this.reason = message;
  }
}

const NAME_CHARS = /[A-Za-z0-9_]/;
const KEY_CHARS = /[A-Za-z0-9_-]/;
const DIGITS = /[0-9]/;

/**
 * Parse an ICU pattern into an AST (an array of nodes). Pure and locale-agnostic.
 * @param {string} pattern
 * @returns {Array<object>}
 */
export function parse(pattern) {
  if (typeof pattern !== 'string') {
    throw new ICUError('Pattern must be a string');
  }
  return new Parser(pattern).parseRoot();
}

class Parser {
  constructor(src) {
    this.src = src;
    this.pos = 0;
    this.len = src.length;
  }

  parseRoot() {
    const nodes = this.parseMessage(false, null);
    if (this.pos < this.len) {
      // Only an unmatched '}' can stop a top-level message early.
      throw new ICUError("Unexpected '}' — unbalanced braces", this.pos);
    }
    return nodes;
  }

  /**
   * @param {boolean} nested   true when inside a `{ ... }` sub-message (stops at `}`)
   * @param {string|null} pluralArg  name of the enclosing plural, so `#` is meaningful
   */
  parseMessage(nested, pluralArg) {
    const nodes = [];
    let text = '';
    const flush = () => {
      if (text) {
        nodes.push({ type: 'text', value: text });
        text = '';
      }
    };

    while (this.pos < this.len) {
      const c = this.src[this.pos];
      if (c === '}') {
        if (nested) break;
        throw new ICUError("Unexpected '}' — unbalanced braces", this.pos);
      }
      if (c === '{') {
        flush();
        nodes.push(this.parseArgument());
        continue;
      }
      if (c === '#' && pluralArg != null) {
        flush();
        nodes.push({ type: 'pound' });
        this.pos++;
        continue;
      }
      if (c === "'") {
        text += this.parseQuoted();
        continue;
      }
      text += c;
      this.pos++;
    }
    flush();
    return nodes;
  }

  /** Handle an apostrophe using ICU quoting rules. Assumes src[pos] === "'". */
  parseQuoted() {
    this.pos++; // consume opening quote
    if (this.pos >= this.len) return "'"; // trailing lone quote is literal
    const next = this.src[this.pos];
    if (next === "'") {
      this.pos++;
      return "'"; // '' -> literal '
    }
    // A quote only starts a literal run when it precedes a syntax character.
    if (next !== '{' && next !== '}' && next !== '#' && next !== '|') {
      return "'"; // lone apostrophe, e.g. in "l'heure"
    }
    let out = '';
    while (this.pos < this.len) {
      const ch = this.src[this.pos];
      if (ch === "'") {
        if (this.src[this.pos + 1] === "'") {
          out += "'";
          this.pos += 2;
          continue;
        }
        this.pos++; // closing quote
        return out;
      }
      out += ch;
      this.pos++;
    }
    return out; // unterminated quote: treat end-of-string as the close
  }

  parseArgument() {
    this.pos++; // consume '{'
    this.skipWs();
    const name = this.readWhile(NAME_CHARS);
    if (!name) {
      throw new ICUError('Expected an argument name', this.pos);
    }
    this.skipWs();
    let c = this.src[this.pos];
    if (c === '}') {
      this.pos++;
      return { type: 'arg', name };
    }
    if (c !== ',') {
      throw new ICUError(`Expected ',' or '}' after argument '${name}'`, this.pos);
    }
    this.pos++; // consume ','
    this.skipWs();
    const typeAt = this.pos;
    const argType = this.readWhile(KEY_CHARS);
    if (!argType) {
      throw new ICUError(`Expected an argument type in '${name}'`, this.pos);
    }
    switch (argType) {
      case 'number':
      case 'date':
      case 'time':
        return this.parseSimple(name, argType);
      case 'plural':
        return this.parsePlural(name, 'cardinal');
      case 'selectordinal':
        return this.parsePlural(name, 'ordinal');
      case 'select':
        return this.parseSelect(name);
      default:
        throw new ICUError(
          `Unknown argument type '${argType}' in '${name}' ` +
            `(expected number, date, time, plural, selectordinal or select)`,
          typeAt,
        );
    }
  }

  parseSimple(name, argType) {
    this.skipWs();
    let style = null;
    const c = this.src[this.pos];
    if (c === ',') {
      this.pos++;
      this.skipWs();
      style = this.readStyleText().trim();
    } else if (c !== '}') {
      throw new ICUError(`Expected ',' or '}' in '${name}'`, this.pos);
    }
    if (this.src[this.pos] !== '}') {
      throw new ICUError(`Expected '}' to close '${name}'`, this.pos);
    }
    this.pos++;
    return { type: argType, name, style: style || null };
  }

  readStyleText() {
    let out = '';
    while (this.pos < this.len) {
      const c = this.src[this.pos];
      if (c === '}') break;
      if (c === '{') {
        throw new ICUError("Unexpected '{' inside a format style", this.pos);
      }
      if (c === "'") {
        out += this.parseQuoted();
        continue;
      }
      out += c;
      this.pos++;
    }
    return out;
  }

  parsePlural(name, pluralType) {
    const label = pluralType === 'ordinal' ? 'selectordinal' : 'plural';
    this.skipWs();
    if (this.src[this.pos] !== ',') {
      throw new ICUError(`Expected ',' before ${label} options in '${name}'`, this.pos);
    }
    this.pos++;
    this.skipWs();

    let offset = 0;
    if (this.src.startsWith('offset:', this.pos)) {
      this.pos += 'offset:'.length;
      this.skipWs();
      const at = this.pos;
      const digits = this.readWhile(DIGITS);
      if (!digits) throw new ICUError(`Expected a number after 'offset:' in '${name}'`, at);
      offset = parseInt(digits, 10);
      this.skipWs();
    }

    const options = new Map();
    while (this.pos < this.len && this.src[this.pos] !== '}') {
      const keyAt = this.pos;
      const key = this.readPluralKey(name);
      if (options.has(key)) {
        throw new ICUError(`Duplicate '${key}' option in '${name}'`, keyAt);
      }
      this.skipWs();
      if (this.src[this.pos] !== '{') {
        throw new ICUError(`Expected '{' after '${key}' in '${name}'`, this.pos);
      }
      this.pos++;
      const sub = this.parseMessage(true, name);
      if (this.src[this.pos] !== '}') {
        throw new ICUError(`Expected '}' to close the '${key}' sub-message in '${name}'`, this.pos);
      }
      this.pos++;
      options.set(key, sub);
      this.skipWs();
    }
    if (this.src[this.pos] !== '}') {
      throw new ICUError(`Expected '}' to close '${name}'`, this.pos);
    }
    this.pos++;
    if (!options.has('other')) {
      throw new ICUError(`${label} '${name}' must include an 'other' option`, keyClose(this.pos));
    }
    return { type: 'plural', name, pluralType, offset, options };
  }

  readPluralKey(name) {
    if (this.src[this.pos] === '=') {
      this.pos++;
      const at = this.pos;
      const digits = this.readWhile(DIGITS);
      if (!digits) throw new ICUError(`Expected a number after '=' in '${name}'`, at);
      return '=' + digits;
    }
    const key = this.readWhile(KEY_CHARS);
    if (!key) {
      throw new ICUError(`Expected a plural category or '=number' in '${name}'`, this.pos);
    }
    return key;
  }

  parseSelect(name) {
    this.skipWs();
    if (this.src[this.pos] !== ',') {
      throw new ICUError(`Expected ',' before select options in '${name}'`, this.pos);
    }
    this.pos++;
    this.skipWs();

    const options = new Map();
    while (this.pos < this.len && this.src[this.pos] !== '}') {
      const keyAt = this.pos;
      const key = this.readWhile(KEY_CHARS);
      if (!key) {
        throw new ICUError(`Expected a select key in '${name}'`, this.pos);
      }
      if (options.has(key)) {
        throw new ICUError(`Duplicate '${key}' option in '${name}'`, keyAt);
      }
      this.skipWs();
      if (this.src[this.pos] !== '{') {
        throw new ICUError(`Expected '{' after '${key}' in '${name}'`, this.pos);
      }
      this.pos++;
      const sub = this.parseMessage(true, null);
      if (this.src[this.pos] !== '}') {
        throw new ICUError(`Expected '}' to close the '${key}' sub-message in '${name}'`, this.pos);
      }
      this.pos++;
      options.set(key, sub);
      this.skipWs();
    }
    if (this.src[this.pos] !== '}') {
      throw new ICUError(`Expected '}' to close '${name}'`, this.pos);
    }
    this.pos++;
    if (!options.has('other')) {
      throw new ICUError(`select '${name}' must include an 'other' option`, this.pos);
    }
    return { type: 'select', name, options };
  }

  // --- low-level helpers -------------------------------------------------

  skipWs() {
    while (this.pos < this.len && /\s/.test(this.src[this.pos])) this.pos++;
  }

  readWhile(re) {
    let s = '';
    while (this.pos < this.len && re.test(this.src[this.pos])) {
      s += this.src[this.pos];
      this.pos++;
    }
    return s;
  }
}

function keyClose(pos) {
  return pos > 0 ? pos - 1 : 0;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/**
 * Format a parsed AST (or a raw pattern string) for one locale.
 * @param {Array<object>|string} astOrPattern
 * @param {object} [args]   argument values keyed by name
 * @param {string} [locale] BCP-47 locale tag (default 'en')
 * @returns {string}
 */
export function format(astOrPattern, args = {}, locale = 'en') {
  const ast = typeof astOrPattern === 'string' ? parse(astOrPattern) : astOrPattern;
  return renderNodes(ast, args, locale, undefined);
}

/**
 * Convenience one-shot: parse then format.
 * @param {string} pattern
 * @param {object} [args]
 * @param {string} [locale]
 */
export function formatMessage(pattern, args = {}, locale = 'en') {
  return format(parse(pattern), args, locale);
}

/**
 * Pre-compile a pattern once and reuse it across locales/args.
 * @param {string} pattern
 * @returns {(args?: object, locale?: string) => string}
 */
export function compile(pattern) {
  const ast = parse(pattern);
  return (args = {}, locale = 'en') => renderNodes(ast, args, locale, undefined);
}

function renderNodes(nodes, args, locale, poundValue) {
  let out = '';
  for (const node of nodes) out += renderNode(node, args, locale, poundValue);
  return out;
}

function renderNode(node, args, locale, poundValue) {
  switch (node.type) {
    case 'text':
      return node.value;
    case 'pound':
      return formatNumber(poundValue ?? 0, locale, null);
    case 'arg': {
      const v = getArg(args, node.name);
      return v == null ? '' : String(v);
    }
    case 'number':
      return formatNumber(toNumber(getArg(args, node.name), node.name), locale, node.style);
    case 'date':
      return formatDateTime(getArg(args, node.name), locale, node.style, 'date', node.name);
    case 'time':
      return formatDateTime(getArg(args, node.name), locale, node.style, 'time', node.name);
    case 'select': {
      const key = String(getArg(args, node.name));
      const branch = node.options.get(key) || node.options.get('other');
      return renderNodes(branch, args, locale, poundValue);
    }
    case 'plural': {
      const raw = toNumber(getArg(args, node.name), node.name);
      const n = raw - node.offset;
      let branch = node.options.get('=' + numericKey(raw));
      if (!branch) {
        const cat = new Intl.PluralRules(locale, { type: node.pluralType }).select(n);
        branch = node.options.get(cat) || node.options.get('other');
      }
      return renderNodes(branch, args, locale, n);
    }
    default:
      return '';
  }
}

function numericKey(raw) {
  // `=N` keys only carry integer digits; match them against integer inputs.
  return Number.isInteger(raw) ? String(raw) : NaN;
}

function getArg(args, name) {
  if (args == null || !(name in args)) {
    throw new ICUError(`Missing argument: '${name}'`);
  }
  return args[name];
}

function toNumber(v, name) {
  const n = typeof v === 'number' ? v : Number(v);
  if (Number.isNaN(n)) {
    throw new ICUError(`Argument '${name}' must be a number but got ${JSON.stringify(v)}`);
  }
  return n;
}

function toDate(v, name) {
  if (v instanceof Date) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) {
    throw new ICUError(`Argument '${name}' is not a valid date: ${JSON.stringify(v)}`);
  }
  return d;
}

// --- number styles / skeletons ---------------------------------------------

function formatNumber(value, locale, style) {
  return new Intl.NumberFormat(locale, parseNumberStyle(style)).format(value);
}

function parseNumberStyle(style) {
  if (!style) return {};
  const s = style.trim();
  if (s === 'integer') return { maximumFractionDigits: 0 };
  if (s === 'percent') return { style: 'percent' };
  if (s === 'currency') return { style: 'currency', currency: 'USD' };
  if (s.startsWith('::')) return parseSkeleton(s.slice(2).trim());
  return {};
}

function parseSkeleton(sk) {
  const opts = {};
  for (const tok of sk.split(/\s+/).filter(Boolean)) {
    if (tok === 'percent') {
      opts.style = 'percent';
    } else if (tok.startsWith('currency/')) {
      opts.style = 'currency';
      opts.currency = tok.slice('currency/'.length);
    } else if (tok === 'compact-short' || tok === 'K') {
      opts.notation = 'compact';
      opts.compactDisplay = 'short';
    } else if (tok === 'compact-long' || tok === 'KK') {
      opts.notation = 'compact';
      opts.compactDisplay = 'long';
    } else if (tok === 'scientific') {
      opts.notation = 'scientific';
    } else if (tok === 'engineering') {
      opts.notation = 'engineering';
    } else if (tok === 'sign-always' || tok === '+!') {
      opts.signDisplay = 'always';
    } else if (tok === 'sign-never') {
      opts.signDisplay = 'never';
    } else if (tok === 'sign-except-zero' || tok === '+?') {
      opts.signDisplay = 'exceptZero';
    } else if (tok === 'group-off' || tok === ',_') {
      opts.useGrouping = false;
    } else if (tok === 'precision-integer') {
      opts.maximumFractionDigits = 0;
    } else if (tok[0] === '.') {
      applyFraction(tok, opts);
    } else if (/^@+#*$/.test(tok)) {
      applySignificant(tok, opts);
    }
    // Unknown tokens are ignored so that partial input stays forgiving.
  }
  return opts;
}

function applyFraction(tok, opts) {
  const frac = tok.slice(1).replace(/\/.*$/, ''); // drop trailing rounding modifiers
  let min = 0;
  let max = 0;
  for (const ch of frac) {
    if (ch === '0') {
      min++;
      max++;
    } else if (ch === '#') {
      max++;
    }
  }
  opts.minimumFractionDigits = min;
  opts.maximumFractionDigits = Math.max(min, max);
}

function applySignificant(tok, opts) {
  let min = 0;
  let max = 0;
  for (const ch of tok) {
    if (ch === '@') {
      min++;
      max++;
    } else if (ch === '#') {
      max++;
    }
  }
  opts.minimumSignificantDigits = min;
  opts.maximumSignificantDigits = Math.max(min, max);
}

// --- date / time styles ----------------------------------------------------

function formatDateTime(value, locale, style, kind, name) {
  const date = toDate(value, name);
  const st = style || 'medium';
  let opts;
  if (st.startsWith('::')) {
    opts = parseDateSkeleton(st.slice(2).trim());
  } else if (st === 'short' || st === 'medium' || st === 'long' || st === 'full') {
    opts = kind === 'date' ? { dateStyle: st } : { timeStyle: st };
  } else {
    opts = kind === 'date' ? { dateStyle: 'medium' } : { timeStyle: 'medium' };
  }
  return new Intl.DateTimeFormat(locale, opts).format(date);
}

function parseDateSkeleton(sk) {
  const o = {};
  if (/y/.test(sk)) o.year = 'numeric';
  const m = sk.match(/M+/);
  if (m) o.month = { 1: 'numeric', 2: '2-digit', 3: 'short', 4: 'long' }[Math.min(m[0].length, 4)];
  if (/d/.test(sk)) o.day = 'numeric';
  const e = sk.match(/E+/);
  if (e) o.weekday = e[0].length >= 4 ? 'long' : 'short';
  if (/h/.test(sk)) {
    o.hour = 'numeric';
    o.hour12 = true;
  } else if (/H/.test(sk)) {
    o.hour = 'numeric';
    o.hour12 = false;
  }
  if (/m/.test(sk)) o.minute = '2-digit';
  if (/s/.test(sk)) o.second = '2-digit';
  return o;
}
