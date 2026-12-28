import React from 'react'

const strokes = {
  current:'M3 5h16M3 11h10M3 17h7M17 11v9l6-4.5z',
  removed:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  all:'M3 4v16M8 4v16M13 4v16M17 5l4 14',
  report:'M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  external:'M14 4h6v6m0-6L10 14M9 5H4v15h15v-5',
  refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  prev:'M14 6l-6 6 6 6', next:'M10 6l6 6-6 6',
  close:'M5 5l14 14M19 5 5 19'
}

export function Icon({name}) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={strokes[name]}/></svg>
}

export function Brand() {
  return <div className="brand">
    <svg width="34" height="32" viewBox="0 0 34 32" aria-hidden="true">
      <path d="M3 13v6M10 7v18M17 3v26M24 10v12M31 14v4" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/>
    </svg>Uzi Archive
  </div>
}

export function Tape() {
  return <svg aria-hidden="true" className="tape" viewBox="0 0 240 240" stroke="currentColor" strokeWidth="1.8" fill="none">
    <path stroke="var(--pink)" d="M-10 50C66 39 52 111 101 76C135 52 99 17 76 40C40 76 142 133 202 54Q226 22 256 43M-8 68Q23 62 47 96T102 120"/>
    <g transform="rotate(-15 120 140)">
      <rect x="23" y="82" width="194" height="121" rx="5" fill="var(--base)"/>
      <rect x="33" y="93" width="174" height="77" rx="3"/>
      <path d="M33 106h174M33 112h174M33 118h174M68 203l6-24h92l6 24M90 190h60"/>
      <rect x="56" y="124" width="128" height="38" rx="19"/>
      {[76,164].map(x=><g key={x} stroke="var(--pink)"><circle cx={x} cy="143" r="13"/><circle cx={x} cy="143" r="9" strokeDasharray="3 6.42" strokeWidth="4"/></g>)}
      <path d="M98 139h44v8H98z"/>
    </g>
  </svg>
}
