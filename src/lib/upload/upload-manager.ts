'use client'

import * as tus from 'tus-js-client'
import { createBrowserClient } from '@supabase/ssr'
import {
  extractAudioFromVideo,
  isVideoFile,
  type ExtractionProgress,
} from '@/lib/audio/extract-audio'

export type UploadStatus =
  | 'pending'
  | 'extracting'
  | 'uploading'
  | 'paused'
  | 'transcribing'
  | 'completed'
  | 'error'

export interface ManagedUpload {
  id: string
  file: File
  originalFile?: File // Original video file if audio was extracted
  workspaceId: string
  projectId?: string
  progress: number
  status: UploadStatus
  error?: string
  storagePath?: string
  transcriptionId?: string
  extractAudio?: boolean
  extractionProgress?: number
  createdAt: number
  serverSideProcessing?: boolean // For videos > 1GB that need server-side extraction
  mediaFileId?: string // Database ID after upload
}

type UploadListener = (uploads: ManagedUpload[]) => void

const CHUNK_SIZE = 6 * 1024 * 1024 // 6MB
const STORAGE_LIMIT = 50 * 1024 * 1024 // 50MB
const MAX_TRANSCRIPTION_SIZE = 5000 * 1024 * 1024 // 5GB
// Maximum file size for browser-based audio extraction (FFmpeg WASM limitation)
// Files larger than this cannot be processed in browser memory
const MAX_BROWSER_EXTRACTION_SIZE = 1024 * 1024 * 1024 // 1GB
// Adjust based on your OpenAI rate limits:
// - Free tier: 3 (3 requests/min limit)
// - Tier 1: 5-10 (50 requests/min limit)
// - Tier 2+: 10-20 (100+ requests/min limit)
const MAX_CONCURRENT_TRANSCRIPTIONS = 5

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

/**
 * Global singleton upload manager that persists across page navigation.
 * This ensures uploads and transcriptions continue even when users navigate away.
 */
class UploadManager {
  private static instance: UploadManager | null = null
  private uploads: Map<string, ManagedUpload> = new Map()
  private tusUploads: Map<string, tus.Upload> = new Map()
  private listeners: Set<UploadListener> = new Set()
  private supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  // Semaphore for limiting concurrent transcription API calls
  private activeTranscriptions = 0
  private transcriptionQueue: Array<() => void> = []

  private constructor() {
    // Load persisted uploads from sessionStorage
    this.loadFromStorage()
  }

  // Acquire a slot for transcription (wait if at max concurrency)
  private async acquireTranscriptionSlot(): Promise<void> {
    if (this.activeTranscriptions < MAX_CONCURRENT_TRANSCRIPTIONS) {
      this.activeTranscriptions++
      console.log(`[UploadManager] Acquired transcription slot (${this.activeTranscriptions}/${MAX_CONCURRENT_TRANSCRIPTIONS} active)`)
      return
    }

    // Wait in queue for a slot
    console.log(`[UploadManager] Waiting for transcription slot (${this.activeTranscriptions}/${MAX_CONCURRENT_TRANSCRIPTIONS} active, ${this.transcriptionQueue.length} queued)`)
    return new Promise((resolve) => {
      this.transcriptionQueue.push(() => {
        this.activeTranscriptions++
        console.log(`[UploadManager] Acquired transcription slot from queue (${this.activeTranscriptions}/${MAX_CONCURRENT_TRANSCRIPTIONS} active)`)
        resolve()
      })
    })
  }

  // Release a transcription slot
  private releaseTranscriptionSlot(): void {
    this.activeTranscriptions--
    console.log(`[UploadManager] Released transcription slot (${this.activeTranscriptions}/${MAX_CONCURRENT_TRANSCRIPTIONS} active, ${this.transcriptionQueue.length} queued)`)

    // Process next item in queue if any
    if (this.transcriptionQueue.length > 0) {
      const next = this.transcriptionQueue.shift()
      next?.()
    }
  }

  static getInstance(): UploadManager {
    if (!UploadManager.instance) {
      UploadManager.instance = new UploadManager()
    }
    return UploadManager.instance
  }

  // Subscribe to upload state changes
  subscribe(listener: UploadListener): () => void {
    this.listeners.add(listener)
    // Use setTimeout to avoid immediate state update during render
    setTimeout(() => {
      if (this.listeners.has(listener)) {
        listener(this.getUploads())
      }
    }, 0)
    return () => this.listeners.delete(listener)
  }

  private notify() {
    const uploads = this.getUploads()
    this.listeners.forEach(listener => listener(uploads))
    this.saveToStorage()
  }

  private loadFromStorage() {
    if (typeof window === 'undefined') return
    try {
      const stored = sessionStorage.getItem('upload-manager-state')
      if (stored) {
        const data = JSON.parse(stored) as ManagedUpload[]
        // Only restore non-active uploads (can't restore File objects)
        // Active uploads that were interrupted will show as paused
        data.forEach(upload => {
          if (upload.status === 'uploading' || upload.status === 'extracting') {
            upload.status = 'paused'
          }
          this.uploads.set(upload.id, upload)
        })
      }
    } catch (e) {
      console.error('[UploadManager] Failed to load from storage:', e)
    }
  }

  private saveToStorage() {
    if (typeof window === 'undefined') return
    try {
      const data = this.getUploads().map(u => ({
        ...u,
        file: undefined, // Can't serialize File objects
        originalFile: undefined,
      }))
      sessionStorage.setItem('upload-manager-state', JSON.stringify(data))
    } catch (e) {
      console.error('[UploadManager] Failed to save to storage:', e)
    }
  }

  getUploads(): ManagedUpload[] {
    return Array.from(this.uploads.values()).sort((a, b) => b.createdAt - a.createdAt)
  }

  getUploadsByWorkspace(workspaceId: string): ManagedUpload[] {
    return this.getUploads().filter(u => u.workspaceId === workspaceId)
  }

  private updateUpload(id: string, updates: Partial<ManagedUpload>) {
    const upload = this.uploads.get(id)
    if (upload) {
      Object.assign(upload, updates)
      this.notify()
    }
  }

  validateFile(file: File): { error: string | null; isLargeVideo: boolean; isVeryLargeVideo: boolean } {
    if (!SUPPORTED_TYPES.has(file.type)) {
      return { error: `Unsupported file type: ${file.type}`, isLargeVideo: false, isVeryLargeVideo: false }
    }
    if (file.size > MAX_TRANSCRIPTION_SIZE) {
      return { error: `File too large (max 5GB)`, isLargeVideo: false, isVeryLargeVideo: false }
    }
    const isVideo = isVideoFile(file.type)
    // Videos > 1GB need server-side processing
    const isVeryLargeVideo = isVideo && file.size > MAX_BROWSER_EXTRACTION_SIZE
    // Videos 50MB-1GB use browser extraction
    const isLargeVideo = isVideo && file.size > STORAGE_LIMIT && file.size <= MAX_BROWSER_EXTRACTION_SIZE
    return { error: null, isLargeVideo, isVeryLargeVideo }
  }

  addFile(
    file: File,
    workspaceId: string,
    projectId?: string
  ): ManagedUpload {
    const { error, isLargeVideo, isVeryLargeVideo } = this.validateFile(file)

    const upload: ManagedUpload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file,
      workspaceId,
      projectId,
      progress: 0,
      status: error ? 'error' : 'pending',
      error: error || undefined,
      extractAudio: isLargeVideo,
      createdAt: Date.now(),
    }

    // Mark very large videos for server-side processing
    if (isVeryLargeVideo) {
      upload.serverSideProcessing = true
    }

    this.uploads.set(upload.id, upload)
    this.notify()
    return upload
  }

  async startUpload(id: string): Promise<void> {
    const upload = this.uploads.get(id)
    if (!upload || upload.status === 'error') return

    const { data: { session } } = await this.supabase.auth.getSession()
    if (!session) {
      this.updateUpload(id, { status: 'error', error: 'Not authenticated' })
      return
    }

    // Very large videos (>1GB) need server-side processing
    if (upload.serverSideProcessing) {
      await this.processVeryLargeVideo(id, session)
      return
    }

    const isLargeVideo = upload.file.size > STORAGE_LIMIT && isVideoFile(upload.file.type)

    if (isLargeVideo) {
      await this.processLargeVideo(id, session)
    } else {
      await this.uploadToStorage(id, session)
    }
  }

  private async processLargeVideo(id: string, session: { access_token: string; user: { id: string } }): Promise<void> {
    const upload = this.uploads.get(id)
    if (!upload) return

    console.log(`[UploadManager] Processing large video: ${upload.file.name}`)

    // Step 1: Extract audio
    this.updateUpload(id, { status: 'extracting', extractionProgress: 0 })

    let extractedAudio: File
    try {
      extractedAudio = await extractAudioFromVideo(
        upload.file,
        (progress: ExtractionProgress) => {
          this.updateUpload(id, { extractionProgress: progress.progress })
        }
      )
      console.log(`[UploadManager] Audio extracted: ${(extractedAudio.size / (1024 * 1024)).toFixed(2)}MB`)
    } catch (error) {
      console.error('[UploadManager] Extraction failed:', error)
      this.updateUpload(id, {
        status: 'error',
        error: `Audio extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      })
      return
    }

    // Step 2: Send to direct transcription API (with concurrency limiting)
    this.updateUpload(id, { status: 'transcribing', progress: 0 })

    // Wait for an available transcription slot
    await this.acquireTranscriptionSlot()

    try {
      const formData = new FormData()
      formData.append('audio', extractedAudio)
      formData.append('workspaceId', upload.workspaceId)
      formData.append('projectId', upload.projectId || '')
      formData.append('originalFileName', upload.file.name)
      formData.append('originalFileSize', upload.file.size.toString())
      formData.append('userId', session.user.id)

      const response = await fetch('/api/transcription/direct', {
        method: 'POST',
        body: formData,
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Transcription failed')
      }

      console.log(`[UploadManager] Transcription complete: ${result.transcriptionId}`)
      this.updateUpload(id, {
        status: 'completed',
        progress: 100,
        transcriptionId: result.transcriptionId,
      })
    } catch (error) {
      console.error('[UploadManager] Transcription failed:', error)
      this.updateUpload(id, {
        status: 'error',
        error: `Transcription failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      })
    } finally {
      // Always release the slot, even on error
      this.releaseTranscriptionSlot()
    }
  }

  // Process very large videos (>1GB) using direct chunked upload to our API
  // This bypasses Supabase storage limits by uploading directly to our server
  private async processVeryLargeVideo(id: string, session: { access_token: string; user: { id: string } }): Promise<void> {
    const upload = this.uploads.get(id)
    if (!upload) return

    const sizeGB = (upload.file.size / (1024 * 1024 * 1024)).toFixed(2)
    console.log(`[UploadManager] Processing very large video (${sizeGB}GB) via direct upload: ${upload.file.name}`)

    this.updateUpload(id, { status: 'uploading', progress: 0 })

    try {
      // Step 1: Initialize upload session
      const initResponse = await fetch('/api/transcription/upload-large', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init',
          totalSize: upload.file.size,
          workspaceId: upload.workspaceId,
          projectId: upload.projectId,
          originalFileName: upload.file.name,
          userId: session.user.id,
        }),
      })

      const initResult = await initResponse.json()
      if (!initResponse.ok) {
        throw new Error(initResult.error || 'Failed to initialize upload')
      }

      const serverUploadId = initResult.uploadId
      console.log(`[UploadManager] Upload session initialized: ${serverUploadId}`)

      // Step 2: Upload file in chunks (10MB chunks for large files)
      const LARGE_CHUNK_SIZE = 10 * 1024 * 1024 // 10MB chunks
      const totalChunks = Math.ceil(upload.file.size / LARGE_CHUNK_SIZE)

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * LARGE_CHUNK_SIZE
        const end = Math.min(start + LARGE_CHUNK_SIZE, upload.file.size)
        const chunk = upload.file.slice(start, end)

        const chunkResponse = await fetch('/api/transcription/upload-large', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-upload-id': serverUploadId,
            'x-chunk-index': chunkIndex.toString(),
          },
          body: chunk,
        })

        const chunkResult = await chunkResponse.json()
        if (!chunkResponse.ok) {
          throw new Error(chunkResult.error || `Failed to upload chunk ${chunkIndex}`)
        }

        // Upload is 0-70% of total progress
        const progress = Math.round((chunkResult.progress / 100) * 70)
        this.updateUpload(id, { progress })
      }

      console.log(`[UploadManager] All chunks uploaded, triggering processing...`)

      // Step 3: Signal completion and trigger processing
      this.updateUpload(id, { status: 'transcribing', progress: 75 })

      // Wait for an available transcription slot
      await this.acquireTranscriptionSlot()

      try {
        const completeResponse = await fetch('/api/transcription/upload-large', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'complete',
            uploadId: serverUploadId,
            workspaceId: upload.workspaceId,
            projectId: upload.projectId,
            originalFileName: upload.file.name,
            userId: session.user.id,
          }),
        })

        const result = await completeResponse.json()

        if (!completeResponse.ok) {
          throw new Error(result.error || 'Server-side processing failed')
        }

        console.log(`[UploadManager] Direct upload transcription complete: ${result.transcriptionId}`)
        this.updateUpload(id, {
          status: 'completed',
          progress: 100,
          transcriptionId: result.transcriptionId,
        })
      } finally {
        this.releaseTranscriptionSlot()
      }
    } catch (error) {
      console.error('[UploadManager] Very large video processing failed:', error)
      this.updateUpload(id, {
        status: 'error',
        error: `Processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      })
    }
  }

  private async uploadToStorage(id: string, session: { access_token: string; user: { id: string } }): Promise<void> {
    const upload = this.uploads.get(id)
    if (!upload) return

    let fileToUpload = upload.file
    let originalFile: File | undefined

    // Extract audio if requested
    if (upload.extractAudio && isVideoFile(upload.file.type)) {
      this.updateUpload(id, { status: 'extracting', extractionProgress: 0 })

      try {
        const extractedAudio = await extractAudioFromVideo(
          upload.file,
          (progress: ExtractionProgress) => {
            this.updateUpload(id, { extractionProgress: progress.progress })
          }
        )
        originalFile = upload.file
        fileToUpload = extractedAudio
      } catch (error) {
        this.updateUpload(id, {
          status: 'error',
          error: `Audio extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        })
        return
      }
    }

    const timestamp = Date.now()
    const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9.-]/g, '_')
    const storagePath = `${upload.workspaceId}/${upload.projectId || 'unsorted'}/${timestamp}-${safeName}`

    this.updateUpload(id, { status: 'uploading', storagePath, file: fileToUpload, originalFile })

    const tusUpload = new tus.Upload(fileToUpload, {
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
        contentType: fileToUpload.type,
        cacheControl: '3600',
      },
      onError: (error) => {
        console.error('[UploadManager] Upload error:', error)
        let errorMessage = error.message
        if (error.message.includes('413')) {
          errorMessage = 'File too large for storage'
        }
        this.updateUpload(id, { status: 'error', error: errorMessage })
        this.tusUploads.delete(id)
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        const progress = Math.round((bytesUploaded / bytesTotal) * 100)
        this.updateUpload(id, { progress })
      },
      onSuccess: async () => {
        console.log(`[UploadManager] Upload complete: ${storagePath}`)
        this.updateUpload(id, { status: 'completed', progress: 100 })
        this.tusUploads.delete(id)

        // Save file metadata to database
        await this.saveFileMetadata(id, storagePath, fileToUpload, originalFile)
      },
    })

    this.tusUploads.set(id, tusUpload)

    // Check for previous uploads
    const previousUploads = await tusUpload.findPreviousUploads()
    if (previousUploads.length > 0) {
      tusUpload.resumeFromPreviousUpload(previousUploads[0])
    }

    tusUpload.start()
  }

  private async saveFileMetadata(
    id: string,
    storagePath: string,
    file: File,
    originalFile?: File
  ): Promise<void> {
    const upload = this.uploads.get(id)
    if (!upload) return

    const { data: { session } } = await this.supabase.auth.getSession()
    if (!session) return

    const { error } = await this.supabase.from('media_files').insert({
      workspace_id: upload.workspaceId,
      project_id: upload.projectId || null,
      file_name: originalFile?.name || file.name,
      file_path: storagePath,
      file_size: file.size,
      mime_type: file.type,
      status: 'ready',
      uploaded_by: session.user.id,
    })

    if (error) {
      console.error('[UploadManager] Failed to save file metadata:', error)
    }
  }

  pauseUpload(id: string): void {
    const tusUpload = this.tusUploads.get(id)
    if (tusUpload) {
      tusUpload.abort()
      this.updateUpload(id, { status: 'paused' })
    }
  }

  resumeUpload(id: string): void {
    const upload = this.uploads.get(id)
    if (upload?.status === 'paused') {
      this.startUpload(id)
    }
  }

  cancelUpload(id: string): void {
    const tusUpload = this.tusUploads.get(id)
    if (tusUpload) {
      tusUpload.abort()
      this.tusUploads.delete(id)
    }
    this.uploads.delete(id)
    this.notify()
  }

  removeCompleted(id: string): void {
    const upload = this.uploads.get(id)
    if (upload?.status === 'completed') {
      this.uploads.delete(id)
      this.notify()
    }
  }

  clearCompleted(): void {
    for (const [id, upload] of this.uploads) {
      if (upload.status === 'completed') {
        this.uploads.delete(id)
      }
    }
    this.notify()
  }

  toggleExtractAudio(id: string): void {
    const upload = this.uploads.get(id)
    if (upload?.status === 'pending' && isVideoFile(upload.file.type)) {
      this.updateUpload(id, { extractAudio: !upload.extractAudio })
    }
  }

  // Stats helpers
  get isUploading(): boolean {
    return Array.from(this.uploads.values()).some(u => u.status === 'uploading')
  }

  get isExtracting(): boolean {
    return Array.from(this.uploads.values()).some(u => u.status === 'extracting')
  }

  get isTranscribing(): boolean {
    return Array.from(this.uploads.values()).some(u => u.status === 'transcribing')
  }

  get hasCompleted(): boolean {
    return Array.from(this.uploads.values()).some(u => u.status === 'completed')
  }

  get hasPending(): boolean {
    return Array.from(this.uploads.values()).some(u => u.status === 'pending')
  }
}

// Export singleton getter
export function getUploadManager(): UploadManager {
  return UploadManager.getInstance()
}
