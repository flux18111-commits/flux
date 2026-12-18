'use client';

import type { CustomFieldDefinitionDto, VesselDto } from '@flux/shared';
import { DetailList, DetailsCard, customFieldDetails } from '@/components/detail-list';
import { Drawer } from '@/components/drawer';
import { useFieldAccess } from '@/components/field-access';
import { VesselForm, type VesselFormOptions } from '../vessel-form';

const number = (value: number | null, unit = '') =>
  value === null ? null : `${value.toLocaleString('en-GB')}${unit}`;

/** The vessel's master record, read-only; editors change it in a drawer. */
export function VesselGeneral({
  vessel,
  options,
  customFields,
}: {
  vessel: VesselDto;
  /** Form choices; null when the user cannot edit. */
  options: VesselFormOptions | null;
  customFields: CustomFieldDefinitionDto[];
}) {
  const access = useFieldAccess('vessel');
  /** A detail row, unless the user's roles hide the field. */
  const shown = <T,>(field: string, item: T): T[] => (access.canSee(field) ? [item] : []);
  return (
    <DetailsCard
      title="General"
      edit={
        options && (
          <Drawer title={`Edit ${vessel.name}`} label="Edit" icon="edit" size="lg">
            <VesselForm vessel={vessel} options={options} />
          </Drawer>
        )
      }
    >
      <DetailList
        items={[
          { label: 'Vessel name', value: vessel.name },
          ...shown('imoNumber', { label: 'IMO number', value: vessel.imoNumber }),
          ...shown('previousName', { label: 'Previous name', value: vessel.previousName }),
          ...shown('callSign', { label: 'Call sign', value: vessel.callSign }),
          ...shown('vesselType', { label: 'Vessel type', value: vessel.vesselType?.name }),
          ...shown('classificationSociety', {
            label: 'Classification society',
            value: vessel.classificationSociety?.name,
          }),
          ...shown('yearBuilt', { label: 'Year built', value: vessel.yearBuilt }),
          ...shown('grossTonnage', { label: 'Gross tonnage', value: number(vessel.grossTonnage) }),
          ...shown('deadweight', { label: 'Deadweight', value: number(vessel.deadweight, ' t') }),
          ...shown('flag', { label: 'Flag', value: vessel.flag?.name }),
          ...shown('registryPort', {
            label: 'Port of registry',
            value:
              vessel.registryPort &&
              (vessel.registryPort.code
                ? `${vessel.registryPort.name} (${vessel.registryPort.code})`
                : vessel.registryPort.name),
          }),
          ...customFieldDetails(
            customFields.filter((d) => access.custom.canSee(d.key)),
            vessel.customFields,
          ),
        ]}
      />
    </DetailsCard>
  );
}
