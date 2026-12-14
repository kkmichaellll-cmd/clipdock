import { Video } from 'lucide-react'

export function Brand({ name, size = 25 }: { name: string; size?: number }) {
  const draw: Record<string, React.ReactNode> = {
    X: (
      <>
        <rect width="32" height="32" rx="8" fill="#131319" />
        <path
          d="M7 6.5h6.1l4.8 6.5 5.5-6.5h2.1l-6.6 7.8 7.2 11.2h-6L14.5 18 8 25.5H6l7.5-8.9zM10 8.1l10.9 15.8h2.3L12.1 8.1z"
          fill="white"
          fillRule="evenodd"
        />
      </>
    ),
    TikTok: (
      <>
        <rect width="32" height="32" rx="8" fill="#111119" />
        {['#27faf8', '#ff2957', 'white'].map((fill, i) => (
          <path
            key={i}
            fill={fill}
            transform={['translate(-.9 -.8)', 'translate(.85 .8)', ''][i]}
            d="M17 5.5h3.6c.3 3.1 2 5.2 5.1 5.6v3.7c-2-.1-3.7-.7-5.1-1.9v7.2a6.8 6.8 0 11-6.9-6.9v3.9a3 3 0 103.3 3z"
          />
        ))}
      </>
    ),
    Instagram: (
      <>
        <defs>
          <radialGradient id="ig" cx=".25" cy="1.03" r="1.16">
            <stop stopColor="#ffd358" />
            <stop offset=".42" stopColor="#ff3d44" />
            <stop offset=".74" stopColor="#d620a4" />
            <stop offset="1" stopColor="#6644e8" />
          </radialGradient>
        </defs>
        <rect width="32" height="32" rx="8.4" fill="url(#ig)" />
        <g fill="none" stroke="white" strokeWidth="2.3">
          <rect x="5.7" y="5.7" width="20.6" height="20.6" rx="6" />
          <circle cx="16" cy="16" r="5" />
        </g>
        <circle cx="22.3" cy="9.8" r="1.4" fill="white" />
      </>
    ),
    Facebook: (
      <>
        <rect width="32" height="32" rx="9" fill="#1877f2" />
        <path
          fill="white"
          d="M18.7 32V19h4.1l.7-5h-4.8v-2.8q0-2.7 2.8-2.7H24V4q-2.1-.4-4.2-.4-6.9 0-6.9 7V14H9v5h3.9v13z"
        />
      </>
    ),
    YouTube: (
      <>
        <rect y="5" width="32" height="22" rx="6" fill="red" />
        <path d="M13 10.5v11l9-5.5z" fill="white" />
      </>
    ),
  }
  return draw[name] ? (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
      {draw[name]}
    </svg>
  ) : (
    <Video size={size - 4} />
  )
}

export function Artwork() {
  return (
    <svg className="art" viewBox="0 0 360 172" aria-hidden="true">
      <defs>
        <linearGradient id="fold" x1=".2" y1=".1" x2=".84" y2="1">
          <stop stopColor="#a78aff" />
          <stop offset=".49" stopColor="#7a51ef" />
          <stop offset="1" stopColor="#4323c2" />
        </linearGradient>
        <linearGradient id="front" x1=".46" y1="0" x2=".56" y2="1">
          <stop stopColor="#e5dcff" />
          <stop offset="1" stopColor="#ad91ff" />
        </linearGradient>
        <linearGradient id="tile" x2="0" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#f6f4ff" />
        </linearGradient>
        <filter id="blur" x="-80%" y="-100%" width="260%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id="shadow" x="-80%" y="-80%" width="260%" height="280%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#3d258b" floodOpacity=".16" />
        </filter>
        <filter id="s" x="-80%" y="-80%" width="260%" height="280%">
          <feDropShadow dx="0" dy="3" stdDeviation="2" floodColor="#4822bc" floodOpacity=".25" />
        </filter>
      </defs>
      <ellipse cx="184" cy="148" rx="73" ry="8" fill="#ab94f4" opacity=".38" filter="url(#blur)" />
      <g fill="none" stroke="#bfaaff" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="4 6">
        <path d="M36 114Q59 134 125 113M96 51Q105 77 150 82M270 45Q228 52 208 93M305 105Q276 121 234 113" />
      </g>
      <g fill="#ad8aff">
        <path d="M152 15q1 8 8 9-7 1-8 8-2-7-9-8 7-1 9-9M317 43q1 6 6 7-5 1-6 6-1-5-6-6 5-1 6-7M83 115q1 7 7 8-6 1-7 7-1-6-7-7 6-1 7-8" />
        <circle cx="38" cy="58" r="2.7" />
        <circle cx="230" cy="26" r="3.3" />
        <circle cx="271" cy="137" r="2.3" />
      </g>
      {(
        [
          ['TikTok', 94, 41, -13, 44],
          ['Instagram', 42, 103, -12, 46],
          ['X', 270, 43, 13, 40],
          ['Facebook', 312, 103, 12, 38],
        ] as const
      ).map(([name, x, y, angle, w]) => (
        <g key={name} transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}>
          <rect
            filter="url(#shadow)"
            x={-w * 0.63}
            y={-w * 0.63}
            width={w * 1.26}
            height={w * 1.26}
            rx="14"
            fill="url(#tile)"
            stroke="white"
            strokeWidth="2"
          />
          <g transform={'translate(' + -w * 0.46 + ' ' + -w * 0.46 + ')'}>
            <Brand name={name} size={w * 0.92} />
          </g>
        </g>
      ))}
      <g transform="translate(113,28) rotate(-6 70 66)">
        <path
          d="M6 59Q5 49 16 49H47Q51 49 57 58H117Q128 58 130 69L135 109Q136 120 124 120H23Q12 120 11 109Z"
          fill="url(#fold)"
          stroke="#855bea"
          strokeWidth="2"
        />
        <g filter="url(#shadow)">
          <rect
            x="36"
            y="9"
            width="79"
            height="87"
            rx="17"
            transform="rotate(17 72 65)"
            fill="#c3b0ff"
            stroke="white"
            strokeWidth="2"
          />
          <rect
            x="24"
            y="7"
            width="77"
            height="87"
            rx="15"
            transform="rotate(-6 62 50)"
            fill="url(#tile)"
            stroke="white"
            strokeWidth="2"
          />
        </g>
        <g transform="rotate(6 64 48)" filter="url(#s)">
          <path
            d="M57 25Q57 21 61 21H71Q75 21 75 25V45H86Q91 45 88 50L69 69Q66 72 63 69L44 50Q40 45 46 45H57Z"
            fill="url(#fold)"
          />
        </g>
        <path
          d="M16 83Q17 74 29 74H127Q141 74 139 85L131 114Q129 123 119 123H22Q12 123 13 113Z"
          fill="#8665e6"
        />
        <path
          d="M16 81Q17 72 29 72H127Q141 72 139 83L131 111Q129 120 119 120H22Q12 120 13 110Z"
          fill="url(#front)"
          stroke="#f4efff"
          strokeWidth="1.7"
        />
        <rect x="56" y="91" width="35" height="7" rx="3.5" fill="#9575ec" />
        <rect x="56" y="92" width="35" height="5" rx="2.5" fill="#f7f4ff" />
      </g>
    </svg>
  )
}
