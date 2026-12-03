import { Link, NavLink } from 'react-router'
import AppRouter from './routes/AppRouter.jsx'

// App define la estructura común a todas las pantallas (cabecera, contenido, pie).
// Las rutas concretas viven en src/routes/AppRouter.jsx.
function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Saltar al contenido principal
      </a>

      <header className="app-header">
        <div className="container">
          <Link to="/" className="app-header__brand">
            <span className="app-header__mark" aria-hidden="true">V</span>
            <span>Voz360</span>
          </Link>
          <nav className="app-header__nav" aria-label="Navegación principal">
            <NavLink to="/" end>Reportante</NavLink>
            <NavLink to="/admin">Gestión</NavLink>
          </nav>
          <span className="app-header__institution">Sistema de reportes institucionales</span>
        </div>
      </header>

      <main id="main-content" className="container app-main" tabIndex="-1">
        <AppRouter />
      </main>

      <footer className="app-footer">
        <div className="container">
          <p>Voz360 <span aria-hidden="true">·</span> Cada voz cuenta</p>
          <p>Ayuda y soporte institucional</p>
        </div>
      </footer>
    </>
  )
}

export default App
