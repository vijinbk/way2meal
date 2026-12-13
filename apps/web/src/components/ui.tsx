import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

/**
 * Small building blocks shared by the public site and the customer pages.
 * No hooks here, so they render on the server or the client.
 */

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'dark' | 'outline';

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 font-display text-[15px] font-extrabold uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-50';
const buttonVariants: Record<Variant, string> = {
  primary: 'bg-sun text-night hover:bg-[#ffc93d] active:bg-sun-deep',
  dark: 'bg-night text-white hover:bg-night-3',
  secondary: 'border-2 border-ink/80 bg-paper text-ink hover:bg-sun-soft',
  /** For dark backgrounds. */
  outline: 'border border-white/25 text-white hover:border-sun hover:text-sun',
  ghost: 'normal-case tracking-normal text-current underline-offset-4 hover:underline',
};

export function buttonClass(variant: Variant = 'primary', extra?: string): string {
  return cx(buttonBase, buttonVariants[variant], extra);
}

export function Button({
  variant = 'primary',
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ComponentProps<'button'> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, className)}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'primary',
  className,
  ...rest
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...rest} className={buttonClass(variant, className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
    />
  );
}

export function Card({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'li';
}) {
  return (
    <Tag
      className={cx(
        'flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4 sm:p-5',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export type Tone = 'neutral' | 'brand' | 'leaf' | 'amber' | 'red';
const toneClass: Record<Tone, string> = {
  neutral: 'bg-line/60 text-ink-soft',
  brand: 'bg-sun-soft text-ink',
  leaf: 'bg-leaf-soft text-leaf',
  amber: 'bg-sun-soft text-[#7a4b00]',
  red: 'bg-tomato-soft text-tomato',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        toneClass[tone],
      )}
    >
      {children}
    </span>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-bold sm:text-3xl">{children}</h1>
      {sub && <p className="text-ink-soft">{sub}</p>}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-lg font-bold">{children}</h2>;
}

export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('text-sm text-ink-soft', className)}>{children}</p>;
}

export function Field({
  label,
  hint,
  className,
  ...input
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold">{label}</span>
      <input
        {...input}
        className="min-h-12 rounded-xl border-2 border-line bg-white px-3.5 text-base text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
      />
      {hint && <span className="text-xs text-ink-soft">{hint}</span>}
    </label>
  );
}

export function Chip({
  selected,
  className,
  ...rest
}: ComponentProps<'button'> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      {...rest}
      className={cx(
        'min-h-10 rounded-full border-2 px-3.5 text-sm font-medium transition disabled:opacity-40',
        selected
          ? 'border-ink bg-sun text-ink'
          : 'border-line bg-white text-ink-soft hover:border-ink/60',
        className,
      )}
    />
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}

/** A selectable row (radio-like) with a title and optional subtitle. */
export function OptionRow({
  title,
  subtitle,
  selected,
  onSelect,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cx(
        'flex w-full items-center gap-3 rounded-xl border-2 bg-white px-4 py-3 text-left transition',
        selected ? 'border-ink' : 'border-line hover:border-ink/50',
      )}
    >
      <span
        aria-hidden
        className={cx(
          'grid size-5 shrink-0 place-items-center rounded-full border-2',
          selected ? 'border-ink bg-sun' : 'border-ink-faint',
        )}
      >
        {selected && <span className="size-2 rounded-full bg-ink" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        {subtitle && <span className="truncate text-sm text-ink-soft">{subtitle}</span>}
      </span>
    </button>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <p role="alert" className="rounded-lg bg-tomato-soft px-3 py-2 text-sm text-tomato">
      {message}
    </p>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-ink-soft">
      <Spinner />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card className="items-start">
      <ErrorText error={error} />
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Card>
  );
}

/** "Total ₹990" style row. */
export function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between rounded-2xl border-2 border-ink bg-sun-soft px-4 py-3">
      <span className="font-medium">{label}</span>
      <span className="font-display text-2xl font-bold">{value}</span>
    </div>
  );
}
