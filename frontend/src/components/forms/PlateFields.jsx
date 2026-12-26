import { useRef, useState } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PlateBadge } from '@/components/common/PlateBadge';
import { FormField, Input, useFieldIds } from '@/components/ui';
import { FIELD_CLASS } from '@/components/ui/FormField';
import { cn } from '@/utils/cn';
import { fieldError } from '@/utils/formErrors';
import { isPlateLetter, normalizeLetters, toWesternDigits } from '@/utils/plate';

export const PLATE_MAX = 4;
export const LETTERS_MAX = 3;
const ARABIC_LETTER = /[ء-غف-ي]/g;

export const toBoxes = (value = '') => {
  const chars = normalizeLetters(value).split('').slice(0, LETTERS_MAX);
  return [...chars, ...Array(LETTERS_MAX - chars.length).fill('')];
};
export const onlyPlateDigits = value =>
  toWesternDigits(value).replace(/\D/g, '').slice(0, PLATE_MAX);

// `anyLetter` is for banning a car: a foreign plate may carry letters Egypt does not use.
export function PlateLetterBoxes({
  value = '',
  onChange,
  invalid,
  label,
  required,
  error,
  hint,
  anyLetter = false,
}) {
  const { t } = useTranslation();
  const ids = useFieldIds();
  const refs = useRef([]);
  const [refused, setRefused] = useState('');
  const boxes = toBoxes(value);
  const filled = boxes.filter(Boolean).length;
  const emit = next => onChange(next.filter(Boolean).join(' '));
  const focus = index => refs.current[Math.max(0, Math.min(index, LETTERS_MAX - 1))]?.focus();

  const put = (index, text) => {
    const typed = text.match(ARABIC_LETTER) ?? [];
    const chars = anyLetter ? typed : typed.filter(isPlateLetter);
    setRefused(typed.filter(c => !chars.includes(c)).join(' '));
    if (!chars.length) return;
    const at = boxes[index] ? index : Math.min(index, filled);
    const next = [...boxes];
    chars.slice(0, LETTERS_MAX - at).forEach((c, i) => (next[at + i] = c));
    emit(next);
    focus(at + chars.length);
  };
  const clear = index => {
    const next = [...boxes];
    next[index] = '';
    emit(next);
  };
  const keyDown = (index, event) => {
    if (event.key !== 'Backspace') return;
    event.preventDefault();
    if (boxes[index]) clear(index);
    else if (index > 0) {
      clear(index - 1);
      focus(index - 1);
    }
  };

  return (
    <FormField
      ids={ids}
      label={label}
      required={required}
      error={refused ? t('cars.letterNotUsed', { letters: refused }) : error}
      hint={hint}
      className="w-auto shrink-0"
    >
      <div role="group" aria-label={label} dir="rtl" className="flex gap-2">
        {boxes.map((char, index) => (
          <input
            key={index}
            ref={el => (refs.current[index] = el)}
            id={index === 0 ? ids.id : undefined}
            aria-label={t('vehicles.fields.plateLetterN', { n: index + 1 })}
            aria-invalid={invalid || Boolean(error) || undefined}
            lang="ar"
            dir="rtl"
            autoComplete="off"
            className={cn(FIELD_CLASS, 'h-11 w-11 px-0 text-center text-lg font-bold')}
            value={char}
            onFocus={event => event.target.select()}
            onKeyDown={event => keyDown(index, event)}
            onPaste={event => {
              event.preventDefault();
              put(index, event.clipboardData.getData('text'));
            }}
            onChange={event => {
              const { value: raw } = event.target;
              if (!raw) return clear(index);
              put(index, raw.length > 1 && char ? raw.replace(char, '') : raw);
            }}
          />
        ))}
      </div>
    </FormField>
  );
}

export function PlateNumberInput({ value = '', onChange, ...props }) {
  return (
    <Input
      dir="ltr"
      inputMode="numeric"
      autoComplete="off"
      maxLength={PLATE_MAX}
      className="w-36 shrink-0"
      value={value}
      onChange={event => onChange(onlyPlateDigits(event.target.value))}
      {...props}
    />
  );
}

export function PlateFields({ control, errors, letters, numbers, conflict }) {
  const { t } = useTranslation();
  const empty = !letters && !numbers;

  return (
    <fieldset className="space-y-3">
      <div className="flex justify-center rounded-lg bg-subtle py-4">
        <PlateBadge
          size="lg"
          muted={empty}
          plateLetters={letters || 'أ ب ج'}
          plateNumbers={numbers || '1234'}
        />
      </div>
      <div className="flex items-start gap-3">
        <Controller
          name="plateNumbers"
          control={control}
          render={({ field }) => (
            <PlateNumberInput
              label={t('vehicles.fields.plateNumbers')}
              hint={t('vehicles.hints.plateNumbers')}
              required
              invalid={Boolean(conflict)}
              error={fieldError(t, errors.plateNumbers)}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
        <Controller
          name="plateLetters"
          control={control}
          render={({ field }) => (
            <PlateLetterBoxes
              label={t('vehicles.fields.plateLetters')}
              hint={t('vehicles.hints.plateLetters')}
              required
              invalid={Boolean(conflict)}
              error={fieldError(t, errors.plateLetters)}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </div>
      {conflict ? (
        <p role="alert" className="text-sm text-danger">
          {conflict}
        </p>
      ) : null}
    </fieldset>
  );
}
