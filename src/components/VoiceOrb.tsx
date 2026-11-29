import { useEffect, useRef, type RefObject } from 'react';

export type VoiceOrbState = 'listening' | 'thinking' | 'speaking' | 'idle';

interface VoiceOrbProps {
  state: VoiceOrbState;
  clientName: string;
  /** Mutable ref holding normalized [0..1] RMS amplitude from AnalyserNode. */
  amplitudeRef?: RefObject<number>;
  /** Optional static/fallback amplitude [0..1] when amplitudeRef is not supplied. */
  amplitude?: number;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

/**
 * Audio-first layered voice visualisation for In The Room.
 * Uses direct DOM transforms in a single requestAnimationFrame loop so live
 * Web Audio RMS amplitude animates smoothly without React re-renders.
 */
export function VoiceOrb({
  state,
  clientName,
  amplitudeRef,
  amplitude = 0,
}: VoiceOrbProps) {
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const midRingRef = useRef<HTMLDivElement | null>(null);
  const coreRef = useRef<HTMLDivElement | null>(null);
  const textureRingRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    let rafId: number | null = null;
    let smoothedAmp = 0;
    const startTime = performance.now();

    const applyIdle = () => {
      if (coreRef.current) {
        coreRef.current.style.transform = 'scale(0.96)';
        coreRef.current.style.opacity = '0.52';
      }
      if (midRingRef.current) {
        midRingRef.current.style.transform = 'scale(1)';
        midRingRef.current.style.opacity = '0.16';
      }
      if (outerRingRef.current) {
        outerRingRef.current.style.transform = 'scale(1)';
        outerRingRef.current.style.opacity = '0.08';
      }
      if (textureRingRef.current) {
        textureRingRef.current.style.opacity = '0';
        textureRingRef.current.style.transform = 'scale(1)';
      }
    };

    if (state === 'idle' || reduced) {
      applyIdle();
      if (reduced && state !== 'idle' && coreRef.current) {
        coreRef.current.style.transform = 'scale(1)';
        coreRef.current.style.opacity = '1';
      }
      return;
    }

    const tick = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      const rawAmp = Math.max(0, Math.min(1, amplitudeRef?.current ?? amplitude));

      // Fast attack, smooth organic decay
      const rate = rawAmp > smoothedAmp ? 0.34 : 0.14;
      smoothedAmp += (rawAmp - smoothedAmp) * rate;
      if (smoothedAmp < 0.003) smoothedAmp = 0;

      if (state === 'listening') {
        // Calm, slow breathing (~4.8s cycle)
        const breath = Math.sin((elapsedSec * Math.PI * 2) / 4.8);
        const coreScale = 1 + breath * 0.025;
        const midScale = 1.03 + breath * 0.04;
        const outerScale = 1.06 + Math.sin((elapsedSec * Math.PI * 2) / 4.8 - 0.5) * 0.045;

        if (coreRef.current) {
          coreRef.current.style.transform = `scale(${coreScale.toFixed(4)})`;
          coreRef.current.style.opacity = '0.95';
        }
        if (midRingRef.current) {
          midRingRef.current.style.transform = `scale(${midScale.toFixed(4)})`;
          midRingRef.current.style.opacity = (0.24 + breath * 0.04).toFixed(3);
        }
        if (outerRingRef.current) {
          outerRingRef.current.style.transform = `scale(${outerScale.toFixed(4)})`;
          outerRingRef.current.style.opacity = (0.12 + breath * 0.03).toFixed(3);
        }
        if (textureRingRef.current) {
          textureRingRef.current.style.opacity = '0.12';
          textureRingRef.current.style.transform = `scale(${(1 + breath * 0.02).toFixed(4)})`;
        }
      } else if (state === 'thinking') {
        // Restrained, slightly deeper expansion/contraction with gentle layer offset
        const waveA = Math.sin((elapsedSec * Math.PI * 2) / 2.8);
        const waveB = Math.sin((elapsedSec * Math.PI * 2) / 2.8 + 1.1);
        const coreScale = 0.99 + waveA * 0.045;
        const midScale = 1.05 + waveB * 0.06;
        const outerScale = 1.1 + waveA * 0.055;

        if (coreRef.current) {
          coreRef.current.style.transform = `scale(${coreScale.toFixed(4)})`;
          coreRef.current.style.opacity = (0.86 + waveA * 0.08).toFixed(3);
        }
        if (midRingRef.current) {
          midRingRef.current.style.transform = `scale(${midScale.toFixed(4)}) rotate(${(elapsedSec * 14).toFixed(1)}deg)`;
          midRingRef.current.style.opacity = (0.3 + waveB * 0.06).toFixed(3);
        }
        if (outerRingRef.current) {
          outerRingRef.current.style.transform = `scale(${outerScale.toFixed(4)})`;
          outerRingRef.current.style.opacity = (0.15 + waveA * 0.04).toFixed(3);
        }
        if (textureRingRef.current) {
          textureRingRef.current.style.opacity = (0.22 + waveB * 0.08).toFixed(3);
          textureRingRef.current.style.transform = `scale(${(1.02 + waveA * 0.03).toFixed(4)}) rotate(${(-elapsedSec * 18).toFixed(1)}deg)`;
        }
      } else if (state === 'speaking') {
        // Driven directly by measured RMS audio amplitude; settles cleanly on pauses
        const coreScale = 1 + smoothedAmp * 0.14;
        const midScale = 1.04 + smoothedAmp * 0.26;
        const outerScale = 1.08 + smoothedAmp * 0.38;

        if (coreRef.current) {
          coreRef.current.style.transform = `scale(${coreScale.toFixed(4)})`;
          coreRef.current.style.opacity = (0.92 + smoothedAmp * 0.08).toFixed(3);
        }
        if (midRingRef.current) {
          midRingRef.current.style.transform = `scale(${midScale.toFixed(4)})`;
          midRingRef.current.style.opacity = (0.24 + smoothedAmp * 0.34).toFixed(3);
        }
        if (outerRingRef.current) {
          outerRingRef.current.style.transform = `scale(${outerScale.toFixed(4)})`;
          outerRingRef.current.style.opacity = (0.1 + smoothedAmp * 0.24).toFixed(3);
        }
        if (textureRingRef.current) {
          textureRingRef.current.style.opacity = (0.14 + smoothedAmp * 0.55).toFixed(3);
          textureRingRef.current.style.transform = `scale(${(1 + smoothedAmp * 0.18).toFixed(4)})`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [state, amplitudeRef, amplitude]);

  const isIdle = state === 'idle';

  return (
    <div
      className="relative flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64"
      role="img"
      aria-label={`${clientName} voice presence: ${state}`}
    >
      {/* Outermost translucent amber-terracotta aura */}
      <div
        ref={outerRingRef}
        className="pointer-events-none absolute h-48 w-48 rounded-full will-change-transform sm:h-56 sm:w-56"
        style={{
          background: isIdle
            ? 'radial-gradient(circle, rgba(87,66,60,0.28) 0%, rgba(87,66,60,0) 72%)'
            : 'radial-gradient(circle, rgba(217,119,66,0.34) 0%, rgba(184,74,39,0.12) 48%, rgba(20,19,17,0) 74%)',
        }}
      />

      {/* Mid translucent terracotta layer */}
      <div
        ref={midRingRef}
        className="pointer-events-none absolute h-36 w-36 rounded-full will-change-transform sm:h-40 sm:w-40"
        style={{
          background: isIdle
            ? 'radial-gradient(circle, rgba(87,66,60,0.35) 0%, rgba(87,66,60,0) 75%)'
            : 'radial-gradient(circle at 38% 35%, rgba(255,181,159,0.38) 0%, rgba(184,74,39,0.28) 55%, rgba(151,51,17,0) 78%)',
          border: isIdle
            ? '1px solid rgba(166,139,131,0.18)'
            : '1px solid rgba(255,181,159,0.22)',
        }}
      />

      {/* Subtle acoustic texture ring */}
      <svg
        viewBox="0 0 200 200"
        className="pointer-events-none absolute h-52 w-52 sm:h-60 sm:w-60"
        aria-hidden="true"
      >
        <circle
          ref={textureRingRef}
          cx="100"
          cy="100"
          r="76"
          fill="none"
          stroke={isIdle ? '#57423C' : '#FFB59F'}
          strokeWidth="1"
          strokeDasharray="3 7"
          style={{ transformOrigin: '100px 100px' }}
        />
      </svg>

      {/* Core warm terracotta-amber orb */}
      <div
        ref={coreRef}
        className="relative h-24 w-24 rounded-full shadow-[0_12px_40px_rgba(151,51,17,0.28)] will-change-transform sm:h-28 sm:w-28"
        style={{
          background: isIdle
            ? 'radial-gradient(circle at 35% 32%, #473935 0%, #2C2522 65%, #1C1B19 100%)'
            : 'radial-gradient(circle at 34% 30%, #F2A87E 0%, #C85A32 42%, #8F2F10 78%, #4A190A 100%)',
          boxShadow: isIdle
            ? 'inset 0 1px 12px rgba(255,255,255,0.06)'
            : 'inset 0 2px 18px rgba(255,224,205,0.28), 0 10px 36px rgba(184,74,39,0.25)',
        }}
      />
    </div>
  );
}
