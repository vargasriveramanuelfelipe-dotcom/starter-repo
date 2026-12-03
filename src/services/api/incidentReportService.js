import { getSupabaseClient } from '../../lib/supabaseClient.js'

export async function getIncidentReports({ ownOnly = false } = {}) {
  let query = getSupabaseClient()
    .from('incident_reports')
    .select('id, reporter_id, category, description, location, status, manager_response, created_at')
    .order('created_at', { ascending: false })

  if (ownOnly) {
    const { data: sessionData, error: sessionError } =
      await getSupabaseClient().auth.getSession()
    if (sessionError) throw new Error(`No se pudo validar la sesión: ${sessionError.message}`)
    if (!sessionData.session) throw new Error('Debes iniciar sesión para consultar reportes.')
    query = query.eq('reporter_id', sessionData.session.user.id)
  }

  const { data, error } = await query
  if (error) throw new Error(`No se pudieron cargar los reportes: ${error.message}`)
  return data
}

export async function createIncidentReport({ category, description, location }) {
  const { data: sessionData, error: sessionError } =
    await getSupabaseClient().auth.getSession()
  if (sessionError) throw new Error(`No se pudo validar la sesión: ${sessionError.message}`)
  if (!sessionData.session) throw new Error('Debes iniciar sesión para publicar un reporte.')

  const { data, error } = await getSupabaseClient()
    .from('incident_reports')
    .insert({
      reporter_id: sessionData.session.user.id,
      category,
      description: description.trim(),
      location: location.trim(),
    })
    .select('id, reporter_id, category, description, location, status, manager_response, created_at')
    .single()

  if (error) throw new Error(`No se pudo publicar el reporte: ${error.message}`)
  return data
}

export async function updateIncidentReport(id, { status, managerResponse }) {
  const { data, error } = await getSupabaseClient()
    .from('incident_reports')
    .update({ status, manager_response: managerResponse })
    .eq('id', id)
    .select('id')
    .single()

  if (error) throw new Error(`No se pudo actualizar el reporte: ${error.message}`)
  return data
}
