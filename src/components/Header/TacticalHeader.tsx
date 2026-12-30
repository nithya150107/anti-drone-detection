import React, { useState, useEffect } from 'react';
import {
  Wind,
  Thermometer,
  Gauge,
  BatteryCharging,
  Mountain,
  Volume2,
  VolumeX,
  Compass,
  Radio,
  Clock,
  Sun,
  Moon,
  ShieldCheck
} from 'lucide-react';
import { EnvironmentalMetrics, HUDColorMode, ThemeMode } from '../../types/haads';
import { tacticalAudio } from '../../services/soundEffects';
import { ProjectLogo } from '../Common/ProjectLogo';

interface TacticalHeaderProps {
  env: EnvironmentalMetrics;
  hudTheme?: HUDColorMode;
  setHudTheme?: (theme: HUDColorMode) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  soundMuted: boolean;
  setSoundMuted: (muted: boolean) => void;
  activeThreatCount: number;
}

export const TacticalHeader: React.FC<TacticalHeaderProps> = ({
  env,
  hudTheme,
  setHudTheme,
  themeMode,
  setThemeMode,
  soundMuted,
  setSoundMuted,
  activeThreatCount,
}) => {
  const [timeIST, setTimeIST] = useState<string>('');
  const [timeUTC, setTimeUTC] = useState<string>('');
  const [metSeconds, setMetSeconds] = useState<number>(14294);

  const isLight = themeMode === 'light';

  useEffect(() => {
    const updateTimes = () => {
      const now = new Date();
      setTimeIST(
        now.toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' IST'
      );
      setTimeUTC(
        now.toLocaleTimeString('en-GB', {
          timeZone: 'UTC',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + 'Z'
      );
    };

    updateTimes();
    const interval = setInterval(() => {
      updateTimes();
      setMetSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const formatMET = (totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600).toString().padStart(2, '0');
    const m = Math.floor((totalSecs % 3600) / 60).toString().padStart(2, '0');
    const s = Math.floor(totalSecs % 60).toString().padStart(2, '0');
    return `MET +${h}:${m}:${s}`;
  };

  const handleSoundToggle = () => {
    const newMuted = !soundMuted;
    setSoundMuted(newMuted);
    tacticalAudio.setMuted(newMuted);
    if (!newMuted) {
      tacticalAudio.playClick();
    }
  };

  const handleThemeModeToggle = (mode: ThemeMode) => {
    tacticalAudio.playClick();
    setThemeMode(mode);
  };

  return (
    <header
      className={`w-full transition-colors duration-200 border-b backdrop-blur-xl sticky top-0 z-30 ${
        isLight
          ? 'bg-white/95 border-slate-200 text-slate-900 shadow-sm'
          : 'bg-[#080d19]/95 border-slate-800/80 text-slate-100 shadow-2xl'
      }`}
    >
      {/* 1. Top Strategic Command Ribbon */}
      <div
        className={`max-w-[1920px] mx-auto px-6 lg:px-10 py-3.5 flex flex-wrap items-center justify-between border-b gap-4 transition-colors ${
          isLight ? 'border-slate-200/80' : 'border-slate-800/60'
        }`}
      >
        {/* Left: Official Brand & Operating Base */}
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-3">
            <ProjectLogo size={36} />
            <div className="flex flex-col">
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-tactical text-xl font-bold tracking-wider uppercase leading-none ${
                    isLight ? 'text-slate-900' : 'text-white glow-text-cyan'
                  }`}
                >
                  HA-ADS TACTICAL C2
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  v2.4-PROD
                </span>
              </div>
              <span className="text-slate-500 text-xs font-medium tracking-wide mt-1 hidden sm:inline">
                HIGH-ALTITUDE ANTI-DRONE SYSTEM Â· AUTONOMOUS C2 DEFENSE CONSOLE
              </span>
            </div>
          </div>

          <div
            className={`hidden xl:flex items-center gap-2.5 pl-5 border-l text-xs font-medium ${
              isLight ? 'border-slate-200 text-slate-600' : 'border-slate-800 text-slate-400'
            }`}
          >
            <div className="w-2 h-2 rounded-full bg-cyan-500 animate-ping" />
            <Radio className="w-4 h-4 text-cyan-500" />
            <span>
              FORWARD SECTOR NODE:{' '}
              <strong className={isLight ? 'text-slate-900' : 'text-slate-200'}>
                Avinashi Air Defense Zone, Tamil Nadu
              </strong>
            </span>
          </div>
        </div>

        {/* Right: Mission Timers, Theme Mode Switcher, HUD Palette & Audio */}
        <div className="flex items-center gap-3.5 flex-wrap">
          {/* Day / Night Theme Mode Switcher */}
          <div
            className={`flex items-center gap-1 p-1 rounded-xl border shadow-inner ${
              isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-900/90 border-slate-800'
            }`}
          >
            <button
              onClick={() => handleThemeModeToggle('light')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                isLight
                  ? 'bg-white text-amber-600 shadow-sm border border-slate-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Day Operations (Light Theme)"
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">DAY OPS</span>
            </button>
            <button
              onClick={() => handleThemeModeToggle('dark')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                !isLight
                  ? 'bg-slate-800 text-cyan-400 shadow-sm border border-slate-700'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Night Operations (Dark Theme)"
            >
              <Moon className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">NIGHT OPS</span>
            </button>
          </div>

          {/* Synchronized Defense Clocks */}
          <div
            className={`flex items-center gap-3 text-xs px-4 py-2 rounded-xl border shadow-inner font-mono ${
              isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-900/90 border-slate-800'
            }`}
          >
            <Clock className="w-4 h-4 text-cyan-500" />
            <div className="flex items-center gap-2">
              <span className="text-slate-500 text-[11px]">IST:</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">{timeIST}</span>
            </div>
            <span className={isLight ? 'text-slate-300' : 'text-slate-700'}>•</span>
            <div className="flex items-center gap-2">
              <span className="text-slate-500 text-[11px]">UTC:</span>
              <span className={`font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>{timeUTC}</span>
            </div>
            <span className={isLight ? 'text-slate-300' : 'text-slate-700'}>•</span>
            <span
              className={`font-bold px-2 py-0.5 rounded border ${
                isLight
                  ? 'bg-amber-100 text-amber-700 border-amber-300'
                  : 'text-amber-400 bg-amber-950/40 border-amber-800/40'
              }`}
            >
              {formatMET(metSeconds)}
            </span>
          </div>

          {/* Sound Toggle */}
          <button
            onClick={handleSoundToggle}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition shadow-sm ${
              !soundMuted
                ? isLight
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                : isLight
                ? 'bg-slate-100 border-slate-300 text-slate-500 hover:text-slate-800'
                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            {!soundMuted ? (
              <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
            <span className="font-mono">{soundMuted ? 'MUTED' : 'TACTICAL SFX'}</span>
          </button>
        </div>
      </div>

      {/* 2. Operational Status & Environmental Telemetry Strip */}
      <div className="max-w-[1920px] mx-auto px-6 lg:px-10 py-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-stretch">
          {/* Operational Status (Cols 1-4) */}
          <div className="xl:col-span-4 tactical-card p-5 flex items-center gap-5">
            <div className="relative flex items-center justify-center w-6 h-6 shrink-0">
              <div className="absolute w-5 h-5 rounded-full bg-emerald-500 animate-ping opacity-75" />
              <div className="relative w-3.5 h-3.5 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/50" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-emerald-600 dark:text-emerald-400 font-tactical font-bold text-base tracking-wide truncate uppercase flex items-center gap-2">
                <span>SYSTEM NOMINAL / HIGH-ALTITUDE READY</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 mt-2 font-mono">
                <span
                  className={`px-2 py-0.5 rounded border font-bold ${
                    isLight
                      ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                      : 'bg-cyan-950/80 text-cyan-300 border-cyan-800/50'
                  }`}
                >
                  DEFCON 2
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${
                    isLight
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-amber-950/80 text-amber-300 border-amber-800/50'
                  }`}
                >
                  HARDENING LVL 4
                </span>
                <span
                  className={`px-2 py-0.5 rounded border ${
                    isLight
                      ? 'bg-slate-100 border-slate-300 text-slate-700'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  THREATS:{' '}
                  <strong className={activeThreatCount > 0 ? 'text-red-500 font-black' : 'text-emerald-600 font-black'}>
                    {activeThreatCount} ACTIVE
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Environmental Telemetry Cards (Cols 5-12) */}
          <div className="xl:col-span-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {/* Altitude */}
            <div className="tactical-card p-4 flex flex-col justify-between hover:border-cyan-500/50 transition">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Mountain className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" /> ALTITUDE
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                    isLight
                      ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                      : 'bg-cyan-950/80 text-cyan-400 border-cyan-800/50'
                  }`}
                >
                  AMSL
                </span>
              </div>
              <div className="mt-3">
                <div
                  className={`font-mono font-black text-xl tracking-tight ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {env.altitudeM.toLocaleString()} <span className="text-sm font-sans font-normal text-slate-400">m</span>
                </div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  {env.altitudeFt.toLocaleString()} ft
                </div>
              </div>
            </div>

            {/* Ambient Temp */}
            <div className="tactical-card p-4 flex flex-col justify-between hover:border-cyan-500/50 transition">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Thermometer className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" /> AMBIENT TEMP
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                    isLight
                      ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                      : 'bg-cyan-950/80 text-cyan-300 border-cyan-800/50'
                  }`}
                >
                  AMBIENT
                </span>
              </div>
              <div className="mt-3">
                <div className="text-cyan-600 dark:text-cyan-300 font-mono font-black text-xl tracking-tight">
                  {env.ambientTempC.toFixed(1)}°C
                </div>
                <div
                  className={`text-xs font-mono font-semibold mt-0.5 ${
                    isLight ? 'text-amber-700' : 'text-amber-400'
                  }`}
                  title="Wind Chill Index"
                >
                  Wind Chill: {env.windChillC.toFixed(0)}°C
                </div>
              </div>
            </div>

            {/* Wind Vector */}
            <div className="tactical-card p-4 flex flex-col justify-between hover:border-amber-500/50 transition">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Wind className="w-3.5 h-3.5 text-amber-500" /> WIND VECTOR
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                    isLight
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-amber-950/80 text-amber-400 border-amber-800/50'
                  }`}
                >
                  <Compass className="w-3 h-3" /> {env.windDirection}
                </span>
              </div>
              <div className="mt-3">
                <div
                  className={`font-mono font-black text-xl tracking-tight ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {env.windSpeedKmh} <span className="text-sm font-sans font-normal text-slate-400">km/h</span>
                </div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    isLight ? 'text-amber-700 font-medium' : 'text-amber-400/90'
                  }`}
                >
                  Coastal Plains Wind
                </div>
              </div>
            </div>

            {/* Air Pressure */}
            <div className="tactical-card p-4 flex flex-col justify-between hover:border-emerald-500/50 transition">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> AIR DENSITY
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                    isLight
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-emerald-950/80 text-emerald-400 border-emerald-800/50'
                  }`}
                >
                  LOW BARO
                </span>
              </div>
              <div className="mt-3">
                <div
                  className={`font-mono font-black text-xl tracking-tight ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {env.airPressureKpa} <span className="text-sm font-sans font-normal text-slate-400">kPa</span>
                </div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    isLight ? 'text-emerald-700 font-medium' : 'text-emerald-400/90'
                  }`}
                >
                  RF Loss Comp Active
                </div>
              </div>
            </div>

            {/* Power Thermal */}
            <div className="col-span-2 sm:col-span-1 tactical-card p-4 flex flex-col justify-between hover:border-emerald-500/50 transition">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5 font-semibold">
                  <BatteryCharging className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> PWR CORE
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border animate-pulse ${
                    isLight
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-emerald-950/80 text-emerald-400 border-emerald-800/50'
                  }`}
                >
                  HEATER ON
                </span>
              </div>
              <div className="mt-3">
                <div className="text-emerald-600 dark:text-emerald-400 font-mono font-black text-xl tracking-tight">
                  +{env.batteryTempC.toFixed(1)}°C
                </div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  LiFePO4 Core Safe
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
