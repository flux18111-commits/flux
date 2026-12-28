'use client';

import { useState, type FormEvent } from 'react';
import {
  FIELD_ACCESS_LEVELS,
  type FieldAccess,
  type FieldAccessCatalogueDto,
  type RoleDto,
} from '@flux/shared';
import { FormStatus } from '@/components/field';
import { useMutation } from '@/hooks/use-mutation';
import { apiFetch } from '@/lib/api';
import styles from './tabs.module.css';

type Levels = Record<string, FieldAccess>;
const id = (entity: string, field: string) => `${entity}|${field}`;

/**
 * Field Access tab (M26): per record type and field, Edit / View only / Hidden for this role.
 * Fields left on Edit are not stored. Only record types of modules the role has are shown.
 */
export function FieldAccessForm({
  role,
  catalogue,
  disabled,
  apiBase,
}: {
  role: RoleDto;
  catalogue: FieldAccessCatalogueDto;
  disabled: boolean;
  apiBase: string;
}) {
  const { pending, error, success, run } = useMutation();
  const [levels, setLevels] = useState<Levels>(() =>
    Object.fromEntries(role.fieldAccess.map((e) => [id(e.entity, e.field), e.access])),
  );
  const entities = catalogue.entities.filter(
    (e) => role.modules.includes(e.module) && e.groups.length > 0,
  );

  if (entities.length === 0) {
    return (
      <p className="muted" style={{ margin: 0 }}>
        Give this role the Clients, Vessels, Samples or Reports module in Module Access to set which
        fields it can edit.
      </p>
    );
  }

  const set = (key: string, level: FieldAccess) =>
    setLevels((current) => {
      const next = { ...current };
      if (level === 'edit') delete next[key];
      else next[key] = level;
      return next;
    });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = Object.entries(levels).map(([key, access]) => {
      const [entity, field] = key.split('|');
      return { entity, field, access };
    });
    await run(
      () =>
        apiFetch(`${apiBase}/${role.id}/field-access`, {
          method: 'PUT',
          body: JSON.stringify({ entries }),
        }),
      { success: 'Field access saved.' },
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="muted" style={{ marginTop: 0 }}>
        <strong>Edit</strong>: shown and changeable. <strong>View only</strong>: shown, cannot be
        changed. <strong>Hidden</strong>: not shown at all. When a user has several roles, the most
        permissive one wins for each field.
      </p>
      {entities.map((entity) => (
        <fieldset key={entity.key} className={styles.permissionGroup}>
          <legend>{entity.name}</legend>
          {entity.groups.map((group) => {
            const keys = group.fields.map((f) => id(entity.key, f.key));
            return (
              <div key={group.label} className={styles.matrixWrap} style={{ marginBottom: 12 }}>
                <table className={styles.matrix}>
                  <thead>
                    <tr>
                      <th scope="col">{group.label}</th>
                      {FIELD_ACCESS_LEVELS.map((level) => (
                        <th key={level.key} scope="col">
                          {disabled ? (
                            level.name
                          ) : (
                            <button
                              type="button"
                              className={styles.columnButton}
                              title={`Set every field in ${group.label} to ${level.name}`}
                              onClick={() =>
                                group.fields.forEach((f) => {
                                  if (f.levels.includes(level.key)) {
                                    set(id(entity.key, f.key), level.key);
                                  }
                                })
                              }
                            >
                              {level.name}
                            </button>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {group.fields.map((field, i) => {
                      const key = keys[i]!;
                      const current = levels[key] ?? 'edit';
                      return (
                        <tr key={field.key}>
                          <th scope="row">
                            {field.label}
                            {field.fieldId && (
                              <span className={styles.rowHint}>Field ID {field.fieldId}</span>
                            )}
                            {field.hint && <span className={styles.rowHint}>{field.hint}</span>}
                          </th>
                          {FIELD_ACCESS_LEVELS.map((level) =>
                            field.levels.includes(level.key) ? (
                              <td key={level.key}>
                                <input
                                  type="radio"
                                  name={key}
                                  aria-label={`${entity.name} › ${field.label}: ${level.name}`}
                                  checked={current === level.key}
                                  onChange={() => set(key, level.key)}
                                  disabled={disabled}
                                />
                              </td>
                            ) : (
                              <td key={level.key} className="muted" aria-label="Not available">
                                —
                              </td>
                            ),
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="stack" style={{ gap: 12 }}>
        <FormStatus error={error} success={success} />
        {!disabled && (
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
