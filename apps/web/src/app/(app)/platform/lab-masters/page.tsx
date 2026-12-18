import type { Metadata } from 'next';
import {
  LAB_MASTERS,
  LAB_MASTER_KINDS,
  type LabMasterItemDto,
  type LabMasterKind,
  type PageMeta,
} from '@flux/shared';
import { ActiveBadge } from '@/components/badges';
import { DataTable } from '@/components/data-table';
import { Forbidden } from '@/components/forbidden';
import {
  AddMasterButton,
  MasterActions,
  MasterImportButton,
} from '@/components/lab-masters/lab-master-forms';
import { ListTabs } from '@/components/list-tabs';
import { PageHeader } from '@/components/page-header';
import { Pagination, readParams } from '@/components/pagination';
import { loadOrNotFound, requireSession } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Units & parameters · FLUX' };

const BASE = '/platform/lab-masters';
const TABS = LAB_MASTER_KINDS.map((kind) => ({ key: kind, name: LAB_MASTERS[kind].label }));
const none = <span className="muted">—</span>;

/**
 * Units, parameters, test methods and operators (super admin): global lab masters shared by
 * every organisation. A service type's test parameters pick the parameter, method and unit from
 * here; display names, groups, fractions and limits stay on the test parameter.
 */
export default async function LabMastersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSession();
  if (!session.user.isPlatformAdmin) return <Forbidden />;

  const params = readParams(await searchParams, [
    'tab',
    'q',
    'status',
    'category',
    'page',
  ] as const);
  const kind: LabMasterKind = LAB_MASTER_KINDS.find((k) => k === params.tab) ?? LAB_MASTER_KINDS[0];
  const config = LAB_MASTERS[kind];

  const query = new URLSearchParams({ pageSize: '50' });
  for (const key of ['q', 'status', 'page'] as const) if (params[key]) query.set(key, params[key]!);
  if (kind === 'parameters' && params.category) query.set('category', params.category);
  const [{ data, meta }, categories] = await Promise.all([
    loadOrNotFound<LabMasterItemDto[]>(`/platform/lab-masters/${kind}?${query}`),
    kind === 'parameters'
      ? loadOrNotFound<string[]>('/platform/lab-masters/parameters/categories').then((r) => r.data)
      : Promise.resolve([]),
  ]);
  const linked = kind === 'parameters' || kind === 'units' || kind === 'test-methods';

  return (
    <>
      <PageHeader
        title="Units & parameters"
        description="Global lab masters shared by every organisation: parameters, units and test methods that service types' test parameters pick from, and the operators used in calculations and limits."
        actions={
          <>
            <AddMasterButton kind={kind} />
            <MasterImportButton kind={kind} />
          </>
        }
      />
      <div className="stack">
        <ListTabs basePath={BASE} param="tab" active={kind} tabs={TABS} />
        <form className="toolbar" role="search">
          <input type="hidden" name="tab" value={kind} />
          <input
            className="input"
            name="q"
            placeholder={`Search ${config.label.toLowerCase()}`}
            defaultValue={params.q}
            aria-label={`Search ${config.label.toLowerCase()}`}
          />
          {kind === 'parameters' && (
            <select
              className="select"
              name="category"
              defaultValue={params.category ?? ''}
              aria-label="Category"
              style={{ maxWidth: 240 }}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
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
          label={config.label}
          rows={data}
          rowKey={(item) => item.id}
          empty={`No ${config.label.toLowerCase()} found. Add one or import a list.`}
          columns={[
            { header: config.codeLabel, cell: (item) => <code>{item.code}</code> },
            ...config.fields.map((f, i) => ({
              header: f.label,
              primary: i === 0,
              cell: (item: LabMasterItemDto) => item.values[f.key] ?? none,
            })),
            ...(linked
              ? [
                  {
                    header: 'Test parameters',
                    cell: (item: LabMasterItemDto) =>
                      item.usage > 0 ? item.usage.toLocaleString('en') : none,
                  },
                ]
              : []),
            { header: 'Status', cell: (item) => <ActiveBadge active={item.isActive} /> },
            {
              header: 'Actions',
              actions: true,
              cell: (item) => <MasterActions kind={kind} item={item} />,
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
