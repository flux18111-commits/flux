'use client';

import { useState, type FormEvent } from 'react';
import {
  FIELD_DEFINITION_COLUMNS,
  FIELD_TYPES,
  MAX_GEO_IMPORT_BYTES,
  type FieldDefinitionDto,
  type FieldDefinitionFacetsDto,
  type FieldDefinitionImportResultDto,
} from '@flux/shared';
import { Drawer } from '@/components/drawer';
import { Field, FormStatus } from '@/components/field';
import { ImportResult } from '@/components/geo/geo-import';
import styles from '@/components/geo/geo.module.css';
import { RowMenu, RowMenuItem } from '@/components/row-menu';
import { toast } from '@/components/toaster';
import { useMutation } from '@/hooks/use-mutation';
import { apiFetch } from '@/lib/api';
import { formatBytes } from '@/lib/files';

/** Add, edit, activate and import for the field catalogue (super admin). */

const BASE = '/platform/field-definitions';
const title = (item: FieldDefinitionDto) => `${item.fieldId} ${item.name}`;

function FieldForm({
  item,
  facets,
}: {
  item?: FieldDefinitionDto;
  facets: FieldDefinitionFacetsDto;
}) {
  const { pending, error, fields, run } = useMutation();
  const [usages, setUsages] = useState(() =>
    (item?.usages ?? [{ module: '', functionalArea: '' }]).map((u, key) => ({ ...u, key })),
  );
  const id = (name: string) => `field-${item?.id ?? 'new'}-${name}`;

  const setUsage = (key: number, patch: { module?: string; functionalArea?: string }) =>
    setUsages((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const body = {
      name: text('name'),
      fieldType: text('fieldType'),
      source: text('source'),
      sourceReference: text('sourceReference') || null,
      usages: usages.map(({ module, functionalArea }) => ({ module, functionalArea })),
      ...(item && { isActive: data.get('isActive') === 'on' }),
    };
    await run(
      () =>
        apiFetch(item ? `${BASE}/${item.id}` : BASE, {
          method: item ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        }),
      { success: item ? `${title(item)} saved` : 'Field added' },
    );
  }

  const suggestions = (name: string, values: string[]) => (
    <datalist id={id(name)}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <Field label="Field Name" htmlFor={id('name')} error={fields.name}>
        <input
          className="input"
          id={id('name')}
          name="name"
          defaultValue={item?.name}
          maxLength={200}
          required
        />
      </Field>
      <Field label="Field Type" htmlFor={id('fieldType')} error={fields.fieldType}>
        <select
          className="select"
          id={id('fieldType')}
          name="fieldType"
          defaultValue={item?.fieldType ?? ''}
          required
        >
          <option value="" disabled>
            Choose…
          </option>
          {FIELD_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Source"
        htmlFor={id('source')}
        hint="Where the value comes from, e.g. User Input or Type Master"
        error={fields.source}
      >
        <input
          className="input"
          id={id('source')}
          name="source"
          list={id('sources')}
          defaultValue={item?.source}
          maxLength={80}
          required
        />
      </Field>
      <Field
        label="Source Reference"
        htmlFor={id('sourceReference')}
        hint="The master or category supplying the value, if any"
        error={fields.sourceReference}
      >
        <input
          className="input"
          id={id('sourceReference')}
          name="sourceReference"
          defaultValue={item?.sourceReference ?? ''}
          maxLength={200}
        />
      </Field>

      {usages.map((u, i) => (
        <fieldset key={u.key} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">
            {usages.length > 1 ? `Used in (${i + 1})` : 'Used in'}
          </legend>
          <Field label="Module" htmlFor={id(`module-${u.key}`)}>
            <input
              className="input"
              id={id(`module-${u.key}`)}
              list={id('modules')}
              value={u.module}
              onChange={(e) => setUsage(u.key, { module: e.target.value })}
              maxLength={80}
              required
            />
          </Field>
          <Field label="Functional Area" htmlFor={id(`area-${u.key}`)}>
            <input
              className="input"
              id={id(`area-${u.key}`)}
              list={id('areas')}
              value={u.functionalArea}
              onChange={(e) => setUsage(u.key, { functionalArea: e.target.value })}
              maxLength={120}
              required
            />
          </Field>
          {usages.length > 1 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setUsages((list) => list.filter((x) => x.key !== u.key))}
            >
              Remove this usage
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        onClick={() =>
          setUsages((list) => [
            ...list,
            { module: '', functionalArea: '', key: Math.max(...list.map((u) => u.key)) + 1 },
          ])
        }
      >
        Add another module or area
      </button>
      {suggestions('sources', facets.sources)}
      {suggestions('modules', facets.modules)}
      {suggestions('areas', facets.functionalAreas)}

      {item && (
        <label className="check">
          <input type="checkbox" name="isActive" defaultChecked={item.isActive} /> Active
        </label>
      )}
      <FormStatus error={error} fields={fields} />
      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? 'Saving…' : item ? 'Save' : 'Add field'}
        </button>
      </div>
    </form>
  );
}

export function AddFieldButton({ facets }: { facets: FieldDefinitionFacetsDto }) {
  return (
    <Drawer
      title="Add field"
      description="The Field ID is generated. Check the list first: a field already there only needs another module or area."
      label="Add field"
      buttonClassName="btn"
      icon="plus"
    >
      <FieldForm facets={facets} />
    </Drawer>
  );
}

/** A row's ⋮ menu. There is no delete: a Field ID is permanent. */
export function FieldActions({
  item,
  facets,
}: {
  item: FieldDefinitionDto;
  facets: FieldDefinitionFacetsDto;
}) {
  const action = useMutation();
  const name = title(item);

  const toggleActive = () =>
    action.run(
      () =>
        apiFetch(`${BASE}/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: !item.isActive }),
        }),
      { onSuccess: () => toast(`${name} ${item.isActive ? 'deactivated' : 'activated'}`) },
    );

  return (
    <RowMenu label={`Actions for ${name}`} error={action.error}>
      <Drawer title={`Edit ${name}`} label="Edit" icon="edit">
        <FieldForm item={item} facets={facets} />
      </Drawer>
      <RowMenuItem
        icon={item.isActive ? 'ban' : 'activate'}
        disabled={action.pending}
        onSelect={toggleActive}
      >
        {item.isActive ? 'Deactivate' : 'Activate'}
      </RowMenuItem>
    </RowMenu>
  );
}

const ACCEPT = [
  '.xlsx',
  '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
].join(',');
const n = (value: number) => value.toLocaleString('en');

export function FieldImportButton() {
  return (
    <Drawer
      title="Import field definitions"
      description="Upload an Excel workbook (.xlsx) or CSV. The file is checked first; nothing is saved until you import."
      label="Import"
      buttonClassName="btn btn-primary"
      icon="plus"
      size="xl"
    >
      <FieldImportForm />
    </Drawer>
  );
}

function FieldImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [result, setResult] = useState<FieldDefinitionImportResultDto | null>(null);
  const { pending, error, run } = useMutation();

  const send = async (dryRun: boolean) => {
    const query = new URLSearchParams({ dryRun: String(dryRun), name: file!.name });
    const response = await apiFetch<FieldDefinitionImportResultDto>(`${BASE}/import?${query}`, {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    return response.data;
  };

  const check = () => {
    if (!file) return setFileError('Choose a file to import');
    if (file.size > MAX_GEO_IMPORT_BYTES) {
      return setFileError(`Files can be at most ${formatBytes(MAX_GEO_IMPORT_BYTES)}`);
    }
    void run(() => send(true), { keepOpen: true, refresh: false, onSuccess: setResult });
  };

  const save = () =>
    run(() => send(false), {
      keepOpen: true,
      onSuccess: (r) => {
        setResult(r);
        toast(`Field definitions: ${n(r.created)} added, ${n(r.updated)} updated`);
      },
    });

  const toImport = result ? result.created + result.updated : 0;

  return (
    <div className="stack">
      <div>
        <p className="field-label" style={{ margin: '0 0 4px' }}>
          Columns, matched by header name (others are ignored)
        </p>
        <ul className={styles.columns}>
          {FIELD_DEFINITION_COLUMNS.map((c) => (
            <li key={c.key}>
              <strong>{c.label}</strong>
              {c.required ? ' (required)' : ''} <span className="muted">· {c.hint}</span>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: '0.86rem', margin: '6px 0 0' }}>
          One row per module and functional area: repeat the Field ID for a field used in several
          places. Imports add and change fields but never remove anything.
        </p>
      </div>

      <Field
        label="File"
        htmlFor="field-import-file"
        hint={
          file
            ? `${file.name} · ${formatBytes(file.size)}`
            : `.xlsx or .csv, up to ${formatBytes(MAX_GEO_IMPORT_BYTES)}. In a workbook, the first sheet with these columns is used.`
        }
        error={fileError}
      >
        <input
          id="field-import-file"
          className="input"
          type="file"
          accept={ACCEPT}
          disabled={pending}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setResult(null);
            setFileError(undefined);
          }}
        />
      </Field>

      <FormStatus error={error} />

      {result && <ImportResult result={result} what="field definitions" />}

      <div className={styles.actions}>
        {(!result || !result.dryRun) && (
          <button type="button" className="btn" disabled={pending || !file} onClick={check}>
            {pending ? 'Checking…' : result ? 'Check another file' : 'Check file'}
          </button>
        )}
        {result?.dryRun && (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pending || toImport === 0}
              onClick={save}
            >
              {pending
                ? 'Importing…'
                : `Import ${n(toImport)} field${toImport === 1 ? '' : 's'}` +
                  (result.errors ? ` · skip ${n(result.errors)} rows` : '')}
            </button>
            <button type="button" className="btn" disabled={pending} onClick={check}>
              Check again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
