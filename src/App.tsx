import React, { useState, useEffect, useRef } from 'react';
import { ThemeMode } from './types/haads';
import { DetectionTab } from './components/Detection/DetectionTab';
import { tacticalAudio } from './services/soundEffects';
import { MapPin, Shield } from 'lucide-react';

/*  Army Green Palette 
   bg-deep    #030a03  (near-black army dark)
   bg-dark    #071209  (dark background)
   bottle     #14321e  (bottle green)
   olive      #4b5320  (army olive)
   army       #3d6b2e  (army green)
   bright     #6aaa3a  (accent green)
   highlight  #a8d858  (highlight / pulse)
 */

const ARMY = {
  bg:        '#030a03',
  bgDark:    '#071209',
  bottle:    '#14321e',
  olive:     '#4b5320',
  army:      '#3d6b2e',
  bright:    '#6aaa3a',
  highlight: '#a8d858',
  glow:      'rgba(106,170,58,0.35)',
  particle:  'rgba(106,170,58,0.55)',
  line:      'rgba(90,140,48,0.12)',
};

const LIGHT = {
  bg:       '#f0f7ec',
  bgDark:   '#e2f0d9',
  accent:   '#3d6b2e',
  bright:   '#4d8c2a',
  highlight:'#6aaa3a',
};

//  Animated background 
const TacticalBackground: React.FC<{ isLight: boolean }> = ({ isLight }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);

    const nodes = Array.from({ length: 55 }, () => ({
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.38, vy: (Math.random() - 0.5) * 0.38,
      r: Math.random() * 1.8 + 0.7, pulse: Math.random() * Math.PI * 2,
    }));

    let animId: number;
    let frame = 0;
    const draw = () => {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dotCol = isLight ? 'rgba(61,107,46,0.35)' : ARMY.particle;
      const lineCol = isLight ? 'rgba(61,107,46,0.08)' : ARMY.line;

      nodes.forEach((n) => {
        n.x += n.vx; n.y += n.vy; n.pulse += 0.02;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      });

      nodes.forEach((a, i) => {
        nodes.slice(i + 1).forEach((b) => {
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 155) {
            ctx.strokeStyle = lineCol;
            ctx.lineWidth = 0.8 * (1 - d / 155);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        });
      });

      nodes.forEach((n) => {
        const p = Math.sin(n.pulse) * 0.45 + 0.55;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * p, 0, Math.PI * 2);
        ctx.fillStyle = dotCol; ctx.fill();
      });

      // Sweep
      const sweepX = (Math.sin(frame * 0.007) * 0.5 + 0.5) * canvas.width;
      const g = ctx.createLinearGradient(sweepX - 90, 0, sweepX + 90, 0);
      g.addColorStop(0, 'transparent');
      g.addColorStop(0.5, isLight ? 'rgba(61,107,46,0.04)' : 'rgba(106,170,58,0.05)');
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g; ctx.fillRect(sweepX - 90, 0, 180, canvas.height);

      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(animId); window.removeEventListener('resize', resize); };
  }, [isLight]);
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-0" />;
};

//  Logo 
const Logo = () => (
  <svg width="38" height="38" viewBox="0 0 38 38" fill="none">
    <rect width="38" height="38" rx="9" fill="rgba(61,107,46,0.15)" stroke="rgba(106,170,58,0.55)" strokeWidth="1.3" />
    <path d="M19 5 L33 19 L19 33 L5 19 Z" stroke="#6aaa3a" strokeWidth="1.5" fill="none" />
    <path d="M19 12 L26 19 L19 26 L12 19 Z" fill="rgba(74,83,32,0.35)" stroke="#a8d858" strokeWidth="1" />
    <circle cx="19" cy="19" r="4.5" fill="#6aaa3a" fillOpacity="0.9" />
    <circle cx="19" cy="5"  r="2" fill="#a8d858" fillOpacity="0.8" />
    <circle cx="33" cy="19" r="2" fill="#a8d858" fillOpacity="0.8" />
    <circle cx="19" cy="33" r="2" fill="#a8d858" fillOpacity="0.8" />
    <circle cx="5"  cy="19" r="2" fill="#a8d858" fillOpacity="0.8" />
  </svg>
);

export function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    (localStorage.getItem('haads-theme-mode') as ThemeMode) ?? 'dark'
  );
  const [locationLabel, setLocationLabel] = useState('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', themeMode === 'dark');
    localStorage.setItem('haads-theme-mode', themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async ({ coords: { latitude: lat, longitude: lng } }) => {
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1`,
            { headers: { 'Accept-Language': 'en' } }
          );
          const data = await res.json();
          const a = data.address ?? {};
          const city = a.town ?? a.village ?? a.suburb ?? a.city ?? a.county ?? '';
          const district = a.state_district ?? '';
          setLocationLabel([city, district].filter(Boolean).join(', '));
        } catch { /* silent */ }
      },
      () => {},
      { timeout: 10000 }
    );
  }, []);

  const isLight = themeMode === 'light';
  const accent = isLight ? LIGHT.accent : ARMY.bright;
  const accentGlow = isLight ? 'rgba(61,107,46,0.25)' : ARMY.glow;

  return (
    <div
      className="min-h-screen font-sans relative overflow-x-hidden"
      style={{
        background: isLight
          ? `linear-gradient(135deg,${LIGHT.bg} 0%,${LIGHT.bgDark} 60%,#e8f5e0 100%)`
          : `linear-gradient(135deg,${ARMY.bg} 0%,${ARMY.bgDark} 55%,#040e04 100%)`,
      }}
    >
      <TacticalBackground isLight={isLight} />

      {/*  Header  */}
      <header className="relative z-20 sticky top-0">
        <div
          className="border-b backdrop-blur-xl"
          style={{
            background: isLight ? 'rgba(240,247,236,0.82)' : 'rgba(3,10,3,0.88)',
            borderColor: isLight ? 'rgba(61,107,46,0.22)' : 'rgba(90,140,48,0.18)',
            boxShadow: `0 1px 32px ${accentGlow}`,
          }}
        >
          <div className="max-w-6xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4">
            {/* Left */}
            <div className="flex items-center gap-3.5 min-w-0">
              <Logo />
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className="font-black text-lg tracking-wide whitespace-nowrap"
                    style={{ fontFamily: '"Chakra Petch",sans-serif', color: accent }}
                  >
                    AntiDrone.exe
                  </span>
                  <span
                    className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border whitespace-nowrap"
                    style={{ color: ARMY.highlight, borderColor: ARMY.bright, background: 'rgba(106,170,58,0.1)' }}
                  >
                    LIVE
                  </span>

                </div>
                <div
                  className="text-[9px] font-mono tracking-widest whitespace-nowrap"
                  style={{ color: isLight ? '#6b7c3d' : '#4b5320' }}
                >
                  DRONE ▸ BIRD ▸ AI CLASSIFIER
                </div>
              </div>
            </div>

            {/* Right */}
            <div className="flex items-center gap-2.5 shrink-0">
              {locationLabel && (
                <span
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-mono font-bold whitespace-nowrap"
                  style={{ background: 'rgba(106,170,58,0.08)', borderColor: 'rgba(106,170,58,0.3)', color: isLight ? '#3d6b2e' : '#6aaa3a' }}
                >
                  <MapPin className="w-3 h-3 shrink-0" style={{ color: ARMY.bright }} />
                  {locationLabel}
                </span>
              )}
              <div
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-mono font-bold"
                style={{ background: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.3)', color: '#10b981' }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
                AI READY
              </div>
              <button
                onClick={() => { tacticalAudio.playClick(); setThemeMode(m => m === 'light' ? 'dark' : 'light'); }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border transition-all hover:scale-105"
                style={{
                  background: isLight ? 'rgba(240,247,236,0.8)' : 'rgba(61,107,46,0.1)',
                  borderColor: isLight ? 'rgba(61,107,46,0.3)' : 'rgba(106,170,58,0.25)',
                  color: accent,
                }}
              >
                {isLight ? '🌙 Dark' : '☀️ Light'}
              </button>
            </div>
          </div>
        </div>

        {/* Shimmer accent line */}
        <div style={{
          height: '2px',
          background: `linear-gradient(90deg,transparent,${ARMY.army},${ARMY.bright},${ARMY.highlight},${ARMY.bright},${ARMY.army},transparent)`,
          backgroundSize: '200%',
          animation: 'shimmer 3s linear infinite',
        }} />
      </header>

      {/*  Hero Banner  */}
      <div className="relative z-10 max-w-6xl mx-auto px-5 pt-10 pb-6 text-center">
        {/* Pill badge */}
        <div
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-[11px] font-mono font-bold mb-6"
          style={{
            background: isLight ? 'rgba(61,107,46,0.08)' : 'rgba(61,107,46,0.14)',
            borderColor: isLight ? 'rgba(61,107,46,0.3)' : 'rgba(106,170,58,0.3)',
            color: accent,
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style={{ background: ARMY.highlight }} />
          EDGE AI &nbsp;▸&nbsp; YOLOv8 Drone AI (ONNX) + COCO-SSD &nbsp;▸&nbsp; REAL-TIME INFERENCE
        </div>

        {/* Main heading */}
        <div className="mb-3">
          <h1
            className="text-4xl sm:text-5xl font-black tracking-tight leading-tight"
            style={{ fontFamily: '"Chakra Petch",sans-serif', color: isLight ? '#1a3a0e' : '#a8d858' }}
          >
            AntiDrone.exe
          </h1>
          <h2
            className="text-lg sm:text-xl font-bold tracking-[0.3em] mt-1"
            style={{ fontFamily: '"Chakra Petch",sans-serif', color: isLight ? '#3d6b2e' : '#6aaa3a' }}
          >
            YOLOv8 DRONE CLASSIFIER
          </h2>
        </div>

        <p className="text-sm max-w-lg mx-auto leading-relaxed" style={{ color: isLight ? '#4b5320' : '#5a7a3a' }}>
          Real-time aerial threat detection powered by a dedicated YOLOv8 Drone Neural Network
          with tactical target locking, and multi-layer civilian classification.
        </p>

        {/* Tactical divider */}
        <div className="flex items-center gap-3 max-w-sm mx-auto mt-6">
          <div className="flex-1 h-px" style={{ background: `linear-gradient(to right,transparent,${ARMY.army})` }} />
          <Shield className="w-4 h-4" style={{ color: ARMY.bright }} />
          <div className="flex-1 h-px" style={{ background: `linear-gradient(to left,transparent,${ARMY.army})` }} />
        </div>
      </div>

      {/*  Main  */}
      <main className="relative z-10 px-4 pb-16">
        <DetectionTab themeMode={themeMode} />
      </main>

      <footer
        className="relative z-10 text-center py-5 text-[10px] font-mono"
        style={{ color: isLight ? '#6b7c3d' : '#2d4020' }}
      >
        ANTIDRONE.EXE ▸ YOLOv8 AERIAL DRONE DETECTION (ONNX) + MULTI-LAYER CIVILIAN CLASSIFIER
      </footer>

      <style>{`
        @keyframes shimmer { 0%{background-position:-200% center} 100%{background-position:200% center} }
        @keyframes fadeInUp { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
        .fade-in-up { animation: fadeInUp 0.45s ease forwards; }
      `}</style>
    </div>
  );
}
export default App;

