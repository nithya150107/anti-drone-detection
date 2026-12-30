import React from 'react';
import {
  Radar,
  Radio,
  Eye,
  Zap,
  Crosshair,
  Activity,
  Layers,
  ShieldCheck
} from 'lucide-react';
import { TargetTrack, SensorConsensus, ThemeMode } from '../../types/haads';
import { RadarCanvas } from './RadarCanvas';
import { tacticalAudio } from '../../services/soundEffects';

interface RadarTabProps {
  targets: TargetTrack[];
  selectedTarget: TargetTrack | null;
  onSelectTarget: (target: TargetTrack) => void;
  consensus: SensorConsensus;
  onEngageTarget: (target: TargetTrack) => void;
  themeMode?: ThemeMode;
}

export const RadarTab: React.FC<RadarTabProps> = ({
  targets,
  selectedTarget,
  onSelectTarget,
  consensus,
  onEngageTarget,
  themeMode = 'light',
}) => {
  const isLight = themeMode === 'light';

  const handleTargetClick = (tgt: TargetTrack) => {
    tacticalAudio.playLockSound();
    onSelectTarget(tgt);
  };

  return (
    <div className="space-y-8">
      {/* Top Banner: Radar Range & Consensus */}
      <div className="tactical-card tactical-bracket p-5 lg:p-6 flex flex-wrap items-center justify-between gap-5 text-xs">
        <div className="flex items-center gap-3.5">
          <Radar className="w-6 h-6 text-cyan-500 animate-spin-slow" />
          <div>
            <span
              className={`font-tactical font-bold text-base tracking-wider block ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              S-BAND 3D AESA TACTICAL AIR SITUATION RADAR
            </span>
            <span className="text-slate-500 text-xs font-sans">
              Active phased array electronic scanning with altitude-adjusted PRF
            </span>
          </div>
          <span
            className={`font-mono font-bold px-3 py-1 rounded-lg border ${
              isLight
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                : 'bg-emerald-950/80 text-emerald-400 border-emerald-500/30'
            }`}
          >
            360° ACTIVE SWEEP
          </span>
        </div>

        <div className="flex items-center gap-6 font-mono text-xs flex-wrap">
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400">INSTRUMENTED RANGE</span>
            <strong className="text-cyan-600 dark:text-cyan-400 font-bold text-sm">5.0 km</strong>
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400">ENGAGEMENT PERIMETER</span>
            <strong className="text-red-500 font-bold text-sm">3.0 km</strong>
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400">LETHAL KILLZONE</span>
            <strong className="text-amber-500 font-bold text-sm">1.0 km</strong>
          </div>
        </div>
      </div>

      {/* Main Grid: Radar Canvas + Target Dossier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Left: Radar Canvas (Cols 1-7) */}
        <div className="xl:col-span-7 tactical-card tactical-bracket p-6 lg:p-8 flex flex-col items-center justify-center">
          <div
            className={`w-full flex items-center justify-between pb-4 mb-5 border-b text-xs ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}
          >
            <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold text-base tracking-wider flex items-center gap-2">
              <Crosshair className="w-4 h-4" /> 2D TACTICAL AIR SITUATION DISPLAY
            </span>
            <span
              className={`font-mono text-xs px-3 py-1 rounded-md border ${
                isLight
                  ? 'bg-slate-100 border-slate-300 text-slate-700'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              CLICK RADAR BLIP TO LOCK TRACK
            </span>
          </div>

          <div
            className={`relative w-full flex items-center justify-center p-6 rounded-2xl border transition-colors shadow-2xl ${
              isLight ? 'bg-slate-100/80 border-slate-300' : 'bg-[#050811] border-slate-800/90'
            }`}
          >
            <RadarCanvas
              targets={targets}
              selectedTargetId={selectedTarget?.id || null}
              onSelectTarget={handleTargetClick}
              themeMode={themeMode}
            />
          </div>

          <div className="w-full mt-5 grid grid-cols-3 gap-4 text-center font-mono text-xs text-slate-500">
            <div
              className={`p-3 rounded-xl border shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
              }`}
            >
              TRACKS MONITORED:{' '}
              <strong className={`font-bold text-sm ml-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {targets.length}
              </strong>
            </div>
            <div
              className={`p-3 rounded-xl border shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
              }`}
            >
              BAROMETRIC COMP:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400 font-bold text-sm ml-1">57.5 kPa</strong>
            </div>
            <div
              className={`p-3 rounded-xl border shadow-inner ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
              }`}
            >
              RADAR PRF:{' '}
              <strong className="text-cyan-600 dark:text-cyan-400 font-bold text-sm ml-1">2400 Hz AESA</strong>
            </div>
          </div>
        </div>

        {/* Right: Target Dossier & Tracks List (Cols 8-12) */}
        <div className="xl:col-span-5 space-y-7">
          {selectedTarget ? (
            <div className="tactical-card p-6 lg:p-7 space-y-5">
              <div
                className={`flex items-center justify-between pb-3.5 border-b text-xs ${
                  isLight ? 'border-slate-200' : 'border-slate-800'
                }`}
              >
                <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold text-base tracking-wider flex items-center gap-2">
                  <Activity className="w-4 h-4" /> TARGET DOSSIER: {selectedTarget.id}
                </span>
                <span
                  className={`px-3 py-1 rounded-lg font-mono text-xs font-bold border ${
                    selectedTarget.verdict === 'DRONE DETECTED'
                      ? isLight
                        ? 'bg-red-100 text-red-800 border-red-300'
                        : 'bg-red-500/20 text-red-400 border border-red-500/40'
                      : isLight
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  }`}
                >
                  {selectedTarget.threatLevel} THREAT
                </span>
              </div>

              <div>
                <div
                  className={`font-tactical font-bold text-lg ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {selectedTarget.name}
                </div>
                <div className="text-xs text-slate-500 mt-1 font-sans">{selectedTarget.subClass}</div>
              </div>

              {/* Metric grid with generous padding */}
              <div className="grid grid-cols-2 gap-4 text-xs font-mono">
                <div
                  className={`p-4 rounded-2xl border shadow-inner ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="text-slate-500 text-xs font-sans">SLANT RANGE</div>
                  <div className="text-cyan-600 dark:text-cyan-300 font-black text-xl mt-1.5">
                    {selectedTarget.distanceM} m
                  </div>
                </div>
                <div
                  className={`p-4 rounded-2xl border shadow-inner ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="text-slate-500 text-xs font-sans">GROUND SPEED</div>
                  <div className="text-amber-500 font-black text-xl mt-1.5">
                    {selectedTarget.velocityKmh} km/h
                  </div>
                </div>
                <div
                  className={`p-4 rounded-2xl border shadow-inner ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="text-slate-500 text-xs font-sans">ELEVATION ANGLE</div>
                  <div className="text-emerald-600 dark:text-emerald-400 font-black text-xl mt-1.5">
                    +{selectedTarget.elevationDeg}°
                  </div>
                </div>
                <div
                  className={`p-4 rounded-2xl border shadow-inner ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="text-slate-500 text-xs font-sans">ALTITUDE (AGL)</div>
                  <div className="text-purple-600 dark:text-purple-300 font-black text-xl mt-1.5">
                    {selectedTarget.altitudeAglM} m
                  </div>
                </div>
              </div>

              {/* Elevation Profile Visualizer */}
              <div
                className={`p-4 rounded-2xl border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="flex justify-between text-xs text-slate-500 mb-2.5 font-medium font-mono">
                  <span className="font-sans">Elevation Horizon Profile:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{selectedTarget.elevationDeg}°</span>
                </div>
                <div
                  className={`relative h-20 rounded-xl border overflow-hidden flex items-end px-4 pb-2.5 ${
                    isLight ? 'bg-white border-slate-300' : 'bg-slate-900/90 border-slate-800'
                  }`}
                >
                  <div
                    className={`absolute bottom-2.5 left-0 right-0 h-[1px] ${
                      isLight ? 'bg-slate-300' : 'bg-slate-700'
                    }`}
                  />
                  <div className="relative z-10 w-3.5 h-3.5 bg-emerald-500 rounded-full" />
                  <span className="text-[11px] text-slate-500 font-mono ml-2 mb-0.5">HA-ADS (4,500m)</span>

                  <div
                    className="absolute z-10 w-3.5 h-3.5 rounded-full shadow-lg"
                    style={{
                      bottom: `${Math.min(60, Math.max(16, selectedTarget.elevationDeg * 1.6 + 12))}px`,
                      right: '35px',
                      backgroundColor: selectedTarget.verdict === 'DRONE DETECTED' ? '#ef4444' : '#10b981',
                    }}
                  />
                  <div
                    className="absolute text-[11px] font-mono font-bold"
                    style={{
                      bottom: `${Math.min(60, Math.max(16, selectedTarget.elevationDeg * 1.6 + 12))}px`,
                      right: '60px',
                      color: selectedTarget.verdict === 'DRONE DETECTED' ? '#ef4444' : '#10b981',
                    }}
                  >
                    {selectedTarget.id} ({selectedTarget.altitudeAglM}m AGL)
                  </div>
                </div>
              </div>

              {selectedTarget.verdict === 'DRONE DETECTED' && (
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    onEngageTarget(selectedTarget);
                  }}
                  className="w-full py-3.5 px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-tactical font-bold text-sm tracking-wider shadow-lg shadow-red-950/70 flex items-center justify-center gap-2.5 transition-all hover:scale-[1.01]"
                >
                  <Zap className="w-4 h-4" /> TRANSFER TO NEUTRALIZATION HUB
                </button>
              )}
            </div>
          ) : (
            <div className="tactical-card p-10 text-center text-xs text-slate-500 font-sans">
              Select a target track from the radar air situation map or the list below to inspect full telemetry.
            </div>
          )}

          {/* Active Target Tracks List */}
          <div className="tactical-card p-5 lg:p-6 space-y-4">
            <div
              className={`flex items-center justify-between pb-3 border-b text-xs ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <span
                className={`font-tactical font-bold text-sm tracking-wider ${
                  isLight ? 'text-slate-800' : 'text-slate-200'
                }`}
              >
                DETECTED TRACK INVENTORY
              </span>
              <span
                className={`font-mono text-xs font-bold px-2.5 py-0.5 rounded-md border ${
                  isLight
                    ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                    : 'bg-cyan-950/80 text-cyan-400 border-cyan-800/40'
                }`}
              >
                {targets.length} TRACKS ACTIVE
              </span>
            </div>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {targets.map((tgt) => {
                const isSelected = selectedTarget?.id === tgt.id;
                const isDrone = tgt.verdict === 'DRONE DETECTED';
                return (
                  <div
                    key={tgt.id}
                    onClick={() => handleTargetClick(tgt)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between text-xs ${
                      isSelected
                        ? isLight
                          ? 'bg-cyan-50 border-cyan-500 text-cyan-900 font-bold shadow-sm'
                          : 'bg-slate-800 border-cyan-400 text-white shadow-md shadow-cyan-950/40'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                        : 'bg-slate-950/70 border-slate-800/90 text-slate-300 hover:bg-slate-900 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-3 h-3 rounded-full ${
                          isDrone ? 'bg-red-500 animate-pulse' : 'bg-emerald-500'
                        }`}
                      />
                      <span
                        className={`font-mono font-bold text-sm ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}
                      >
                        {tgt.id}
                      </span>
                      <span className="text-xs text-slate-500 font-sans">[{tgt.subClass}]</span>
                    </div>

                    <div className="flex items-center gap-4 font-mono text-xs">
                      <span className="text-cyan-600 dark:text-cyan-300 font-bold">{tgt.distanceM}m</span>
                      <span className="text-slate-500">{tgt.velocityKmh}km/h</span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-bold border ${
                          isDrone
                            ? isLight
                              ? 'bg-red-100 text-red-800 border-red-300'
                              : 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {isDrone ? 'DRONE' : 'BIO'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Sensor Fusion Matrix Section */}
      <div className="tactical-card p-6 lg:p-7 space-y-5">
        <div
          className={`flex items-center justify-between pb-3.5 border-b text-xs ${
            isLight ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <Layers className="w-5 h-5 text-cyan-500" />
            <span
              className={`font-tactical font-bold text-base tracking-wider ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              MULTI-SENSOR FUSION CONSENSUS MATRIX
            </span>
            <span
              className={`text-xs font-mono px-3 py-1 rounded-lg border font-bold ${
                isLight
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'text-emerald-400 bg-emerald-950/80 border-emerald-500/40'
              }`}
            >
              OVERALL CONSENSUS: {consensus.consensusPercentage}%
            </span>
          </div>

          <div className="text-xs text-slate-500 font-mono">
            ENGINE: <span className="text-cyan-600 dark:text-cyan-300 font-bold">{consensus.fusionEngine}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Sensor 1 */}
          <div
            className={`p-5 rounded-2xl border space-y-2.5 text-xs font-mono shadow-inner ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold flex items-center gap-1.5 text-sm tracking-wider">
                <Radar className="w-4 h-4" /> 3D AESA RADAR
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] border font-bold ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                }`}
              >
                {consensus.radar.locked ? 'LOCKED' : 'SEARCH'}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-sans">Band: {consensus.radar.band}</div>
            <div className={`flex justify-between py-1.5 border-t ${isLight ? 'border-slate-200' : 'border-slate-850'}`}>
              <span className="text-slate-500 font-sans">Confidence:</span>
              <span className="text-cyan-600 dark:text-cyan-300 font-bold">{consensus.radar.confidence}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-sans">Signal-to-Noise:</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">{consensus.radar.snrDb} dB</span>
            </div>
          </div>

          {/* Sensor 2 */}
          <div
            className={`p-5 rounded-2xl border space-y-2.5 text-xs font-mono shadow-inner ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold flex items-center gap-1.5 text-sm tracking-wider">
                <Eye className="w-4 h-4" /> EO OPTICAL CAM
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] border font-bold ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                }`}
              >
                {consensus.eoCamera.locked ? 'TRACKING' : 'SEARCH'}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-sans">Zoom: {consensus.eoCamera.zoom}</div>
            <div className={`flex justify-between py-1.5 border-t ${isLight ? 'border-slate-200' : 'border-slate-850'}`}>
              <span className="text-slate-500 font-sans">Confidence:</span>
              <span className="text-cyan-600 dark:text-cyan-300 font-bold">{consensus.eoCamera.confidence}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-sans">Field of View:</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">{consensus.eoCamera.fovDeg}° FOV</span>
            </div>
          </div>

          {/* Sensor 3 */}
          <div
            className={`p-5 rounded-2xl border space-y-2.5 text-xs font-mono shadow-inner ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-amber-500 font-tactical font-bold flex items-center gap-1.5 text-sm tracking-wider">
                <Zap className="w-4 h-4" /> MWIR THERMAL IR
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] border font-bold ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                }`}
              >
                {consensus.irThermal.locked ? 'CRYO LOCK' : 'SEARCH'}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-sans">Palette: {consensus.irThermal.palette}</div>
            <div className={`flex justify-between py-1.5 border-t ${isLight ? 'border-slate-200' : 'border-slate-850'}`}>
              <span className="text-slate-500 font-sans">Confidence:</span>
              <span className="text-amber-600 dark:text-amber-300 font-bold">{consensus.irThermal.confidence}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-sans">Thermal Delta:</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{consensus.irThermal.deltaK} K</span>
            </div>
          </div>

          {/* Sensor 4 */}
          <div
            className={`p-5 rounded-2xl border space-y-2.5 text-xs font-mono shadow-inner ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-cyan-600 dark:text-cyan-400 font-tactical font-bold flex items-center gap-1.5 text-sm tracking-wider">
                <Radio className="w-4 h-4" /> RF SCANNER / DF
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] border font-bold ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                }`}
              >
                {consensus.rfScanner.locked ? 'FHSS LOCK' : 'SCANNING'}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-sans truncate">Freq: {consensus.rfScanner.detectedFreq}</div>
            <div className={`flex justify-between py-1.5 border-t ${isLight ? 'border-slate-200' : 'border-slate-850'}`}>
              <span className="text-slate-500 font-sans">Confidence:</span>
              <span className="text-cyan-600 dark:text-cyan-300 font-bold">{consensus.rfScanner.confidence}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-sans">Protocol:</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold truncate">{consensus.rfScanner.protocol}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
