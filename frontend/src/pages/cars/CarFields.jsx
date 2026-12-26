import { useState } from 'react';
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PlateBadge } from '@/components/common/PlateBadge';
import { Input } from '@/components/ui';
import { FIELD_CLASS, FormField, useFieldIds } from '@/components/ui/FormField';
import { CAR_BRANDS, CAR_COLOURS } from '@/constants/enums';
import { useListOptions } from '@/hooks/useListOptions';
import { PlateLetterBoxes, PlateNumberInput } from '@/components/forms/PlateFields';
import { cn } from '@/utils/cn';

const OTHER = '__other__';

export function PlateInputs({ value, onChange, anyLetter = false }) {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-medium text-ink">
        {t('cars.fields.plate')}
        <span aria-hidden="true" className="ms-0.5 text-danger">
          *
        </span>
      </legend>
      <div className="flex items-start gap-3">
        <PlateNumberInput
          label={t('vehicles.fields.plateNumbers')}
          placeholder={t('cars.numbersPh')}
          value={value.plateNumbers}
          onChange={plateNumbers => onChange({ ...value, plateNumbers })}
        />
        <PlateLetterBoxes
          label={t('vehicles.fields.plateLetters')}
          anyLetter={anyLetter}
          value={value.plateLetters}
          onChange={plateLetters => onChange({ ...value, plateLetters })}
        />
      </div>
      <p className="text-xs text-muted">{t('cars.plateHint')}</p>
      {anyLetter ? null : <p className="text-xs text-muted">{t('cars.plateLettersHint')}</p>}
    </fieldset>
  );
}

export function PlatePreview({ value, size }) {
  const empty = !value.plateLetters && !value.plateNumbers;
  return (
    <PlateBadge
      size={size}
      muted={empty}
      plateLetters={value.plateLetters || 'أ ب ج'}
      plateNumbers={value.plateNumbers || '1234'}
    />
  );
}

export function BrandInput({ value, onChange, required = false }) {
  const { t } = useTranslation();
  const brands = useListOptions('carBrands', CAR_BRANDS).values;
  return (
    <>
      <Input
        label={t('cars.fields.brand')}
        hint={t('cars.brandHint')}
        required={required}
        list="car-brands"
        placeholder={t('cars.brandPh')}
        maxLength={100}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      <datalist id="car-brands">
        {brands.map(b => (
          <option key={b} value={b} />
        ))}
      </datalist>
    </>
  );
}

// Stored colours are English names ("Dark Blue"), which are also CSS colour names; an unknown one shows an empty circle.
export function ColourDot({ value }) {
  return value ? (
    <span
      aria-hidden="true"
      className="inline-block size-4 shrink-0 rounded-full border border-field"
      style={{ backgroundColor: value.toLowerCase().replace(/\s/g, '') }}
    />
  ) : null;
}

export function ColourSelect({ value, onChange, required = false }) {
  const { t } = useTranslation();
  const ids = useFieldIds();
  const colours = useListOptions('carColours', CAR_COLOURS);
  const [other, setOther] = useState(Boolean(value) && !colours.values.includes(value));
  const name = c =>
    c === OTHER ? t('units.otherType') : c ? t(`cars.colours.${c}`, { defaultValue: c }) : t('cars.chooseColour');
  const selected = other ? OTHER : value;
  const row = c => (
    <>
      <ColourDot value={c === OTHER ? '' : c} />
      <span className="truncate">{name(c)}</span>
    </>
  );
  return (
    <div className="space-y-2">
      <FormField ids={ids} label={t('cars.fields.colour')} required={required}>
        <Listbox
          value={selected}
          onChange={next => {
            setOther(next === OTHER);
            onChange(next === OTHER ? '' : next);
          }}
        >
          <div className="relative">
            <ListboxButton id={ids.id} className={cn(FIELD_CLASS, 'flex items-center gap-2 text-start')}>
              {row(selected)}
              <ChevronDown aria-hidden="true" className="ms-auto size-4 shrink-0 text-faint" />
            </ListboxButton>
            <ListboxOptions className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-line bg-surface p-1 shadow-md outline-none">
              {['', ...colours.values, ...(colours.showOther ? [OTHER] : [])].map(c => (
                <ListboxOption
                  key={c}
                  value={c}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-ink data-[focus]:bg-subtle data-[selected]:font-semibold"
                >
                  {row(c)}
                </ListboxOption>
              ))}
            </ListboxOptions>
          </div>
        </Listbox>
      </FormField>
      {other ? (
        <div className="flex items-center gap-2">
          <Input
            aria-label={t('cars.otherColour')}
            placeholder={t('cars.otherColour')}
            maxLength={50}
            value={value}
            onChange={e => onChange(e.target.value)}
          />
          <ColourDot value={value} />
        </div>
      ) : null}
    </div>
  );
}
