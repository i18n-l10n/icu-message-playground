/**
 * Preset examples for the playground. Each entry loads a classic, hard-to-get-
 * right ICU message together with matching arguments and a sensible locale set.
 */
export const PRESETS = [
  {
    id: 'plural-en',
    label: 'English plural',
    note: 'The simplest case: one/other. Notice how # is replaced by the count.',
    message: 'You have {count, plural,\n  one {# new message}\n  other {# new messages}\n}',
    args: { count: 3 },
    locales: ['en'],
  },
  {
    id: 'plural-pl',
    label: 'Polish plurals (one/few/many)',
    note: 'Polish selects "few" for 2–4 and "many" for most others — English one/other is not enough.',
    message:
      'Masz {count, plural,\n  one {# plik}\n  few {# pliki}\n  many {# plików}\n  other {# pliku}\n}',
    args: { count: 5 },
    locales: ['pl', 'en'],
  },
  {
    id: 'plural-ar',
    label: 'Arabic 6 categories',
    note: 'Arabic uses all six CLDR plural categories: zero, one, two, few, many, other.',
    message:
      '{count, plural,\n  zero {no items}\n  one {one item}\n  two {two items}\n  few {# items (few)}\n  many {# items (many)}\n  other {# items}\n}',
    args: { count: 3 },
    locales: ['ar', 'en'],
  },
  {
    id: 'ordinal',
    label: 'Ordinal 1st / 2nd / 3rd',
    note: 'selectordinal uses ordinal plural rules — different from cardinal plural for the same number.',
    message:
      '{place, selectordinal,\n  one {#st}\n  two {#nd}\n  few {#rd}\n  other {#th}\n} place',
    args: { place: 3 },
    locales: ['en', 'fr'],
  },
  {
    id: 'select-plural',
    label: 'Nested select + plural',
    note: 'A select on gender wrapping a plural on count — the everyday shape of real UI strings.',
    message:
      '{gender, select,\n  female {She has {count, plural, one {# follower} other {# followers}}}\n  male {He has {count, plural, one {# follower} other {# followers}}}\n  other {They have {count, plural, one {# follower} other {# followers}}}\n}',
    args: { gender: 'female', count: 1 },
    locales: ['en'],
  },
  {
    id: 'offset',
    label: 'Plural with offset',
    note: 'offset:1 subtracts 1 before choosing the category and before substituting #.',
    message:
      '{count, plural, offset:1\n  =0 {Nobody liked this}\n  =1 {{name} liked this}\n  one {{name} and # other liked this}\n  other {{name} and # others liked this}\n}',
    args: { count: 4, name: 'Ada' },
    locales: ['en'],
  },
  {
    id: 'currency',
    label: 'Currency skeleton',
    note: 'A number skeleton (::currency/EUR .00) formats money per locale conventions.',
    message: 'Total: {amount, number, ::currency/EUR .00}',
    args: { amount: 1234.5 },
    locales: ['en', 'fr', 'de'],
  },
  {
    id: 'datetime',
    label: 'Date & time',
    note: 'date/time styles (short|medium|long|full) render calendar and clock per locale.',
    message: 'Published {when, date, long} at {when, time, short}',
    args: { when: '2026-01-15T09:30:00Z' },
    locales: ['en', 'de', 'ja'],
  },
  {
    id: 'escaping',
    label: 'Escaping braces',
    note: "Wrap literal ICU characters in apostrophes: '{' is a brace, '' is an apostrophe.",
    message: "Use '{'name'}' as a placeholder. It''s escaped.",
    args: {},
    locales: ['en'],
  },
];
