import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import NotificationInbox from '../../components/NotificationInbox/NotificationInbox.jsx'
import { getCurrentSession, logout } from '../../services/api/authService.js'
import { getIncidentReports, updateIncidentReport } from '../../services/api/incidentReportService.js'
import { approveManagerRequest, getManagerRequests, getProfile } from '../../services/api/profileService.js'
import './AdminPage.css'

function AdminPage() {
  const [session, setSession] = useState(null)
  const [access, setAccess] = useState('loading')
  const [reports, setReports] = useState([])
  const [managerRequests, setManagerRequests] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [filter, setFilter] = useState('Todos')
  const [search, setSearch] = useState('')
  const [response, setResponse] = useState('')
  const [savedMessage, setSavedMessage] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  async function loadAdminData() {
    const [reportRows, requestRows] = await Promise.all([
      getIncidentReports(),
      getManagerRequests(),
    ])
    setReports(reportRows)
    setManagerRequests(requestRows)
    setSelectedId((current) => current ?? reportRows[0]?.id ?? null)
  }

  useEffect(() => {
    let active = true
    async function checkAccess() {
      try {
        const currentSession = await getCurrentSession()
        if (!currentSession) {
          if (active) setAccess('unauthenticated')
          return
        }

        const profile = await getProfile(currentSession.user.id)
        if (profile.role !== 'manager') {
          if (active) setAccess(profile.manager_requested ? 'pending' : 'forbidden')
          return
        }

        if (!active) return
        setSession(currentSession)
        await loadAdminData()
        if (active) setAccess('manager')
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar la gestión.')
          setAccess('error')
        }
      }
    }

    checkAccess()
    return () => { active = false }
  }, [])

  const selected = reports.find((report) => report.id === selectedId) ?? null
  const visibleReports = useMemo(() => reports.filter((report) => {
    const matchesFilter = filter === 'Todos' || report.status === filter
    const text = `${report.id} ${report.description} ${report.category} ${report.location}`.toLowerCase()
    return matchesFilter && text.includes(search.trim().toLowerCase())
  }), [filter, reports, search])

  async function changeStatus(status) {
    if (!selected) return
    setError('')
    setSavedMessage('')
    setIsSaving(true)
    try {
      await updateIncidentReport(selected.id, {
        status,
        managerResponse: selected.manager_response,
      })
      await loadAdminData()
      setSavedMessage(`El reporte V360-${selected.id} se actualizó a ${status}. Se notificó al reportante.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo actualizar el estado.')
    } finally {
      setIsSaving(false)
    }
  }

  async function saveResponse(event) {
    event.preventDefault()
    if (!selected || !response.trim()) return
    setError('')
    setSavedMessage('')
    setIsSaving(true)
    try {
      await updateIncidentReport(selected.id, {
        status: selected.status,
        managerResponse: response.trim(),
      })
      await loadAdminData()
      setResponse('')
      setSavedMessage(`La respuesta fue guardada y se notificó al reportante del folio V360-${selected.id}.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo enviar la respuesta.')
    } finally {
      setIsSaving(false)
    }
  }

  async function approveRequest(userId) {
    setError('')
    try {
      await approveManagerRequest(userId)
      await loadAdminData()
      setSavedMessage('Solicitud aprobada. La cuenta ya tiene acceso de gestor.')
    } catch (approvalError) {
      setError(approvalError instanceof Error ? approvalError.message : 'No se pudo aprobar la solicitud.')
    }
  }

  async function handleLogout() {
    try {
      await logout()
      setSession(null)
      setAccess('unauthenticated')
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : 'No se pudo cerrar la sesión.')
    }
  }

  if (access === 'loading') {
    return (
      <section className="admin-access" role="status">
        <title>Voz360 · Gestión institucional</title>
        <p>Verificando acceso de gestor…</p>
      </section>
    )
  }

  if (access !== 'manager') {
    const messages = {
      unauthenticated: 'Inicia sesión con una cuenta autorizada para acceder a la gestión.',
      pending: 'Tu solicitud de acceso como gestor está pendiente de aprobación. Puedes iniciar sesión para reportar mientras tanto.',
      forbidden: 'Esta sección es exclusiva para gestores institucionales.',
      error: error || 'No se pudo verificar el acceso.',
    }
    return (
      <section className="admin-access" aria-labelledby="admin-access-title">
        <title>Voz360 · Gestión institucional</title>
        <p className="admin-page__kicker">Acceso restringido</p>
        <h1 id="admin-access-title">Gestión institucional</h1>
        <p>{messages[access]}</p>
        {error && access !== 'error' && <p className="admin-access__error" role="alert">{error}</p>}
        <Link className="button" to="/">Ir al inicio</Link>
      </section>
    )
  }

  return (
    <section className="admin-page" aria-labelledby="admin-title">
      <title>Voz360 · Gestión de incidentes</title>
      <header className="admin-page__header">
        <div>
          <p className="admin-page__kicker">Gestión de incidentes</p>
          <h1 id="admin-title">Bandeja institucional</h1>
        </div>
        <div className="admin-page__header-actions">
          <NotificationInbox userId={session.user.id} onNewNotification={loadAdminData} />
          <button type="button" className="admin-page__logout" onClick={handleLogout}>Cerrar sesión</button>
        </div>
      </header>

      <div className="admin-page__counts" aria-label="Resumen de reportes">
        <span><strong>{reports.length}</strong> Total</span>
        <span><strong>{reports.filter((item) => item.status === 'Pendiente').length}</strong> Pendientes</span>
        <span><strong>{reports.filter((item) => item.status === 'En revisión').length}</strong> En revisión</span>
      </div>

      {managerRequests.length > 0 && (
        <section className="manager-requests" aria-labelledby="manager-requests-title">
          <div>
            <p className="admin-page__kicker">Revisión de acceso</p>
            <h2 id="manager-requests-title">Solicitudes para ser gestor</h2>
          </div>
          {managerRequests.map((request) => (
            <article key={request.id} className="manager-requests__item">
              <p><strong>{request.display_name}</strong><span>{request.email}</span></p>
              <button type="button" className="button" onClick={() => approveRequest(request.id)}>Aprobar gestor</button>
            </article>
          ))}
        </section>
      )}

      <div className="admin-page__toolbar">
        <label className="admin-page__search">
          <span aria-hidden="true">⌕</span>
          <span className="sr-only">Buscar reportes</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar folio, categoría o lugar" />
        </label>
        <div className="admin-page__filters" aria-label="Filtrar reportes">
          {['Todos', 'Pendiente', 'En revisión', 'Atendido'].map((item) => (
            <button type="button" key={item} className={filter === item ? 'is-active' : ''} onClick={() => setFilter(item)} aria-pressed={filter === item}>
              {item}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="admin-page__error" role="alert">{error}</p>}
      {savedMessage && <p className="admin-page__saved" role="status">{savedMessage}</p>}

      <div className="admin-layout">
        <div className="admin-list" aria-label="Reportes">
          {visibleReports.map((report) => (
            <button type="button" className={`admin-list__item ${selected?.id === report.id ? 'is-selected' : ''}`} key={report.id} onClick={() => { setSelectedId(report.id); setSavedMessage('') }}>
              <span className="admin-list__top">
                <b>V360-{report.id}</b>
                <span className={`status status--${report.status.toLowerCase().replace(' ', '-')}`}>{report.status}</span>
              </span>
              <strong>{report.description.length > 60 ? `${report.description.slice(0, 60)}…` : report.description}</strong>
              <span>{report.category} · {report.location}</span>
            </button>
          ))}
          {!visibleReports.length && <div className="admin-list__empty">No hay reportes con estos filtros.</div>}
        </div>

        {selected ? (
          <article className="admin-detail" aria-labelledby="detail-title">
            <div className="admin-detail__header">
              <div><p>V360-{selected.id}</p><h2 id="detail-title">{selected.description}</h2></div>
              <label>
                Estado
                <select value={selected.status} disabled={isSaving} onChange={(event) => changeStatus(event.target.value)}>
                  <option>Pendiente</option>
                  <option>En revisión</option>
                  <option>Atendido</option>
                </select>
              </label>
            </div>
            <dl className="admin-detail__meta">
              <div><dt>Categoría</dt><dd>{selected.category}</dd></div>
              <div><dt>Ubicación</dt><dd>{selected.location}</dd></div>
              <div><dt>Reportado</dt><dd>{new Date(selected.created_at).toLocaleString('es')}</dd></div>
            </dl>
            {selected.photo_url && (
              <figure className="admin-detail__evidence">
                <img
                  src={selected.photo_url}
                  alt={`Evidencia fotográfica del reporte V360-${selected.id}`}
                  loading="lazy"
                />
                <figcaption>Evidencia fotográfica</figcaption>
              </figure>
            )}
            <form className="admin-detail__response" onSubmit={saveResponse}>
              <label htmlFor="admin-response">Respuesta al reportante</label>
              <textarea id="admin-response" value={response} onChange={(event) => setResponse(event.target.value)} rows="4" placeholder="Informa qué acción se realizó o qué sigue..." />
              <button type="submit" className="button" disabled={isSaving || !response.trim()}>
                {isSaving ? 'Guardando…' : 'Enviar respuesta'}
              </button>
            </form>
            {selected.manager_response && (
              <p className="admin-detail__existing-response"><strong>Respuesta guardada:</strong> {selected.manager_response}</p>
            )}
          </article>
        ) : (
          <div className="admin-detail admin-detail__empty">Selecciona un reporte para revisarlo.</div>
        )}
      </div>
    </section>
  )
}

export default AdminPage
