import { useEffect, useState } from 'react';

interface ClientFaceProps {
  clientId: string;
  clientName: string;
  isSpeaking: boolean;
  isListening: boolean;
  volumeLevel?: number;
}

export function ClientFace({
  clientId,
  clientName,
  isSpeaking,
  isListening,
  volumeLevel = 0,
}: ClientFaceProps) {
  const [mouthPhase, setMouthPhase] = useState(0);

  useEffect(() => {
    if (!isSpeaking) {
      setMouthPhase(0);
      return;
    }
    const interval = window.setInterval(() => {
      setMouthPhase((p) => (p + 1) % 4);
    }, 130);
    return () => window.clearInterval(interval);
  }, [isSpeaking]);

  const mouthOpen = isSpeaking
    ? Math.min(10, Math.max(3, [4, 8, 5, 9][mouthPhase] + Math.round(volumeLevel * 4)))
    : 0;

  const hairColor = clientId === 'aanya' ? '#24201E' : '#1E1A18';
  const skinTone = clientId === 'aanya' ? '#DFB99B' : '#E5C3A8';
  const shirtColor = clientId === 'aanya' ? '#6F3B2B' : '#57423C';

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative flex h-40 w-40 items-center justify-center rounded-full border-2 transition-colors duration-300 ${
          isSpeaking
            ? 'border-[#FFB59F] bg-[#211F1D]'
            : isListening
              ? 'border-[#B84A27]/70 bg-[#1C1B19]'
              : 'border-[#57423C] bg-[#141311]'
        }`}
      >
        <svg
          viewBox="0 0 120 120"
          className="h-36 w-36"
          role="img"
          aria-label={`${clientName} portrait${isSpeaking ? ' (speaking)' : ''}`}
        >
          {/* Back Hair */}
          {clientId === 'meghna' ? (
            <path
              d="M28 52 C26 24, 94 24, 92 52 L95 92 C82 96, 38 96, 25 92 Z"
              fill={hairColor}
            />
          ) : (
            <path
              d="M30 48 C30 22, 90 22, 90 48 L90 72 C80 76, 40 76, 30 72 Z"
              fill={hairColor}
            />
          )}

          {/* Shoulders / Top */}
          <path d="M22 118 C24 94, 96 94, 98 118 Z" fill={shirtColor} />

          {/* Neck */}
          <rect x="52" y="78" width="16" height="18" rx="6" fill={skinTone} />

          {/* Face */}
          <ellipse cx="60" cy="56" rx="23" ry="27" fill={skinTone} />

          {/* Hair Bangs / Part */}
          <path
            d="M36 48 C38 26, 82 26, 84 48 C76 36, 46 36, 36 48 Z"
            fill={hairColor}
          />

          {/* Eyebrows */}
          <path
            d="M44 45 Q49 43 54 45"
            stroke="#2D2826"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M66 45 Q71 43 76 45"
            stroke="#2D2826"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />

          {/* Eyes */}
          <circle cx="49" cy="52" r="2.2" fill="#1C1B19" />
          <circle cx="71" cy="52" r="2.2" fill="#1C1B19" />

          {/* Subtle Nose */}
          <path
            d="M60 53 L58.5 61 L61.5 61.5"
            stroke="#B68B6E"
            strokeWidth="1.3"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Mouth */}
          {isSpeaking ? (
            <ellipse
              cx="60"
              cy="69"
              rx="6.2"
              ry={mouthOpen / 2}
              fill="#7D372A"
              className="transition-all duration-75"
            />
          ) : (
            <path
              d="M53 69 Q60 72 67 69"
              stroke="#7D372A"
              strokeWidth="1.8"
              fill="none"
              strokeLinecap="round"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
