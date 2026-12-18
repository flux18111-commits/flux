'use client';

import type { ClientDto, CustomFieldDefinitionDto } from '@flux/shared';
import { AddCustomField } from '@/components/add-custom-field';
import { CustomFieldInputs, customFieldPayload } from '@/components/custom-field-inputs';
import { Field } from '@/components/field';
import { useFieldAccess } from '@/components/field-access';
import type { EntityFieldAccess } from '@/lib/field-access';

/** Client master fields, shared by the New client form and the Overview tab. */
export function ClientFields({
  client,
  fields,
  disabled,
  customFields = [],
  canAddFields,
}: {
  client?: ClientDto;
  fields: Record<string, string>;
  disabled?: boolean;
  /** Active custom field definitions for clients. */
  customFields?: CustomFieldDefinitionDto[];
  /** Offer "Add field" (custom-fields.create). */
  canAddFields?: boolean;
}) {
  const access = useFieldAccess('client');
  // On create the name is always filled in; other view-only fields stay empty.
  const readOnly = (name: string) => !access.canEdit(name) && (Boolean(client) || name !== 'name');
  const input = (name: keyof ClientDto, label: string, type = 'text', hint?: string) =>
    access.canSee(name) && (
      <Field
        label={label}
        htmlFor={name}
        error={fields[name]}
        hint={readOnly(name) ? 'View only' : hint}
      >
        <input
          className="input"
          id={name}
          name={name}
          type={type}
          defaultValue={(client?.[name] as string | null) ?? ''}
          disabled={disabled || readOnly(name)}
          required={name === 'name'}
        />
      </Field>
    );
  return (
    <>
      {input('name', 'Company name')}
      {input('tradingName', 'Trading name', 'text', 'If different from the company name')}
      <div className="grid-2">
        {input('email', 'Email', 'email')}
        {input('phone', 'Phone', 'tel')}
      </div>
      <div className="grid-2">
        {input('website', 'Website', 'url', 'e.g. https://example.com')}
        {input('taxNumber', 'Tax / VAT number')}
      </div>
      {access.canSee('notes') && (
        <Field
          label="Notes"
          htmlFor="notes"
          error={fields.notes}
          hint={readOnly('notes') ? 'View only' : undefined}
        >
          <textarea
            className="textarea"
            id="notes"
            name="notes"
            rows={3}
            defaultValue={client?.notes ?? ''}
            disabled={disabled || readOnly('notes')}
          />
        </Field>
      )}
      <CustomFieldInputs
        definitions={customFields}
        values={client?.customFields}
        fields={fields}
        disabled={disabled}
        action={canAddFields && <AddCustomField entity="client" />}
        canEdit={access.custom.canEdit}
        canSee={access.custom.canSee}
      />
    </>
  );
}

const CLIENT_INPUTS = [
  'name',
  'tradingName',
  'email',
  'phone',
  'website',
  'taxNumber',
  'notes',
] as const;

/** The form's values; fields the user's roles make view-only or hidden are not sent. */
export function clientPayload(
  data: FormData,
  customFields: CustomFieldDefinitionDto[] = [],
  access?: EntityFieldAccess,
  creating = false,
) {
  const value = (key: string) => String(data.get(key) ?? '');
  const sendable = (key: string) => !access || access.canEdit(key) || (creating && key === 'name');
  return {
    ...Object.fromEntries(CLIENT_INPUTS.filter(sendable).map((key) => [key, value(key)])),
    ...(customFields.length > 0
      ? {
          customFields: customFieldPayload(
            data,
            customFields,
            'customFields',
            access?.custom.canEdit,
          ),
        }
      : {}),
  } as { name?: string } & Record<string, unknown>;
}
