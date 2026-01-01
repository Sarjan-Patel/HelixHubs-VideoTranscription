'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { randomBytes } from 'crypto'

type WorkspaceRole = 'admin' | 'editor' | 'viewer'

interface ActionResult {
  success: boolean
  error?: string
  code?: string
}

// Generate a human-readable access code
function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // Exclude confusing chars like 0/O, 1/I
  let code = ''
  const bytes = randomBytes(8)
  for (let i = 0; i < 8; i++) {
    code += chars[bytes[i] % chars.length]
    if (i === 3) code += '-' // Add dash in middle: XXXX-XXXX
  }
  return code
}

export async function createAccessCode(
  workspaceId: string,
  name: string,
  role: WorkspaceRole
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check if user has permission to create codes
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return { success: false, error: 'You do not have permission to create access codes' }
  }

  // Generate unique code
  let code = generateAccessCode()
  let attempts = 0
  while (attempts < 5) {
    const { data: existing } = await supabase
      .from('access_codes')
      .select('id')
      .eq('code', code)
      .single()

    if (!existing) break
    code = generateAccessCode()
    attempts++
  }

  // Create access code
  const { error } = await supabase.from('access_codes').insert({
    code,
    name,
    workspace_id: workspaceId,
    role,
  })

  if (error) {
    console.error('Failed to create access code:', error)
    return { success: false, error: 'Failed to create access code' }
  }

  revalidatePath(`/workspace/${workspaceId}/settings/members`)

  return { success: true, code }
}

export async function deactivateAccessCode(
  workspaceId: string,
  codeId: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check permission
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return { success: false, error: 'You do not have permission to deactivate codes' }
  }

  const { error } = await supabase
    .from('access_codes')
    .update({ is_active: false })
    .eq('id', codeId)
    .eq('workspace_id', workspaceId)

  if (error) {
    return { success: false, error: 'Failed to deactivate code' }
  }

  revalidatePath(`/workspace/${workspaceId}/settings/members`)

  return { success: true }
}

export async function updateMemberRole(
  workspaceId: string,
  memberId: string,
  newRole: WorkspaceRole
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check permission
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return { success: false, error: 'You do not have permission to change roles' }
  }

  // Can't change owner's role
  const { data: targetMember } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', memberId)
    .single()

  if (targetMember?.role === 'owner') {
    return { success: false, error: 'Cannot change the owner\'s role' }
  }

  // Admin can't promote to admin (only owner can)
  if (membership.role === 'admin' && newRole === 'admin') {
    return { success: false, error: 'Only owners can promote members to admin' }
  }

  const { error } = await supabase
    .from('workspace_members')
    .update({ role: newRole })
    .eq('workspace_id', workspaceId)
    .eq('user_id', memberId)

  if (error) {
    return { success: false, error: 'Failed to update member role' }
  }

  revalidatePath(`/workspace/${workspaceId}/settings/members`)

  return { success: true }
}

export async function removeMember(
  workspaceId: string,
  memberId: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check permission
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  // User can remove themselves, or owner can remove anyone
  const isSelf = user.id === memberId
  const isOwner = membership?.role === 'owner'

  if (!isSelf && !isOwner) {
    return { success: false, error: 'You do not have permission to remove this member' }
  }

  // Can't remove the owner (they must transfer ownership first)
  const { data: targetMember } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', memberId)
    .single()

  if (targetMember?.role === 'owner') {
    return { success: false, error: 'The owner cannot be removed. Transfer ownership first.' }
  }

  const { error } = await supabase
    .from('workspace_members')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('user_id', memberId)

  if (error) {
    return { success: false, error: 'Failed to remove member' }
  }

  revalidatePath(`/workspace/${workspaceId}/settings/members`)

  return { success: true }
}
