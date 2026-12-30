import React, { useRef, useEffect } from 'react';
import { TargetTrack, ThemeMode } from '../../types/haads';

interface RadarCanvasProps {
  targets: TargetTrack[];
  selectedTargetId: string | null;
  onSelectTarget: (target: TargetTrack) => void;
  themeMode?: ThemeMode;
}

export const RadarCanvas: React.FC<RadarCanvasProps> = ({
  targets,
  selectedTargetId,
  onSelectTarget,
  themeMode = 'light',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isLight = themeMode === 'light';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let sweepAngle = 0;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(centerX, centerY) - 25;

      // Clear with light or dark tactical background
      ctx.fillStyle = isLight ? '#f8fafc' : '#0a0f1d';
      ctx.fillRect(0, 0, width, height);

      // 1. Concentric Range Rings
      const rings = [
        { r: radius * 0.33, label: '1 km (KILLZONE)' },
        { r: radius * 0.66, label: '2 km' },
        { r: radius * 1.0, label: '3 km (ENGAGEMENT PERIMETER)' },
      ];

      rings.forEach((ring, idx) => {
        ctx.beginPath();
        ctx.arc(centerX, centerY, ring.r, 0, Math.PI * 2);
        if (idx === 2) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
        } else if (idx === 0) {
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 4]);
        } else {
          ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.35)' : 'rgba(56, 189, 248, 0.25)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Ring distance label
        ctx.fillStyle = idx === 2 ? '#dc2626' : idx === 0 ? '#d97706' : isLight ? '#0284c7' : '#38bdf8';
        ctx.font = '9px monospace';
        ctx.fillText(ring.label, centerX + 5, centerY - ring.r + 12);
      });

      // 2. Crosshair Azimuth Grid Lines
      ctx.strokeStyle = isLight ? 'rgba(100, 116, 139, 0.25)' : 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 1;
      // N-S
      ctx.beginPath();
      ctx.moveTo(centerX, centerY - radius);
      ctx.lineTo(centerX, centerY + radius);
      // E-W
      ctx.moveTo(centerX - radius, centerY);
      ctx.lineTo(centerX + radius, centerY);
      // Diagonals
      const diag = radius * 0.707;
      ctx.moveTo(centerX - diag, centerY - diag);
      ctx.lineTo(centerX + diag, centerY + diag);
      ctx.moveTo(centerX - diag, centerY + diag);
      ctx.lineTo(centerX + diag, centerY - diag);
      ctx.stroke();

      // Cardinal direction letters
      ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('000° N', centerX, centerY - radius - 8);
      ctx.fillText('180° S', centerX, centerY + radius + 18);
      ctx.fillText('090° E', centerX + radius + 22, centerY + 4);
      ctx.fillText('270° W', centerX - radius - 22, centerY + 4);

      // 3. Rotating Sweep Beam with phosphor fade
      sweepAngle = (sweepAngle + 0.02) % (Math.PI * 2);

      const sweepGradient = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        radius
      );
      sweepGradient.addColorStop(0, isLight ? 'rgba(2, 132, 199, 0.25)' : 'rgba(56, 189, 248, 0.35)');
      sweepGradient.addColorStop(1, 'transparent');

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, sweepAngle - 0.35, sweepAngle);
      ctx.closePath();
      ctx.fillStyle = sweepGradient;
      ctx.fill();

      // Leading beam line
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(sweepAngle) * radius,
        centerY + Math.sin(sweepAngle) * radius
      );
      ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // 4. Center Ownship Radar Mast
      ctx.beginPath();
      ctx.arc(centerX, centerY, 5, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 5. Draw Targets with kinematics & history trails
      targets.forEach((tgt) => {
        if (tgt.status === 'NEUTRALIZED' || tgt.status === 'DISMISSED') return;

        const tx = centerX + tgt.radarX * radius;
        const ty = centerY + tgt.radarY * radius;
        const isSelected = tgt.id === selectedTargetId;
        const isThreat = tgt.verdict === 'DRONE DETECTED';

        // Historical track breadcrumbs
        if (tgt.history && tgt.history.length > 1) {
          ctx.beginPath();
          tgt.history.forEach((h, hIdx) => {
            const hx = centerX + h.x * radius;
            const hy = centerY + h.y * radius;
            if (hIdx === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          });
          ctx.strokeStyle = isThreat
            ? (isLight ? 'rgba(220, 38, 38, 0.4)' : 'rgba(239, 68, 68, 0.4)')
            : (isLight ? 'rgba(5, 150, 105, 0.4)' : 'rgba(16, 185, 129, 0.4)');
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(tx, ty);

        // Heading velocity vector line
        const headingRad = (tgt.azimuthDeg * Math.PI) / 180;
        const vLen = Math.min(28, (tgt.velocityKmh / 60) * 18);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.sin(headingRad) * vLen, -Math.cos(headingRad) * vLen);
        ctx.strokeStyle = isThreat ? '#ef4444' : '#10b981';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Target Symbol
        if (isThreat) {
          // Hostile Triangle
          ctx.beginPath();
          ctx.moveTo(0, -9);
          ctx.lineTo(8, 7);
          ctx.lineTo(-8, 7);
          ctx.closePath();
          ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.fill();
          ctx.strokeStyle = isLight ? '#991b1b' : '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Threat ping pulse
          if (tgt.threatLevel === 'CRITICAL') {
            ctx.beginPath();
            ctx.arc(0, 0, 14, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          // Bio / Non-Threat Diamond
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(7, 0);
          ctx.lineTo(0, 7);
          ctx.lineTo(-7, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
          ctx.fill();
          ctx.strokeStyle = isLight ? '#065f46' : '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // Target Selection Ring
        if (isSelected) {
          ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
          ctx.lineWidth = 2;
          ctx.strokeRect(-16, -16, 32, 32);

          // Corner bracket accents
          ctx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
          ctx.fillRect(-18, -18, 4, 4);
          ctx.fillRect(14, -18, 4, 4);
          ctx.fillRect(-18, 14, 4, 4);
          ctx.fillRect(14, 14, 4, 4);
        }

        ctx.restore();

        // Target Tag Text
        ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(tgt.id, tx + 12, ty - 4);

        ctx.fillStyle = isLight
          ? isThreat
            ? '#b91c1c'
            : '#15803d'
          : isThreat
          ? '#fca5a5'
          : '#86efac';
        ctx.font = '8px monospace';
        ctx.fillText(`${tgt.distanceM}m | ${tgt.velocityKmh}km/h`, tx + 12, ty + 7);
      });

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [targets, selectedTargetId, isLight]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(centerX, centerY) - 25;

    // Check hit on targets
    targets.forEach((tgt) => {
      const tx = (centerX + tgt.radarX * radius) * (rect.width / width);
      const ty = (centerY + tgt.radarY * radius) * (rect.height / height);
      const dist = Math.hypot(x - tx, y - ty);
      if (dist < 24) {
        onSelectTarget(tgt);
      }
    });
  };

  return (
    <canvas
      ref={canvasRef}
      width={560}
      height={560}
      onClick={handleCanvasClick}
      className={`w-full h-full max-w-[560px] aspect-square object-contain mx-auto block rounded-xl cursor-crosshair border transition-colors shadow-2xl ${
        isLight ? 'border-slate-300 bg-slate-50' : 'border-slate-800 bg-[#0a0f1d]'
      }`}
    />
  );
};
