import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { transcribeFromUrl, type WhisperTranscription } from '@/lib/transcription/whisper'

// Debug logging helper
const log = (message: string, data?: unknown) => {
  const timestamp = new Date().toISOString()
  console.log(`[ProcessRoute ${timestamp}] ${message}`, data !== undefined ? JSON.stringify(data, null, 2) : '')
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[ProcessRoute ${timestamp}] ERROR: ${message}`, error)
}

// Use service role for server-side operations
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

interface ProcessRequest {
  transcriptionId: string
  mediaFileId: string
}

export async function POST(request: NextRequest) {
  const requestStartTime = Date.now()
  log('POST request received')

  try {
    const body = await request.json()
    const { transcriptionId, mediaFileId }: ProcessRequest = body
    log('Request body parsed', { transcriptionId, mediaFileId })

    if (!transcriptionId || !mediaFileId) {
      logError('Missing required fields', { transcriptionId, mediaFileId })
      return NextResponse.json(
        { error: 'Missing transcriptionId or mediaFileId' },
        { status: 400 }
      )
    }

    // Get media file details
    log('Fetching media file from database...')
    const { data: mediaFile, error: fileError } = await supabase
      .from('media_files')
      .select('*')
      .eq('id', mediaFileId)
      .single()

    if (fileError || !mediaFile) {
      logError('Media file not found', { mediaFileId, fileError })
      return NextResponse.json(
        { error: 'Media file not found' },
        { status: 404 }
      )
    }

    log('Media file found', {
      id: mediaFile.id,
      fileName: mediaFile.file_name,
      filePath: mediaFile.file_path,
      fileSize: `${(mediaFile.file_size / (1024 * 1024)).toFixed(2)}MB`,
      mimeType: mediaFile.mime_type,
    })

    // Update transcription status to processing with started_at timestamp
    const startedAt = new Date().toISOString()
    log('Updating transcription status to processing...')
    await supabase
      .from('transcriptions')
      .update({
        status: 'processing',
        metadata: {
          started_at: startedAt,
          file_size: mediaFile.file_size,
        },
      })
      .eq('id', transcriptionId)

    // Get signed URL for the file
    log('Creating signed URL for storage file...')
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from('workspace-media')
      .createSignedUrl(mediaFile.file_path, 3600) // 1 hour expiry

    if (urlError || !signedUrlData?.signedUrl) {
      logError('Failed to create signed URL', { urlError, filePath: mediaFile.file_path })
      await updateTranscriptionStatus(transcriptionId, 'failed', {
        error: 'Failed to get file URL',
      })
      return NextResponse.json(
        { error: 'Failed to get file URL' },
        { status: 500 }
      )
    }
    log('Signed URL created successfully')

    // Check file size (Whisper API limit is 25MB)
    const MAX_SIZE = 25 * 1024 * 1024
    if (mediaFile.file_size > MAX_SIZE) {
      const errorMsg = `File too large. Maximum size for transcription is 25MB. Your file is ${(mediaFile.file_size / (1024 * 1024)).toFixed(2)}MB.`
      logError(errorMsg)
      await updateTranscriptionStatus(transcriptionId, 'failed', {
        error: errorMsg,
      })
      return NextResponse.json(
        { error: 'File too large for transcription' },
        { status: 400 }
      )
    }

    try {
      // Perform transcription
      log('Starting transcription...', { fileName: mediaFile.file_name })
      const transcriptionStartTime = Date.now()

      const transcription = await transcribeFromUrl(
        signedUrlData.signedUrl,
        mediaFile.file_name
      )

      const transcriptionDuration = Date.now() - transcriptionStartTime
      log('Transcription completed', {
        transcriptionDuration: `${transcriptionDuration}ms`,
        audioDuration: transcription.duration,
        language: transcription.language,
        textLength: transcription.text.length,
        wordCount: transcription.text.split(/\s+/).length,
      })

      // Save transcription results
      log('Saving transcription results to database...')
      const { error: saveError } = await supabase
        .from('transcriptions')
        .update({
          status: 'completed',
          transcript: {
            text: transcription.text,
            segments: transcription.segments,
            words: transcription.words,
          },
          language: transcription.language,
          metadata: {
            started_at: startedAt,
            completed_at: new Date().toISOString(),
            file_size: mediaFile.file_size,
            duration: transcription.duration,
            model: 'whisper-1',
            word_count: transcription.text.split(/\s+/).length,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', transcriptionId)

      if (saveError) {
        logError('Failed to save transcription', saveError)
      } else {
        log('Transcription saved successfully')
      }

      // Update media file status
      log('Updating media file status...')
      await supabase
        .from('media_files')
        .update({
          status: 'ready',
          duration_seconds: Math.round(transcription.duration),
        })
        .eq('id', mediaFileId)

      const totalDuration = Date.now() - requestStartTime
      log('Request completed successfully', { totalDuration: `${totalDuration}ms` })

      return NextResponse.json({
        success: true,
        transcriptionId,
        language: transcription.language,
        duration: transcription.duration,
        wordCount: transcription.text.split(/\s+/).length,
      })
    } catch (transcriptionError) {
      logError('Transcription failed', {
        error: transcriptionError,
        errorMessage: transcriptionError instanceof Error ? transcriptionError.message : String(transcriptionError),
        errorStack: transcriptionError instanceof Error ? transcriptionError.stack : undefined,
      })
      const errorMessage = transcriptionError instanceof Error
        ? transcriptionError.message
        : 'Transcription failed'

      await updateTranscriptionStatus(transcriptionId, 'failed', {
        error: errorMessage,
      })

      await supabase
        .from('media_files')
        .update({ status: 'failed' })
        .eq('id', mediaFileId)

      return NextResponse.json(
        { error: errorMessage },
        { status: 500 }
      )
    }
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

async function updateTranscriptionStatus(
  transcriptionId: string,
  status: 'completed' | 'failed',
  metadata: Record<string, unknown>
) {
  await supabase
    .from('transcriptions')
    .update({
      status,
      metadata,
      updated_at: new Date().toISOString(),
    })
    .eq('id', transcriptionId)
}
