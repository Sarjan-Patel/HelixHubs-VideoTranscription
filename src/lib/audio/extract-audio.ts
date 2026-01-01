'use client'

import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile } from '@ffmpeg/util'

// Debug logging helper
const DEBUG = true
const log = (message: string, data?: unknown) => {
  if (DEBUG) {
    const timestamp = new Date().toISOString()
    console.log(`[AudioExtract ${timestamp}] ${message}`, data !== undefined ? data : '')
  }
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[AudioExtract ${timestamp}] ERROR: ${message}`, error !== undefined ? error : '')
}

let ffmpeg: FFmpeg | null = null
let ffmpegLoaded = false
let loadingPromise: Promise<void> | null = null

export interface ExtractionProgress {
  progress: number // 0-100
  stage: 'loading' | 'extracting' | 'completed' | 'error'
  message: string
}

export type ProgressCallback = (progress: ExtractionProgress) => void

// Helper to create blob URL from remote file
async function createBlobURL(url: string, mimeType: string): Promise<string> {
  const response = await fetch(url)
  const blob = await response.blob()
  return URL.createObjectURL(new Blob([blob], { type: mimeType }))
}

// Load FFmpeg WASM (lazy load, only when needed)
async function loadFFmpeg(onProgress?: ProgressCallback): Promise<FFmpeg> {
  log('loadFFmpeg called', { alreadyLoaded: ffmpegLoaded, hasInstance: !!ffmpeg })

  if (ffmpeg && ffmpegLoaded) {
    log('FFmpeg already loaded, returning cached instance')
    return ffmpeg
  }

  // If already loading, wait for it
  if (loadingPromise) {
    log('FFmpeg already loading, waiting for existing promise')
    await loadingPromise
    return ffmpeg!
  }

  log('Creating new FFmpeg instance')
  ffmpeg = new FFmpeg()

  loadingPromise = (async () => {
    try {
      onProgress?.({
        progress: 0,
        stage: 'loading',
        message: 'Loading audio extractor...',
      })

      // Load FFmpeg with progress tracking
      ffmpeg!.on('progress', ({ progress }) => {
        log(`FFmpeg extraction progress: ${Math.round(progress * 100)}%`)
        onProgress?.({
          progress: Math.round(progress * 100),
          stage: 'extracting',
          message: `Extracting audio: ${Math.round(progress * 100)}%`,
        })
      })

      // Log any FFmpeg messages
      ffmpeg!.on('log', ({ message }) => {
        log(`FFmpeg log: ${message}`)
      })

      // Use CDN for FFmpeg core files with manual blob URL creation
      const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd'

      log('Downloading FFmpeg core JS...')
      onProgress?.({
        progress: 10,
        stage: 'loading',
        message: 'Downloading FFmpeg core...',
      })

      const coreURL = await createBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript')
      log('FFmpeg core JS downloaded')

      log('Downloading FFmpeg WASM...')
      onProgress?.({
        progress: 50,
        stage: 'loading',
        message: 'Downloading FFmpeg WASM...',
      })

      const wasmURL = await createBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm')
      log('FFmpeg WASM downloaded')

      log('Initializing FFmpeg with coreURL and wasmURL...')
      onProgress?.({
        progress: 80,
        stage: 'loading',
        message: 'Initializing FFmpeg...',
      })

      await ffmpeg!.load({
        coreURL,
        wasmURL,
      })

      ffmpegLoaded = true
      log('FFmpeg loaded successfully')
      onProgress?.({
        progress: 100,
        stage: 'loading',
        message: 'Audio extractor ready',
      })
    } catch (error) {
      logError('Failed to load FFmpeg', error)
      throw error
    }
  })()

  await loadingPromise
  return ffmpeg!
}

// Check if a file is a video
export function isVideoFile(mimeType: string): boolean {
  return mimeType.startsWith('video/')
}

// Check if a file is an audio
export function isAudioFile(mimeType: string): boolean {
  return mimeType.startsWith('audio/')
}

// Get output filename for extracted audio
function getAudioOutputName(videoFileName: string): string {
  const baseName = videoFileName.replace(/\.[^/.]+$/, '')
  return `${baseName}.mp3`
}

// Extract audio from video file
export async function extractAudioFromVideo(
  videoFile: File,
  onProgress?: ProgressCallback
): Promise<File> {
  // Generate unique ID for this extraction to avoid filename collisions in parallel processing
  const extractionId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

  log('extractAudioFromVideo called', {
    extractionId,
    fileName: videoFile.name,
    fileSize: `${(videoFile.size / (1024 * 1024)).toFixed(2)}MB`,
    fileType: videoFile.type,
  })

  try {
    log('Loading FFmpeg...')
    const ff = await loadFFmpeg(onProgress)
    log('FFmpeg loaded for extraction')

    // Use unique filenames to prevent race conditions when processing multiple videos in parallel
    const inputName = `input_${extractionId}${getExtension(videoFile.name)}`
    const outputName = `output_${extractionId}.mp3`
    log(`Input file: ${inputName}, Output file: ${outputName}`)

    onProgress?.({
      progress: 0,
      stage: 'extracting',
      message: 'Preparing video file...',
    })

    // Write input file to FFmpeg virtual filesystem
    log('Fetching file data for FFmpeg virtual FS...')
    const fileData = await fetchFile(videoFile)
    log(`File data fetched, size: ${fileData.byteLength} bytes`)

    log('Writing file to FFmpeg virtual FS...')
    await ff.writeFile(inputName, fileData)
    log('File written to FFmpeg virtual FS')

    onProgress?.({
      progress: 10,
      stage: 'extracting',
      message: 'Extracting audio track...',
    })

    // Extract audio as MP3 with good quality but compressed
    // -vn: no video
    // -acodec libmp3lame: use MP3 codec
    // -ab 128k: 128kbps bitrate (good balance of quality and size)
    // -ar 16000: 16kHz sample rate (Whisper works well with this)
    // -ac 1: mono (Whisper works with mono, reduces file size)
    const ffmpegArgs = [
      '-i', inputName,
      '-vn',
      '-acodec', 'libmp3lame',
      '-ab', '128k',
      '-ar', '16000',
      '-ac', '1',
      outputName,
    ]
    log('Executing FFmpeg with args:', ffmpegArgs.join(' '))

    const startTime = Date.now()
    await ff.exec(ffmpegArgs)
    const duration = Date.now() - startTime
    log(`FFmpeg exec completed in ${duration}ms`)

    onProgress?.({
      progress: 90,
      stage: 'extracting',
      message: 'Finalizing audio file...',
    })

    // Read output file
    log('Reading output file from FFmpeg virtual FS...')
    const data = await ff.readFile(outputName)
    log(`Output file read, size: ${(data as Uint8Array).byteLength} bytes`)

    // Clean up
    log('Cleaning up virtual FS files...')
    await ff.deleteFile(inputName)
    await ff.deleteFile(outputName)
    log('Virtual FS cleaned up')

    // Create File object from the extracted audio
    // Create a new Uint8Array to ensure we have a regular ArrayBuffer (not SharedArrayBuffer)
    const uint8Data = new Uint8Array(data as Uint8Array)
    const audioBlob = new Blob([uint8Data], { type: 'audio/mpeg' })
    const audioFile = new File(
      [audioBlob],
      getAudioOutputName(videoFile.name),
      { type: 'audio/mpeg' }
    )

    log('Audio file created', {
      outputFileName: audioFile.name,
      outputFileSize: `${(audioFile.size / (1024 * 1024)).toFixed(2)}MB`,
      compressionRatio: `${((1 - audioFile.size / videoFile.size) * 100).toFixed(1)}% smaller`,
    })

    onProgress?.({
      progress: 100,
      stage: 'completed',
      message: 'Audio extraction complete',
    })

    return audioFile
  } catch (error) {
    logError('extractAudioFromVideo failed', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      fileName: videoFile.name,
      fileSize: videoFile.size,
    })
    throw error
  }
}

function getExtension(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase()
  return ext ? `.${ext}` : ''
}

// Estimate the audio size from video file size
// Video files typically have 5-10% audio content
export function estimateAudioSize(videoSize: number): number {
  // Assume audio is ~5% of video size on average
  // After compression to 128kbps mono, it will be even smaller
  return Math.round(videoSize * 0.03)
}

// Check if extraction is recommended (video file and large)
export function shouldExtractAudio(file: File): boolean {
  // Always recommend extraction for video files
  // The audio will be much smaller and faster to upload/process
  return isVideoFile(file.type)
}
