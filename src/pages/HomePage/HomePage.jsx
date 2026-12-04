import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import NotificationInbox from '../../components/NotificationInbox/NotificationInbox.jsx'
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { getCurrentSession, login, logout, register } from '../../services/api/authService.js'
import {
  isCameraAvailable,
  requestCameraStream,
  stopCameraStream,
} from '../../services/device/cameraService.js'
import {
  createIncidentReport,
  getIncidentReports,
  validateIncidentPhoto,
} from '../../services/api/incidentReportService.js'
import { getProfile, requestManagerAccess } from '../../services/api/profileService.js'
import './HomePage.css'

function HomePage() {
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [accountType, setAccountType] = useState('reporter')
  const [isRegistering, setIsRegistering] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [session, setSession] = useState(null)
  const [managerRequestPending, setManagerRequestPending] = useState(false)
  const [isRequestingManager, setIsRequestingManager] = useState(false)
  const [isRestoringSession, setIsRestoringSession] = useState(isSupabaseConfigured)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('Todos')
  const [formError, setFormError] = useState('')
  const [publishedMessage, setPublishedMessage] = useState('')
  const [cameraStream, setCameraStream] = useState(null)
  const [isCameraStarting, setIsCameraStarting] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const cameraVideoRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const cameraRequestIdRef = useRef(0)
  const [draft, setDraft] = useState({
    category: '',
    description: '',
    location: '',
    photoName: '',
  })
  const [reports, setReports] = useState([])

  useEffect(() => () => {
    cameraRequestIdRef.current += 1
    stopCameraStream(cameraStreamRef.current)
    cameraStreamRef.current = null
  }, [])

  useEffect(() => {
    if (!cameraVideoRef.current || !cameraStream) return
    cameraVideoRef.current.srcObject = cameraStream
  }, [cameraStream])

  async function activateSession(currentSession) {
    const profile = await getProfile(currentSession.user.id)
    if (profile.role === 'manager') {
      navigate('/admin', { replace: true })
      return
    }

    setSession(currentSession)
    setDisplayName(profile.display_name)
    setManagerRequestPending(profile.manager_requested)
    const userReports = await getIncidentReports({ ownOnly: true })
    setReports(userReports)
  }

  useEffect(() => {
    let isActive = true

    if (!isSupabaseConfigured) {
      setIsRestoringSession(false)
      return () => {
        isActive = false
      }
    }

    getCurrentSession()
      .then(async (currentSession) => {
        if (currentSession && isActive) await activateSession(currentSession)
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
      if (isRegistering) {
        const data = await register({
          displayName,
          email,
          password,
          requestManager: accountType === 'manager',
        })

        if (data.session) {
          await activateSession(data.session)
          setPassword('')
          setFeedback({
            type: 'success',
            message: accountType === 'manager'
              ? 'Cuenta creada. La solicitud de gestor requiere aprobación institucional.'
              : 'Cuenta de reportante creada correctamente.',
          })
        } else {
          setIsRegistering(false)
          setPassword('')
          setFeedback({
            type: 'success',
            message: accountType === 'manager'
              ? 'Cuenta creada. Confirma tu correo; tu solicitud de gestor debe ser aprobada.'
              : 'Cuenta creada. Confirma tu correo para iniciar sesión.',
          })
        }
        return
      }

      const data = await login(email, password)
      if (!data?.session) {
        throw new Error('La autenticación no creó una sesión activa.')
      }

      await activateSession(data.session)
      setPassword('')
      setFeedback({
        type: 'success',
        message: 'Sesión iniciada correctamente.',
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
      setReports([])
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

  const visibleReports = reports.filter((report) => {
    const matchesFilter = activeFilter === 'Todos' || report.status === activeFilter
    const text = `${report.description} ${report.category} ${report.location} ${report.id}`.toLowerCase()
    return matchesFilter && text.includes(search.trim().toLowerCase())
  })

  async function handleManagerRequest() {
    setFeedback(null)
    setIsRequestingManager(true)
    try {
      await requestManagerAccess()
      setManagerRequestPending(true)
      setFeedback({ type: 'success', message: 'Solicitud de acceso como gestor enviada para aprobación.' })
    } catch (error) {
      setFeedback({ type: 'error', message: error instanceof Error ? error.message : 'No se pudo enviar la solicitud.' })
    } finally {
      setIsRequestingManager(false)
    }
  }

  function openModal() {
    setFormError('')
    setPublishedMessage('')
    setIsModalOpen(true)
  }

  function closeModal() {
    stopCamera()
    setIsModalOpen(false)
    setFormError('')
  }

  function stopCamera() {
    cameraRequestIdRef.current += 1
    stopCameraStream(cameraStreamRef.current)
    cameraStreamRef.current = null
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null
    setCameraStream(null)
    setIsCameraStarting(false)
    setCameraError('')
  }

  async function startCamera() {
    if (!isCameraAvailable()) {
      setCameraError('Este navegador o dispositivo no permite acceder a la cámara.')
      return
    }

    const requestId = cameraRequestIdRef.current + 1
    cameraRequestIdRef.current = requestId
    setCameraError('')
    setIsCameraStarting(true)

    try {
      const stream = await requestCameraStream()
      if (requestId !== cameraRequestIdRef.current) {
        stopCameraStream(stream)
        return
      }
      cameraStreamRef.current = stream
      setCameraStream(stream)
    } catch (error) {
      if (requestId === cameraRequestIdRef.current) {
        setCameraError(error instanceof Error ? error.message : 'No se pudo iniciar la cámara.')
      }
    } finally {
      if (requestId === cameraRequestIdRef.current) setIsCameraStarting(false)
    }
  }

  function captureCameraPhoto() {
    const video = cameraVideoRef.current
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('La cámara todavía no está lista. Inténtalo de nuevo en un momento.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('No se pudo preparar la captura. Inténtalo de nuevo.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    const requestId = cameraRequestIdRef.current

    canvas.toBlob((blob) => {
      if (requestId !== cameraRequestIdRef.current) return
      if (!blob) {
        setCameraError('No se pudo procesar la foto. Inténtalo de nuevo.')
        return
      }

      const file = new File([blob], `voz360-${Date.now()}.jpg`, { type: 'image/jpeg' })
      setPhotoFile(file)
      setDraft((current) => ({ ...current, photoName: file.name }))
      stopCamera()
    }, 'image/jpeg', 0.9)
  }

  function updateDraft(event) {
    const { name, value } = event.target
    setDraft((current) => ({ ...current, [name]: value }))
  }

  async function publishReport(event) {
    event.preventDefault()

    if (!draft.category || !draft.description.trim() || !draft.location.trim()) {
      setFormError('Completa categoría, descripción y ubicación para publicar.')
      return
    }

    try {
      const report = await createIncidentReport({ ...draft, photoFile })
      setReports((current) => [report, ...current])
      setDraft({ category: '', description: '', location: '', photoName: '' })
      setPhotoFile(null)
      stopCamera()
      setIsModalOpen(false)
      setPublishedMessage(`Reporte #${report.id} enviado. Recibirás una notificación de confirmación.`)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No se pudo publicar el reporte.')
    }
  }

  return (
    <section className="home-page" aria-labelledby="home-title">
      <title>{session ? 'Voz360 · Mis reportes' : 'Voz360 · Inicio de sesión'}</title>

      {session ? (
        <div className="dashboard">
          <aside className="dashboard__rail" aria-label="Resumen de reportes">
            <p className="dashboard__kicker">Panel comunitario</p>
            <h1 id="home-title">Mis reportes</h1>
            <p className="dashboard__intro">
              {displayName ? `Hola, ${displayName}.` : authenticatedEmail ? `Hola, ${authenticatedEmail.split('@')[0]}.` : 'Hola.'}{' '}
              Revisa el estado de tus solicitudes.
            </p>

            <div className="dashboard__summary">
              <div><strong>{reports.filter((report) => report.status !== 'Atendido').length}</strong><span>Activos</span></div>
              <div><strong>{reports.filter((report) => report.status === 'Atendido').length}</strong><span>Atendidos</span></div>
              <div><strong>360°</strong><span>Seguimiento</span></div>
            </div>

            {managerRequestPending && (
              <p className="dashboard__request-status" role="status">
                Solicitud de acceso como gestor pendiente de aprobación.
              </p>
            )}

            <div className="dashboard__offline" role="status">
              <span aria-hidden="true">●</span>
              <p><strong>Modo conectado</strong><span>Los datos están disponibles</span></p>
            </div>

            <button type="button" className="dashboard__logout" onClick={handleLogout}>Cerrar sesión</button>
            {!managerRequestPending && (
              <button
                type="button"
                className="dashboard__manager-request"
                onClick={handleManagerRequest}
                disabled={isRequestingManager}
              >
                {isRequestingManager ? 'Enviando solicitud…' : 'Solicitar acceso como gestor'}
              </button>
            )}
          </aside>

          <div className="dashboard__main">
            <div className="dashboard__toolbar">
              <button type="button" className="button dashboard__new" onClick={openModal}>
                <span aria-hidden="true">＋</span> Nuevo reporte
              </button>
              <NotificationInbox userId={session.user.id} />
              <label className="dashboard__search">
                <span aria-hidden="true">⌕</span>
                <span className="sr-only">Buscar reportes</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por folio o lugar"
                />
              </label>
            </div>

            {feedback && (
              <p className={`home-page__feedback home-page__feedback--${feedback.type}`} role="status">
                {feedback.message}
              </p>
            )}
            {publishedMessage && (
              <p className="dashboard__published" role="status">{publishedMessage}</p>
            )}

            <div className="dashboard__filters" aria-label="Filtrar reportes">
              {['Todos', 'Pendiente', 'En revisión', 'Atendido'].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={activeFilter === filter ? 'is-active' : ''}
                  onClick={() => setActiveFilter(filter)}
                  aria-pressed={activeFilter === filter}
                >
                  {filter}
                </button>
              ))}
            </div>

            <div className="report-list" aria-live="polite">
              {visibleReports.length ? visibleReports.map((report) => (
                <article className="report-card" key={report.id}>
                  <div className="report-card__top">
                    <span className="report-card__folio">V360-{report.id}</span>
                    <span className={`status status--${report.status.toLowerCase().replace(' ', '-')}`}>
                      {report.status}
                    </span>
                  </div>
                  <h2>{report.description.length > 48 ? `${report.description.slice(0, 48)}…` : report.description}</h2>
                  <p className="report-card__description">{report.description}</p>
                  <div className="report-card__meta">
                    <span><b>Tipo</b> {report.category}</span>
                    <span><b>Lugar</b> {report.location}</span>
                    <span><b>Fecha</b> {new Date(report.created_at).toLocaleDateString('es')}</span>
                  </div>
                  {report.manager_response && (
                    <p className="report-card__response"><b>Respuesta institucional:</b> {report.manager_response}</p>
                  )}
                  {report.photo_url && (
                    <img
                      className="report-card__photo"
                      src={report.photo_url}
                      alt={`Evidencia fotográfica del reporte V360-${report.id}`}
                      loading="lazy"
                    />
                  )}
                </article>
              )) : (
                <div className="report-list__empty">
                  <strong>No encontramos reportes.</strong>
                  <span>Prueba otra búsqueda o cambia el filtro.</span>
                </div>
              )}
            </div>
          </div>

          {isModalOpen && (
            <div className="report-modal-backdrop" role="presentation" onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeModal()
            }}>
              <section className="report-modal" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
                <div className="report-modal__header">
                  <div>
                    <p>Nuevo registro</p>
                    <h2 id="report-modal-title">Describe lo ocurrido</h2>
                  </div>
                  <button type="button" className="report-modal__close" onClick={closeModal} aria-label="Cerrar">×</button>
                </div>

                <form onSubmit={publishReport} noValidate>
                  {formError && <p className="report-modal__error" role="alert">{formError}</p>}
                  <label>
                    Categoría
                    <select name="category" value={draft.category} onChange={updateDraft}>
                      <option value="">Selecciona una categoría</option>
                      <option value="Convivencia">Convivencia</option>
                      <option value="Infraestructura">Infraestructura</option>
                      <option value="Servicios">Servicios</option>
                      <option value="Seguridad">Seguridad</option>
                    </select>
                  </label>
                  <label>
                    Descripción
                    <textarea
                      name="description"
                      value={draft.description}
                      onChange={updateDraft}
                      rows="4"
                      placeholder="Explica qué sucedió y cuándo..."
                    />
                  </label>
                  <label>
                    Ubicación
                    <input
                      name="location"
                      value={draft.location}
                      onChange={updateDraft}
                      placeholder="Ej. Edificio B, aula 108"
                    />
                  </label>
                  <fieldset className="report-modal__evidence">
                    <legend>Evidencia fotográfica <span>Opcional</span></legend>
                    <div className="report-modal__evidence-options">
                      <label className="report-modal__upload">
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                          onChange={(event) => {
                            stopCamera()
                            const file = event.currentTarget.files?.[0] ?? null
                            setFormError('')
                            try {
                              validateIncidentPhoto(file)
                            } catch (error) {
                              event.currentTarget.value = ''
                              setPhotoFile(null)
                              setDraft((current) => ({ ...current, photoName: '' }))
                              setFormError(error instanceof Error ? error.message : 'La imagen seleccionada no es válida.')
                              return
                            }
                            setPhotoFile(file)
                            setDraft((current) => ({
                              ...current,
                              photoName: file?.name ?? '',
                            }))
                          }}
                        />
                        <span className="report-modal__upload-button">
                          <span aria-hidden="true">＋</span>
                          <span>{draft.photoName || 'Subir archivo'}</span>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="button button--secondary report-modal__camera-toggle"
                        onClick={cameraStream || isCameraStarting ? stopCamera : startCamera}
                        aria-expanded={Boolean(cameraStream || isCameraStarting)}
                      >
                        {cameraStream ? 'Cancelar cámara' : isCameraStarting ? 'Cancelar activación' : 'Tomar una foto'}
                      </button>
                    </div>
                    <p className="report-modal__evidence-note">
                      La imagen se guarda de forma privada y solo es visible para ti y el equipo gestor.
                    </p>
                    {cameraError && <p className="report-modal__error" role="alert">{cameraError}</p>}
                    {cameraStream && (
                      <div className="report-modal__camera-view">
                        <video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Vista previa de la cámara" />
                        <div className="report-modal__camera-actions">
                          <button type="button" className="button" onClick={captureCameraPhoto}>Capturar foto</button>
                        </div>
                      </div>
                    )}
                    {photoFile && (
                      <p className="report-modal__photo-status" role="status">
                        Evidencia seleccionada: <strong>{photoFile.name}</strong>
                      </p>
                    )}
                  </fieldset>
                  <div className="report-modal__actions">
                    <button type="button" className="button button--secondary" onClick={closeModal}>Cancelar</button>
                    <button type="submit" className="button">Publicar reporte</button>
                  </div>
                </form>
              </section>
            </div>
          )}
        </div>
      ) : (
        <div className="login-layout">
          <div className="home-page__intro">
            <div className="signal-motif" aria-hidden="true">
              <span /><span /><span /><span />
            </div>
            <p className="home-page__eyebrow">Plataforma comunitaria</p>
            <h1 id="home-title">Tu voz<br />importa.</h1>
            <p className="home-page__lead">
              Un canal institucional para reconocer incidentes, acompañar a quienes participan y resolver con trazabilidad.
            </p>
            <div className="home-page__promise">
              <span aria-hidden="true">01</span>
              <p><strong>Escucha cada voz</strong><span>Reporta de forma clara y segura.</span></p>
            </div>
          </div>

          <div className="home-page__panel">
          <form className="home-page__form" onSubmit={handleSubmit} noValidate={!isSupabaseConfigured}>
            <p className="home-page__form-kicker">Acceso seguro</p>
            <h2>{isRegistering ? 'Crea tu cuenta' : 'Inicia sesión'}</h2>
            <p className="home-page__form-copy">
              {isRegistering ? 'Regístrate para reportar incidentes y seguir su atención.' : 'Ingresa tus datos para acceder a tu cuenta.'}
            </p>

            {feedback && (
              <p className={`home-page__feedback home-page__feedback--${feedback.type}`} role="alert">
                {feedback.message}
              </p>
            )}

            {isRegistering && (
              <>
                <div className="home-page__field">
                  <label htmlFor="display-name">Nombre</label>
                  <input
                    id="display-name"
                    name="display-name"
                    autoComplete="name"
                    required
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <div className="home-page__field">
                  <label htmlFor="account-type">Tipo de acceso</label>
                  <select
                    id="account-type"
                    value={accountType}
                    onChange={(event) => setAccountType(event.target.value)}
                    disabled={isSubmitting}
                  >
                    <option value="reporter">Reportante</option>
                    <option value="manager">Solicitar acceso como gestor</option>
                  </select>
                  {accountType === 'manager' && (
                    <span className="home-page__field-hint">
                      El acceso de gestor requiere aprobación institucional.
                    </span>
                  )}
                </div>
              </>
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
                autoComplete={isRegistering ? 'new-password' : 'current-password'}
                required
                minLength={isRegistering ? 8 : undefined}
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
                  ? isRegistering ? 'Creando cuenta…' : 'Iniciando sesión…'
                  : isRegistering ? 'Crear cuenta' : 'Iniciar sesión'}
            </button>

            <button
              type="button"
              className="home-page__mode-switch"
              onClick={() => {
                setFeedback(null)
                setIsRegistering((current) => !current)
              }}
              disabled={isSubmitting || isRestoringSession || !isSupabaseConfigured}
            >
              {isRegistering ? 'Ya tengo una cuenta · Iniciar sesión' : '¿Primera vez? Crear cuenta'}
            </button>

            {!isSupabaseConfigured && (
              <p className="home-page__setup">
                Configura las variables de Supabase para habilitar el acceso.
              </p>
            )}
          </form>
          </div>
          </div>
        )}
    </section>
  )
}

export default HomePage
