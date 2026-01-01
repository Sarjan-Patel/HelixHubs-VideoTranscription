'use server'

import { createClient } from '@/lib/supabase/server'

export async function createWorkspace(formData: FormData) {
  console.log('[createWorkspace] Starting workspace creation...')

  const supabase = await createClient()

  const name = formData.get('name') as string
  const slug = formData.get('slug') as string

  console.log('[createWorkspace] Input:', { name, slug })

  if (!name || !slug) {
    console.log('[createWorkspace] Error: Missing name or slug')
    return { error: 'Name and slug are required' }
  }

  // Get current user
  console.log('[createWorkspace] Fetching current user...')
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError) {
    console.error('[createWorkspace] User error:', userError)
    return { error: 'You must be logged in to create a workspace' }
  }

  if (!user) {
    console.log('[createWorkspace] No user found')
    return { error: 'You must be logged in to create a workspace' }
  }

  console.log('[createWorkspace] User found:', { id: user.id, email: user.email })

  // Generate workspace ID client-side
  const workspaceId = crypto.randomUUID()
  console.log('[createWorkspace] Generated workspace ID:', workspaceId)

  // Create workspace (without .select() to avoid RLS issue)
  // The database has a unique constraint on slug, so duplicates will fail
  console.log('[createWorkspace] Inserting workspace...')
  const { error: workspaceError } = await supabase
    .from('workspaces')
    .insert({
      id: workspaceId,
      name,
      slug,
      plan_type: 'free',
    })

  if (workspaceError) {
    console.error('[createWorkspace] Workspace insert error:', {
      code: workspaceError.code,
      message: workspaceError.message,
      details: workspaceError.details,
      hint: workspaceError.hint,
    })
    // Check if it's a unique constraint violation
    if (workspaceError.code === '23505') {
      return { error: 'This workspace URL is already taken' }
    }
    return { error: `Failed to create workspace: ${workspaceError.message}` }
  }

  console.log('[createWorkspace] Workspace created successfully')

  // Add creator as owner
  console.log('[createWorkspace] Adding user as owner...')
  const { error: memberError } = await supabase
    .from('workspace_members')
    .insert({
      workspace_id: workspaceId,
      user_id: user.id,
      role: 'owner',
    })

  if (memberError) {
    console.error('[createWorkspace] Member insert error:', {
      code: memberError.code,
      message: memberError.message,
      details: memberError.details,
      hint: memberError.hint,
    })
    // Try to delete the workspace since we couldn't add the member
    console.log('[createWorkspace] Rolling back workspace creation...')
    await supabase.from('workspaces').delete().eq('id', workspaceId)
    return { error: `Failed to add member: ${memberError.message}` }
  }

  console.log('[createWorkspace] Member added successfully')
  console.log('[createWorkspace] Workspace creation complete:', workspaceId)

  return { workspaceId }
}
