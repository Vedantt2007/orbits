import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Eye,
  EyeOff,
  Grid3x3,
  Globe2,
  Layers,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag,
  Weight,
  X,
} from 'lucide-react';
import { BODIES, BODY_MAP, gravityG } from './data/bodies';
import type { ViewpointId } from './data/bodies';
import { ObservatoryEngine } from './scene/ObservatoryEngine';
import type { StyleMode } from './scene/ObservatoryEngine';
import WeightLab from './components/WeightLab';
import BodyInspector, { PlanetThumb } from './components/BodyInspector';
import LiveClock from './components/LiveClock';
import BodiesDirectory from './components/BodiesDirectory';
import SettingsModal from './components/SettingsModal';
import type { SettingsState } from './components/SettingsModal';
import FallbackOrbitCanvas from './components/FallbackOrbitCanvas';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [query]);
  return matches;
}

const INITIAL_SETTINGS: SettingsState = {
  paused: false,
  spinEnabled: true,
  orbitEnabled: true,
  speed: 1,
  orbitsVisible: true,
  labelsVisible: true,
  moonOrbitsVisible: true,
  autoRotateOverview: false,
  styleMode: 'color',
  pixelSize: 2.5,
  quality: 'standard',
  fpsTarget: 60,
};

export default function App() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const [entered, setEntered] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'observatory' | 'bodies'>('observatory');
  const [rightTab, setRightTab] = useState<'weight' | 'body' | 'clock'>('weight');
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [leftRailOpen, setLeftRailOpen] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<SettingsState>(INITIAL_SETTINGS);

  const [worldId, setWorldId] = useState('earth');
  const [followScene, setFollowScene] = useState(false);
  const [unit, setUnit] = useState<'kg' | 'lb'>(() => {
    try {
      return localStorage.getItem('orbital-weight-unit-v1') === 'lb' ? 'lb' : 'kg';
    } catch {
      return 'kg';
    }
  });

  const [webglFailed, setWebglFailed] = useState(false);
  const [fpsInfo, setFpsInfo] = useState({ fps: 60, ms: 16.7, draws: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dirSearch, setDirSearch] = useState('');
  const [dirFilter, setDirFilter] = useState<'all' | 'planet' | 'moon' | 'dwarf'>('all');
  const [viewpointNotice, setViewpointNotice] = useState('');

  const viewportRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ObservatoryEngine | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    try {
      localStorage.setItem('orbital-weight-unit-v1', unit);
    } catch {
      // ignore
    }
  }, [unit]);

  // Keep right panel sensible when crossing desktop/mobile breakpoint
  useEffect(() => {
    if (isDesktop) {
      setMobilePanelOpen(false);
    } else {
      setRightPanelOpen(false);
      setMobilePanelOpen(false);
    }
  }, [isDesktop]);

  // Follow-scene sync for Gravity Lab
  useEffect(() => {
    if (followScene && selectedId && BODY_MAP[selectedId]) {
      setWorldId(selectedId);
    }
  }, [followScene, selectedId]);

  // Engine mount — once per session, disposed cleanly on unmount
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('nowebgl') === '1') {
      setWebglFailed(true);
      return;
    }

    let disposed = false;
    try {
      const engine = new ObservatoryEngine(host, {
        onSelect: (id) => {
          handleSelectRef.current(id);
        },
        onHover: (id) => setHoveredId(id),
        onFps: (fps, ms, draws) => setFpsInfo({ fps, ms, draws }),
        onContextLost: () => {
          window.setTimeout(() => {
            if (disposed) return;
            engineRef.current?.dispose();
            engineRef.current = null;
            setWebglFailed(true);
          }, 0);
        },
      });
      engineRef.current = engine;
      (window as unknown as Record<string, unknown>).__OBS_ENGINE__ = engine;
      engine.setSettings(settingsRef.current);
      (window as unknown as Record<string, unknown>).__seek = (t: number) => engine.seek(t);
    } catch (err) {
      console.warn('WebGL unavailable — using interactive 2D orbital view.', err);
      host.innerHTML = '';
      setWebglFailed(true);
      (window as unknown as Record<string, unknown>).__SCENE_READY__ = true;
    }

    return () => {
      disposed = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      host.querySelectorAll('canvas').forEach((c) => c.remove());
      host.querySelectorAll('.scene-label-layer').forEach((l) => l.remove());
      (window as unknown as Record<string, unknown>).__SCENE_READY__ = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push settings into engine
  useEffect(() => {
    engineRef.current?.setSettings(settings);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<SettingsState>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectBody = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (engineRef.current) {
        engineRef.current.setSelected(id, 'lit');
      } else {
        (window as unknown as Record<string, unknown>).__pendingSelect = id;
      }
      if (id) {
        if (isDesktop) {
          if (rightTab !== 'weight' || !followScene) {
            setRightTab('body');
          }
          setRightPanelOpen(true);
        }
      }
    },
    [isDesktop, rightTab, followScene],
  );

  const handleSelectRef = useRef(handleSelectBody);
  handleSelectRef.current = handleSelectBody;

  const handleViewpoint = useCallback(
    (vp: ViewpointId) => {
      const target = selectedId || 'earth';
      if (!selectedId) setSelectedId(target);
      engineRef.current?.setSelected(target, vp);
      const labels: Record<ViewpointId, string> = {
        overview: 'Overview camera',
        lit: 'Lit side viewpoint',
        terminator: 'Terminator viewpoint',
        polar: 'Polar viewpoint',
        night: 'Night side viewpoint',
        detail: 'Close detail viewpoint',
        rings: 'Ring plane viewpoint',
      };
      setViewpointNotice(labels[vp]);
      window.setTimeout(() => setViewpointNotice(''), 2400);
    },
    [selectedId],
  );

  const enterObservatory = useCallback(() => {
    setEntered(true);
    setActiveSection('observatory');
  }, []);

  const handleWeighHere = useCallback(
    (id: string) => {
      setWorldId(id);
      setFollowScene(false);
      setRightTab('weight');
      setEntered(true);
      setActiveSection('observatory');
      if (isDesktop) setRightPanelOpen(true);
      else setMobilePanelOpen(true);
    },
    [isDesktop],
  );

  const handleInspect3D = useCallback(
    (id: string) => {
      setActiveSection('observatory');
      handleSelectBody(id);
      if (!isDesktop) {
        setMobilePanelOpen(false);
      } else {
        setRightTab('body');
        setRightPanelOpen(true);
      }
    },
    [handleSelectBody, isDesktop],
  );

  const resetOverview = useCallback(() => {
    setSelectedId(null);
    setActiveSection('observatory');
    engineRef.current?.overview();
  }, []);

  const stepBody = useCallback(
    (dir: 1 | -1) => {
      const order = BODIES.map((b) => b.id);
      const idx = selectedId ? order.indexOf(selectedId) : -1;
      const nextIdx = idx < 0 ? (dir === 1 ? 0 : order.length - 1) : (idx + dir + order.length) % order.length;
      handleSelectBody(order[nextIdx]);
    },
    [selectedId, handleSelectBody],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (!entered) {
          setEntered(true);
          return;
        }
        if (!isDesktop && mobilePanelOpen) {
          setMobilePanelOpen(false);
          return;
        }
        return;
      }
      if (typing || settingsOpen) return;
      if (!entered) {
        if (e.key === 'Enter') setEntered(true);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepBody(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBody(-1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setSettings((s) => ({ ...s, paused: !s.paused }));
      } else if (e.key.toLowerCase() === 'o') {
        resetOverview();
      } else if (e.key === '1') {
        updateSettings({ styleMode: 'color' });
      } else if (e.key === '2') {
        updateSettings({ styleMode: 'mono' });
      } else if (e.key === '3') {
        updateSettings({ styleMode: 'ditherColor' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entered, settingsOpen, stepBody, resetOverview, updateSettings, isDesktop, mobilePanelOpen]);

  const isRailVisible = isDesktop && leftRailOpen && activeSection === 'observatory';
  const isPanelVisible = activeSection === 'observatory' && (isDesktop ? rightPanelOpen : mobilePanelOpen);
  const showOverlays = entered && activeSection === 'observatory' && (isDesktop || !mobilePanelOpen);

  const filteredDirBodies = useMemo(() => {
    return BODIES.filter((b) => {
      const catMatch =
        dirFilter === 'all'
          ? true
          : dirFilter === 'planet'
            ? b.category === 'planet' || b.category === 'star'
            : b.category === dirFilter;
      const q = dirSearch.trim().toLowerCase();
      return catMatch && (!q || b.name.toLowerCase().includes(q) || (b.parentId ? BODY_MAP[b.parentId].name.toLowerCase().includes(q) : false));
    });
  }, [dirSearch, dirFilter]);

  const selectedBody = selectedId ? BODY_MAP[selectedId] : null;
  const styleLabel = settings.styleMode === 'color' ? 'TRUE COLOR' : settings.styleMode === 'mono' ? 'PIXEL MONO' : 'PIXEL COLOR';

  return (
    <div className="min-h-dvh bg-[#08090d] text-[#f2efe8]">
      {/* Persistent 3D / 2D stage */}
      <div
        className={`viewport-host ${isRailVisible ? 'rail-open' : ''} ${isPanelVisible && isDesktop ? 'panel-open' : ''}`}
        style={{ visibility: activeSection === 'bodies' && entered ? 'hidden' : 'visible' }}
        aria-label="Solar system viewport"
      >
        <div ref={viewportRef} className="h-full w-full" />
        {webglFailed && (
          <FallbackOrbitCanvas
            selectedId={selectedId}
            onSelect={(id) => handleSelectBody(id)}
            paused={settings.paused}
            speed={settings.speed}
            labelsVisible={settings.labelsVisible}
            orbitsVisible={settings.orbitsVisible}
          />
        )}
      </div>

      {/* Top header */}
      <header className="glass-panel fixed inset-x-0 top-0 z-30 flex h-[60px] items-center justify-between gap-2 border-b border-t-0 border-x-0 px-3 sm:px-4">
        <button
          type="button"
          onClick={() => {
            resetOverview();
            if (!isDesktop) setMobilePanelOpen(false);
          }}
          className="flex min-w-0 items-center gap-2.5 text-left"
          aria-label="Return to system overview"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f5a623]/14 text-[#f5a623]">
            <Orbit className="h-5 w-5" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-bold tracking-wider sm:text-sm">ORBITAL WEIGHT</span>
            <span className="block whitespace-nowrap font-mono text-[10px] tracking-widest text-[#f5a623]">OBSERVATORY<span className="hidden sm:inline"> · {styleLabel}</span></span>
          </span>
        </button>

        {/* Desktop primary nav */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {(
            [
              ['observatory', 'Observatory'],
              ['bodies', `Worlds (${BODIES.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveSection(id);
                if (id === 'bodies') {
                  setMobilePanelOpen(false);
                } else if (!isDesktop) {
                  setMobilePanelOpen(false);
                }
              }}
              className={`relative min-h-11 px-3 text-sm font-medium transition ${activeSection === id ? 'text-[#f2efe8]' : 'text-[#a7abb8] hover:text-white'}`}
            >
              {label}
              {activeSection === id && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-[#f5a623]" />}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setActiveSection('observatory');
              setRightTab('weight');
              if (isDesktop) setRightPanelOpen(true);
              else setMobilePanelOpen(true);
            }}
            className={`min-h-11 px-3 text-sm font-medium transition ${rightTab === 'weight' && isPanelVisible && activeSection === 'observatory' ? 'text-[#f5a623]' : 'text-[#a7abb8] hover:text-white'}`}
          >
            Gravity Lab
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Visual style quick switch */}
          <div className="flex rounded-lg border border-white/10 bg-[#12141c] p-0.5" role="group" aria-label="Visual style">
            {(
              [
                ['color', 'Color', Sun],
                ['mono', 'Mono', Grid3x3],
                ['ditherColor', 'Pixel', Sparkles],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = settings.styleMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => updateSettings({ styleMode: id as StyleMode })}
                  title={`${label} rendering style`}
                  aria-label={`${label} rendering style`}
                  aria-pressed={active}
                  className={`flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition sm:px-2.5 ${active ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:text-white'}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveSection('observatory');
              setRightTab('clock');
              if (isDesktop) setRightPanelOpen(true);
              else setMobilePanelOpen(true);
            }}
            className="hidden min-h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#12141c] px-3 text-xs font-mono tabular-nums text-[#f2efe8] transition hover:border-[#f5a623]/50 xl:flex"
            title="Open live clock settings"
          >
            <Clock3 className="h-3.5 w-3.5 text-[#f5a623]" />
            <LiveClock compact />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#12141c] text-[#e6e3dc] transition hover:border-[#f5a623]/60 hover:text-[#f5a623]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Left directory rail (desktop) */}
      {isRailVisible && entered && (
        <aside className="glass-panel fixed bottom-0 left-0 top-[60px] z-20 flex w-64 flex-col border-l-0 border-t-0 border-b-0" aria-label="Body directory">
          <div className="space-y-2.5 border-b border-white/8 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#a7abb8]">Directory · 20</span>
              <button
                type="button"
                onClick={() => setLeftRailOpen(false)}
                aria-label="Collapse directory"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#a7abb8] transition hover:bg-white/8 hover:text-white"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a7abb8]" />
              <input
                type="search"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Find world…"
                aria-label="Filter directory worlds"
                className="min-h-10 w-full rounded-lg border border-white/10 bg-[#161922] pl-8 pr-2 text-xs text-[#f2efe8] placeholder:text-[#7c8090]"
              />
            </div>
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
                  onClick={() => setDirFilter(id)}
                  className={`min-h-7 rounded-md px-2 font-mono text-[10px] transition ${dirFilter === id ? 'bg-[#f5a623] text-[#0c0d12]' : 'bg-white/6 text-[#a7abb8] hover:text-white'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {filteredDirBodies.length === 0 && (
              <p className="p-4 text-center text-xs text-[#a7abb8]">No matching worlds.</p>
            )}
            {filteredDirBodies.map((b) => {
              const active = selectedId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleSelectBody(b.id)}
                  className={`mb-1 flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left transition ${active ? 'bg-[#f5a623]/15 text-[#f2efe8] ring-1 ring-[#f5a623]/40' : 'text-[#d6d4cd] hover:bg-white/5'}`}
                >
                  <PlanetThumb texture={b.texture} color={b.color} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{b.name}</span>
                    {b.parentId && <span className="block truncate font-mono text-[10px] text-[#8c91a1]">of {BODY_MAP[b.parentId].name}</span>}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums" style={{ color: active ? '#f5a623' : '#a7abb8' }}>
                    {gravityG(b.gravity)}g
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Full-width 20-world directory page */}
      {activeSection === 'bodies' && entered && (
        <div className="observatory-grid fixed inset-x-0 bottom-[60px] top-[60px] z-10 overflow-y-auto bg-[#08090d]/96 lg:bottom-0">
          <BodiesDirectory onInspect3D={handleInspect3D} onWeighHere={handleWeighHere} />
        </div>
      )}

      {/* Scene overlays (HUD + bottom dock) */}
      {showOverlays && (
        <div className={`scene-overlays ${isRailVisible ? 'rail-open' : ''} ${isPanelVisible && isDesktop ? 'panel-open' : ''}`}>
          {/* Top-left status / selection chip */}
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2">
            {isDesktop && !leftRailOpen && (
              <button
                type="button"
                onClick={() => setLeftRailOpen(true)}
                className="glass-panel flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#e6e3dc] transition hover:border-[#f5a623]/50"
              >
                <PanelLeftOpen className="h-4 w-4 text-[#f5a623]" /> Worlds
              </button>
            )}

            <div className="glass-panel flex items-center gap-3 rounded-lg px-3 py-2">
              {selectedBody ? (
                <>
                  <PlanetThumb texture={selectedBody.texture} color={selectedBody.color} size={26} />
                  <div>
                    <div className="text-xs font-semibold text-[#f2efe8]">
                      {selectedBody.name}{' '}
                      <span className="font-mono font-normal text-[#f5a623]">· {gravityG(selectedBody.gravity)} g</span>
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#a7abb8]">
                      {viewpointNotice || selectedBody.kind}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isDesktop) {
                        setRightTab('body');
                        setRightPanelOpen(true);
                      } else {
                        setRightTab('body');
                        setMobilePanelOpen(true);
                      }
                    }}
                    className="ml-1 rounded-md bg-white/8 px-2 py-1 font-mono text-[10px] uppercase text-[#e6e3dc] transition hover:bg-[#f5a623] hover:text-[#0c0d12]"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={resetOverview}
                    aria-label="Back to overview"
                    className="rounded-md p-1 text-[#a7abb8] transition hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#f2efe8]">
                    <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-[#f5a623]" />
                    Solar System · 20 selectable worlds
                  </div>
                  <div className="font-mono text-[10px] text-[#a7abb8]">Drag to orbit · Scroll to zoom · Click any body</div>
                </div>
              )}
            </div>

            {webglFailed && (
              <div className="glass-panel flex items-center gap-2 rounded-lg border-[#f5a623]/40 px-3 py-2 text-xs text-[#f5a623]">
                <span>2D orbital mode · WebGL unavailable</span>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded border border-[#f5a623]/50 px-2 py-0.5 text-[11px] hover:bg-[#f5a623]/15"
                >
                  Retry 3D
                </button>
              </div>
            )}
          </div>

          {/* Top-right workspace reopen on desktop */}
          {isDesktop && !rightPanelOpen && (
            <div className="pointer-events-auto absolute right-3 top-3">
              <button
                type="button"
                onClick={() => setRightPanelOpen(true)}
                className="glass-panel flex h-10 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[#e6e3dc] transition hover:border-[#f5a623]/50"
              >
                <PanelRightOpen className="h-4 w-4 text-[#f5a623]" /> Gravity Lab
              </button>
            </div>
          )}

          {/* Telemetry & bottom control dock */}
          <div className="absolute inset-x-0 bottom-3 flex flex-col items-center gap-2 px-3">
            <div className="hidden w-full max-w-xl items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8c91a1] sm:flex">
              <span>
                {hoveredId ? `Target: ${BODY_MAP[hoveredId].name}` : settings.paused ? 'Simulation paused · clock live' : 'Orbital simulation live'}
              </span>
              <span>
                {fpsInfo.fps} FPS · {fpsInfo.draws} DRAWS
              </span>
            </div>

            <div className="pointer-events-auto glass-panel flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl px-2 py-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => updateSettings({ paused: !settings.paused })}
                className={`flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${settings.paused ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#e6e3dc] hover:bg-white/8'}`}
                title="Pause / resume simulation (Space)"
              >
                {settings.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                <span className="hidden sm:inline">{settings.paused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ spinEnabled: !settings.spinEnabled })}
                aria-pressed={settings.spinEnabled}
                className={`h-10 rounded-lg px-2.5 text-xs font-medium transition ${settings.spinEnabled ? 'bg-white/10 text-[#f2efe8]' : 'text-[#8c91a1] hover:text-white'}`}
                title="Toggle axial spin"
              >
                Spin
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ orbitEnabled: !settings.orbitEnabled })}
                aria-pressed={settings.orbitEnabled}
                className={`h-10 rounded-lg px-2.5 text-xs font-medium transition ${settings.orbitEnabled ? 'bg-white/10 text-[#f2efe8]' : 'text-[#8c91a1] hover:text-white'}`}
                title="Toggle orbital revolution"
              >
                Orbit
              </button>

              <div className="flex h-10 items-center gap-1.5 rounded-lg bg-white/[0.03] px-2">
                <span className="font-mono text-[10px] text-[#a7abb8]">SPD</span>
                <input
                  type="range"
                  min={0.1}
                  max={20}
                  step={0.1}
                  value={settings.speed}
                  onChange={(e) => updateSettings({ speed: Number(e.target.value) })}
                  aria-label="Simulation speed"
                  className="w-14 sm:w-20"
                />
                <button
                  type="button"
                  onClick={() => {
                    const presets = [0.5, 1, 5, 20];
                    const next = presets.find((p) => p > settings.speed + 0.05) ?? presets[0];
                    updateSettings({ speed: next });
                  }}
                  className="min-w-[34px] font-mono text-[11px] text-[#f5a623]"
                  title="Cycle speed presets"
                >
                  {settings.speed.toFixed(1)}×
                </button>
              </div>

              <button
                type="button"
                onClick={() => updateSettings({ orbitsVisible: !settings.orbitsVisible })}
                aria-pressed={settings.orbitsVisible}
                className={`flex h-10 items-center gap-1 rounded-lg px-2 text-xs transition ${settings.orbitsVisible ? 'text-[#e6e3dc] hover:bg-white/8' : 'text-[#8c91a1] hover:text-white'}`}
                title="Toggle orbit paths"
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Paths</span>
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ labelsVisible: !settings.labelsVisible })}
                aria-pressed={settings.labelsVisible}
                className={`flex h-10 items-center gap-1 rounded-lg px-2 text-xs transition ${settings.labelsVisible ? 'text-[#e6e3dc] hover:bg-white/8' : 'text-[#8c91a1] hover:text-white'}`}
                title="Toggle labels"
              >
                {settings.labelsVisible ? <Tag className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span className="hidden md:inline">Labels</span>
              </button>

              {settings.styleMode !== 'color' && (
                <div className="flex h-10 items-center rounded-lg bg-white/6 font-mono text-xs">
                  <button
                    type="button"
                    onClick={() => updateSettings({ pixelSize: Math.max(1, settings.pixelSize - 0.5) })}
                    className="h-10 w-8 rounded-l-lg hover:bg-white/10"
                    aria-label="Decrease pixel size"
                  >
                    −
                  </button>
                  <span className="px-1 text-[10px] text-[#f5a623]">{settings.pixelSize}px</span>
                  <button
                    type="button"
                    onClick={() => updateSettings({ pixelSize: Math.min(6, settings.pixelSize + 0.5) })}
                    className="h-10 w-8 rounded-r-lg hover:bg-white/10"
                    aria-label="Increase pixel size"
                  >
                    +
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={resetOverview}
                className="flex h-10 items-center gap-1 rounded-lg px-2 text-xs text-[#e6e3dc] transition hover:bg-white/8"
                title="Reset to overview (O)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Reset</span>
              </button>

              <div className="flex h-10 items-center border-l border-white/10 pl-1">
                <button
                  type="button"
                  onClick={() => stepBody(-1)}
                  aria-label="Previous world"
                  className="flex h-9 w-8 items-center justify-center rounded-md text-[#c7cad3] transition hover:bg-white/10 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepBody(1)}
                  aria-label="Next world"
                  className="flex h-9 w-8 items-center justify-center rounded-md text-[#c7cad3] transition hover:bg-white/10 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right workspace panel — ONE instance shared by desktop & mobile */}
      {isPanelVisible && entered && (
        <aside
          className={`glass-panel flex flex-col border-b-0 ${
            isDesktop
              ? 'fixed bottom-0 right-0 top-[60px] z-20 workspace-panel border-l-0 border-t-0 border-r-0'
              : 'fixed bottom-[60px] left-0 right-0 top-[60px] z-20 bg-[#0e1016] border-t-0 border-x-0'
          }`}
          aria-label="Workspace panel"
        >
          <div className="flex items-center gap-1 border-b border-white/10 bg-[#11131b] px-2 py-2">
            {(
              [
                ['weight', 'Gravity', Weight],
                ['body', 'World', Globe2],
                ['clock', 'Clock', Clock3],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightTab(id)}
                className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg font-mono text-xs font-medium transition ${rightTab === id ? 'bg-[#f5a623] text-[#0c0d12]' : 'text-[#a7abb8] hover:bg-white/6 hover:text-white'}`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (isDesktop) setRightPanelOpen(false);
                else setMobilePanelOpen(false);
              }}
              aria-label="Close workspace panel"
              className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-[#a7abb8] transition hover:bg-white/8 hover:text-white"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {rightTab === 'weight' && (
              <WeightLab
                worldId={worldId}
                onWorldIdChange={(id) => {
                  setWorldId(id);
                  setFollowScene(false);
                }}
                followScene={followScene}
                onFollowSceneChange={setFollowScene}
                unit={unit}
                onUnitChange={setUnit}
                onFocusWorldIn3D={handleInspect3D}
              />
            )}
            {rightTab === 'body' && (
              <BodyInspector
                bodyId={selectedId}
                onSelectBody={handleSelectBody}
                onViewpoint={handleViewpoint}
                onWeighHere={handleWeighHere}
              />
            )}
            {rightTab === 'clock' && <LiveClock />}
          </div>
        </aside>
      )}

      {/* Mobile bottom navigation */}
      {entered && !isDesktop && (
        <nav
          className="glass-panel fixed inset-x-0 bottom-0 z-30 grid h-[60px] grid-cols-4 border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)]"
          aria-label="Mobile navigation"
        >
          {(
            [
              ['scene', 'Scene', Compass],
              ['bodies', 'Worlds', Orbit],
              ['gravity', 'Gravity', Weight],
              ['info', 'Inspect', Eye],
            ] as const
          ).map(([id, label, Icon]) => {
            const active =
              id === 'scene'
                ? activeSection === 'observatory' && !mobilePanelOpen
                : id === 'bodies'
                  ? activeSection === 'bodies'
                  : id === 'gravity'
                    ? mobilePanelOpen && rightTab === 'weight' && activeSection === 'observatory'
                    : mobilePanelOpen && (rightTab === 'body' || rightTab === 'clock') && activeSection === 'observatory';
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'scene') {
                    setActiveSection('observatory');
                    setMobilePanelOpen(false);
                  } else if (id === 'bodies') {
                    setActiveSection('bodies');
                    setMobilePanelOpen(false);
                  } else if (id === 'gravity') {
                    setActiveSection('observatory');
                    setRightTab('weight');
                    setMobilePanelOpen(true);
                  } else {
                    setActiveSection('observatory');
                    if (rightTab === 'weight') setRightTab('body');
                    setMobilePanelOpen(true);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${active ? 'text-[#f5a623]' : 'text-[#a7abb8]'}`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </nav>
      )}

      {/* Intro landing overlay — live 3D visible behind it */}
      {!entered && (
        <div className="observatory-grid fixed inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-[#08090d]/75 via-[#08090d]/52 to-[#08090d]/85 px-5 text-center backdrop-blur-[1.5px]">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#f5a623]/40 bg-[#0f1117]/90 text-[#f5a623] shadow-[0_0_50px_rgba(245,166,35,0.22)]">
            <Orbit className="h-9 w-9" strokeWidth={1.4} />
          </div>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-[#f5a623]">Live Orbital Observatory · 02</p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
            Orbital Weight Observatory
          </h1>
          <p className="mt-3 text-base font-medium text-[#f2efe8] sm:text-lg">Twenty worlds. Real gravity. One live clock.</p>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#c7cad3]">
            Explore the Sun, planets, moons and dwarf worlds in natural colour or Bayer-dithered pixel mode — and measure what your crew weighs across all of them.
          </p>

          <div className="mt-8 flex w-full max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={enterObservatory}
              className="min-h-12 rounded-xl bg-[#f5a623] px-7 text-sm font-semibold text-[#0c0d12] shadow-[0_10px_35px_rgba(245,166,35,0.28)] transition hover:bg-[#ffb838]"
            >
              Enter observatory →
            </button>
            <button
              type="button"
              onClick={() => {
                enterObservatory();
                setRightTab('weight');
                if (isDesktop) setRightPanelOpen(true);
                else setMobilePanelOpen(true);
              }}
              className="glass-panel min-h-12 rounded-xl px-6 text-sm font-semibold text-[#f2efe8] transition hover:border-[#f5a623]/60"
            >
              Open Gravity Lab
            </button>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-[10px] uppercase tracking-widest text-[#a7abb8]">
            <span>20 gravity worlds</span>
            <span>Bayer 8×8 pixel shader</span>
            <span>Local textures · zero 404</span>
          </div>
          <p className="mt-4 font-mono text-[10px] text-[#7c8090]">Press Enter or Esc to enter · Sizes &amp; distances display-adjusted</p>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSettingsOpen(false)}
        onResetCamera={resetOverview}
      />
    </div>
  );
}
