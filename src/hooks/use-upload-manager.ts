'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { getUploadManager, type ManagedUpload } from '@/lib/upload/upload-manager'

interface UseUploadManagerOptions {
  workspaceId: string
  projectId?: string
  onComplete?: (upload: ManagedUpload) => void
  onDirectTranscription?: (upload: ManagedUpload) => void
}

/**
 * React hook for the global upload manager.
 * Uploads and transcriptions continue even when navigating between pages.
 */
export function useUploadManager({
  workspaceId,
  projectId,
  onComplete,
  onDirectTranscription,
}: UseUploadManagerOptions) {
  const [uploads, setUploads] = useState<ManagedUpload[]>([])
  const managerRef = useRef(getUploadManager())

  // Use refs for callbacks to avoid re-subscribing on every render
  const onCompleteRef = useRef(onComplete)
  const onDirectTranscriptionRef = useRef(onDirectTranscription)

  // Track which uploads we've already notified about
  const notifiedUploadsRef = useRef<Set<string>>(new Set())

  // Update refs when callbacks change
  useEffect(() => {
    onCompleteRef.current = onComplete
    onDirectTranscriptionRef.current = onDirectTranscription
  }, [onComplete, onDirectTranscription])

  useEffect(() => {
    const manager = managerRef.current

    // Subscribe to upload manager updates
    const unsubscribe = manager.subscribe((allUploads) => {
      // Filter to workspace-specific uploads
      const workspaceUploads = allUploads.filter(u => u.workspaceId === workspaceId)
      setUploads(workspaceUploads)

      // Check for newly completed uploads (only notify once per upload)
      workspaceUploads.forEach(upload => {
        if (upload.status === 'completed' && !notifiedUploadsRef.current.has(upload.id)) {
          notifiedUploadsRef.current.add(upload.id)

          if (upload.transcriptionId) {
            onDirectTranscriptionRef.current?.(upload)
          } else if (upload.storagePath) {
            onCompleteRef.current?.(upload)
          }
        }
      })
    })

    return unsubscribe
  }, [workspaceId]) // Only re-subscribe when workspaceId changes

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const manager = managerRef.current
      const fileArray = Array.from(files)
      const newUploads: ManagedUpload[] = []

      fileArray.forEach(file => {
        const upload = manager.addFile(file, workspaceId, projectId)
        newUploads.push(upload)
      })

      return newUploads
    },
    [workspaceId, projectId]
  )

  const startUpload = useCallback((upload: ManagedUpload) => {
    managerRef.current.startUpload(upload.id)
  }, [])

  const startAllUploads = useCallback(() => {
    uploads
      .filter(u => u.status === 'pending')
      .forEach(u => managerRef.current.startUpload(u.id))
  }, [uploads])

  const pauseUpload = useCallback((id: string) => {
    managerRef.current.pauseUpload(id)
  }, [])

  const resumeUpload = useCallback((id: string) => {
    managerRef.current.resumeUpload(id)
  }, [])

  const cancelUpload = useCallback((id: string) => {
    managerRef.current.cancelUpload(id)
  }, [])

  const clearCompleted = useCallback(() => {
    managerRef.current.clearCompleted()
  }, [])

  const toggleExtractAudio = useCallback((id: string) => {
    managerRef.current.toggleExtractAudio(id)
  }, [])

  return {
    files: uploads,
    addFiles,
    startUpload,
    startAllUploads,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    clearCompleted,
    toggleExtractAudio,
    isUploading: uploads.some(u => u.status === 'uploading'),
    isExtracting: uploads.some(u => u.status === 'extracting'),
    isTranscribing: uploads.some(u => u.status === 'transcribing'),
    hasCompleted: uploads.some(u => u.status === 'completed'),
    hasPending: uploads.some(u => u.status === 'pending'),
  }
}
