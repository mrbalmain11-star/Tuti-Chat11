import { useId } from 'react';
import './startupFalcon.css';

/** Transparent, locally rendered royal falcon. No remote asset or animation dependency. */
export function StartupFalcon() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gold = id + '-gold';
  const feather = id + '-feather';
  const light = id + '-light';
  const fill = 'url(#' + gold + ')';
  const wing = 'url(#' + feather + ')';
  const wingPath = 'M150 106 C129 87 115 74 91 65 C66 53 34 27 8 15 C19 48 38 72 65 87 L21 69 Q34 103 80 117 L39 108 Q57 137 99 142 L67 140 Q86 163 124 157 L150 130 Z';
  return <div className="tc-startup-falcon" aria-hidden="true">
    <div className="tc-startup-falcon-glow"/>
    <svg className="tc-startup-falcon-art" viewBox="0 0 300 205" fill="none">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="0.85" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#fff4c7"/><stop offset=".26" stopColor="#f7d27c"/><stop offset=".59" stopColor="#ba7c24"/><stop offset=".85" stopColor="#f3c768"/><stop offset="1" stopColor="#76501b"/>
        </linearGradient>
        <linearGradient id={feather} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#fff1b0"/><stop offset=".23" stopColor="#dcae50"/><stop offset=".6" stopColor="#81501c"/><stop offset="1" stopColor="#f9d788"/>
        </linearGradient>
        <linearGradient id={light} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fffbe7"/><stop offset="1" stopColor="#aa6a20"/>
        </linearGradient>
      </defs>
      <g className="tc-falcon-wing tc-falcon-wing-left">
        <path d={wingPath} fill={wing} stroke="#f8d98b" strokeWidth="1.2" strokeLinejoin="round"/>
        <path d="M12 22 Q72 92 140 117 M24 73 Q72 110 133 129 M43 113 Q91 142 128 141 M72 143 Q99 157 123 150" stroke="#5e3717" strokeWidth="1.7" strokeLinecap="round" opacity=".8"/>
        <path d="M32 43 Q79 75 119 95 L145 117 M60 67 Q99 88 131 106 M50 96 Q97 117 137 126 M69 126 Q104 140 133 139" stroke="#ffe5a2" strokeWidth="1.1" opacity=".8"/>
      </g>
      <g className="tc-falcon-wing tc-falcon-wing-right">
        <g transform="translate(300 0) scale(-1 1)">
          <path d={wingPath} fill={wing} stroke="#f8d98b" strokeWidth="1.2" strokeLinejoin="round"/>
          <path d="M12 22 Q72 92 140 117 M24 73 Q72 110 133 129 M43 113 Q91 142 128 141 M72 143 Q99 157 123 150" stroke="#5e3717" strokeWidth="1.7" strokeLinecap="round" opacity=".8"/>
          <path d="M32 43 Q79 75 119 95 L145 117 M60 67 Q99 88 131 106 M50 96 Q97 117 137 126 M69 126 Q104 140 133 139" stroke="#ffe5a2" strokeWidth="1.1" opacity=".8"/>
        </g>
      </g>
      <path d="M137 145 L123 194 Q137 189 150 177 Q163 190 177 194 L163 145Z" fill={fill} stroke="#f7d68b" strokeWidth="1"/>
      <path d="M145 160 L138 185 M155 160 L162 185 M150 157 L150 177" stroke="#80501c" strokeWidth="1.2"/>
      <path d="M138 98 Q150 87 162 98 Q175 117 165 147 Q161 163 150 175 Q139 163 135 147 Q125 117 138 98Z" fill={fill} stroke="#ffe4a0" strokeWidth="1.3"/>
      <path d="M139 119 Q150 129 161 119 M138 131 Q150 141 162 131 M141 144 Q150 153 159 144" stroke="#8d591c" strokeWidth="1.2" opacity=".9"/>
      <path d="M137 111 Q126 95 132 76 Q137 60 157 61 Q173 65 175 79 L165 89 Q166 102 157 114 L149 126Z" fill={'url(#'+light+')'} stroke="#fce2a0" strokeWidth="1.1"/>
      <path d="M155 78 Q164 72 174 79 L185 86 Q186 95 177 100 L178 91 L166 90 L161 98Z" fill="#db9a35" stroke="#fff0b7" strokeWidth="1"/>
      <path d="M157 77 L169 79 L161 85 L155 83Z" fill="#38210d"/>
      <circle cx="163" cy="80" r="2.2" fill="#fff2bb"/><circle cx="163.6" cy="80" r="1.2" fill="#17120e"/>
      <path d="M152 85 Q148 97 154 108" stroke="#75451b" strokeWidth="2.2" strokeLinecap="round"/>
    </svg>
  </div>;
}
