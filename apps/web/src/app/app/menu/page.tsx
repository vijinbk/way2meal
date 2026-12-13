'use client';

import { SLOTS, type Slot, addDays, isoWeekday, istDateOf } from '@way2meal/shared';
import { useState } from 'react';
import { MealCard } from '@/components/portal';
import { ErrorState, Loading, PageTitle, cx } from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { useMenu } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex rounded-full border-2 border-ink bg-paper p-1"
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-10 flex-1 rounded-full text-[15px] font-semibold transition',
              selected ? 'bg-sun text-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Mon–Sat for this or next week, one slot at a time. */
export default function PortalMenuPage() {
  const now = useNow(60_000);
  const today = istDateOf(now);
  const [week, setWeek] = useState<'this' | 'next'>('this');
  const [slot, setSlot] = useState<Slot>('LUNCH');

  const monday = addDays(today, 1 - isoWeekday(today) + (week === 'next' ? 7 : 0));
  const menu = useMenu(monday, addDays(monday, 6));
  const days = (menu.data ?? []).filter((m) => m.slot === slot && (m.isServiceDay || m.holiday));

  return (
    <div className="flex flex-col gap-5">
      <PageTitle>{t('menu.title')}</PageTitle>
      <Segmented
        label={t('menu.title')}
        value={week}
        onChange={setWeek}
        options={[
          { value: 'this', label: t('menu.thisWeek') },
          { value: 'next', label: t('menu.nextWeek') },
        ]}
      />
      <Segmented
        label={t('book.slot')}
        value={slot}
        onChange={setSlot}
        options={SLOTS.map((s) => ({ value: s, label: t(`slot.${s}`) }))}
      />
      {menu.isPending ? (
        <Loading />
      ) : menu.error ? (
        <ErrorState error={menu.error} onRetry={() => void menu.refetch()} />
      ) : (
        days.map((m) => (
          <MealCard
            key={m.date}
            meal={m}
            withDescriptions
            title={`${t(`weekday.${m.weekday}` as MessageKey)} ${m.date.slice(8)}/${m.date.slice(5, 7)}${m.date === today ? ` · ${t('menu.today')}` : ''}`}
          />
        ))
      )}
    </div>
  );
}
