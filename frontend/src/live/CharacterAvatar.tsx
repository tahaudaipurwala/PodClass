import { useEffect, useRef } from "react";

export type AvatarMood = "idle" | "listening" | "thinking" | "speaking";

interface Look {
  skin: string;
  hair: string;
  shirt: string;
  style: "bob" | "short" | "robot" | "bun";
}

/** The four characters are original drawings: no real person, film or game character. */
const LOOKS: Record<string, Look> = {
  mira: { skin: "#e8b58f", hair: "#3b2a24", shirt: "#4c7ad9", style: "bob" },
  arjun: { skin: "#c68a5e", hair: "#1e1a1a", shirt: "#e0703c", style: "short" },
  zed: { skin: "#b9c6d4", hair: "#5d6c7d", shirt: "#3aa38a", style: "robot" },
  "nana-lou": { skin: "#f0c9a6", hair: "#d9d9de", shirt: "#a35a9c", style: "bun" },
};

export function lookFor(id: string): Look {
  return LOOKS[id] ?? LOOKS["mira"]!;
}

/**
 * An animated cartoon face. While `mood` is "speaking" the mouth opens with the loudness of the sound that is playing
 * (`level()` returns 0..1); it does not follow individual speech sounds. It blinks, and nods a little when it listens.
 */
export function CharacterAvatar({ characterId, mood, level }: { characterId: string; mood: AvatarMood; level: () => number }) {
  const look = lookFor(characterId);
  const mouth = useRef<SVGEllipseElement | null>(null);
  const levelRef = useRef(level);
  levelRef.current = level;
  const robot = look.style === "robot";

  useEffect(() => {
    if (mood !== "speaking") {
      mouth.current?.setAttribute("ry", "3");
      return;
    }
    let frame = 0;
    let smooth = 0;
    const tick = () => {
      smooth = smooth * 0.6 + levelRef.current() * 0.4;
      mouth.current?.setAttribute("ry", (3 + smooth * 17).toFixed(1));
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [mood]);

  const eyeY = mood === "thinking" ? 88 : 92;
  return (
    <svg className={`avatar avatar-${mood}`} viewBox="0 0 200 220" role="img" aria-label={`${characterId} is ${mood}`} data-testid="avatar">
      <g className="avatar-body">
        <path d="M30 220 C30 170 70 160 100 160 C130 160 170 170 170 220 Z" fill={look.shirt} />
        <g className="avatar-head">
          {robot && <line x1="100" y1="22" x2="100" y2="40" stroke={look.hair} strokeWidth="5" />}
          {robot && <circle cx="100" cy="18" r="7" fill="#f2c94c" />}
          {look.style === "bun" && <circle cx="100" cy="30" r="20" fill={look.hair} />}
          {robot ? (
            <rect x="46" y="40" width="108" height="112" rx="22" fill={look.skin} />
          ) : (
            <ellipse cx="100" cy="98" rx="54" ry="60" fill={look.skin} />
          )}
          {look.style === "bob" && <path d="M44 100 C40 40 80 30 100 30 C130 30 162 48 156 104 C150 70 130 58 100 58 C70 58 52 72 44 100 Z" fill={look.hair} />}
          {look.style === "short" && <path d="M48 86 C46 40 80 34 100 34 C128 34 156 46 152 86 C140 64 120 60 100 60 C80 60 60 64 48 86 Z" fill={look.hair} />}
          {look.style === "bun" && <path d="M48 92 C48 52 76 42 100 42 C126 42 152 54 152 92 C140 68 120 64 100 64 C80 64 62 68 48 92 Z" fill={look.hair} />}
          <g className="avatar-eyes">
            {robot ? (
              <>
                <rect x="70" y={eyeY - 8} width="20" height="16" rx="5" fill="#16324f" />
                <rect x="110" y={eyeY - 8} width="20" height="16" rx="5" fill="#16324f" />
              </>
            ) : (
              <>
                <ellipse cx="78" cy={eyeY} rx="7" ry="9" fill="#1b1b1f" />
                <ellipse cx="122" cy={eyeY} rx="7" ry="9" fill="#1b1b1f" />
                <circle cx="80" cy={eyeY - 3} r="2.2" fill="#fff" />
                <circle cx="124" cy={eyeY - 3} r="2.2" fill="#fff" />
              </>
            )}
          </g>
          {!robot && (
            <>
              <path d="M66 74 Q78 68 90 74" stroke={look.hair} strokeWidth="4" fill="none" strokeLinecap="round" transform={mood === "thinking" ? "translate(0 -4)" : undefined} />
              <path d="M110 74 Q122 68 134 74" stroke={look.hair} strokeWidth="4" fill="none" strokeLinecap="round" transform={mood === "thinking" ? "translate(0 -4)" : undefined} />
              <ellipse cx="66" cy="118" rx="9" ry="5" fill="#e98a8a" opacity="0.35" />
              <ellipse cx="134" cy="118" rx="9" ry="5" fill="#e98a8a" opacity="0.35" />
            </>
          )}
          <ellipse ref={mouth} data-testid="avatar-mouth" cx="100" cy="128" rx={robot ? 20 : 15} ry="3" fill="#6b1f2a" />
          {mood === "idle" && !robot && <path d="M86 126 Q100 138 114 126" stroke="#6b1f2a" strokeWidth="3" fill="none" strokeLinecap="round" />}
        </g>
      </g>
      {mood === "thinking" && (
        <g className="avatar-dots" fill="#888">
          <circle cx="160" cy="40" r="4" />
          <circle cx="172" cy="28" r="5" />
          <circle cx="188" cy="14" r="6" />
        </g>
      )}
    </svg>
  );
}
