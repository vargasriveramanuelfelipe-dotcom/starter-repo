import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  getNotifications,
  markNotificationRead,
  subscribeToNotifications,
} from '../../services/api/notificationService.js'
import './NotificationInbox.css'

function NotificationInbox({ userId, onNewNotification }) {
  const [notifications, setNotifications] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [panelStyle, setPanelStyle] = useState(null)
  const onNewNotificationRef = useRef(onNewNotification)
  const toggleRef = useRef(null)
  const panelId = useId()
  onNewNotificationRef.current = onNewNotification

  useEffect(() => {
    let active = true
    let unsubscribe = () => {}

    setIsLoading(true)
    setError('')
    getNotifications(userId)
      .then((items) => {
        if (!active) return
        setNotifications(items)
        unsubscribe = subscribeToNotifications(userId, (notification) => {
          setNotifications((current) => [
            notification,
            ...current.filter((item) => item.id !== notification.id),
          ])
          onNewNotificationRef.current?.(notification)
        })
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Error cargando notificaciones.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [userId])

  useEffect(() => {
    if (!isOpen) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        toggleRef.current?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  useLayoutEffect(() => {
    if (!isOpen || !toggleRef.current) {
      setPanelStyle(null)
      return undefined
    }

    function updatePanelPosition() {
      if (!window.matchMedia('(max-width: 560px)').matches) {
        setPanelStyle(null)
        return
      }

      const toggleBounds = toggleRef.current?.getBoundingClientRect()
      if (!toggleBounds) return

      const margin = 12
      const maxHeight = Math.min(448, window.innerHeight - margin * 2)
      const spaceBelow = window.innerHeight - toggleBounds.bottom - 8 - margin
      const spaceAbove = toggleBounds.top - 8 - margin
      const opensAbove = spaceBelow < Math.min(220, maxHeight) && spaceAbove > spaceBelow
      const availableHeight = Math.max(120, Math.min(maxHeight, opensAbove ? spaceAbove : spaceBelow))
      const top = opensAbove
        ? Math.max(margin, toggleBounds.top - availableHeight - 8)
        : Math.min(toggleBounds.bottom + 8, window.innerHeight - margin - availableHeight)

      setPanelStyle({ top: `${top}px`, maxHeight: `${availableHeight}px` })
    }

    updatePanelPosition()
    window.addEventListener('resize', updatePanelPosition)
    window.addEventListener('scroll', updatePanelPosition, true)
    return () => {
      window.removeEventListener('resize', updatePanelPosition)
      window.removeEventListener('scroll', updatePanelPosition, true)
    }
  }, [isOpen])

  async function markAsRead(notification) {
    if (notification.read_at) return
    try {
      await markNotificationRead(notification.id)
      setNotifications((current) => current.map((item) =>
        item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item,
      ))
    } catch (markError) {
      setError(markError instanceof Error ? markError.message : 'No se pudo actualizar la notificación.')
    }
  }

  const unreadCount = notifications.filter((item) => !item.read_at).length

  return (
    <div className="notification-inbox">
      <button
        ref={toggleRef}
        type="button"
        className="notification-inbox__toggle"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={`Notificaciones${unreadCount ? `, ${unreadCount} sin leer` : ''}`}
      >
        <span aria-hidden="true">♢</span>
        <span>Notificaciones</span>
        {unreadCount > 0 && <b>{unreadCount > 9 ? '9+' : unreadCount}</b>}
      </button>
      {isOpen && (
        <section
          id={panelId}
          className="notification-inbox__panel"
          style={panelStyle ?? undefined}
          aria-label="Bandeja de notificaciones"
          aria-busy={isLoading}
        >
          <div className="notification-inbox__heading">
            <h2>Notificaciones</h2>
            <span>{unreadCount} sin leer</span>
          </div>
          {error && <p className="notification-inbox__error" role="alert">{error}</p>}
          {isLoading ? (
            <p className="notification-inbox__empty" role="status">Cargando notificaciones…</p>
          ) : notifications.length ? (
            <ul>
              {notifications.map((notification) => (
                <li key={notification.id} className={!notification.read_at ? 'is-unread' : ''}>
                  <button type="button" onClick={() => markAsRead(notification)}>
                    <strong>{notification.title}</strong>
                    <span>{notification.message}</span>
                    <time dateTime={notification.created_at}>
                      {new Date(notification.created_at).toLocaleString('es', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </time>
                  </button>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <p className="notification-inbox__empty">Aún no tienes notificaciones.</p>
          ) : null}
        </section>
      )}
    </div>
  )
}

export default NotificationInbox
