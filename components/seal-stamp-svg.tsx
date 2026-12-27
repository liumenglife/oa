"use client";

import {
  computeCircularSealTopChars,
  normalizeSealColor,
  type SealSnapshot,
} from "@/lib/seals";

type SealStampSvgProps = {
  seal: Pick<
    SealSnapshot,
    "sealType" | "topText" | "centerText" | "bottomCode" | "color" | "name"
  >;
  /** 渲染像素尺寸（宽=高），默认 152px */
  size?: number;
  className?: string;
};

/**
 * 标准五角星 SVG 路径点（中心 (100, 98)，外半径 26，内半径 10.2）
 */
const STAR_POINTS = (() => {
  const cx = 100;
  const cy = 98;
  const outerR = 26;
  const innerR = 10.2;
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = ((i * 36 - 90) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(" ");
})();

function renderPersonalSquareSeal(
  text: string,
  color: string,
  size: number,
  label: string,
  className?: string,
) {
  const rawChars = Array.from(text.trim() || "印章");
  const padded =
    rawChars.length === 3
      ? [...rawChars, "印"]
      : rawChars.length === 1
        ? [rawChars[0], "印"]
        : rawChars.slice(0, 4);

  const isFour = padded.length === 4;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 140"
      className={className ? `seal-stamp-svg ${className}` : "seal-stamp-svg"}
      role="img"
      aria-label={label}
    >
      <rect
        x="8"
        y="8"
        width="124"
        height="124"
        rx="6"
        fill="none"
        stroke={color}
        strokeWidth="5.5"
      />
      <rect
        x="15"
        y="15"
        width="110"
        height="110"
        rx="3"
        fill="none"
        stroke={color}
        strokeWidth="1.4"
        opacity="0.7"
      />
      {isFour ? (
        <g
          fill={color}
          fontFamily="'SimSun', 'Songti SC', 'STSong', serif"
          fontWeight="700"
          fontSize="40"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {/* 传统印章顺序：右上、右下、左上、左下 */}
          <text x="93" y="48">
            {padded[0]}
          </text>
          <text x="93" y="94">
            {padded[1]}
          </text>
          <text x="47" y="48">
            {padded[2]}
          </text>
          <text x="47" y="94">
            {padded[3]}
          </text>
        </g>
      ) : (
        <g
          fill={color}
          fontFamily="'SimSun', 'Songti SC', 'STSong', serif"
          fontWeight="700"
          fontSize="44"
          textAnchor="middle"
          dominantBaseline="central"
        >
          <text x="70" y="48">
            {padded[0]}
          </text>
          <text x="70" y="96">
            {padded[1]}
          </text>
        </g>
      )}
    </svg>
  );
}

export function SealStampSvg({ seal, size = 152, className }: SealStampSvgProps) {
  const color = normalizeSealColor(seal.color);
  const label = `${seal.name || seal.topText} 电子印章`;

  if (seal.sealType === "personal") {
    return renderPersonalSquareSeal(seal.centerText || seal.topText, color, size, label, className);
  }

  const { chars, fontSize } = computeCircularSealTopChars(seal.topText);
  const centerText = seal.centerText.trim();
  const centerFontSize =
    centerText.length >= 10 ? 11.5 : centerText.length >= 8 ? 13 : centerText.length >= 6 ? 14.5 : 16;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={className ? `seal-stamp-svg ${className}` : "seal-stamp-svg"}
      role="img"
      aria-label={label}
    >
      {/* 外环粗红圈与精致细内圈 */}
      <circle cx="100" cy="100" r="92" fill="none" stroke={color} strokeWidth="5.2" />
      <circle
        cx="100"
        cy="100"
        r="85"
        fill="none"
        stroke={color}
        strokeWidth="1.2"
        opacity="0.65"
      />

      {/* 上半圆弧形环排机构主体名称 */}
      <g
        fill={color}
        fontFamily="'SimSun', 'Songti SC', 'STSong', 'FangSong', serif"
        fontWeight="700"
        fontSize={fontSize}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {chars.map((item, idx) => (
          <text
            key={`${item.char}-${idx}`}
            x={item.x}
            y={item.y}
            transform={`rotate(${item.angleDeg}, ${item.x}, ${item.y})`}
          >
            {item.char}
          </text>
        ))}
      </g>

      {/* 中心标准红色五角星 */}
      <polygon points={STAR_POINTS} fill={color} />

      {/* 下半部水平横排部门/专用章副标题 */}
      {centerText ? (
        <text
          x="100"
          y="148"
          fill={color}
          fontFamily="'SimSun', 'Songti SC', 'STSong', serif"
          fontWeight="700"
          fontSize={centerFontSize}
          textAnchor="middle"
          dominantBaseline="central"
          letterSpacing={centerText.length <= 5 ? "1.5" : "0.4"}
        >
          {centerText}
        </text>
      ) : null}

      {/* 最底部防伪编码 */}
      {seal.bottomCode.trim() ? (
        <text
          x="100"
          y="172"
          fill={color}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontWeight="600"
          fontSize="8.8"
          textAnchor="middle"
          dominantBaseline="central"
          letterSpacing="1.1"
          opacity="0.88"
        >
          {seal.bottomCode.trim()}
        </text>
      ) : null}
    </svg>
  );
}
