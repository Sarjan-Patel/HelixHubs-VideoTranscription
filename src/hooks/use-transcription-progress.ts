'use client'

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { createBrowserClient } from '@supabase/ssr'

// Create supabase client outside component to prevent re-creation on every render
const getSupabaseClient = () => {
  if (typeof window === 'undefined') return null
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

interface TranscriptionMetadata {
  started_at?: string
  completed_at?: string
  file_size?: number
  duration?: number
  model?: string
  word_count?: number
  error?: string
}

interface TranscriptionStatus {
  id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress: number
  metadata: TranscriptionMetadata | null
}

interface UseTranscriptionProgressOptions {
  transcriptionId: string
  pollInterval?: number // in milliseconds
  onComplete?: () => void
  onError?: (error: string) => void
}

// Estimate transcription time based on file size
// Whisper typically processes audio 5-10x faster than real-time
// Average audio bitrate is ~128kbps (16KB/s), so 1MB of audio ≈ 62.5 seconds
// Whisper processes this in ~6-12 seconds
// For safety, we estimate conservatively: 1MB takes ~15 seconds to transcribe
const SECONDS_PER_MB = 15

function estimateProgress(startedAt: string, fileSizeBytes: number): number {
  const startTime = new Date(startedAt).getTime()
  const now = Date.now()
  const elapsedSeconds = (now - startTime) / 1000

  // Estimate total time based on file size
  const fileSizeMB = fileSizeBytes / (1024 * 1024)
  const estimatedTotalSeconds = Math.max(5, fileSizeMB * SECONDS_PER_MB)

  // Calculate progress, cap at 95% until actually complete
  const progress = Math.min(95, (elapsedSeconds / estimatedTotalSeconds) * 100)

  return Math.round(progress)
}

export function useTranscriptionProgress({
  transcriptionId,
  pollInterval = 2000,
  onComplete,
  onError,
}: UseTranscriptionProgressOptions): TranscriptionStatus {
  const [status, setStatus] = useState<TranscriptionStatus>({
    id: transcriptionId,
    status: 'pending',
    progress: 0,
    metadata: null,
  })

  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const onCompleteRef = useRef(onComplete)
  const onErrorRef = useRef(onError)

  // Keep refs updated
  useEffect(() => {
    onCompleteRef.current = onComplete
    onErrorRef.current = onError
  }, [onComplete, onError])

  // Use memoized supabase client to prevent re-renders
  const supabase = useMemo(() => getSupabaseClient(), [])

  const fetchStatus = useCallback(async () => {
    if (!supabase) return

    const { data, error } = await supabase
      .from('transcriptions')
      .select('id, status, metadata')
      .eq('id', transcriptionId)
      .single()

    if (error) {
      console.error('Failed to fetch transcription status:', error)
      return
    }

    if (!data) return

    const metadata = data.metadata as TranscriptionMetadata | null

    if (data.status === 'completed') {
      setStatus({
        id: data.id,
        status: 'completed',
        progress: 100,
        metadata,
      })
      onCompleteRef.current?.()
    } else if (data.status === 'failed') {
      setStatus({
        id: data.id,
        status: 'failed',
        progress: 0,
        metadata,
      })
      onErrorRef.current?.(metadata?.error || 'Transcription failed')
    } else if (data.status === 'processing') {
      // Calculate estimated progress based on elapsed time and file size
      let progress = 0
      if (metadata?.started_at && metadata?.file_size) {
        progress = estimateProgress(metadata.started_at, metadata.file_size)
      }

      setStatus({
        id: data.id,
        status: 'processing',
        progress,
        metadata,
      })
    } else {
      // pending
      setStatus({
        id: data.id,
        status: 'pending',
        progress: 0,
        metadata,
      })
    }
  }, [transcriptionId]) // supabase is stable via useMemo, no need to include

  useEffect(() => {
    // Initial fetch
    fetchStatus()

    // Start polling
    intervalRef.current = setInterval(fetchStatus, pollInterval)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [fetchStatus, pollInterval])

  // Stop polling when completed or failed
  useEffect(() => {
    if (status.status === 'completed' || status.status === 'failed') {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [status.status])

  return status
}
