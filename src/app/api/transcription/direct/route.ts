import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { transcribeAudio, type WhisperTranscription } from '@/lib/transcription/whisper'

// Debug logging helper
const log = (message: string, data?: unknown) => {
  const timestamp = new Date().toISOString()
  console.log(`[DirectRoute ${timestamp}] ${message}`, data !== undefined ? JSON.stringify(data, null, 2) : '')
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[DirectRoute ${timestamp}] ERROR: ${message}`, error)
}

// Use service role for server-side operations
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Maximum file size for direct transcription (25MB - Whisper limit)
const MAX_AUDIO_SIZE = 25 * 1024 * 1024

export async function POST(request: NextRequest) {
  const requestStartTime = Date.now()
  log('POST request received')

  try {
    log('Parsing form data...')
    const formData = await request.formData()
    const audioFile = formData.get('audio') as File | null
    const workspaceId = formData.get('workspaceId') as string
    const projectId = formData.get('projectId') as string | null
    const originalFileName = formData.get('originalFileName') as string
    const originalFileSize = parseInt(formData.get('originalFileSize') as string) || 0
    const userId = formData.get('userId') as string

    log('Form data parsed', {
      hasAudioFile: !!audioFile,
      audioFileName: audioFile?.name,
      audioFileSize: audioFile ? `${(audioFile.size / (1024 * 1024)).toFixed(2)}MB` : 'N/A',
      audioFileType: audioFile?.type,
      workspaceId,
      projectId,
      originalFileName,
      originalFileSize: `${(originalFileSize / (1024 * 1024)).toFixed(2)}MB`,
      userId,
    })

    if (!audioFile) {
      logError('No audio file provided')
      return NextResponse.json({ error: 'No audio file provided' }, { status: 400 })
    }

    if (!workspaceId || !userId) {
      logError('Missing required fields', { workspaceId, userId })
      return NextResponse.json({ error: 'Missing workspaceId or userId' }, { status: 400 })
    }

    if (audioFile.size > MAX_AUDIO_SIZE) {
      logError('Audio file too large', { size: audioFile.size, maxSize: MAX_AUDIO_SIZE })
      return NextResponse.json(
        { error: `Audio file too large (${(audioFile.size / (1024 * 1024)).toFixed(2)}MB). Maximum is 25MB.` },
        { status: 400 }
      )
    }

    log(`Starting transcription for ${originalFileName}`, {
      audioSize: `${(audioFile.size / (1024 * 1024)).toFixed(2)}MB`,
    })

    // Convert File to Buffer
    log('Converting audio file to buffer...')
    const arrayBuffer = await audioFile.arrayBuffer()
    const audioBuffer = Buffer.from(arrayBuffer)
    log(`Audio buffer created, size: ${audioBuffer.length} bytes`)

    // Transcribe the audio
    let transcription: WhisperTranscription
    try {
      log('Calling transcribeAudio...')
      const transcriptionStartTime = Date.now()
      transcription = await transcribeAudio(audioBuffer, audioFile.name)
      const transcriptionDuration = Date.now() - transcriptionStartTime

      log('Transcription complete', {
        transcriptionDuration: `${transcriptionDuration}ms`,
        audioDuration: transcription.duration,
        language: transcription.language,
        textLength: transcription.text.length,
        textPreview: transcription.text.substring(0, 100) + '...',
        segmentCount: transcription.segments?.length,
        wordCount: transcription.words?.length,
      })
    } catch (error) {
      logError('Transcription failed', {
        error,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      })
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Transcription failed' },
        { status: 500 }
      )
    }

    // Create a media_files record (without actual file storage)
    log('Creating media_files record...')
    const { data: mediaFile, error: mediaError } = await supabase
      .from('media_files')
      .insert({
        workspace_id: workspaceId,
        project_id: projectId || null,
        file_name: originalFileName,
        file_path: '', // No actual file stored
        file_size: originalFileSize,
        mime_type: 'video/quicktime', // Original video type
        duration_seconds: Math.round(transcription.duration),
        status: 'ready',
        uploaded_by: userId,
      })
      .select()
      .single()

    if (mediaError) {
      logError('Failed to create media record', mediaError)
      return NextResponse.json(
        { error: 'Failed to save media record' },
        { status: 500 }
      )
    }
    log('Media file record created', { mediaFileId: mediaFile.id })

    // Create transcription record with the results
    log('Creating transcription record...')
    const { data: transcriptionRecord, error: transcriptionError } = await supabase
      .from('transcriptions')
      .insert({
        media_file_id: mediaFile.id,
        status: 'completed',
        transcript: {
          text: transcription.text,
          segments: transcription.segments,
          words: transcription.words,
        },
        language: transcription.language,
        metadata: {
          duration: transcription.duration,
          model: 'whisper-1',
          word_count: transcription.text.split(/\s+/).length,
          direct_transcription: true, // Flag to indicate no video was stored
          original_file_size: originalFileSize,
          audio_file_size: audioFile.size,
        },
        created_by: userId,
      })
      .select()
      .single()

    if (transcriptionError) {
      logError('Failed to save transcription', transcriptionError)
      // Try to clean up the media file
      log('Cleaning up media file record...')
      await supabase.from('media_files').delete().eq('id', mediaFile.id)
      return NextResponse.json(
        { error: 'Failed to save transcription' },
        { status: 500 }
      )
    }

    const totalDuration = Date.now() - requestStartTime
    log('Request completed successfully', {
      totalDuration: `${totalDuration}ms`,
      transcriptionId: transcriptionRecord.id,
      mediaFileId: mediaFile.id,
    })

    return NextResponse.json({
      success: true,
      mediaFileId: mediaFile.id,
      transcriptionId: transcriptionRecord.id,
      language: transcription.language,
      duration: transcription.duration,
      wordCount: transcription.text.split(/\s+/).length,
    })
  } catch (error) {
    logError('API error', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
    })
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
