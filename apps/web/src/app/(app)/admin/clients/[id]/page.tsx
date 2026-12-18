import type { Metadata } from 'next';
import type {
  AuditLogDto,
  ClientDto,
  ClientNotificationRuleDto,
  CustomFieldDefinitionDto,
  FleetDto,
  PageMeta,
  PortalUserDto,
  ReferenceItemDto,
  VesselRelationshipDto,
} from '@flux/shared';
import { AuditTable } from '@/components/audit-table';
import { StatusBadge } from '@/components/badges';
import { Forbidden } from '@/components/forbidden';
import { ListTabs } from '@/components/list-tabs';
import { PageHeader } from '@/components/page-header';
import { Pagination, readParams } from '@/components/pagination';
import { entityFieldAccess } from '@/lib/field-access';
import { loadOrNotFound, sessionWithPermission } from '@/lib/server-api';
import { AssignVessels } from './assign-vessels';
import { ClientFleets, ClientVessels } from './client-fleets';
import { ClientNotifications } from './client-notifications';
import { ClientPortalUsers } from './client-portal-users';
import { Addresses, BillingParties, Contacts, Overview } from './client-tabs';

export const metadata: Metadata = { title: 'Client · FLUX' };

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, allowed } = await sessionWithPermission('clients.view');
  if (!allowed) return <Forbidden />;
  const { id } = await params;
  const permissions = session.access.permissions;
  const canManage = permissions.includes('clients.edit');
  // Field access (M26): sections the user's roles hide or make view only.
  const access = entityFieldAccess(session.access.fields, 'client');
  const section = (field: string) => (access.canSee(field) ? [field] : []);

  const tabs = [
    { key: 'overview', name: 'Overview' },
    ...section('addresses').map(() => ({ key: 'addresses', name: 'Addresses' })),
    ...section('contacts').map(() => ({ key: 'contacts', name: 'Contacts' })),
    ...section('billingParties').map(() => ({ key: 'billing', name: 'Billing Parties' })),
    { key: 'notifications', name: 'Notifications' },
    ...(session.modules.includes('vessels') && permissions.includes('vessels.view')
      ? [
          { key: 'vessels', name: 'Vessels' },
          { key: 'fleets', name: 'Fleets' },
        ]
      : []),
    ...(session.modules.includes('client-portal') && permissions.includes('users.view')
      ? [{ key: 'portal-users', name: 'Portal users' }]
      : []),
    ...(permissions.includes('audit-log.view') ? [{ key: 'audit', name: 'Audit' }] : []),
  ];
  const { tab: requested, page } = readParams(await searchParams, ['tab', 'page'] as const);
  const tab = tabs.find((t) => t.key === requested)?.key ?? 'overview';

  const { data: client } = await loadOrNotFound<ClientDto>(`/clients/${id}`);
  const customFields =
    tab === 'overview'
      ? (await loadOrNotFound<CustomFieldDefinitionDto[]>('/custom-fields?entity=client')).data
      : [];
  const linked =
    tab === 'vessels'
      ? await loadOrNotFound<VesselRelationshipDto[]>(
          `/clients/${id}/vessels?pageSize=20&page=${encodeURIComponent(page ?? '1')}`,
        )
      : null;
  const history =
    tab === 'audit'
      ? (await loadOrNotFound<AuditLogDto[]>(`/audit-logs?entityId=${id}&pageSize=50`)).data
      : [];

  return (
    <>
      <PageHeader
        title={client.name}
        description={
          <span className="row">
            <code>{client.code}</code>
            <StatusBadge status={client.status} />
            {client.tradingName && <span>Trading as {client.tradingName}</span>}
          </span>
        }
        back={{ href: '/admin/clients', label: 'Clients' }}
      />
      {!canManage && (
        <p className="alert" style={{ marginBottom: 16 }}>
          You can view this client but not change it.
        </p>
      )}
      <ListTabs basePath={`/admin/clients/${id}`} param="tab" active={tab} tabs={tabs} />
      {tab === 'overview' && (
        <Overview
          client={client}
          canManage={canManage}
          customFields={customFields}
          canAddFields={permissions.includes('custom-fields.create')}
        />
      )}
      {tab === 'addresses' && (
        <Addresses client={client} canManage={canManage && access.canEdit('addresses')} />
      )}
      {tab === 'contacts' && (
        <Contacts client={client} canManage={canManage && access.canEdit('contacts')} />
      )}
      {tab === 'billing' && (
        <BillingParties client={client} canManage={canManage && access.canEdit('billingParties')} />
      )}
      {tab === 'notifications' && (
        <ClientNotifications
          client={client}
          rules={
            (await loadOrNotFound<ClientNotificationRuleDto[]>(`/clients/${id}/notification-rules`))
              .data
          }
          canManage={canManage}
        />
      )}
      {linked && (
        <div className="stack">
          {permissions.includes('vessels.edit') && client.status === 'ACTIVE' && (
            <div className="actions-row">
              <AssignVessels
                client={client}
                relationshipTypes={
                  (
                    await loadOrNotFound<ReferenceItemDto[]>(
                      '/reference-data/vessel-relationship-type',
                    )
                  ).data
                }
              />
            </div>
          )}
          <ClientVessels relationships={linked.data} />
          <Pagination
            meta={linked.meta as PageMeta}
            basePath={`/admin/clients/${id}`}
            params={{ tab: 'vessels' }}
          />
        </div>
      )}
      {tab === 'fleets' && (
        <ClientFleets
          client={client}
          fleets={(await loadOrNotFound<FleetDto[]>(`/clients/${id}/fleets`)).data}
          canManage={permissions.includes('vessels.edit')}
        />
      )}
      {tab === 'portal-users' && (
        <ClientPortalUsers
          client={client}
          users={(await loadOrNotFound<PortalUserDto[]>(`/clients/${id}/portal-users`)).data}
          canManage={permissions.includes('users.edit')}
        />
      )}
      {tab === 'audit' && (
        <section className="card">
          <AuditTable entries={history} showEntity={false} linkEntities={false} />
        </section>
      )}
    </>
  );
}
