import { useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="Tech Assist">
      <img src="/logo-mark.svg" alt="" className="h-9 w-9 shrink-0 rounded-xl object-contain sm:h-10 sm:w-10" />
      <span className="leading-tight">
        <span className={dark ? 'block text-[19px] font-extrabold tracking-tight text-white' : 'block text-[19px] font-extrabold tracking-tight text-slate-950'}>TECHASSIST</span>
        <span className={dark ? 'block text-[10px] font-semibold text-slate-300' : 'block text-[10px] font-semibold text-slate-500'}>Un produit NTIC STRATEGY</span>
      </span>
    </span>
  );
}

export function Layout() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => { if (mobileMenu.current) mobileMenu.current.open = false; };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f8fa]">
      <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white">
        <div className="ta-container flex h-[68px] items-center justify-between gap-4 sm:h-[76px]">
          <Link to="/" aria-label="Tech Assist - Accueil" className="shrink-0"><Brand /></Link>

          <nav className="hidden shrink-0 items-center gap-0.5 whitespace-nowrap xl:flex" aria-label="Navigation principale">
            <a href="/#modes" className="ta-nav-link">Nos assistances</a>
            <a href="/#applications" className="ta-nav-link">Applications</a>
            <a href="/#comment" className="ta-nav-link">Comment ça marche</a>
            <a href="/#suivre" className="ta-nav-link">Suivre ma demande</a>
            <Link to="/technicien" className="ml-2 shrink-0 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50">Espace technicien</Link>
            <a href="/#telecharger" className="ml-1 shrink-0 whitespace-nowrap rounded-lg bg-brand-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700">Télécharger</a>
          </nav>

          <details ref={mobileMenu} className="group relative xl:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-xl border border-slate-300 bg-white marker:hidden" aria-label="Menu">
              <svg width="19" height="19" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 5h12M3 9h12M3 13h12" /></svg>
            </summary>
            <nav className="absolute right-0 top-12 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-soft" aria-label="Navigation mobile" onClick={closeMenu}>
              <a href="/#telecharger" className="block rounded-xl px-4 py-3 font-semibold text-brand-700 hover:bg-brand-50">Télécharger</a>
              <a href="/#automatisee" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Assistance automatisée</a>
              <a href="/#personnalisee" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Assistance personnalisée</a>
              <a href="/#applications" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Applications</a>
              <a href="/#comment" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Comment ça marche</a>
              <a href="/#suivre" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Suivre ma demande</a>
              <Link to="/technicien" className="block rounded-xl px-4 py-3 text-slate-700 hover:bg-slate-50">Espace technicien</Link>
            </nav>
          </details>
        </div>
      </header>

      <main className="flex-1">{isHome && <div className="h-1 bg-[#cb2027]" />}<Outlet /></main>

      <footer className="mt-14 border-t border-slate-200 bg-[#11151b] text-slate-300 sm:mt-16">
        <div className="ta-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4 lg:py-14">
          <div className="lg:col-span-2">
            <Brand dark />
            <p className="mt-4 max-w-md text-sm leading-6 text-slate-400">
              Assistance informatique à distance pour particuliers et PME en Côte d'Ivoire.
              Assistance automatisée et assistance personnalisée par un technicien. Dépannage, aide aux logiciels et formation. Guides locaux et aperçu écran disponibles sur Windows ; analyse de capture externe désactivée.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Assistance à distance
            </div>
          </div>
          <div>
            <p className="text-sm font-bold text-white">Tech Assist</p>
            <div className="mt-4 space-y-2.5 text-sm">
              <a href="/#automatisee" className="block transition hover:text-white">Assistance automatisée</a>
              <a href="/#personnalisee" className="block transition hover:text-white">Assistance personnalisée</a>
              <a href="/#applications" className="block transition hover:text-white">Aide aux applications</a>
              <a href="/#telecharger" className="block transition hover:text-white">Télécharger</a>
              <a href="/#suivre" className="block transition hover:text-white">Suivre ma demande</a>
              <Link to="/technicien" className="block transition hover:text-white">Espace technicien</Link>
            </div>
          </div>
          <div>
            <p className="text-sm font-bold text-white">Informations</p>
            <div className="mt-4 space-y-2.5 text-sm">
              <Link to="/cgu" className="block transition hover:text-white">CGU</Link>
              <Link to="/confidentialite" className="block transition hover:text-white">Confidentialité</Link>
              <Link to="/mentions-legales" className="block transition hover:text-white">Mentions légales</Link>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="ta-container flex flex-col gap-2 py-4 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>© TechAssist — Un produit NTIC STRATEGY.</span>
            <span>Consultez la politique de confidentialité et les conditions générales.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
