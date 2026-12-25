import { useEffect, useId, useRef } from "react";

export type AvatarMood = "idle" | "listening" | "thinking" | "speaking";

interface Look {
  skin: string;
  skinShade: string;
  hair: string;
  hairLight: string;
  shirt: string;
  shirtShade: string;
  style: "bob" | "short" | "robot" | "bun";
  glasses?: boolean;
  headphones?: boolean;
  stubble?: boolean;
}

/** The four characters are original drawings: no real person, film or game character. */
const LOOKS: Record<string, Look> = {
  mira: { skin: "#f1c6a2", skinShade: "#dba37c", hair: "#3a2620", hairLight: "#6a4538", shirt: "#e8645a", shirtShade: "#c4443f", style: "bob", glasses: true },
  arjun: { skin: "#d09a6c", skinShade: "#b27a50", hair: "#17120f", hairLight: "#3d3029", shirt: "#f0a23c", shirtShade: "#cf7f1c", style: "short", headphones: true, stubble: true },
  zed: { skin: "#dfe6ee", skinShade: "#b6c2d0", hair: "#4a5666", hairLight: "#8493a6", shirt: "#2fb59a", shirtShade: "#1f8d78", style: "robot" },
  "nana-lou": { skin: "#f4d3b4", skinShade: "#dcb08c", hair: "#e4e4ea", hairLight: "#ffffff", shirt: "#c46a9b", shirtShade: "#9d4a78", style: "bun", glasses: true },
};

export function lookFor(id: string): Look {
  return LOOKS[id] ?? LOOKS["mira"]!;
}

/**
 * An animated illustrated face. While `mood` is "speaking" the mouth opens with the loudness of the sound that is playing
 * (`level()` returns 0..1); it does not follow individual speech sounds. It blinks, breathes, and nods a little when it listens.
 */
export function CharacterAvatar({ characterId, mood, level }: { characterId: string; mood: AvatarMood; level: () => number }) {
  const look = lookFor(characterId);
  const uid = useId().replace(/:/g, "");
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

  // robot eye glow by state: cyan/emerald while listening, amber while thinking, warm while speaking
  const glowA = mood === "thinking" ? "#ffe29a" : mood === "speaking" ? "#ffd2a8" : "#7ff5de";
  const glowB = mood === "thinking" ? "#c98412" : mood === "speaking" ? "#d9582b" : "#14806c";
  const eyeY = mood === "thinking" ? 90 : 94;
  const browLift = mood === "thinking" ? -5 : mood === "listening" ? -2 : 0;
  return (
    <svg className={`avatar avatar-${mood}`} viewBox="0 0 200 230" role="img" aria-label={`${characterId} is ${mood}`} data-testid="avatar">
      <defs>
        <linearGradient id={`${uid}skin`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={look.skin} />
          <stop offset="1" stopColor={look.skinShade} />
        </linearGradient>
        <linearGradient id={`${uid}shirt`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.shirt} />
          <stop offset="1" stopColor={look.shirtShade} />
        </linearGradient>
        <linearGradient id={`${uid}hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={look.hairLight} />
          <stop offset="0.6" stopColor={look.hair} />
        </linearGradient>
        <radialGradient id={`${uid}glow`} cx="0.5" cy="0.4" r="0.6">
          <stop offset="0" stopColor={glowA} />
          <stop offset="1" stopColor={glowB} />
        </radialGradient>
      </defs>
      <g className="avatar-body">
        {/* shoulders and collar */}
        <path d="M18 230 C18 178 62 166 100 166 C138 166 182 178 182 230 Z" fill={`url(#${uid}shirt)`} />
        {!robot && <path d="M78 168 L100 196 L122 168 Z" fill={look.skinShade} opacity="0.55" />}
        {!robot && <path d="M74 166 L100 200 L90 166 Z M126 166 L100 200 L110 166 Z" fill="#fff" opacity="0.9" />}
        {robot && <rect x="64" y="186" width="72" height="14" rx="7" fill="#fff" opacity="0.35" />}
        <g className="avatar-head">
          {robot ? (
            <>
              <g className="avatar-antenna">
                <line x1="100" y1="24" x2="100" y2="42" stroke={look.hair} strokeWidth="5" strokeLinecap="round" />
                <circle cx="100" cy="20" r="8" fill={mood === "thinking" ? "#ffb02e" : mood === "speaking" ? "#ff8a5c" : "#ffd166"} />
              </g>
              <rect x="30" y="86" width="12" height="38" rx="6" fill={look.shirtShade} />
              <rect x="158" y="86" width="12" height="38" rx="6" fill={look.shirtShade} />
              <rect x="42" y="40" width="116" height="124" rx="34" fill={`url(#${uid}skin)`} />
              <rect x="54" y="66" width="92" height="56" rx="24" fill="#12202c" />
            </>
          ) : (
            <>
              <rect x="86" y="140" width="28" height="34" rx="12" fill={look.skinShade} />
              <ellipse cx="46" cy="104" rx="8" ry="12" fill={look.skinShade} />
              <ellipse cx="154" cy="104" rx="8" ry="12" fill={look.skinShade} />
              {look.style === "bun" && <circle cx="100" cy="30" r="21" fill={`url(#${uid}hair)`} />}
              <ellipse cx="100" cy="98" rx="55" ry="62" fill={`url(#${uid}skin)`} />
            </>
          )}
          {look.style === "bob" && (
            <>
              <path d="M40 112 C32 44 76 26 102 26 C136 26 170 46 160 114 C158 84 146 62 116 56 C96 74 64 74 50 80 C44 90 42 100 40 112 Z" fill={`url(#${uid}hair)`} />
              <path d="M40 112 C36 130 44 148 56 154 C50 130 52 112 54 96 Z M160 114 C164 132 156 148 144 154 C150 130 148 112 146 96 Z" fill={look.hair} />
            </>
          )}
          {look.style === "short" && <path d="M46 92 C40 40 76 26 102 26 C134 26 166 40 156 92 C148 66 132 54 110 52 C90 62 62 62 46 92 Z" fill={`url(#${uid}hair)`} />}
          {look.style === "bun" && <path d="M46 98 C44 50 72 38 100 38 C130 38 158 52 154 98 C146 70 126 60 100 60 C74 60 54 70 46 98 Z" fill={`url(#${uid}hair)`} />}
          {look.headphones && (
            <>
              <path d="M44 96 C40 30 160 30 156 96" fill="none" stroke="#2b2f3a" strokeWidth="7" strokeLinecap="round" />
              <rect x="34" y="88" width="16" height="30" rx="8" fill="#2b2f3a" />
              <rect x="150" y="88" width="16" height="30" rx="8" fill="#2b2f3a" />
            </>
          )}
          <g className="avatar-eyes">
            {robot ? (
              <>
                <ellipse cx="78" cy={eyeY - 6} rx="11" ry="12" fill={`url(#${uid}glow)`} />
                <ellipse cx="122" cy={eyeY - 6} rx="11" ry="12" fill={`url(#${uid}glow)`} />
                <circle cx="81" cy={eyeY - 10} r="3" fill="#fff" />
                <circle cx="125" cy={eyeY - 10} r="3" fill="#fff" />
              </>
            ) : (
              <>
                <ellipse cx="78" cy={eyeY} rx="9" ry="10.5" fill="#fff" />
                <ellipse cx="122" cy={eyeY} rx="9" ry="10.5" fill="#fff" />
                <circle cx="79" cy={eyeY + 1} r="6" fill="#4a3426" />
                <circle cx="123" cy={eyeY + 1} r="6" fill="#4a3426" />
                <circle cx="79" cy={eyeY + 1} r="3" fill="#120c09" />
                <circle cx="123" cy={eyeY + 1} r="3" fill="#120c09" />
                <circle cx="82" cy={eyeY - 2} r="2" fill="#fff" />
                <circle cx="126" cy={eyeY - 2} r="2" fill="#fff" />
              </>
            )}
          </g>
          {!robot && (
            <>
              <path d="M62 74 Q78 66 94 74" stroke={look.hair} strokeWidth="5" fill="none" strokeLinecap="round" transform={`translate(0 ${browLift})`} />
              <path d="M106 74 Q122 66 138 74" stroke={look.hair} strokeWidth="5" fill="none" strokeLinecap="round" transform={`translate(0 ${browLift})`} />
              <path d="M97 104 Q100 114 104 112" stroke={look.skinShade} strokeWidth="3" fill="none" strokeLinecap="round" />
              <ellipse cx="62" cy="118" rx="10" ry="6" fill="#ff7a7a" opacity="0.28" />
              <ellipse cx="138" cy="118" rx="10" ry="6" fill="#ff7a7a" opacity="0.28" />
              {look.stubble && <path d="M62 128 C66 160 134 160 138 128 C130 146 70 146 62 128 Z" fill={look.hair} opacity="0.28" />}
              {look.glasses && (
                <g fill="none" stroke="#2b2f3a" strokeWidth="3.5">
                  <circle cx="78" cy={eyeY} r="15" />
                  <circle cx="122" cy={eyeY} r="15" />
                  <path d="M93 92 Q100 86 107 92" />
                </g>
              )}
            </>
          )}
          <ellipse ref={mouth} data-testid="avatar-mouth" cx="100" cy="132" rx={robot ? 18 : 14} ry="3" fill="#5a1620" />
          {mood === "idle" && !robot && <path d="M84 128 Q100 144 116 128" stroke="#5a1620" strokeWidth="3.5" fill="none" strokeLinecap="round" />}
          {mood === "idle" && robot && <path d="M82 134 Q100 146 118 134" stroke={glowA} strokeWidth="4" fill="none" strokeLinecap="round" />}
        </g>
      </g>
      {mood === "thinking" && (
        <g className="avatar-dots" fill="currentColor">
          <circle cx="160" cy="40" r="4" />
          <circle cx="172" cy="28" r="5" />
          <circle cx="188" cy="14" r="6" />
        </g>
      )}
    </svg>
  );
}
