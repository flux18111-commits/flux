import {
  registrationFieldAccessKey,
  type BatchDto,
  type CustomFieldValues,
  type RegistrationFieldDto,
  type SampleDto,
} from '@flux/shared';
import type { AuthUser } from '../auth/auth.types';
import { assertCanEdit, type FieldChangeAttempt } from '../auth/field-access';

/**
 * Sample registration fields (M26): a role can make a service type's batch and sample fields
 * View only or Hidden (`<serviceTypeId>.<key>`).
 */
function restrictions(user: AuthUser, serviceTypeId: string) {
  const own = user.access.fields.sample;
  const level = (key: string) => own?.[registrationFieldAccessKey(serviceTypeId, key)];
  return {
    hidden: (key: string) => level(key) === 'hidden',
    editable: (key: string) => level(key) === undefined,
    any: Boolean(own),
  };
}

const visible = (values: CustomFieldValues, hidden: (key: string) => boolean) =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !hidden(key)));

export function redactSample(user: AuthUser, sample: SampleDto): SampleDto {
  const r = restrictions(user, sample.serviceType.id);
  if (!r.any) return sample;
  return {
    ...sample,
    values: visible(sample.values, r.hidden),
    batchValues: visible(sample.batchValues, r.hidden),
    fields: sample.fields.filter((f) => !r.hidden(f.key)),
  };
}

export function redactBatch(user: AuthUser, batch: BatchDto): BatchDto {
  const r = restrictions(user, batch.serviceType.id);
  if (!r.any) return batch;
  return {
    ...batch,
    values: visible(batch.values, r.hidden),
    fields: batch.fields.filter((f) => !r.hidden(f.key)),
    samples: batch.samples.map((s) => ({ ...s, values: visible(s.values, r.hidden) })),
  };
}

const filled = (value: unknown) => value !== undefined && value !== null && value !== '';

/** Refuses (403) values entered in registration fields the user's roles do not let them edit. */
export function assertCanFillRegistration(
  user: AuthUser,
  serviceTypeId: string,
  fields: readonly RegistrationFieldDto[],
  input: { batch: Record<string, unknown>; samples: Record<string, unknown>[] },
): void {
  const r = restrictions(user, serviceTypeId);
  if (!r.any) return;
  const attempts: FieldChangeAttempt[] = [];
  for (const f of fields) {
    if (r.editable(f.key)) continue;
    const field = registrationFieldAccessKey(serviceTypeId, f.key);
    if (f.scope === 'BATCH' && filled(input.batch[f.key])) {
      attempts.push({ field, path: `batch.${f.key}`, label: f.label });
    }
    if (f.scope === 'SAMPLE') {
      input.samples.forEach((values, i) => {
        if (filled(values[f.key])) {
          attempts.push({ field, path: `samples.${i}.${f.key}`, label: f.label });
        }
      });
    }
  }
  assertCanEdit(user, 'sample', attempts);
}
