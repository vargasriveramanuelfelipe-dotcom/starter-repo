import { getSupabaseClient } from '../../lib/supabaseClient.js'

export async function getNotifications(userId) {
  const { data, error } = await getSupabaseClient()
    .from('notifications')
    .select('id, report_id, title, message, created_at, read_at')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(30)

  if (error) throw new Error(`No se pudieron cargar las notificaciones: ${error.message}`)
  return data
}

export async function markNotificationRead(notificationId) {
  const { error } = await getSupabaseClient()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)

  if (error) throw new Error(`No se pudo marcar la notificación: ${error.message}`)
}

export function subscribeToNotifications(userId, onNotification) {
  const supabase = getSupabaseClient()
  const channel = supabase
    .channel(`notifications-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${userId}`,
      },
      (payload) => onNotification(payload.new),
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
