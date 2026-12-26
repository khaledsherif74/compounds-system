const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

// The 17 letters on Egyptian plates, with both ways of typing alef and yeh.
const PLATE_LETTERS = 'أابجدرسصطعفقلمنهويى';
export const isPlateLetter = char => PLATE_LETTERS.includes(char);

export const PLATE_LETTERS_PATTERN = new RegExp(
  `^[${PLATE_LETTERS}0-9\\u0660-\\u0669](?:\\s?[${PLATE_LETTERS}0-9\\u0660-\\u0669])*$`,
);

export const DIGITS_PATTERN = /^[0-9\u0660-\u0669]+$/;

export const toWesternDigits = (value = '') =>
  String(value).replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660));

export const toArabicIndicDigits = (value = '') =>
  String(value).replace(/[0-9]/g, digit => ARABIC_INDIC_DIGITS[Number(digit)]);

// \u0640 is the stretch mark in "هـ", not a letter.
export const normalizeLetters = (letters = '') => letters.replace(/[\s\u0640]+/g, '');

export const normalizeNumbers = (numbers = '') => toWesternDigits(numbers).replace(/\s+/g, '');

export const formatPlate = ({ plateLetters = '', plateNumbers = '' } = {}) =>
  `${toArabicIndicDigits(plateNumbers)} ${toArabicIndicDigits(plateLetters)}`.trim();

const ARABIC_LETTERS = /[\u0621-\u064A]/g;
const DIGITS = /[0-9\u0660-\u0669]/g;

export const splitPlateText = (text = '') => {
  if (!text) return { letters: '', numbers: '' };
  const western = toWesternDigits(text);
  return {
    letters: (western.match(ARABIC_LETTERS) || []).join(' '),
    numbers: (western.match(DIGITS) || []).join(''),
  };
};
