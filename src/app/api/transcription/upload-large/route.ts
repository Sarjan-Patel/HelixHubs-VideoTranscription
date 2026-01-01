import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Route segment config for Next.js App Router
export const maxDuration = 300 // 5 minutes for large file processing
export const dynamic = 'force-dynamic'
import { transcribeAudio } from '@/lib/transcription/whisper'
import { writeFile, unlink, mkdir, appendFile, stat } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { spawn } from 'child_process'
import { existsSync } from 'fs'

// Debug logging
const log = (message: string, data?: unknown) => {
  const timestamp = new Date().toISOString()
  console.log(`[UploadLarge ${timestamp}] ${message}`, data !== undefined ? data : '')
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[UploadLarge ${timestamp}] ERROR: ${message}`, error !== undefined ? error : '')
}

// Get ffmpeg path
let ffmpegPath: string
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ffmpegPath = require('ffmpeg-static')
} catch {
  ffmpegPath = 'ffmpeg'
}

// Store for tracking uploads
const uploadSessions = new Map<string, {
  tempDir: string
  videoPath: string
  totalSize: number
  receivedSize: number
  lastChunk: number
}>()

// Extract audio from video using ffmpeg
async function extractAudioFromVideo(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    log(`Extracting audio from ${inputPath} to ${outputPath}`)

    const args = [
      '-i', inputPath,
      '-vn',
      '-acodec', 'libmp3lame',
      '-ab', '128k',
      '-ar', '16000',
      '-ac', '1',
      '-y',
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
        logError('FFmpeg failed', { code, stderr: stderr.slice(-500) })
        reject(new Error(`FFmpeg exited with code ${code}`))
      }
    })

    ffmpeg.on('error', (error) => {
      logError('FFmpeg spawn error', error)
      reject(error)
    })
  })
}

// Initialize upload session
export async function POST(request: NextRequest) {
  const startTime = Date.now()

  try {
    const contentType = request.headers.get('content-type') || ''

    // Handle initialization request
    if (contentType.includes('application/json')) {
      const body = await request.json()
      const { action, uploadId, totalSize, workspaceId, projectId, originalFileName, userId } = body

      if (action === 'init') {
        // Create new upload session
        const newUploadId = `upload_${Date.now()}_${Math.random().toString(36).slice(2)}`
        const tempDir = join(tmpdir(), 'video-transcription', newUploadId)
        await mkdir(tempDir, { recursive: true })

        const videoPath = join(tempDir, 'input.video')

        uploadSessions.set(newUploadId, {
          tempDir,
          videoPath,
          totalSize,
          receivedSize: 0,
          lastChunk: -1
        })

        log('Upload session created', { uploadId: newUploadId, totalSize })

        return NextResponse.json({
          success: true,
          uploadId: newUploadId,
          message: 'Upload session initialized'
        })
      }

      if (action === 'complete') {
        // Process the completed upload
        const session = uploadSessions.get(uploadId)
        if (!session) {
          return NextResponse.json({ error: 'Upload session not found' }, { status: 404 })
        }

        log('Processing completed upload', { uploadId, receivedSize: session.receivedSize })

        try {
          // Verify file exists
          const stats = await stat(session.videoPath)
          log(`Video file size: ${(stats.size / (1024 * 1024)).toFixed(2)}MB`)

          // Extract audio
          const audioPath = join(session.tempDir, 'output.mp3')
          log('Extracting audio...')
          await extractAudioFromVideo(session.videoPath, audioPath)

          // Read and transcribe
          const { readFile } = await import('fs/promises')
          const audioBuffer = await readFile(audioPath)
          log(`Audio size: ${(audioBuffer.length / (1024 * 1024)).toFixed(2)}MB`)

          // Check if audio is too large for Whisper (25MB limit)
          if (audioBuffer.length > 25 * 1024 * 1024) {
            logError('Extracted audio too large for Whisper API')
            return NextResponse.json({
              error: 'Extracted audio is too large (>25MB). Try a shorter video or lower quality source.'
            }, { status: 400 })
          }

          log('Starting transcription...')
          const transcriptionStartTime = Date.now()
          const result = await transcribeAudio(audioBuffer, 'audio.mp3')
          log(`Transcription complete in ${Date.now() - transcriptionStartTime}ms`)

          // Create Supabase client
          const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!
          )

          // Create minimal media_files record (no actual file storage, just metadata)
          const { data: mediaFile, error: mediaError } = await supabase
            .from('media_files')
            .insert({
              workspace_id: workspaceId,
              project_id: projectId || null,
              file_name: originalFileName,
              file_path: '', // No actual file stored
              file_size: session.totalSize,
              mime_type: 'video/quicktime',
              duration_seconds: Math.round(result.duration || 0),
              status: 'ready',
              uploaded_by: userId,
            })
            .select('id')
            .single()

          if (mediaError) {
            logError('Failed to create media record', mediaError)
            return NextResponse.json({ error: 'Failed to save media record' }, { status: 500 })
          }

          // Save transcription linked to the media file
          const { data: transcription, error: insertError } = await supabase
            .from('transcriptions')
            .insert({
              media_file_id: mediaFile.id,
              status: 'completed',
              transcript: {
                text: result.text,
                segments: result.segments,
                words: result.words,
              },
              language: result.language,
              metadata: {
                started_at: new Date(transcriptionStartTime).toISOString(),
                completed_at: new Date().toISOString(),
                duration: result.duration,
                original_file_size: session.totalSize,
                word_count: result.text.split(/\s+/).length,
                model: 'whisper-1',
                processing_type: 'direct-large-upload',
                original_file_name: originalFileName,
              },
              created_by: userId,
            })
            .select('id')
            .single()

          if (insertError) {
            logError('Failed to save transcription', insertError)
            return NextResponse.json({ error: 'Failed to save transcription' }, { status: 500 })
          }

          // Cleanup
          try {
            await unlink(session.videoPath).catch(() => {})
            await unlink(audioPath).catch(() => {})
          } catch {
            // Ignore cleanup errors
          }
          uploadSessions.delete(uploadId)

          const totalDuration = Date.now() - startTime
          log(`Request complete in ${totalDuration}ms`, { transcriptionId: transcription.id })

          return NextResponse.json({
            success: true,
            transcriptionId: transcription.id,
            wordCount: result.text.split(/\s+/).length,
          })
        } catch (error) {
          // Cleanup on error
          uploadSessions.delete(uploadId)
          try {
            await unlink(session.videoPath).catch(() => {})
          } catch {}

          throw error
        }
      }

      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    // Handle chunk upload (binary data)
    const uploadId = request.headers.get('x-upload-id')
    const chunkIndex = parseInt(request.headers.get('x-chunk-index') || '0')

    if (!uploadId) {
      return NextResponse.json({ error: 'Missing upload ID' }, { status: 400 })
    }

    const session = uploadSessions.get(uploadId)
    if (!session) {
      return NextResponse.json({ error: 'Upload session not found' }, { status: 404 })
    }

    // Read chunk data
    const chunk = await request.arrayBuffer()
    const chunkBuffer = Buffer.from(chunk)

    // Append to video file
    if (chunkIndex === 0 && !existsSync(session.videoPath)) {
      await writeFile(session.videoPath, chunkBuffer)
    } else {
      await appendFile(session.videoPath, chunkBuffer)
    }

    session.receivedSize += chunkBuffer.length
    session.lastChunk = chunkIndex

    const progress = Math.round((session.receivedSize / session.totalSize) * 100)
    log(`Chunk ${chunkIndex} received`, {
      chunkSize: chunkBuffer.length,
      receivedSize: session.receivedSize,
      progress: `${progress}%`
    })

    return NextResponse.json({
      success: true,
      receivedSize: session.receivedSize,
      progress
    })

  } catch (error) {
    logError('API error', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
    })

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
