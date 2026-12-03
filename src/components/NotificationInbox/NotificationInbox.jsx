import { useEffect, useRef, useState } from 'react'
import {
  getNotifications,
  markNotificationRead,
  subscribeToNotifications,
} from '../../services/api/notificationService.js'
import './NotificationInbox.css'

function NotificationInbox({ userId, onNewNotification }) {
  const [notifications, setNotifications] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [error, setError] = useState('')
  const onNewNotificationRef = useRef(onNewNotification)
  onNewNotificationRef.current = onNewNotification

  useEffect(() => {
    let active = true
    let unsubscribe = () => {}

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

    return () => {
      active = false
      unsubscribe()
    }
  }, [userId])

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
        type="button"
        className="notification-inbox__toggle"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-label={`Notificaciones${unreadCount ? `, ${unreadCount} sin leer` : ''}`}
      >
        <span aria-hidden="true">♢</span>
        <span>Notificaciones</span>
        {unreadCount > 0 && <b>{unreadCount > 9 ? '9+' : unreadCount}</b>}
      </button>
      {isOpen && (
        <section className="notification-inbox__panel" aria-label="Bandeja de notificaciones">
          <div className="notification-inbox__heading">
            <h2>Notificaciones</h2>
            <span>{unreadCount} sin leer</span>
          </div>
          {error && <p className="notification-inbox__error" role="alert">{error}</p>}
          {notifications.length ? (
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
