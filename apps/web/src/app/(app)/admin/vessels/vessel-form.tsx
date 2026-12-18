'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type {
  CountryOptionDto,
  CustomFieldDefinitionDto,
  PortDto,
  ReferenceItemDto,
  VesselDto,
} from '@flux/shared';
import { AddCustomField } from '@/components/add-custom-field';
import {
  ClientLinkFields,
  clientLinkPayload,
  type ClientLinkOptions,
} from '@/components/client-link-fields';
import { CustomFieldInputs, customFieldPayload } from '@/components/custom-field-inputs';
import { Field, FormStatus } from '@/components/field';
import { useFieldAccess } from '@/components/field-access';
import { SearchPicker } from '@/components/search-picker';
import { useMutation } from '@/hooks/use-mutation';
import { apiFetch } from '@/lib/api';

export interface VesselFormOptions {
  vesselTypes: ReferenceItemDto[];
  classificationSocieties: ReferenceItemDto[];
  /** Active countries, for the flag. */
  countries: CountryOptionDto[];
  customFields: CustomFieldDefinitionDto[];
  /** Offer "Add field" (custom-fields.create). */
  canAddFields: boolean;
}

/** Choices for a reference dropdown; keeps a vessel's current value even if it is now hidden. */
function choices(
  items: readonly { id: string; name: string }[],
  current: { id: string; name: string } | null | undefined,
): readonly { id: string; name: string }[] {
  return current && !items.some((i) => i.id === current.id)
    ? [{ id: current.id, name: current.name }, ...items]
    : items;
}

/** Create (no vessel) or edit (vessel given) form for the vessel master record. */
export function VesselForm({
  vessel,
  options,
  disabled,
  linkOptions,
}: {
  vessel?: VesselDto;
  options: VesselFormOptions;
  disabled?: boolean;
  /** Create mode only: optionally link the new vessel to a client and fleet. */
  linkOptions?: ClientLinkOptions | null;
}) {
  const router = useRouter();
  const [flagId, setFlagId] = useState(vessel?.flag?.id ?? '');
  // Field access (M26): view-only fields are disabled and not sent; hidden ones are left out.
  const access = useFieldAccess('vessel');
  const readOnly = (field: string) =>
    !access.canEdit(field) && (Boolean(vessel) || field !== 'name');
  const see = (field: string) => access.canSee(field);
  const { pending, error, fields, errorBody, success, run } = useMutation();
  const existing = (
    errorBody?.details as
      { existingVessel?: { id: string; code: string; name: string } } | undefined
  )?.existingVessel;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const v = (k: string) => String(data.get(k) ?? '').trim();
    const inputs = {
      name: 'name',
      imoNumber: 'imoNumber',
      previousName: 'previousName',
      callSign: 'callSign',
      vesselTypeId: 'vesselType',
      classificationSocietyId: 'classificationSociety',
      yearBuilt: 'yearBuilt',
      grossTonnage: 'grossTonnage',
      deadweight: 'deadweight',
      flagCountryId: 'flag',
      registryPortId: 'registryPort',
    } as const;
    const payload = {
      ...Object.fromEntries(
        Object.entries(inputs)
          .filter(([, field]) => !readOnly(field) && see(field))
          .map(([key]) => [key, v(key)]),
      ),
      ...(options.customFields.length > 0
        ? {
            customFields: customFieldPayload(
              data,
              options.customFields,
              'customFields',
              access.custom.canEdit,
            ),
          }
        : {}),
      ...(!vessel && linkOptions && clientLinkPayload(data, 'relationship.')
        ? { relationship: clientLinkPayload(data, 'relationship.') }
        : {}),
    };
    await run(
      () =>
        apiFetch<VesselDto>(vessel ? `/vessels/${vessel.id}` : '/vessels', {
          method: vessel ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        }),
      vessel
        ? { success: 'Saved.' }
        : {
            onSuccess: ({ data: created }) => router.push(`/admin/vessels/${created.id}`),
            refresh: false,
          },
    );
  }

  const text = (name: keyof VesselDto, label: string, hint?: string, type = 'text') =>
    see(name) ? (
      <Field
        label={label}
        htmlFor={name}
        hint={readOnly(name) ? 'View only' : hint}
        error={fields[name]}
      >
        <input
          className="input"
          id={name}
          name={name}
          type={type}
          defaultValue={(vessel?.[name] as string | number | null) ?? ''}
          disabled={disabled || readOnly(name)}
          required={name === 'name'}
        />
      </Field>
    ) : (
      <span />
    );

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <div className="grid-2">
        {text('name', 'Vessel name')}
        {text('imoNumber', 'IMO number', '7 digits, e.g. 9074729')}
      </div>
      {existing && (
        <p className="alert alert-warn" role="status">
          This ship is already registered as{' '}
          <Link href={`/admin/vessels/${existing.id}`}>
            {existing.code} {existing.name}
          </Link>
          . Open it instead of creating a duplicate.
        </p>
      )}
      <div className="grid-2">
        {text('previousName', 'Previous name')}
        {text('callSign', 'Call sign')}
      </div>
      <div className="grid-2">
        {see('vesselType') ? (
          <Field
            label="Vessel type"
            htmlFor="vesselTypeId"
            error={fields.vesselTypeId}
            hint={readOnly('vesselType') ? 'View only' : undefined}
          >
            <select
              className="select"
              id="vesselTypeId"
              name="vesselTypeId"
              defaultValue={vessel?.vesselType?.id ?? ''}
              disabled={disabled || readOnly('vesselType')}
            >
              <option value="">—</option>
              {choices(options.vesselTypes, vessel?.vesselType).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <span />
        )}
        {see('classificationSociety') ? (
          <Field
            label="Classification society"
            htmlFor="classificationSocietyId"
            error={fields.classificationSocietyId}
            hint={readOnly('classificationSociety') ? 'View only' : undefined}
          >
            <select
              className="select"
              id="classificationSocietyId"
              name="classificationSocietyId"
              defaultValue={vessel?.classificationSociety?.id ?? ''}
              disabled={disabled || readOnly('classificationSociety')}
            >
              <option value="">—</option>
              {choices(options.classificationSocieties, vessel?.classificationSociety).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <span />
        )}
      </div>
      <div className="grid-2">
        {text('yearBuilt', 'Year built', undefined, 'number')}
        {text('grossTonnage', 'Gross tonnage', undefined, 'number')}
      </div>
      <div className="grid-2">
        {text('deadweight', 'Deadweight (t)', undefined, 'number')}
        <span />
      </div>
      <div className="grid-2">
        {see('flag') ? (
          <Field
            label="Flag"
            htmlFor="flagCountryId"
            error={fields.flagCountryId}
            hint={readOnly('flag') ? 'View only' : undefined}
          >
            <select
              className="select"
              id="flagCountryId"
              name="flagCountryId"
              value={flagId}
              onChange={(e) => setFlagId(e.target.value)}
              disabled={disabled || readOnly('flag')}
            >
              <option value="">—</option>
              {choices(options.countries, vessel?.flag).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <span />
        )}
        {see('registryPort') ? (
          <Field
            label="Port of registry"
            htmlFor="registryPortId"
            hint={
              readOnly('registryPort')
                ? 'View only'
                : flagId
                  ? 'Ports in the flag country'
                  : 'Choose the flag first'
            }
            error={fields.registryPortId}
          >
            <SearchPicker<PortDto | NonNullable<VesselDto['registryPort']>>
              // A new flag starts a new choice: ports are listed per country.
              key={flagId}
              id="registryPortId"
              name="registryPortId"
              placeholder={flagId ? 'Search ports by name, city or code' : '—'}
              disabled={disabled || !flagId || readOnly('registryPort')}
              invalid={Boolean(fields.registryPortId)}
              initial={flagId === vessel?.flag?.id ? vessel.registryPort : null}
              path="/geo/ports"
              filters={`countryId=${flagId}`}
              labelOf={(p) => (p.code ? `${p.name} (${p.code})` : p.name)}
              primary={(p) => p.name}
              secondary={(p) =>
                [p.code, 'city' in p ? p.city : null].filter(Boolean).join(' · ') || '—'
              }
              listLabel="Ports"
              loadingText="Loading ports…"
              emptyText={(searched) =>
                searched
                  ? 'No active port matches this search.'
                  : 'No active ports in this country.'
              }
            />
          </Field>
        ) : (
          <span />
        )}
      </div>
      <CustomFieldInputs
        definitions={options.customFields}
        values={vessel?.customFields}
        fields={fields}
        disabled={disabled}
        action={options.canAddFields && !disabled && <AddCustomField entity="vessel" />}
        canEdit={access.custom.canEdit}
        canSee={access.custom.canSee}
      />
      {!vessel && linkOptions && (
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="card-title" style={{ marginBottom: 12 }}>
            Link to a client (optional)
          </legend>
          <ClientLinkFields
            options={linkOptions}
            fields={fields}
            prefix="relationship."
            required={false}
          />
        </fieldset>
      )}
      <FormStatus error={error} fields={fields} success={success} />
      {!disabled && (
        <div className="form-actions">
          <button className="btn btn-primary" type="submit" disabled={pending}>
            {pending ? 'Saving…' : vessel ? 'Save' : 'Create vessel'}
          </button>
        </div>
      )}
    </form>
  );
}
