import { NextRequest, NextResponse } from 'next/server'

// Route segment config
export const maxDuration = 300 // 5 minutes for video processing
export const dynamic = 'force-dynamic'
import { createClient } from '@supabase/supabase-js'
import { transcribeAudio } from '@/lib/transcription/whisper'
import { writeFile, unlink, mkdir } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { spawn } from 'child_process'

// Debug logging
const log = (message: string, data?: unknown) => {
  const timestamp = new Date().toISOString()
  console.log(`[ProcessVideo ${timestamp}] ${message}`, data !== undefined ? data : '')
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[ProcessVideo ${timestamp}] ERROR: ${message}`, error !== undefined ? error : '')
}

// Get ffmpeg path - use ffmpeg-static or fall back to system ffmpeg
let ffmpegPath: string
try {
  // ffmpeg-static exports the path directly
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ffmpegPath = require('ffmpeg-static')
} catch {
  ffmpegPath = 'ffmpeg' // Fallback to system ffmpeg
}

// Extract audio from video using ffmpeg
async function extractAudioFromVideo(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    log(`Extracting audio from ${inputPath} to ${outputPath}`)
    log(`Using ffmpeg at: ${ffmpegPath}`)

    const args = [
      '-i', inputPath,
      '-vn',                    // No video
      '-acodec', 'libmp3lame',  // MP3 codec
      '-ab', '128k',            // 128kbps bitrate
      '-ar', '16000',           // 16kHz sample rate (good for Whisper)
      '-ac', '1',               // Mono
      '-y',                     // Overwrite output
      outputPath
    ]

    const ffmpeg = spawn(ffmpegPath, args)

    let stderr = ''
    ffmpeg.stderr.on('data', (data) => {
      stderr += data.toString()
    })

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        log('Audio extraction complete')
        resolve()
      } else {
        logError('FFmpeg failed', { code, stderr })
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr}`))
      }
    })

    ffmpeg.on('error', (error) => {
      logError('FFmpeg spawn error', error)
      reject(error)
    })
  })
}

export async function POST(request: NextRequest) {
  const startTime = Date.now()
  log('POST request received')

  try {
    const body = await request.json()
    const {
      storagePath,
      workspaceId,
      projectId,
      originalFileName,
      originalFileSize,
      userId,
      mediaFileId
    } = body

    log('Request body:', { storagePath, workspaceId, projectId, originalFileName, mediaFileId })

    if (!storagePath || !workspaceId || !userId) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    // Create Supabase client with service role for server-side operations
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // Download video from storage
    log('Downloading video from storage...')
    const { data: videoData, error: downloadError } = await supabase.storage
      .from('workspace-media')
      .download(storagePath)

    if (downloadError || !videoData) {
      logError('Failed to download video', downloadError)
      return NextResponse.json(
        { error: 'Failed to download video from storage' },
        { status: 500 }
      )
    }

    log(`Downloaded video: ${(videoData.size / (1024 * 1024)).toFixed(2)}MB`)

    // Create temp directory
    const tempDir = join(tmpdir(), 'video-transcription', Date.now().toString())
    await mkdir(tempDir, { recursive: true })

    const videoPath = join(tempDir, 'input.video')
    const audioPath = join(tempDir, 'output.mp3')

    try {
      // Write video to temp file
      log('Writing video to temp file...')
      const videoBuffer = Buffer.from(await videoData.arrayBuffer())
      await writeFile(videoPath, videoBuffer)

      // Extract audio
      log('Extracting audio...')
      await extractAudioFromVideo(videoPath, audioPath)

      // Read extracted audio
      const { readFile } = await import('fs/promises')
      const audioBuffer = await readFile(audioPath)
      log(`Extracted audio size: ${(audioBuffer.length / (1024 * 1024)).toFixed(2)}MB`)

      // Transcribe - transcribeAudio expects (Buffer, fileName, options?)
      log('Starting transcription...')
      const transcriptionStartTime = Date.now()
      const result = await transcribeAudio(audioBuffer, 'audio.mp3')
      const transcriptionDuration = Date.now() - transcriptionStartTime
      log(`Transcription complete in ${transcriptionDuration}ms`)

      // Store transcription in database
      log('Saving transcription to database...')
      const { data: transcription, error: insertError } = await supabase
        .from('transcriptions')
        .insert({
          media_file_id: mediaFileId,
          content: result.text,
          segments: result.segments,
          status: 'completed',
          created_by: userId,
          metadata: {
            started_at: new Date(transcriptionStartTime).toISOString(),
            completed_at: new Date().toISOString(),
            file_size: originalFileSize || videoData.size,
            word_count: result.text.split(/\s+/).length,
            model: 'whisper-1',
            processing_type: 'server-side-video',
          },
        })
        .select('id')
        .single()

      if (insertError) {
        logError('Failed to save transcription', insertError)
        return NextResponse.json(
          { error: 'Failed to save transcription' },
          { status: 500 }
        )
      }

      // Update media file status if we have an ID
      if (mediaFileId) {
        await supabase
          .from('media_files')
          .update({ status: 'transcribed' })
          .eq('id', mediaFileId)
      }

      const totalDuration = Date.now() - startTime
      log(`Request complete in ${totalDuration}ms`, { transcriptionId: transcription.id })

      return NextResponse.json({
        success: true,
        transcriptionId: transcription.id,
        wordCount: result.text.split(/\s+/).length,
      })
    } finally {
      // Clean up temp files
      try {
        await unlink(videoPath).catch(() => {})
        await unlink(audioPath).catch(() => {})
      } catch {
        // Ignore cleanup errors
      }
    }
  } catch (error) {
    logError('API error', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
    })

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
