// Ilustración de la Candelá (08/12/2026): una candela de noche, con leños
// cruzados, tres capas de llama y pavesas. Dibujo propio, sin fotos, para la
// tarjeta de la Candelá de la O en el especial de la Esperanza. Decorativa:
// quien la use la oculta a lectores de pantalla. Identificadores con prefijo
// «cdl-» para no chocar con otros SVG de la página.

export function candelaIllustrationSvg({ width = 200, height = 220 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="${width}" height="${height}">
<defs>
<radialGradient id="cdl-glow" cx=".5" cy=".62" r=".55"><stop offset="0" stop-color="#F6B24A" stop-opacity=".55"/><stop offset=".55" stop-color="#E0702A" stop-opacity=".18"/><stop offset="1" stop-color="#E0702A" stop-opacity="0"/></radialGradient>
<linearGradient id="cdl-out" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#C9461C"/><stop offset=".55" stop-color="#E8772E"/><stop offset="1" stop-color="#F4A23C"/></linearGradient>
<linearGradient id="cdl-mid" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#EE8B2F"/><stop offset="1" stop-color="#FAC65A"/></linearGradient>
<linearGradient id="cdl-in" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FBD77A"/><stop offset="1" stop-color="#FFF4D6"/></linearGradient>
<linearGradient id="cdl-log" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8A5A36"/><stop offset="1" stop-color="#4E2F1C"/></linearGradient>
</defs>
<ellipse cx="100" cy="140" rx="96" ry="84" fill="url(#cdl-glow)"/>
<path d="M126 70C136 82 150 92 148 114C146 130 138 140 128 146C134 124 128 104 120 92C124 86 126 78 126 70Z" fill="url(#cdl-out)" opacity=".9"/>
<path d="M100 22C104 50 132 62 138 96C143 124 128 150 100 156C72 150 57 124 62 96C66 74 82 66 86 46C90 60 94 64 98 66C96 50 97 36 100 22Z" fill="url(#cdl-out)"/>
<path d="M100 60C104 80 124 92 124 114C124 136 113 150 100 152C87 150 76 136 76 116C76 100 86 94 90 82C93 92 96 94 99 95C97 84 97 72 100 60Z" fill="url(#cdl-mid)"/>
<path d="M100 98C104 110 114 118 113 132C112 145 106 151 100 152C94 151 88 145 87 133C86 122 94 116 100 98Z" fill="url(#cdl-in)"/>
<g stroke-linecap="round"><path d="M42 182L158 150" stroke="url(#cdl-log)" stroke-width="15"/><path d="M42 150L158 182" stroke="url(#cdl-log)" stroke-width="15"/><path d="M60 172L140 172" stroke="#6B4129" stroke-width="13"/></g>
<g fill="#8A5A36"><circle cx="42" cy="182" r="6.5"/><circle cx="158" cy="182" r="6.5"/><circle cx="42" cy="150" r="6.5"/><circle cx="158" cy="150" r="6.5"/></g>
<g fill="#E9B26A"><circle cx="42" cy="182" r="3"/><circle cx="158" cy="182" r="3"/><circle cx="42" cy="150" r="3"/><circle cx="158" cy="150" r="3"/></g>
<g fill="#FBD77A"><circle cx="70" cy="40" r="2.6"/><circle cx="136" cy="30" r="2.2"/><circle cx="154" cy="56" r="1.8"/><circle cx="54" cy="76" r="1.8"/><circle cx="118" cy="14" r="1.6" opacity=".8"/><circle cx="82" cy="12" r="1.4" opacity=".7"/></g>
</svg>`
}
