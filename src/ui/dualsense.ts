// A stylized DualSense drawn in SVG, for the controller tile and controls screen.
export const DUALSENSE_SVG = `<svg class="dualsense" viewBox="0 0 220 140" xmlns="http://www.w3.org/2000/svg" aria-label="DualSense controller">
  <defs>
    <linearGradient id="dsBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dde6"/></linearGradient>
  </defs>
  <path d="M58 20 Q110 10 162 20 Q190 24 200 48 Q214 86 210 118 Q206 134 190 132 Q176 130 166 112 Q156 96 140 94 L80 94 Q64 96 54 112 Q44 130 30 132 Q14 134 10 118 Q6 86 20 48 Q30 24 58 20 Z" fill="url(#dsBody)" stroke="#141820" stroke-width="3"/>
  <path d="M72 26 Q110 20 148 26 L144 66 Q110 72 76 66 Z" fill="#1c2030" stroke="#141820" stroke-width="2"/>
  <path d="M80 78 Q110 84 140 78" stroke="#4a8cff" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="82" cy="98" r="13" fill="#1c2030" stroke="#141820" stroke-width="2"/><circle cx="82" cy="98" r="8" fill="#2c3244"/>
  <circle cx="138" cy="98" r="13" fill="#1c2030" stroke="#141820" stroke-width="2"/><circle cx="138" cy="98" r="8" fill="#2c3244"/>
  <g fill="#1c2030"><rect x="38" y="44" width="10" height="12" rx="2"/><rect x="38" y="66" width="10" height="12" rx="2"/><rect x="25" y="56" width="12" height="10" rx="2"/><rect x="49" y="56" width="12" height="10" rx="2"/></g>
  <g stroke-width="2.4" fill="none">
    <polygon points="178,40 172,50 184,50" stroke="#3ccf91"/>
    <circle cx="192" cy="60" r="5.5" stroke="#ff4e5e"/>
    <rect x="159" y="55" width="10" height="10" stroke="#ff6fc8"/>
    <path d="M173 70 l10 10 M183 70 l-10 10" stroke="#5aa8ff"/>
  </g>
  <rect x="60" y="34" width="5" height="12" rx="2" fill="#141820"/><rect x="155" y="34" width="5" height="12" rx="2" fill="#141820"/>
  <circle cx="110" cy="88" r="4" fill="#141820"/>
</svg>`;
