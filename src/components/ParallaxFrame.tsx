import { useEffect, useRef, useState, type ReactNode } from 'react';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

interface ParallaxFrameProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  /** Vertical parallax travel in pixels from center (-range to +range). */
  range?: number;
  children?: ReactNode;
}

/**
 * Contained editorial image frame with smooth lerped vertical parallax on scroll.
 * Stops its rAF loop automatically when settled and respects prefers-reduced-motion.
 */
export function ParallaxFrame({
  src,
  alt,
  className = '',
  imgClassName = '',
  range = 32,
  children,
}: ParallaxFrameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    let rafId: number | null = null;
    let currentOffset = 0;
    let targetOffset = 0;

    const computeTarget = () => {
      const el = containerRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Normalized [-1, 1] relative to viewport center
      const progress = (rect.top + rect.height / 2 - vh / 2) / (vh / 2 + rect.height / 2);
      const clamped = Math.max(-1, Math.min(1, progress));
      return clamped * -range;
    };

    const tick = () => {
      targetOffset = computeTarget();
      currentOffset += (targetOffset - currentOffset) * 0.12;
      if (imgRef.current) {
        imgRef.current.style.transform = `translate3d(0, ${currentOffset.toFixed(2)}px, 0) scale(1.12)`;
      }
      if (Math.abs(targetOffset - currentOffset) > 0.15) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const scheduleTick = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Initial position
    currentOffset = computeTarget();
    if (imgRef.current) {
      imgRef.current.style.transform = `translate3d(0, ${currentOffset.toFixed(2)}px, 0) scale(1.12)`;
    }

    window.addEventListener('scroll', scheduleTick, { passive: true });
    window.addEventListener('resize', scheduleTick, { passive: true });
    return () => {
      window.removeEventListener('scroll', scheduleTick);
      window.removeEventListener('resize', scheduleTick);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [range]);

  return (
    <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        className={`h-full w-full object-cover will-change-transform ${imgClassName}`}
      />
      {children}
    </div>
  );
}

interface RevealBlockProps {
  children: ReactNode;
  className?: string;
}

/**
 * Subtle scroll-reveal wrapper using IntersectionObserver.
 * Falls back immediately to visible when prefers-reduced-motion is enabled.
 */
export function RevealBlock({ children, className = '' }: RevealBlockProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}
