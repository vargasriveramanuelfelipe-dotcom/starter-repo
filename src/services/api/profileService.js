import { getSupabaseClient } from '../../lib/supabaseClient.js'

export async function getProfile(userId) {
  const { data, error } = await getSupabaseClient()
    .from('profiles')
    .select('id, email, display_name, role, manager_requested')
    .eq('id', userId)
    .single()

  if (error) throw new Error(`No se pudo cargar el perfil: ${error.message}`)
  return data
}

export async function getManagerRequests() {
  const { data, error } = await getSupabaseClient()
    .from('profiles')
    .select('id, email, display_name, created_at')
    .eq('manager_requested', true)
    .order('created_at', { ascending: true })

  if (error) throw new Error(`No se pudieron cargar las solicitudes: ${error.message}`)
  return data
}

export async function approveManagerRequest(userId) {
  const { error } = await getSupabaseClient().rpc('approve_manager_request', {
    target_user_id: userId,
  })

  if (error) throw new Error(`No se pudo aprobar la solicitud: ${error.message}`)
}

export async function requestManagerAccess() {
  const { error } = await getSupabaseClient().rpc('request_manager_access')
  if (error) throw new Error(`No se pudo solicitar acceso de gestor: ${error.message}`)
}
