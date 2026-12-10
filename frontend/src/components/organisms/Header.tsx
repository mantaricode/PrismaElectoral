import { Link, NavLink, useLocation } from 'react-router-dom'

export function Header() {
  const isHome = useLocation().pathname === '/'

  return <header className={`site-header${isHome ? ' site-header--home' : ''}`}>
    <Link className="brand" to="/" aria-label="Prisma Electoral, inicio">
      {isHome
        ? <span className="brand-mark brand-mark--triangle" aria-hidden="true">
          <svg viewBox="0 0 32 34" fill="none">
            <path d="M16 1 31 32H1L16 1Z" fill="currentColor" />
            <path d="m16 10-9 19h6l6-13 3 6h-5l-2 5h16L16 10Z" fill="white" />
          </svg>
        </span>
        : <span className="brand-mark" aria-hidden="true">P</span>}
      <span>Prisma <strong>Electoral</strong></span>
    </Link>
    <nav aria-label="Navegación principal">
      <NavLink end to="/">Inicio</NavLink>
      <NavLink to="/candidatos">Candidatos</NavLink>
      <NavLink to="/comparar">Comparador</NavLink>
      {isHome && <NavLink to="/como-funciona">¿Cómo funciona?</NavLink>}
      <NavLink to="/fuentes">Fuentes</NavLink>
      {!isHome && <>
        <NavLink to="/partidos">Partidos</NavLink>
        <NavLink to="/consultas">Chat con IA</NavLink>
      </>}
    </nav>
    {isHome && <Link className="header-cta" to="/candidatos">Explorar candidatos <span aria-hidden="true">→</span></Link>}
  </header>
}
