'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

interface ActionResult {
  success: boolean
  error?: string
  data?: unknown
}

export async function createProject(
  workspaceId: string,
  name: string,
  description?: string
): Promise<ActionResult & { projectId?: string }> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check if user has permission
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin', 'editor'].includes(membership.role)) {
    return { success: false, error: 'You do not have permission to create projects' }
  }

  const { data, error } = await supabase
    .from('projects')
    .insert({
      workspace_id: workspaceId,
      name,
      description,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    console.error('Failed to create project:', error)
    return { success: false, error: 'Failed to create project' }
  }

  revalidatePath(`/workspace/${workspaceId}/projects`)

  return { success: true, projectId: data.id }
}

export async function saveFileMetadata(
  workspaceId: string,
  projectId: string | null,
  fileName: string,
  filePath: string,
  fileSize: number,
  mimeType: string
): Promise<ActionResult & { fileId?: string }> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  const { data, error } = await supabase
    .from('media_files')
    .insert({
      workspace_id: workspaceId,
      project_id: projectId,
      file_name: fileName,
      file_path: filePath,
      file_size: fileSize,
      mime_type: mimeType,
      status: 'uploaded',
      uploaded_by: user.id,
    })
    .select()
    .single()

  if (error) {
    console.error('Failed to save file metadata:', error)
    return { success: false, error: 'Failed to save file metadata' }
  }

  revalidatePath(`/workspace/${workspaceId}/projects`)

  return { success: true, fileId: data.id }
}

export async function deleteFile(
  workspaceId: string,
  fileId: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Get file details first
  const { data: file } = await supabase
    .from('media_files')
    .select('file_path, uploaded_by')
    .eq('id', fileId)
    .eq('workspace_id', workspaceId)
    .single()

  if (!file) {
    return { success: false, error: 'File not found' }
  }

  // Check permissions
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  const isOwnerOrAdmin = ['owner', 'admin'].includes(membership?.role || '')
  const isUploader = file.uploaded_by === user.id

  if (!isOwnerOrAdmin && !isUploader) {
    return { success: false, error: 'You do not have permission to delete this file' }
  }

  // Delete from storage
  const { error: storageError } = await supabase.storage
    .from('workspace-media')
    .remove([file.file_path])

  if (storageError) {
    console.error('Failed to delete file from storage:', storageError)
    // Continue to delete metadata anyway
  }

  // Delete metadata
  const { error } = await supabase
    .from('media_files')
    .delete()
    .eq('id', fileId)

  if (error) {
    return { success: false, error: 'Failed to delete file' }
  }

  revalidatePath(`/workspace/${workspaceId}/projects`)

  return { success: true }
}

export async function startTranscription(
  workspaceId: string,
  fileId: string
): Promise<ActionResult & { transcriptionId?: string }> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Create transcription record
  const { data, error } = await supabase
    .from('transcriptions')
    .insert({
      media_file_id: fileId,
      status: 'pending',
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    console.error('Failed to create transcription:', error)
    return { success: false, error: 'Failed to start transcription' }
  }

  // Update file status
  await supabase
    .from('media_files')
    .update({ status: 'processing' })
    .eq('id', fileId)

  // Trigger transcription processing asynchronously
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  fetch(`${baseUrl}/api/transcription/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcriptionId: data.id,
      mediaFileId: fileId,
    }),
  }).catch((err) => {
    console.error('Failed to trigger transcription:', err)
  })

  revalidatePath(`/workspace/${workspaceId}/projects`)

  return { success: true, transcriptionId: data.id }
}
