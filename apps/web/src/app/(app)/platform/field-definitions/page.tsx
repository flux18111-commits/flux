import type { Metadata } from 'next';
import type { FieldDefinitionDto, FieldDefinitionFacetsDto, PageMeta } from '@flux/shared';
import { ActiveBadge } from '@/components/badges';
import { DataTable } from '@/components/data-table';
import {
  AddFieldButton,
  FieldActions,
  FieldImportButton,
} from '@/components/field-definitions/field-definition-forms';
import { Forbidden } from '@/components/forbidden';
import { PageHeader } from '@/components/page-header';
import { Pagination, readParams } from '@/components/pagination';
import { loadOrNotFound, requireSession } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Field definitions · FLUX' };

const BASE = '/platform/field-definitions';
const none = <span className="muted">—</span>;

/** The central field catalogue (super admin), shown as its 8-column grid. */
export default async function FieldDefinitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSession();
  if (!session.user.isPlatformAdmin) return <Forbidden />;

  const params = readParams(await searchParams, ['q', 'module', 'status', 'page'] as const);
  const query = new URLSearchParams({ pageSize: '50' });
  for (const key of ['q', 'module', 'status', 'page'] as const) {
    if (params[key]) query.set(key, params[key]!);
  }
  const [{ data, meta }, { data: facets }] = await Promise.all([
    loadOrNotFound<FieldDefinitionDto[]>(`${BASE}?${query}`),
    loadOrNotFound<FieldDefinitionFacetsDto>(`${BASE}/facets`),
  ]);

  /** One unwrapped line per usage, so each module stays beside its area. */
  const usageLines = (item: FieldDefinitionDto, key: 'module' | 'functionalArea') =>
    item.usages.map((u) => (
      <div key={`${u.module}|${u.functionalArea}`} style={{ whiteSpace: 'nowrap' }}>
        {u[key]}
      </div>
    ));

  return (
    <>
      <PageHeader
        title="Field definitions"
        description="The central field catalogue shared by every organisation. A field used in several places keeps one Field ID. Roles’ Field Access shows these names and IDs for the fields FLUX enforces."
        actions={
          <>
            <AddFieldButton facets={facets} />
            <FieldImportButton />
          </>
        }
      />
      <div className="stack">
        <form className="toolbar" role="search">
          <input
            className="input"
            name="q"
            placeholder="Search by name, Field ID, area or source"
            defaultValue={params.q}
            aria-label="Search field definitions"
          />
          <select
            className="select"
            name="module"
            defaultValue={params.module ?? ''}
            aria-label="Module"
            style={{ maxWidth: 240 }}
          >
            <option value="">All modules</option>
            {facets.modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            className="select"
            name="status"
            defaultValue={params.status ?? ''}
            aria-label="Status"
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <button className="btn" type="submit">
            Filter
          </button>
        </form>
        <DataTable
          label="Field definitions"
          rows={data}
          rowKey={(item) => item.id}
          empty="No field definitions found. Add one or import a list."
          columns={[
            { header: 'Field ID', cell: (item) => <code>{item.fieldId}</code> },
            { header: 'Field Name', primary: true, cell: (item) => item.name },
            { header: 'Module', cell: (item) => usageLines(item, 'module') },
            { header: 'Functional Area', cell: (item) => usageLines(item, 'functionalArea') },
            { header: 'Field Type', cell: (item) => item.fieldType },
            { header: 'Source', cell: (item) => item.source },
            { header: 'Source Reference', cell: (item) => item.sourceReference ?? none },
            { header: 'Active', cell: (item) => <ActiveBadge active={item.isActive} /> },
            {
              header: 'Actions',
              actions: true,
              cell: (item) => <FieldActions item={item} facets={facets} />,
            },
          ]}
        />
        <Pagination
          meta={meta as PageMeta}
          basePath={BASE}
          params={{ ...params, page: undefined }}
        />
      </div>
    </>
  );
}
