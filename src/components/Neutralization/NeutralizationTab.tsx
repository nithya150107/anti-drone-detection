import React, { useState } from 'react';
import {
  Radio,
  Zap,
  ShieldAlert,
  AlertOctagon,
  Lock,
  Unlock,
  Crosshair,
  Sliders,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { TargetTrack, NeutralizationControls, ThemeMode } from '../../types/haads';
import { tacticalAudio } from '../../services/soundEffects';

interface NeutralizationTabProps {
  controls: NeutralizationControls;
  targets: TargetTrack[];
  onUpdateControls: (newControls: Partial<NeutralizationControls>) => void;
  onNeutralizeTarget: (targetId: string, method: 'JAMMER' | 'LASER' | 'NET') => void;
  themeMode?: ThemeMode;
}

export const NeutralizationTab: React.FC<NeutralizationTabProps> = ({
  controls,
  targets,
  onUpdateControls,
  onNeutralizeTarget,
  themeMode = 'light',
}) => {
  const [laserFiringAnimation, setLaserFiringAnimation] = useState<boolean>(false);
  const [netDeployAnimation, setNetDeployAnimation] = useState<boolean>(false);

  const isLight = themeMode === 'light';

  const handleToggle24 = () => {
    tacticalAudio.playClick();
    const nextState = !controls.rfJammer24Active;
    onUpdateControls({ rfJammer24Active: nextState });
    if (nextState) {
      tacticalAudio.playJammerEngage();
    }
  };

  const handleToggle58 = () => {
    tacticalAudio.playClick();
    const nextState = !controls.rfJammer58Active;
    onUpdateControls({ rfJammer58Active: nextState });
    if (nextState) {
      tacticalAudio.playJammerEngage();
    }
  };

  const handleToggleGnss = () => {
    tacticalAudio.playClick();
    const nextState = !controls.gnssSpoofingActive;
    onUpdateControls({ gnssSpoofingActive: nextState });
    if (nextState) {
      tacticalAudio.playLockSound();
    }
  };

  const handleArmLaser = () => {
    tacticalAudio.playClick();
    onUpdateControls({ laserArmed: !controls.laserArmed });
  };

  const handleFireLaser = (targetId: string) => {
    if (!controls.laserArmed) {
      tacticalAudio.playAlert();
      return;
    }
    setLaserFiringAnimation(true);
    tacticalAudio.playLaserSound();

    setTimeout(() => {
      setLaserFiringAnimation(false);
      onNeutralizeTarget(targetId, 'LASER');
    }, 1200);
  };

  const handleDeployNet = (targetId: string) => {
    if (controls.netCanistersAvailable <= 0) return;
    setNetDeployAnimation(true);
    tacticalAudio.playClick();

    setTimeout(() => {
      setNetDeployAnimation(false);
      onUpdateControls({
        netCanistersAvailable: Math.max(0, controls.netCanistersAvailable - 1),
      });
      onNeutralizeTarget(targetId, 'NET');
    }, 800);
  };

  const handleScramAll = () => {
    tacticalAudio.playAlert();
    onUpdateControls({
      rfJammer24Active: true,
      rfJammer58Active: true,
      gnssSpoofingActive: true,
      jammerPowerWatts: 100,
      laserArmed: true,
    });
  };

  const primaryThreat = targets.find(
    (t) => t.verdict === 'DRONE DETECTED' && t.status !== 'NEUTRALIZED'
  );

  return (
    <div className="space-y-8">
      {/* Top Banner: Countermeasure Hub & ROE Rules */}
      <div className="tactical-card tactical-bracket p-6 lg:p-8 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-5">
          <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-500 shadow-md shrink-0">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2
                className={`font-tactical font-bold text-lg sm:text-xl tracking-wider uppercase ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                TACTICAL COUNTER-UAS NEUTRALIZATION & ACTIVE MITIGATION HUB
              </h2>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border ${
                  isLight
                    ? 'bg-red-100 text-red-800 border-red-300'
                    : 'bg-red-500/20 text-red-400 border-red-500/40'
                }`}
              >
                ACTIVE DEFENSE READY
              </span>
            </div>
            <p
              className={`text-xs sm:text-sm mt-2 leading-relaxed max-w-4xl font-sans ${
                isLight ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              Layered defeat architecture integrating Multi-Band Directional RF Jamming + GNSS Spoofing (Soft-Kill) and 30kW High-Energy Laser (HEL) + Pneumatic Net Interceptor (Hard-Kill).
            </p>
          </div>
        </div>

        {/* ROE Selector */}
        <div
          className={`flex items-center gap-2 p-2 rounded-2xl border shadow-inner ${
            isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-950 border-slate-800'
          }`}
        >
          <span className="text-slate-500 text-xs font-tactical tracking-wider font-bold pl-3 pr-2 hidden sm:inline">
            RULES OF ENGAGEMENT:
          </span>
          {(
            [
              { id: 'MANUAL_STRICT', label: 'MANUAL HITL' },
              { id: 'SEMI_AUTOMATIC', label: 'SEMI-AUTO' },
              { id: 'FULL_AUTO_DEFENSE', label: 'FULL AUTO DEFENSE' },
            ] as const
          ).map((roe) => (
            <button
              key={roe.id}
              onClick={() => {
                tacticalAudio.playClick();
                onUpdateControls({ roeMode: roe.id });
              }}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                controls.roeMode === roe.id
                  ? isLight
                    ? 'bg-cyan-600 text-white shadow-md'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/60 shadow-md shadow-cyan-950/40'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              {roe.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Grid: Soft-Kill & Hard-Kill Columns */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Left Column: Soft-Kill (Cols 1-6) */}
        <div className="xl:col-span-6 space-y-8">
          <div className="tactical-card p-6 lg:p-7 space-y-6">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold text-base tracking-wider flex items-center gap-2">
                <Radio className="w-4 h-4" /> SOFT-KILL: DIRECTIONAL RF JAMMING & GNSS SPOOFER
              </span>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border ${
                  controls.rfJammer24Active || controls.rfJammer58Active || controls.gnssSpoofingActive
                    ? isLight
                      ? 'bg-red-100 text-red-800 border-red-300 animate-pulse'
                      : 'bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse'
                    : isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-600'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {controls.rfJammer24Active || controls.rfJammer58Active || controls.gnssSpoofingActive
                  ? 'RF EMISSION ACTIVE'
                  : 'STANDBY'}
              </span>
            </div>

            {/* Frequency Bands Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
              {/* 2.4 GHz */}
              <div
                onClick={handleToggle24}
                className={`p-5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between space-y-4 ${
                  controls.rfJammer24Active
                    ? isLight
                      ? 'bg-red-50 border-red-400 shadow-md'
                      : 'bg-red-950/40 border-red-500 text-white glow-crimson shadow-xl'
                    : isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex justify-between items-center">
                  <div
                    className={`text-base font-bold font-tactical tracking-wider ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    2.4 GHz ISM
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold border ${
                      controls.rfJammer24Active
                        ? 'bg-red-600 text-white border-red-400 shadow-md'
                        : isLight
                        ? 'bg-slate-200 text-slate-600 border-slate-300'
                        : 'bg-slate-900 text-slate-500 border-slate-800'
                    }`}
                  >
                    {controls.rfJammer24Active ? 'EMITTING' : 'OFF'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 font-sans">
                  Command & telemetry link interruption. Frequency hopping suppression.
                </div>
              </div>

              {/* 5.8 GHz */}
              <div
                onClick={handleToggle58}
                className={`p-5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between space-y-4 ${
                  controls.rfJammer58Active
                    ? isLight
                      ? 'bg-red-50 border-red-400 shadow-md'
                      : 'bg-red-950/40 border-red-500 text-white glow-crimson shadow-xl'
                    : isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex justify-between items-center">
                  <div
                    className={`text-base font-bold font-tactical tracking-wider ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    5.8 GHz ISM
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold border ${
                      controls.rfJammer58Active
                        ? 'bg-red-600 text-white border-red-400 shadow-md'
                        : isLight
                        ? 'bg-slate-200 text-slate-600 border-slate-300'
                        : 'bg-slate-900 text-slate-500 border-slate-800'
                    }`}
                  >
                    {controls.rfJammer58Active ? 'EMITTING' : 'OFF'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 font-sans">
                  Analog/digital FPV video feed blackout. Jamming sweep coverage.
                </div>
              </div>

              {/* GNSS */}
              <div
                onClick={handleToggleGnss}
                className={`p-5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between space-y-4 ${
                  controls.gnssSpoofingActive
                    ? isLight
                      ? 'bg-amber-50 border-amber-400 shadow-md'
                      : 'bg-amber-950/40 border-amber-500 text-white glow-amber shadow-xl'
                    : isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex justify-between items-center">
                  <div
                    className={`text-base font-bold font-tactical tracking-wider ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    GNSS SPOOFER
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold border ${
                      controls.gnssSpoofingActive
                        ? 'bg-amber-600 text-white border-amber-400 shadow-md'
                        : isLight
                        ? 'bg-slate-200 text-slate-600 border-slate-300'
                        : 'bg-slate-900 text-slate-500 border-slate-800'
                    }`}
                  >
                    {controls.gnssSpoofingActive ? 'SPOOFING' : 'OFF'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 font-sans">
                  GPS L1/L2, GLONASS & NavIC false coordinate injection.
                </div>
              </div>
            </div>

            {/* Jammer Power Output Slider */}
            <div
              className={`p-5 rounded-2xl border space-y-4 shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-tactical font-bold tracking-wider">
                  DIRECTIONAL RF JAMMER OUTPUT POWER:
                </span>
                <span className="text-cyan-600 dark:text-cyan-400 font-mono font-bold text-base">
                  {controls.jammerPowerWatts} W ERP
                </span>
              </div>
              <input
                type="range"
                min="10"
                max="100"
                step="5"
                value={controls.jammerPowerWatts}
                onChange={(e) => onUpdateControls({ jammerPowerWatts: parseInt(e.target.value) })}
                className="w-full accent-cyan-500 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>10 W (Stealth Spot)</span>
                <span>50 W (Nominal)</span>
                <span className="text-amber-500 font-bold">100 W (Max Multi-Band)</span>
              </div>
            </div>

            {/* GNSS Spoof Mode Selector */}
            <div
              className={`p-5 rounded-2xl border space-y-3.5 shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="text-xs text-slate-500 font-tactical font-bold tracking-wider">
                GNSS SPOOF INJECTION VECTOR:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: 'RETURN_TO_HOME_SPOOF', label: 'RTH DEFLECTION' },
                  { id: 'DRIFT_BIAS', label: 'GEO-DRIFT BIAS' },
                  { id: 'NO-FLY_ZONE_INJECT', label: 'NO-FLY FORCED LAND' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => {
                      tacticalAudio.playClick();
                      onUpdateControls({
                        gnssSpoofMode: mode.id as NeutralizationControls['gnssSpoofMode'],
                      });
                    }}
                    className={`p-3 rounded-xl text-xs font-mono font-bold border transition-all text-center ${
                      controls.gnssSpoofMode === mode.id
                        ? isLight
                          ? 'bg-amber-100 text-amber-900 border-amber-400 shadow-sm'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-md'
                        : isLight
                        ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                        : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Emergency Scram / All Frequency Jam Button */}
            <button
              onClick={handleScramAll}
              className="w-full py-4 px-6 rounded-2xl bg-red-700 hover:bg-red-600 text-white font-tactical font-black text-sm tracking-widest border border-red-500 shadow-2xl shadow-red-950/80 flex items-center justify-center gap-3 transition-all hover:scale-[1.01]"
            >
              <AlertOctagon className="w-5 h-5 animate-pulse" />
              <span>EMERGENCY ALL-BAND RF SATURATION & DEFENSIVE SCRAM</span>
            </button>
          </div>
        </div>

        {/* Right Column: Hard-Kill (Cols 7-12) */}
        <div className="xl:col-span-6 space-y-8">
          <div className="tactical-card p-6 lg:p-7 space-y-6">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-red-500 font-tactical font-bold text-base tracking-wider flex items-center gap-2">
                <Zap className="w-4 h-4" /> HARD-KILL: 30kW HIGH-ENERGY LASER (HEL) + PNEUMATIC NET
              </span>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border ${
                  controls.laserArmed
                    ? 'bg-red-600 text-white border-red-400 animate-pulse'
                    : isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-600'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {controls.laserArmed ? 'LASER ARMED & READY' : 'INTERLOCK SAFE'}
              </span>
            </div>

            {/* Laser Status & Capacitor Telemetry */}
            <div className="grid grid-cols-3 gap-4 text-center font-mono text-xs">
              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-slate-500 font-sans font-medium">CAPACITOR CHARGE</div>
                <div className="text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1.5">
                  {controls.laserCapacitorPercent}%
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-2">
                  <div
                    className="bg-cyan-500 h-full rounded-full"
                    style={{ width: `${controls.laserCapacitorPercent}%` }}
                  />
                </div>
              </div>

              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-slate-500 font-sans font-medium">HEL OUTPUT POWER</div>
                <div className="text-2xl font-black text-red-500 mt-1.5">
                  {controls.laserOutputKw} kW
                </div>
                <div className="text-[11px] text-slate-400 mt-1">FIBER LASER CORE</div>
              </div>

              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-slate-500 font-sans font-medium">OPTICAL CAVITY TEMP</div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5">
                  +{controls.laserTempC}°C
                </div>
                <div className="text-[11px] text-emerald-600 font-semibold mt-1">CHILLER OPTIMAL</div>
              </div>
            </div>

            {/* Safety Interlock & Arming Switch */}
            <div
              className={`p-5 rounded-2xl border space-y-4 shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div
                    className={`text-sm font-tactical font-bold tracking-wide ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    FIRE CONTROL SAFETY INTERLOCK
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-sans">
                    Dual electronic dead-man interlock prevents accidental thermal discharge.
                  </div>
                </div>

                <button
                  onClick={handleArmLaser}
                  className={`px-5 py-3 rounded-xl text-xs font-mono font-bold flex items-center gap-2 border transition-all shadow-md ${
                    controls.laserArmed
                      ? 'bg-red-600 text-white border-red-400 shadow-red-500/20'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {controls.laserArmed ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>{controls.laserArmed ? 'SYSTEM ARMED' : 'ARM LASER'}</span>
                </button>
              </div>

              {/* Fire Laser Button */}
              <button
                disabled={!controls.laserArmed || laserFiringAnimation}
                onClick={() => primaryThreat && handleFireLaser(primaryThreat.id)}
                className={`w-full py-4 px-6 rounded-2xl font-tactical font-black text-sm tracking-wider border shadow-2xl flex items-center justify-center gap-3 transition-all ${
                  controls.laserArmed
                    ? 'bg-red-600 hover:bg-red-500 text-white border-red-400 cursor-pointer hover:scale-[1.01]'
                    : isLight
                    ? 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed'
                    : 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                }`}
              >
                <Crosshair className={`w-5 h-5 ${laserFiringAnimation ? 'animate-spin' : ''}`} />
                <span>
                  {laserFiringAnimation
                    ? 'FIRING HIGH-ENERGY LASER BURST (3.0s DIRECT BEAM)...'
                    : primaryThreat
                    ? `FIRE LASER ON PRIMARY TARGET [${primaryThreat.id}]`
                    : 'SELECT HOSTILE TARGET ON RADAR TO ENGAGE'}
                </span>
              </button>
            </div>

            {/* Pneumatic Kinetic Net Interceptor */}
            <div
              className={`p-5 rounded-2xl border space-y-4 shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div
                    className={`font-tactical font-bold text-base tracking-wide ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    PNEUMATIC KINETIC NET INTERCEPTOR
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-sans">
                    CO2-actuated Kevlar capture net for non-destructive capture of hostile micro-UAVs (&lt;150m).
                  </div>
                </div>

                <span
                  className={`text-xs font-mono font-bold px-3 py-1.5 rounded-lg border ${
                    isLight
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-emerald-950/80 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {controls.netCanistersAvailable} CANISTERS READY
                </span>
              </div>

              <button
                disabled={controls.netCanistersAvailable <= 0 || netDeployAnimation}
                onClick={() => primaryThreat && handleDeployNet(primaryThreat.id)}
                className={`w-full py-3.5 px-5 rounded-xl font-tactical font-bold text-sm tracking-wider border flex items-center justify-center gap-2.5 transition-all ${
                  controls.netCanistersAvailable > 0
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-md hover:scale-[1.01]'
                    : isLight
                    ? 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed'
                    : 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {netDeployAnimation
                    ? 'LAUNCHING PNEUMATIC NET...'
                    : `LAUNCH PNEUMATIC CAPTURE NET (${controls.netCanistersAvailable} REMAINING)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Threat Prioritization Queue Table */}
      <div className="tactical-card p-6 lg:p-7 space-y-5">
        <div
          className={`flex items-center justify-between pb-3.5 border-b text-xs ${
            isLight ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <span
            className={`font-tactical font-bold text-base tracking-wider ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            ACTIVE THREAT PRIORITIZATION & KILL-CHAIN QUEUE
          </span>
          <span className="text-slate-500 font-mono text-xs">AUTONOMOUS BALLISTIC TIME-TO-IMPACT SORTING</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr
                className={`border-b text-[11px] uppercase tracking-wider ${
                  isLight
                    ? 'bg-slate-100/90 text-slate-600 border-slate-200'
                    : 'bg-slate-950/80 text-slate-400 border-slate-800'
                }`}
              >
                <th className="py-3 px-4">PRIORITY</th>
                <th className="py-3 px-4">TRACK ID</th>
                <th className="py-3 px-4">CLASSIFICATION</th>
                <th className="py-3 px-4">DISTANCE</th>
                <th className="py-3 px-4">SPEED</th>
                <th className="py-3 px-4">TIME TO IMPACT</th>
                <th className="py-3 px-4">STATUS</th>
                <th className="py-3 px-4 text-right">RAPID ENGAGE</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
              {targets.map((tgt, idx) => {
                const isDrone = tgt.verdict === 'DRONE DETECTED';
                return (
                  <tr
                    key={tgt.id}
                    className={`transition-all ${
                      isLight ? 'hover:bg-slate-100/60' : 'hover:bg-slate-800/40'
                    } ${tgt.status === 'NEUTRALIZED' ? 'opacity-40' : ''}`}
                  >
                    <td className="py-3.5 px-4 font-bold">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-md text-xs font-mono font-black border ${
                          idx === 0 && isDrone
                            ? isLight
                              ? 'bg-red-100 text-red-800 border-red-300'
                              : 'bg-red-500/20 text-red-400 border border-red-500/40'
                            : isLight
                            ? 'bg-slate-100 border-slate-300 text-slate-700'
                            : 'text-slate-400 bg-slate-900 border border-slate-800'
                        }`}
                      >
                        P{idx + 1}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className={`font-bold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        {tgt.id}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-sans">[{tgt.subClass}]</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                          isDrone
                            ? isLight
                              ? 'bg-red-100 text-red-800 border-red-300'
                              : 'bg-red-500/20 text-red-400 border border-red-500/40'
                            : isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        }`}
                      >
                        {tgt.verdict}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-cyan-600 dark:text-cyan-300 font-bold text-sm">
                      {tgt.distanceM} m
                    </td>
                    <td className="py-3.5 px-4 text-amber-600 dark:text-amber-400 font-medium">
                      {tgt.velocityKmh} km/h
                    </td>
                    <td
                      className={`py-3.5 px-4 font-bold text-sm ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                    >
                      {tgt.timeToImpactSec < 900 ? `${tgt.timeToImpactSec} s` : 'N/A (BIO)'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                          tgt.status === 'NEUTRALIZED'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : tgt.status === 'ENGAGING'
                            ? isLight
                              ? 'bg-yellow-100 text-yellow-800 border-yellow-300 animate-pulse'
                              : 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 animate-pulse'
                            : isLight
                            ? 'bg-slate-100 border-slate-300 text-slate-700'
                            : 'text-slate-400 bg-slate-900 border border-slate-800'
                        }`}
                      >
                        {tgt.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {isDrone && tgt.status !== 'NEUTRALIZED' ? (
                        <div className="flex items-center justify-end gap-2.5">
                          <button
                            onClick={() => onNeutralizeTarget(tgt.id, 'JAMMER')}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition shadow-sm font-tactical tracking-wider"
                            title="Engage Directional RF Jammer"
                          >
                            JAM RF
                          </button>
                          <button
                            onClick={() => {
                              onUpdateControls({ laserArmed: true });
                              handleFireLaser(tgt.id);
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition shadow-sm font-tactical tracking-wider"
                            title="Direct Laser Kill"
                          >
                            LASER
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
