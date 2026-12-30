import React, { useState, useRef } from 'react';
import {
  Upload, Loader2, ShieldAlert, ShieldCheck,
  ImageIcon, Camera, Sparkles, Scan, X, Play, Target, Activity,
} from 'lucide-react';
import heroDroneImg from '../../assets/hero.png';
import { TargetTrack, AIModelTelemetry, ThemeMode } from '../../types/haads';
import { classifyImage, ClassificationResult, loadModel, DroneDetectionBox } from '../../services/classifierService';
import { WebcamClassifier } from './WebcamClassifier';
import { tacticalAudio } from '../../services/soundEffects';

interface DetectionTabProps {
  themeMode?: ThemeMode;
  currentTarget?: TargetTrack | null;
  onSelectTarget?: (t: TargetTrack) => void;
  onEngageTarget?: (t: TargetTrack) => void;
  aiTelemetry?: AIModelTelemetry;
}

interface VerdictState {
  verdict: 'DRONE DETECTED' | 'NON-THREAT DETECTED' | 'SAFE — NO THREAT' | null;
  subClass: string;
  confidence: number;
  latencyMs: number;
  method: string;
  rawLabels: Array<{ className: string; probability: number }>;
  boundingBoxes?: DroneDetectionBox[];
}

/* ── Army Green Tokens ──────────────────────────────────────── */
const A = {
  bright:    '#6aaa3a',
  highlight: '#a8d858',
  bottle:    '#14321e',
  olive:     '#4b5320',
  army:      '#3d6b2e',
  glow:      'rgba(106,170,58,0.25)',
  border:    'rgba(90,140,48,0.28)',
  hdrGrad:   'linear-gradient(90deg,rgba(61,107,46,0.18),transparent)',
};

export const DetectionTab: React.FC<DetectionTabProps> = ({ themeMode = 'dark' }) => {
  const isLight = themeMode === 'light';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [imgDimensions, setImgDimensions] = useState<{ w: number; h: number }>({ w: 640, h: 480 });
  const [isProcessing, setIsProcessing] = useState(false);
  const [modelMsg, setModelMsg] = useState('');
  const [verdict, setVerdict] = useState<VerdictState>({
    verdict: null, subClass: '', confidence: 0,
    latencyMs: 0, method: '', rawLabels: [],
  });
  const [webcamResult, setWebcamResult] = useState<ClassificationResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [verdictKey, setVerdictKey] = useState(0);

  React.useEffect(() => { loadModel().catch(() => {}); }, []);

  const applyResult = (result: ClassificationResult) => {
    setVerdict({
      verdict: result.verdict, subClass: result.subClass,
      confidence: result.confidence, latencyMs: result.latencyMs,
      method: result.method, rawLabels: result.rawLabels,
      boundingBoxes: result.boundingBoxes,
    });
    setVerdictKey(k => k + 1);
    result.verdict === 'DRONE DETECTED' ? tacticalAudio.playAlert() : tacticalAudio.playLockSound();
  };

  const applyWebcamResult = (result: ClassificationResult) => {
    setWebcamResult(result);
    applyResult(result);
  };

  const processFile = async (file: File) => {
    if (!file.type.startsWith('image/')) { alert('Please upload an image file.'); return; }
    tacticalAudio.playClick();
    setFileName(file.name);
    setVerdict({ verdict: null, subClass: '', confidence: 0, latencyMs: 0, method: '', rawLabels: [] });
    setPreview(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setPreview(dataUrl); setIsProcessing(true); setModelMsg('Loading AI model...');
      const img = new Image(); img.src = dataUrl;
      img.onload = async () => {
        setImgDimensions({ w: img.naturalWidth || 640, h: img.naturalHeight || 480 });
        try {
          const result = await classifyImage(img, msg => setModelMsg(msg));
          setIsProcessing(false); setModelMsg(''); applyResult(result);
        } catch {
          setIsProcessing(false); setModelMsg('');
        }
      };
    };
    reader.readAsDataURL(file);
  };

  const loadSampleImage = (imgSrc: string, name: string) => {
    tacticalAudio.playClick();
    setFileName(name);
    setVerdict({ verdict: null, subClass: '', confidence: 0, latencyMs: 0, method: '', rawLabels: [] });
    setPreview(imgSrc);
    setIsProcessing(true);
    setModelMsg('Running YOLOv8 Drone Neural Network...');
    const img = new Image();
    img.src = imgSrc;
    img.onload = async () => {
      setImgDimensions({ w: img.naturalWidth || 640, h: img.naturalHeight || 480 });
      try {
        const result = await classifyImage(img, (msg) => setModelMsg(msg));
        setIsProcessing(false);
        setModelMsg('');
        applyResult(result);
      } catch {
        setIsProcessing(false);
        setModelMsg('');
      }
    };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (f) processFile(f); e.target.value = '';
  };
  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault(); setIsDragging(false);
    const f = e.dataTransfer.files[0]; if (f) processFile(f);
  };

  const isDrone = verdict.verdict === 'DRONE DETECTED';

  /* ── Tokens ─────────────────────────────────────────────────── */
  const glass = isLight
    ? 'bg-white/65 backdrop-blur-xl border-white/70 shadow-2xl'
    : 'bg-[#0a1a0a]/65 backdrop-blur-xl shadow-2xl';

  const cardBorder = isLight ? 'rgba(61,107,46,0.22)' : A.border;
  const cardHdrBg = isLight
    ? 'linear-gradient(90deg,rgba(61,107,46,0.1),transparent)'
    : A.hdrGrad;
  const divider = isLight ? 'rgba(61,107,46,0.12)' : 'rgba(106,170,58,0.1)';
  const muted = isLight ? '#6b7c3d' : '#4b5a2a';
  const txt = isLight ? '#1a3a0e' : '#c8e8a0';
  const bgAlt = isLight ? 'rgba(240,247,236,0.55)' : 'rgba(10,25,8,0.45)';

  return (
    <div className="max-w-6xl mx-auto space-y-5">

      {/* ══ VERDICT ════════════════════════════════════════════════ */}
      {verdict.verdict && (
        <div
          key={verdictKey}
          className="rounded-2xl border overflow-hidden fade-in-up"
          style={{
            background: isDrone
              ? isLight ? 'linear-gradient(135deg,#fff1f2,#ffe4e6)' : 'linear-gradient(135deg,rgba(100,20,20,0.55),rgba(50,5,5,0.65))'
              : isLight ? 'linear-gradient(135deg,#f0fff4,#dcfce7)' : 'linear-gradient(135deg,rgba(5,50,25,0.6),rgba(2,30,12,0.7))',
            borderColor: isDrone ? 'rgba(239,68,68,0.4)' : 'rgba(106,170,58,0.5)',
            boxShadow: isDrone ? '0 0 55px rgba(239,68,68,0.18)' : `0 0 55px ${A.glow}`,
          }}
        >
          {/* Strip */}
          <div
            className="px-6 py-2.5 flex items-center justify-between text-[10px] font-mono font-bold tracking-widest"
            style={{
              background: isDrone ? 'rgba(239,68,68,0.1)' : 'rgba(106,170,58,0.1)',
              borderBottom: isDrone ? '1px solid rgba(239,68,68,0.18)' : `1px solid ${A.border}`,
              color: isDrone ? '#f87171' : A.highlight,
            }}
          >
            <span>{isDrone ? '⚠  THREAT CLASSIFICATION' : '✓  SAFE CLASSIFICATION'}</span>
            <div className="flex items-center gap-3">
              <span>{verdict.latencyMs} ms</span>
              <button onClick={() => setVerdict({ verdict: null, subClass: '', confidence: 0, latencyMs: 0, method: '', rawLabels: [] })}
                className="opacity-50 hover:opacity-100 transition-opacity">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="px-6 py-5 flex items-center gap-5">
            <div className="p-4 rounded-2xl shrink-0"
              style={{ background: isDrone ? 'rgba(239,68,68,0.15)' : 'rgba(106,170,58,0.15)', border: isDrone ? '1px solid rgba(239,68,68,0.3)' : `1px solid ${A.border}` }}>
              {isDrone ? <ShieldAlert className="w-9 h-9 text-red-400" /> : <ShieldCheck className="w-9 h-9" style={{ color: A.highlight }} />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xl font-black tracking-wider"
                style={{ fontFamily: '"Chakra Petch",sans-serif', color: isDrone ? (isLight ? '#dc2626' : '#f87171') : (isLight ? '#1a5c0a' : A.highlight) }}>
                {verdict.verdict}
              </p>
              <p className="text-sm font-semibold truncate mt-0.5" style={{ color: isLight ? '#1a3a0e' : '#9cc870' }}>{verdict.subClass}</p>
              <p className="text-[10px] font-mono mt-1" style={{ color: muted }}>{verdict.method}</p>
            </div>

            {/* Confidence ring */}
            <div className="shrink-0 relative w-18 h-18" style={{ width: '72px', height: '72px' }}>
              <svg className="w-full h-full -rotate-90" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="29" stroke={isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'} strokeWidth="5.5" fill="none" />
                <circle cx="36" cy="36" r="29" stroke={isDrone ? '#f87171' : A.highlight} strokeWidth="5.5" fill="none"
                  strokeDasharray={`${2 * Math.PI * 29}`}
                  strokeDashoffset={`${2 * Math.PI * 29 * (1 - verdict.confidence / 100)}`}
                  strokeLinecap="round" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-black leading-none" style={{ color: isDrone ? '#f87171' : A.highlight }}>{verdict.confidence.toFixed(0)}</span>
                <span className="text-[9px] font-mono" style={{ color: muted }}>%</span>
              </div>
            </div>

            {/* Predictions */}
            {verdict.rawLabels.length > 0 && (
              <div className="hidden lg:block shrink-0 w-56 space-y-1.5">
                {verdict.rawLabels.slice(0, 4).map((lbl, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-[10px] font-mono flex-1 truncate" style={{ color: isLight ? '#4b5320' : '#8aaa60' }}>
                      {lbl.className.split(',')[0]}
                    </span>
                    <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, lbl.probability * 3)}%`, background: isDrone ? 'rgba(239,68,68,0.7)' : A.bright }} />
                    </div>
                    <span className="text-[9px] font-mono w-8 text-right shrink-0" style={{ color: muted }}>{lbl.probability.toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ SIDE-BY-SIDE: UPLOAD + WEBCAM ═════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* ── DETECTED OBJECTS OVERVIEW ────────────────────────── */}
        <div
          className={`rounded-2xl overflow-hidden flex flex-col ${glass}`}
          style={{ border: `1px solid ${cardBorder}`, minHeight: '520px' }}
        >
          {/* Card header */}
          <div className="flex items-center justify-between px-5 py-3.5"
            style={{ background: cardHdrBg, borderBottom: `1px solid ${divider}` }}>
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg" style={{ background: 'rgba(106,170,58,0.14)' }}>
                <Activity className="w-4 h-4" style={{ color: A.bright }} />
              </div>
              <span className="font-bold text-xs tracking-widest font-mono uppercase" style={{ color: txt }}>
                Detected Objects Overview
              </span>
            </div>
            <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border"
              style={{ color: A.highlight, borderColor: A.bright, background: 'rgba(106,170,58,0.1)' }}>
              LIVE CAMERA FEED
            </span>
          </div>

          <div className="flex-1 px-5 py-5 flex flex-col gap-4">
            {webcamResult ? (
              <>
                <div className="rounded-2xl p-5 border" style={{ background: webcamResult.verdict === 'DRONE DETECTED' ? 'rgba(100,20,20,0.28)' : bgAlt, borderColor: webcamResult.verdict === 'DRONE DETECTED' ? 'rgba(239,68,68,0.45)' : A.border }}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      {webcamResult.verdict === 'DRONE DETECTED' ? <ShieldAlert className="w-5 h-5 text-red-400" /> : <ShieldCheck className="w-5 h-5" style={{ color: A.highlight }} />}
                      <span className="text-xs font-mono font-bold tracking-widest" style={{ color: webcamResult.verdict === 'DRONE DETECTED' ? '#f87171' : A.highlight }}>
                        {webcamResult.verdict === 'DRONE DETECTED' ? 'THREAT OBJECT' : 'SCENE OBJECTS'}
                      </span>
                    </div>
                    <span className="text-lg font-black font-mono" style={{ color: webcamResult.verdict === 'DRONE DETECTED' ? '#f87171' : A.highlight }}>
                      {webcamResult.confidence.toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-base font-bold mt-4" style={{ color: txt }}>{webcamResult.subClass}</p>
                  <p className="text-[10px] font-mono mt-1" style={{ color: muted }}>{webcamResult.method}</p>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono font-bold" style={{ color: muted }}>
                  <span>OBJECTS IDENTIFIED</span>
                  <span>{webcamResult.rawLabels.length} PREDICTIONS · {webcamResult.latencyMs} MS</span>
                </div>

                <div className="flex-1 rounded-2xl border p-4 space-y-3" style={{ background: bgAlt, borderColor: divider }}>
                  {webcamResult.rawLabels.slice(0, 6).map((label, index) => (
                    <div key={`${label.className}-${index}`} className="flex items-center gap-3">
                      <span className="w-5 text-[10px] font-mono" style={{ color: muted }}>{String(index + 1).padStart(2, '0')}</span>
                      <span className="flex-1 min-w-0 truncate text-xs font-mono font-bold" style={{ color: txt }}>{label.className}</span>
                      <div className="w-20 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(5, label.probability))}%`, background: webcamResult.verdict === 'DRONE DETECTED' ? '#ef4444' : A.bright }} />
                      </div>
                      <span className="w-11 text-right text-[10px] font-mono" style={{ color: muted }}>{label.probability.toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-4 rounded-2xl text-center p-8" style={{ background: bgAlt, border: `1px dashed ${A.border}` }}>
                <Activity className="w-10 h-10" style={{ color: '#6b7c3d' }} />
                <div>
                  <p className="text-base font-bold" style={{ color: txt }}>No camera objects yet</p>
                  <p className="text-xs font-mono mt-2 leading-relaxed" style={{ color: muted }}>Start the webcam to see detected objects, confidence scores, and threat status here.</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── WEBCAM ───────────────────────────────────────────── */}
        <div
          className={`rounded-2xl overflow-hidden flex flex-col ${glass}`}
          style={{ border: `1px solid ${cardBorder}`, minHeight: '520px' }}
        >
          {/* Card header */}
          <div className="flex items-center justify-between px-5 py-3.5"
            style={{ background: cardHdrBg, borderBottom: `1px solid ${divider}` }}>
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg" style={{ background: 'rgba(106,170,58,0.14)' }}>
                <Camera className="w-4 h-4" style={{ color: A.bright }} />
              </div>
              <span className="font-bold text-xs tracking-widest font-mono uppercase" style={{ color: txt }}>
                Live Webcam Classify
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[9px] font-mono font-bold px-2.5 py-0.5 rounded-full border"
              style={{ color: A.bright, borderColor: A.border, background: 'rgba(61,107,46,0.1)' }}>
              <Scan className="w-2.5 h-2.5" /> REAL-TIME
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 px-5 py-5">
            <WebcamClassifier themeMode={themeMode} onVerdictChange={applyWebcamResult} />
          </div>
        </div>

      </div>
    </div>
  );
};
