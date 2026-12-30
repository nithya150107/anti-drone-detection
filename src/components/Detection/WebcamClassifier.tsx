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
import { classifyImage, loadModel, applyConfirmation, ClassificationResult, ObjectCategory } from '../../services/classifierService';
import { getYoloError } from '../../services/droneYoloService';
import { getDetectionConfig } from '../../config/detectionConfig';
import { CameraError, DetectionLoop, openCameraStream, stopStream } from '../../services/camera/cameraLoop';
import { TemporalConfirmer } from '../../services/camera/temporalConfirmer';
import { cameraSensorState } from '../../services/camera/cameraSensor';
import { fusionController } from '../../services/fusion/fusionController';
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
  const loopRef = useRef<DetectionLoop<ClassificationResult | null> | null>(null);
  const confirmerRef = useRef<TemporalConfirmer | null>(null);
  const startTokenRef = useRef(0);

  const [status, setStatus] = useState<WebcamStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState<ClassificationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [warning, setWarning] = useState('');

  // Camera device list
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [showCameraSelect, setShowCameraSelect] = useState(false);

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

  /* ── Stop camera + loop (idempotent; safe to call on unmount) ─────────── */
  const stopCamera = useCallback(() => {
    startTokenRef.current += 1; // cancels a start that is still awaiting the model or permission prompt
    loopRef.current?.stop();
    loopRef.current = null;
    confirmerRef.current?.reset();
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus('idle');
    setStatusMsg('');
    setResult(null);
    setWarning('');
    fusionController.setCameraState({ availability: 'unavailable', reason: 'Camera stopped', latest: null, confirmed: false });
  }, []);

  useEffect(() => {
    return () => { stopCamera(); };
  }, [stopCamera]);

  const failCamera = useCallback((message: string) => {
    startTokenRef.current += 1;
    loopRef.current?.stop();
    loopRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus('error');
    setStatusMsg('');
    setErrorMsg(message);
    setResult(null);
    fusionController.setCameraState({ availability: 'error', reason: message, latest: null, confirmed: false });
  }, []);

  /* ── Analyse one frame (called by the single-flight loop) ──────────────── */
  const analyzeFrame = useCallback(async (): Promise<ClassificationResult | null> => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return null; // not ready yet
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return classifyImage(canvas, (msg) => setStatusMsg(msg), { mode: 'frame' });
  }, []);

  /* ── Start webcam + auto-loop ──────────────────────────────────────────── */
  const startCamera = async (deviceId?: string) => {
    tacticalAudio.playClick();
    // Restart-safe: tear down anything still running, then take a fresh start token.
    loopRef.current?.stop();
    loopRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    const token = ++startTokenRef.current;
    setStatus('loading-model');
    setStatusMsg('Initializing detection models...');
    setResult(null);
    setErrorMsg('');
    setWarning('');
    fusionController.setCameraState({ availability: 'initializing', reason: 'Loading drone detector', latest: null, confirmed: false });

    await loadModel((msg) => setStatusMsg(msg)); // never rejects; context-model failures are non-fatal
    if (token !== startTokenRef.current) return;
    const yoloErr = getYoloError();
    if (yoloErr) {
      failCamera(`The drone detector could not be loaded, so the camera is NOT protecting this area: ${yoloErr}`);
      return;
    }

    setStatus('starting-cam');
    setStatusMsg('Connecting to camera...');
    let stream: MediaStream;
    try {
      stream = await openCameraStream(navigator.mediaDevices, (deviceId ?? selectedDeviceId) || undefined, window.isSecureContext);
    } catch (e) {
      if (token !== startTokenRef.current) return;
      failCamera(e instanceof CameraError ? e.message : `Camera could not be started: ${String(e)}`);
      return;
    }
    if (token !== startTokenRef.current) {
      stopStream(stream); // stopped while the permission prompt was open
      return;
    }
    streamRef.current = stream;
    stream.getVideoTracks().forEach((t) =>
      t.addEventListener('ended', () => {
        if (streamRef.current === stream) failCamera('The camera was disconnected or stopped by the system.');
      }),
    );

    try {
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (e) {
      failCamera(`Camera preview could not be started: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    if (token !== startTokenRef.current) return;

    setStatus('live');
    setStatusMsg('');
    const camCfg = getDetectionConfig().camera;
    const confirmer = new TemporalConfirmer(camCfg);
    confirmerRef.current = confirmer;
    fusionController.setCameraState({ availability: 'active', latest: null, confirmed: false, progress: { current: 0, required: camCfg.confirmFrames } });

    const loop = new DetectionLoop<ClassificationResult | null>({
      intervalMs: camCfg.inferenceIntervalMs,
      analyze: analyzeFrame,
      onResult: (frame) => {
        if (!frame) return;
        if (frame.frameStatus === 'unavailable') {
          failCamera(`Drone detector failed: ${frame.error ?? 'unknown error'}`);
          return;
        }
        const best = frame.boundingBoxes?.[0];
        const state = confirmer.update({
          timestamp: frame.timestamp,
          status: frame.frameStatus,
          box: frame.frameStatus === 'positive' && best ? { x: best.x, y: best.y, width: best.width, height: best.height } : null,
          label: best?.label ?? '',
          score: best?.score ?? 0,
        });
        const finalResult = applyConfirmation(frame, state);
        setResult(finalResult);
        setWarning('');
        setStatusMsg('');
        onVerdictChange?.(finalResult);
        fusionController.setCameraState(cameraSensorState(finalResult, state));
      },
      onError: (e, n) => {
        console.warn('[HAADS-CAMERA] frame analysis failed:', e);
        if (n >= camCfg.errorWarnAfter) {
          const msg = `Detection is failing (${n} consecutive errors): ${e instanceof Error ? e.message : String(e)}`;
          setWarning(msg);
          fusionController.setCameraState({ availability: 'error', reason: msg, latest: null, confirmed: false });
        }
      },
    });
    loopRef.current = loop;
    loop.start();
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
  const isCandidate = result?.verdict === 'DRONE CANDIDATE';
  const isUncertain = result?.verdict === 'UNCERTAIN';
  const isUnavailable = result?.verdict === 'DETECTOR UNAVAILABLE';
  const isAmber = isCandidate || isUncertain;
  const accentColor = isDrone ? '#f87171' : isAmber ? '#fbbf24' : '#6aaa3a';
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
            : isAmber && isLive
            ? 'rgba(245,158,11,0.6)'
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
            <div className="absolute top-3 left-3 w-6 h-6 border-t-2 border-l-2 pointer-events-none" style={{ borderColor: accentColor }} />
            <div className="absolute top-3 right-3 w-6 h-6 border-t-2 border-r-2 pointer-events-none" style={{ borderColor: accentColor }} />
            <div className="absolute bottom-14 left-3 w-6 h-6 border-b-2 border-l-2 pointer-events-none" style={{ borderColor: accentColor }} />
            <div className="absolute bottom-14 right-3 w-6 h-6 border-b-2 border-r-2 pointer-events-none" style={{ borderColor: accentColor }} />
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-black/70 px-3 py-1 rounded-full text-[10px] font-mono font-bold pointer-events-none flex items-center gap-1.5" style={{ color: '#a8d858' }}>
              <Scan className="w-3 h-3 animate-pulse" />
              {isClassifying ? 'YOLOv8 SCANNING...' : 'YOLOv8 LIVE SCAN ACTIVE'}
            </div>
          </>
        )}

        {/* Detection boxes: red = confirmed/candidate drone, amber = unconfirmed. Only real model boxes are drawn. */}
        {isLive && (isDrone || isAmber) && result?.boundingBoxes && result.boundingBoxes.length > 0 && (
          <svg
            viewBox={`0 0 ${videoRef.current?.videoWidth || 640} ${videoRef.current?.videoHeight || 360}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            preserveAspectRatio="xMidYMid slice"
          >
            {result.boundingBoxes.map((box, idx) => {
              const corner = Math.min(box.width, box.height) * 0.25;
              const strong = isDrone || isCandidate;
              const stroke = isDrone ? '#ef4444' : strong ? '#f97316' : '#f59e0b';
              const tag = isDrone ? 'LOCK' : isCandidate ? 'CANDIDATE' : 'UNCONFIRMED';
              return (
                <g key={idx}>
                  <rect x={box.x} y={box.y} width={box.width} height={box.height}
                    fill={isDrone ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.10)'} stroke={stroke} strokeOpacity="0.7" strokeWidth="2" />
                  <path
                    d={`M ${box.x} ${box.y + corner} L ${box.x} ${box.y} L ${box.x + corner} ${box.y}
                       M ${box.x + box.width - corner} ${box.y} L ${box.x + box.width} ${box.y} L ${box.x + box.width} ${box.y + corner}
                       M ${box.x} ${box.y + box.height - corner} L ${box.x} ${box.y + box.height} L ${box.x + corner} ${box.y + box.height}
                       M ${box.x + box.width - corner} ${box.y + box.height} L ${box.x + box.width} ${box.y + box.height} L ${box.x + box.width} ${box.y + box.height - corner}`}
                    fill="none" stroke={stroke} strokeWidth="3" />
                  <rect x={box.x} y={Math.max(0, box.y - 22)} width={Math.min(Math.max(box.width, 190), 230)} height="20" fill={stroke} fillOpacity="0.95" rx="3" />
                  <text x={box.x + 6} y={Math.max(14, box.y - 8)} fill="#ffffff" fontSize="11" fontFamily="monospace" fontWeight="bold">
                    {tag}: {box.label.toUpperCase()} {box.confidence.toFixed(1)}%
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Verdict overlay badge */}
        {isLive && result && (
          <div className={`absolute bottom-3 left-3 right-3 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-all duration-500 ${
            isDrone ? 'bg-red-950/90 border-red-500/80'
              : isAmber ? 'bg-amber-950/90 border-amber-500/80'
              : isUnavailable ? 'bg-slate-900/90 border-slate-500/80'
              : 'bg-emerald-950/90 border-emerald-500/80'
          }`}>
            {isAmber ? <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" /> : (CATEGORY_ICON[result.category] ?? <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />)}
            <div className="flex-1 min-w-0">
              <div className={`text-xs font-bold font-mono tracking-wide truncate ${isDrone ? 'text-red-300' : isAmber ? 'text-amber-300' : isUnavailable ? 'text-slate-300' : 'text-emerald-300'}`}>
                {isDrone
                  ? '⚠  DRONE CONFIRMED — camera'
                  : isCandidate
                  ? `⚠  CANDIDATE — confirming ${result.confirmation?.hits ?? 0}/${result.confirmation?.required ?? 0}`
                  : isUncertain
                  ? '?  UNCERTAIN — not a confirmed drone'
                  : isUnavailable
                  ? '!  DRONE DETECTOR UNAVAILABLE'
                  : `✓  NO DRONE DETECTED${result.category !== 'UNKNOWN' ? ` — ${result.category} in view` : ''}`}
              </div>
              <div className="text-[10px] text-slate-400 font-mono truncate">{result.subClass}</div>
            </div>
            {result.confidenceSource !== 'none' && (
              <div className="text-right shrink-0">
                <div className={`text-lg font-black font-mono leading-none ${isDrone ? 'text-red-300' : isAmber ? 'text-amber-300' : 'text-emerald-300'}`}>
                  {result.confidence}%
                </div>
                <div className="text-[8px] font-mono text-slate-500 uppercase">
                  {result.confidenceSource === 'drone-model' ? 'drone model' : 'context model'}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {warning && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 px-3 py-2 text-[11px] font-mono text-amber-300 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span>{warning}</span>
        </div>
      )}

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
