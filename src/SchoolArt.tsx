export function SchoolArt() {
 return <svg className="school-art" viewBox="0 0 560 355" role="img" aria-label="Illustration of a school building surrounded by trees">
  <defs>
   <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#b6d2b3" opacity=".35"/></pattern>
  </defs>
  <rect width="560" height="355" fill="url(#dots)"/>
  <circle cx="370" cy="88" r="53" fill="#f4c875"/>
  <g fill="none" stroke="#a3c7ae" strokeWidth="2" opacity=".65">
   <path d="M57 91h64m-48-8h32m309 46h83m-67-8h42"/>
   <path d="M145 48q6-7 12 0 6-7 12 0m40 30q5-6 10 0 5-6 10 0"/>
  </g>
  <path d="M0 279Q70 238 142 270T294 261T433 254T560 263V355H0Z" fill="#719b79"/>
  <path d="M0 304q93-37 178-18t169-4 213 10v63H0Z" fill="#a2bd91"/>
  <g stroke="#315647" strokeWidth="2.5" strokeLinejoin="round">
   <path d="M98 193h133v95H98z" fill="#e4b57b"/><path d="M326 193h133v95H326z" fill="#e4b57b"/>
   <path d="M86 194l25-23h123v23zM326 171h117l28 23H326z" fill="#aa6045"/>
   <path d="M218 166h125v122H218z" fill="#f3d39b"/>
   <path d="M207 168l73-48 74 48z" fill="#b76b4b"/>
   <path d="M223 174h114v8H223z" fill="#f9e1af"/>
   <circle cx="280" cy="156" r="12" fill="#fff0c9"/><path d="M280 149v8l5 3" fill="none"/>
   <path d="M279 120V89" fill="none"/><path d="M281 89l29 7-29 9z" fill="#e7aa57"/>
   {[112,143,174,201,350,381,412,435].map((x,i)=><g key={x}><rect x={x} y="207" width={i===3||i===7?14:19} height="25" rx="2" fill="#6f9e94"/><path d={`M${x+8} 207v25m-8-12h17`} fill="none" stroke="#e8d6aa" strokeWidth="1.5"/><rect x={x} y="245" width={i===3||i===7?14:19} height="25" rx="2" fill="#6f9e94"/></g>)}
   <path d="M239 211h18v25h-18zM303 211h18v25h-18z" fill="#6f9e94"/>
   <path d="M263 288v-35a17 17 0 0 1 34 0v35z" fill="#52786a"/><path d="M280 238v50" fill="none"/>
   <path d="M212 288h137v7H212zM205 295h151v7H205z" fill="#d8bd89"/>
  </g>
  <path d="M228 303h106l76 52H156z" fill="#e8d5a8"/>
  {[{x:52,y:231,s:1},{x:79,y:249,s:.65},{x:491,y:222,s:1.1},{x:520,y:247,s:.7}].map(({x,y,s})=><g key={x} transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 49V0" stroke="#405b43" strokeWidth="5"/><path d="M0-33c-20 0-33 27-25 46 6 17 42 18 50-1C36-10 19-33 0-33Z" fill="#487950" stroke="#315647" strokeWidth="2"/><path d="M0 23V-8m0 18-13-11m13 4 12-13" fill="none" stroke="#315647" strokeWidth="2"/></g>)}
  <g fill="#527c51"><path d="M17 320l5-13 4 13 7-9 2 12zm401 8 5-14 4 14 8-9 1 13zM92 336l5-12 4 11 7-7 2 10z"/></g>
 </svg>;
}
export function BrandMark() {
 return <span className="brand-mark"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 8.5 16 4l11 4.5v12L16 26 5 20.5z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/><path d="M16 9v17M5 9l11 5 11-5" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/></svg></span>;
}
export function SchoolEmblem() {
 return <svg className="school-emblem" viewBox="0 0 72 80" role="img" aria-label="Oakridge Academy school emblem">
  <path d="M36 3 66 13v27c0 17-13 28-30 37C19 68 6 57 6 40V13z" fill="#214e3e" stroke="#b99a58" strokeWidth="3"/>
  <path d="M36 9 60 17v22c0 14-10 24-24 32-14-8-24-18-24-32V17z" fill="none" stroke="#d8c28d" strokeWidth="1.2"/>
  <path d="m20 33 16-13 16 13z" fill="#e7cc91"/>
  <path d="M23 34h26v18H23z" fill="#f2dfb2"/>
  <path d="M32 52V40a4 4 0 0 1 8 0v12z" fill="#214e3e"/>
  <path d="M26 38h4v6h-4zm16 0h4v6h-4z" fill="#527b68"/>
  <path d="M20 52h32v3H20z" fill="#e7cc91"/>
  <path d="M25 59q6-3 11 1 5-4 11-1v5q-6-2-11 1-5-3-11-1z" fill="#e7cc91"/>
  <path d="M36 60v5" stroke="#214e3e" strokeWidth="1.5"/>
 </svg>;
}
