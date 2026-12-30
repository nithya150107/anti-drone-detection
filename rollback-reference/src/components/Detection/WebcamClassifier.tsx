import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
  ChevronDown,
  Scan,
  User,
  Car,
  Bird,
  Crosshair,
} from 'lucide-react';
import { classifyImage, loadModel, ClassificationResult, ObjectCategory } from '../../services/classifierService';
import { ThemeMode } from '../../types/haads';
import { tacticalAudio } from '../../services/soundEffects';

interface WebcamClassifierProps {
  themeMode: ThemeMode;
  onVerdictChange?: (result: ClassificationResult) => void;
}

interface CameraDevice {
  deviceId: string;
  label: string;
}

type WebcamStatus =
  | 'idle'
  | 'loading-model'
  | 'starting-cam'
  | 'live'
  | 'classifying'
  | 'error';

const CATEGORY_ICON: Record<ObjectCategory, React.ReactNode> = {
  DRONE:    <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />,
  BIRD:     <Bird className="w-5 h-5 text-emerald-400 shrink-0" />,
  PERSON:   <User className="w-5 h-5 text-emerald-400 shrink-0" />,
  VEHICLE:  <Car className="w-5 h-5 text-emerald-400 shrink-0" />,
  AIRCRAFT: <Crosshair className="w-5 h-5 text-amber-400 shrink-0" />,
  ANIMAL:   <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />,
  INDOOR:   <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0" />,
  OBJECT:   <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0" />,
  UNKNOWN:  <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0" />,
};

export const WebcamClassifier: React.FC<WebcamClassifierProps> = ({
  themeMode,
  onVerdictChange,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [status, setStatus] = useState<WebcamStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState<ClassificationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Camera device list
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [showCameraSelect, setShowCameraSelect] = useState(false);

  // Auto-classify interval (ms)
  const CLASSIFY_INTERVAL = 2000;

  const isLight = themeMode === 'light';

  /* ── Enumerate cameras ─────────────────────────────────────────────────── */
  const enumerateCameras = useCallback(async () => {
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
      tempStream.getTracks().forEach((t) => t.stop());

      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${i + 1}`,
        }));

      setCameras(videoDevices);

      const builtInKeywords = ['integrated', 'built-in', 'built in', 'hd webcam', 'laptop', 'front', 'usb camera', 'usb2'];
      const mobileKeywords = ['virtual', 'droid', 'android', 'iphone', 'phone', 'poco', 'samsung', 'oneplus', 'oppo', 'vivo', 'realme', 'mi ', 'redmi', 'connect'];

      let bestDevice = videoDevices[0];

      const builtIn = videoDevices.find((d) => {
        const lc = d.label.toLowerCase();
        return builtInKeywords.some((kw) => lc.includes(kw));
      });

      if (builtIn) {
        bestDevice = builtIn;
      } else {
        const notMobile = videoDevices.find((d) => {
          const lc = d.label.toLowerCase();
          return !mobileKeywords.some((kw) => lc.includes(kw));
        });
        if (notMobile) bestDevice = notMobile;
      }

      if (bestDevice) setSelectedDeviceId(bestDevice.deviceId);
    } catch {
      setCameras([]);
      setSelectedDeviceId('');
    }
  }, []);

  useEffect(() => {
    enumerateCameras();
  }, [enumerateCameras]);

  /* ── Stop auto-classify loop ───────────────────────────────────────────── */
  const stopLoop = useCallback(() => {
    if (loopRef.current) {
      clearInterval(loopRef.current);
      loopRef.current = null;
    }
  }, []);

  /* ── Stop webcam stream ────────────────────────────────────────────────── */
  const stopCamera = useCallback(() => {
    stopLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus('idle');
    setStatusMsg('');
    setResult(null);
  }, [stopLoop]);

  useEffect(() => {
    return () => { stopCamera(); };
  }, [stopCamera]);

  /* ── Classify one frame (called by loop) ───────────────────────────────── */
  const classifyFrame = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2) return; // not ready yet

    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    try {
      const classResult = await classifyImage(canvas, (msg) => setStatusMsg(msg));
      setResult(classResult);
      onVerdictChange?.(classResult);
      setStatusMsg('');

      if (classResult.verdict === 'DRONE DETECTED') {
        tacticalAudio.playAlert();
      } else {
        tacticalAudio.playLockSound();
      }
    } catch {
      // Silent — continue loop on next tick
    }
  }, [onVerdictChange]);

  /* ── Start auto-classify loop ──────────────────────────────────────────── */
  const startLoop = useCallback(() => {
    stopLoop();
    // Classify immediately then every interval
    classifyFrame();
    loopRef.current = setInterval(() => {
      classifyFrame();
    }, CLASSIFY_INTERVAL);
  }, [classifyFrame, stopLoop]);

  /* ── Start webcam + auto-loop ──────────────────────────────────────────── */
  const startCamera = async (deviceId?: string) => {
    tacticalAudio.playClick();
    setStatus('loading-model');
    setStatusMsg('Initializing TensorFlow.js runtime...');
    setResult(null);
    setErrorMsg('');

    try {
      await loadModel((msg) => setStatusMsg(msg));
    } catch {
      setStatus('error');
      setErrorMsg('Failed to load AI model. Check your internet connection.');
      return;
    }

    setStatus('starting-cam');
    setStatusMsg('Connecting to camera...');

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    try {
      const id = deviceId ?? selectedDeviceId;
      const videoConstraint: MediaTrackConstraints = {
        width: { ideal: 1280 },
        height: { ideal: 720 },
      };
      if (id) videoConstraint.deviceId = { exact: id };

      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setStatus('live');
      setStatusMsg('');

      // Start continuous classification loop
      setTimeout(() => startLoop(), 500);
    } catch {
      setStatus('error');
      setErrorMsg(
        selectedDeviceId
          ? 'Could not open the selected camera. Try choosing a different one.'
          : 'Camera access denied. Please allow camera permissions and retry.'
      );
    }
  };

  /* ── Switch camera while live ──────────────────────────────────────────── */
  const switchCamera = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    setShowCameraSelect(false);
    if (status === 'live' || status === 'classifying') {
      await startCamera(deviceId);
    }
  };

  /* ── Helpers ───────────────────────────────────────────────────────────── */
  const isDrone = result?.verdict === 'DRONE DETECTED';
  const isLive = status === 'live';
  const isLoading = status === 'loading-model' || status === 'starting-cam';
  const isClassifying = !!statusMsg && isLive;

  const selectedCameraLabel = cameras.find((c) => c.deviceId === selectedDeviceId)?.label ?? 'Default Camera';

  return (
    <div className="space-y-4">

      {/* Camera Selector */}
      {cameras.length > 1 && (
        <div className="relative">
          <button
            onClick={() => setShowCameraSelect((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono font-bold transition-all"
            style={{
              background: isLight ? 'rgba(240,247,236,0.8)' : 'rgba(20,50,30,0.7)',
              borderColor: isLight ? 'rgba(61,107,46,0.35)' : 'rgba(90,140,48,0.35)',
              color: isLight ? '#3d6b2e' : '#6aaa3a',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: '#6aaa3a' }} />
              <span className="truncate">{selectedCameraLabel}</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${showCameraSelect ? 'rotate-180' : ''}`} />
          </button>

          {showCameraSelect && (
            <div className="absolute z-20 top-full mt-1 w-full rounded-xl border shadow-xl overflow-hidden"
              style={{ background: isLight ? '#f0f7ec' : '#0a1a0a', borderColor: isLight ? 'rgba(61,107,46,0.25)' : 'rgba(90,140,48,0.3)' }}>
              {cameras.map((cam) => (
                <button
                  key={cam.deviceId}
                  onClick={() => switchCamera(cam.deviceId)}
                  className="w-full text-left px-4 py-2.5 text-xs font-mono flex items-center gap-2 transition-colors"
                  style={{
                    background: cam.deviceId === selectedDeviceId ? 'rgba(106,170,58,0.12)' : 'transparent',
                    color: cam.deviceId === selectedDeviceId ? (isLight ? '#1a5c0a' : '#a8d858') : (isLight ? '#4b5320' : '#6aaa3a'),
                    fontWeight: cam.deviceId === selectedDeviceId ? 700 : 400,
                  }}
                >
                  <Camera className="w-3 h-3 shrink-0" style={{ color: '#6b7c3d' }} />
                  <span className="truncate">{cam.label}</span>
                  {cam.deviceId === selectedDeviceId && (
                    <span className="ml-auto text-[10px] font-bold shrink-0" style={{ color: '#a8d858' }}>ACTIVE</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Video Preview */}
      <div
        className="relative rounded-2xl overflow-hidden border shadow-lg"
        style={{
          borderColor: isDrone
            ? 'rgba(239,68,68,0.6)'
            : isLive
            ? 'rgba(90,140,48,0.4)'
            : isLight ? 'rgba(61,107,46,0.35)' : 'rgba(90,140,48,0.3)',
          background: isLight ? '#e8f5e0' : '#06100a',
          aspectRatio: '16/9',
          boxShadow: isDrone && isLive ? '0 0 30px rgba(239,68,68,0.25)' : undefined,
          transition: 'border-color 0.4s, box-shadow 0.4s',
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            isLive ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* Idle / loading / error placeholder */}
        {!isLive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {status === 'error' ? (
              <>
                <AlertCircle className="w-10 h-10 text-red-500" />
                <p className="text-xs font-sans text-red-600 font-semibold leading-relaxed">{errorMsg}</p>
                {cameras.length > 1 && (
                  <p className={`text-[10px] font-mono ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                    Try selecting a different camera above
                  </p>
                )}
              </>
            ) : isLoading ? (
              <>
                <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#6aaa3a' }} />
                <p className="text-xs font-mono font-semibold animate-pulse" style={{ color: '#6aaa3a' }}>
                  {statusMsg}
                </p>
              </>
            ) : (
              <>
                <CameraOff className={`w-10 h-10 ${isLight ? 'text-slate-300' : 'text-slate-600'}`} />
                <div>
                  <p className={`text-xs font-sans font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Click <strong>Start Webcam</strong> to begin continuous scanning
                  </p>
                  {cameras.length > 1 && (
                    <p className={`text-[10px] font-mono mt-1 ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                      {cameras.length} cameras found — select yours above
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Scanning pulse overlay (shown while classifying) */}
        {isLive && isClassifying && (
          <div className="absolute top-0 left-0 right-0 h-0.5 overflow-hidden">
            <div
              className="h-full animate-pulse"
              style={{ background: 'linear-gradient(90deg,transparent,#6aaa3a,transparent)', backgroundSize: '200%', animation: 'shimmer 1s linear infinite' }}
            />
          </div>
        )}

        {/* HUD corners */}
        {isLive && (
          <>
            <div className="absolute top-3 left-3 w-6 h-6 border-t-2 border-l-2 pointer-events-none" style={{ borderColor: isDrone ? '#f87171' : '#6aaa3a' }} />
            <div className="absolute top-3 right-3 w-6 h-6 border-t-2 border-r-2 pointer-events-none" style={{ borderColor: isDrone ? '#f87171' : '#6aaa3a' }} />
            <div className="absolute bottom-14 left-3 w-6 h-6 border-b-2 border-l-2 pointer-events-none" style={{ borderColor: isDrone ? '#f87171' : '#6aaa3a' }} />
            <div className="absolute bottom-14 right-3 w-6 h-6 border-b-2 border-r-2 pointer-events-none" style={{ borderColor: isDrone ? '#f87171' : '#6aaa3a' }} />
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-black/70 px-3 py-1 rounded-full text-[10px] font-mono font-bold pointer-events-none flex items-center gap-1.5" style={{ color: '#a8d858' }}>
              <Scan className="w-3 h-3 animate-pulse" />
              {isClassifying ? 'YOLOv8 SCANNING...' : 'YOLOv8 LIVE SCAN ACTIVE'}
            </div>
          </>
        )}

        {/* Live Drone Bounding Box Brackets */}
        {isLive && isDrone && result?.boundingBoxes && result.boundingBoxes.length > 0 && (
          <svg
            viewBox={`0 0 ${videoRef.current?.videoWidth || 640} ${videoRef.current?.videoHeight || 360}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            preserveAspectRatio="xMidYMid slice"
          >
            {result.boundingBoxes.map((box, idx) => {
              const corner = Math.min(box.width, box.height) * 0.25;
              return (
                <g key={idx}>
                  {/* Target box fill */}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill="rgba(239, 68, 68, 0.15)"
                    stroke="rgba(239, 68, 68, 0.6)"
                    strokeWidth="2"
                  />

                  {/* Corner tactical brackets */}
                  <path
                    d={`M ${box.x} ${box.y + corner} L ${box.x} ${box.y} L ${box.x + corner} ${box.y}
                       M ${box.x + box.width - corner} ${box.y} L ${box.x + box.width} ${box.y} L ${box.x + box.width} ${box.y + corner}
                       M ${box.x} ${box.y + box.height - corner} L ${box.x} ${box.y + box.height} L ${box.x + corner} ${box.y + box.height}
                       M ${box.x + box.width - corner} ${box.y + box.height} L ${box.x + box.width} ${box.y + box.height} L ${box.x + box.width} ${box.y + box.height - corner}`}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="3"
                  />

                  {/* Center reticle dot */}
                  <circle
                    cx={box.x + box.width / 2}
                    cy={box.y + box.height / 2}
                    r="4"
                    fill="#ef4444"
                  />

                  {/* Target Label */}
                  <rect
                    x={box.x}
                    y={Math.max(0, box.y - 22)}
                    width={Math.min(box.width, 170)}
                    height="20"
                    fill="rgba(220, 38, 38, 0.95)"
                    rx="3"
                  />
                  <text
                    x={box.x + 6}
                    y={Math.max(14, box.y - 8)}
                    fill="#ffffff"
                    fontSize="11"
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    LOCK: {box.label.toUpperCase()} {box.confidence.toFixed(1)}%
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Verdict overlay badge */}
        {isLive && result && (
          <div className={`absolute bottom-3 left-3 right-3 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-all duration-500 ${
            isDrone ? 'bg-red-950/90 border-red-500/80' : 'bg-emerald-950/90 border-emerald-500/80'
          }`}>
            {CATEGORY_ICON[result.category] ?? <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />}
            <div className="flex-1 min-w-0">
              <div className={`text-xs font-bold font-mono tracking-wide truncate ${isDrone ? 'text-red-300' : 'text-emerald-300'}`}>
                {isDrone ? '⚠  THREAT DETECTED — Drone in airspace!' : `✓  CLEAR — ${result.category} detected, no threat`}
              </div>
              <div className="text-[10px] text-slate-400 font-mono truncate">{result.subClass}</div>
            </div>
            <div className={`text-lg font-black font-mono shrink-0 ${isDrone ? 'text-red-300' : 'text-emerald-300'}`}>
              {result.confidence}%
            </div>
          </div>
        )}
      </div>

      {/* Control Buttons */}
      <div className="flex gap-3">
        {!isLive && !isLoading ? (
          <button
            onClick={() => startCamera()}
            className="flex-1 py-3 px-4 rounded-xl text-white font-bold text-xs font-mono tracking-wider flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
            style={{ background: 'linear-gradient(135deg,#3d6b2e,#6aaa3a)', boxShadow: '0 4px 18px rgba(106,170,58,0.35)' }}
          >
            <Camera className="w-4 h-4" /> START WEBCAM — AUTO SCAN
          </button>
        ) : isLoading ? (
          <button disabled className="flex-1 py-2.5 px-4 rounded-xl bg-slate-400 text-white font-bold text-xs font-mono flex items-center justify-center gap-2 cursor-not-allowed">
            <Loader2 className="w-4 h-4 animate-spin" /> {status === 'loading-model' ? 'LOADING AI MODEL...' : 'CONNECTING CAMERA...'}
          </button>
        ) : (
          <button
            onClick={stopCamera}
            className="flex-1 py-2.5 px-4 rounded-xl border border-red-400/60 bg-red-950/50 text-red-400 hover:bg-red-900/60 font-bold text-xs font-mono tracking-wider flex items-center justify-center gap-2 transition-all"
          >
            <CameraOff className="w-4 h-4" /> STOP SCANNING
          </button>
        )}
      </div>

      {/* Raw AI Labels */}
      {result && result.rawLabels.length > 0 && (
        <div className={`rounded-xl border p-3.5 space-y-1.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-700'}`}>
          <p className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider mb-2">AI Model Predictions:</p>
          {result.rawLabels.slice(0, 5).map((lbl, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className={`text-[10px] font-mono flex-1 truncate ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                {i + 1}. {lbl.className.split(',')[0]}
              </span>
              <div className={`h-1.5 rounded-full ${isDrone ? 'bg-red-500' : 'bg-emerald-500'}`}
                style={{ width: `${Math.max(6, lbl.probability * 1.5)}px` }} />
              <span className={`text-[10px] font-mono font-bold w-12 text-right ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                {lbl.probability.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
