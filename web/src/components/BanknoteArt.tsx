import React from "react";
import { StockBadge, TokenAvatar, formatUsd } from "./Brand";

/**
 * MERIDIAN V2 — Central-Bank Intaglio / Banknote Engraving Illustrations
 * Hand-crafted inline SVGs matching the Swiss Banknote & Guilloché visual system.
 */

export function MeridianRosetteMark({ className = "w-9 h-9" }: { className?: string }) {
  // Distinctive MERIDIAN Armillary Globe Seal (interlocking meridian rings + Ink-Indigo core)
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#141B2D" />
      <circle cx="32" cy="32" r="25.5" stroke="#818CF8" strokeOpacity="0.45" strokeWidth="0.9" strokeDasharray="2 2.5" />
      <circle cx="32" cy="32" r="19" stroke="#F7F5F0" strokeWidth="1.5" />
      <ellipse cx="32" cy="32" rx="9" ry="19" stroke="#F7F5F0" strokeWidth="1.25" />
      <ellipse cx="32" cy="32" rx="19" ry="7.5" stroke="#5EEAD4" strokeOpacity="0.85" strokeWidth="1.1" transform="rotate(-22 32 32)" />
      <line x1="13" y1="32" x2="51" y2="32" stroke="#F7F5F0" strokeOpacity="0.55" strokeWidth="1" />
      <circle cx="32" cy="32" r="3.6" fill="#818CF8" stroke="#F7F5F0" strokeWidth="1" />
    </svg>
  );
}

/**
 * Panoramic Classical Stone-to-Emerald Glass Arch Bridge Engraving (/bridge hero)
 */
export function EngravedBridgeBanner({ className = "w-full h-auto" }: { className?: string }) {
  // Deterministic particle specks streaming across the arch
  const particles: Array<[number, number, number, number]> = [
    [34, 118, 1.3, 0.55], [52, 110, 1.6, 0.7], [71, 102, 1.2, 0.5], [88, 97, 1.8, 0.75],
    [104, 92, 1.4, 0.65], [122, 86, 1.9, 0.8], [139, 82, 1.3, 0.6], [156, 78, 2.0, 0.85],
    [176, 74, 1.5, 0.7], [194, 68, 2.1, 0.85], [212, 65, 1.4, 0.75], [231, 61, 2.2, 0.9],
    [248, 58, 1.6, 0.8], [268, 55, 2.0, 0.9], [286, 54, 1.5, 0.85], [304, 52, 2.3, 0.92],
    [322, 53, 1.7, 0.88], [340, 52, 2.1, 0.9], [358, 55, 1.6, 0.85], [378, 57, 2.2, 0.88],
    [396, 61, 1.5, 0.8], [416, 66, 2.1, 0.85], [435, 71, 1.7, 0.82], [454, 76, 2.0, 0.78],
    [474, 83, 1.5, 0.75], [492, 89, 2.1, 0.78], [512, 96, 1.6, 0.7], [532, 103, 1.9, 0.68],
    [552, 110, 1.5, 0.6], [574, 118, 1.8, 0.58], [594, 126, 1.3, 0.5], [614, 134, 1.6, 0.45],
    [144, 66, 1.2, 0.45], [186, 56, 1.4, 0.5], [225, 48, 1.5, 0.55], [274, 42, 1.6, 0.6],
    [315, 40, 1.5, 0.6], [362, 43, 1.4, 0.55], [408, 50, 1.5, 0.52], [452, 60, 1.3, 0.48],
    [496, 72, 1.4, 0.46], [540, 86, 1.2, 0.4], [254, 68, 1.3, 0.65], [298, 64, 1.5, 0.7],
    [346, 65, 1.4, 0.68], [390, 72, 1.5, 0.65], [432, 82, 1.3, 0.6], [478, 95, 1.4, 0.55],
  ];

  return (
    <svg
      viewBox="0 0 680 215"
      fill="none"
      className={className}
      role="img"
      aria-label="Engraved classical stone to emerald glass arch bridge"
    >
      <defs>
        <linearGradient id="bridgeSkyFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#141B2D" stopOpacity="0.18" />
          <stop offset="70%" stopColor="#0B0D12" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="bridgeBottomFade" x1="0" y1="0.45" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="emeraldBridgeFill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
          <stop offset="55%" stopColor="#34D399" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#A7F3D0" stopOpacity="0.06" />
        </linearGradient>
        <pattern id="stoneHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#1E273B" strokeWidth="0.7" strokeOpacity="0.45" />
        </pattern>
        <clipPath id="leftHalfClip">
          <rect x="0" y="0" width="318" height="215" />
        </clipPath>
        <clipPath id="rightHalfClip">
          <rect x="318" y="0" width="362" height="215" />
        </clipPath>
      </defs>

      {/* Fine Horizontal Banknote Sky Engraving Lines */}
      <g stroke="url(#bridgeSkyFade)" strokeWidth="0.8">
        {Array.from({ length: 34 }).map((_, i) => (
          <line key={i} x1="0" y1={4 + i * 4.2} x2="680" y2={4 + i * 4.2} />
        ))}
      </g>

      {/* LEFT HALF: Classical Carved Stone Masonry Arch Bridge */}
      <g clipPath="url(#leftHalfClip)">
        {/* Upper Balustrade Rail */}
        <path
          d="M-10 132 Q165 62 325 66"
          stroke="#2C3834"
          strokeWidth="1.5"
          fill="none"
        />
        <path
          d="M-10 144 Q165 74 325 78"
          stroke="#2C3834"
          strokeWidth="1.3"
          fill="none"
        />
        {/* Balusters along the left arch */}
        {Array.from({ length: 28 }).map((_, i) => {
          const t = i / 27;
          const x = 6 + t * 308;
          const yTop = 128 - Math.sin(t * Math.PI * 0.56) * 61;
          return (
            <line
              key={i}
              x1={x}
              y1={yTop}
              x2={x}
              y2={yTop + 11.5}
              stroke="#2C3834"
              strokeWidth="1.15"
              strokeOpacity="0.85"
            />
          );
        })}

        {/* Stone Cornice & Spandrel Wall */}
        <path
          d="M-10 144 Q165 74 325 78 L325 112 Q180 105 18 195 L-10 195 Z"
          fill="#DDE5E0"
          fillOpacity="0.72"
          stroke="#2C3834"
          strokeWidth="1.2"
        />
        <path
          d="M-10 144 Q165 74 325 78 L325 112 Q180 105 18 195 L-10 195 Z"
          fill="url(#stoneHatch)"
        />

        {/* Deep Shadowed Under-Arch Vault */}
        <path
          d="M12 198 Q175 94 325 104 L325 126 Q186 116 46 212 Z"
          fill="#4A5954"
          fillOpacity="0.45"
          stroke="#26312D"
          strokeWidth="1.2"
        />
        {/* Ribbed Masonry Voussoirs */}
        {Array.from({ length: 16 }).map((_, i) => {
          const t = i / 15;
          const x = 26 + t * 284;
          const y1 = 186 - Math.sin(t * Math.PI * 0.58) * 82;
          return (
            <line
              key={i}
              x1={x}
              y1={y1}
              x2={x - 5}
              y2={y1 + 15}
              stroke="#26312D"
              strokeWidth="0.9"
              strokeOpacity="0.7"
            />
          );
        })}

        {/* Ornate Central Keystone / Scrollwork Pier */}
        <rect x="292" y="75" width="26" height="36" fill="#E8EFEA" stroke="#26312D" strokeWidth="1.1" />
        <circle cx="305" cy="93" r="6" fill="none" stroke="#26312D" strokeWidth="1" />
        <circle cx="305" cy="93" r="2.2" fill="#26312D" />
      </g>

      {/* RIGHT HALF: Futuristic Emerald Glass & Architectural Steel Bridge */}
      <g clipPath="url(#rightHalfClip)">
        {/* Sweeping Translucent Emerald Deck & Arch */}
        <path
          d="M318 66 Q495 62 690 148 L690 196 Q510 112 318 112 Z"
          fill="url(#emeraldBridgeFill)"
          stroke="#1B8F67"
          strokeWidth="1.15"
        />
        {/* Upper Glass Parapet Rail */}
        <path d="M318 66 Q495 62 690 148" stroke="#157A58" strokeWidth="1.4" fill="none" />
        <path d="M318 78 Q495 74 690 160" stroke="#1B8F67" strokeWidth="1.05" fill="none" />

        {/* Architectural Steel Arch Ribs */}
        <path d="M318 104 Q505 102 686 196" stroke="#157A58" strokeWidth="1.35" fill="none" />
        <path d="M318 122 Q498 120 662 214" stroke="#25A378" strokeWidth="1.0" fill="none" strokeOpacity="0.7" />
        <path d="M318 136 Q486 136 632 214" stroke="#25A378" strokeWidth="0.8" fill="none" strokeOpacity="0.45" />

        {/* Vertical Glass Mullions & Structural Struts */}
        {Array.from({ length: 14 }).map((_, i) => {
          const t = (i + 1) / 14;
          const x = 318 + t * 356;
          const yTop = 66 + t * t * 80;
          const yBot = 122 + t * t * 92;
          return (
            <g key={i}>
              <line x1={x} y1={yTop} x2={x} y2={yBot} stroke="#1B8F67" strokeWidth="0.95" strokeOpacity="0.65" />
              <line
                x1={x}
                y1={yTop + 12}
                x2={x - 24}
                y2={yBot - 6}
                stroke="#34B888"
                strokeWidth="0.65"
                strokeOpacity="0.35"
              />
            </g>
          );
        })}
      </g>

      {/* Center Seam Highlight */}
      <line x1="318" y1="64" x2="318" y2="132" stroke="#157A58" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.7" />

      {/* Floating Ink-Indigo & Teal Cross-Chain Liquidity Particles */}
      <g>
        {particles.map(([cx, cy, r, op], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={r}
            fill={idx % 3 === 0 ? "#0B0D12" : "#059669"}
            fillOpacity={op}
            className="meridian-particle-drift"
            style={{ animationDelay: `${(idx % 7) * 0.45}s` }}
          />
        ))}
      </g>

      {/* Soft Mint-Parchment Fade at Bottom */}
      <rect x="0" y="145" width="680" height="70" fill="url(#bridgeBottomFade)" />
    </svg>
  );
}

/**
 * PAIRED WITH — 1. Tokens (Engraved Stacked Coins with Emerald Star)
 */
export function EngravedCoinsIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#4A5550";
  const fillTop = active ? "#9AE6C4" : "#E3E8E5";
  const fillSide = active ? "#6AD0A6" : "#CFD6D2";
  return (
    <svg viewBox="0 0 88 64" fill="none" className="w-16 h-12" aria-hidden="true">
      {/* Bottom stacked coins */}
      {[46, 38, 30].map((cy, idx) => (
        <g key={cy}>
          <path
            d={`M34 ${cy} L34 ${cy + 6} A18 7 0 0 0 70 ${cy + 6} L70 ${cy}`}
            fill={fillSide}
            stroke={stroke}
            strokeWidth="1.05"
          />
          <ellipse cx="52" cy={cy} rx="18" ry="7" fill={fillTop} stroke={stroke} strokeWidth="1.05" />
          {/* Reeded coin edge lines */}
          {[40, 46, 52, 58, 64].map((x) => (
            <line
              key={x}
              x1={x}
              y1={cy + 5.5 - Math.abs(52 - x) * 0.14}
              x2={x}
              y2={cy + 10.5 - Math.abs(52 - x) * 0.14}
              stroke={stroke}
              strokeWidth="0.7"
              strokeOpacity="0.6"
            />
          ))}
          {idx === 2 && (
            <path
              d="M52 25.5 L54 28.8 L59 30 L54 31.2 L52 34.5 L50 31.2 L45 30 L50 28.8 Z"
              fill={active ? "#0B3B2C" : "#5F6B65"}
              opacity="0.85"
            />
          )}
        </g>
      ))}
      {/* Front tilted coin */}
      <g transform="rotate(-18 28 36)">
        <ellipse cx="30" cy="37" rx="14" ry="17" fill={fillSide} stroke={stroke} strokeWidth="1.1" />
        <ellipse cx="26" cy="36" rx="14" ry="17" fill={fillTop} stroke={stroke} strokeWidth="1.15" />
        <ellipse cx="26" cy="36" rx="10.5" ry="13" fill="none" stroke={stroke} strokeWidth="0.7" strokeDasharray="1.8 1.5" />
        <path
          d="M26 27 L28.2 33.4 L33.5 36 L28.2 38.6 L26 45 L23.8 38.6 L18.5 36 L23.8 33.4 Z"
          fill={active ? "#0B3B2C" : "#5F6B65"}
        />
      </g>
    </svg>
  );
}

/**
 * PAIRED WITH — 2. Stocks / xStocks (Engraved Classical Bank / Exchange Temple)
 */
export function EngravedTempleIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#4A5550";
  const fill = active ? "#BCEAD5" : "#E1E6E3";
  const fillDark = active ? "#86D9B4" : "#CBD3CE";
  return (
    <svg viewBox="0 0 88 64" fill="none" className="w-16 h-12" aria-hidden="true">
      {/* Pediment Roof */}
      <polygon points="44,8 74,22 14,22" fill={fill} stroke={stroke} strokeWidth="1.15" strokeLinejoin="round" />
      <polygon points="44,12.5 64,20.5 24,20.5" fill={fillDark} stroke={stroke} strokeWidth="0.8" />
      {/* Mini upward market spark inside pediment */}
      <polyline points="35,19 40,16.5 44,18 52,14.5" stroke={stroke} strokeWidth="0.95" fill="none" />
      {/* Entablature */}
      <rect x="16" y="22" width="56" height="4.5" fill={fillDark} stroke={stroke} strokeWidth="1" />
      {/* 5 Fluted Classical Columns */}
      {[21, 31, 41, 51, 61].map((x) => (
        <g key={x}>
          <rect x={x - 1} y="26.5" width="8" height="2.5" fill={fill} stroke={stroke} strokeWidth="0.85" />
          <rect x={x} y="29" width="6" height="21" fill={fill} stroke={stroke} strokeWidth="0.95" />
          <line x1={x + 2} y1="29.5" x2={x + 2} y2="49.5" stroke={stroke} strokeWidth="0.55" opacity="0.55" />
          <line x1={x + 4} y1="29.5" x2={x + 4} y2="49.5" stroke={stroke} strokeWidth="0.55" opacity="0.55" />
          <rect x={x - 1} y="50" width="8" height="2.5" fill={fillDark} stroke={stroke} strokeWidth="0.85" />
        </g>
      ))}
      {/* Stepped Plinth Base */}
      <rect x="14" y="52.5" width="60" height="3.5" fill={fill} stroke={stroke} strokeWidth="1" />
      <rect x="10" y="56" width="68" height="3.5" fill={fillDark} stroke={stroke} strokeWidth="1.05" />
    </svg>
  );
}

/**
 * PAIRED WITH — 3. All / Leveraged (Engraved Charging Bull)
 */
export function EngravedBullIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#4A5550";
  const fill = active ? "#BCEAD5" : "#E1E6E3";
  const fillShade = active ? "#86D9B4" : "#CBD3CE";
  return (
    <svg viewBox="0 0 88 64" fill="none" className="w-16 h-12" aria-hidden="true">
      {/* Bull Body Silhouette */}
      <path
        d="M18 35 C20 26, 30 22, 42 23 C50 23, 56 18, 63 20 C67 21, 70 25, 72 28 C74 30, 72 34, 67 35 C63 36, 61 38, 60 41 L64 53 L58 53 L53 41 C47 42, 39 41, 33 40 L29 53 L23 53 L26 40 L18 51 L13 49 L20 38 C16 37, 13 33, 14 29"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.15"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Shoulder Muscular Shading */}
      <path
        d="M46 24 C53 24, 59 27, 61 34 C55 37, 48 36, 44 32 Z"
        fill={fillShade}
        stroke={stroke}
        strokeWidth="0.75"
        opacity="0.85"
      />
      {/* Curved Horns */}
      <path d="M67 22 C71 17, 76 16, 79 19" stroke={stroke} strokeWidth="1.35" strokeLinecap="round" />
      <path d="M64 20 C66 15, 70 13, 73 15" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" />
      {/* Tail */}
      <path d="M18 31 C12 28, 9 23, 12 19" stroke={stroke} strokeWidth="1.1" strokeLinecap="round" />
      {/* Intaglio Hatching Lines */}
      <g stroke={stroke} strokeWidth="0.65" opacity="0.5">
        <line x1="30" y1="28" x2="36" y2="36" />
        <line x1="35" y1="27" x2="41" y2="36" />
        <line x1="40" y1="27" x2="46" y2="36" />
        <line x1="49" y1="26" x2="55" y2="34" />
      </g>
      <circle cx="67" cy="27" r="1.2" fill={stroke} />
    </svg>
  );
}

/**
 * FEE SPLIT — 1. To Me (Engraved Outstretched Hand + Glowing Emerald Coin)
 */
export function EngravedHandCoinIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#56635D";
  const coinFill = active ? "#5CE1A6" : "#DCE3DF";
  const handFill = active ? "#E8F6EF" : "#ECEFED";
  return (
    <svg viewBox="0 0 88 76" fill="none" className="w-16 h-14" aria-hidden="true">
      {/* Floating Star Coin */}
      <g transform="rotate(-14 48 24)">
        <ellipse cx="50" cy="25" rx="16" ry="18" fill={active ? "#2EBA83" : "#C5CECA"} stroke={stroke} strokeWidth="1.1" />
        <ellipse cx="46" cy="24" rx="16" ry="18" fill={coinFill} stroke={stroke} strokeWidth="1.2" />
        <ellipse cx="46" cy="24" rx="12" ry="14" fill="none" stroke={stroke} strokeWidth="0.7" />
        <path
          d="M46 15.5 L48.3 21.8 L54 24 L48.3 26.2 L46 32.5 L43.7 26.2 L38 24 L43.7 21.8 Z"
          fill={active ? "#0B3B2C" : "#6A7670"}
        />
      </g>
      {/* Classical Engraved Hand */}
      <path
        d="M12 52 L28 50 C33 49, 39 48, 45 49 L64 49 C67 49, 68 52, 65 53 L50 55 L68 55 C71 55, 71 58, 68 59 L50 61 L62 62 C64 62, 64 65, 61 66 L36 67 C28 67, 21 64, 12 63 Z"
        fill={handFill}
        stroke={stroke}
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      {/* Fine Hand Engraving Hatch Lines */}
      <g stroke={stroke} strokeWidth="0.6" opacity="0.55">
        <line x1="20" y1="54" x2="26" y2="62" />
        <line x1="25" y1="53" x2="31" y2="62" />
        <line x1="30" y1="53" x2="36" y2="62" />
        <line x1="36" y1="53" x2="41" y2="61" />
        <line x1="42" y1="53" x2="46" y2="60" />
      </g>
    </svg>
  );
}

/**
 * FEE SPLIT — 2. Buyback & Burn (Engraved Coin with Classical Flames)
 */
export function EngravedBurnFlameIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#65726C";
  const flameFill = active ? "#8CE5BE" : "#E1E6E3";
  const innerFlame = active ? "#3CC48D" : "#CFD6D2";
  return (
    <svg viewBox="0 0 88 76" fill="none" className="w-16 h-14" aria-hidden="true">
      {/* Coin Base */}
      <ellipse cx="44" cy="58" rx="22" ry="8" fill={active ? "#A7EBD0" : "#D6DDD9"} stroke={stroke} strokeWidth="1.1" />
      <ellipse cx="44" cy="54" rx="22" ry="8" fill={active ? "#E2F7EE" : "#EAEFED"} stroke={stroke} strokeWidth="1.1" />
      <ellipse cx="44" cy="54" rx="16" ry="5" fill="none" stroke={stroke} strokeWidth="0.7" strokeDasharray="2 2" />
      {/* Classical Engraved Flame */}
      <path
        d="M44 10 C51 20, 61 28, 59 42 C58 49, 52 54, 44 54 C35 54, 29 48, 29 40 C29 31, 35 26, 37 20 C39 24, 41 25, 42 22 C43 18, 43 14, 44 10 Z"
        fill={flameFill}
        stroke={stroke}
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path
        d="M44 26 C48 33, 52 38, 51 45 C50 49, 47 52, 44 52 C40 52, 37 48, 37 43 C37 38, 41 33, 44 26 Z"
        fill={innerFlame}
        stroke={stroke}
        strokeWidth="0.9"
      />
      {/* Rising Sparks */}
      <circle cx="33" cy="18" r="1.3" fill={stroke} opacity="0.6" />
      <circle cx="56" cy="21" r="1.5" fill={stroke} opacity="0.6" />
      <circle cx="50" cy="12" r="1.1" fill={stroke} opacity="0.5" />
    </svg>
  );
}

/**
 * FEE SPLIT — 3. Holder Rewards / Split (Engraved Laurel Wreath + Coin Stack)
 */
export function EngravedLaurelCoinsIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#56635D";
  const fill = active ? "#9AE6C4" : "#DCE3DF";
  const coinFill = active ? "#4BD199" : "#C7D0CC";
  return (
    <svg viewBox="0 0 88 76" fill="none" className="w-16 h-14" aria-hidden="true">
      {/* Left & Right Laurel Arcs */}
      <path d="M36 62 C18 56, 15 32, 30 16" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" />
      <path d="M52 62 C70 56, 73 32, 58 16" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" />
      {/* Left Laurel Leaves */}
      {[
        [27, 20, -35], [22, 29, -55], [20, 39, -75], [23, 49, -100], [30, 57, -125],
      ].map(([x, y, rot], i) => (
        <ellipse
          key={`l-${i}`}
          cx={x}
          cy={y}
          rx="6"
          ry="2.6"
          transform={`rotate(${rot} ${x} ${y})`}
          fill={fill}
          stroke={stroke}
          strokeWidth="0.85"
        />
      ))}
      {/* Right Laurel Leaves */}
      {[
        [61, 20, 35], [66, 29, 55], [68, 39, 75], [65, 49, 100], [58, 57, 125],
      ].map(([x, y, rot], i) => (
        <ellipse
          key={`r-${i}`}
          cx={x}
          cy={y}
          rx="6"
          ry="2.6"
          transform={`rotate(${rot} ${x} ${y})`}
          fill={fill}
          stroke={stroke}
          strokeWidth="0.85"
        />
      ))}
      {/* Central Coin Stack */}
      {[47, 40, 33, 26].map((cy) => (
        <g key={cy}>
          <path
            d={`M32 ${cy} L32 ${cy + 5} A12 4.5 0 0 0 56 ${cy + 5} L56 ${cy}`}
            fill={coinFill}
            stroke={stroke}
            strokeWidth="0.95"
          />
          <ellipse cx="44" cy={cy} rx="12" ry="4.5" fill={fill} stroke={stroke} strokeWidth="0.95" />
        </g>
      ))}
      <path d="M36 62 L44 65 L52 62" stroke={stroke} strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

/**
 * FEE SPLIT — 4. Custom / Another Wallet (Engraved Architect's Compass over Pie Chart)
 */
export function EngravedCompassPieIcon({ active = false }: { active?: boolean }) {
  const stroke = active ? "#0B3B2C" : "#56635D";
  const slice1 = active ? "#9AE6C4" : "#DFE5E2";
  const slice2 = active ? "#4BD199" : "#C4CECA";
  return (
    <svg viewBox="0 0 88 76" fill="none" className="w-16 h-14" aria-hidden="true">
      {/* Segmented Pie Circle */}
      <circle cx="44" cy="40" r="21" fill={slice1} stroke={stroke} strokeWidth="1.1" />
      <path d="M44 40 L44 19 A21 21 0 0 1 63.5 47.5 Z" fill={slice2} stroke={stroke} strokeWidth="1" />
      <line x1="44" y1="40" x2="29" y2="54.5" stroke={stroke} strokeWidth="0.95" />
      {/* Architect's Drafting Compass */}
      <circle cx="44" cy="18" r="3.2" fill="#F2F6F3" stroke={stroke} strokeWidth="1.2" />
      <line x1="44" y1="11" x2="44" y2="14.8" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M42.2 21 L28 59 L31.5 59.5 L44.4 23 Z" fill="#F2F6F3" stroke={stroke} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M45.8 21 L60 59 L56.5 59.5 L43.6 23 Z" fill={slice2} stroke={stroke} strokeWidth="1.1" strokeLinejoin="round" />
      {/* Compass Arc Bar */}
      <path d="M34 42 Q44 46 54 42" stroke={stroke} strokeWidth="1" fill="none" />
    </svg>
  );
}

/**
 * LIVE BANKNOTE TOKEN PREVIEW CARD (/create right sidebar — ala volta.family)
 */
export function BanknoteTokenPreviewCard({
  symbol,
  name,
  imageURI,
  openingMarketCapUsd,
  anchorSymbol,
  feePct,
}: {
  symbol: string;
  name: string;
  imageURI: string;
  openingMarketCapUsd: number;
  anchorSymbol: string;
  feePct: number;
}) {
  const cleanTicker = (symbol || "TICKER").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "TICKER";
  const microStrip = Array.from({ length: 7 })
    .map(() => cleanTicker)
    .join("  ·  ");

  return (
    <div className="relative p-1.5 border border-[#D1E3DA] bg-white shadow-[0_8px_24px_-16px_rgba(11,13,18,0.16)]">
      {/* Inner Banknote Border */}
      <div className="relative overflow-hidden border border-[#DCE8E2] bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#F4FBF7] px-4 py-3.5">
        {/* Top Micro-Text Ticker Border */}
        <div className="text-[7.5px] font-mono tracking-[0.22em] text-[#5B7B6E]/70 uppercase whitespace-nowrap overflow-hidden select-none border-b border-[#E5EFEA] pb-1 mb-3">
          {microStrip}
        </div>

        {/* Slowly Rotating Emerald Guilloché Rosette Behind Left Medallion */}
        <svg
          viewBox="0 0 220 220"
          fill="none"
          className="pointer-events-none absolute -left-10 top-1/2 -translate-y-1/2 w-56 h-56 opacity-60"
          aria-hidden="true"
        >
          <g stroke="#10B981" strokeWidth="0.6" strokeOpacity="0.48" className="meridian-spin-slow">
            {Array.from({ length: 18 }).map((_, i) => (
              <ellipse
                key={i}
                cx="110"
                cy="110"
                rx="98"
                ry="32"
                transform={`rotate(${i * 10} 110 110)`}
              />
            ))}
            <circle cx="110" cy="110" r="82" stroke="#059669" strokeDasharray="2 3" />
            <circle cx="110" cy="110" r="60" stroke="#0B0D12" strokeOpacity="0.22" />
          </g>
        </svg>

        {/* Main Banknote Content Row */}
        <div className="relative z-10 flex items-center gap-4">
          {/* Left Circular Engraved Medallion */}
          <div className="shrink-0 relative w-20 h-20 rounded-full p-1 bg-white border border-[#C6DDD1] shadow-inner flex items-center justify-center">
            {imageURI ? (
              <TokenAvatar symbol={cleanTicker} imageURI={imageURI} size="lg" />
            ) : (
              <div className="w-full h-full rounded-full bg-[#0B0D12] border-2 border-[#10B981]/60 flex items-center justify-center shadow-inner">
                <svg viewBox="0 0 40 40" className="w-10 h-10" fill="none">
                  <circle cx="20" cy="20" r="12" stroke="#FFFFFF" strokeWidth="1.5" />
                  <ellipse cx="20" cy="20" rx="5.5" ry="12" stroke="#FFFFFF" strokeWidth="1.2" className="meridian-orbit-ring" />
                  <line x1="8" y1="20" x2="32" y2="20" stroke="#FFFFFF" strokeWidth="1.15" />
                  <circle cx="20" cy="20" r="2.3" fill="#10B981" className="meridian-pulse-dot" />
                </svg>
              </div>
            )}
          </div>

          {/* Right Banknote Denomination & Pair */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold tracking-[0.12em] text-[#059669] uppercase truncate">
                ${cleanTicker}
              </span>
              <span className="font-serif italic text-xs text-[#64748B] shrink-0">New</span>
            </div>
            <div className="text-sm font-semibold text-[#0B0D12] truncate mt-0.5">
              {name || "Your token"}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="font-serif text-3xl leading-none tracking-tight text-[#0B0D12] tabular-nums">
                {formatUsd(openingMarketCapUsd)}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-lg font-light text-[#94A3B8]">/</span>
                <StockBadge symbol={anchorSymbol} size="sm" />
              </div>
            </div>
            <div className="text-[10px] text-[#64748B] mt-1">Opening market cap</div>
          </div>
        </div>

        {/* Bottom Animated Shimmer Progress & Fee Strip */}
        <div className="relative z-10 mt-4 flex items-center gap-2.5">
          <div className="flex-1 h-1.5 bg-[#E6EFEA] overflow-hidden">
            <div className="h-full w-full bg-gradient-to-r from-[#0B0D12] via-[#10B981] to-[#059669] meridian-shimmer-bar" />
          </div>
          <span className="text-[10px] font-mono font-semibold text-[#0B0D12] shrink-0">
            {feePct}% fee
          </span>
        </div>

        {/* Bottom Micro-Text Ticker Border */}
        <div className="text-[7.5px] font-mono tracking-[0.22em] text-[#5B7B6E]/70 uppercase whitespace-nowrap overflow-hidden select-none border-t border-[#E5EFEA] pt-1 mt-2.5">
          {microStrip}
        </div>
      </div>
    </div>
  );
}
