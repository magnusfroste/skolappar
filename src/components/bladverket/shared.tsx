// Pieces shared by /bladverket and /bladverket/<template>: a scaled preview of the paper and the option chips.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A sheet drawn at true size (210 × 297 mm), scaled down to the width it is given. */
export function PaperPreview({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const PX = 793.7; // 210 mm at 96 dpi
    const set = () => setScale(el.clientWidth / PX || 0.5);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={cn('st-paper-wrap w-full', className)} style={{ height: `${1122.5 * scale}px` }} role="img" aria-label={label}>
      <div className="st-scale" style={{ transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}

/** A row of choices: one is picked. */
export function Chips<T extends string | number | null>({ label, value, options, onChange, compact }: {
  label: string; value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="w-24 flex-none text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-full border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              compact ? 'px-3 py-1' : 'px-3.5 py-1.5',
              o.value === value ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary/5',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
