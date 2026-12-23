import { useMemo, useState } from 'react';
import { Search, Weight } from 'lucide-react';
import { BODIES, gravityG } from '../data/bodies';
import { PlanetThumb } from './BodyInspector';

interface Props {
  onInspect3D: (id: string) => void;
  onWeighHere: (id: string) => void;
}

export default function BodiesDirectory({ onInspect3D, onWeighHere }: Props) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'planet' | 'moon' | 'dwarf'>('all');

  const filtered = useMemo(() => {
    return BODIES.filter((b) => {
      const matchFilter = filter === 'all' || b.category === filter || (filter === 'planet' && b.category === 'star');
      const matchQ = !q.trim() || b.name.toLowerCase().includes(q.toLowerCase()) || b.kind.toLowerCase().includes(q.toLowerCase());
      return matchFilter && matchQ;
    });
  }, [q, filter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 pb-24 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#f5a623]">World directory · {BODIES.length} bodies</p>
          <h2 className="mt-1 text-2xl font-semibold sm:text-3xl">Sun, planets, moons &amp; dwarf worlds</h2>
          <p className="mt-1 text-sm text-[#a7abb8]">Every world below is in the 3D scene and in the gravity laboratory.</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a7abb8]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search worlds…"
            aria-label="Search worlds"
            className="min-h-11 w-full rounded-lg border border-white/12 bg-[#12141c] pl-9 pr-3 text-sm text-[#f2efe8] placeholder:text-[#7c8090]"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'All worlds'],
            ['planet', 'Star & planets'],
            ['moon', 'Moons'],
            ['dwarf', 'Dwarf planets'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-10 rounded-lg border px-3 font-mono text-xs transition ${filter === id ? 'border-[#f5a623] bg-[#f5a623] text-[#0c0d12]' : 'border-white/12 bg-[#12141c] text-[#c7cad3] hover:border-white/30'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-[#12141c] p-8 text-center text-sm text-[#a7abb8]">No worlds match “{q}”.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((b) => (
            <article key={b.id} className="flex flex-col rounded-xl border border-white/10 bg-[#10121a] p-4 transition hover:border-white/20">
              <div className="flex items-start gap-3">
                <PlanetThumb texture={b.texture} color={b.color} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-lg font-semibold">{b.name}</h3>
                    <span className="shrink-0 rounded-md bg-white/6 px-2 py-0.5 font-mono text-xs font-semibold" style={{ color: b.color }}>
                      {gravityG(b.gravity)} g
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#a7abb8]">{b.kind}</p>
                  <p className="mt-0.5 font-mono text-xs text-[#d6d4cd]">{b.gravity.toFixed(2)} m/s² · {b.diameterLabel}</p>
                </div>
              </div>
              <p className="mt-3 flex-1 text-xs leading-relaxed text-[#b8bcc8]">{b.summary}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onInspect3D(b.id)}
                  className="min-h-10 rounded-lg bg-[#f5a623] px-2 text-xs font-semibold text-[#0c0d12] transition hover:bg-[#ffb838]"
                >
                  Inspect in 3D
                </button>
                <button
                  type="button"
                  onClick={() => onWeighHere(b.id)}
                  className="flex min-h-10 items-center justify-center gap-1 rounded-lg border border-white/12 bg-[#161922] px-2 text-xs text-[#f2efe8] transition hover:border-[#f5a623]/50"
                >
                  <Weight className="h-3.5 w-3.5 text-[#f5a623]" /> Weigh crew
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
