import React, { useState } from 'react';
import {
  ThermometerSnowflake,
  ShieldCheck,
  Flame,
  Activity,
  Power,
  RotateCw,
  CheckCircle2,
  Sliders
} from 'lucide-react';
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';
import { HardeningDiagnostics, ThemeMode } from '../../types/haads';
import { tacticalAudio } from '../../services/soundEffects';

interface HardeningTabProps {
  hardening: HardeningDiagnostics;
  onToggleSubsystem: (id: string) => void;
  onToggleCompensation: (key: keyof HardeningDiagnostics['sensorDriftCompensations']) => void;
  themeMode?: ThemeMode;
}

const JITTER_DATA = [
  { time: '00s', rawDrift: 14.8, filteredDrift: 4.2, limit: 15.0 },
  { time: '10s', rawDrift: 18.2, filteredDrift: 4.8, limit: 15.0 },
  { time: '20s', rawDrift: 22.4, filteredDrift: 5.1, limit: 15.0 },
  { time: '30s', rawDrift: 16.5, filteredDrift: 4.6, limit: 15.0 },
  { time: '40s', rawDrift: 24.1, filteredDrift: 5.4, limit: 15.0 },
  { time: '50s', rawDrift: 19.8, filteredDrift: 4.7, limit: 15.0 },
  { time: '60s', rawDrift: 15.2, filteredDrift: 4.3, limit: 15.0 },
];

const TEMPERATURE_STRAIN_CURVE = [
  { temp: '+20°C', strain: 12, cableStiff: 10 },
  { temp: '+10°C', strain: 18, cableStiff: 15 },
  { temp: '0°C', strain: 28, cableStiff: 25 },
  { temp: '-10°C', strain: 44, cableStiff: 42 },
  { temp: '-20°C', strain: 64, cableStiff: 61 },
  { temp: '-25°C', strain: 72, cableStiff: 68 },
  { temp: '-35°C', strain: 88, cableStiff: 84 },
  { temp: '-45°C', strain: 96, cableStiff: 95 },
];

export const HardeningTab: React.FC<HardeningTabProps> = ({
  hardening,
  onToggleSubsystem,
  onToggleCompensation,
  themeMode = 'light',
}) => {
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationSuccess, setCalibrationSuccess] = useState<boolean>(false);

  const isLight = themeMode === 'light';

  const chartGrid = isLight ? '#cbd5e1' : '#1e293b';
  const chartAxis = isLight ? '#475569' : '#64748b';
  const chartTooltipBg = isLight ? '#ffffff' : '#0b1324';
  const chartTooltipBorder = isLight ? '#cbd5e1' : '#334155';
  const chartTooltipText = isLight ? '#0f172a' : '#f1f5f9';

  const handleRunCalibration = () => {
    tacticalAudio.playClick();
    setIsCalibrating(true);
    setCalibrationSuccess(false);

    setTimeout(() => {
      setIsCalibrating(false);
      setCalibrationSuccess(true);
      tacticalAudio.playLockSound();
      setTimeout(() => setCalibrationSuccess(false), 4000);
    }, 1500);
  };

  const totalHeatingWatts = hardening.subsystems
    .filter((s) => s.isActive)
    .reduce((acc, s) => acc + s.powerWatts, 0);

  return (
    <div className="space-y-8">
      {/* Top Banner: High-Altitude Environmental Hardening Focus */}
      <div className="tactical-card tactical-bracket p-6 lg:p-8 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-5">
          <div className="p-4 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-600 dark:text-cyan-400 shadow-md shrink-0">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2
                className={`font-tactical font-bold text-lg sm:text-xl tracking-wider uppercase ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                HIGH-ALTITUDE ENVIRONMENTAL HARDENING & REAL-TIME DIAGNOSTICS
              </h2>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                }`}
              >
                ACTIVE MITIGATION LEVEL 4
              </span>
            </div>
            <p
              className={`text-xs sm:text-sm mt-2 leading-relaxed max-w-4xl font-sans ${
                isLight ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              Autonomous closed-loop thermal management and dynamic structural compensation designed for extreme Himalayan theatre conditions: sub-zero cold embrittlement (-25°C), high-velocity mountain wind gusts (42 km/h), and thin air RF signal attenuation (57.5 kPa).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            disabled={isCalibrating}
            onClick={handleRunCalibration}
            className={`px-5 py-3 rounded-xl text-xs sm:text-sm font-tactical font-bold tracking-wider border flex items-center gap-2.5 transition-all shadow-md ${
              isCalibrating
                ? 'bg-amber-500/20 border-amber-500 text-amber-600'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white border-cyan-400 shadow-cyan-950/70 hover:scale-[1.02]'
            }`}
          >
            <RotateCw className={`w-4 h-4 ${isCalibrating ? 'animate-spin' : ''}`} />
            <span>{isCalibrating ? 'RUNNING SENSOR CALIBRATION...' : 'RUN CLOSED-LOOP AUTO-CALIBRATION'}</span>
          </button>
          {calibrationSuccess && (
            <span
              className={`text-xs font-mono font-bold flex items-center gap-1.5 animate-pulse px-3 py-2 rounded-xl border ${
                isLight
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'text-emerald-400 bg-emerald-950/80 border-emerald-500/30'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" /> DRIFT COMPENSATED
            </span>
          )}
        </div>
      </div>

      {/* Main Content Grid with Generous Gap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Left Column: Mechanical & Structural Diagnostics (Cols 1-6) */}
        <div className="xl:col-span-6 space-y-8">
          {/* Cable Rigidity & Motor Strain Card */}
          <div className="tactical-card p-6 lg:p-7 space-y-6">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-amber-500 font-tactical font-bold text-sm tracking-wider flex items-center gap-2">
                <ThermometerSnowflake className="w-4 h-4" /> CABLE RIGIDITY & MOTOR TORQUE STRAIN
              </span>
              <span
                className={`font-mono text-xs px-2.5 py-1 rounded-md border ${
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                SUB-ZERO -25°C AMBIENT
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Cable Rigidity Gauge */}
              <div
                className={`p-5 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-sans font-medium">Cable Rigidity Index:</span>
                  <span className="text-amber-500 font-mono font-bold text-base">{hardening.cableRigidityIndex}%</span>
                </div>
                <div
                  className={`w-full h-3.5 rounded-full overflow-hidden mt-3.5 p-0.5 border ${
                    isLight ? 'bg-slate-200 border-slate-300' : 'bg-slate-800/80 border-slate-700/50'
                  }`}
                >
                  <div
                    className="bg-gradient-to-r from-amber-500 to-amber-400 h-full transition-all duration-500 rounded-full shadow-sm"
                    style={{ width: `${hardening.cableRigidityIndex}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-2.5 flex justify-between">
                  <span>Flexible (0%)</span>
                  <span className="text-amber-600 dark:text-amber-300 font-semibold">Stiffened Strain (Elevated)</span>
                </div>
              </div>

              {/* Motor Strain Gauge */}
              <div
                className={`p-5 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-sans font-medium">Motor Torque Strain:</span>
                  <span className="text-red-500 font-mono font-bold text-base">{hardening.motorStrainIndex}%</span>
                </div>
                <div
                  className={`w-full h-3.5 rounded-full overflow-hidden mt-3.5 p-0.5 border ${
                    isLight ? 'bg-slate-200 border-slate-300' : 'bg-slate-800/80 border-slate-700/50'
                  }`}
                >
                  <div
                    className="bg-gradient-to-r from-red-600 to-red-400 h-full transition-all duration-500 rounded-full shadow-sm"
                    style={{ width: `${hardening.motorStrainIndex}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-2.5 flex justify-between">
                  <span>Nominal (&lt;50%)</span>
                  <span className="text-red-500 font-semibold">Torque Boost Active</span>
                </div>
              </div>
            </div>

            {/* Recharts Area Chart */}
            <div className="pt-3">
              <div
                className={`text-xs mb-4 font-tactical font-bold tracking-wider flex items-center justify-between ${
                  isLight ? 'text-slate-700' : 'text-slate-300'
                }`}
              >
                <span>SUB-ZERO TEMPERATURE VS MECHANICAL EMBRITTLEMENT CURVE:</span>
                <span className="text-slate-400 font-mono text-[11px]">LAB TEST BENCH</span>
              </div>
              <div
                className={`h-64 w-full p-3 rounded-2xl border transition-colors ${
                  isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-950/60 border-slate-850'
                }`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={TEMPERATURE_STRAIN_CURVE} margin={{ top: 15, right: 20, left: -10, bottom: 5 }}>
                    <defs>
                      <linearGradient id="strainGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0.0}/>
                      </linearGradient>
                      <linearGradient id="cableGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGrid} />
                    <XAxis dataKey="temp" stroke={chartAxis} tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                    <YAxis stroke={chartAxis} tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: chartTooltipBg,
                        borderColor: chartTooltipBorder,
                        color: chartTooltipText,
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono'
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="strain"
                      name="Motor Strain %"
                      stroke="#ef4444"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#strainGradient)"
                    />
                    <Area
                      type="monotone"
                      dataKey="cableStiff"
                      name="Cable Rigidity %"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#cableGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Gimbal Pointing & Stabilization Drift Gauge Card */}
          <div className="tactical-card p-6 lg:p-7 space-y-6">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold text-sm tracking-wider flex items-center gap-2">
                <Activity className="w-4 h-4" /> GIMBAL POINTING & DYNAMIC STABILIZATION DRIFT
              </span>
              <span
                className={`font-mono text-xs font-bold px-2.5 py-1 rounded-md border ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-950/80 text-emerald-400 border-emerald-500/30'
                }`}
              >
                CURRENT DRIFT: {hardening.gimbalDriftUrad} µrad / TOL: {hardening.gimbalMaxToleranceUrad} µrad
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center font-mono">
              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-xs text-slate-500 font-sans font-medium">MEASURED DRIFT</div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5">
                  {hardening.gimbalDriftUrad} µrad
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-500 font-semibold mt-1">NOMINAL TOLERANCE</div>
              </div>

              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-xs text-slate-500 font-sans font-medium">MIL-SPEC CEILING</div>
                <div
                  className={`text-2xl font-black mt-1.5 ${
                    isLight ? 'text-slate-800' : 'text-slate-200'
                  }`}
                >
                  {hardening.gimbalMaxToleranceUrad} µrad
                </div>
                <div className="text-[11px] text-slate-400 mt-1">MIL-STD-810H</div>
              </div>

              <div
                className={`p-4 rounded-2xl border shadow-inner ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-xs text-slate-500 font-sans font-medium">VIB HARMONIC</div>
                <div className="text-2xl font-black text-amber-500 mt-1.5">
                  {hardening.gimbalJitterHz} Hz
                </div>
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-1">NOTCH SUPPRESSED</div>
              </div>
            </div>

            {/* Jitter Chart */}
            <div className="pt-3">
              <div
                className={`text-xs mb-4 flex justify-between items-center font-tactical font-bold tracking-wider ${
                  isLight ? 'text-slate-700' : 'text-slate-300'
                }`}
              >
                <span>MICRO-RADIAN JITTER PROFILE VS ACTIVE DAMPING:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">18.2 Hz NOTCH ACTIVE</span>
              </div>
              <div
                className={`h-64 w-full p-3 rounded-2xl border transition-colors ${
                  isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-950/60 border-slate-855'
                }`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={JITTER_DATA} margin={{ top: 15, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGrid} />
                    <XAxis dataKey="time" stroke={chartAxis} tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                    <YAxis stroke={chartAxis} tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} unit="µrad" domain={[0, 30]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: chartTooltipBg,
                        borderColor: chartTooltipBorder,
                        color: chartTooltipText,
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono'
                      }}
                    />
                    <ReferenceLine y={15.0} stroke="#ef4444" strokeDasharray="4 4" label={{ value: 'MAX TOLERANCE 15µrad', fill: '#ef4444', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                    <Line
                      type="monotone"
                      dataKey="rawDrift"
                      name="Unfiltered Wind Jitter (µrad)"
                      stroke={isLight ? '#94a3b8' : '#94a3b8'}
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="filteredDrift"
                      name="Compensated Closed-Loop Track (µrad)"
                      stroke="#06b6d4"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#06b6d4' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Heating Jackets & Drift Compensation Controls (Cols 7-12) */}
        <div className="xl:col-span-6 space-y-8">
          {/* Heating Subsystem Controls */}
          <div className="tactical-card p-6 lg:p-7 space-y-5">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-emerald-600 dark:text-emerald-400 font-tactical font-bold text-sm tracking-wider flex items-center gap-2">
                <Flame className="w-4 h-4" /> THERMAL MANAGEMENT JACKET SUBSYSTEMS
              </span>
              <span
                className={`text-xs px-3.5 py-1.5 rounded-lg font-mono font-semibold border ${
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-800'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                HEATING DRAW: <strong className="text-cyan-600 dark:text-cyan-400">{totalHeatingWatts} W</strong>
              </span>
            </div>

            <div className="space-y-4">
              {hardening.subsystems.map((sub) => {
                return (
                  <div
                    key={sub.id}
                    className={`p-5 rounded-2xl border transition-all flex flex-col gap-4 ${
                      sub.isActive
                        ? isLight
                          ? 'bg-emerald-50/70 border-emerald-300 shadow-sm'
                          : 'bg-slate-900/90 border-slate-700 shadow-md'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 opacity-80'
                        : 'bg-slate-950/40 border-slate-800/80 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div
                          className={`font-tactical font-bold text-base tracking-wide ${
                            isLight ? 'text-slate-900' : 'text-white'
                          }`}
                        >
                          {sub.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 font-sans">{sub.location}</div>
                      </div>

                      <button
                        onClick={() => {
                          tacticalAudio.playClick();
                          onToggleSubsystem(sub.id);
                        }}
                        className={`px-4 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 border transition-all shadow-sm ${
                          sub.isActive
                            ? isLight
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-emerald-500/20'
                              : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                            : isLight
                            ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{sub.isActive ? 'HEATER ACTIVE' : 'HEATER OFF'}</span>
                      </button>
                    </div>

                    <div
                      className={`grid grid-cols-3 gap-3 text-center p-3.5 rounded-xl border font-mono ${
                        isLight
                          ? 'bg-white border-slate-200 shadow-inner'
                          : 'bg-slate-950/90 border-slate-800/80'
                      }`}
                    >
                      <div>
                        <span className="text-slate-400 text-[11px] font-sans">CURRENT TEMP</span>
                        <div
                          className={`font-black text-base mt-1 ${
                            sub.currentTempC < 0
                              ? 'text-cyan-600 dark:text-cyan-400'
                              : sub.currentTempC > 10
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-500'
                          }`}
                        >
                          {sub.currentTempC > 0 ? `+${sub.currentTempC}°C` : `${sub.currentTempC}°C`}
                        </div>
                      </div>

                      <div>
                        <span className="text-slate-400 text-[11px] font-sans">TARGET SETPOINT</span>
                        <div
                          className={`font-bold text-base mt-1 ${
                            isLight ? 'text-slate-800' : 'text-slate-200'
                          }`}
                        >
                          {sub.targetTempC > 0 ? `+${sub.targetTempC}°C` : `${sub.targetTempC}°C`}
                        </div>
                      </div>

                      <div>
                        <span className="text-slate-400 text-[11px] font-sans">POWER DRAW</span>
                        <div className="text-cyan-600 dark:text-cyan-300 font-bold text-base mt-1">
                          {sub.isActive ? `${sub.powerWatts} W` : '0 W'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sensor Drift Compensation Controls */}
          <div className="tactical-card p-6 lg:p-7 space-y-5">
            <div
              className={`flex items-center justify-between pb-4 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold text-sm tracking-wider flex items-center gap-2">
                <Sliders className="w-4 h-4" /> CLOSED-LOOP SENSOR DRIFT COMPENSATION ENGINE
              </span>
              <span className="text-slate-500 font-mono text-xs">HIGH-ALTITUDE REAL-TIME ADAPTIVE</span>
            </div>

            <div className="space-y-4">
              {/* Compensation 1 */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border flex items-center justify-between gap-5 transition ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}
              >
                <div className="flex-1">
                  <div
                    className={`font-tactical font-bold text-sm sm:text-base flex items-center gap-2.5 ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    <span>Low Air Density Barometric RF Attenuation Adjustment</span>
                    {hardening.sensorDriftCompensations.lowAirDensityRF && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] border font-mono font-bold ${
                          isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1.5 leading-relaxed font-sans">
                    Dynamically recalculates radar cross section and beam attenuation curves based on measured 57.5 kPa Himalayan barometric pressure.
                  </div>
                </div>
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    onToggleCompensation('lowAirDensityRF');
                  }}
                  className={`px-4 py-2 rounded-xl font-mono font-bold text-xs border transition-all shrink-0 shadow-sm ${
                    hardening.sensorDriftCompensations.lowAirDensityRF
                      ? isLight
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-500 hover:text-slate-800'
                      : 'bg-slate-900 border-slate-700 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {hardening.sensorDriftCompensations.lowAirDensityRF ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>

              {/* Compensation 2 */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border flex items-center justify-between gap-5 transition ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}
              >
                <div className="flex-1">
                  <div
                    className={`font-tactical font-bold text-sm sm:text-base flex items-center gap-2.5 ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    <span>High-Wind Mechanical Vibration Notch Filtering</span>
                    {hardening.sensorDriftCompensations.highWindVibrationNotch && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] border font-mono font-bold ${
                          isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1.5 leading-relaxed font-sans">
                    Digital notch filtering suppresses 18.2 Hz resonant harmonic vibrations induced by 42 km/h crosswinds on the EO/IR optical payload mast.
                  </div>
                </div>
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    onToggleCompensation('highWindVibrationNotch');
                  }}
                  className={`px-4 py-2 rounded-xl font-mono font-bold text-xs border transition-all shrink-0 shadow-sm ${
                    hardening.sensorDriftCompensations.highWindVibrationNotch
                      ? isLight
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-500 hover:text-slate-800'
                      : 'bg-slate-900 border-slate-700 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {hardening.sensorDriftCompensations.highWindVibrationNotch ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>

              {/* Compensation 3 */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border flex items-center justify-between gap-5 transition ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}
              >
                <div className="flex-1">
                  <div
                    className={`font-tactical font-bold text-sm sm:text-base flex items-center gap-2.5 ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    <span>Thermal Optical Distortion Closed-Loop Zeroing</span>
                    {hardening.sensorDriftCompensations.thermalDriftAutoCal && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] border font-mono font-bold ${
                          isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1.5 leading-relaxed font-sans">
                    Continuous zero-reference offset adjustment compensates for lens element contraction and thermal optical shift in -25°C freezing conditions.
                  </div>
                </div>
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    onToggleCompensation('thermalDriftAutoCal');
                  }}
                  className={`px-4 py-2 rounded-xl font-mono font-bold text-xs border transition-all shrink-0 shadow-sm ${
                    hardening.sensorDriftCompensations.thermalDriftAutoCal
                      ? isLight
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-500 hover:text-slate-800'
                      : 'bg-slate-900 border-slate-700 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {hardening.sensorDriftCompensations.thermalDriftAutoCal ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
