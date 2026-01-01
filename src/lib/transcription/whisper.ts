import OpenAI from 'openai'

// Debug logging helper
const log = (message: string, data?: unknown) => {
  const timestamp = new Date().toISOString()
  console.log(`[Whisper ${timestamp}] ${message}`, data !== undefined ? JSON.stringify(data, null, 2) : '')
}
const logError = (message: string, error?: unknown) => {
  const timestamp = new Date().toISOString()
  console.error(`[Whisper ${timestamp}] ERROR: ${message}`, error)
}

// Lazy-initialize OpenAI client to avoid errors on client-side import
let openaiClient: OpenAI | null = null

function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    log('Initializing OpenAI client...')
    if (!process.env.OPENAI_API_KEY) {
      logError('OPENAI_API_KEY not set')
      throw new Error('OPENAI_API_KEY environment variable is not set')
    }
    openaiClient = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    })
    log('OpenAI client initialized')
  }
  return openaiClient
}

export interface TranscriptionSegment {
  id: number
  seek: number
  start: number
  end: number
  text: string
  tokens: number[]
  temperature: number
  avg_logprob: number
  compression_ratio: number
  no_speech_prob: number
}

export interface TranscriptionWord {
  word: string
  start: number
  end: number
}

export interface WhisperTranscription {
  text: string
  language: string
  duration: number
  segments: TranscriptionSegment[]
  words?: TranscriptionWord[]
}

// Maximum file size for Whisper API (25MB)
const MAX_FILE_SIZE = 25 * 1024 * 1024

export async function transcribeAudio(
  audioBuffer: Buffer,
  fileName: string,
  options?: {
    language?: string
    prompt?: string
  }
): Promise<WhisperTranscription> {
  log('transcribeAudio called', {
    fileName,
    bufferSize: `${(audioBuffer.length / (1024 * 1024)).toFixed(2)}MB`,
    options,
  })

  // Check file size
  if (audioBuffer.length > MAX_FILE_SIZE) {
    const errorMsg = `File too large for Whisper API. Maximum size is 25MB, got ${(audioBuffer.length / (1024 * 1024)).toFixed(2)}MB`
    logError(errorMsg)
    throw new Error(errorMsg)
  }

  // Create a File object from the buffer
  const uint8Array = new Uint8Array(audioBuffer)
  const mimeType = getAudioMimeType(fileName)
  log('Creating File object', { mimeType })

  const file = new File([uint8Array], fileName, {
    type: mimeType,
  })

  try {
    const openai = getOpenAIClient()
    log('Calling Whisper API...', { model: 'whisper-1' })
    const startTime = Date.now()

    const transcription = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
      response_format: 'verbose_json',
      timestamp_granularities: ['word', 'segment'],
      language: options?.language,
      prompt: options?.prompt,
    })

    const duration = Date.now() - startTime
    log('Whisper API response received', {
      apiCallDuration: `${duration}ms`,
      transcriptionDuration: transcription.duration,
      language: transcription.language,
      textLength: transcription.text?.length,
      segmentCount: transcription.segments?.length,
      wordCount: transcription.words?.length,
    })

    return {
      text: transcription.text,
      language: transcription.language || 'en',
      duration: transcription.duration || 0,
      segments: (transcription.segments || []) as TranscriptionSegment[],
      words: transcription.words as TranscriptionWord[] | undefined,
    }
  } catch (error) {
    logError('Whisper API call failed', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorType: error instanceof OpenAI.APIError ? 'OpenAI.APIError' : error?.constructor?.name,
    })
    if (error instanceof OpenAI.APIError) {
      throw new Error(`Transcription failed: ${error.message}`)
    }
    throw error
  }
}

export async function transcribeFromUrl(
  audioUrl: string,
  fileName: string,
  options?: {
    language?: string
    prompt?: string
  }
): Promise<WhisperTranscription> {
  log('transcribeFromUrl called', { fileName, urlLength: audioUrl.length })

  // Fetch the audio file
  log('Fetching audio from URL...')
  const fetchStartTime = Date.now()
  const response = await fetch(audioUrl)

  if (!response.ok) {
    const errorMsg = `Failed to fetch audio: ${response.statusText} (${response.status})`
    logError(errorMsg)
    throw new Error(errorMsg)
  }

  const arrayBuffer = await response.arrayBuffer()
  const fetchDuration = Date.now() - fetchStartTime
  log('Audio fetched from URL', {
    fetchDuration: `${fetchDuration}ms`,
    contentLength: arrayBuffer.byteLength,
    contentType: response.headers.get('content-type'),
  })

  const audioBuffer = Buffer.from(arrayBuffer)
  return transcribeAudio(audioBuffer, fileName, options)
}

function getAudioMimeType(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop()
  const mimeTypes: Record<string, string> = {
    mp3: 'audio/mpeg',
    mp4: 'audio/mp4',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
    mpeg: 'audio/mpeg',
  }
  return mimeTypes[ext || ''] || 'audio/mpeg'
}

// Format duration as HH:MM:SS
export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

// Format timestamp as [HH:MM:SS]
export function formatTimestamp(seconds: number): string {
  return `[${formatDuration(seconds)}]`
}

// Simple segment type for export functions
export interface SimpleSegment {
  start: number
  end: number
  text: string
}

// Convert segments to SRT format
export function toSRT(segments: SimpleSegment[]): string {
  return segments
    .map((segment, index) => {
      const startTime = formatSRTTime(segment.start)
      const endTime = formatSRTTime(segment.end)
      return `${index + 1}\n${startTime} --> ${endTime}\n${segment.text.trim()}\n`
    })
    .join('\n')
}

// Convert segments to VTT format
export function toVTT(segments: SimpleSegment[]): string {
  const header = 'WEBVTT\n\n'
  const cues = segments
    .map((segment) => {
      const startTime = formatVTTTime(segment.start)
      const endTime = formatVTTTime(segment.end)
      return `${startTime} --> ${endTime}\n${segment.text.trim()}\n`
    })
    .join('\n')
  return header + cues
}

function formatSRTTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 1000)
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`
}

function formatVTTTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 1000)
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`
}
