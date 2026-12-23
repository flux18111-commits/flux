import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { PasswordCard } from '@/app/(app)/account/change-password-form';
import { PageHeader } from '@/components/page-header';
import { ThemeCard } from '@/components/theme-card';
import { requireSession } from '@/lib/server-api';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';

export const metadata: Metadata = { title: 'Account · FLUX' };

export default async function ClientAccountPage() {
  const { user, tenant, client } = await requireSession();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <>
      <PageHeader title="Account" description={`${user.name} · ${user.email}`} />
      <section className="card">
        <h2 className="card-title">Profile</h2>
        <dl className="grid-2" style={{ margin: 0 }}>
          <div>
            <dt className="muted">Company</dt>
            <dd style={{ margin: 0 }}>{client?.name}</dd>
          </div>
          <div>
            <dt className="muted">Laboratory</dt>
            <dd style={{ margin: 0 }}>{tenant?.name}</dd>
          </div>
        </dl>
      </section>
      <ThemeCard initialTheme={theme} />
      <PasswordCard />
    </>
  );
}
