'use client';

import { useState, type FormEvent } from 'react';
import {
  LAB_MASTERS,
  MAX_GEO_IMPORT_BYTES,
  labMasterColumns,
  type LabMasterImportResultDto,
  type LabMasterItemDto,
  type LabMasterKind,
} from '@flux/shared';
import { Drawer } from '@/components/drawer';
import { Field, FormStatus } from '@/components/field';
import { ImportResult } from '@/components/geo/geo-import';
import styles from '@/components/geo/geo.module.css';
import { RowMenu, RowMenuItem, RowMenuSeparator } from '@/components/row-menu';
import { toast } from '@/components/toaster';
import { useMutation } from '@/hooks/use-mutation';
import { apiFetch } from '@/lib/api';
import { formatBytes } from '@/lib/files';

/**
 * Add, edit, activate, delete and import for the lab masters (super admin). One form serves
 * every master: its fields come from LAB_MASTERS. Deleting is refused by the API while a test
 * parameter uses the record; the reason shows next to the row's ⋮ menu.
 */

const path = (kind: LabMasterKind, id?: string) =>
  `/platform/lab-masters/${kind}${id ? `/${id}` : ''}`;

const title = (kind: LabMasterKind, item: Pick<LabMasterItemDto, 'code' | 'values'>) =>
  `${item.code} ${item.values[LAB_MASTERS[kind].titleField] ?? ''}`.trim();

function MasterForm({ kind, item }: { kind: LabMasterKind; item?: LabMasterItemDto }) {
  const config = LAB_MASTERS[kind];
  const { pending, error, fields, run } = useMutation();
  const id = (name: string) => `${kind}-${item?.id ?? 'new'}-${name}`;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const body: Record<string, unknown> = {};
    const code = text('code');
    if (code || item) body.code = code || item!.code;
    for (const f of config.fields) body[f.key] = text(f.key) || (f.required ? '' : null);
    if (item) body.isActive = data.get('isActive') === 'on';
    await run(
      () =>
        apiFetch(path(kind, item?.id), {
          method: item ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        }),
      { success: item ? `${title(kind, item)} saved` : `${config.singular} added` },
    );
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <Field
        label={config.codeLabel}
        htmlFor={id('code')}
        hint={item ? undefined : `Blank for the next free code (${config.codePrefix}-…)`}
        error={fields.code}
      >
        <input
          className="input"
          id={id('code')}
          name="code"
          defaultValue={item?.code}
          maxLength={20}
          autoCapitalize="characters"
          required={Boolean(item)}
        />
      </Field>
      {config.fields.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          htmlFor={id(f.key)}
          hint={f.options ? undefined : f.hint}
          error={fields[f.key]}
        >
          {f.options ? (
            <select
              className="select"
              id={id(f.key)}
              name={f.key}
              defaultValue={item?.values[f.key] ?? ''}
              required={f.required}
            >
              <option value="" disabled>
                Choose…
              </option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input"
              id={id(f.key)}
              name={f.key}
              defaultValue={item?.values[f.key] ?? ''}
              maxLength={f.max}
              required={f.required}
            />
          )}
        </Field>
      ))}
      {item && (
        <label className="check">
          <input type="checkbox" name="isActive" defaultChecked={item.isActive} /> Active
        </label>
      )}
      <FormStatus error={error} fields={fields} />
      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? 'Saving…' : item ? 'Save' : `Add ${config.singular}`}
        </button>
      </div>
    </form>
  );
}

export function AddMasterButton({ kind }: { kind: LabMasterKind }) {
  const config = LAB_MASTERS[kind];
  return (
    <Drawer
      title={`Add ${config.singular}`}
      label={`Add ${config.singular}`}
      buttonClassName="btn"
      icon="plus"
    >
      <MasterForm kind={kind} />
    </Drawer>
  );
}

/**
 * A row's ⋮ menu: Edit (in a drawer), Activate/Deactivate, and Delete while no test parameter
 * uses the record.
 */
export function MasterActions({ kind, item }: { kind: LabMasterKind; item: LabMasterItemDto }) {
  const action = useMutation();
  const name = title(kind, item);
  const itemPath = path(kind, item.id);

  const toggleActive = () =>
    action.run(
      () =>
        apiFetch(itemPath, { method: 'PATCH', body: JSON.stringify({ isActive: !item.isActive }) }),
      { onSuccess: () => toast(`${name} ${item.isActive ? 'deactivated' : 'activated'}`) },
    );

  const remove = () => {
    if (!window.confirm(`Delete ${name}? This cannot be undone.`)) return;
    void action.run(() => apiFetch<void>(itemPath, { method: 'DELETE' }), {
      onSuccess: () => toast(`${name} deleted`),
    });
  };

  return (
    <RowMenu label={`Actions for ${name}`} error={action.error}>
      <Drawer title={`Edit ${name}`} label="Edit" icon="edit">
        <MasterForm kind={kind} item={item} />
      </Drawer>
      <RowMenuItem
        icon={item.isActive ? 'ban' : 'activate'}
        disabled={action.pending}
        onSelect={toggleActive}
      >
        {item.isActive ? 'Deactivate' : 'Activate'}
      </RowMenuItem>
      {item.usage === 0 && (
        <>
          <RowMenuSeparator />
          <RowMenuItem icon="trash" danger disabled={action.pending} onSelect={remove}>
            Delete
          </RowMenuItem>
        </>
      )}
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

/** Import one master from a spreadsheet: check the file first, then import. */
export function MasterImportButton({ kind }: { kind: LabMasterKind }) {
  const config = LAB_MASTERS[kind];
  return (
    <Drawer
      title={`Import ${config.label.toLowerCase()}`}
      description="Upload an Excel workbook (.xlsx) or CSV. The file is checked first; nothing is saved until you import."
      label="Import"
      buttonClassName="btn btn-primary"
      icon="plus"
      size="xl"
    >
      <MasterImportForm key={kind} kind={kind} />
    </Drawer>
  );
}

function MasterImportForm({ kind }: { kind: LabMasterKind }) {
  const config = LAB_MASTERS[kind];
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [result, setResult] = useState<LabMasterImportResultDto | null>(null);
  const { pending, error, run } = useMutation();

  const send = async (dryRun: boolean) => {
    const query = new URLSearchParams({ dryRun: String(dryRun), name: file!.name });
    const response = await apiFetch<LabMasterImportResultDto>(`${path(kind)}/import?${query}`, {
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
        toast(`${config.label}: ${n(r.created)} added, ${n(r.updated)} updated`);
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
          {labMasterColumns(kind).map((c) => (
            <li key={c.key}>
              <strong>{c.label}</strong>
              {c.required ? ' (required)' : ''} <span className="muted">· {c.hint}</span>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: '0.86rem', margin: '6px 0 0' }}>
          A row with a {config.codeLabel} updates that record; a row without one updates the{' '}
          {config.singular} with the same {config.fields.find((f) => f.unique)?.label.toLowerCase()}
          , or is added with the next free code.
        </p>
      </div>

      <Field
        label="File"
        htmlFor={`${kind}-import-file`}
        hint={
          file
            ? `${file.name} · ${formatBytes(file.size)}`
            : `.xlsx or .csv, up to ${formatBytes(MAX_GEO_IMPORT_BYTES)}. In a workbook, the first sheet with these columns is used.`
        }
        error={fileError}
      >
        <input
          id={`${kind}-import-file`}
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

      {result && <ImportResult result={result} what={config.label.toLowerCase()} />}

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
                : `Import ${n(toImport)} row${toImport === 1 ? '' : 's'}` +
                  (result.errors ? ` · skip ${n(result.errors)}` : '')}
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
