'use client'

import { useState, useCallback, useRef } from 'react'
import * as tus from 'tus-js-client'
import { createBrowserClient } from '@supabase/ssr'
import {
  extractAudioFromVideo,
  isVideoFile,
  type ExtractionProgress,
} from '@/lib/audio/extract-audio'

export interface UploadFile {
  id: string
  file: File
  originalFile?: File // Original video file if audio was extracted
  progress: number
  status: 'pending' | 'extracting' | 'uploading' | 'paused' | 'completed' | 'error' | 'transcribing'
  error?: string
  uploadUrl?: string
  storagePath?: string
  skipStorage?: boolean // True if file > 50MB (transcribe only, don't store video)
  extractAudio?: boolean // True if user wants to extract audio from video
  extractionProgress?: number // Progress of audio extraction (0-100)
}

export interface UseUploadOptions {
  workspaceId: string
  projectId?: string
  onComplete?: (file: UploadFile, storagePath: string) => void
  onDirectTranscription?: (file: UploadFile, transcriptionId: string) => void
  onError?: (file: UploadFile, error: Error) => void
}

const CHUNK_SIZE = 6 * 1024 * 1024 // 6MB - Supabase minimum

// File size limit for Supabase storage (50MB)
// Files larger than this will be transcribed without storing the video
const STORAGE_LIMIT_MB = 50
const STORAGE_LIMIT = STORAGE_LIMIT_MB * 1024 * 1024

// Maximum file size for transcription
// Note: OpenAI Whisper has 25MB audio limit, but we can handle larger videos
// by extracting/compressing audio before sending to API
const MAX_TRANSCRIPTION_SIZE_MB = 5000 // 5GB max for video
const MAX_TRANSCRIPTION_SIZE = MAX_TRANSCRIPTION_SIZE_MB * 1024 * 1024

// Supported media types
const SUPPORTED_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/x-matroska',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/aiff',
  'audio/x-aiff',
  'audio/mp4',
  'audio/x-m4a',
  'audio/flac',
  'audio/ogg',
])

export function useUpload({ workspaceId, projectId, onComplete, onDirectTranscription, onError }: UseUploadOptions) {
  const [files, setFiles] = useState<UploadFile[]>([])
  const uploadsRef = useRef<Map<string, tus.Upload>>(new Map())

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  const validateFile = (file: File): { error: string | null; skipStorage: boolean } => {
    if (!SUPPORTED_TYPES.has(file.type)) {
      return { error: `Unsupported file type: ${file.type}`, skipStorage: false }
    }

    if (file.size > MAX_TRANSCRIPTION_SIZE) {
      const sizeMB = (file.size / (1024 * 1024)).toFixed(1)
      return {
        error: `File too large (${sizeMB}MB). Maximum size for transcription is ${MAX_TRANSCRIPTION_SIZE_MB}MB.`,
        skipStorage: false
      }
    }

    // Files > 50MB will be transcribed but not stored
    const skipStorage = file.size > STORAGE_LIMIT

    return { error: null, skipStorage }
  }

  const addFiles = useCallback((newFiles: FileList | File[], options?: { extractAudio?: boolean }) => {
    const fileArray = Array.from(newFiles)
    const uploadFiles: UploadFile[] = fileArray.map((file) => {
      const { error, skipStorage } = validateFile(file)
      const isVideo = isVideoFile(file.type)

      // For video files, default to extracting audio if:
      // 1. File is larger than storage limit (skipStorage), OR
      // 2. User explicitly requested audio extraction
      // This makes upload and transcription much faster
      const shouldExtractAudio = isVideo && (skipStorage || options?.extractAudio === true)

      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        progress: 0,
        status: error ? 'error' : 'pending',
        error: error || undefined,
        skipStorage: shouldExtractAudio ? false : skipStorage, // If extracting audio, we can upload the smaller audio file
        extractAudio: shouldExtractAudio,
      }
    })

    setFiles((prev) => [...prev, ...uploadFiles])
    return uploadFiles
  }, [])

  const startUpload = useCallback(async (uploadFile: UploadFile) => {
    if (uploadFile.status === 'error') return

    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    if (sessionError || !session) {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === uploadFile.id
            ? { ...f, status: 'error', error: 'Not authenticated' }
            : f
        )
      )
      return
    }

    const originalVideoFile = uploadFile.file
    const isLargeVideo = originalVideoFile.size > STORAGE_LIMIT && isVideoFile(originalVideoFile.type)

    // For large videos: Extract audio and transcribe directly (no storage upload)
    if (isLargeVideo) {
      console.log(`[Upload] Large video detected (${(originalVideoFile.size / (1024 * 1024)).toFixed(1)}MB), using direct transcription`)

      // Step 1: Extract audio
      setFiles((prev) =>
        prev.map((f) =>
          f.id === uploadFile.id
            ? { ...f, status: 'extracting', extractionProgress: 0 }
            : f
        )
      )

      let extractedAudio: File
      try {
        extractedAudio = await extractAudioFromVideo(
          originalVideoFile,
          (progress: ExtractionProgress) => {
            setFiles((prev) =>
              prev.map((f) =>
                f.id === uploadFile.id
                  ? { ...f, extractionProgress: progress.progress }
                  : f
              )
            )
          }
        )
        console.log(`[Upload] Audio extracted: ${extractedAudio.name} (${(extractedAudio.size / (1024 * 1024)).toFixed(2)}MB)`)
      } catch (error) {
        console.error('[Upload] Audio extraction failed:', error)
        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? {
                  ...f,
                  status: 'error',
                  error: `Audio extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
                }
              : f
          )
        )
        return
      }

      // Step 2: Send to direct transcription API
      setFiles((prev) =>
        prev.map((f) =>
          f.id === uploadFile.id
            ? { ...f, status: 'transcribing', progress: 0 }
            : f
        )
      )

      try {
        const formData = new FormData()
        formData.append('audio', extractedAudio)
        formData.append('workspaceId', workspaceId)
        formData.append('projectId', projectId || '')
        formData.append('originalFileName', originalVideoFile.name)
        formData.append('originalFileSize', originalVideoFile.size.toString())
        formData.append('userId', session.user.id)

        console.log(`[Upload] Sending audio to direct transcription API...`)

        const response = await fetch('/api/transcription/direct', {
          method: 'POST',
          body: formData,
        })

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || 'Transcription failed')
        }

        console.log(`[Upload] Direct transcription complete! ID: ${result.transcriptionId}`)

        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? { ...f, status: 'completed', progress: 100 }
              : f
          )
        )

        onDirectTranscription?.({ ...uploadFile, status: 'completed' }, result.transcriptionId)
      } catch (error) {
        console.error('[Upload] Direct transcription failed:', error)
        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? {
                  ...f,
                  status: 'error',
                  error: `Transcription failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
                }
              : f
          )
        )
        onError?.(uploadFile, error instanceof Error ? error : new Error('Transcription failed'))
      }
      return
    }

    // For small videos/audio files: Upload to storage, then transcribe
    let fileToUpload = uploadFile.file
    let originalFile: File | undefined = undefined

    // Extract audio from video if requested (for small videos where user explicitly chose this)
    if (uploadFile.extractAudio && isVideoFile(uploadFile.file.type)) {
      console.log(`[Upload] Extracting audio from ${uploadFile.file.name}...`)

      setFiles((prev) =>
        prev.map((f) =>
          f.id === uploadFile.id
            ? { ...f, status: 'extracting', extractionProgress: 0 }
            : f
        )
      )

      try {
        const extractedAudio = await extractAudioFromVideo(
          uploadFile.file,
          (progress: ExtractionProgress) => {
            setFiles((prev) =>
              prev.map((f) =>
                f.id === uploadFile.id
                  ? { ...f, extractionProgress: progress.progress }
                  : f
              )
            )
          }
        )

        console.log(`[Upload] Audio extracted: ${extractedAudio.name} (${(extractedAudio.size / (1024 * 1024)).toFixed(2)}MB)`)
        originalFile = uploadFile.file
        fileToUpload = extractedAudio
      } catch (error) {
        console.error('[Upload] Audio extraction failed:', error)
        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? {
                  ...f,
                  status: 'error',
                  error: `Audio extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
                }
              : f
          )
        )
        return
      }
    }

    // Generate unique storage path
    const timestamp = Date.now()
    const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9.-]/g, '_')
    const storagePath = `${workspaceId}/${projectId || 'unsorted'}/${timestamp}-${safeName}`

    setFiles((prev) =>
      prev.map((f) =>
        f.id === uploadFile.id
          ? { ...f, status: 'uploading', storagePath, file: fileToUpload, originalFile }
          : f
      )
    )

    const upload = new tus.Upload(fileToUpload, {
      endpoint: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: CHUNK_SIZE,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'x-upsert': 'true',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: {
        bucketName: 'workspace-media',
        objectName: storagePath,
        contentType: fileToUpload.type, // Use the actual file type (may be extracted audio)
        cacheControl: '3600',
      },
      onError: (error) => {
        console.error('Upload error:', error)

        // Parse error message for better user feedback
        let errorMessage = error.message
        if (error.message.includes('413') || error.message.includes('Maximum size exceeded')) {
          errorMessage = `File too large. Maximum upload size is ${STORAGE_LIMIT_MB}MB. Consider compressing the file or upgrading your Supabase plan.`
        } else if (error.message.includes('401') || error.message.includes('Unauthorized')) {
          errorMessage = 'Session expired. Please refresh the page and try again.'
        } else if (error.message.includes('403') || error.message.includes('Forbidden')) {
          errorMessage = 'Permission denied. You may not have access to upload files.'
        }

        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? { ...f, status: 'error', error: errorMessage }
              : f
          )
        )
        onError?.(uploadFile, new Error(errorMessage))
        uploadsRef.current.delete(uploadFile.id)
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        const progress = Math.round((bytesUploaded / bytesTotal) * 100)
        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id ? { ...f, progress } : f
          )
        )
      },
      onSuccess: () => {
        // Get the current file state (may have been updated with extracted audio)
        const updatedFile: UploadFile = {
          ...uploadFile,
          status: 'completed',
          progress: 100,
          storagePath,
          file: fileToUpload, // Use the actual uploaded file (may be extracted audio)
          originalFile,
        }
        setFiles((prev) =>
          prev.map((f) =>
            f.id === uploadFile.id
              ? { ...f, status: 'completed', progress: 100 }
              : f
          )
        )
        onComplete?.(updatedFile, storagePath)
        uploadsRef.current.delete(uploadFile.id)
      },
    })

    uploadsRef.current.set(uploadFile.id, upload)

    // Check for previous uploads
    const previousUploads = await upload.findPreviousUploads()
    if (previousUploads.length > 0) {
      upload.resumeFromPreviousUpload(previousUploads[0])
    }

    upload.start()
  }, [workspaceId, projectId, supabase, onComplete, onDirectTranscription, onError])

  const startAllUploads = useCallback(() => {
    files
      .filter((f) => f.status === 'pending')
      .forEach((f) => startUpload(f))
  }, [files, startUpload])

  const pauseUpload = useCallback((id: string) => {
    const upload = uploadsRef.current.get(id)
    if (upload) {
      upload.abort()
      setFiles((prev) =>
        prev.map((f) =>
          f.id === id ? { ...f, status: 'paused' } : f
        )
      )
    }
  }, [])

  const resumeUpload = useCallback((id: string) => {
    const fileToResume = files.find((f) => f.id === id)
    if (fileToResume && fileToResume.status === 'paused') {
      startUpload(fileToResume)
    }
  }, [files, startUpload])

  const cancelUpload = useCallback((id: string) => {
    const upload = uploadsRef.current.get(id)
    if (upload) {
      upload.abort()
      uploadsRef.current.delete(id)
    }
    setFiles((prev) => prev.filter((f) => f.id !== id))
  }, [])

  const removeFile = useCallback((id: string) => {
    cancelUpload(id)
  }, [cancelUpload])

  const clearCompleted = useCallback(() => {
    setFiles((prev) => prev.filter((f) => f.status !== 'completed'))
  }, [])

  // Toggle audio extraction for a file
  const toggleExtractAudio = useCallback((id: string) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id === id && f.status === 'pending' && isVideoFile(f.file.type)) {
          const newExtractAudio = !f.extractAudio
          return {
            ...f,
            extractAudio: newExtractAudio,
            // If extracting audio, we can upload the smaller file
            skipStorage: newExtractAudio ? false : f.file.size > STORAGE_LIMIT,
          }
        }
        return f
      })
    )
  }, [])

  return {
    files,
    addFiles,
    startUpload,
    startAllUploads,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    removeFile,
    clearCompleted,
    toggleExtractAudio,
    isUploading: files.some((f) => f.status === 'uploading'),
    isExtracting: files.some((f) => f.status === 'extracting'),
    isTranscribing: files.some((f) => f.status === 'transcribing'),
    hasCompleted: files.some((f) => f.status === 'completed'),
    hasPending: files.some((f) => f.status === 'pending'),
  }
}
