"use client";

import BreachMap from "@/components/BreachMap";
import BreachList from "@/components/BreachList";
import { useAtlas } from "@/components/AtlasProvider";
import { useUI } from "@/components/UIProvider";
import { fmt } from "@/lib/format";
import type { Stats } from "@/lib/api";

const ATTACK = "var(--color-amber)";
const CONTROL = "var(--color-jade)";

function Headline() {
  return (
    <h1 className="text-[1.65rem] leading-[1.15] tracking-tight text-ink sm:text-[1.4rem]">
      Every breach is a line from{" "}
      <span style={{ color: ATTACK }}>how it happened</span> to{" "}
      <span style={{ color: CONTROL }}>what would have stopped it</span>.
    </h1>
  );
}

// One data-driven sentence instead of a grid of numbers.
function Readout({ stats }: { stats: Stats | null }) {
  if (!stats) return <p className="mt-3 text-sm text-faint">Reading the atlas…</p>;
  return (
    <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted">
      {fmt(stats.breaches_tracked)} breaches, {fmt(stats.records_exposed)} records exposed.
      The control missing most often is{" "}
      <span className="text-ink" style={{ borderBottom: `1px solid ${CONTROL}` }}>
        {stats.most_common_missing_control ?? "—"}
      </span>
      . In {stats.pct_undisclosed_root_cause}% of cases the root cause was never disclosed.
    </p>
  );
}

// A quiet instrument readout — aligned figures, hairline-separated, no cards.
function Figures({ stats }: { stats: Stats }) {
  const items: [string, string][] = [
    ["breaches", fmt(stats.breaches_tracked)],
    ["records", fmt(stats.records_exposed)],
    ["organizations", fmt(stats.organizations)],
    ["countries", fmt(stats.countries)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:gap-0 sm:divide-x sm:divide-line">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 sm:px-5 sm:first:pl-0">
          <dd className="font-mono text-lg tabular-nums text-ink">{value}</dd>
          <dt className="text-[11px] text-faint">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

export default function Home() {
  const { stats, breaches, error } = useAtlas();
  const { openPalette } = useUI();

  const empty = (
    <p className="font-mono text-xs text-faint">
      {error ? `Can't reach the API — ${error}` : "plotting the atlas…"}
    </p>
  );

  const searchLine = (
    <p className="mt-4 text-sm text-faint">
      Hover a line to trace it, open a breach to read it, or{" "}
      <button
        onClick={openPalette}
        className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-[var(--color-amber)]"
      >
        search the atlas
      </button>{" "}
      (⌘K).
    </p>
  );

  return (
    <main>
      {/* --- Desktop: the map as a surveyed plate, hero anchored below. --- */}
      <section className="relative hidden min-h-[calc(100vh-57px)] overflow-hidden lg:block">
        <div className="plate absolute inset-0 flex items-center justify-center px-8 pb-60 pt-8">
          <div className="graticule pointer-events-none absolute inset-0" aria-hidden />
          <div className="relative w-full max-w-5xl">
            {breaches.length > 0 ? <BreachMap breaches={breaches} maxBreaches={14} /> : empty}
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 border-t border-line bg-bg/85 px-8 py-7 backdrop-blur-[2px]">
          <div className="flex items-end justify-between gap-10">
            <div className="max-w-xl">
              <Headline />
              <Readout stats={stats} />
              {searchLine}
            </div>
            {stats && <Figures stats={stats} />}
          </div>
        </div>
      </section>

      {/* --- Mobile / tablet: stacked, tappable list instead of the wide chart. --- */}
      <section className="mx-auto max-w-2xl px-5 py-8 lg:hidden">
        <Headline />
        <Readout stats={stats} />
        {stats && (
          <div className="mt-6">
            <Figures stats={stats} />
          </div>
        )}
        {searchLine}

        <div className="mt-10 flex items-center gap-3 text-[13px] text-faint">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: ATTACK }} /> attack
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: CONTROL }} /> control
          </span>
        </div>
        {breaches.length > 0 ? (
          <div className="mt-3">
            <BreachList breaches={breaches} />
          </div>
        ) : (
          <div className="mt-4">{empty}</div>
        )}
      </section>
    </main>
  );
}
