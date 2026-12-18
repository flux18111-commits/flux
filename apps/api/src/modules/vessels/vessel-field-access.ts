import type { VesselDto, VesselSummaryDto } from '@flux/shared';
import type { AuthUser } from '../auth/auth.types';
import { redactCustomFields, redactFields } from '../auth/field-access';

/** Input key → field access key (M26). */
export const VESSEL_INPUT_FIELDS = {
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
export type VesselInputKey = keyof typeof VESSEL_INPUT_FIELDS;
export const VESSEL_INPUT_KEYS = Object.keys(VESSEL_INPUT_FIELDS) as VesselInputKey[];

const SUMMARY_FIELDS = [
  { field: 'imoNumber', key: 'imoNumber' },
  { field: 'vesselType', key: 'vesselType' },
  { field: 'flag', key: 'flag' },
] as const;

const DETAIL_FIELDS = [
  ...SUMMARY_FIELDS,
  { field: 'previousName', key: 'previousName' },
  { field: 'callSign', key: 'callSign' },
  { field: 'classificationSociety', key: 'classificationSociety' },
  { field: 'yearBuilt', key: 'yearBuilt' },
  { field: 'grossTonnage', key: 'grossTonnage' },
  { field: 'deadweight', key: 'deadweight' },
  { field: 'registryPort', key: 'registryPort' },
] as const;

export function redactVesselSummary(user: AuthUser, vessel: VesselSummaryDto): VesselSummaryDto {
  return redactFields(user, 'vessel', vessel, SUMMARY_FIELDS);
}

export function redactVessel(user: AuthUser, vessel: VesselDto): VesselDto {
  const redacted = redactFields(user, 'vessel', vessel, DETAIL_FIELDS);
  return { ...redacted, customFields: redactCustomFields(user, 'vessel', vessel.customFields) };
}
