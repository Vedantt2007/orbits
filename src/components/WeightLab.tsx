import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, Download, Plus, RotateCcw, Trash2, Weight } from 'lucide-react';
import { BODIES, BODY_MAP, EARTH_G, KG_TO_LB, gravityG } from '../data/bodies';

export interface Person {
  id: string;
  name: string;
  kg: number; // Earth mass in kilograms (mass never changes)
}

const COLORS = ['#f5a623', '#7dd3fc', '#a78bfa', '#34d399', '#f472b6', '#fb7185', '#facc15', '#60a5fa', '#4ade80', '#e2e8f0', '#fb923c', '#2dd4bf'];
const MAX_PEOPLE = 12;
const DEFAULT_PEOPLE: Person[] = [
  { id: 'p-alex', name: 'Alex', kg: 70 },
  { id: 'p-sam', name: 'Sam', kg: 58 },
];

function loadPeople(): Person[] {
  try {
    const raw = localStorage.getItem('orbital-weight-people-v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = parsed
          .filter((p: unknown) => p && typeof (p as { name?: unknown }).name === 'string')
          .slice(0, MAX_PEOPLE)
          .map((p: { name?: unknown; kg?: unknown; mass?: unknown }, i: number) => ({
            id: typeof (p as { id?: unknown }).id === 'string' ? (p as { id: string }).id : `p-${i}-${Date.now()}`,
            name: String(p.name).slice(0, 24),
            kg: Math.min(500, Math.max(1, Number(p.kg ?? p.mass) || 65)),
          }));
        if (clean.length) return clean;
      }
    }
  } catch {
    // ignore malformed storage
  }
  return DEFAULT_PEOPLE;
}

interface Props {
  worldId: string;
  onWorldIdChange: (id: string) => void;
  followScene: boolean;
  onFollowSceneChange: (v: boolean) => void;
  unit: 'kg' | 'lb';
  onUnitChange: (u: 'kg' | 'lb') => void;
  onFocusWorldIn3D?: (id: string) => void;
}

type LabMode = 'one' | 'all' | 'custom';

export default function WeightLab({ worldId, onWorldIdChange, followScene, onFollowSceneChange, unit, onUnitChange, onFocusWorldIn3D }: Props) {
  const [people, setPeople] = useState<Person[]>(loadPeople);
  const [mode, setMode] = useState<LabMode>('one');
  const [barStyle, setBarStyle] = useState<'bar' | 'table'>('bar');
  const [newName, setNewName] = useState('');
  const [newMass, setNewMass] = useState('65');
  const [formError, setFormError] = useState('');
  const [customG, setCustomG] = useState(3.71);
  const [allFilter, setAllFilter] = useState<'all' | 'planet' | 'moon' | 'dwarf'>('all');
  const [csvStatus, setCsvStatus] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('orbital-weight-people-v1', JSON.stringify(people));
    } catch {
      // ignore quota errors
    }
  }, [people]);

  useEffect(() => {
    if (!csvStatus) return;
    const id = window.setTimeout(() => setCsvStatus(''), 2600);
    return () => window.clearTimeout(id);
  }, [csvStatus]);

  const body = BODY_MAP[worldId] ?? BODY_MAP.earth;
  const activeGravity = mode === 'custom' ? customG : body.gravity;

  const convertScale = (kg: number, g: number) => {
    const scaleKg = kg * (g / EARTH_G);
    return unit === 'kg' ? scaleKg : scaleKg * KG_TO_LB;
  };

  const unitLabel = unit === 'kg' ? 'kg' : 'lb';

  const addPerson = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const kg = Number(newMass);
    if (!name) {
      setFormError('Enter a name or label.');
      return;
    }
    if (!Number.isFinite(kg) || kg < 1 || kg > 500) {
      setFormError('Enter a mass between 1 and 500 kg.');
      return;
    }
    if (people.length >= MAX_PEOPLE) {
      setFormError(`Maximum ${MAX_PEOPLE} people.`);
      return;
    }
    setPeople((prev) => [...prev, { id: `p-${Date.now()}-${prev.length}`, name: name.slice(0, 24), kg }]);
    setNewName('');
    setFormError('');
  };

  const updatePerson = (id: string, patch: Partial<Person>) => {
    setPeople((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePerson = (id: string) => {
    setPeople((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.id !== id)));
  };

  const jumpStats = useMemo(() => {
    const g = Math.max(0.005, activeGravity);
    const v0 = Math.sqrt(2 * EARTH_G * 0.45); // take-off velocity for a 45 cm vertical jump on Earth
    const height = (v0 * v0) / (2 * g);
    const hangTime = (2 * v0) / g;
    return { height, hangTime };
  }, [activeGravity]);

  const exportCsv = () => {
    const escape = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const header = ['World', 'Category', 'Gravity_m_s2', 'Relative_to_Earth_g', ...people.map((p) => `${p.name}_scale_${unitLabel}`)];
    const rows = BODIES.map((b) => [
      escape(b.name),
      b.category,
      b.gravity.toFixed(4),
      (b.gravity / EARTH_G).toFixed(4),
      ...people.map((p) => convertScale(p.kg, b.gravity).toFixed(3)),
    ]);
    const csv = [header.map(escape).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbital-weight-${unitLabel}-20-worlds.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setCsvStatus('CSV exported · 20 worlds');
  };

  const formatVal = (v: number) => (v < 0.1 ? v.toFixed(3) : v < 10 ? v.toFixed(2) : v.toFixed(1));
  const worldScaleValues = people.map((p) => convertScale(p.kg, activeGravity));
  const maxScaleVal = Math.max(...worldScaleValues, 1);

  const matrixWorlds = useMemo(
    () => BODIES.filter((b) => allFilter === 'all' || b.category === allFilter),
    [allFilter],
  );

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm leading-snug text-[#c7cad3]">
          Mass stays constant. <span className="text-[#f5a623]">Local gravity</span> changes what a scale reads.
        </p>
        <div className="flex shrink-0 rounded-lg border border-white/12 bg-[#161922] p-0.5 font-mono text-xs">
          {(['kg', 'lb'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onUnitChange(u)}
              className={`min-h-8 rounded-md px-2.5 font-semibold uppercase transition ${unit === u ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:text-white'}`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Mode switcher */}
      <div className="grid grid-cols-3 rounded-lg border border-white/10 bg-[#161922] p-1 font-mono text-[11px] font-semibold tracking-wider">
        {(
          [
            ['one', 'ONE WORLD'],
            ['all', 'MATRIX'],
            ['custom', 'CUSTOM G'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`min-h-10 rounded-md px-1 transition ${mode === id ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:text-white'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode !== 'custom' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#a7abb8]">
            <span>World · {BODIES.length} available</span>
            {mode === 'one' && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[#c7cad3]">
                <input
                  type="checkbox"
                  checked={followScene}
                  onChange={(e) => onFollowSceneChange(e.target.checked)}
                  className="h-4 w-4 accent-[#f5a623]"
                />
                Follow 3D scene
              </label>
            )}
          </div>
          <select
            aria-label="Select gravity world"
            value={worldId}
            onChange={(e) => onWorldIdChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-white/12 bg-[#161922] px-3 text-sm font-medium text-[#f2efe8] focus:border-[#f5a623]"
          >
            <optgroup label="Star & Planets">
              {BODIES.filter((b) => b.category === 'star' || b.category === 'planet').map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {gravityG(b.gravity)} g
                </option>
              ))}
            </optgroup>
            <optgroup label="Moons">
              {BODIES.filter((b) => b.category === 'moon').map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {gravityG(b.gravity)} g
                </option>
              ))}
            </optgroup>
            <optgroup label="Dwarf planets">
              {BODIES.filter((b) => b.category === 'dwarf').map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {gravityG(b.gravity)} g
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-white/10 bg-[#0d0f15] p-3.5">
          <div className="flex items-center justify-between font-mono text-xs">
            <span className="text-[#a7abb8]">CUSTOM GRAVITY</span>
            <span className="text-lg font-semibold text-[#f5a623]">{customG.toFixed(2)} m/s²</span>
          </div>
          <input
            type="range"
            aria-label="Custom gravity slider"
            min={0}
            max={1000}
            value={Math.round((Math.log(customG / 0.05) / Math.log(30 / 0.05)) * 1000)}
            onChange={(e) => {
              const t = Number(e.target.value) / 1000;
              setCustomG(Number((0.05 * Math.pow(30 / 0.05, t)).toFixed(2)));
            }}
            className="w-full"
          />
          <div className="flex items-center gap-2">
            <input
              type="number"
              aria-label="Exact custom gravity in m/s²"
              min={0.01}
              max={300}
              step={0.01}
              value={customG}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) setCustomG(Math.min(300, Math.max(0.01, v)));
              }}
              className="min-h-10 w-24 rounded-lg border border-white/12 bg-[#161922] px-2.5 font-mono text-sm text-[#f2efe8]"
            />
            <span className="font-mono text-xs text-[#a7abb8]">m/s² ({gravityG(customG)} g)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ['Moon', 1.62],
              ['Mars', 3.71],
              ['Earth', 9.81],
              ['Jupiter', 24.79],
            ].map(([label, g]) => (
              <button
                key={label}
                type="button"
                onClick={() => setCustomG(Number(g))}
                className="min-h-9 rounded-md border border-white/10 bg-[#161922] px-2.5 font-mono text-xs text-[#d6d4cd] transition hover:border-[#f5a623]/60 hover:text-[#f5a623]"
              >
                {label} {Number(g).toFixed(2)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active world summary + results */}
      {mode !== 'all' && (
        <div className="rounded-xl border border-white/10 bg-[#0b0d13] p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#f2efe8]">
                {mode === 'custom' ? `Custom gravity · ${customG.toFixed(2)} m/s²` : `Weight on ${body.name}`}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-[#a7abb8]">
                {activeGravity.toFixed(3)} m/s² · {gravityG(activeGravity)}× Earth
              </p>
            </div>
            {mode === 'one' && (
              <div className="flex rounded-md border border-white/10 bg-[#161922] p-0.5 font-mono text-[11px]">
                {(['bar', 'table'] as const).map((bs) => (
                  <button
                    key={bs}
                    type="button"
                    onClick={() => setBarStyle(bs)}
                    className={`min-h-7 rounded px-2 uppercase ${barStyle === bs ? 'bg-white/14 text-white' : 'text-[#a7abb8]'}`}
                  >
                    {bs}
                  </button>
                ))}
              </div>
            )}
          </div>

          {barStyle === 'bar' || mode === 'custom' ? (
            <div className="mt-4 space-y-3">
              {people.map((p, i) => {
                const val = convertScale(p.kg, activeGravity);
                const widthPct = Math.max(2, (val / maxScaleVal) * 100);
                const color = COLORS[i % COLORS.length];
                return (
                  <div key={p.id}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#f2efe8]">{p.name}</span>
                      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#f2efe8]">
                        {formatVal(val)} <span className="text-xs font-normal text-[#a7abb8]">{unitLabel}</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-sm bg-white/6">
                      <div
                        className="h-full rounded-sm transition-all duration-300"
                        style={{ width: `${widthPct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 font-mono text-[11px] uppercase text-[#a7abb8]">
                    <th className="py-2 pr-2 font-medium">Person</th>
                    <th className="py-2 px-2 font-medium">Scale ({unitLabel})</th>
                    <th className="py-2 pl-2 text-right font-medium">× Earth</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p, i) => (
                    <tr key={p.id} className="border-b border-white/5">
                      <td className="py-2.5 pr-2 font-medium text-[#f2efe8]">
                        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: COLORS[i % COLORS.length] }} />
                        {p.name}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-[#f2efe8]">
                        {formatVal(convertScale(p.kg, activeGravity))}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-[#a7abb8]">{gravityG(activeGravity)}×</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Jump physics */}
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/8 pt-3 text-xs">
            <div className="rounded-lg bg-white/[0.03] p-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#a7abb8]">Vertical leap height</div>
              <div className="mt-1 font-mono text-base font-semibold text-[#f5a623]">
                {jumpStats.height < 1 ? `${(jumpStats.height * 100).toFixed(1)} cm` : `${jumpStats.height.toFixed(2)} m`}
              </div>
              <div className="text-[11px] text-[#a7abb8]">vs 45 cm on Earth</div>
            </div>
            <div className="rounded-lg bg-white/[0.03] p-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#a7abb8]">Air time of jump</div>
              <div className="mt-1 font-mono text-base font-semibold text-[#7dd3fc]">{jumpStats.hangTime.toFixed(2)} s</div>
              <div className="text-[11px] text-[#a7abb8]">0.61 s on Earth</div>
            </div>
          </div>

          {mode === 'one' && onFocusWorldIn3D && (
            <button
              type="button"
              onClick={() => onFocusWorldIn3D(body.id)}
              className="mt-3 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#161922] text-xs font-medium text-[#f2efe8] transition hover:border-[#f5a623]/60 hover:text-[#f5a623]"
            >
              View {body.name} in 3D <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {mode === 'all' && (
        <div className="rounded-xl border border-white/10 bg-[#0b0d13] p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['planet', 'Planets'],
                  ['moon', 'Moons'],
                  ['dwarf', 'Dwarfs'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAllFilter(id)}
                  className={`min-h-8 rounded-md px-2 font-mono text-[11px] transition ${allFilter === id ? 'bg-[#f5a623] text-[#0c0d12]' : 'bg-white/6 text-[#c7cad3] hover:text-white'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[10px] text-[#a7abb8]">Tap row → One world</span>
          </div>

          <div className="max-h-[340px] overflow-auto rounded-lg border border-white/8">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#141722]">
                <tr className="font-mono text-[10px] uppercase text-[#a7abb8]">
                  <th className="px-2.5 py-2 font-medium">World</th>
                  {people.map((p) => (
                    <th key={p.id} className="px-2 py-2 text-right font-medium text-[#f2efe8]">
                      <span className="block max-w-[68px] truncate">{p.name}</span>
                      <span className="font-normal text-[#a7abb8]">({unitLabel})</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixWorlds.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => {
                      onWorldIdChange(b.id);
                      onFollowSceneChange(false);
                      setMode('one');
                    }}
                    className={`cursor-pointer border-t border-white/6 transition hover:bg-white/8 ${b.id === worldId ? 'bg-[#f5a623]/10' : ''}`}
                  >
                    <td className="whitespace-nowrap px-2.5 py-2.5 font-medium text-[#f2efe8]">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: b.color }} />
                      {b.name}
                      <span className="ml-1.5 font-mono text-[10px] text-[#a7abb8]">{gravityG(b.gravity)}g</span>
                    </td>
                    {people.map((p, pi) => {
                      const val = convertScale(p.kg, b.gravity);
                      const intensity = Math.min(0.32, (b.gravity / EARTH_G) * 0.09);
                      return (
                        <td
                          key={p.id}
                          className="px-2 py-2.5 text-right font-mono tabular-nums text-[#e9e6df]"
                          style={{ background: intensity > 0.02 ? `rgba(245, 166, 35, ${intensity})` : undefined }}
                        >
                          <span className="block h-0.5 w-5 ml-auto mb-0.5 rounded-full" style={{ background: COLORS[pi % COLORS.length] }} />
                          {formatVal(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Crew editor */}
      <div className="rounded-xl border border-white/10 bg-[#0e1016] p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">
            <Weight className="h-3.5 w-3.5 text-[#f5a623]" /> Crew · Earth mass
          </span>
          <span className="font-mono text-xs text-[#f2efe8]">
            {people.length} / {MAX_PEOPLE}
          </span>
        </div>

        <ul className="space-y-2">
          {people.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className="h-6 w-2.5 shrink-0 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
              <input
                type="text"
                aria-label={`Person ${i + 1} name`}
                value={p.name}
                maxLength={24}
                onChange={(e) => updatePerson(p.id, { name: e.target.value })}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#161922] px-2.5 text-sm text-[#f2efe8]"
              />
              <div className="flex shrink-0 items-center rounded-lg border border-white/10 bg-[#161922] px-2">
                <input
                  type="number"
                  aria-label={`${p.name} Earth mass in kg`}
                  min={1}
                  max={500}
                  value={Number.isFinite(p.kg) ? p.kg : 0}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) updatePerson(p.id, { kg: Math.min(500, Math.max(0, v)) });
                  }}
                  onBlur={() => {
                    if (p.kg < 1) updatePerson(p.id, { kg: 1 });
                  }}
                  className="min-h-10 w-14 bg-transparent text-right font-mono text-sm text-[#f2efe8] focus:outline-none"
                />
                <span className="ml-1 font-mono text-xs text-[#a7abb8]">kg</span>
              </div>
              <button
                type="button"
                onClick={() => removePerson(p.id)}
                disabled={people.length <= 1}
                aria-label={`Remove ${p.name}`}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-[#a7abb8] transition hover:bg-white/8 hover:text-rose-300 disabled:opacity-30"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={addPerson} className="mt-3 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New person name"
              aria-label="New person name"
              maxLength={24}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/12 bg-[#161922] px-3 text-sm text-[#f2efe8] placeholder:text-[#7c8090]"
            />
            <input
              type="number"
              value={newMass}
              onChange={(e) => setNewMass(e.target.value)}
              min={1}
              max={500}
              aria-label="New person Earth mass in kg"
              className="min-h-11 w-20 rounded-lg border border-white/12 bg-[#161922] px-2.5 font-mono text-sm text-[#f2efe8]"
            />
            <button
              type="submit"
              disabled={people.length >= MAX_PEOPLE}
              className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-[#f5a623] px-3 text-xs font-semibold text-[#0c0d12] transition hover:bg-[#ffb838] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" /> ADD
            </button>
          </div>
          {formError && <p className="text-xs text-rose-300">{formError}</p>}
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setPeople(DEFAULT_PEOPLE);
              setFormError('');
            }}
            className="flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs text-[#a7abb8] transition hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset crew
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="flex min-h-10 items-center gap-2 rounded-lg border border-[#f5a623]/40 bg-[#f5a623]/10 px-3 text-xs font-medium text-[#f5a623] transition hover:bg-[#f5a623]/20"
          >
            <Download className="h-3.5 w-3.5" /> Export 20-world CSV
          </button>
        </div>
        {csvStatus && <p className="mt-2 text-right font-mono text-xs text-emerald-300">{csvStatus}</p>}
      </div>

      <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-xs leading-relaxed text-[#a7abb8]">
        <p>
          <strong className="font-medium text-[#d6d4cd]">How this is calculated:</strong> charted {unitLabel} values are what an Earth-calibrated scale would read (mass × local gravity ÷ 9.80665). Your actual mass never changes.
        </p>
        <p className="mt-1.5">
          Gas-giant values use the 1-bar pressure level; the Sun value is a photospheric analogue. Gravity reference: NASA planetary fact sheets. Crew data stays only in this browser — it does not sync across devices.
        </p>
      </div>
    </div>
  );
}
