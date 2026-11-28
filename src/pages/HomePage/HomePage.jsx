import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { getCurrentSession, login, logout } from '../../services/api/authService.js'
import './HomePage.css'

function HomePage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [session, setSession] = useState(null)
  const [isRestoringSession, setIsRestoringSession] = useState(isSupabaseConfigured)

  useEffect(() => {
    let isActive = true

    if (!isSupabaseConfigured) {
      setIsRestoringSession(false)
      return () => {
        isActive = false
      }
    }

    getCurrentSession()
      .then((currentSession) => {
        if (isActive) setSession(currentSession)
      })
      .catch((error) => {
        if (isActive) {
          setFeedback({
            type: 'error',
            message: error instanceof Error ? error.message : 'No se pudo recuperar la sesión.',
          })
        }
      })
      .finally(() => {
        if (isActive) setIsRestoringSession(false)
      })

    return () => {
      isActive = false
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setFeedback(null)
    setIsSubmitting(true)

    try {
      const data = await login(email, password)
      if (!data?.session) {
        throw new Error('La autenticación no creó una sesión activa.')
      }

      setSession(data.session)
      setPassword('')
      setFeedback({
        type: 'success',
        message: 'Conexión autenticada. Tu sesión está activa.',
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'No se pudo iniciar sesión.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleLogout() {
    setFeedback(null)

    try {
      await logout()
      setSession(null)
      setPassword('')
      setFeedback({
        type: 'info',
        message: 'Sesión cerrada correctamente.',
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'No se pudo cerrar la sesión.',
      })
    }
  }

  const authenticatedEmail =
    session?.user?.email ?? session?.user?.user_metadata?.email ?? email

  return (
    <section className="home-page" aria-labelledby="home-title">
      <title>Voz360 · Inicio de sesión</title>

      <div className="home-page__intro">
        <div className="home-page__brand-mark" aria-hidden="true">
          <span>V</span>
        </div>
        <p className="home-page__eyebrow">Plataforma comunitaria</p>
        <h1 id="home-title">Voz360</h1>
        <p className="home-page__lead">
          Envía, consulta y da seguimiento a reportes de tu comunidad desde un mismo lugar.
        </p>

        <div className="home-page__service-note">
          <span className="home-page__service-icon" aria-hidden="true">✓</span>
          <p>
            <strong>Un canal claro para hacerte escuchar.</strong>
            <span>Registra incidentes y haz seguimiento a su atención.</span>
          </p>
        </div>

        <div className="home-page__connection" role="status" aria-live="polite">
          <span
            className={`home-page__connection-dot ${
              session ? 'home-page__connection-dot--connected' : ''
            }`}
            aria-hidden="true"
          />
          <div>
            <strong>
              {!isSupabaseConfigured
                ? 'Servicio no configurado'
                : session
                  ? 'Conexión autenticada'
                  : isRestoringSession
                    ? 'Comprobando sesión'
                    : 'Variables configuradas'}
            </strong>
            <span>
              {!isSupabaseConfigured
                ? 'Revisa docs/SUPABASE_SETUP.md para habilitar el acceso.'
                : session
                  ? 'Autenticación válida mediante Supabase.'
                  : 'El acceso real se valida al iniciar sesión.'}
            </span>
          </div>
        </div>
      </div>

      <div className="home-page__panel">
        {session ? (
          <section className="home-page__authenticated" aria-labelledby="authenticated-title">
            <p className="home-page__form-kicker">Sesión activa</p>
            <h2 id="authenticated-title">Bienvenido a Voz360</h2>
            <p className="home-page__authenticated-copy">
              Estás autenticado como
              <strong>{authenticatedEmail}</strong>
            </p>

            {feedback && (
              <p className={`home-page__feedback home-page__feedback--${feedback.type}`} role="status">
                {feedback.message}
              </p>
            )}

            <button type="button" className="button home-page__submit" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </section>
        ) : (
          <form className="home-page__form" onSubmit={handleSubmit} noValidate={!isSupabaseConfigured}>
            <p className="home-page__form-kicker">Acceso seguro</p>
            <h2>Inicia sesión</h2>
            <p className="home-page__form-copy">
              Ingresa tus datos para acceder a tu cuenta.
            </p>

            {feedback && (
              <p className={`home-page__feedback home-page__feedback--${feedback.type}`} role="alert">
                {feedback.message}
              </p>
            )}

            <div className="home-page__field">
              <label htmlFor="email">Correo electrónico</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nombre@ejemplo.com"
                disabled={isSubmitting || isRestoringSession}
              />
            </div>

            <div className="home-page__field">
              <div className="home-page__label-row">
                <label htmlFor="password">Contraseña</label>
              </div>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Ingresa tu contraseña"
                disabled={isSubmitting || isRestoringSession}
              />
            </div>

            <button
              type="submit"
              className="button home-page__submit"
              disabled={
                isSubmitting || isRestoringSession || !isSupabaseConfigured
              }
            >
              {isRestoringSession
                ? 'Comprobando sesión…'
                : isSubmitting
                  ? 'Iniciando sesión…'
                  : 'Iniciar sesión'}
            </button>

            {!isSupabaseConfigured && (
              <p className="home-page__setup">
                Configura las variables de Supabase para habilitar el acceso.
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  )
}

export default HomePage
