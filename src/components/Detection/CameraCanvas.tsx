import React, { useRef, useEffect } from 'react';
import { TargetTrack } from '../../types/haads';

interface CameraCanvasProps {
  mode: 'optical' | 'thermal';
  zoom: number;
  showBoundingBox: boolean;
  target: TargetTrack | null;
  thermalPalette: 'ironbow' | 'white-hot' | 'black-hot' | 'rainbow';
  isTrackingLocked: boolean;
}

export const CameraCanvas: React.FC<CameraCanvasProps> = ({
  mode,
  zoom,
  showBoundingBox,
  target,
  thermalPalette,
  isTrackingLocked,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let frame = 0;

    const render = () => {
      frame++;
      const width = canvas.width;
      const height = canvas.height;

      // 1. Draw Background terrain (Himalayan snow mountains)
      if (mode === 'optical') {
        // Cold slate blue gradient with snowy peaks
        const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
        skyGrad.addColorStop(0, '#1a2639');
        skyGrad.addColorStop(0.5, '#2e3d52');
        skyGrad.addColorStop(1, '#1e2838');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, width, height);

        // Mountain silhouettes with snow caps
        ctx.fillStyle = '#162030';
        ctx.beginPath();
        ctx.moveTo(0, height * 0.75);
        ctx.lineTo(width * 0.25, height * 0.45);
        ctx.lineTo(width * 0.5, height * 0.65);
        ctx.lineTo(width * 0.75, height * 0.38);
        ctx.lineTo(width, height * 0.7);
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fill();

        // Snow highlights
        ctx.fillStyle = '#dbeafe';
        ctx.beginPath();
        ctx.moveTo(width * 0.25, height * 0.45);
        ctx.lineTo(width * 0.28, height * 0.52);
        ctx.lineTo(width * 0.21, height * 0.54);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(width * 0.75, height * 0.38);
        ctx.lineTo(width * 0.8, height * 0.46);
        ctx.lineTo(width * 0.71, height * 0.48);
        ctx.closePath();
        ctx.fill();

        // Blizzard snow particles
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        for (let i = 0; i < 35; i++) {
          const sx = ((i * 47 + frame * 3.5) % width);
          const sy = ((i * 31 + frame * 1.8) % height);
          ctx.beginPath();
          ctx.arc(sx, sy, (i % 3) + 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // MWIR Thermal Background
        if (thermalPalette === 'ironbow') {
          const thermGrad = ctx.createLinearGradient(0, 0, 0, height);
          thermGrad.addColorStop(0, '#10002b');
          thermGrad.addColorStop(0.6, '#3c096c');
          thermGrad.addColorStop(1, '#240046');
          ctx.fillStyle = thermGrad;
          ctx.fillRect(0, 0, width, height);

          // Mountain ridge in deep violet/amber
          ctx.fillStyle = '#5a189a';
          ctx.beginPath();
          ctx.moveTo(0, height * 0.75);
          ctx.lineTo(width * 0.25, height * 0.45);
          ctx.lineTo(width * 0.5, height * 0.65);
          ctx.lineTo(width * 0.75, height * 0.38);
          ctx.lineTo(width, height * 0.7);
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          ctx.fill();
        } else if (thermalPalette === 'white-hot') {
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, 0, width, height);
          ctx.fillStyle = '#374151';
          ctx.beginPath();
          ctx.moveTo(0, height * 0.75);
          ctx.lineTo(width * 0.25, height * 0.45);
          ctx.lineTo(width * 0.5, height * 0.65);
          ctx.lineTo(width * 0.75, height * 0.38);
          ctx.lineTo(width, height * 0.7);
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          ctx.fill();
        } else {
          // Black-hot
          ctx.fillStyle = '#f3f4f6';
          ctx.fillRect(0, 0, width, height);
          ctx.fillStyle = '#9ca3af';
          ctx.beginPath();
          ctx.moveTo(0, height * 0.75);
          ctx.lineTo(width * 0.25, height * 0.45);
          ctx.lineTo(width * 0.5, height * 0.65);
          ctx.lineTo(width * 0.75, height * 0.38);
          ctx.lineTo(width, height * 0.7);
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 2. Animated Target Object
      // Target position drifts slightly in cold wind
      const oscX = Math.sin(frame * 0.03) * 16;
      const oscY = Math.cos(frame * 0.025) * 12;
      const tgtCenterX = width * 0.5 + oscX;
      const tgtCenterY = height * 0.42 + oscY;
      const baseScale = Math.min(width, height) / 360 * (1 + (zoom - 1) * 0.35);

      ctx.save();
      ctx.translate(tgtCenterX, tgtCenterY);

      if (target?.verdict === 'DRONE DETECTED') {
        // Draw Drone silhouette
        const droneColor = mode === 'optical' ? '#0f172a' : (thermalPalette === 'white-hot' ? '#ffffff' : '#ff4d00');
        const rotorGlow = mode === 'optical' ? 'rgba(56, 189, 248, 0.4)' : '#ffea00';

        // Motor arms
        ctx.strokeStyle = droneColor;
        ctx.lineWidth = 4 * baseScale;
        ctx.beginPath();
        ctx.moveTo(-35 * baseScale, -25 * baseScale);
        ctx.lineTo(35 * baseScale, 25 * baseScale);
        ctx.moveTo(-35 * baseScale, 25 * baseScale);
        ctx.lineTo(35 * baseScale, -25 * baseScale);
        ctx.stroke();

        // Central body / battery pack (Thermal hotspot!)
        ctx.fillStyle = mode === 'optical' ? '#1e293b' : '#ffffff';
        ctx.fillRect(-15 * baseScale, -12 * baseScale, 30 * baseScale, 24 * baseScale);

        // Rotors spinning
        const rotorSpin = (frame * 0.4) % Math.PI;
        const motorPositions = [
          [-35, -25],
          [35, -25],
          [-35, 25],
          [35, 25],
        ];

        motorPositions.forEach(([mx, my]) => {
          ctx.fillStyle = rotorGlow;
          ctx.beginPath();
          ctx.ellipse(
            mx * baseScale,
            my * baseScale,
            18 * baseScale,
            4 * baseScale,
            rotorSpin,
            0,
            Math.PI * 2
          );
          ctx.fill();
        });

        // Small gimbal optical sensor payload under drone
        ctx.fillStyle = mode === 'optical' ? '#0284c7' : '#ffea00';
        ctx.beginPath();
        ctx.arc(0, 10 * baseScale, 6 * baseScale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Draw Bird / Himalayan Eagle silhouette
        const eagleColor = mode === 'optical' ? '#332014' : (thermalPalette === 'white-hot' ? '#ffffff' : '#f59e0b');
        const wingFlap = Math.sin(frame * 0.12) * 15 * baseScale;

        ctx.fillStyle = eagleColor;
        ctx.beginPath();
        // Body
        ctx.ellipse(0, 0, 12 * baseScale, 26 * baseScale, Math.PI / 4, 0, Math.PI * 2);
        ctx.fill();

        // Wings
        ctx.beginPath();
        ctx.moveTo(-45 * baseScale, -wingFlap);
        ctx.quadraticCurveTo(-15 * baseScale, -5 * baseScale, 0, 0);
        ctx.quadraticCurveTo(15 * baseScale, -5 * baseScale, 45 * baseScale, -wingFlap);
        ctx.lineTo(35 * baseScale, 8 * baseScale);
        ctx.lineTo(0, 10 * baseScale);
        ctx.lineTo(-35 * baseScale, 8 * baseScale);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();

      // 3. Dynamic Bounding Box Overlay
      if (showBoundingBox && target) {
        const boxWidth = 140 * baseScale;
        const boxHeight = 110 * baseScale;
        const bx = tgtCenterX - boxWidth / 2;
        const by = tgtCenterY - boxHeight / 2;

        const isThreat = target.verdict === 'DRONE DETECTED';
        const boxColor = isThreat ? '#ef4444' : '#10b981';

        ctx.strokeStyle = boxColor;
        ctx.lineWidth = 2;

        // Tactical corner brackets
        const cornerLen = 16;
        // Top-left
        ctx.beginPath();
        ctx.moveTo(bx, by + cornerLen);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + cornerLen, by);
        ctx.stroke();

        // Top-right
        ctx.beginPath();
        ctx.moveTo(bx + boxWidth - cornerLen, by);
        ctx.lineTo(bx + boxWidth, by);
        ctx.lineTo(bx + boxWidth, by + cornerLen);
        ctx.stroke();

        // Bottom-left
        ctx.beginPath();
        ctx.moveTo(bx, by + boxHeight - cornerLen);
        ctx.lineTo(bx, by + boxHeight);
        ctx.lineTo(bx + cornerLen, by + boxHeight);
        ctx.stroke();

        // Bottom-right
        ctx.beginPath();
        ctx.moveTo(bx + boxWidth - cornerLen, by + boxHeight);
        ctx.lineTo(bx + boxWidth, by + boxHeight);
        ctx.lineTo(bx + boxWidth, by + boxHeight - cornerLen);
        ctx.stroke();

        // Center lead reticle
        ctx.beginPath();
        ctx.arc(tgtCenterX, tgtCenterY, 5, 0, Math.PI * 2);
        ctx.fillStyle = boxColor;
        ctx.fill();

        // Bounding Box Telemetry Banner
        ctx.fillStyle = isThreat ? 'rgba(239, 68, 68, 0.9)' : 'rgba(16, 185, 129, 0.9)';
        ctx.fillRect(bx, by - 24, boxWidth, 22);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(
          `${target.id} • ${target.verdict === 'DRONE DETECTED' ? 'DRONE' : 'BIO'} ${target.confidencePercent.toFixed(1)}%`,
          bx + 6,
          by - 9
        );

        // Sub-box metadata
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(bx, by + boxHeight + 4, boxWidth, 38);
        ctx.strokeStyle = boxColor;
        ctx.strokeRect(bx, by + boxHeight + 4, boxWidth, 38);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '9px monospace';
        ctx.fillText(`DIST: ${target.distanceM}m | VEL: ${target.velocityKmh}km/h`, bx + 6, by + boxHeight + 17);
        ctx.fillText(`ELEV: +${target.elevationDeg}° | AZIM: ${target.azimuthDeg}°`, bx + 6, by + boxHeight + 31);
      }

      // 4. Military HUD Crosshair & Reticle
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 1;

      // Center crosshair with center ring
      const cx = width / 2;
      const cy = height / 2;

      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 76, 0, Math.PI * 2);
      ctx.setLineDash([3, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Mil-dot tick lines
      ctx.beginPath();
      // Left
      ctx.moveTo(cx - 120, cy);
      ctx.lineTo(cx - 45, cy);
      // Right
      ctx.moveTo(cx + 45, cy);
      ctx.lineTo(cx + 120, cy);
      // Top
      ctx.moveTo(cx, cy - 90);
      ctx.lineTo(cx, cy - 45);
      // Bottom
      ctx.moveTo(cx, cy + 45);
      ctx.lineTo(cx, cy + 90);
      ctx.stroke();

      // Mil dots on axes
      [-80, -60, 60, 80].forEach((offset) => {
        ctx.beginPath();
        ctx.arc(cx + offset, cy, 2, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy + offset, 2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Gimbal Lock status
      if (isTrackingLocked) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 54, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('EO/IR AUTO-TRACK LOCK', cx - 55, cy - 60);
      }

      // Corner technical OSD readouts
      ctx.fillStyle = mode === 'optical' ? '#38bdf8' : '#fbbf24';
      ctx.font = '10px monospace';
      ctx.fillText(`CAM: ${mode.toUpperCase()} [${mode === 'optical' ? 'HD-ZOOM' : thermalPalette.toUpperCase()}]`, 12, 22);
      ctx.fillText(`ZOOM: ${zoom.toFixed(1)}X`, 12, 36);
      ctx.fillText(`FPS: 60.0 | LATENCY: 9.4ms`, 12, 50);

      ctx.fillText(`GIMBAL: AZ 054.2° | EL +14.2°`, width - 180, 22);
      ctx.fillText(`IRIG-B SYNC: ACTIVE`, width - 180, 36);
      ctx.fillText(`NPU EDGE: FP16 TENSOR`, width - 180, 50);

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [mode, zoom, showBoundingBox, target, thermalPalette, isTrackingLocked]);

  return (
    <canvas
      ref={canvasRef}
      width={720}
      height={460}
      className="w-full h-full object-cover block rounded select-none cursor-crosshair-tactical"
    />
  );
};
