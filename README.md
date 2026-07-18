# ICU Message Playground

A fully self-contained, **offline** web app for authoring and previewing
[ICU MessageFormat](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/)
strings live. Type a message, provide JSON arguments, pick some locales, and watch each locale's
rendered output update as you type — with syntax and argument errors flagged inline, pointing at the
exact character that broke.

It ships with its own compact ICU engine (`src/icu.js`) written in vanilla JavaScript. **No build
step, no bundler, no CDN, no network access, zero runtime dependencies.** The engine leans only on
the platform's `Intl` object for locale data, so pluralization and number/date formatting are always
correct for the browser or Node version you run it on.

<p align="center"><em>Open <code>index.html</code> and start typing — that is the whole install.</em></p>

---

## Why this exists

ICU MessageFormat is the lingua franca of software translation, but it is easy to get subtly wrong:

- English has two plural forms; **Polish has three or four and Arabic has six**. A message that only
  writes `one`/`other` silently renders the wrong grammar in half your locales.
- `selectordinal` (1st, 2nd, 3rd) uses *ordinal* plural rules, which differ from the *cardinal*
  rules used by `plural` — a
  [common source of bugs](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/icu-select-ordinal-vs-plural-pitfalls/).
- Nesting a `plural` inside a `select` makes brace-escaping errors
  [surprisingly easy](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/icu-nested-select-message-escaping-errors/).

This playground lets you *see* those differences side by side before the string ever reaches a
translator or a production bundle.

## Features

- **Live, per-locale preview.** Renders the same message across `en, fr, de, ar, pl, ru, ja, cs`
  simultaneously (a deliberately CLDR-diverse set), with the base locale highlighted and RTL locales
  rendered right-to-left.
- **A real ICU engine**, not a regex. Supports argument substitution, `number`/`date`/`time` with
  styles and skeletons, `plural` (with `#`, `=N` exact matches, and `offset:N`), `selectordinal`,
  `select`, arbitrarily nested sub-messages, and ICU apostrophe escaping.
- **Precise error reporting.** Parse errors carry a character offset; the UI shows the offending
  line with a caret underneath. Format errors (missing argument, non-numeric value, bad date) are
  reported per locale.
- **Preset examples** for the classic tricky cases: Polish plurals, Arabic's six categories, ordinal
  suffixes, nested select + plural, plural offsets, currency skeletons, dates, and escaping.
- **Docs panel** with concise notes linking to the matching in-depth guides.
- **Theme-aware, responsive, accessible**, hand-written CSS. No frameworks, no external fonts.
- **Runs in Node too.** The engine is a plain ES module, unit-tested with `node:test`.

## Install & run

This tool is distributed by cloning the repository — it is **not** published to npm, so there is
nothing to `npm install -g`.

```bash
git clone https://github.com/i18n-l10n/icu-message-playground.git
cd icu-message-playground
```

### The web app

It is a static single-page app. Either:

- **Just open the file** — double-click `index.html`, or open it in your browser. (Because it uses ES
  modules, some browsers restrict `file://` module loading; if the preview stays blank, use a static
  server instead.)
- **Serve it locally** (recommended), with anything you already have:

  ```bash
  python3 -m http.server 8080      # then open http://localhost:8080
  # or
  npx serve .                      # if you happen to have Node's `serve`
  ```

There are **no dependencies to install** and no build step.

### The command-line example

Render the bundled catalog across its locales using the same engine:

```bash
node examples/render.js
# or point it at your own catalog:
node examples/render.js path/to/messages.json
```

## Using the engine in code

`src/icu.js` is an importable ES module that works in the browser and in Node 18+.

```js
import { formatMessage, compile, parse, format, ICUError } from './src/icu.js';

// One-shot format:
formatMessage(
  '{count, plural, one {# file} other {# files}}',
  { count: 3 },
  'en',
); // → "3 files"

// Polish selects a different category for the same number:
formatMessage(
  '{count, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}',
  { count: 5 },
  'pl',
); // → "5 plików"

// Pre-compile once, reuse across locales:
const greet = compile('Hello, {name}!');
greet({ name: 'Ada' }, 'en'); // → "Hello, Ada!"

// Parse to an AST and format it yourself:
const ast = parse('{p, number, percent}');
format(ast, { p: 0.42 }, 'en'); // → "42%"
```

### API reference

| Export | Signature | Description |
| --- | --- | --- |
| `parse` | `parse(pattern) → AST` | Parse a pattern string into an AST array. Throws `ICUError` on syntax errors. |
| `format` | `format(astOrPattern, args?, locale?) → string` | Format a pre-parsed AST (or a raw string) for one locale. |
| `formatMessage` | `formatMessage(pattern, args?, locale?) → string` | Convenience: parse then format in one call. |
| `compile` | `compile(pattern) → (args?, locale?) => string` | Parse once; returns a reusable formatter. |
| `ICUError` | `class extends Error` | Thrown for parse/format problems. Fields: `reason` (bare message) and `offset` (character index, or `null`). |

Defaults: `args = {}`, `locale = 'en'`.

## Supported ICU syntax

| Form | Example | Notes |
| --- | --- | --- |
| Argument | `Hello {name}` | Direct string substitution. |
| Number | `{n, number}` | Locale grouping/decimals via `Intl.NumberFormat`. |
| Number style | `{n, number, percent}` · `{n, number, currency}` · `{n, number, integer}` | `currency` defaults to USD; use a skeleton for other currencies. |
| Number skeleton | `{n, number, ::currency/EUR .00}` | `::currency/XXX`, `.00`/`.##` fraction digits, `compact-short`/`compact-long`, `scientific`, `group-off`, `sign-always`/`sign-except-zero`, `@@#` significant digits. |
| Date / Time | `{d, date, long}` · `{d, time, short}` | Styles `short\|medium\|long\|full` via `Intl.DateTimeFormat`; also `::` date skeletons (`::yMMMd`). Accepts `Date`, timestamp, or ISO string. |
| Plural | `{n, plural, one {# item} other {# items}}` | CLDR categories; `#` → formatted number; `=N` exact match; `offset:N`. |
| Selectordinal | `{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}` | Ordinal plural rules. |
| Select | `{g, select, female {she} male {he} other {they}}` | Exact string match; `other` required. |
| Nesting | `{g, select, female {She has {c, plural, one {# like} other {# likes}}} other {…}}` | Sub-messages nest to any depth. |
| Escaping | `'{'literal'}'` · `it''s` | Apostrophe quotes ICU syntax; `''` is a literal apostrophe. |

`plural` and `select` messages **must** include an `other` branch, matching the ICU specification.

## Errors

Parse errors throw an `ICUError` with a `.offset` you can surface to a user:

```js
try {
  parse('{n, plural, one {x}}'); // no `other`
} catch (e) {
  e.reason;  // "plural 'n' must include an 'other' option"
  e.offset;  // character index into the pattern
}
```

The web app turns this into an inline red panel with a caret under the exact spot. Format-time
errors — a missing argument, a non-numeric value passed to `number`, or an unparseable date — are
reported per locale so one bad value doesn't hide the others.

## Example fixture

`examples/messages.json` is a small message catalog you can render or adapt:

```json
{
  "unread": {
    "message": "{count, plural, one {# unread message} other {# unread messages}}",
    "args": { "count": 5 },
    "locales": ["en", "pl", "ru", "ar"]
  }
}
```

```text
$ node examples/render.js

# receipt
  pattern: Charged {amount, number, ::currency/EUR .00} on {when, date, long}.
  en   → Charged €1,499.90 on February 1, 2026.
  fr   → Charged 1 499,90 € on 1 février 2026.
  de   → Charged 1.499,90 € on 1. Februar 2026.
```

## Tests

The engine has a `node:test` suite (zero external dependencies) covering plural, select,
selectordinal, numbers, skeletons, dates, escaping, nesting, and every error path across several
locales:

```bash
node --test
# or
npm test
```

## Project layout

```
icu-message-playground/
├── index.html            # the single-page app
├── src/
│   ├── icu.js            # the ICU MessageFormat engine (browser + Node)
│   ├── app.js            # UI wiring
│   ├── presets.js        # preset example messages
│   └── styles.css        # hand-written, theme-aware styles
├── examples/
│   ├── messages.json     # sample message catalog
│   └── render.js         # renders the catalog via the engine
├── test/
│   └── icu.test.js       # node:test suite
├── package.json
├── LICENSE
└── README.md
```

## Learn more / further reading

Deeper guides on the concepts this playground exercises:

- [ICU Message Format deep dive](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/)
- [ICU message syntax for complex plurals](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/icu-message-format-syntax-for-complex-plurals/)
- [selectordinal vs plural pitfalls](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/icu-select-ordinal-vs-plural-pitfalls/)
- [Nested select message escaping errors](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/icu-message-format-deep-dive/icu-nested-select-message-escaping-errors/)
- [Pluralization rules across languages](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/pluralization-rules-across-languages/)
- [Handling pluralization in Arabic & Slavic languages](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/pluralization-rules-across-languages/handling-pluralization-in-arabic-and-slavic-languages/)
- [CLDR plural category mismatch debugging](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/pluralization-rules-across-languages/cldr-plural-category-mismatch-debugging/)
- [Date & number formatting standards](https://www.i18n-l10n.com/core-i18n-architecture-locale-negotiation/date-number-formatting-standards/)

## License

[MIT](./LICENSE) © 2026 [i18n-l10n](https://www.i18n-l10n.com)

---

Built as an open tool for the **[i18n & l10n Pipelines](https://www.i18n-l10n.com)** reference —
end-to-end internationalization and localization documentation for developers who ship in more than
one language.
