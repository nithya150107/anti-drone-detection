import React from 'react';
import { Mic, MicOff, Camera, Loader2, AlertCircle, ShieldAlert, ShieldCheck, Radio, BellRing } from 'lucide-react';
import { useFusion } from '../../hooks/useFusion';
import { useAudioDetector } from '../../hooks/useAudioDetector';
import { tacticalAudio } from '../../services/soundEffects';
import type { Evidence, FusionLevel, SensorAvailability, SensorResult, SensorState } from '../../types/detection';
import type { ThemeMode } from '../../types/haads';

interface Props {
  themeMode: ThemeMode;
}

const A = {
  bright: '#6aaa3a',
  highlight: '#a8d858',
  border: 'rgba(90,140,48,0.28)',
};

const LEVEL_TONE: Record<FusionLevel, 'red' | 'amber' | 'green' | 'slate'> = {
  CONFIRMED_MULTI: 'red',
  CONFIRMED_VISUAL: 'red',
  CONFIRMED_ACOUSTIC: 'red',
  PROBABLE: 'amber',
  POSSIBLE_ACOUSTIC: 'amber',
  POSSIBLE_VISUAL: 'amber',
  UNCERTAIN: 'amber',
  CLEAR: 'green',
  NO_SENSORS: 'slate',
};
const TONE_COLOR = { red: '#f87171', amber: '#fbbf24', green: A.highlight, slate: '#94a3b8' };

const EVIDENCE_TEXT: Record<Evidence, string> = {
  confirmed: 'CONFIRMED',
  pending: 'POSITIVE (CONFIRMING)',
  uncertain: 'UNCERTAIN',
  negative: 'NEGATIVE',
  unavailable: 'UNAVAILABLE',
};

const AVAIL_TEXT: Record<SensorAvailability, string> = {
  active: 'ACTIVE',
  initializing: 'STARTING',
  unavailable: 'OFF / UNAVAILABLE',
  error: 'ERROR',
};

const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour12: false });
const fmtConf = (r: SensorResult | null) => (r && r.confidence !== null ? `${(r.confidence * 100).toFixed(1)}%` : '—');

export const SensorFusionPanel: React.FC<Props> = ({ themeMode }) => {
  const isLight = themeMode === 'light';
  const { camera, audio, fused, alert, events } = useFusion();
  const mic = useAudioDetector();

  const txt = isLight ? '#1a3a0e' : '#c8e8a0';
  const muted = isLight ? '#6b7c3d' : '#4b5a2a';
  const bgAlt = isLight ? 'rgba(240,247,236,0.55)' : 'rgba(10,25,8,0.45)';
  const divider = isLight ? 'rgba(61,107,46,0.12)' : 'rgba(106,170,58,0.1)';
  const glass = isLight ? 'bg-white/65 backdrop-blur-xl border-white/70 shadow-2xl' : 'bg-[#0a1a0a]/65 backdrop-blur-xl shadow-2xl';

  const tone = LEVEL_TONE[fused.level];
  const toneColor = TONE_COLOR[tone];
  const micBusy = mic.state.status === 'loading-model' || mic.state.status === 'requesting-permission';
  const micOn = mic.state.status === 'listening';

  const sensorCard = (title: string, icon: React.ReactNode, state: SensorState, evidence: Evidence) => {
    const r = state.latest;
    const evTone = evidence === 'confirmed' ? '#f87171' : evidence === 'pending' || evidence === 'uncertain' ? '#fbbf24' : evidence === 'negative' ? A.highlight : '#94a3b8';
    return (
      <div className="rounded-xl border p-4 space-y-2" style={{ background: bgAlt, borderColor: divider }}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono font-bold tracking-widest" style={{ color: txt }}>
            {icon} {title}
          </div>
          <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border"
            style={{ color: state.availability === 'active' ? A.highlight : state.availability === 'error' ? '#f87171' : '#94a3b8', borderColor: divider }}>
            {AVAIL_TEXT[state.availability]}
          </span>
        </div>
        <div className="text-sm font-black tracking-wide" style={{ color: evTone, fontFamily: '"Chakra Petch",sans-serif' }}>
          {EVIDENCE_TEXT[evidence]}
        </div>
        {state.availability === 'active' && r ? (
          <div className="text-[11px] font-mono space-y-0.5" style={{ color: muted }}>
            <div>Label: <span style={{ color: txt }}>{r.label}</span></div>
            <div>Model confidence: <span style={{ color: txt }}>{fmtConf(r)}</span></div>
            <div>Frame/window status: <span style={{ color: txt }}>{r.status}</span> · {fmtTime(r.timestamp)}</div>
            {state.progress && !state.confirmed && state.progress.current > 0 && (
              <div>Confirming: <span style={{ color: txt }}>{state.progress.current}/{state.progress.required}</span></div>
            )}
          </div>
        ) : state.availability === 'active' ? (
          <div className="text-[11px] font-mono" style={{ color: muted }}>Running — waiting for the first result…</div>
        ) : (
          <div className="text-[11px] font-mono" style={{ color: muted }}>{state.reason ?? 'Not running'}</div>
        )}
      </div>
    );
  };

  return (
    <div className={`rounded-2xl overflow-hidden ${glass}`} style={{ border: `1px solid ${A.border}` }}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5"
        style={{ background: isLight ? 'linear-gradient(90deg,rgba(61,107,46,0.1),transparent)' : 'linear-gradient(90deg,rgba(61,107,46,0.18),transparent)', borderBottom: `1px solid ${divider}` }}>
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg" style={{ background: 'rgba(106,170,58,0.14)' }}>
            <Radio className="w-4 h-4" style={{ color: A.bright }} />
          </div>
          <span className="font-bold text-xs tracking-widest font-mono uppercase" style={{ color: txt }}>Sensor Fusion — Camera + Microphone</span>
        </div>
        <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border" style={{ color: A.highlight, borderColor: A.bright, background: 'rgba(106,170,58,0.1)' }}>
          RULE-BASED POLICY
        </span>
      </div>

      <div className="p-5 space-y-4">
        {/* Fused decision */}
        <div className="rounded-xl border p-4 flex items-start gap-4" style={{ background: bgAlt, borderColor: toneColor + '66' }}>
          <div className="p-3 rounded-xl shrink-0" style={{ background: toneColor + '22' }}>
            {tone === 'green' ? <ShieldCheck className="w-7 h-7" style={{ color: toneColor }} /> : tone === 'slate' ? <Radio className="w-7 h-7" style={{ color: toneColor }} /> : <ShieldAlert className="w-7 h-7" style={{ color: toneColor }} />}
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="text-base font-black tracking-wide" style={{ color: toneColor, fontFamily: '"Chakra Petch",sans-serif' }}>{fused.headline}</div>
            <div className="text-[11px] font-mono" style={{ color: muted }}>
              Detection source: <span style={{ color: txt }}>{fused.source.toUpperCase()}</span>
              {fused.conflict && <span style={{ color: '#fbbf24' }}> · SENSORS DISAGREE</span>}
            </div>
            {fused.reasons.map((r, i) => (
              <div key={i} className="text-[11px] font-mono" style={{ color: muted }}>• {r}</div>
            ))}
            <div className="text-[10px] font-mono pt-1" style={{ color: muted }}>
              Combined confidence is intentionally not shown: camera and audio scores come from different, uncalibrated models.
            </div>
          </div>
          <div className="shrink-0 text-right text-[10px] font-mono space-y-1" style={{ color: muted }}>
            <div className="flex items-center justify-end gap-1.5" style={{ color: fused.alert ? '#f87171' : muted }}>
              <BellRing className="w-3.5 h-3.5" /> {fused.alert ? 'ALERT CONDITION' : 'NO ALERT'}
            </div>
            <div>Alarms sounded: <span style={{ color: txt }}>{alert.alertsFired}</span></div>
            <div>Duplicates suppressed: <span style={{ color: txt }}>{alert.alertsSuppressed}</span></div>
            <div>Last alarm: <span style={{ color: txt }}>{alert.lastAlertAt ? fmtTime(alert.lastAlertAt) : '—'}</span></div>
          </div>
        </div>

        {/* Sensors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sensorCard('CAMERA', <Camera className="w-3.5 h-3.5" style={{ color: A.bright }} />, camera, fused.camera.evidence)}
          <div className="space-y-3">
            {sensorCard('MICROPHONE', <Mic className="w-3.5 h-3.5" style={{ color: A.bright }} />, audio, fused.audio.evidence)}

            {/* Microphone controls */}
            <div className="flex items-center gap-3">
              {!micOn && !micBusy ? (
                <button
                  onClick={() => { tacticalAudio.playClick(); void mic.start(); }}
                  className="flex-1 py-2.5 px-4 rounded-xl text-white font-bold text-xs font-mono tracking-wider flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
                  style={{ background: 'linear-gradient(135deg,#3d6b2e,#6aaa3a)', boxShadow: '0 4px 18px rgba(106,170,58,0.35)' }}
                >
                  <Mic className="w-4 h-4" /> START MICROPHONE DETECTION
                </button>
              ) : micBusy ? (
                <button disabled className="flex-1 py-2.5 px-4 rounded-xl bg-slate-400 text-white font-bold text-xs font-mono flex items-center justify-center gap-2 cursor-not-allowed">
                  <Loader2 className="w-4 h-4 animate-spin" /> {mic.state.status === 'loading-model' ? 'LOADING AUDIO MODEL...' : 'WAITING FOR PERMISSION...'}
                </button>
              ) : (
                <button
                  onClick={() => { tacticalAudio.playClick(); void mic.stop(); }}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-red-400/60 bg-red-950/50 text-red-400 hover:bg-red-900/60 font-bold text-xs font-mono tracking-wider flex items-center justify-center gap-2 transition-all"
                >
                  <MicOff className="w-4 h-4" /> STOP MICROPHONE
                </button>
              )}
            </div>

            {micOn && (
              <div className="text-[10px] font-mono space-y-0.5" style={{ color: muted }}>
                <div>
                  Input level: <span style={{ color: txt }}>{mic.state.levelDbfs !== null ? `${mic.state.levelDbfs.toFixed(1)} dBFS` : '—'}</span>
                  {' · '}windows: <span style={{ color: txt }}>{mic.state.windowsProcessed}</span>
                  {mic.state.windowsDropped > 0 && <> · dropped: <span style={{ color: '#fbbf24' }}>{mic.state.windowsDropped}</span></>}
                  {mic.state.lastInferenceMs !== null && <> · {mic.state.lastInferenceMs.toFixed(0)} ms/inference</>}
                </div>
                <div>Audio is analysed in memory only — never recorded or uploaded.</div>
              </div>
            )}

            {mic.state.status === 'error' && mic.state.message && (
              <div className="rounded-xl border border-red-500/50 bg-red-950/40 px-3 py-2 text-[11px] font-mono text-red-300 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span>{mic.state.message}</span>
              </div>
            )}
          </div>
        </div>

        {/* Recent detections */}
        <div className="rounded-xl border p-4" style={{ background: bgAlt, borderColor: divider }}>
          <div className="text-[10px] font-mono font-bold tracking-widest mb-2" style={{ color: muted }}>RECENT DETECTION EVENTS</div>
          {events.length === 0 ? (
            <div className="text-[11px] font-mono" style={{ color: muted }}>No detection events yet.</div>
          ) : (
            <div className="space-y-1">
              {events.map((e) => (
                <div key={e.id} className="flex items-center gap-3 text-[11px] font-mono">
                  <span style={{ color: muted }}>{fmtTime(e.timestamp)}</span>
                  <span className="font-bold" style={{ color: TONE_COLOR[LEVEL_TONE[e.level]] }}>{e.level}</span>
                  <span style={{ color: muted }}>{e.source}</span>
                  {e.cameraLabel && <span style={{ color: txt }}>cam: {e.cameraLabel}{e.cameraConfidence != null ? ` ${(e.cameraConfidence * 100).toFixed(0)}%` : ''}</span>}
                  {e.audioLabel && <span style={{ color: txt }}>mic: {e.audioLabel}{e.audioConfidence != null ? ` ${(e.audioConfidence * 100).toFixed(0)}%` : ''}</span>}
                  {e.alerted && <span className="ml-auto text-red-400 font-bold">ALARM</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
