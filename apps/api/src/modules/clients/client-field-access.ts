import type { ClientDto, ClientSummaryDto } from '@flux/shared';
import type { AuthUser } from '../auth/auth.types';
import { redactCustomFields, redactFields } from '../auth/field-access';

/** Client fields a role can hide (M26), as they appear in the DTOs. */
const SUMMARY_FIELDS = [
  { field: 'tradingName', key: 'tradingName' },
  { field: 'email', key: 'email' },
  { field: 'phone', key: 'phone' },
  { field: 'contacts', key: 'primaryContact' },
] as const;

const DETAIL_FIELDS = [
  ...SUMMARY_FIELDS,
  { field: 'website', key: 'website' },
  { field: 'taxNumber', key: 'taxNumber' },
  { field: 'notes', key: 'notes' },
  { field: 'addresses', key: 'addresses', empty: [] },
  { field: 'contacts', key: 'contacts', empty: [] },
  { field: 'billingParties', key: 'billingParties', empty: [] },
] as const;

/** The client list as this user may see it: hidden fields are null. */
export function redactClientSummary(user: AuthUser, client: ClientSummaryDto): ClientSummaryDto {
  return redactFields(user, 'client', client, SUMMARY_FIELDS);
}

/** A client as this user may see it: hidden fields are null (sections empty). */
export function redactClient(user: AuthUser, client: ClientDto): ClientDto {
  const redacted = redactFields(user, 'client', client, DETAIL_FIELDS);
  return { ...redacted, customFields: redactCustomFields(user, 'client', client.customFields) };
}
