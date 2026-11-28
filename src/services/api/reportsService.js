import { getSupabaseClient } from '../../lib/supabaseClient.js'

const TABLE_NAME = 'reports'
const REPORT_COLUMNS =
  'id, created_at, description, user_id, photo_id, users!fk_reports_user(id, name, role), photos!fk_reports_photo(id, photo_url, created_at)'

export async function getReports() {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select(REPORT_COLUMNS)
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(`No se pudieron cargar los reportes: ${error.message}`)
  }
  return data
}

export async function getReportById(id) {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select(REPORT_COLUMNS)
    .eq('id', id)
    .maybeSingle()

  if (error) {
    throw new Error(`No se pudo cargar el reporte: ${error.message}`)
  }
  return data
}

export async function createReport({
  description,
  userId,
  photoId = null,
} = {}) {
  if (typeof description !== 'string' || !description.trim()) {
    throw new Error('La descripción del reporte es obligatoria.')
  }

  if (userId === undefined || userId === null || userId === '') {
    throw new Error('El usuario del reporte es obligatorio.')
  }

  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .insert({
      description: description.trim(),
      user_id: userId,
      photo_id: photoId,
    })
    .select(REPORT_COLUMNS)
    .single()

  if (error) {
    throw new Error(`No se pudo crear el reporte: ${error.message}`)
  }
  return data
}

export async function updateReport(id, changes = {}) {
  const updates = {}

  if (Object.prototype.hasOwnProperty.call(changes, 'description')) {
    if (
      typeof changes.description !== 'string' ||
      !changes.description.trim()
    ) {
      throw new Error('La descripción del reporte no puede estar vacía.')
    }
    updates.description = changes.description.trim()
  }

  if (Object.prototype.hasOwnProperty.call(changes, 'userId')) {
    updates.user_id = changes.userId
  }

  if (Object.prototype.hasOwnProperty.call(changes, 'photoId')) {
    updates.photo_id = changes.photoId
  }

  if (Object.keys(updates).length === 0) {
    throw new Error('Debes indicar al menos un campo para actualizar.')
  }

  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .update(updates)
    .eq('id', id)
    .select(REPORT_COLUMNS)
    .single()

  if (error) {
    throw new Error(`No se pudo actualizar el reporte: ${error.message}`)
  }
  return data
}

export async function deleteReport(id) {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .eq('id', id)
    .select('id')
    .single()

  if (error) {
    throw new Error(`No se pudo eliminar el reporte: ${error.message}`)
  }
  return data
}