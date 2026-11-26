import { Link, NavLink, useLocation } from 'react-router-dom'

export function Header() {
  const isChatPage = useLocation().pathname === '/consultas'

  return <header className={`site-header ${isChatPage ? 'site-header--chat' : ''}`}>
    <Link className="brand" to="/" aria-label="Prisma Electoral, inicio">
      <span className="brand-mark" aria-hidden="true">P</span>
      <span>Prisma <strong>Electoral</strong></span>
    </Link>
    <nav aria-label="Navegación principal">
      <NavLink end to="/">Inicio</NavLink>
      <NavLink to="/candidatos">Candidatos</NavLink>
      <NavLink to="/partidos">Partidos</NavLink>
      <NavLink to="/admin">Administración</NavLink>
      <NavLink to="/comparar">Comparador</NavLink>
      <NavLink to="/como-funciona">¿Cómo funciona?</NavLink>
      <NavLink to="/fuentes">Fuentes</NavLink>
    </nav>
    {!isChatPage && <Link className="header-cta" to="/consultas">Chatear con la IA <span aria-hidden="true">→</span></Link>}
  </header>
}
