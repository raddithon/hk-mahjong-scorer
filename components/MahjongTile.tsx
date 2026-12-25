import { TILE_META, type HkTileId } from '@/lib/hkTiles';

export type MahjongTileSize = 'sm' | 'md' | 'palette';

interface MahjongTileProps {
  tileId: HkTileId;
  size?: MahjongTileSize;
  faceDown?: boolean;
}

const PIN_BLUE = '#0369a1';
const PIN_GREEN = '#15803d';
const PIN_RED = '#dc2626';
const INK_DARK = '#111827';
const FRAME_BLUE = '#1d4ed8';
const IVORY = '#fdf8eb';
const SERIF_FONT =
  '"PingFang TC", "Noto Serif TC", "Songti TC", Georgia, serif';
const WAN_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

function PinCircle({
  cx,
  cy,
  r,
  color,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
}) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.68} fill={IVORY} />
      <circle cx={cx} cy={cy} r={r * 0.5} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.19} fill={IVORY} />
    </g>
  );
}

function PinSvg({ rank }: { rank: number }) {
  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      {rank === 1 && (
        <g>
          <circle cx="18" cy="24" r="13.5" fill={PIN_BLUE} />
          <circle cx="18" cy="24" r="11" fill={IVORY} />
          <circle cx="18" cy="24" r="10.2" fill={PIN_GREEN} opacity="0.16" />
          <circle cx="18" cy="15.2" r="1.45" fill={PIN_GREEN} />
          <circle cx="18" cy="32.8" r="1.45" fill={PIN_GREEN} />
          <circle cx="9.2" cy="24" r="1.45" fill={PIN_BLUE} />
          <circle cx="26.8" cy="24" r="1.45" fill={PIN_BLUE} />
          <circle cx="11.8" cy="17.8" r="1.45" fill={PIN_RED} />
          <circle cx="24.2" cy="17.8" r="1.45" fill={PIN_RED} />
          <circle cx="11.8" cy="30.2" r="1.45" fill={PIN_RED} />
          <circle cx="24.2" cy="30.2" r="1.45" fill={PIN_RED} />
          <circle cx="18" cy="24" r="6.4" fill={PIN_GREEN} />
          <circle cx="18" cy="24" r="4.8" fill={IVORY} />
          <circle cx="18" cy="24" r="3.6" fill={PIN_RED} />
          <circle cx="18" cy="24" r="1.25" fill={IVORY} />
        </g>
      )}
      {rank === 2 && (
        <>
          <PinCircle cx={18} cy={14} r={6.4} color={PIN_GREEN} />
          <PinCircle cx={18} cy={34} r={6.4} color={PIN_BLUE} />
        </>
      )}
      {rank === 3 && (
        <>
          <PinCircle cx={10} cy={12} r={5.2} color={PIN_BLUE} />
          <PinCircle cx={18} cy={24} r={5.2} color={PIN_RED} />
          <PinCircle cx={26} cy={36} r={5.2} color={PIN_GREEN} />
        </>
      )}
      {rank === 4 && (
        <>
          <PinCircle cx={10.5} cy={13} r={5.5} color={PIN_BLUE} />
          <PinCircle cx={25.5} cy={13} r={5.5} color={PIN_GREEN} />
          <PinCircle cx={10.5} cy={35} r={5.5} color={PIN_GREEN} />
          <PinCircle cx={25.5} cy={35} r={5.5} color={PIN_BLUE} />
        </>
      )}
      {rank === 5 && (
        <>
          <PinCircle cx={9.5} cy={12} r={5} color={PIN_BLUE} />
          <PinCircle cx={26.5} cy={12} r={5} color={PIN_GREEN} />
          <PinCircle cx={18} cy={24} r={5} color={PIN_RED} />
          <PinCircle cx={9.5} cy={36} r={5} color={PIN_GREEN} />
          <PinCircle cx={26.5} cy={36} r={5} color={PIN_BLUE} />
        </>
      )}
      {rank === 6 && (
        <>
          <PinCircle cx={11} cy={11.5} r={4.8} color={PIN_GREEN} />
          <PinCircle cx={25} cy={11.5} r={4.8} color={PIN_GREEN} />
          <PinCircle cx={11} cy={25} r={4.8} color={PIN_RED} />
          <PinCircle cx={25} cy={25} r={4.8} color={PIN_RED} />
          <PinCircle cx={11} cy={36.5} r={4.8} color={PIN_RED} />
          <PinCircle cx={25} cy={36.5} r={4.8} color={PIN_RED} />
        </>
      )}
      {rank === 7 && (
        <>
          <PinCircle cx={9} cy={9.5} r={4.2} color={PIN_GREEN} />
          <PinCircle cx={18} cy={12.5} r={4.2} color={PIN_GREEN} />
          <PinCircle cx={27} cy={15.5} r={4.2} color={PIN_GREEN} />
          <PinCircle cx={11} cy={26} r={4.6} color={PIN_RED} />
          <PinCircle cx={25} cy={26} r={4.6} color={PIN_RED} />
          <PinCircle cx={11} cy={37.5} r={4.6} color={PIN_RED} />
          <PinCircle cx={25} cy={37.5} r={4.6} color={PIN_RED} />
        </>
      )}
      {rank === 8 && (
        <>
          {[9.5, 19, 28.5, 38].map((y) => (
            <g key={y}>
              <PinCircle cx={11} cy={y} r={4.2} color={PIN_BLUE} />
              <PinCircle cx={25} cy={y} r={4.2} color={PIN_BLUE} />
            </g>
          ))}
        </>
      )}
      {rank === 9 && (
        <>
          {[8.5, 18, 27.5].map((x) => (
            <g key={x}>
              <PinCircle cx={x} cy={11} r={4.1} color={PIN_BLUE} />
              <PinCircle cx={x} cy={24} r={4.1} color={PIN_RED} />
              <PinCircle cx={x} cy={37} r={4.1} color={PIN_GREEN} />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}

function SouStick({
  x,
  y,
  h,
  color,
  rotate = 0,
  w = 4.4,
}: {
  x: number;
  y: number;
  h: number;
  color: string;
  rotate?: number;
  w?: number;
}) {
  const slim = w < 4;
  const flare = slim ? 0.3 : 0.5;
  const jointH = slim ? 2.0 : 2.3;
  const gapH = slim ? 0.85 : 1;
  const shineX = x - w * 0.14;

  return (
    <g transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}>
      <rect
        x={x - w / 2}
        y={y - h / 2}
        width={w}
        height={h}
        rx={w / 2}
        fill={color}
      />
      <rect
        x={x - w / 2 - flare}
        y={y - jointH / 2}
        width={w + flare * 2}
        height={jointH}
        rx={slim ? 0.8 : 1}
        fill={color}
      />
      <line
        x1={x - w / 2 + 0.35}
        y1={y}
        x2={x + w / 2 - 0.35}
        y2={y}
        stroke={IVORY}
        strokeWidth={gapH}
        strokeLinecap="round"
      />
      <line
        x1={shineX}
        y1={y - h / 2 + 2}
        x2={shineX}
        y2={y - jointH / 2 - 0.75}
        stroke="#ffffff"
        strokeWidth={slim ? 0.55 : 0.7}
        strokeLinecap="round"
        opacity="0.45"
      />
      <line
        x1={shineX}
        y1={y + jointH / 2 + 0.75}
        x2={shineX}
        y2={y + h / 2 - 2}
        stroke="#ffffff"
        strokeWidth={slim ? 0.55 : 0.7}
        strokeLinecap="round"
        opacity="0.45"
      />
    </g>
  );
}

function SparrowSvg() {
  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      <rect x="6" y="38.5" width="24" height="2.8" rx="1.4" fill={PIN_GREEN} />
      <path
        d="M16 28 C11 32, 7.5 36.5, 8 42.5 C10.5 39.5, 13.5 36, 17 31.5 Z"
        fill={PIN_GREEN}
      />
      <path
        d="M17.5 29.5 C14.5 34.5, 12 38.5, 13.2 43.5 C15.2 40.2, 17.5 36, 19.5 31 Z"
        fill={PIN_RED}
      />
      <path
        d="M19.5 29.5 C19.5 34.5, 18.5 38.5, 19.8 42.5 C21.2 38.5, 21.8 34.5, 21.5 29.5 Z"
        fill={PIN_GREEN}
      />
      <path
        d="M18 33 L17.5 38.8 M21.5 33 L21.8 38.8"
        stroke="#b91c1c"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <ellipse
        cx="19.5"
        cy="25.5"
        rx="7.2"
        ry="8.5"
        transform="rotate(-12 19.5 25.5)"
        fill={PIN_GREEN}
      />
      <ellipse
        cx="21.2"
        cy="26.8"
        rx="3.8"
        ry="5.5"
        transform="rotate(-10 21.2 26.8)"
        fill="#fef3c7"
        opacity="0.9"
      />
      <path
        d="M13 23.5 C14 19.5, 19.5 19.5, 21 25 C18.5 28.5, 14 27.5, 13 23.5 Z"
        fill={PIN_BLUE}
      />
      <path
        d="M14.2 23.8 C15.5 21.5, 18.2 21.8, 19.5 24.8"
        stroke="#fef3c7"
        strokeWidth="1.1"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="20.5" cy="13.5" r="4.8" fill={PIN_GREEN} />
      <path d="M18.2 9.4 C17.5 6.2, 20.8 6.5, 20.2 9.2" fill={PIN_RED} />
      <path d="M24.8 12.2 L29.5 13.8 L24.6 15.2 Z" fill={PIN_RED} />
      <circle cx="21.8" cy="12.9" r="1.2" fill={INK_DARK} />
      <circle cx="22.1" cy="12.6" r="0.38" fill="#ffffff" />
      <circle cx="22.5" cy="20.5" r="1.6" fill={PIN_RED} />
    </svg>
  );
}

function SouSvg({ rank }: { rank: number }) {
  if (rank === 1) return <SparrowSvg />;
  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      {rank === 2 && (
        <>
          <SouStick x={18} y={14} h={16} color={PIN_GREEN} />
          <SouStick x={18} y={34} h={16} color={PIN_GREEN} />
        </>
      )}
      {rank === 3 && (
        <>
          <SouStick x={18} y={14} h={16} color={PIN_GREEN} />
          <SouStick x={11} y={34} h={16} color={PIN_GREEN} />
          <SouStick x={25} y={34} h={16} color={PIN_GREEN} />
        </>
      )}
      {rank === 4 && (
        <>
          <SouStick x={11} y={14} h={15.5} color={PIN_BLUE} />
          <SouStick x={25} y={14} h={15.5} color={PIN_GREEN} />
          <SouStick x={11} y={34} h={15.5} color={PIN_GREEN} />
          <SouStick x={25} y={34} h={15.5} color={PIN_BLUE} />
        </>
      )}
      {rank === 5 && (
        <>
          <SouStick x={10} y={14} h={14} color={PIN_GREEN} />
          <SouStick x={26} y={14} h={14} color={PIN_BLUE} />
          <SouStick x={18} y={24} h={14} color={PIN_RED} />
          <SouStick x={10} y={34} h={14} color={PIN_BLUE} />
          <SouStick x={26} y={34} h={14} color={PIN_GREEN} />
        </>
      )}
      {rank === 6 && (
        <>
          {[9.5, 18, 26.5].map((x) => (
            <g key={x}>
              <SouStick x={x} y={14.5} h={15} color={PIN_GREEN} />
              <SouStick x={x} y={33.5} h={15} color={PIN_GREEN} />
            </g>
          ))}
        </>
      )}
      {rank === 7 && (
        <>
          <SouStick x={18} y={10} h={11} color={PIN_RED} />
          {[9.5, 18, 26.5].map((x) => (
            <g key={x}>
              <SouStick x={x} y={24.5} h={11.5} color={PIN_GREEN} />
              <SouStick x={x} y={38.5} h={11.5} color={PIN_GREEN} />
            </g>
          ))}
        </>
      )}
      {rank === 8 && (
        <>
          <SouStick x={6.2} y={13.7} h={15} w={3.2} color={PIN_GREEN} />
          <SouStick x={13.05} y={13.7} h={16.4} w={3.2} color={PIN_GREEN} rotate={-26.6} />
          <SouStick x={22.95} y={13.7} h={16.4} w={3.2} color={PIN_GREEN} rotate={26.6} />
          <SouStick x={29.8} y={13.7} h={15} w={3.2} color={PIN_GREEN} />
          <SouStick x={6.2} y={34.3} h={15} w={3.2} color={PIN_GREEN} />
          <SouStick x={13.05} y={34.3} h={16.4} w={3.2} color={PIN_GREEN} rotate={26.6} />
          <SouStick x={22.95} y={34.3} h={16.4} w={3.2} color={PIN_GREEN} rotate={-26.6} />
          <SouStick x={29.8} y={34.3} h={15} w={3.2} color={PIN_GREEN} />
        </>
      )}
      {rank === 9 && (
        <>
          {[10.5, 24, 37.5].map((y) => (
            <g key={y}>
              <SouStick x={9.5} y={y} h={11} color={PIN_GREEN} />
              <SouStick x={18} y={y} h={11} color={PIN_RED} />
              <SouStick x={26.5} y={y} h={11} color={PIN_BLUE} />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}

function WanSvg({ rank }: { rank: number }) {
  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      <text
        x="18"
        y="20"
        textAnchor="middle"
        fontSize="19"
        fontWeight="900"
        fill={INK_DARK}
        fontFamily={SERIF_FONT}
      >
        {WAN_NUMS[rank]}
      </text>
      <text
        x="18"
        y="40"
        textAnchor="middle"
        fontSize="19"
        fontWeight="900"
        fill={PIN_RED}
        fontFamily={SERIF_FONT}
      >
        萬
      </text>
    </svg>
  );
}

function HonorSvg({ tileId }: { tileId: HkTileId }) {
  if (tileId === 'z7') {
    return (
      <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
        <rect
          x="5.5"
          y="6"
          width="25"
          height="36"
          rx="2.5"
          fill="none"
          stroke={FRAME_BLUE}
          strokeWidth="2.3"
        />
        <rect
          x="9.2"
          y="9.7"
          width="17.6"
          height="28.6"
          rx="1.2"
          fill="none"
          stroke={FRAME_BLUE}
          strokeWidth="1"
        />
        <path
          d="M5.5 11.5 L11 11.5 M25 11.5 L30.5 11.5 M5.5 36.5 L11 36.5 M25 36.5 L30.5 36.5"
          stroke={FRAME_BLUE}
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  const char = TILE_META[tileId].topText;
  const fill =
    tileId === 'z5' ? PIN_RED : tileId === 'z6' ? PIN_GREEN : INK_DARK;

  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      <text
        x="18"
        y="25"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={tileId === 'z5' ? '26' : '24'}
        fontWeight="900"
        fill={fill}
        fontFamily={SERIF_FONT}
      >
        {char}
      </text>
    </svg>
  );
}

function FlowerIcon({ rank, isSeason }: { rank: number; isSeason: boolean }) {
  const color = isSeason ? '#e11d48' : rank === 1 || rank === 4 ? PIN_BLUE : PIN_GREEN;
  if (isSeason) {
    if (rank === 1) {
      return (
        <g transform="translate(18 37)">
          {[0, 72, 144, 216, 288].map((deg) => (
            <circle
              key={deg}
              cx={0}
              cy={-3.6}
              r={2.5}
              fill={color}
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="1.9" fill="#f59e0b" />
        </g>
      );
    }
    if (rank === 2) {
      return (
        <g transform="translate(18 37)">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="0"
              y1="-4.4"
              x2="0"
              y2="-6.5"
              stroke="#ea580c"
              strokeWidth="1.5"
              strokeLinecap="round"
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="3.4" fill="#ea580c" />
        </g>
      );
    }
    if (rank === 3) {
      return (
        <g transform="translate(18 37)">
          <path
            d="M0 -6.2 C3.8 -3.5, 5.2 0.8, 0 4.2 C-5.2 0.8, -3.8 -3.5, 0 -6.2 Z"
            fill={color}
          />
          <line
            x1="0"
            y1="-3.5"
            x2="0"
            y2="6.5"
            stroke="#9f1239"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      );
    }
    return (
      <g transform="translate(18 37)" stroke={color} strokeWidth="1.4" strokeLinecap="round">
        <line x1="0" y1="-6" x2="0" y2="6" />
        <line x1="-5.2" y1="-3" x2="5.2" y2="3" />
        <line x1="-5.2" y1="3" x2="5.2" y2="-3" />
      </g>
    );
  }

  if (rank === 1) {
    return (
      <g transform="translate(18 37)">
        {[0, 72, 144, 216, 288].map((deg) => (
          <circle
            key={deg}
            cx={0}
            cy={-3.5}
            r={2.3}
            fill="none"
            stroke={color}
            strokeWidth="1.4"
            transform={`rotate(${deg})`}
          />
        ))}
        <circle cx="0" cy="0" r="1.5" fill="#f59e0b" />
      </g>
    );
  }
  if (rank === 2) {
    return (
      <g transform="translate(18 37)" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round">
        <path d="M0 5.5 C-1 0, -4 -2.5, -5.5 -4.5" />
        <path d="M0 5.5 C1 -0.5, 4 -3, 5.5 -4.5" />
        <path d="M0 5.5 C0 -1, 0 -4.5, 0 -6" />
        <circle cx="0" cy="-2" r="1.7" fill={PIN_BLUE} stroke="none" />
      </g>
    );
  }
  if (rank === 3) {
    return (
      <g transform="translate(18 37)">
        <line x1="0" y1="-6" x2="0" y2="6" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M0 0 C-3.5 -2, -5.5 -1, -6.5 1.5 C-3.5 1.5, -1.5 1, 0 0 Z" fill={color} />
        <path d="M0 -2 C3.5 -4, 5.5 -3, 6.5 -0.5 C3.5 -0.5, 1.5 -1, 0 -2 Z" fill={color} />
      </g>
    );
  }
  return (
    <g transform="translate(18 37)">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <ellipse
          key={deg}
          cx="0"
          cy="-3.8"
          rx="1.2"
          ry="2.6"
          fill={color}
          transform={`rotate(${deg})`}
        />
      ))}
      <circle cx="0" cy="0" r="1.9" fill="#f59e0b" />
    </g>
  );
}

function FlowerSvg({ tileId }: { tileId: HkTileId }) {
  const meta = TILE_META[tileId];
  const isSeason = meta.group === 'season';
  const numColor = isSeason ? PIN_RED : PIN_BLUE;
  const textColor = isSeason ? PIN_RED : PIN_GREEN;

  return (
    <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
      <text
        x="7"
        y="11"
        fontSize="9.5"
        fontWeight="900"
        fill={numColor}
        fontFamily="system-ui, sans-serif"
      >
        {meta.rank}
      </text>
      <text
        x="20"
        y="22.5"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="17.5"
        fontWeight="900"
        fill={textColor}
        fontFamily={SERIF_FONT}
      >
        {meta.topText}
      </text>
      <FlowerIcon rank={meta.rank} isSeason={isSeason} />
    </svg>
  );
}

export function MahjongTile({
  tileId,
  size = 'md',
  faceDown = false,
}: MahjongTileProps) {
  const sizeCls =
    size === 'sm'
      ? 'h-[42px] w-[30px] rounded-[5px]'
      : size === 'palette'
      ? 'aspect-[3/4] w-full max-w-[40px] rounded-[5px]'
      : 'h-[52px] w-[38px] rounded-[6px]';

  if (faceDown) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-emerald-400/50 border-b-[3.5px] border-b-emerald-950 bg-gradient-to-b from-emerald-500 via-emerald-600 to-emerald-700 p-[2px] shadow-[0_2px_4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.28)] ${sizeCls}`}
      >
        <svg viewBox="0 0 36 48" className="h-full w-full" aria-hidden="true">
          <rect
            x="4"
            y="4"
            width="28"
            height="40"
            rx="3"
            fill="none"
            stroke="#a7f3d0"
            strokeWidth="1.2"
            opacity="0.35"
          />
          <path
            d="M18 11 L25 24 L18 37 L11 24 Z"
            fill="none"
            stroke="#a7f3d0"
            strokeWidth="1.2"
            opacity="0.28"
          />
        </svg>
      </span>
    );
  }

  const suit = tileId[0];
  const rank = Number(tileId[1]);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-stone-300/95 border-b-[3.5px] border-b-emerald-700 bg-gradient-to-b from-[#fffdf7] via-[#fdf8eb] to-[#f1ead6] p-[1px] shadow-[0_2px_4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.95)] ${sizeCls}`}
    >
      {suit === 'm' && <WanSvg rank={rank} />}
      {suit === 'p' && <PinSvg rank={rank} />}
      {suit === 's' && <SouSvg rank={rank} />}
      {suit === 'z' && <HonorSvg tileId={tileId} />}
      {suit === 'f' && <FlowerSvg tileId={tileId} />}
    </span>
  );
}
