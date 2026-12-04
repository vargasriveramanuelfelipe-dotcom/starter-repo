import { getSupabaseClient } from '../../lib/supabaseClient.js'

const INCIDENT_EVIDENCE_BUCKET = 'incident-evidence'
const INCIDENT_EVIDENCE_MAX_SIZE = 10 * 1024 * 1024
const SIGNED_URL_TTL_SECONDS = 60 * 60
const PHOTO_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}
const REPORT_COLUMNS =
  'id, reporter_id, category, description, location, status, manager_response, photo_path, created_at'

export function validateIncidentPhoto(photoFile) {
  if (!photoFile) return

  if (!Object.prototype.hasOwnProperty.call(PHOTO_TYPES, photoFile.type)) {
    throw new Error('La evidencia debe ser una imagen JPEG, PNG, WebP o GIF.')
  }
  if (photoFile.size <= 0) {
    throw new Error('El archivo de evidencia está vacío.')
  }
  if (photoFile.size > INCIDENT_EVIDENCE_MAX_SIZE) {
    throw new Error('La imagen no puede superar los 10 MiB.')
  }
}

function createRandomObjectName(photoFile) {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Este navegador no permite generar un nombre seguro para la evidencia.')
  }

  const identifier = cryptoApi.randomUUID
    ? cryptoApi.randomUUID()
    : Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('')
  return `${identifier}.${PHOTO_TYPES[photoFile.type]}`
}

async function removeUploadedEvidence(supabase, photoPath) {
  try {
    const { error } = await supabase.storage
      .from(INCIDENT_EVIDENCE_BUCKET)
      .remove([photoPath])
    return error
  } catch (error) {
    return error
  }
}

function cleanupFailureMessage(primaryMessage, cleanupError) {
  return cleanupError
    ? `${primaryMessage} Además, no se pudo eliminar la evidencia temporal: ${cleanupError.message ?? 'error desconocido'}`
    : primaryMessage
}

async function throwInsertFailure(supabase, photoPath, insertError) {
  const primaryMessage = `No se pudo publicar el reporte: ${insertError.message ?? 'error desconocido'}`
  const cleanupError = photoPath
    ? await removeUploadedEvidence(supabase, photoPath)
    : null
  throw new Error(cleanupFailureMessage(primaryMessage, cleanupError))
}

async function attachSignedPhotoUrls(reports, supabase) {
  const paths = [...new Set(reports.map((report) => report.photo_path).filter(Boolean))]
  if (!paths.length) return reports.map((report) => ({ ...report, photo_url: null }))

  const { data, error } = await supabase.storage
    .from(INCIDENT_EVIDENCE_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS)
  if (error) {
    throw new Error(`No se pudieron generar las URLs de evidencia: ${error.message}`)
  }

  const urlsByPath = new Map()
  for (const [index, result] of (data ?? []).entries()) {
    if (result.error || !result.signedUrl) {
      throw new Error(
        `No se pudo generar una URL firmada para una evidencia: ${result.error?.message ?? 'respuesta vacía'}`,
      )
    }
    urlsByPath.set(result.path ?? paths[index], result.signedUrl)
  }

  return reports.map((report) => {
    if (!report.photo_path) return { ...report, photo_url: null }
    const photoUrl = urlsByPath.get(report.photo_path)
    if (!photoUrl) {
      throw new Error('No se pudo recuperar la URL firmada de una evidencia.')
    }
    return { ...report, photo_url: photoUrl }
  })
}

export async function getIncidentReports({ ownOnly = false } = {}) {
  const supabase = getSupabaseClient()
  let query = supabase
    .from('incident_reports')
    .select(REPORT_COLUMNS)
    .order('created_at', { ascending: false })

  if (ownOnly) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw new Error(`No se pudo validar la sesión: ${sessionError.message}`)
    if (!sessionData.session) throw new Error('Debes iniciar sesión para consultar reportes.')
    query = query.eq('reporter_id', sessionData.session.user.id)
  }

  const { data, error } = await query
  if (error) throw new Error(`No se pudieron cargar los reportes: ${error.message}`)
  return attachSignedPhotoUrls(data ?? [], supabase)
}

export async function createIncidentReport({ category, description, location, photoFile }) {
  const supabase = getSupabaseClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw new Error(`No se pudo validar la sesión: ${sessionError.message}`)
  if (!sessionData.session) throw new Error('Debes iniciar sesión para publicar un reporte.')

  validateIncidentPhoto(photoFile)

  let photoPath = null
  let photoUrl = null
  if (photoFile) {
    photoPath = `${sessionData.session.user.id}/${createRandomObjectName(photoFile)}`
    const { error: uploadError } = await supabase.storage
      .from(INCIDENT_EVIDENCE_BUCKET)
      .upload(photoPath, photoFile, {
        cacheControl: '3600',
        contentType: photoFile.type,
        upsert: false,
      })

    if (uploadError) {
      throw new Error(`No se pudo subir la evidencia: ${uploadError.message}`)
    }

    try {
      const { data, error } = await supabase.storage
        .from(INCIDENT_EVIDENCE_BUCKET)
        .createSignedUrl(photoPath, SIGNED_URL_TTL_SECONDS)
      if (error) throw error
      if (!data?.signedUrl) throw new Error('Supabase no devolvió una URL firmada.')
      photoUrl = data.signedUrl
    } catch (signError) {
      const cleanupError = await removeUploadedEvidence(supabase, photoPath)
      throw new Error(cleanupFailureMessage(
        `No se pudo preparar el acceso a la evidencia: ${signError.message ?? 'error desconocido'}`,
        cleanupError,
      ))
    }
  }

  let insertResult
  try {
    insertResult = await supabase
      .from('incident_reports')
      .insert({
        reporter_id: sessionData.session.user.id,
        category,
        description: description.trim(),
        location: location.trim(),
        photo_path: photoPath,
      })
      .select(REPORT_COLUMNS)
      .single()
  } catch (insertError) {
    await throwInsertFailure(supabase, photoPath, insertError)
  }

  const { data, error } = insertResult
  if (error) await throwInsertFailure(supabase, photoPath, error)
  return { ...data, photo_url: photoUrl }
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
