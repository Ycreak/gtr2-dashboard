const Wheel = ({ cx }: { cx: number }) => (
  <g transform={`translate(${cx} 91)`}>
    <circle r="17" fill="#0e0c08" />
    <g className="xmas-wheel">
      <circle r="13" fill="#26221b" />
      <circle r="7.5" fill="#cfc6b4" />
      <path d="M0 -7.5V7.5M-7.5 0H7.5" stroke="#4a4436" strokeWidth="2.2" />
    </g>
  </g>
);

/** A vintage touring car bringing the tree home, driving past now and then. */
export const TreeDelivery = () => (
  <div className="xmas-road" aria-hidden="true">
    <svg className="xmas-car" viewBox="0 0 290 108">
      <defs>
        <linearGradient id="xmas-beam">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path d="M202 66L290 52V102L202 76Z" fill="url(#xmas-beam)" />

      {/* Snow thrown up by the rear wheel */}
      <g fill="#f5f9fc">
        <circle className="xmas-spray" cx="34" cy="100" r="4" />
        <circle className="xmas-spray" cx="30" cy="97" r="3" />
        <circle className="xmas-spray" cx="36" cy="94" r="2.4" />
      </g>

      {/* Tree, strapped down trunk first */}
      <rect x="136" y="14" width="20" height="7" rx="1.5" fill="#7a5230" />
      <g fill="#2f7d46">
        <path d="M142 2Q137 17 142 32L94 17Z" />
        <path d="M118 4Q113 17 118 30L70 17Z" fill="#379052" />
        <path d="M94 6Q89 17 94 28L44 17Z" />
      </g>
      <circle cx="131" cy="12" r="3" fill="#e0b54a" />
      <circle cx="124" cy="23" r="3" fill="#d4472e" />
      <circle cx="106" cy="12" r="2.8" fill="#7fb4c6" />
      <circle cx="99" cy="22" r="2.8" fill="#e0b54a" />
      <circle cx="81" cy="14" r="2.6" fill="#d4472e" />
      <path d="M44 17l-7 -3.5 1.5 3.5 -1.5 3.5z" fill="#e0b54a" />
      <path d="M86 5V31M126 1V31" stroke="#cfc6b4" strokeWidth="1.6" />

      {/* Body */}
      <path
        d="M18 86L16 66Q16 58 26 57L52 54L70 34Q73 31 78 31H128Q133 31 136 34L154 55L192 59Q202 61 203 70L204 84Q204 88 199 88H24Q18 88 18 86Z"
        fill="#c8322b"
      />
      <path d="M70 34Q73 31 78 31H128Q133 31 136 34L138 36.5H68Z" fill="#f2e6cc" />
      <path d="M17 73H203.5V78H17.5Z" fill="#f2e6cc" />
      <path d="M60 54L74 38H99V54Z" fill="#1c2a33" />
      <path d="M104 54V38H129L145 54Z" fill="#1c2a33" />
      <path d="M101.5 38V86" stroke="#8f211c" strokeWidth="1.5" />

      {/* Driver, dressed for the occasion */}
      <path d="M110 54Q110 50.5 116 50.5H122Q128 50.5 128 54Z" fill="#3f7a50" />
      <circle cx="120" cy="47.5" r="4.2" fill="#e8b48f" />
      <path d="M115 44.5Q112 41 109 44.5Q110 39 117 39Q124 39 124.5 44.5Z" fill="#e0453c" />
      <rect x="114" y="43.2" width="11.5" height="2.6" rx="1.3" fill="#f5f9fc" />
      <circle cx="109" cy="45.5" r="1.7" fill="#f5f9fc" />

      <circle cx="84" cy="69" r="11" fill="#f2e6cc" />
      <text x="84" y="74.5" textAnchor="middle" className="xmas-car-number">
        25
      </text>
      <rect x="14" y="80" width="10" height="5" rx="2" fill="#cfc6b4" />
      <rect x="196" y="80" width="11" height="5" rx="2" fill="#cfc6b4" />
      <rect x="15.5" y="62" width="4" height="8" rx="1" fill="#ff6a52" />
      <circle cx="200" cy="68" r="5" fill="#ffe9a8" />
      <Wheel cx={52} />
      <Wheel cx={166} />
    </svg>
  </div>
);
