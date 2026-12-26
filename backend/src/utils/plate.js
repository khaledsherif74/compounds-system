const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ARABIC_LETTER_PATTERN = /[\u0621-\u063A\u0641-\u064A]/g;
const DIGIT_PATTERN = /[0-9\u0660-\u0669]/g;

// The 17 letters on Egyptian plates, with both ways of typing alef and yeh.
const PLATE_LETTERS = 'أابجدرسصطعفقلمنهويى';
const PLATE_LETTERS_PATTERN = new RegExp(
  `^[${PLATE_LETTERS}0-9\\u0660-\\u0669](?:\\s?[${PLATE_LETTERS}0-9\\u0660-\\u0669])*$`,
);
// The stretch mark in "هـ", not a letter.
const TATWEEL = /\u0640/g;

const toWesternDigits = (str = '') => {
  return String(str).replace(/[٠-٩]/g, d =>
    String(ARABIC_INDIC_DIGITS.indexOf(d)),
  );
};

// For matching only: a camera or a person may type either form of alef or yeh.
const normalizeLetters = (letters = '') =>
  letters
    .replace(/[\s\u0640]+/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
const normalizeNumbers = (numbers = '') =>
  toWesternDigits(numbers).replace(/\s+/g, '');

const splitPlateText = (text = '') => {
  if (!text) return { letters: '', numbers: '' };

  const western = toWesternDigits(text);
  const letters = (western.match(ARABIC_LETTER_PATTERN) || []).join(' ');
  const numbers = (western.match(DIGIT_PATTERN) || []).join('');

  return { letters, numbers };
};

module.exports = {
  PLATE_LETTERS_PATTERN,
  TATWEEL,
  toWesternDigits,
  normalizeLetters,
  normalizeNumbers,
  splitPlateText,
};
