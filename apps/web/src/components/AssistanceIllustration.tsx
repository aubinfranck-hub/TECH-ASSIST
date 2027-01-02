/** Symbolic interface illustration, not a captured or simulated customer screen. */
export function AssistanceIllustration({ kind='client', className='' }: {kind?:'client'|'screen'|'human'; className?:string}) {
  return <svg viewBox="0 0 260 148" role="img" aria-label={kind==='human'?'Illustration symbolique : accompagnement par un technicien':kind==='screen'?'Illustration symbolique : aperçu volontaire d’un écran':'Illustration symbolique : ordinateur et assistance TechAssist'} className={className} fill="none">
    <rect x="2" y="2" width="256" height="144" rx="21" fill="#fff" stroke="#f1d4d5" strokeWidth="1.5"/>
    <circle cx="123" cy="74" r="58" fill="#fff0f0"/>
    <circle cx="32" cy="33" r="5" fill="#f2aeb2"/><circle cx="230" cy="112" r="5" fill="#b8cce4"/>
    <rect x="41" y="24" width="158" height="91" rx="9" fill="#fff" stroke="#273244" strokeWidth="2.5"/>
    <rect x="49" y="32" width="142" height="73" rx="4" fill="#f6f8fb"/>
    <rect x="49" y="32" width="142" height="16" rx="4" fill="#e4eaf2"/>
    <circle cx="56" cy="40" r="2.4" fill="#cb2027"/><circle cx="64" cy="40" r="2.4" fill="#aab8c9"/><circle cx="72" cy="40" r="2.4" fill="#aab8c9"/>
    {kind==='screen'?<>
      <rect x="61" y="57" width="74" height="37" rx="6" fill="#fff" stroke="#cb2027" strokeDasharray="4 3" strokeWidth="2.5"/>
      <path d="m160 88-23-14 10 22 4-12z" fill="#cb2027"/><path d="M146 62h28M146 68h17" stroke="#aab8c9" strokeWidth="3" strokeLinecap="round"/>
    </>:kind==='human'?<>
      <circle cx="91" cy="67" r="11" fill="#f5bcb8"/><path d="M72 96c0-12 9-20 19-20 12 0 20 8 20 20" fill="#cb2027"/>
      <path d="M81 68v-3a10 10 0 0 1 20 0v3m-20-1h-3v8h4v-8m19 0h3v8h-4v-8m5 8c0 4-4 5-8 5" stroke="#273244" strokeWidth="1.6"/>
      <rect x="119" y="58" width="60" height="30" rx="7" fill="#fff" stroke="#c8d3e2"/><path d="M128 68h41m-41 9h28" stroke="#748399" strokeWidth="3" strokeLinecap="round"/>
    </>:<>
      <rect x="60" y="57" width="63" height="35" rx="6" fill="#fff" stroke="#c8d3e2"/>
      <path d="M68 75h9l5-9 8 17 6-8h18" stroke="#cb2027" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="133" y="58" width="47" height="34" rx="6" fill="#fff" stroke="#c8d3e2"/><path d="m141 70 3 3 5-6m-8 16 3 3 5-6" stroke="#cb2027" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M154 71h17m-17 12h17" stroke="#9caabd" strokeWidth="2.5" strokeLinecap="round"/>
    </>}
    <path d="M112 115h17v10h22v5H90v-5h22z" fill="#273244"/>
    <rect x="179" y="13" width="57" height="39" rx="10" fill="#cb2027"/>
    <path d="M191 27h28m-28 9h19" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
    <path d="m183 49-5 9 14-7" fill="#cb2027"/>
    <path d="M27 89 15 94v9c0 10 12 17 12 17s12-7 12-17v-9z" fill="#fff" stroke="#cb2027" strokeWidth="2"/>
    <path d="m21 102 4 4 8-9" stroke="#cb2027" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

/** Generic visual descriptions, never a substitute for a vendor logo. */
export function SoftwareIllustration({ name }: { name: string }) {
  let drawing: React.ReactNode;
  switch(name){
    case 'Outlook': drawing=<><rect x="8" y="13" width="32" height="23" rx="5" fill="white"/><path d="m10 16 14 10 14-10M10 34l11-9m17 9-11-9" stroke="#28405c" strokeWidth="2"/><circle cx="38" cy="11" r="6" fill="#cb2027"/><path d="m35 11 2 2 4-5" stroke="white" strokeWidth="1.6"/></>;break;
    case 'Word': drawing=<><rect x="13" y="7" width="24" height="34" rx="4" fill="white"/><path d="M19 16h12m-12 7h12m-12 6h12m-12 6h8" stroke="#28405c" strokeWidth="2" strokeLinecap="round"/><path d="M19 16h8" stroke="#cb2027" strokeWidth="3" strokeLinecap="round"/></>;break;
    case 'Excel': case 'Sage': case 'Odoo': drawing=<><rect x="7" y="10" width="34" height="29" rx="4" fill="white"/><path d="M8 18h32" stroke="#cb2027" strokeWidth="5"/><path d="M8 26h32M8 32h32M19 19v19M30 19v19" stroke="#7890ab" strokeWidth="1.5"/><rect x="20" y="27" width="9" height="4" fill="#f4b8b8"/></>;break;
    case 'Chrome': drawing=<><circle cx="24" cy="24" r="17" fill="white" stroke="#7890ab" strokeWidth="2"/><ellipse cx="24" cy="24" rx="8" ry="17" stroke="#28405c" strokeWidth="1.7"/><path d="M7 24h34M12 15h24M12 33h24" stroke="#7890ab" strokeWidth="1.5"/></>;break;
    case 'AutoCAD': drawing=<><rect x="7" y="8" width="34" height="32" rx="4" fill="white"/><path d="m12 35 12-21 12 21z" stroke="#28405c" strokeWidth="2"/><path d="m17 30 7-12 7 12" stroke="#cb2027" strokeWidth="2"/></>;break;
    default:drawing=<><rect x="7" y="8" width="34" height="32" rx="5" fill="white"/><path d="M8 15h32" stroke="#7890ab" strokeWidth="2"/><rect x="13" y="20" width="9" height="6" rx="2" fill="#f4b8b8"/><rect x="26" y="20" width="9" height="6" rx="2" fill="#d7e0ed"/><rect x="13" y="30" width="9" height="6" rx="2" fill="#d7e0ed"/><rect x="26" y="30" width="9" height="6" rx="2" fill="#f4b8b8"/></>;
  }
  return <svg viewBox="0 0 48 48" aria-hidden="true" className="h-12 w-12 shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="1" width="46" height="46" rx="12" fill="#fff0f0" stroke="#f2cece"/>{drawing}</svg>;
}
