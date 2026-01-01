'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

interface CodeValidationResult {
  valid: boolean
  error?: string
  code_id?: string
  name?: string
  workspace_id?: string
  role?: string
  user_id?: string
}

export async function loginWithCode(formData: FormData) {
  const supabase = await createClient()
  const code = (formData.get('code') as string)?.trim().toUpperCase()

  if (!code) {
    return { error: 'Please enter an access code' }
  }

  // Validate the access code
  const { data: validationResult, error: validationError } = await supabase
    .rpc('validate_access_code', { input_code: code })

  if (validationError) {
    console.error('Code validation error:', validationError)
    return { error: 'Failed to validate code. Please try again.' }
  }

  const result = validationResult as unknown as CodeValidationResult

  if (!result.valid) {
    return { error: result.error || 'Invalid access code' }
  }

  // Check if this code is already linked to a user
  if (result.user_id) {
    // Code already has a user - sign in as that user using anonymous auth
    // We'll store the code in a cookie for session management
    const cookieStore = await cookies()
    cookieStore.set('access_code', code, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    })

    // Sign in anonymously (creates a session)
    const { error: signInError } = await supabase.auth.signInAnonymously({
      options: {
        data: {
          access_code: code,
          name: result.name,
        },
      },
    })

    if (signInError) {
      console.error('Sign in error:', signInError)
      return { error: 'Failed to sign in. Please try again.' }
    }
  } else {
    // First time using this code - create anonymous user and link
    const { data: authData, error: signInError } = await supabase.auth.signInAnonymously({
      options: {
        data: {
          access_code: code,
          name: result.name,
        },
      },
    })

    if (signInError || !authData.user) {
      console.error('Sign in error:', signInError)
      return { error: 'Failed to create session. Please try again.' }
    }

    // Link the code to this new user
    await supabase.rpc('link_access_code', {
      input_code: code,
      input_user_id: authData.user.id,
    })

    // Update profile with name from access code
    if (result.name) {
      await supabase
        .from('profiles')
        .update({
          full_name: result.name,
          access_code_id: result.code_id,
        })
        .eq('id', authData.user.id)
    }

    // If code has a workspace, add user as member
    if (result.workspace_id) {
      await supabase
        .from('workspace_members')
        .upsert({
          workspace_id: result.workspace_id,
          user_id: authData.user.id,
          role: (result.role || 'editor') as 'owner' | 'admin' | 'editor' | 'viewer',
        })
    }

    // Store code in cookie
    const cookieStore = await cookies()
    cookieStore.set('access_code', code, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    })
  }

  redirect('/dashboard')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()

  // Clear the access code cookie
  const cookieStore = await cookies()
  cookieStore.delete('access_code')

  redirect('/login')
}
