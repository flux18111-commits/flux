'use client';

import { useRef, useState, type FormEvent } from 'react';
import {
  PARAMETER_TYPES,
  rangeLabel,
  type LabMasterOptionDto,
  type ParameterType,
  type ServiceTypeDto,
  type TestParameterDto,
} from '@flux/shared';
import { Badge } from '@/components/badges';
import { DataTable } from '@/components/data-table';
import { Drawer } from '@/components/drawer';
import { EditDialog } from '@/components/edit-dialog';
import { Field, FormStatus } from '@/components/field';
import { useMutation } from '@/hooks/use-mutation';
import { apiFetch } from '@/lib/api';

const typeName = (t: ParameterType) => PARAMETER_TYPES.find((x) => x.key === t)?.name ?? t;
const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

/** The global masters a test parameter picks its parameter, unit and method from (M27). */
export interface LabMasters {
  parameters: LabMasterOptionDto[];
  units: LabMasterOptionDto[];
  methods: LabMasterOptionDto[];
}

/** Options grouped by a field (a parameter's category, a unit's dimension). */
function grouped(items: LabMasterOptionDto[], by: string) {
  const groups = new Map<string, LabMasterOptionDto[]>();
  for (const item of items) {
    const key = item.values[by] ?? 'Other';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

/**
 * A master select. Keeps a linked record that has since been deactivated (not in the active
 * options) so saving the form does not unlink it.
 */
function MasterSelect({
  id,
  name,
  items,
  groupBy,
  label,
  current,
  onChange,
}: {
  id: string;
  name: string;
  items: LabMasterOptionDto[];
  groupBy?: string;
  label: (item: LabMasterOptionDto) => string;
  current: string | null;
  onChange?: (item: LabMasterOptionDto | undefined) => void;
}) {
  const option = (item: LabMasterOptionDto) => (
    <option key={item.id} value={item.id}>
      {item.code} · {label(item)}
    </option>
  );
  return (
    <select
      className="select"
      id={id}
      name={name}
      defaultValue={current ?? ''}
      onChange={(e) => onChange?.(items.find((i) => i.id === e.target.value))}
    >
      <option value="">Not linked</option>
      {current && !items.some((i) => i.id === current) && (
        <option value={current}>(inactive master record)</option>
      )}
      {groupBy
        ? grouped(items, groupBy).map(([group, list]) => (
            <optgroup key={group} label={group}>
              {list.map(option)}
            </optgroup>
          ))
        : items.map(option)}
    </select>
  );
}

function ParameterForm({
  serviceType,
  parameter,
  masters,
}: {
  serviceType: ServiceTypeDto;
  parameter?: TestParameterDto;
  masters: LabMasters;
}) {
  const { pending, error, fields, success, run } = useMutation();
  const [type, setType] = useState<ParameterType>(parameter?.type ?? 'NUMBER');
  const [unitLinked, setUnitLinked] = useState(Boolean(parameter?.labUnitId));
  const [methodLinked, setMethodLinked] = useState(Boolean(parameter?.labMethodId));
  const nameRef = useRef<HTMLInputElement>(null);
  /** The name the last chosen master parameter filled in (replaced when another is chosen). */
  const filledName = useRef<string | null>(null);
  const id = (f: string) => `${parameter ? `p-${parameter.id}` : 'p-new'}-${f}`;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = {
      name: text(data, 'name'),
      labParameterId: text(data, 'labParameterId') || null,
      labUnitId: text(data, 'labUnitId') || null,
      labMethodId: text(data, 'labMethodId') || null,
      fraction: text(data, 'fraction'),
      displayGroup: text(data, 'displayGroup'),
      ...(unitLinked ? {} : { unit: text(data, 'unit') }),
      ...(methodLinked ? {} : { method: text(data, 'method') }),
      required: data.get('required') === 'on',
      sortOrder: Number(data.get('sortOrder') || 0),
      ...(type === 'NUMBER'
        ? {
            decimals: text(data, 'decimals'),
            cautionMin: text(data, 'cautionMin'),
            cautionMax: text(data, 'cautionMax'),
            criticalMin: text(data, 'criticalMin'),
            criticalMax: text(data, 'criticalMax'),
          }
        : {}),
      ...(type === 'CHOICE'
        ? {
            options: text(data, 'options')
              .split('\n')
              .map((o) => o.trim())
              .filter(Boolean),
          }
        : {}),
      ...(parameter ? { isActive: data.get('isActive') === 'on' } : { type }),
    };
    await run(
      () =>
        apiFetch(
          parameter
            ? `/lab/parameters/${parameter.id}`
            : `/lab/service-types/${serviceType.id}/parameters`,
          {
            method: parameter ? 'PATCH' : 'POST',
            body: JSON.stringify(body),
          },
        ),
      {
        success: parameter ? 'Saved.' : undefined,
        onSuccess: () => {
          if (parameter) return;
          form.reset();
          setUnitLinked(false);
          setMethodLinked(false);
          filledName.current = null;
        },
      },
    );
  }
  const num = (
    name: 'cautionMin' | 'cautionMax' | 'criticalMin' | 'criticalMax',
    label: string,
  ) => (
    <Field label={label} htmlFor={id(name)} error={fields[name]}>
      <input
        className="input"
        id={id(name)}
        name={name}
        inputMode="decimal"
        defaultValue={parameter?.[name] ?? ''}
      />
    </Field>
  );

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <Field
        label="Parameter"
        htmlFor={id('labParameterId')}
        hint="From the global Parameter Master; the name below is how this service type shows it"
        error={fields.labParameterId}
      >
        <MasterSelect
          id={id('labParameterId')}
          name="labParameterId"
          items={masters.parameters}
          groupBy="category"
          label={(p) => p.values.name ?? p.code}
          current={parameter?.labParameterId ?? null}
          onChange={(p) => {
            const input = nameRef.current;
            if (!input || !p) return;
            if (!input.value.trim() || input.value === filledName.current) {
              input.value = p.values.name ?? '';
              filledName.current = input.value;
            }
          }}
        />
      </Field>
      <div className="grid-2">
        <Field
          label="Display name"
          htmlFor={id('name')}
          hint="Shown on results and reports"
          error={fields.name}
        >
          <input
            ref={nameRef}
            className="input"
            id={id('name')}
            name="name"
            defaultValue={parameter?.name}
          />
        </Field>
        <Field
          label="Type"
          htmlFor={id('type')}
          hint={parameter ? `Key ${parameter.key}; key and type are fixed` : undefined}
        >
          <select
            className="select"
            id={id('type')}
            value={type}
            disabled={Boolean(parameter)}
            onChange={(e) => setType(e.target.value as ParameterType)}
          >
            {PARAMETER_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Unit" htmlFor={id('labUnitId')} error={fields.labUnitId}>
          <MasterSelect
            id={id('labUnitId')}
            name="labUnitId"
            items={masters.units}
            groupBy="dimension"
            label={(u) => `${u.values.symbol} (${u.values.name})`}
            current={parameter?.labUnitId ?? null}
            onChange={(u) => setUnitLinked(Boolean(u))}
          />
        </Field>
        <Field label="Test method" htmlFor={id('labMethodId')} error={fields.labMethodId}>
          <MasterSelect
            id={id('labMethodId')}
            name="labMethodId"
            items={masters.methods}
            label={(m) => m.values.name ?? m.code}
            current={parameter?.labMethodId ?? null}
            onChange={(m) => setMethodLinked(Boolean(m))}
          />
        </Field>
      </div>
      {(!unitLinked || !methodLinked) && (
        <div className="grid-2">
          {!unitLinked ? (
            <Field
              label="Unit (not in the master)"
              htmlFor={id('unit')}
              hint="Free text, e.g. cSt"
              error={fields.unit}
            >
              <input
                className="input"
                id={id('unit')}
                name="unit"
                defaultValue={parameter?.unit ?? ''}
              />
            </Field>
          ) : (
            <span />
          )}
          {!methodLinked && (
            <Field
              label="Method (not in the master)"
              htmlFor={id('method')}
              hint="Free text, e.g. ASTM D445"
              error={fields.method}
            >
              <input
                className="input"
                id={id('method')}
                name="method"
                defaultValue={parameter?.method ?? ''}
              />
            </Field>
          )}
        </div>
      )}
      <div className="grid-2">
        <Field
          label="Fraction / condition"
          htmlFor={id('fraction')}
          hint="e.g. Dissolved, Total, Recoverable"
          error={fields.fraction}
        >
          <input
            className="input"
            id={id('fraction')}
            name="fraction"
            defaultValue={parameter?.fraction ?? ''}
            list={id('fractions')}
          />
          <datalist id={id('fractions')}>
            {['Dissolved', 'Total', 'Recoverable', 'Unfiltered', 'Filtered'].map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Field>
        <Field
          label="Display group"
          htmlFor={id('displayGroup')}
          hint="Heading on results, e.g. Wear metals"
          error={fields.displayGroup}
        >
          <input
            className="input"
            id={id('displayGroup')}
            name="displayGroup"
            defaultValue={parameter?.displayGroup ?? ''}
          />
        </Field>
      </div>
      {type === 'NUMBER' && (
        <>
          <Field
            label="Decimal places"
            htmlFor={id('decimals')}
            hint="0–6; empty for any"
            error={fields.decimals}
          >
            <input
              className="input"
              id={id('decimals')}
              name="decimals"
              type="number"
              min={0}
              max={6}
              defaultValue={parameter?.decimals ?? ''}
              style={{ maxWidth: 140 }}
            />
          </Field>
          <fieldset className="check-group">
            <legend>Limits (acceptable range; outside is flagged)</legend>
            <div className="grid-2">
              {num('cautionMin', 'Caution below')}
              {num('cautionMax', 'Caution above')}
            </div>
            <div className="grid-2">
              {num('criticalMin', 'Critical below')}
              {num('criticalMax', 'Critical above')}
            </div>
          </fieldset>
        </>
      )}
      {type === 'CHOICE' && (
        <Field label="Choices" htmlFor={id('options')} hint="One per line" error={fields.options}>
          <textarea
            className="textarea"
            id={id('options')}
            name="options"
            rows={4}
            defaultValue={parameter?.options.join('\n')}
          />
        </Field>
      )}
      <div className="grid-2">
        <Field label="Sort order" htmlFor={id('sort')}>
          <input
            className="input"
            id={id('sort')}
            name="sortOrder"
            type="number"
            min={0}
            defaultValue={parameter?.sortOrder ?? 0}
          />
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" name="required" defaultChecked={parameter?.required} /> Required
        before results can be completed
      </label>
      {parameter && (
        <label className="check">
          <input type="checkbox" name="isActive" defaultChecked={parameter.isActive} /> Active
        </label>
      )}
      <FormStatus error={error} fields={fields} success={success} />
      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? 'Saving…' : parameter ? 'Save' : 'Add parameter'}
        </button>
      </div>
    </form>
  );
}

function limitsLabel(p: TestParameterDto): string {
  const caution = rangeLabel(p.cautionMin, p.cautionMax);
  const critical = rangeLabel(p.criticalMin, p.criticalMax);
  return [caution && `normal ${caution}`, critical && `critical outside ${critical}`]
    .filter(Boolean)
    .join(' · ');
}

export function Parameters({
  serviceType,
  canManage,
  masters,
}: {
  serviceType: ServiceTypeDto;
  canManage: boolean;
  masters: LabMasters;
}) {
  const parameterCode = new Map(masters.parameters.map((p) => [p.id, p.code]));
  return (
    <div className="stack">
      {canManage && (
        <div className="actions-row">
          <Drawer
            title="Add a test parameter"
            label="Add parameter"
            buttonClassName="btn btn-primary"
            icon="plus"
          >
            <ParameterForm serviceType={serviceType} masters={masters} />
          </Drawer>
        </div>
      )}
      <DataTable
        label="Test parameters"
        rows={serviceType.parameters}
        rowKey={(p) => p.id}
        empty="No test parameters yet. Results are entered against these."
        rowClassName={(p) => (p.isActive ? undefined : 'row-muted')}
        columns={[
          {
            header: 'Parameter',
            primary: true,
            cell: (p) => (
              <>
                {p.name}
                {p.fraction ? ` (${p.fraction})` : ''}{' '}
                {p.required && <Badge tone="brand">Required</Badge>}{' '}
                {!p.isActive && <Badge>Inactive</Badge>}
                <span className="cell-sub">
                  <code>{p.key}</code>
                  {p.labParameterId && (
                    <>
                      {' '}
                      · <code>{parameterCode.get(p.labParameterId) ?? 'inactive master'}</code>
                    </>
                  )}
                  {p.method ? ` · ${p.method}` : ''}
                  {p.displayGroup ? ` · ${p.displayGroup}` : ''}
                </span>
              </>
            ),
          },
          {
            header: 'Type',
            cell: (p) => (
              <>
                {typeName(p.type)}
                {p.unit && <span className="cell-sub">{p.unit}</span>}
                {p.type === 'CHOICE' && <span className="cell-sub">{p.options.join(', ')}</span>}
              </>
            ),
          },
          { header: 'Limits', cell: (p) => limitsLabel(p) || <span className="muted">None</span> },
          ...(canManage
            ? [
                {
                  header: 'Actions',
                  actions: true,
                  cell: (p: TestParameterDto) => (
                    <EditDialog title={`Edit ${p.name}`}>
                      <ParameterForm serviceType={serviceType} parameter={p} masters={masters} />
                    </EditDialog>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
