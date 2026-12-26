import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usersApi } from '@/api/users.api';
import { OwnerSelect } from '@/components/forms/OwnerSelect';
import { Input, Select } from '@/components/ui';
import { UNIT_TYPES } from '@/constants/enums';
import { useListOptions } from '@/hooks/useListOptions';

const OTHER = '__other__';

export function UnitTypeField({ value, onChange, required = true }) {
  const { t } = useTranslation();
  const types = useListOptions('unitTypes', UNIT_TYPES);
  const known = !value || types.values.includes(value);
  const [other, setOther] = useState(!known);
  return (
    <div className="space-y-2">
      <Select
        label={t('units.fields.type')}
        required={required}
        value={other ? OTHER : value}
        onChange={event => {
          const next = event.target.value;
          setOther(next === OTHER);
          onChange(next === OTHER ? '' : next);
        }}
        options={[
          ...types.values.map(type => ({
            value: type,
            label: t(`units.types.${type}`, { defaultValue: type }),
          })),
          ...(types.showOther ? [{ value: OTHER, label: t('units.otherType') }] : []),
        ]}
      />
      {other ? (
        <Input
          aria-label={t('units.otherTypeName')}
          placeholder={t('units.otherTypeName')}
          maxLength={50}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      ) : null}
    </div>
  );
}

export function useSiteOwners() {
  const [owners, setOwners] = useState({ loading: true, list: [] });
  useEffect(() => {
    usersApi
      .list({ role: 'OWNER', page: 1, limit: 100 })
      .then(result => setOwners({ loading: false, list: result.users }))
      .catch(() => setOwners({ loading: false, list: [] }));
  }, []);
  return owners;
}

export function UnitOwnerField({ owners, membershipId, onChange, hint }) {
  const { t } = useTranslation();
  const selected = owners.list.find(o => o.membershipId === membershipId);
  return (
    <OwnerSelect
      owners={owners.list}
      loading={owners.loading}
      value={selected?.id ?? ''}
      onChange={userId => onChange(owners.list.find(o => o.id === userId)?.membershipId ?? '')}
      label={t('units.fields.owner')}
      hint={hint}
    />
  );
}
