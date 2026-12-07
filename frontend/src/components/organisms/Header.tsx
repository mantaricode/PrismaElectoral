import { Link, NavLink } from 'react-router-dom'

export function Header() {
  return <header className="site-header">
    <Link className="brand" to="/" aria-label="Prisma Electoral, inicio">
      <span className="brand-mark" aria-hidden="true">P</span>
      <span>Prisma <strong>Electoral</strong></span>
    </Link>
    <nav aria-label="Navegación principal">
      <NavLink end to="/">Inicio</NavLink>
      <NavLink to="/candidatos">Candidatos</NavLink>
      <NavLink to="/partidos">Partidos</NavLink>
      <NavLink to="/comparar">Comparador</NavLink>
      <NavLink to="/fuentes">Fuentes</NavLink>
      <NavLink to="/consultas">Chat con IA</NavLink>
    </nav>
  </header>
}
