import { ExternalLink, Eye, Orbit, Weight } from 'lucide-react';
import { BODY_MAP, MOONS_OF, formatMass, gravityG } from '../data/bodies';
import type { ViewpointId } from '../data/bodies';

export function PlanetThumb({ texture, color, size = 36 }: { texture: string; color: string; size?: number }) {
  return (
    <span
      className="relative inline-block shrink-0 overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${import.meta.env.BASE_URL}textures/${texture})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        boxShadow: `inset -${size * 0.28}px -${size * 0.1}px ${size * 0.35}px rgba(0,0,0,0.78), 0 0 0 1px rgba(255,255,255,0.12), 0 0 ${size * 0.35}px ${color}22`,
      }}
      aria-hidden="true"
    />
  );
}

interface Props {
  bodyId: string | null;
  onSelectBody: (id: string) => void;
  onViewpoint: (vp: ViewpointId) => void;
  onWeighHere: (id: string) => void;
}

const VIEWPOINTS: { id: ViewpointId; label: string }[] = [
  { id: 'lit', label: 'Lit side' },
  { id: 'terminator', label: 'Terminator' },
  { id: 'polar', label: 'Polar' },
  { id: 'night', label: 'Night side' },
  { id: 'detail', label: 'Close detail' },
  { id: 'rings', label: 'Ring plane' },
];

export default function BodyInspector({ bodyId, onSelectBody, onViewpoint, onWeighHere }: Props) {
  const body = bodyId ? BODY_MAP[bodyId] : undefined;

  if (!body) {
    return (
      <div className="space-y-5 p-4">
        <div className="rounded-xl border border-white/10 bg-[#0b0d13] p-5 text-center">
          <Orbit className="mx-auto h-10 w-10 text-[#f5a623]" strokeWidth={1.3} />
          <h3 className="mt-3 text-lg font-semibold">Select any world</h3>
          <p className="mt-1.5 text-sm text-[#a7abb8]">
            Click a planet, moon or label in the 3D scene — or choose from the directory — to inspect its terrain, gravity and moons.
          </p>
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Quick launch</p>
          {['earth', 'jupiter', 'saturn', 'mars', 'titan', 'pluto'].map((id) => {
            const b = BODY_MAP[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectBody(id)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-white/8 bg-[#12141c] px-3 text-left transition hover:border-[#f5a623]/50"
              >
                <PlanetThumb texture={b.texture} color={b.color} size={30} />
                <span className="flex-1 text-sm font-medium">{b.name}</span>
                <span className="font-mono text-xs text-[#a7abb8]">{gravityG(b.gravity)} g</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const moons = MOONS_OF(body.id);
  const parent = body.parentId ? BODY_MAP[body.parentId] : undefined;
  const viewpoints = body.ringType ? VIEWPOINTS : VIEWPOINTS.filter((v) => v.id !== 'rings');

  return (
    <div className="space-y-4 p-4">
      {/* Hero */}
      <div className="flex items-start gap-3.5">
        <PlanetThumb texture={body.texture} color={body.color} size={62} />
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[11px] uppercase tracking-widest" style={{ color: body.color }}>
            {body.kind}
          </div>
          <h2 className="mt-0.5 text-2xl font-semibold leading-tight">{body.name}</h2>
          <p className="mt-1 text-xs leading-relaxed text-[#c7cad3]">{body.summary}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onWeighHere(body.id)}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#f5a623] px-3 text-xs font-semibold text-[#0c0d12] transition hover:bg-[#ffb838]"
        >
          <Weight className="h-3.5 w-3.5" /> Weigh crew here
        </button>
        <a
          href={body.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#161922] px-3 text-xs font-medium text-[#f2efe8] transition hover:border-[#f5a623]/50"
        >
          NASA source <ExternalLink className="h-3.5 w-3.5 text-[#a7abb8]" />
        </a>
      </div>

      {parent && (
        <button
          type="button"
          onClick={() => onSelectBody(parent.id)}
          className="flex min-h-10 w-full items-center justify-between rounded-lg border border-white/10 bg-[#161922] px-3 text-xs text-[#c7cad3] transition hover:border-[#f5a623]/50"
        >
          <span>Orbits {parent.name}</span>
          <span className="font-mono text-[#f5a623]">Focus parent →</span>
        </button>
      )}

      {/* Gravity callout */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-[#f5a623]/25 bg-[#f5a623]/8 p-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#a7abb8]">Gravity</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#f5a623]">{body.gravity.toFixed(2)}</div>
          <div className="font-mono text-[11px] text-[#c7cad3]">m/s² · {gravityG(body.gravity)} g</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0b0d13] p-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#a7abb8]">Escape velocity</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#f2efe8]">{body.escapeVelocityKmS}</div>
          <div className="font-mono text-[11px] text-[#a7abb8]">km/s to leave surface</div>
        </div>
      </div>

      {/* Physical data table */}
      <div className="rounded-xl border border-white/10 bg-[#0e1016] p-3">
        <dl className="divide-y divide-white/6 text-xs">
          {[
            ['Mass', formatMass(body.massKg)],
            ['Diameter', body.diameterLabel],
            ['Mean distance', body.distanceLabel],
            ['Day length', body.dayLengthLabel],
            ['Orbital period', body.yearLengthLabel],
            ['Mean temp', body.meanTempLabel],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 py-2">
              <dt className="shrink-0 text-[#a7abb8]">{k}</dt>
              <dd className="text-right font-mono text-[11.5px] text-[#f2efe8]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Guided viewpoints */}
      <div className="space-y-2">
        <h3 className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">
          <Eye className="h-3.5 w-3.5 text-[#f5a623]" /> Guided viewpoints
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {viewpoints.map((vp) => (
            <button
              key={vp.id}
              type="button"
              onClick={() => onViewpoint(vp.id)}
              className="min-h-10 rounded-lg border border-white/10 bg-[#161922] px-2 font-mono text-[11px] text-[#e6e3dc] transition hover:border-[#f5a623]/60 hover:text-[#f5a623]"
            >
              {vp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Moons */}
      {moons.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-mono text-xs uppercase tracking-wider text-[#a7abb8]">
            Moons in observatory ({moons.length})
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {moons.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectBody(m.id)}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-white/10 bg-[#12141c] px-2.5 text-left text-xs transition hover:border-[#f5a623]/50"
              >
                <PlanetThumb texture={m.texture} color={m.color} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[#f2efe8]">{m.name}</span>
                  <span className="block font-mono text-[10px] text-[#a7abb8]">{gravityG(m.gravity)} g</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <p className="text-sm leading-relaxed text-[#c7cad3]">{body.description}</p>
        <ul className="space-y-1.5">
          {body.facts.map((f) => (
            <li key={f} className="flex items-start gap-2 text-xs text-[#d6d4cd]">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#f5a623]" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
