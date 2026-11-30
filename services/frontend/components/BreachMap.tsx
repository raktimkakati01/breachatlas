"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { BreachDetail } from "@/lib/api";

type Kind = "technique" | "breach" | "control";
type Node = {
  id: string;
  kind: Kind;
  key: string;
  url?: string | null;
  label: string;
  sub?: string;
  records?: number | null;
  x: number;
  y: number;
  col: 0 | 1 | 2;
};
type Side = "attack" | "control";
type Link = { a: string; b: string; side: Side };

const W = 960;
const COL_X = [148, 455, 730];
const ROW = 48;
const PAD_Y = 46;

const ATTACK = "var(--color-amber)";
const ATTACK_DIM = "var(--color-amber-dim)";
const CONTROL = "var(--color-jade)";
const CONTROL_DIM = "var(--color-jade-dim)";

function layout(breaches: BreachDetail[]) {
  const techIds = new Set<string>();
  const ctrlIds = new Set<string>();
  const techName: Record<string, string> = {};
  const techUrl: Record<string, string | null> = {};
  const ctrlName: Record<string, string> = {};
  const links: Link[] = [];

  for (const b of breaches) {
    for (const step of b.attack_steps) {
      for (const t of step.techniques) {
        techIds.add(t.technique_id);
        techName[t.technique_id] = t.name;
        techUrl[t.technique_id] = t.url ?? null;
        links.push({ a: `t:${t.technique_id}`, b: `b:${b.slug}`, side: "attack" });
      }
    }
    for (const c of b.controls) {
      ctrlIds.add(c.control.slug);
      ctrlName[c.control.slug] = c.control.name;
      links.push({ a: `b:${b.slug}`, b: `c:${c.control.slug}`, side: "control" });
    }
  }

  const rows = Math.max(techIds.size, breaches.length, ctrlIds.size, 1);
  const H = Math.max(320, rows * ROW + PAD_Y * 2);

  const place = (ids: string[], col: 0 | 1 | 2, mk: (id: string) => Node): Node[] =>
    ids.map((id, i) => {
      const n = mk(id);
      const gap = (H - PAD_Y * 2) / Math.max(ids.length, 1);
      return { ...n, x: COL_X[col], y: PAD_Y + gap * (i + 0.5), col };
    });

  const nodes: Node[] = [
    ...place([...techIds], 0, (id) => ({
      id: `t:${id}`, kind: "technique", key: id, url: techUrl[id],
      label: id, sub: techName[id], x: 0, y: 0, col: 0,
    })),
    ...place(breaches.map((b) => b.slug), 1, (slug) => {
      const b = breaches.find((x) => x.slug === slug)!;
      return {
        id: `b:${slug}`, kind: "breach", key: slug,
        label: b.organization.replace(/\s*\(fictional\)/i, ""),
        sub: b.sector, records: b.records_affected, x: 0, y: 0, col: 1,
      };
    }),
    ...place([...ctrlIds], 2, (id) => ({
      id: `c:${id}`, kind: "control", key: id, label: ctrlName[id], x: 0, y: 0, col: 2,
    })),
  ];

  // Magnitude scale: breach dot radius grows with records affected.
  const maxRec = Math.max(1, ...nodes.filter((n) => n.records).map((n) => n.records ?? 0));
  const radiusFor = (n: Node) => {
    if (n.kind !== "breach") return 3;
    if (!n.records) return 4;
    return 4.5 + Math.sqrt(n.records / maxRec) * 6.5; // 4.5 → 11
  };

  const byId: Record<string, Node> = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return { nodes, links, byId, H, radiusFor };
}

export default function BreachMap({
  breaches,
  maxBreaches,
}: {
  breaches: BreachDetail[];
  maxBreaches?: number;
}) {
  const router = useRouter();
  const shown = useMemo(
    () => (maxBreaches ? breaches.slice(0, maxBreaches) : breaches),
    [breaches, maxBreaches],
  );
  const { nodes, links, byId, H, radiusFor } = useMemo(() => layout(shown), [shown]);
  const [hover, setHover] = useState<string | null>(null);

  const connected = useMemo(() => {
    if (!hover) return null;
    const set = new Set<string>([hover]);
    for (const l of links) {
      if (l.a === hover) set.add(l.b);
      if (l.b === hover) set.add(l.a);
    }
    return set;
  }, [hover, links]);

  const isDim = (id: string) => (connected ? !connected.has(id) : false);
  const linkActive = (l: Link) => connected && connected.has(l.a) && connected.has(l.b);

  const navigate = (n: Node) => {
    if (n.kind === "breach") router.push(`/breach/${n.key}`);
    else if (n.kind === "control") router.push(`/control/${n.key}`);
    else window.open(n.url ?? `https://attack.mitre.org/techniques/${n.key}/`, "_blank", "noopener,noreferrer");
  };

  const nodeColor = (n: Node, active: boolean, dim: boolean) => {
    if (n.kind === "breach") return active || (connected && !dim) ? "var(--color-ink)" : "var(--color-muted)";
    const base = n.kind === "technique" ? ATTACK : CONTROL;
    const baseDim = n.kind === "technique" ? ATTACK_DIM : CONTROL_DIM;
    // Resting state is already tinted to its side, so the two halves read
    // apart at a glance; hover brings the active path to full colour.
    return active || (connected && !dim) ? base : baseDim;
  };

  return (
    <div className="w-full">
      {/* Two-colour key: the whole page's semantic in one line. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-faint">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: ATTACK }} />
          <span className="text-muted">how it happened</span>
        </span>
        <span aria-hidden className="text-line-strong">·····</span>
        <span className="text-muted">a breach</span>
        <span aria-hidden className="text-line-strong">·····</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: CONTROL }} />
          <span className="text-muted">what would have stopped it</span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        style={{ maxHeight: "min(68vh, 600px)" }}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Breaches mapped from attack technique to the control that would have stopped them"
      >
        {links.map((l, i) => {
          const a = byId[l.a];
          const b = byId[l.b];
          const active = linkActive(l);
          const col = l.side === "attack" ? (active ? ATTACK : ATTACK_DIM) : active ? CONTROL : CONTROL_DIM;
          return (
            <path
              key={i}
              d={`M ${a.x} ${a.y} C ${(a.x + b.x) / 2} ${a.y}, ${(a.x + b.x) / 2} ${b.y}, ${b.x} ${b.y}`}
              fill="none"
              stroke={col}
              strokeWidth={active ? 1.5 : 0.9}
              opacity={connected ? (active ? 0.95 : 0.1) : 0.6}
            />
          );
        })}

        {nodes.map((n) => {
          const dim = isDim(n.id);
          const active = n.id === hover;
          const anchor = n.col === 0 ? "end" : n.col === 2 ? "start" : "middle";
          const r = radiusFor(n);
          const dx = n.col === 0 ? -(r + 7) : n.col === 2 ? r + 7 : 0;
          return (
            <g
              key={n.id}
              onMouseEnter={() => setHover(n.id)}
              onMouseLeave={() => setHover(null)}
              onClick={() => navigate(n)}
              role="link"
              aria-label={n.label}
              style={{ cursor: "pointer", opacity: dim ? 0.28 : 1, transition: "opacity .15s" }}
            >
              {n.kind === "breach" && active && (
                <circle cx={n.x} cy={n.y} r={r + 4} fill="none" stroke="var(--color-ink)" strokeWidth={0.75} opacity={0.5} />
              )}
              <circle cx={n.x} cy={n.y} r={r} fill={nodeColor(n, active, dim)} />
              <text
                x={n.x + dx}
                y={n.y + (n.col === 1 ? -(r + 5) : 3.5)}
                textAnchor={anchor}
                className={n.col === 0 ? "font-mono" : ""}
                fontSize={n.col === 0 ? 11 : 12.5}
                fontWeight={n.col === 1 ? 500 : 400}
                fill={active ? "var(--color-ink)" : "var(--color-muted)"}
              >
                {n.label}
              </text>
              {n.col === 1 && n.records ? (
                <text x={n.x} y={n.y + r + 13} textAnchor="middle" className="font-mono" fontSize={9} fill="var(--color-faint)">
                  {n.records.toLocaleString("en-US")}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
