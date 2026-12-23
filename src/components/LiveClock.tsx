import { useEffect, useState } from 'react';
import { Clock3, Globe2, Timer } from 'lucide-react';

const ZONES: { label: string; tz: string }[] = [
  { label: 'Device local time', tz: 'local' },
  { label: 'UTC · Coordinated Universal Time', tz: 'UTC' },
  { label: 'Asia/Kolkata · IST', tz: 'Asia/Kolkata' },
  { label: 'Asia/Shanghai · CST', tz: 'Asia/Shanghai' },
  { label: 'Europe/London · London', tz: 'Europe/London' },
  { label: 'America/New_York · New York', tz: 'America/New_York' },
  { label: 'America/Los_Angeles · Los Angeles', tz: 'America/Los_Angeles' },
  { label: 'Asia/Tokyo · Tokyo', tz: 'Asia/Tokyo' },
  { label: 'Australia/Sydney · Sydney', tz: 'Australia/Sydney' },
  { label: 'Pacific/Auckland · Auckland', tz: 'Pacific/Auckland' },
];

function toJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

export default function LiveClock({ compact = false }: { compact?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [zoneChoice, setZoneChoice] = useState<string>(() => {
    try {
      return localStorage.getItem('owo-clock-zone') || 'local';
    } catch {
      return 'local';
    }
  });
  const [hour12, setHour12] = useState(() => {
    try {
      return localStorage.getItem('owo-clock-12h') === '1';
    } catch {
      return false;
    }
  });
  const [forceUtc, setForceUtc] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 200);
    return () => window.clearInterval(id);
  }, []);

  const resolvedZone = forceUtc ? 'UTC' : zoneChoice === 'local' ? undefined : zoneChoice;
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12,
    timeZone: resolvedZone,
  });
  const dateFmt = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: resolvedZone,
  });
  const offFmt = new Intl.DateTimeFormat('en-GB', {
    timeZoneName: 'longOffset',
    timeZone: resolvedZone,
  });

  const timeParts = timeFmt.formatToParts(now);
  const hm = timeParts
    .filter((p) => p.type === 'hour' || p.type === 'minute' || p.type === 'literal')
    .map((p) => p.value)
    .join('')
    .slice(0, 5);
  const sec = timeParts.find((p) => p.type === 'second')?.value ?? '00';
  const dayPeriod = timeParts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  const tzOffset = offFmt.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || 'UTC';
  const tzLabel = resolvedZone || localTz;
  const jd = toJulianDate(now);
  const secInDay = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();

  useEffect(() => {
    try {
      localStorage.setItem('owo-clock-zone', zoneChoice);
      localStorage.setItem('owo-clock-12h', hour12 ? '1' : '0');
    } catch {
      // ignore storage failures
    }
  }, [zoneChoice, hour12]);

  if (compact) {
    return (
      <span className="inline-flex items-center gap-2 font-mono text-xs text-[#f2efe8] tabular-nums">
        <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-[#f5a623]" />
        {timeFmt.format(now)}
      </span>
    );
  }

  return (
    <div className="space-y-5 p-4">
      <div className="rounded-xl border border-white/10 bg-[#0b0d13] p-4">
        <div className="flex items-center justify-between text-xs font-mono uppercase tracking-widest text-[#a7abb8]">
          <span className="flex items-center gap-2">
            <span className="live-dot inline-block h-2 w-2 rounded-full bg-[#f5a623]" />
            Live wall clock
          </span>
          <span>{forceUtc ? 'UTC' : 'LOCAL/TZ'}</span>
        </div>

        <div className="mt-4 flex items-baseline gap-2 font-mono tabular-nums">
          <span className="text-[42px] font-semibold leading-none tracking-tight text-[#f2efe8] sm:text-[48px]">{hm}</span>
          <span className="text-2xl text-[#f5a623]">:{sec}</span>
          {dayPeriod && <span className="ml-1 text-xs text-[#a7abb8]">{dayPeriod}</span>}
        </div>

        <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-white/8">
          <div className="h-full bg-[#f5a623] transition-all duration-200" style={{ width: `${(secInDay / 86400) * 100}%` }} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#a7abb8]">
          <span className="uppercase">{dateFmt.format(now)}</span>
          <span className="text-[#f2efe8]">{tzOffset}</span>
        </div>
        <div className="mt-1 truncate font-mono text-xs text-[#7dd3fc]" title={tzLabel}>
          {tzLabel}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-[#161922] p-1">
          <button
            type="button"
            onClick={() => setForceUtc(false)}
            className={`min-h-10 rounded-md text-xs font-mono font-medium transition ${!forceUtc ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:text-white'}`}
          >
            LOCAL
          </button>
          <button
            type="button"
            onClick={() => setForceUtc(true)}
            className={`min-h-10 rounded-md text-xs font-mono font-medium transition ${forceUtc ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:text-white'}`}
          >
            UTC
          </button>
        </div>
        <button
          type="button"
          onClick={() => setHour12((v) => !v)}
          className="min-h-10 rounded-lg border border-white/10 bg-[#161922] px-3 text-xs font-mono font-medium text-[#f2efe8] transition hover:border-[#f5a623]/60"
        >
          {hour12 ? '12 HOUR' : '24 HOUR'}
        </button>
      </div>

      <label className="block space-y-2">
        <span className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#a7abb8]">
          <Globe2 className="h-3.5 w-3.5 text-[#f5a623]" /> Timezone
        </span>
        <select
          value={zoneChoice}
          onChange={(e) => {
            setZoneChoice(e.target.value);
            setForceUtc(false);
          }}
          className="min-h-11 w-full rounded-lg border border-white/12 bg-[#161922] px-3 text-sm text-[#f2efe8]"
        >
          {ZONES.map((z) => (
            <option key={z.tz} value={z.tz}>
              {z.label}
            </option>
          ))}
        </select>
      </label>

      <div className="space-y-2 rounded-xl border border-white/10 bg-[#12141c] p-4 text-xs font-mono">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[#a7abb8]">
            <Timer className="h-3.5 w-3.5 text-[#f5a623]" /> Julian Date
          </span>
          <span className="tabular-nums text-[#f2efe8]">{jd.toFixed(5)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[#a7abb8]">
            <Clock3 className="h-3.5 w-3.5 text-[#f5a623]" /> Unix epoch (s)
          </span>
          <span className="tabular-nums text-[#f2efe8]">{Math.floor(now.getTime() / 1000)}</span>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[#a7abb8]">
        The wall clock always runs in real time. Pausing or accelerating the simulation changes orbital and axial motion only — never the clock.
      </p>
    </div>
  );
}
