'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

interface ActionResult {
  success: boolean
  error?: string
}

export async function regenerateTranscription(
  workspaceId: string,
  transcriptionId: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Get the transcription to find the media file
  const { data: transcription } = await supabase
    .from('transcriptions')
    .select('media_file_id')
    .eq('id', transcriptionId)
    .single()

  if (!transcription) {
    return { success: false, error: 'Transcription not found' }
  }

  // Get current version and increment
  const { data: current } = await supabase
    .from('transcriptions')
    .select('version')
    .eq('id', transcriptionId)
    .single()

  const { error } = await supabase
    .from('transcriptions')
    .update({
      status: 'pending',
      version: (current?.version || 1) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', transcriptionId)

  if (error) {
    return { success: false, error: 'Failed to reset transcription status' }
  }

  // Update media file status
  await supabase
    .from('media_files')
    .update({ status: 'processing' })
    .eq('id', transcription.media_file_id)

  // Trigger reprocessing
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  fetch(`${baseUrl}/api/transcription/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcriptionId,
      mediaFileId: transcription.media_file_id,
    }),
  }).catch((err) => {
    console.error('Failed to trigger regeneration:', err)
  })

  revalidatePath(`/workspace/${workspaceId}/transcripts/${transcriptionId}`)

  return { success: true }
}

export async function updateTranscriptText(
  workspaceId: string,
  transcriptionId: string,
  newText: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Get current transcript
  const { data: current } = await supabase
    .from('transcriptions')
    .select('transcript')
    .eq('id', transcriptionId)
    .single()

  if (!current) {
    return { success: false, error: 'Transcription not found' }
  }

  // Update with new text while preserving other transcript data
  const updatedTranscript = {
    ...(current.transcript as Record<string, unknown>),
    text: newText,
  }

  const { error } = await supabase
    .from('transcriptions')
    .update({
      transcript: updatedTranscript,
      updated_at: new Date().toISOString(),
    })
    .eq('id', transcriptionId)

  if (error) {
    return { success: false, error: 'Failed to update transcript' }
  }

  revalidatePath(`/workspace/${workspaceId}/transcripts/${transcriptionId}`)

  return { success: true }
}

export async function deleteTranscription(
  workspaceId: string,
  transcriptionId: string
): Promise<ActionResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Not authenticated' }
  }

  // Check permissions
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return { success: false, error: 'You do not have permission to delete transcriptions' }
  }

  const { error } = await supabase
    .from('transcriptions')
    .delete()
    .eq('id', transcriptionId)

  if (error) {
    return { success: false, error: 'Failed to delete transcription' }
  }

  return { success: true }
}
