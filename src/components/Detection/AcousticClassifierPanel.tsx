import React, { useState, useRef, useEffect } from 'react';
import {
  Volume2, VolumeX, Play, Pause, Square, Upload, Loader2,
  ShieldAlert, ShieldCheck, Activity, Radio, FileAudio, Sparkles, CheckCircle2
} from 'lucide-react';
import { analyzeAudioBuffer, analyzeAudioUrl, decodeAudioBuffer, type AudioFileAnalysisResult } from '../../services/audio/audioFileService';
import { tacticalAudio } from '../../services/soundEffects';
import type { ThemeMode } from '../../types/haads';

interface Props {
  themeMode?: ThemeMode;
  onAnalysisResult?: (res: AudioFileAnalysisResult) => void;
}

const SAMPLE_CLIPS = [
  { id: 'drone', name: 'Quadcopter Drone', sub: 'FPV Motor Whine', icon: '🛸', url: '/samples/audio/drone_quadcopter.wav', isThreat: true },
  { id: 'airplane', name: 'Airplane', sub: 'Jet / Propeller Flyby', icon: '✈', url: '/samples/audio/airplane_flyby.wav', isThreat: false },
  { id: 'helicopter', name: 'Helicopter', sub: 'Rotor Blade Slap', icon: '🚁', url: '/samples/audio/helicopter_rotor.wav', isThreat: false },
  { id: 'bird', name: 'Bird Chirps', sub: 'Avian Soundscape', icon: '🐦', url: '/samples/audio/birds_chirping.wav', isThreat: false },
  { id: 'wind', name: 'Wind & Gusts', sub: 'Atmospheric Noise', icon: '💨', url: '/samples/audio/wind_gusts.wav', isThreat: false },
  { id: 'background', name: 'Room Ambient', sub: 'Baseline Silence', icon: '🔊', url: '/samples/audio/background_ambient.wav', isThreat: false },
];

export const AcousticClassifierPanel: React.FC<Props> = ({ themeMode = 'dark', onAnalysisResult }) => {
  const isLight = themeMode === 'light';

  const [activeClipName, setActiveClipName] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysis, setAnalysis] = useState<AudioFileAnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stop playback when component unmounts
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const playAndClassify = async (url: string, name: string) => {
    tacticalAudio.playClick();
    setErrorMessage(null);
    setActiveClipName(name);
    setIsAnalyzing(true);

    // Start playing audio
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setIsPlaying(false);
    audio.onerror = () => setIsPlaying(false);
    audio.play().then(() => setIsPlaying(true)).catch(() => {});

    try {
      const res = await analyzeAudioUrl(url, { updateFusion: true });
      setAnalysis(res);
      setIsAnalyzing(false);
      if (res.verdict === 'DRONE DETECTED') {
        tacticalAudio.playAlert();
      }
      onAnalysisResult?.(res);
    } catch (err) {
      setIsAnalyzing(false);
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    tacticalAudio.playClick();
    setErrorMessage(null);
    setActiveClipName(file.name);
    setIsAnalyzing(true);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await decodeAudioBuffer(arrayBuffer);

      // Play through Web Audio
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audioUrl = URL.createObjectURL(file);
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(audioUrl);
      };
      audio.play().then(() => setIsPlaying(true)).catch(() => {});

      const res = await analyzeAudioBuffer(audioBuffer, { updateFusion: true });
      setAnalysis(res);
      setIsAnalyzing(false);
      if (res.verdict === 'DRONE DETECTED') {
        tacticalAudio.playAlert();
      }
      onAnalysisResult?.(res);
    } catch (err) {
      setIsAnalyzing(false);
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
    e.target.value = '';
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  };

  const A = {
    bright: '#6aaa3a',
    highlight: '#a8d858',
    border: isLight ? 'rgba(61,107,46,0.22)' : 'rgba(90,140,48,0.28)',
    hdrGrad: isLight ? 'linear-gradient(90deg,rgba(61,107,46,0.1),transparent)' : 'linear-gradient(90deg,rgba(61,107,46,0.18),transparent)',
    divider: isLight ? 'rgba(61,107,46,0.12)' : 'rgba(106,170,58,0.1)',
    bgAlt: isLight ? 'rgba(240,247,236,0.55)' : 'rgba(10,25,8,0.45)',
    txt: isLight ? '#1a3a0e' : '#c8e8a0',
    muted: isLight ? '#6b7c3d' : '#4b5a2a',
  };

  const glass = isLight
    ? 'bg-white/65 backdrop-blur-xl border-white/70 shadow-2xl'
    : 'bg-[#0a1a0a]/65 backdrop-blur-xl shadow-2xl';

  const isDroneThreat = analysis?.verdict === 'DRONE DETECTED';

  return (
    <div className={`rounded-2xl overflow-hidden flex flex-col ${glass}`} style={{ border: `1px solid ${A.border}` }}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5"
        style={{ background: A.hdrGrad, borderBottom: `1px solid ${A.divider}` }}>
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg" style={{ background: 'rgba(106,170,58,0.14)' }}>
            <Volume2 className="w-4 h-4" style={{ color: A.bright }} />
          </div>
          <div>
            <span className="font-bold text-xs tracking-widest font-mono uppercase block" style={{ color: A.txt }}>
              Acoustic Drone & Aerial Sound Classifier
            </span>
            <span className="text-[10px] font-mono" style={{ color: A.muted }}>
              Log-Mel Spectrogram CNN · 16 kHz Model Inference
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border"
            style={{ color: A.highlight, borderColor: A.bright, background: 'rgba(106,170,58,0.1)' }}>
            MULTI-CLASS TRAINED
          </span>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Sample Audio Testing Station */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-mono font-bold tracking-wider" style={{ color: A.txt }}>
              DEMO ACOUSTIC SAMPLES (INSTANT CLASSIFICATION)
            </span>
            <span className="text-[10px] font-mono" style={{ color: A.muted }}>
              Click any clip to play & analyze
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {SAMPLE_CLIPS.map((clip) => {
              const isSelected = activeClipName === clip.name;
              return (
                <button
                  key={clip.id}
                  onClick={() => playAndClassify(clip.url, clip.name)}
                  disabled={isAnalyzing}
                  className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all hover:scale-[1.02] active:scale-[0.98] ${
                    isSelected ? 'ring-2 ring-emerald-500' : ''
                  }`}
                  style={{
                    background: clip.isThreat
                      ? isLight ? 'rgba(254,226,226,0.6)' : 'rgba(80,20,20,0.35)'
                      : A.bgAlt,
                    borderColor: clip.isThreat
                      ? isLight ? 'rgba(239,68,68,0.4)' : 'rgba(239,68,68,0.4)'
                      : A.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xl">{clip.icon}</span>
                    <Play className="w-3.5 h-3.5" style={{ color: clip.isThreat ? '#f87171' : A.highlight }} />
                  </div>
                  <div className="mt-2">
                    <div className="text-xs font-bold truncate" style={{ color: clip.isThreat ? '#f87171' : A.txt }}>
                      {clip.name}
                    </div>
                    <div className="text-[9px] font-mono truncate" style={{ color: A.muted }}>
                      {clip.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Upload Audio File & Playback Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border" style={{ background: A.bgAlt, borderColor: A.divider }}>
          <div className="flex items-center gap-3">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="audio/*,.wav,.mp3,.ogg,.m4a"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="py-2 px-3 rounded-lg border text-xs font-mono font-bold flex items-center gap-2 transition-all hover:bg-emerald-900/30"
              style={{ color: A.txt, borderColor: A.border, background: 'rgba(106,170,58,0.08)' }}
            >
              <Upload className="w-3.5 h-3.5" style={{ color: A.bright }} />
              Upload Audio Clip (.wav / .mp3)
            </button>

            {activeClipName && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <FileAudio className="w-4 h-4" style={{ color: A.bright }} />
                <span className="font-bold truncate max-w-xs" style={{ color: A.txt }}>{activeClipName}</span>
                {isPlaying ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold animate-pulse">
                    <Volume2 className="w-3.5 h-3.5" /> PLAYING
                  </span>
                ) : (
                  <span className="text-[10px] font-mono" style={{ color: A.muted }}>(Stopped)</span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isPlaying && (
              <button
                onClick={stopAudio}
                className="py-1.5 px-3 rounded-lg text-xs font-mono font-bold border border-red-500/40 bg-red-950/40 text-red-400 hover:bg-red-900/50 flex items-center gap-1.5"
              >
                <Square className="w-3 h-3" /> Stop Audio
              </button>
            )}
            {isAnalyzing && (
              <span className="flex items-center gap-1.5 text-xs font-mono text-emerald-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Analyzing with ONNX...
              </span>
            )}
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl border border-red-500/40 bg-red-950/40 text-red-300 text-xs font-mono">
            Error: {errorMessage}
          </div>
        )}

        {/* Classification Results */}
        {analysis && (
          <div className="space-y-4 fade-in-up">
            {/* Verdict Banner */}
            <div
              className="p-4 rounded-xl border flex items-center justify-between gap-4"
              style={{
                background: isDroneThreat
                  ? isLight ? 'rgba(254,226,226,0.8)' : 'rgba(100,20,20,0.45)'
                  : isLight ? 'rgba(240,253,244,0.8)' : 'rgba(10,50,20,0.45)',
                borderColor: isDroneThreat ? 'rgba(239,68,68,0.5)' : 'rgba(106,170,58,0.5)',
              }}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className="p-3 rounded-xl"
                  style={{
                    background: isDroneThreat ? 'rgba(239,68,68,0.2)' : 'rgba(106,170,58,0.2)',
                    border: isDroneThreat ? '1px solid rgba(239,68,68,0.4)' : '1px solid rgba(106,170,58,0.4)',
                  }}
                >
                  {isDroneThreat ? (
                    <ShieldAlert className="w-7 h-7 text-red-400" />
                  ) : (
                    <ShieldCheck className="w-7 h-7" style={{ color: A.highlight }} />
                  )}
                </div>
                <div>
                  <div
                    className="text-lg font-black tracking-wider"
                    style={{
                      fontFamily: '"Chakra Petch",sans-serif',
                      color: isDroneThreat ? '#f87171' : A.highlight,
                    }}
                  >
                    {analysis.verdict}
                  </div>
                  <div className="text-xs font-mono" style={{ color: A.txt }}>
                    Primary Acoustic Signature:{' '}
                    <span className="font-bold uppercase" style={{ color: isDroneThreat ? '#f87171' : A.highlight }}>
                      {analysis.topLabel}
                    </span>{' '}
                    ({analysis.confidence}% confidence)
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-2xl font-black font-mono" style={{ color: isDroneThreat ? '#f87171' : A.highlight }}>
                  {analysis.confidence}%
                </div>
                <div className="text-[9px] font-mono" style={{ color: A.muted }}>
                  {analysis.latencyMs} ms · {analysis.durationSec}s audio
                </div>
              </div>
            </div>

            {/* Probability Breakdown & Audio Telemetry */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Class probabilities */}
              <div className="p-4 rounded-xl border space-y-2.5" style={{ background: A.bgAlt, borderColor: A.divider }}>
                <div className="flex items-center justify-between text-[11px] font-mono font-bold" style={{ color: A.muted }}>
                  <span>CLASSIFIER CLASS BREAKDOWN</span>
                  <span>CONFIDENCE</span>
                </div>
                <div className="space-y-2">
                  {analysis.probabilities.map((item) => {
                    const isDrone = item.label === 'drone';
                    const isTop = item.label === analysis.topLabel;
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span
                            className="font-bold capitalize flex items-center gap-1.5"
                            style={{ color: isDrone ? '#f87171' : isTop ? A.highlight : A.txt }}
                          >
                            {isTop && <CheckCircle2 className="w-3 h-3" />}
                            {item.label}
                          </span>
                          <span className="font-bold" style={{ color: isDrone ? '#f87171' : isTop ? A.highlight : A.muted }}>
                            {item.probability}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(3, item.probability)}%`,
                              background: isDrone ? '#ef4444' : isTop ? A.bright : '#527940',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Signal Telemetry */}
              <div className="p-4 rounded-xl border flex flex-col justify-between" style={{ background: A.bgAlt, borderColor: A.divider }}>
                <div>
                  <div className="text-[11px] font-mono font-bold tracking-wider mb-3" style={{ color: A.muted }}>
                    ACOUSTIC SIGNAL TELEMETRY
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-2.5 rounded-lg border" style={{ borderColor: A.divider, background: 'rgba(0,0,0,0.15)' }}>
                      <span className="text-[10px] block" style={{ color: A.muted }}>Signal RMS Level</span>
                      <span className="font-bold text-sm" style={{ color: A.txt }}>{analysis.signal.rmsDbfs.toFixed(1)} dBFS</span>
                    </div>
                    <div className="p-2.5 rounded-lg border" style={{ borderColor: A.divider, background: 'rgba(0,0,0,0.15)' }}>
                      <span className="text-[10px] block" style={{ color: A.muted }}>Peak Signal Level</span>
                      <span className="font-bold text-sm" style={{ color: A.txt }}>{analysis.signal.peak.toFixed(3)}</span>
                    </div>
                    <div className="p-2.5 rounded-lg border" style={{ borderColor: A.divider, background: 'rgba(0,0,0,0.15)' }}>
                      <span className="text-[10px] block" style={{ color: A.muted }}>Windows Processed</span>
                      <span className="font-bold text-sm" style={{ color: A.txt }}>{analysis.windowsCount} patches</span>
                    </div>
                    <div className="p-2.5 rounded-lg border" style={{ borderColor: A.divider, background: 'rgba(0,0,0,0.15)' }}>
                      <span className="text-[10px] block" style={{ color: A.muted }}>Inference Latency</span>
                      <span className="font-bold text-sm" style={{ color: A.txt }}>{analysis.latencyMs} ms</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t text-[10px] font-mono" style={{ borderColor: A.divider, color: A.muted }}>
                  ✓ Analysis synchronized with Sensor Fusion Engine. Acoustic threat evidence forwarded to command matrix.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
