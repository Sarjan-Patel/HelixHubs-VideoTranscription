'use client'

import { useCallback, useRef } from 'react'
import { useUploadManager } from '@/hooks/use-upload-manager'
import type { ManagedUpload } from '@/lib/upload/upload-manager'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Upload,
  X,
  Pause,
  Play,
  Check,
  AlertCircle,
  FileVideo,
  FileAudio,
  CloudUpload,
  Music,
  Loader2,
} from 'lucide-react'

interface ResumableUploaderProps {
  workspaceId: string
  projectId?: string
  onFileUploaded?: (storagePath: string, file: File) => void
  onDirectTranscription?: () => void
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith('video/')) {
    return <FileVideo className="w-5 h-5 text-purple-500" />
  }
  return <FileAudio className="w-5 h-5 text-blue-500" />
}

function UploadItem({
  upload,
  onPause,
  onResume,
  onCancel,
  onToggleExtractAudio,
}: {
  upload: ManagedUpload
  onPause: () => void
  onResume: () => void
  onCancel: () => void
  onToggleExtractAudio: () => void
}) {
  const { file, progress, status, error, extractAudio, extractionProgress, originalFile } = upload

  // Guard against undefined file (can happen when restoring from sessionStorage)
  if (!file) {
    return null
  }

  const isVideo = file.type.startsWith('video/') || (originalFile?.type.startsWith('video/') ?? false)

  // Show original name but actual file size being uploaded
  const displayName = originalFile ? originalFile.name : file.name
  // Show extracted audio size when uploading/completed, otherwise show original
  const showExtractedSize = (status === 'uploading' || status === 'completed') && originalFile
  const displaySize = showExtractedSize ? file.size : (originalFile?.size ?? file.size)

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-stone-50">
      <div className="w-10 h-10 rounded-lg bg-white border border-stone-200 flex items-center justify-center flex-shrink-0">
        {getFileIcon(file.type)}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-stone-900 truncate">
          {displayName}
        </p>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <span className="text-xs text-stone-500">
            {formatFileSize(displaySize)}
          </span>

          {/* Extract audio toggle for pending video files */}
          {status === 'pending' && isVideo && (
            <button
              onClick={onToggleExtractAudio}
              className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1 transition-colors ${
                extractAudio
                  ? 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
              title={extractAudio ? 'Will extract audio before upload' : 'Click to extract audio (faster upload)'}
            >
              <Music className="w-3 h-3" />
              {extractAudio ? 'Extract audio' : 'Keep video'}
            </button>
          )}

          {/* Extracting status */}
          {status === 'extracting' && (
            <span className="text-xs text-purple-600 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Extracting audio: {extractionProgress || 0}%
            </span>
          )}

          {/* Transcribing status (for large videos using direct transcription) */}
          {status === 'transcribing' && (
            <span className="text-xs text-blue-600 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Transcribing audio...
            </span>
          )}

          {/* Large video indicator - server-side processing for >1GB */}
          {status === 'pending' && file.size > 1024 * 1024 * 1024 && isVideo && (
            <span className="text-xs text-blue-600 flex items-center gap-1">
              <CloudUpload className="w-3 h-3" />
              Will extract audio on server & transcribe (no video storage)
            </span>
          )}
          {/* Large video indicator - browser extraction for 50MB-1GB */}
          {status === 'pending' && file.size > 50 * 1024 * 1024 && file.size <= 1024 * 1024 * 1024 && isVideo && (
            <span className="text-xs text-purple-600 flex items-center gap-1">
              <Music className="w-3 h-3" />
              Will extract audio & transcribe (no video storage)
            </span>
          )}
          {status === 'uploading' && (
            <span className="text-xs text-stone-400">
              {originalFile ? `Uploading audio (${formatFileSize(file.size)}): ` : 'Uploading: '}{progress}%
            </span>
          )}
          {status === 'completed' && upload.transcriptionId && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <Check className="w-3 h-3" />
              Transcribed
            </span>
          )}
          {status === 'completed' && !upload.transcriptionId && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <Check className="w-3 h-3" />
              {originalFile ? 'Audio uploaded' : 'Uploaded'}
            </span>
          )}
          {status === 'error' && (
            <span className="text-xs text-red-600 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />
              {error || 'Failed'}
            </span>
          )}
          {status === 'paused' && (
            <span className="text-xs text-amber-600">Paused</span>
          )}
        </div>

        {/* Progress bar for extraction */}
        {status === 'extracting' && (
          <div className="mt-2 h-1.5 bg-purple-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-purple-500 transition-all duration-300"
              style={{ width: `${extractionProgress || 0}%` }}
            />
          </div>
        )}

        {/* Progress bar for upload */}
        {(status === 'uploading' || status === 'paused') && (
          <div className="mt-2 h-1.5 bg-stone-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                status === 'paused' ? 'bg-amber-500' : 'bg-stone-800'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        {status === 'uploading' && (
          <button
            onClick={onPause}
            className="p-1.5 rounded-lg hover:bg-stone-200 transition-colors"
            title="Pause upload"
          >
            <Pause className="w-4 h-4 text-stone-600" />
          </button>
        )}
        {status === 'paused' && (
          <button
            onClick={onResume}
            className="p-1.5 rounded-lg hover:bg-stone-200 transition-colors"
            title="Resume upload"
          >
            <Play className="w-4 h-4 text-stone-600" />
          </button>
        )}
        {(status !== 'completed' && status !== 'extracting') && (
          <button
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-red-100 transition-colors"
            title="Cancel"
          >
            <X className="w-4 h-4 text-stone-400 hover:text-red-600" />
          </button>
        )}
      </div>
    </div>
  )
}

export function ResumableUploader({
  workspaceId,
  projectId,
  onFileUploaded,
  onDirectTranscription,
}: ResumableUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const {
    files,
    addFiles,
    startUpload,
    startAllUploads,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    clearCompleted,
    toggleExtractAudio,
    isUploading,
    isExtracting,
    isTranscribing,
    hasCompleted,
    hasPending,
  } = useUploadManager({
    workspaceId,
    projectId,
    onComplete: (upload) => {
      if (upload.storagePath) {
        onFileUploaded?.(upload.storagePath, upload.file)
      }
    },
    onDirectTranscription: () => {
      onDirectTranscription?.()
    },
  })

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      const droppedFiles = e.dataTransfer.files
      if (droppedFiles.length > 0) {
        const uploadFiles = addFiles(droppedFiles)
        uploadFiles
          .filter((f) => f.status === 'pending')
          .forEach((f) => startUpload(f))
      }
    },
    [addFiles, startUpload]
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
  }, [])

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFiles = e.target.files
      if (selectedFiles && selectedFiles.length > 0) {
        const uploadFiles = addFiles(selectedFiles)
        uploadFiles
          .filter((f) => f.status === 'pending')
          .forEach((f) => startUpload(f))
      }
      // Reset input
      if (inputRef.current) {
        inputRef.current.value = ''
      }
    },
    [addFiles, startUpload]
  )

  return (
    <div className="space-y-4">
      {/* Drop zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onClick={() => inputRef.current?.click()}
        className="border-2 border-dashed border-stone-300 rounded-xl p-8 text-center cursor-pointer hover:border-stone-400 hover:bg-stone-50 transition-colors"
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,audio/*"
          onChange={handleFileSelect}
          className="hidden"
        />
        <CloudUpload className="w-12 h-12 text-stone-400 mx-auto mb-4" />
        <p className="text-stone-700 font-medium">
          Drop files here or click to upload
        </p>
        <p className="text-sm text-stone-500 mt-1">
          Supports MP4, MOV, WebM, MP3, WAV, M4A, FLAC (up to 5GB)
        </p>
        <p className="text-xs text-stone-400 mt-1">
          Video files can be converted to audio for faster upload
        </p>
      </div>

      {/* File list */}
      {files.length > 0 && (
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-medium text-stone-700">
                Uploads ({files.length})
              </h4>
              <div className="flex gap-2">
                {hasPending && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={startAllUploads}
                    disabled={isUploading || isExtracting}
                  >
                    <Upload className="w-4 h-4 mr-1" />
                    Upload All
                  </Button>
                )}
                {hasCompleted && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearCompleted}
                  >
                    Clear Completed
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {files.map((upload) => (
                <UploadItem
                  key={upload.id}
                  upload={upload}
                  onPause={() => pauseUpload(upload.id)}
                  onResume={() => resumeUpload(upload.id)}
                  onCancel={() => cancelUpload(upload.id)}
                  onToggleExtractAudio={() => toggleExtractAudio(upload.id)}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
