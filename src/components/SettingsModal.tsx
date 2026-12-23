import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { QualityMode, StyleMode } from '../scene/ObservatoryEngine';

export interface SettingsState {
  paused: boolean;
  spinEnabled: boolean;
  orbitEnabled: boolean;
  speed: number;
  orbitsVisible: boolean;
  labelsVisible: boolean;
  moonOrbitsVisible: boolean;
  autoRotateOverview: boolean;
  styleMode: StyleMode;
  pixelSize: number;
  quality: QualityMode;
  fpsTarget: number;
}

interface Props {
  open: boolean;
  settings: SettingsState;
  onChange: (patch: Partial<SettingsState>) => void;
  onClose: () => void;
  onResetCamera: () => void;
}

function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div>
        <div className="text-sm text-[#f2efe8]">{label}</div>
        {desc && <div className="text-xs text-[#a7abb8]">{desc}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-[#f5a623]' : 'bg-white/15'}`}
      >
        <span className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-[#0c0d12] transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
}

export default function SettingsModal({ open, settings, onChange, onClose, onResetCamera }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-white/14 bg-[#0f1118] shadow-2xl sm:rounded-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0f1118]/95 px-5 py-4 backdrop-blur">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#f5a623]">Observatory control</p>
            <h2 id="settings-title" className="text-lg font-semibold">Display &amp; motion settings</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#c7cad3] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-5">
          <section>
            <h3 className="mb-1 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Time &amp; motion</h3>
            <Toggle checked={!settings.paused} onChange={(v) => onChange({ paused: !v })} label="Simulation running" desc="Wall clock keeps ticking regardless" />
            <Toggle checked={settings.spinEnabled} onChange={(v) => onChange({ spinEnabled: v })} label="Axial rotation" />
            <Toggle checked={settings.orbitEnabled} onChange={(v) => onChange({ orbitEnabled: v })} label="Orbital revolution" />
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-[#c7cad3]">Simulation speed</span>
                <span className="text-[#f5a623]">{settings.speed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={50}
                step={0.1}
                value={settings.speed}
                onChange={(e) => onChange({ speed: Number(e.target.value) })}
                className="w-full"
                aria-label="Simulation speed"
              />
              <div className="flex gap-1.5">
                {[0.5, 1, 5, 20, 50].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChange({ speed: s })}
                    className={`min-h-9 flex-1 rounded-md font-mono text-xs transition ${settings.speed === s ? 'bg-[#f5a623] text-[#0c0d12]' : 'bg-white/6 text-[#c7cad3]'}`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="mb-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Visual style</h3>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['color', 'True Color', 'Natural textures & sunlight'],
                  ['mono', 'Pixel Mono', 'Bayer dither phosphor'],
                  ['ditherColor', 'Pixel Color', 'Retro colour quantise'],
                ] as const
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ styleMode: id })}
                  className={`min-h-20 rounded-lg border p-2.5 text-left transition ${settings.styleMode === id ? 'border-[#f5a623] bg-[#f5a623]/12' : 'border-white/10 bg-[#161922] hover:border-white/25'}`}
                >
                  <div className="text-xs font-semibold text-[#f2efe8]">{title}</div>
                  <div className="mt-1 text-[11px] leading-tight text-[#a7abb8]">{sub}</div>
                </button>
              ))}
            </div>
            {settings.styleMode !== 'color' && (
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between font-mono text-xs text-[#c7cad3]">
                  <span>Pixel block size</span>
                  <span>{settings.pixelSize.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={0.5}
                  value={settings.pixelSize}
                  onChange={(e) => onChange({ pixelSize: Number(e.target.value) })}
                  aria-label="Pixel block size"
                  className="w-full"
                />
              </div>
            )}
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="mb-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Scene layers</h3>
            <Toggle checked={settings.orbitsVisible} onChange={(v) => onChange({ orbitsVisible: v })} label="Planet & dwarf orbit paths" />
            <Toggle checked={settings.labelsVisible} onChange={(v) => onChange({ labelsVisible: v })} label="Body labels" />
            <Toggle checked={settings.moonOrbitsVisible} onChange={(v) => onChange({ moonOrbitsVisible: v })} label="Moon orbit rings when nearby" />
            <Toggle
              checked={settings.autoRotateOverview}
              onChange={(v) => onChange({ autoRotateOverview: v })}
              label="Overview camera drift"
              desc="Slow cinematic rotation in system overview; manual drag always wins"
            />
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="mb-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Surface quality</h3>
            <p className="mb-3 text-xs leading-relaxed text-[#a7abb8]">
              All textures ship locally inside the observatory — no external 4K downloads or missing moon maps. Ultra increases anisotropic filtering and pixel-ratio sharpness.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['standard', 'Standard', 'Balanced sharpness + adaptive FPS'],
                  ['ultra', 'Ultra Detail', 'Max anisotropy & native DPR'],
                ] as const
              ).map(([id, label, desc]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ quality: id })}
                  className={`min-h-16 rounded-lg border p-3 text-left transition ${settings.quality === id ? 'border-[#f5a623] bg-[#f5a623]/12' : 'border-white/10 bg-[#161922]'}`}
                >
                  <div className="text-xs font-semibold text-[#f2efe8]">{label}</div>
                  <div className="mt-1 text-[11px] leading-tight text-[#a7abb8]">{desc}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="mb-2 font-mono text-xs uppercase tracking-wider text-[#a7abb8]">Frame-rate target</h3>
            <div className="grid grid-cols-2 gap-2">
              {[30, 60].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onChange({ fpsTarget: f })}
                  className={`min-h-10 rounded-lg font-mono text-xs transition ${settings.fpsTarget === f ? 'bg-[#f5a623] text-[#0c0d12]' : 'bg-[#161922] text-[#c7cad3]'}`}
                >
                  {f} FPS {f === 60 ? '(smooth)' : '(battery saver)'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onResetCamera();
                onClose();
              }}
              className="mt-4 min-h-11 w-full rounded-lg border border-white/12 bg-white/5 text-xs font-medium text-[#f2efe8] transition hover:border-[#f5a623]/50"
            >
              Reset camera to system overview
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
