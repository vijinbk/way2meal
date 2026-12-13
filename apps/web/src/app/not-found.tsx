import Image from 'next/image';
import { ButtonLink } from '@/components/ui';
import { t } from '@/i18n';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <Image src="/logo-mark.svg" alt="" width={96} height={88} />
      <h1 className="text-3xl font-bold">{t('web.notFound')}</h1>
      <ButtonLink href="/">{t('web.backToSite')}</ButtonLink>
    </main>
  );
}
