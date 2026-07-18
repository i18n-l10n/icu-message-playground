import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, format, formatMessage, compile, ICUError } from '../src/icu.js';

// A non-breaking space slips into some Intl outputs; normalise for stable asserts.
const norm = (s) => s.replace(/ /g, ' ').replace(/ /g, ' ');
const fmt = (pattern, args, locale) => norm(formatMessage(pattern, args, locale));

test('plain text passes through untouched', () => {
  assert.equal(fmt('Hello, world!', {}, 'en'), 'Hello, world!');
});

test('simple argument substitution', () => {
  assert.equal(fmt('Hello, {name}!', { name: 'Ada' }, 'en'), 'Hello, Ada!');
});

test('multiple arguments and surrounding text', () => {
  assert.equal(
    fmt('{greeting}, {name}. Welcome.', { greeting: 'Hi', name: 'Lena' }, 'en'),
    'Hi, Lena. Welcome.',
  );
});

test('number formatting is locale-aware', () => {
  assert.equal(fmt('{n, number}', { n: 1234567.89 }, 'en'), '1,234,567.89');
  assert.equal(fmt('{n, number}', { n: 1234567.89 }, 'de'), '1.234.567,89');
  assert.equal(fmt('{n, number}', { n: 1234567.89 }, 'fr'), '1 234 567,89');
});

test('percent number style', () => {
  assert.equal(fmt('{p, number, percent}', { p: 0.42 }, 'en'), '42%');
});

test('currency number style defaults to USD', () => {
  assert.equal(fmt('{v, number, currency}', { v: 9.5 }, 'en'), '$9.50');
});

test('currency skeleton picks the currency and fraction digits', () => {
  assert.equal(fmt('{v, number, ::currency/EUR .00}', { v: 1200 }, 'de'), '1.200,00 €');
  assert.equal(fmt('{v, number, ::currency/JPY}', { v: 1200 }, 'ja'), '￥1,200');
});

test('fraction-digit skeleton .00 and .##', () => {
  assert.equal(fmt('{v, number, ::.00}', { v: 3 }, 'en'), '3.00');
  assert.equal(fmt('{v, number, ::.##}', { v: 3.14159 }, 'en'), '3.14');
});

test('compact and group-off skeletons', () => {
  assert.equal(fmt('{v, number, ::compact-short}', { v: 12000 }, 'en'), '12K');
  assert.equal(fmt('{v, number, ::group-off}', { v: 12000 }, 'en'), '12000');
});

test('integer number style truncates fraction', () => {
  assert.equal(fmt('{v, number, integer}', { v: 3.7 }, 'en'), '4');
});

test('date styles render for a fixed instant', () => {
  const when = Date.UTC(2026, 0, 15, 12, 0, 0);
  const en = fmt('{d, date, long}', { d: when }, 'en');
  assert.match(en, /January/);
  assert.match(en, /2026/);
  const de = fmt('{d, date, long}', { d: when }, 'de');
  assert.match(de, /Januar/);
});

test('time style renders hours and minutes', () => {
  const when = new Date('2026-01-15T09:05:00Z').getTime();
  const out = fmt('{t, time, short}', { t: when }, 'en');
  assert.match(out, /\d{1,2}:\d{2}/);
});

test('date accepts ISO string input', () => {
  const out = fmt('{d, date, medium}', { d: '2026-03-10T00:00:00Z' }, 'en');
  assert.match(out, /2026/);
});

test('English cardinal plural (one/other)', () => {
  const p = '{n, plural, one {# item} other {# items}}';
  assert.equal(fmt(p, { n: 1 }, 'en'), '1 item');
  assert.equal(fmt(p, { n: 5 }, 'en'), '5 items');
});

test('Polish plural uses one/few/many categories', () => {
  const p = '{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}';
  assert.equal(fmt(p, { n: 1 }, 'pl'), '1 plik');
  assert.equal(fmt(p, { n: 2 }, 'pl'), '2 pliki'); // few
  assert.equal(fmt(p, { n: 5 }, 'pl'), '5 plików'); // many
  assert.equal(fmt(p, { n: 22 }, 'pl'), '22 pliki'); // few again
});

test('Russian plural categories', () => {
  const p = '{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}';
  assert.equal(fmt(p, { n: 1 }, 'ru'), '1 файл');
  assert.equal(fmt(p, { n: 3 }, 'ru'), '3 файла'); // few
  assert.equal(fmt(p, { n: 11 }, 'ru'), '11 файлов'); // many
});

test('Arabic exercises all six plural categories', () => {
  const p =
    '{n, plural, zero {zero} one {one} two {two} few {few} many {many} other {other}}';
  assert.equal(fmt(p, { n: 0 }, 'ar'), 'zero');
  assert.equal(fmt(p, { n: 1 }, 'ar'), 'one');
  assert.equal(fmt(p, { n: 2 }, 'ar'), 'two');
  assert.equal(fmt(p, { n: 3 }, 'ar'), 'few');
  assert.equal(fmt(p, { n: 11 }, 'ar'), 'many');
  assert.equal(fmt(p, { n: 100 }, 'ar'), 'other');
});

test('exact =N match beats the plural category', () => {
  const p = '{n, plural, =0 {no messages} one {# message} other {# messages}}';
  assert.equal(fmt(p, { n: 0 }, 'en'), 'no messages');
  assert.equal(fmt(p, { n: 1 }, 'en'), '1 message');
});

test('plural offset adjusts # and category selection', () => {
  const p =
    '{n, plural, offset:1 =0 {nobody} =1 {just you} one {you and # other} other {you and # others}}';
  assert.equal(fmt(p, { n: 0 }, 'en'), 'nobody');
  assert.equal(fmt(p, { n: 1 }, 'en'), 'just you');
  assert.equal(fmt(p, { n: 2 }, 'en'), 'you and 1 other');
  assert.equal(fmt(p, { n: 5 }, 'en'), 'you and 4 others');
});

test('# is formatted with locale grouping', () => {
  const p = '{n, plural, other {# messages}}';
  assert.equal(fmt(p, { n: 1234 }, 'en'), '1,234 messages');
  assert.equal(fmt(p, { n: 1234 }, 'de'), '1.234 messages');
});

test('selectordinal produces ordinal suffixes', () => {
  const p =
    '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}';
  assert.equal(fmt(p, { n: 1 }, 'en'), '1st');
  assert.equal(fmt(p, { n: 2 }, 'en'), '2nd');
  assert.equal(fmt(p, { n: 3 }, 'en'), '3rd');
  assert.equal(fmt(p, { n: 4 }, 'en'), '4th');
  assert.equal(fmt(p, { n: 11 }, 'en'), '11th');
  assert.equal(fmt(p, { n: 21 }, 'en'), '21st');
});

test('selectordinal differs from cardinal for the same number', () => {
  const card = '{n, plural, one {one} other {other}}';
  const ord = '{n, selectordinal, one {one} two {two} few {few} other {other}}';
  assert.equal(fmt(card, { n: 2 }, 'en'), 'other');
  assert.equal(fmt(ord, { n: 2 }, 'en'), 'two');
});

test('select chooses the matching branch, falls back to other', () => {
  const p = '{gender, select, male {he} female {she} other {they}}';
  assert.equal(fmt(p, { gender: 'male' }, 'en'), 'he');
  assert.equal(fmt(p, { gender: 'female' }, 'en'), 'she');
  assert.equal(fmt(p, { gender: 'nonbinary' }, 'en'), 'they');
});

test('nested select + plural', () => {
  const p =
    '{gender, select, ' +
    'female {She has {count, plural, one {# follower} other {# followers}}} ' +
    'other {They have {count, plural, one {# follower} other {# followers}}}}';
  assert.equal(fmt(p, { gender: 'female', count: 1 }, 'en'), 'She has 1 follower');
  assert.equal(fmt(p, { gender: 'other', count: 3 }, 'en'), 'They have 3 followers');
});

test('nested plurals keep their own # value', () => {
  const p =
    '{a, plural, other {# outer {b, plural, other {# inner}}}}';
  assert.equal(fmt(p, { a: 2, b: 7 }, 'en'), '2 outer 7 inner');
});

test('apostrophe escaping of braces and pound', () => {
  assert.equal(fmt("'{' literal braces '}'", {}, 'en'), '{ literal braces }');
  assert.equal(fmt("{n, plural, other {'#' is a hash, # is the count}}", { n: 4 }, 'en'),
    '# is a hash, 4 is the count');
});

test('doubled apostrophe yields a single apostrophe', () => {
  assert.equal(fmt("it''s here", {}, 'en'), "it's here");
});

test('lone apostrophe before a normal char stays literal', () => {
  assert.equal(fmt("l'heure", {}, 'fr'), "l'heure");
});

test('compile reuses one AST across locales', () => {
  const f = compile('{n, plural, one {# file} other {# files}}');
  assert.equal(norm(f({ n: 1 }, 'en')), '1 file');
  assert.equal(norm(f({ n: 3 }, 'en')), '3 files');
});

test('format accepts a pre-parsed AST', () => {
  const ast = parse('Hi {name}');
  assert.equal(norm(format(ast, { name: 'Sam' }, 'en')), 'Hi Sam');
});

// --- error handling --------------------------------------------------------

/** Capture the error a thunk throws (assert.throws does not return it). */
function grab(fn) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('expected the function to throw');
}

test('unbalanced opening brace throws with an offset', () => {
  const err = grab(() => parse('Hello {name'));
  assert.ok(err instanceof ICUError);
  assert.equal(typeof err.offset, 'number');
});

test('unbalanced closing brace throws', () => {
  const err = grab(() => parse('Hello }'));
  assert.ok(err instanceof ICUError);
  assert.equal(err.offset, 6);
});

test('unknown argument type throws with a helpful message', () => {
  const err = grab(() => parse('{n, bogus, other {x}}'));
  assert.ok(err instanceof ICUError);
  assert.match(err.reason, /Unknown argument type 'bogus'/);
});

test('plural without other throws', () => {
  assert.throws(() => parse('{n, plural, one {x}}'), (e) => {
    assert.ok(e instanceof ICUError);
    assert.match(e.reason, /must include an 'other'/);
    return true;
  });
});

test('select without other throws', () => {
  assert.throws(() => parse('{g, select, male {x}}'), /must include an 'other'/);
});

test('missing argument at format time throws', () => {
  const ast = parse('Hi {name}');
  assert.throws(() => format(ast, {}, 'en'), /Missing argument: 'name'/);
});

test('non-numeric argument to number throws', () => {
  assert.throws(() => formatMessage('{n, number}', { n: 'abc' }, 'en'), /must be a number/);
});

test('invalid date argument throws', () => {
  assert.throws(() => formatMessage('{d, date}', { d: 'not-a-date' }, 'en'), /not a valid date/);
});

test('duplicate plural option throws', () => {
  assert.throws(() => parse('{n, plural, one {a} one {b} other {c}}'), /Duplicate 'one'/);
});

test('empty argument name throws', () => {
  assert.throws(() => parse('{, number}'), /Expected an argument name/);
});
