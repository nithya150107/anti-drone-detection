import React, { useState, useRef } from 'react';
import {
  Upload, Loader2, ShieldAlert, ShieldCheck,
  ImageIcon, Camera, Sparkles, Scan, X, Play, Target, Activity, Volume2, Radio,
} from 'lucide-react';
import heroDroneImg from '../../assets/hero.png';
import { TargetTrack, AIModelTelemetry, ThemeMode } from '../../types/haads';
import { classifyImage, ClassificationResult, loadModel, DroneDetectionBox, Verdict } from '../../services/classifierService';
import { WebcamClassifier } from './WebcamClassifier';
import { AcousticClassifierPanel } from './AcousticClassifierPanel';
import { tacticalAudio } from '../../services/soundEffects';
import { SensorFusionPanel } from './SensorFusionPanel';

interface DetectionTabProps {
  themeMode?: ThemeMode;
  currentTarget?: TargetTrack | null;
  onSelectTarget?: (t: TargetTrack) => void;
  onEngageTarget?: (t: TargetTrack) => void;
  aiTelemetry?: AIModelTelemetry;
}

interface VerdictState {
  verdict: Verdict | null;
  confidenceSource?: ClassificationResult['confidenceSource'];
  reasons?: string[];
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

  const [activeSensorView, setActiveSensorView] = useState<'all' | 'camera' | 'acoustic'>('all');
  const [cameraMode, setCameraMode] = useState<'webcam' | 'upload'>('webcam');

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

  // playSound is true only for user-initiated still-image checks. Webcam alarms go through the
  // fusion AlertManager so one continuing detection sounds once, not once per frame.
  const applyResult = (result: ClassificationResult, playSound = false) => {
    setVerdict({
      verdict: result.verdict, subClass: result.subClass,
      confidenceSource: result.confidenceSource, reasons: result.reasons,
      confidence: result.confidence, latencyMs: result.latencyMs,
      method: result.method, rawLabels: result.rawLabels,
      boundingBoxes: result.boundingBoxes,
    });
    setVerdictKey(k => k + 1);
    if (playSound && result.verdict === 'DRONE DETECTED') tacticalAudio.playAlert();
  };

  const applyWebcamResult = (result: ClassificationResult) => {
    setWebcamResult(result);
    applyResult(result, false);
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
          setIsProcessing(false); setModelMsg(''); applyResult(result, true);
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
        applyResult(result, true);
      } catch {
        setIsProcessing(false);
        setModelMsg('');
      }
    };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (f) processFile(f); e.target.value = '';
  };
  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault(); setIsDragging(false);
    const f = e.dataTransfer.files[0]; if (f) processFile(f);
  };

  const isDrone = verdict.verdict === 'DRONE DETECTED';
  const isAmber = verdict.verdict === 'DRONE CANDIDATE' || verdict.verdict === 'UNCERTAIN' || verdict.verdict === 'DETECTOR UNAVAILABLE';
  const tone = isDrone ? 'red' : isAmber ? 'amber' : 'green';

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

      {/* ══ SENSOR VIEW SELECTOR ════════════════════════════════════ */}
      <div className="flex items-center justify-between flex-wrap gap-3 p-2 rounded-2xl border" style={{ background: bgAlt, borderColor: cardBorder }}>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => { tacticalAudio.playClick(); setActiveSensorView('all'); }}
            className={`py-2 px-4 rounded-xl text-xs font-mono font-bold tracking-wider flex items-center gap-2 transition-all ${
              activeSensorView === 'all'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <Radio className="w-3.5 h-3.5" /> ALL SENSORS (CAMERA + SOUND FUSION)
          </button>
          <button
            onClick={() => { tacticalAudio.playClick(); setActiveSensorView('camera'); }}
            className={`py-2 px-4 rounded-xl text-xs font-mono font-bold tracking-wider flex items-center gap-2 transition-all ${
              activeSensorView === 'camera'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" /> OPTICAL / CAMERA AI
          </button>
          <button
            onClick={() => { tacticalAudio.playClick(); setActiveSensorView('acoustic'); }}
            className={`py-2 px-4 rounded-xl text-xs font-mono font-bold tracking-wider flex items-center gap-2 transition-all ${
              activeSensorView === 'acoustic'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" /> ACOUSTIC / SOUND AI
          </button>
        </div>

        <div className="text-[10px] font-mono pr-2" style={{ color: muted }}>
          DRDO HAADS MULTI-DOMAIN SENSOR MATRIX
        </div>
      </div>

      {/* ══ VERDICT ════════════════════════════════════════════════ */}
      {verdict.verdict && (
        <div
          key={verdictKey}
          className="rounded-2xl border overflow-hidden fade-in-up"
          style={{
            background: tone === 'red'
              ? isLight ? 'linear-gradient(135deg,#fff1f2,#ffe4e6)' : 'linear-gradient(135deg,rgba(100,20,20,0.55),rgba(50,5,5,0.65))'
              : tone === 'amber'
              ? isLight ? 'linear-gradient(135deg,#fffbeb,#fef3c7)' : 'linear-gradient(135deg,rgba(90,60,5,0.55),rgba(50,30,2,0.65))'
              : isLight ? 'linear-gradient(135deg,#f0fff4,#dcfce7)' : 'linear-gradient(135deg,rgba(5,50,25,0.6),rgba(2,30,12,0.7))',
            borderColor: tone === 'red' ? 'rgba(239,68,68,0.4)' : tone === 'amber' ? 'rgba(245,158,11,0.45)' : 'rgba(106,170,58,0.5)',
            boxShadow: tone === 'red' ? '0 0 55px rgba(239,68,68,0.18)' : tone === 'amber' ? '0 0 40px rgba(245,158,11,0.12)' : `0 0 55px ${A.glow}`,
          }}
        >
          {/* Strip */}
          <div
            className="px-6 py-2.5 flex items-center justify-between text-[10px] font-mono font-bold tracking-widest"
            style={{
              background: tone === 'red' ? 'rgba(239,68,68,0.1)' : tone === 'amber' ? 'rgba(245,158,11,0.1)' : 'rgba(106,170,58,0.1)',
              borderBottom: tone === 'red' ? '1px solid rgba(239,68,68,0.18)' : tone === 'amber' ? '1px solid rgba(245,158,11,0.25)' : `1px solid ${A.border}`,
              color: tone === 'red' ? '#f87171' : tone === 'amber' ? '#fbbf24' : A.highlight,
            }}
          >
            <span>{tone === 'red' ? '⚠  THREAT CLASSIFICATION' : tone === 'amber' ? '?  UNCONFIRMED — NOT A CONFIRMED THREAT' : '✓  NO DRONE EVIDENCE'}</span>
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
              style={{ background: tone === 'red' ? 'rgba(239,68,68,0.15)' : tone === 'amber' ? 'rgba(245,158,11,0.15)' : 'rgba(106,170,58,0.15)', border: tone === 'red' ? '1px solid rgba(239,68,68,0.3)' : tone === 'amber' ? '1px solid rgba(245,158,11,0.3)' : `1px solid ${A.border}` }}>
              {tone === 'red' ? <ShieldAlert className="w-9 h-9 text-red-400" /> : tone === 'amber' ? <ShieldAlert className="w-9 h-9 text-amber-400" /> : <ShieldCheck className="w-9 h-9" style={{ color: A.highlight }} />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xl font-black tracking-wider"
                style={{ fontFamily: '"Chakra Petch",sans-serif', color: tone === 'red' ? (isLight ? '#dc2626' : '#f87171') : tone === 'amber' ? (isLight ? '#b45309' : '#fbbf24') : (isLight ? '#1a5c0a' : A.highlight) }}>
                {verdict.verdict}
              </p>
              <p className="text-sm font-semibold truncate mt-0.5" style={{ color: isLight ? '#1a3a0e' : '#9cc870' }}>{verdict.subClass}</p>
              <p className="text-[10px] font-mono mt-1" style={{ color: muted }}>{verdict.method}</p>
              {verdict.reasons && verdict.reasons.length > 0 && tone !== 'green' && (
                <p className="text-[10px] font-mono mt-1" style={{ color: muted }}>{verdict.reasons[0]}</p>
              )}
            </div>

            {/* Confidence ring */}
            {verdict.confidenceSource !== 'none' && (
              <div className="shrink-0 relative" style={{ width: '72px', height: '72px' }}>
                <svg className="w-full h-full -rotate-90" viewBox="0 0 72 72">
                  <circle cx="36" cy="36" r="29" stroke={isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'} strokeWidth="5.5" fill="none" />
                  <circle cx="36" cy="36" r="29" stroke={tone === 'red' ? '#f87171' : tone === 'amber' ? '#fbbf24' : A.highlight} strokeWidth="5.5" fill="none"
                    strokeDasharray={`${2 * Math.PI * 29}`}
                    strokeDashoffset={`${2 * Math.PI * 29 * (1 - verdict.confidence / 100)}`}
                    strokeLinecap="round" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-black leading-none" style={{ color: tone === 'red' ? '#f87171' : tone === 'amber' ? '#fbbf24' : A.highlight }}>{verdict.confidence.toFixed(0)}</span>
                  <span className="text-[8px] font-mono" style={{ color: muted }}>{verdict.confidenceSource === 'context-model' ? '% ctx' : '% drone'}</span>
                </div>
              </div>
            )}

            {/* Predictions */}
            {verdict.rawLabels.length > 0 && (
              <div className="hidden lg:block shrink-0 w-56 space-y-1.5">
                {verdict.rawLabels.slice(0, 4).map((lbl, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-[10px] font-mono flex-1 truncate" style={{ color: isLight ? '#4b5320' : '#8aaa60' }}>
                      {lbl.className.split(',')[0]}
                    </span>
                    <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, lbl.probability)}%`, background: tone === 'red' ? 'rgba(239,68,68,0.7)' : tone === 'amber' ? 'rgba(245,158,11,0.7)' : A.bright }} />
                    </div>
                    <span className="text-[9px] font-mono w-8 text-right shrink-0" style={{ color: muted }}>{lbl.probability.toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ SENSOR FUSION (camera + microphone) ════════════════════ */}
      {(activeSensorView === 'all' || activeSensorView === 'acoustic') && (
        <SensorFusionPanel themeMode={themeMode} />
      )}

      {/* ══ OPTICAL / CAMERA DRONE DETECTION ══════════════════════ */}
      {(activeSensorView === 'all' || activeSensorView === 'camera') && (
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
                  Visual AI Overview & Detections
                </span>
              </div>
              <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border"
                style={{ color: A.highlight, borderColor: A.bright, background: 'rgba(106,170,58,0.1)' }}>
                YOLOV8 ENGINE
              </span>
            </div>

            <div className="flex-1 px-5 py-5 flex flex-col gap-4">
              {webcamResult || verdict.verdict ? (
                <>
                  <div className="rounded-2xl p-5 border" style={{
                    background: (webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? 'rgba(100,20,20,0.28)' : bgAlt,
                    borderColor: (webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? 'rgba(239,68,68,0.45)' : A.border
                  }}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {(webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? <ShieldAlert className="w-5 h-5 text-red-400" /> : <ShieldCheck className="w-5 h-5" style={{ color: A.highlight }} />}
                        <span className="text-xs font-mono font-bold tracking-widest" style={{ color: (webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? '#f87171' : A.highlight }}>
                          {(webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? 'THREAT OBJECT DETECTED' : 'SCENE OBJECTS ANALYZED'}
                        </span>
                      </div>
                      <span className="text-lg font-black font-mono" style={{ color: (webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? '#f87171' : A.highlight }}>
                        {(webcamResult?.confidence || verdict.confidence).toFixed(0)}%
                      </span>
                    </div>
                    <p className="text-base font-bold mt-4" style={{ color: txt }}>{webcamResult?.subClass || verdict.subClass || 'Aerial Target Signature'}</p>
                    <p className="text-[10px] font-mono mt-1" style={{ color: muted }}>{webcamResult?.method || verdict.method}</p>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono font-bold" style={{ color: muted }}>
                    <span>CLASSIFICATION BREAKDOWN</span>
                    <span>{(webcamResult?.rawLabels || verdict.rawLabels).length} CLASSES</span>
                  </div>

                  <div className="flex-1 rounded-2xl border p-4 space-y-3" style={{ background: bgAlt, borderColor: divider }}>
                    {(webcamResult?.rawLabels || verdict.rawLabels).slice(0, 6).map((label, index) => (
                      <div key={`${label.className}-${index}`} className="flex items-center gap-3">
                        <span className="w-5 text-[10px] font-mono" style={{ color: muted }}>{String(index + 1).padStart(2, '0')}</span>
                        <span className="flex-1 min-w-0 truncate text-xs font-mono font-bold" style={{ color: txt }}>{label.className}</span>
                        <div className="w-20 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(5, label.probability))}%`, background: (webcamResult?.verdict === 'DRONE DETECTED' || verdict.verdict === 'DRONE DETECTED') ? '#ef4444' : A.bright }} />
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
                    <p className="text-base font-bold" style={{ color: txt }}>No visual detections yet</p>
                    <p className="text-xs font-mono mt-2 leading-relaxed" style={{ color: muted }}>
                      Start the live webcam or test a sample drone image on the right to view tactical YOLOv8 detections.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── WEBCAM / IMAGE TEST STATION ──────────────────────── */}
          <div
            className={`rounded-2xl overflow-hidden flex flex-col ${glass}`}
            style={{ border: `1px solid ${cardBorder}`, minHeight: '520px' }}
          >
            {/* Card header with toggle */}
            <div className="flex items-center justify-between px-5 py-3.5"
              style={{ background: cardHdrBg, borderBottom: `1px solid ${divider}` }}>
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg" style={{ background: 'rgba(106,170,58,0.14)' }}>
                  <Camera className="w-4 h-4" style={{ color: A.bright }} />
                </div>
                <span className="font-bold text-xs tracking-widest font-mono uppercase" style={{ color: txt }}>
                  Camera & Image Testing
                </span>
              </div>
              <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10">
                <button
                  onClick={() => { tacticalAudio.playClick(); setCameraMode('webcam'); }}
                  className={`px-3 py-1 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1.5 transition-all ${
                    cameraMode === 'webcam' ? 'bg-emerald-600 text-white shadow' : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Scan className="w-3 h-3" /> Live Webcam
                </button>
                <button
                  onClick={() => { tacticalAudio.playClick(); setCameraMode('upload'); }}
                  className={`px-3 py-1 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1.5 transition-all ${
                    cameraMode === 'upload' ? 'bg-emerald-600 text-white shadow' : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Upload className="w-3 h-3" /> Test Image
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 px-5 py-5 flex flex-col">
              {cameraMode === 'webcam' ? (
                <WebcamClassifier themeMode={themeMode} onVerdictChange={applyWebcamResult} />
              ) : (
                <div className="flex-1 flex flex-col gap-4">
                  {/* Quick test drone sample button */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl border" style={{ background: bgAlt, borderColor: divider }}>
                    <div className="text-xs font-mono font-bold" style={{ color: txt }}>
                      Sample Aerial Target:
                    </div>
                    <button
                      onClick={() => loadSampleImage(heroDroneImg, 'sample-quadcopter.png')}
                      disabled={isProcessing}
                      className="py-2 px-3.5 rounded-xl text-white font-mono font-bold text-xs flex items-center gap-2 transition-all hover:scale-[1.02]"
                      style={{ background: 'linear-gradient(135deg,#3d6b2e,#6aaa3a)', boxShadow: '0 4px 14px rgba(106,170,58,0.3)' }}
                    >
                      <Play className="w-3.5 h-3.5" /> [▶ Test Drone Image (Quadcopter)]
                    </button>
                  </div>

                  {/* Drag-and-drop or preview */}
                  <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-4 relative overflow-hidden"
                    style={{ borderColor: isDragging ? A.bright : divider, background: bgAlt }}
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept="image/*"
                      className="hidden"
                    />

                    {preview ? (
                      <div className="relative w-full h-full min-h-[300px] flex items-center justify-center">
                        <img
                          src={preview}
                          alt="Analyzed target"
                          className="max-h-80 max-w-full rounded-xl object-contain shadow-lg"
                        />
                        {/* Bounding box overlays */}
                        {verdict.boundingBoxes && verdict.boundingBoxes.map((box, i) => (
                          <div
                            key={i}
                            className="absolute border-2 border-red-500 rounded bg-red-500/15 pointer-events-none"
                            style={{
                              left: `${(box.x / imgDimensions.w) * 100}%`,
                              top: `${(box.y / imgDimensions.h) * 100}%`,
                              width: `${(box.width / imgDimensions.w) * 100}%`,
                              height: `${(box.height / imgDimensions.h) * 100}%`,
                            }}
                          >
                            <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-red-600 text-white">
                              {box.label} {box.confidence.toFixed(0)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center space-y-3 p-6">
                        <Upload className="w-10 h-10 mx-auto" style={{ color: A.bright }} />
                        <div>
                          <p className="text-sm font-bold font-mono" style={{ color: txt }}>Drag and drop drone image here</p>
                          <p className="text-xs font-mono mt-1" style={{ color: muted }}>or click browse to upload (JPG, PNG, WEBP)</p>
                        </div>
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="py-2 px-4 rounded-xl border text-xs font-mono font-bold"
                          style={{ color: txt, borderColor: A.border }}
                        >
                          Browse Image Files
                        </button>
                      </div>
                    )}

                    {isProcessing && (
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
                        <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                        <span className="text-xs font-mono text-emerald-300 font-bold">{modelMsg || 'Processing image...'}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* ══ ACOUSTIC / SOUND DRONE DETECTION ══════════════════════ */}
      {(activeSensorView === 'all' || activeSensorView === 'acoustic') && (
        <AcousticClassifierPanel themeMode={themeMode} />
      )}

    </div>
  );
};
