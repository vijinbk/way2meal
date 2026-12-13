'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Card, Muted, PageTitle, buttonClass } from '@/components/ui';
import { t } from '@/i18n';
import { authPost } from '@/lib/api';
import { useConfig, useProfile } from '@/lib/queries';
import { whatsappLink } from '@/lib/site';

export default function ProfilePage() {
  const profile = useProfile();
  const config = useConfig();
  const [leaving, setLeaving] = useState(false);

  const signOut = async () => {
    setLeaving(true);
    await authPost('/logout').catch(() => undefined);
    // Full navigation on purpose: drops every cached query from this session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/');
  };

  return (
    <div className="flex flex-col gap-5">
      <PageTitle>{profile.data?.name ?? t('tabs.profile')}</PageTitle>
      <Card>
        <div>
          <Muted>{t('profile.phone')}</Muted>
          <p className="text-lg font-semibold">{profile.data?.phone}</p>
        </div>
        {profile.data?.email && <p className="text-ink-soft">{profile.data.email}</p>}
        {profile.data?.dietaryNote && <Muted>{profile.data.dietaryNote}</Muted>}
      </Card>
      <div className="flex flex-col gap-3">
        <Link href="/app/addresses" className={buttonClass('secondary', 'justify-start')}>
          {t('profile.addresses')}
        </Link>
        <a
          href={whatsappLink(config.data?.whatsappNumber)}
          target="_blank"
          rel="noreferrer"
          className={buttonClass('secondary', 'justify-start')}
        >
          {t('profile.support')}
        </a>
        <Link href="/app/notifications" className={buttonClass('secondary', 'justify-start')}>
          {t('inbox.title')}
        </Link>
      </div>
      <Card className="bg-sun-soft">
        <Muted className="text-ink">{t('web.addToHome')}</Muted>
      </Card>
      <Button variant="ghost" className="w-fit" loading={leaving} onClick={() => void signOut()}>
        {t('web.signOut')}
      </Button>
    </div>
  );
}
