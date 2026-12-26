const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plateLetters } = require('../src/validations/vehicle.validation');
const { normalizeLetters, splitPlateText } = require('../src/utils/plate');

const check = value => plateLetters.validate(value);

test('only the letters used on Egyptian plates are accepted', () => {
  for (const c of 'أابجدرسصطعفقلمنهويى')
    assert.equal(check(c).error, undefined, c);
  for (const c of 'تثحخذزشضظغكةءؤئ') assert.ok(check(c).error, c);
  assert.ok(check('ز ح ط').error);
});

test('the stretch mark in "هـ" is dropped, not counted as a letter', () => {
  assert.equal(check('د هـ و').value, 'د ه و');
  assert.equal(splitPlateText('د هـ و 5678').letters, 'د ه و');
});

test('both ways of typing alef and yeh match the same car', () => {
  const key = text => normalizeLetters(splitPlateText(text).letters);
  assert.equal(key('أ ب ج 1234'), key('ا ب ج 1234'));
  assert.equal(key('س ى ر 1234'), key('س ي ر 1234'));
  assert.notEqual(key('ا ب ج 1234'), key('ب ب ج 1234'));
});
