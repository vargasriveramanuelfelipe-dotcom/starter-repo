import { getSupabaseClient } from '../../lib/supabaseClient.js'

export async function login(email, password) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : ''

  if (!normalizedEmail || typeof password !== 'string' || !password) {
    throw new Error('Debes ingresar tu correo electrónico y contraseña.')
  }

  const supabase = getSupabaseClient()
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  })

  if (error) {
    throw new Error(`No se pudo iniciar sesión: ${error.message}`)
  }

  return data
}

export async function register({ displayName, email, password, requestManager }) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : ''
  const normalizedName = typeof displayName === 'string' ? displayName.trim() : ''

  if (!normalizedName || !normalizedEmail || typeof password !== 'string' || password.length < 8) {
    throw new Error('Ingresa tu nombre, correo y una contraseña de al menos 8 caracteres.')
  }

  const { data, error } = await getSupabaseClient().auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        display_name: normalizedName,
        request_manager: Boolean(requestManager),
      },
    },
  })

  if (error) throw new Error(`No se pudo crear la cuenta: ${error.message}`)
  return data
}

export async function getCurrentSession() {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.auth.getSession()

  if (error) {
    throw new Error(`No se pudo recuperar la sesión: ${error.message}`)
  }

  if (!data.session) {
    return null
  }

  const { error: userError } = await supabase.auth.getUser()
  if (userError) {
    throw new Error(`No se pudo validar la sesión: ${userError.message}`)
  }

  return data.session
}

export async function logout() {
  const supabase = getSupabaseClient()
  const { error } = await supabase.auth.signOut()

  if (error) {
    throw new Error(`No se pudo cerrar la sesión: ${error.message}`)
  }
}