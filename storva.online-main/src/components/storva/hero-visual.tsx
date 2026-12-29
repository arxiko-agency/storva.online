/*
 * Hero 3D Storefront & Metallic Dollar Coin Animation:
 * Miniature white storefront with "STORE" upper sign, green-and-white striped awning,
 * green entrance & windows, a sequential single cardboard delivery box gliding along
 * the conveyor track toward the entrance on a glossy white & soft-mint floor, and a
 * 60fps metallic "$" coin jumping outward from inside the store slot with a natural
 * bounce and rotation to land outside the store.
 */
import { useEffect, useRef, useState } from "react";
import { Check, ShoppingBag, Store, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

function GlassFloat({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "absolute z-20 flex items-center gap-2.5 rounded-2xl border border-[#163832]/14 bg-white/88 px-3 py-2 shadow-[0_20px_42px_-18px_rgba(5,31,32,0.26)] backdrop-blur-xl sm:gap-3 sm:px-3.5 sm:py-2.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const BOX_TRAVEL_MS = 2400;
export const BOX_PAUSE_MS = 850;
export const BOX_SLOT_MS = BOX_TRAVEL_MS + BOX_PAUSE_MS;
export const BOX_VARIANTS = 3;
export const BOX_SEQUENCE_MS = BOX_SLOT_MS * BOX_VARIANTS;

export type PackageState = {
  x: number;
  y: number;
  opacity: number;
  variant: number;
} | null;

/**
 * Compute single-box sequential state so ONLY ONE package box ever appears at a time.
 * Sequence: Box 1 completes -> brief wait -> Box 2 completes -> brief wait -> Box 3 -> repeat.
 */
export function computePackageState(elapsedMs: number): PackageState {
  const cycleMs = ((elapsedMs % BOX_SEQUENCE_MS) + BOX_SEQUENCE_MS) % BOX_SEQUENCE_MS;
  const variant = Math.floor(cycleMs / BOX_SLOT_MS);
  const slotMs = cycleMs - variant * BOX_SLOT_MS;

  // Brief pause between consecutive boxes: nothing rendered on the conveyor
  if (slotMs >= BOX_TRAVEL_MS) {
    return null;
  }

  const p = clamp01(slotMs / BOX_TRAVEL_MS);
  const travel = easeInOutCubic(p);

  // Glide cleanly along the isometric conveyor track (dx = +84, dy = +42; slope 0.5),
  // finishing smoothly at x=154..212 before reaching the upper STORE sign block.
  const x = lerp(70, 154, travel);
  const y = lerp(85, 127, travel);

  let opacity = 1;
  if (p < 0.14) {
    opacity = easeOutCubic(p / 0.14);
  } else if (p > 0.8) {
    opacity = clamp01(1 - (p - 0.8) / 0.2);
  }

  return { x, y, opacity, variant };
}

/**
 * Compute coin kinematics across the 6.4s loop:
 * Coin originates inside the store slot, jumps outward in a natural arc with
 * subtle rotation, bounces softly onto the glossy floor, and finishes outside the store.
 */
export function computeCoinState(phase: number) {
  const p = ((phase % 1) + 1) % 1;

  // Default resting state for reduced-motion / SSR (clearly outside the store)
  let x = 532;
  let y = 330;
  let yaw = 0.92;
  let tiltDeg = -2;
  let scale = 1;
  let opacity = 1;
  let shadowOpacity = 0.26;
  let shadowScale = 1;
  let slotGlow = 0;
  let sheenOffset = -16;

  if (p < 0.16) {
    // Stage 1: Coin emerges from INSIDE the store's recessed slot
    const k = easeInOutCubic(p / 0.16);
    x = lerp(424, 452, k);
    y = lerp(254, 261, k);
    yaw = lerp(0.24, 0.34, k);
    tiltDeg = lerp(-26, -20, k);
    scale = lerp(0.78, 0.86, k);
    opacity = p < 0.04 ? easeOutCubic(p / 0.04) : 1;
    shadowOpacity = lerp(0, 0.08, k);
    shadowScale = lerp(0.45, 0.6, k);
    slotGlow = Math.sin(k * Math.PI) * 0.95;
    sheenOffset = lerp(40, 24, k);
  } else if (p < 0.52) {
    // Stage 2: Natural upward jump arc outward from the store toward the floor, with subtle rotation
    const k = easeInOutCubic((p - 0.16) / 0.36);
    x = lerp(452, 516, k);
    y = lerp(261, 330, k) - Math.sin(k * Math.PI) * 38;
    yaw = lerp(0.34, 0.82, k);
    tiltDeg = lerp(-20, 6, k);
    scale = lerp(0.86, 1, k);
    opacity = 1;
    shadowOpacity = lerp(0.08, 0.24, k);
    shadowScale = lerp(0.6, 1, k);
    slotGlow = clamp01(1 - k * 2.5) * 0.35;
    sheenOffset = lerp(24, -6, k);
  } else if (p < 0.72) {
    // Stage 3: Natural landing bounce outside the store before settling
    const k = (p - 0.52) / 0.2;
    const bounce = Math.sin(k * Math.PI);
    x = lerp(516, 536, easeOutCubic(k));
    y = lerp(330, 334, k) - bounce * 14;
    yaw = lerp(0.82, 0.94, easeOutCubic(k));
    tiltDeg = lerp(6, -3, easeOutCubic(k));
    scale = 1;
    opacity = 1;
    shadowOpacity = 0.26 - bounce * 0.08;
    shadowScale = 1 - bounce * 0.14;
    sheenOffset = lerp(-6, -20, k);
  } else if (p < 0.86) {
    // Stage 4: Settle clearly outside the store, then fade out cleanly
    const k = (p - 0.72) / 0.14;
    x = lerp(536, 540, k);
    y = 334;
    yaw = 0.94;
    tiltDeg = -3;
    scale = 1;
    opacity = p < 0.78 ? 1 : clamp01(1 - (p - 0.78) / 0.08);
    shadowOpacity = 0.26 * opacity;
    shadowScale = lerp(1, 0.9, k);
    sheenOffset = -20;
  } else {
    // Stage 5: Calm pause before the next coin jumps out from inside the store
    x = 424;
    y = 254;
    opacity = 0;
    shadowOpacity = 0;
    slotGlow = 0;
  }

  return { x, y, yaw, tiltDeg, scale, opacity, shadowOpacity, shadowScale, slotGlow, sheenOffset };
}

export function HeroVisual({ storePreviewName }: { storePreviewName?: string }) {
  const previewSlug =
    (storePreviewName || "your-store")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "your-store";

  const [coin, setCoin] = useState(() => computeCoinState(0.68));
  const [pkg, setPkg] = useState<PackageState>(() => computePackageState(1100));
  const [reduced, setReduced] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncReduced = () => setReduced(mq.matches);
    syncReduced();
    mq.addEventListener("change", syncReduced);
    return () => mq.removeEventListener("change", syncReduced);
  }, []);

  useEffect(() => {
    if (reduced) {
      setCoin(computeCoinState(0.68));
      setPkg({ x: 112, y: 106, opacity: 1, variant: 0 });
      return;
    }

    const COIN_CYCLE_MS = 6400;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      if (!document.hidden) {
        const elapsed = now - startTime;
        const coinPhase = (elapsed % COIN_CYCLE_MS) / COIN_CYCLE_MS;
        setCoin(computeCoinState(coinPhase));
        setPkg(computePackageState(elapsed));
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [reduced]);

  const edgeThickness = (1 - coin.yaw) * 9 + 3;

  return (
    <div className="relative mx-auto w-full max-w-[620px] select-none">
      {/* Soft mint-green ambient studio halo */}
      <div
        className="pointer-events-none absolute inset-4 -z-10 rounded-[3rem] bg-[radial-gradient(circle_at_55%_45%,rgba(218,241,222,0.95),rgba(142,182,155,0.24)_56%,transparent_76%)] blur-2xl"
        aria-hidden
      />

      {/* Glossy studio stage */}
      <div className="relative overflow-hidden rounded-[2rem] border border-[#163832]/12 bg-gradient-to-br from-[#FFFFFF] via-[#F7FCF8] to-[#DAF1DE]/70 p-3 shadow-[0_38px_84px_-34px_rgba(5,31,32,0.26),inset_0_1px_0_rgba(255,255,255,0.95)] sm:p-5">
        {/* Diagonal sunlight reflection across glossy floor */}
        <div
          className="pointer-events-none absolute -left-20 -top-28 h-80 w-96 rotate-[24deg] bg-gradient-to-b from-white/85 via-white/40 to-transparent blur-xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute bottom-10 left-1/3 h-40 w-80 -rotate-[18deg] bg-gradient-to-r from-transparent via-white/55 to-transparent blur-lg"
          aria-hidden
        />

        {/* Crisp 3D Miniature Storefront + Cardboard Boxes + Coin Slot + Metallic $ Coin */}
        <svg
          viewBox="0 0 600 440"
          className="relative z-10 h-auto w-full"
          role="img"
          aria-label="3D miniature white online store with STORE sign, green-and-white striped awning, sequential cardboard delivery box entering the store, and an animated metallic dollar coin jumping outward from the store slot"
        >
          <defs>
            {/* Glossy white & soft mint floor tiles */}
            <linearGradient id="svFloorLight" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#F2FAF4" />
            </linearGradient>
            <linearGradient id="svFloorMint" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EAF7ED" />
              <stop offset="100%" stopColor="#D6EEDD" />
            </linearGradient>

            {/* White miniature store walls & rounded sign */}
            <linearGradient id="svStoreFrontWall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#ECF6EE" />
            </linearGradient>
            <linearGradient id="svStoreSideWall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F4FAF5" />
              <stop offset="100%" stopColor="#DCEEE0" />
            </linearGradient>
            <linearGradient id="svSignTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#EFF8F1" />
            </linearGradient>

            {/* Striped green-and-white awning */}
            <linearGradient id="svAwningGreen" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#235347" />
              <stop offset="100%" stopColor="#163832" />
            </linearGradient>
            <linearGradient id="svAwningWhite" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E6F4E9" />
            </linearGradient>

            {/* Green door & warm mint window light */}
            <linearGradient id="svDoorGreen" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#163832" />
              <stop offset="100%" stopColor="#051F20" />
            </linearGradient>
            <radialGradient id="svWindowGlow" cx="50%" cy="45%" r="65%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="60%" stopColor="#DAF1DE" />
              <stop offset="100%" stopColor="#8EB69B" />
            </radialGradient>

            {/* Recessed delivery track */}
            <linearGradient id="svTrackGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EFF7F1" />
              <stop offset="100%" stopColor="#D1E7D7" />
            </linearGradient>

            {/* Realistic kraft cardboard boxes */}
            <linearGradient id="svKraftTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EED1A7" />
              <stop offset="100%" stopColor="#DFB781" />
            </linearGradient>
            <linearGradient id="svKraftLeft" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D7A870" />
              <stop offset="100%" stopColor="#BF8D54" />
            </linearGradient>
            <linearGradient id="svKraftRight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B8864D" />
              <stop offset="100%" stopColor="#9B6B38" />
            </linearGradient>

            {/* Realistic brushed metallic silver-platinum coin */}
            <linearGradient id="svCoinEdge" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E6EEE8" />
              <stop offset="35%" stopColor="#98B0A1" />
              <stop offset="70%" stopColor="#5D7466" />
              <stop offset="100%" stopColor="#B7C9BE" />
            </linearGradient>
            <linearGradient id="svCoinFace" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="28%" stopColor="#E3ECE6" />
              <stop offset="56%" stopColor="#B8C9BF" />
              <stop offset="82%" stopColor="#EBF2ED" />
              <stop offset="100%" stopColor="#92A89B" />
            </linearGradient>
            <linearGradient id="svCoinInner" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C9D8CF" />
              <stop offset="50%" stopColor="#F5F9F6" />
              <stop offset="100%" stopColor="#A6BBAE" />
            </linearGradient>
            <linearGradient id="svCoinSheen" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#DAF1DE" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            {/* Slot entry clip path: clips any part of the coin that passes behind the right slot lip */}
            <clipPath id="svCoinSlotClip">
              {/* Everything to the right/outside of the slot plane remains visible; past the slot line disappears smoothly inside */}
              <polygon points="444,180 600,180 600,440 434,395" />
            </clipPath>

            <filter id="svSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#051F20" floodOpacity="0.14" />
            </filter>
          </defs>

          {/* Glossy White & Soft Mint Isometric Floor Grid */}
          <g>
            {[
              { x: 40, y: 245, mint: false },
              { x: 125, y: 202, mint: true },
              { x: 210, y: 159, mint: false },
              { x: 295, y: 116, mint: true },
              { x: 380, y: 73, mint: false },
              { x: 40, y: 331, mint: true },
              { x: 125, y: 288, mint: false },
              { x: 210, y: 245, mint: true },
              { x: 295, y: 202, mint: false },
              { x: 380, y: 159, mint: true },
              { x: 465, y: 116, mint: false },
              { x: 125, y: 374, mint: true },
              { x: 210, y: 331, mint: false },
              { x: 295, y: 288, mint: true },
              { x: 380, y: 245, mint: false },
              { x: 465, y: 202, mint: true },
              { x: 295, y: 374, mint: false },
              { x: 380, y: 331, mint: true },
              { x: 465, y: 288, mint: false },
            ].map((t, idx) => (
              <polygon
                key={idx}
                points={`${t.x},${t.y} ${t.x + 85},${t.y - 43} ${t.x + 170},${t.y} ${t.x + 85},${t.y + 43}`}
                fill={t.mint ? "url(#svFloorMint)" : "url(#svFloorLight)"}
                stroke="#8EB69B"
                strokeOpacity="0.28"
                strokeWidth="1"
              />
            ))}
          </g>

          {/* Recessed Delivery Track leading directly toward the storefront entrance */}
          <g>
            <polygon
              points="54,126 260,229 306,206 100,103"
              fill="url(#svTrackGrad)"
              stroke="#8EB69B"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            <polygon points="54,126 260,229 260,240 54,137" fill="#8EB69B" fillOpacity="0.32" />
            {/* Subtle directional guide lines on conveyor */}
            <line x1="92" y1="126" x2="255" y2="208" stroke="#235347" strokeOpacity="0.14" strokeDasharray="6 6" strokeWidth="1.5" />

            {/* Single Sequential Cardboard Delivery Box (only one box active at any time) */}
            {pkg && pkg.opacity > 0.01 && (
              <g data-testid="conveyor-delivery-box" data-box-variant={pkg.variant} opacity={pkg.opacity}>
                <g transform={`translate(${pkg.x}, ${pkg.y})`}>
                  {/* Floor shadow */}
                  <polygon points="4,43 32,57 60,43 32,29" fill="#051F20" fillOpacity="0.16" />
                  {/* Box faces */}
                  <polygon points="2,14 30,0 58,14 30,28" fill="url(#svKraftTop)" stroke="#9B6B38" strokeOpacity="0.35" strokeWidth="0.8" />
                  <polygon points="2,14 30,28 30,57 2,43" fill="url(#svKraftLeft)" stroke="#9B6B38" strokeOpacity="0.3" strokeWidth="0.6" />
                  <polygon points="30,28 58,14 58,43 30,57" fill="url(#svKraftRight)" stroke="#7D5429" strokeOpacity="0.3" strokeWidth="0.6" />
                  {/* Packing tape across top & side flap */}
                  <polygon points="13,8.5 41,22.5 47,19.5 19,5.5" fill="#F6E5CC" fillOpacity="0.72" />
                  <polygon points="41,22.5 47,19.5 47,29 41,32" fill="#E3C8A4" fillOpacity="0.75" />
                  {/* Small shipping label */}
                  <polygon points="9,24 20,29.5 20,36 9,30.5" fill="#FFFFFF" fillOpacity="0.88" />
                  <polygon
                    points="10.5,26.8 18.5,30.8 18.5,32.4 10.5,28.4"
                    fill={pkg.variant === 0 ? "#163832" : pkg.variant === 1 ? "#235347" : "#4E7B62"}
                    fillOpacity="0.8"
                  />
                </g>
              </g>
            )}
          </g>

          {/* Storefront Soft Ground Shadow */}
          <ellipse cx="348" cy="346" rx="152" ry="54" fill="#051F20" fillOpacity="0.12" />

          {/* Miniature White Store Building */}
          <g filter="url(#svSoftShadow)">
            {/* Left Front Wall */}
            <polygon
              points="218,196 340,257 340,372 218,311"
              fill="url(#svStoreFrontWall)"
              stroke="#8EB69B"
              strokeOpacity="0.38"
            />
            {/* Right Side Wall */}
            <polygon
              points="340,257 468,193 468,308 340,372"
              fill="url(#svStoreSideWall)"
              stroke="#8EB69B"
              strokeOpacity="0.38"
            />

            {/* Upper Rounded Storefront Sign Block */}
            <g>
              <polygon
                points="218,136 346,72 468,133 340,197"
                fill="url(#svSignTop)"
                stroke="#8EB69B"
                strokeOpacity="0.45"
              />
              <polygon
                points="218,136 340,197 340,231 218,170"
                fill="#FFFFFF"
                stroke="#8EB69B"
                strokeOpacity="0.35"
              />
              <polygon
                points="340,197 468,133 468,167 340,231"
                fill="#EAF5EC"
                stroke="#8EB69B"
                strokeOpacity="0.35"
              />
              {/* Soft inset roof tray */}
              <polygon
                points="242,136 346,84 444,133 340,185"
                fill="#FFFFFF"
                stroke="#8EB69B"
                strokeOpacity="0.3"
              />

              {/* "STORE" Sign on the upper storefront front face */}
              <g transform="translate(279, 186) skewY(26.5)">
                <rect
                  x="-42"
                  y="-14"
                  width="84"
                  height="24"
                  rx="7"
                  fill="#DAF1DE"
                  fillOpacity="0.72"
                  stroke="#8EB69B"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fill="#0B2B26"
                  fontSize="13.5"
                  fontWeight="800"
                  letterSpacing="2.2"
                  fontFamily="Geist, system-ui, sans-serif"
                >
                  STORE
                </text>
              </g>
            </g>

            {/* Striped Green & White Awning (Front-Left) */}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const x1 = 216 + i * 20.6;
              const y1 = 178 + i * 10.3;
              const x2 = x1 + 20.6;
              const y2 = y1 + 10.3;
              const fill = i % 2 === 0 ? "url(#svAwningGreen)" : "url(#svAwningWhite)";
              return (
                <g key={`af-${i}`}>
                  <polygon
                    points={`${x1},${y1} ${x2},${y2} ${x2 - 15},${y2 + 27} ${x1 - 15},${y1 + 27}`}
                    fill={fill}
                    stroke="#163832"
                    strokeOpacity="0.14"
                    strokeWidth="0.6"
                  />
                  <path
                    d={`M${x1 - 15},${y1 + 27} L${x2 - 15},${y2 + 27} L${x2 - 15},${y2 + 34} Q${(x1 + x2) / 2 - 15},${y1 + 42} ${x1 - 15},${y1 + 34} Z`}
                    fill={fill}
                  />
                </g>
              );
            })}

            {/* Striped Green & White Awning (Right Side) */}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const x1 = 340 + i * 21.3;
              const y1 = 240 - i * 10.6;
              const x2 = x1 + 21.3;
              const y2 = y1 - 10.6;
              const fill = i % 2 === 0 ? "url(#svAwningGreen)" : "url(#svAwningWhite)";
              return (
                <g key={`ar-${i}`}>
                  <polygon
                    points={`${x1},${y1} ${x2},${y2} ${x2 + 14},${y2 + 26} ${x1 + 14},${y1 + 26}`}
                    fill={fill}
                    stroke="#163832"
                    strokeOpacity="0.14"
                    strokeWidth="0.6"
                  />
                  <path
                    d={`M${x1 + 14},${y1 + 26} L${x2 + 14},${y2 + 26} L${x2 + 14},${y2 + 33} Q${(x1 + x2) / 2 + 14},${y1 + 26} ${x1 + 14},${y1 + 33} Z`}
                    fill={fill}
                  />
                </g>
              );
            })}

            {/* Arched Forest-Green Store Entrance Door */}
            <g transform="translate(254, 246)">
              <path d="M0,84 L0,25 Q0,0 26,13 L26,13 Q50,25 50,51 L50,109 Z" fill="url(#svDoorGreen)" />
              <path d="M8,49 L8,29 Q8,13 24,21 L24,21 Q42,30 42,49 L42,66 Z" fill="url(#svWindowGlow)" />
              <line x1="25" y1="21" x2="25" y2="57" stroke="#163832" strokeWidth="2.5" />
              <line x1="8" y1="40" x2="42" y2="57" stroke="#163832" strokeWidth="2.5" />
              <circle cx="41" cy="75" r="3" fill="#DAF1DE" />
            </g>

            {/* Green-Framed Glowing Boutique Window (Right Wall, left side) */}
            <g transform="translate(362, 248)">
              <polygon points="0,24 50,-1 50,48 0,73" fill="#163832" />
              <polygon points="5,26 45,6 45,44 5,64" fill="url(#svWindowGlow)" />
              <line x1="25" y1="16" x2="25" y2="54" stroke="#163832" strokeWidth="2.5" />
              <line x1="5" y1="45" x2="45" y2="25" stroke="#163832" strokeWidth="2.5" />
            </g>

            {/* Recessed Coin-Entry Slot on the Right Wall */}
            <g transform="translate(428, 224)">
              {/* Payment confirmation soft mint halo when coin enters */}
              {coin.slotGlow > 0.02 && (
                <ellipse
                  cx="12"
                  cy="28"
                  rx={16 + coin.slotGlow * 10}
                  ry={24 + coin.slotGlow * 12}
                  fill="#8EB69B"
                  fillOpacity={0.38 * coin.slotGlow}
                />
              )}
              {/* Metallic slot bezel */}
              <polygon
                points="0,8 22,-3 22,53 0,64"
                fill="#FFFFFF"
                stroke="#8EB69B"
                strokeWidth="1.2"
              />
              {/* Dark slot opening */}
              <polygon
                points="7,14 15,10 15,46 7,50"
                fill="#051F20"
                stroke="#235347"
                strokeWidth="1"
              />
            </g>

            {/* Miniature White Garden Bench in front */}
            <g transform="translate(160, 294)">
              <polygon points="0,12 52,38 62,33 10,7" fill="#FFFFFF" stroke="#8EB69B" strokeOpacity="0.6" />
              <polygon points="0,12 52,38 52,45 0,19" fill="#DAF1DE" />
              <polygon points="10,7 10,-15 62,11 62,33" fill="#FFFFFF" stroke="#8EB69B" strokeOpacity="0.55" />
              <line x1="8" y1="22" x2="8" y2="35" stroke="#8EB69B" strokeWidth="2.5" />
              <line x1="48" y1="42" x2="48" y2="55" stroke="#8EB69B" strokeWidth="2.5" />
            </g>
          </g>

          {/* Dynamic Floor Shadow beneath the animated Metallic "$" Coin */}
          {coin.shadowOpacity > 0.01 && (
            <ellipse
              cx={coin.x + 2}
              cy={364}
              rx={24 * coin.shadowScale}
              ry={9 * coin.shadowScale}
              fill="#051F20"
              fillOpacity={coin.shadowOpacity}
            />
          )}

          {/* Animated Realistic Metallic "$" Coin (clipped cleanly at slot lip upon entry) */}
          <g clipPath={coin.x < 462 ? "url(#svCoinSlotClip)" : undefined}>
            {coin.opacity > 0.01 && (
              <g
                transform={`translate(${coin.x}, ${coin.y}) rotate(${coin.tiltDeg}) scale(${coin.scale})`}
                opacity={coin.opacity}
              >
                {/* 3D Cylindrical Metallic Edge Rim */}
                <ellipse
                  cx={edgeThickness * 0.6}
                  cy={0.8}
                  rx={Math.max(5, 25 * coin.yaw)}
                  ry={29}
                  fill="url(#svCoinEdge)"
                />
                {/* Coin Rim Side Wall Fill */}
                <rect
                  x={0}
                  y={-29}
                  width={edgeThickness * 0.6}
                  height={58}
                  fill="url(#svCoinEdge)"
                />

                {/* Coin Front Metallic Face */}
                <ellipse
                  cx={0}
                  cy={0}
                  rx={Math.max(4.5, 25 * coin.yaw)}
                  ry={29}
                  fill="url(#svCoinFace)"
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />

                {/* Inner Recessed Ring */}
                <ellipse
                  cx={0}
                  cy={0}
                  rx={Math.max(3, 19.5 * coin.yaw)}
                  ry={23}
                  fill="url(#svCoinInner)"
                  stroke="#7D9687"
                  strokeOpacity="0.6"
                  strokeWidth="1"
                />

                {/* Embossed Dollar ($) Symbol — no brand logos, pure original "$" */}
                <g transform={`scale(${Math.max(0.22, coin.yaw)}, 1)`}>
                  <text
                    x="0.8"
                    y="10.5"
                    textAnchor="middle"
                    fill="#4F6659"
                    fillOpacity="0.55"
                    fontSize="28"
                    fontWeight="800"
                    fontFamily="Geist, system-ui, sans-serif"
                  >
                    $
                  </text>
                  <text
                    x="0"
                    y="9.5"
                    textAnchor="middle"
                    fill="#163832"
                    fontSize="28"
                    fontWeight="800"
                    fontFamily="Geist, system-ui, sans-serif"
                  >
                    $
                  </text>
                </g>

                {/* Moving Metallic Specular Reflection Sweep */}
                <ellipse
                  cx={Math.sin(coin.sheenOffset * 0.06) * 8 * coin.yaw}
                  cy={-4}
                  rx={Math.max(2, 17 * coin.yaw)}
                  ry={22}
                  fill="url(#svCoinSheen)"
                  pointerEvents="none"
                />
              </g>
            )}
          </g>
        </svg>

        {/* Bottom store readiness status inside the stage */}
        <div className="relative z-20 mt-2 flex items-center justify-between gap-3 rounded-2xl border border-[#163832]/12 bg-white/92 px-3.5 py-2.5 shadow-sm backdrop-blur">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#163832] text-white">
              <Store className="size-3.5" />
            </span>
            <span className="truncate text-xs font-semibold text-[#051F20]">
              {storePreviewName?.trim() || "Your Brand Store"}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#DAF1DE] px-2.5 py-1 text-[11px] font-bold text-[#163832]">
            <span className="size-1.5 rounded-full bg-[#235347]" />
            Setup in dashboard
          </span>
        </div>
      </div>

      {/* Floating Glass Card: Top Left */}
      <GlassFloat className="left-1 top-3 animate-float-slow sm:-left-4 sm:top-6">
        <span className="grid size-9 place-items-center rounded-xl bg-[#DAF1DE] text-[#163832]">
          <ShoppingBag className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-[11px] font-bold text-[#051F20] sm:text-xs">New order received</span>
          <span className="block text-[10px] text-[#235347] sm:text-[11px]">2 items · ₹1,450</span>
        </span>
      </GlassFloat>

      {/* Floating Glass Card: Top Right */}
      <GlassFloat className="right-1 top-3 hidden animate-float-slow [animation-delay:1.3s] sm:-right-4 sm:top-5 sm:flex">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-gradient text-white">
          <TrendingUp className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-[10px] font-medium text-[#235347]">Revenue today</span>
          <span className="block text-sm font-extrabold tracking-tight text-[#051F20]">₹8,420</span>
        </span>
        <span className="ml-1 flex h-6 items-end gap-0.5">
          {[42, 62, 48, 80, 96].map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} className="w-1.5 rounded-sm bg-[#235347]" />
          ))}
        </span>
      </GlassFloat>

      {/* Floating Glass Card: Bottom Left */}
      <GlassFloat className="bottom-16 left-2 hidden animate-float-slow [animation-delay:2.1s] md:-left-5 md:flex">
        <span className="grid size-7 place-items-center rounded-full bg-[#163832] text-[#DAF1DE]">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
        <span className="leading-tight">
          <span className="block text-xs font-bold text-[#051F20]">Products &amp; Revenue Live</span>
          <span className="block text-[10px] text-[#235347]">Instant storefront checkout</span>
        </span>
      </GlassFloat>
    </div>
  );
                                     }
