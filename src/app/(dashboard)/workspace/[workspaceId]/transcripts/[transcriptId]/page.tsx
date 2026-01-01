'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  ArrowLeft,
  Download,
  RefreshCw,
  Edit3,
  Save,
  X,
  Clock,
  FileText,
  Languages,
  Copy,
  Check,
  Loader2,
  Play,
  Pause,
  ChevronDown,
} from 'lucide-react'
import { regenerateTranscription, updateTranscriptText } from './actions'
import { formatDuration } from '@/lib/transcription/whisper'

interface DownloadFormat {
  id: string
  label: string
  description: string
  requiresSegments?: boolean
}

const DOWNLOAD_FORMATS: DownloadFormat[] = [
  { id: 'txt', label: 'Plain Text', description: 'Simple text without timestamps' },
  { id: 'txt-timestamps', label: 'Text with Timestamps', description: 'Each segment with [MM:SS] timestamps', requiresSegments: true },
  { id: 'pdf', label: 'PDF Document', description: 'Formatted PDF with timestamps', requiresSegments: true },
  { id: 'srt', label: 'SRT Subtitles', description: 'Standard subtitle format', requiresSegments: true },
  { id: 'vtt', label: 'VTT Subtitles', description: 'Web Video Text Tracks format', requiresSegments: true },
  { id: 'json', label: 'JSON Data', description: 'Full structured data export' },
]

interface TranscriptionSegment {
  id: number
  start: number
  end: number
  text: string
}

interface Transcription {
  id: string
  status: string
  transcript: {
    text: string
    segments?: TranscriptionSegment[]
  } | null
  language: string | null
  model: string
  metadata: {
    duration?: number
    word_count?: number
    error?: string
  }
  version: number
  created_at: string
  updated_at: string
  media_file: {
    id: string
    file_name: string
    file_path: string
    mime_type: string
    duration_seconds: number | null
  }
}

export default function TranscriptViewerPage() {
  const params = useParams()
  const router = useRouter()
  const workspaceId = params.workspaceId as string
  const transcriptId = params.transcriptId as string

  const [transcription, setTranscription] = useState<Transcription | null>(null)
  const [loading, setLoading] = useState(true)
  const [isEditing, setIsEditing] = useState(false)
  const [editedText, setEditedText] = useState('')
  const [saving, setSaving] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [mediaUrl, setMediaUrl] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [showDownloadMenu, setShowDownloadMenu] = useState(false)

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement>(null)
  const downloadMenuRef = useRef<HTMLDivElement>(null)

  // Close download menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(event.target as Node)) {
        setShowDownloadMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  useEffect(() => {
    fetchTranscription()
  }, [transcriptId])

  useEffect(() => {
    // Poll for updates if status is pending or processing
    if (transcription?.status === 'pending' || transcription?.status === 'processing') {
      const interval = setInterval(fetchTranscription, 3000)
      return () => clearInterval(interval)
    }
  }, [transcription?.status])

  async function fetchTranscription() {
    const { data, error } = await supabase
      .from('transcriptions')
      .select(`
        id,
        status,
        transcript,
        language,
        model,
        metadata,
        version,
        created_at,
        updated_at,
        media_file:media_files (
          id,
          file_name,
          file_path,
          mime_type,
          duration_seconds
        )
      `)
      .eq('id', transcriptId)
      .single()

    if (error || !data) {
      setLoading(false)
      return
    }

    const typedData = {
      ...data,
      media_file: Array.isArray(data.media_file) ? data.media_file[0] : data.media_file,
    } as Transcription

    setTranscription(typedData)
    setEditedText(typedData.transcript?.text || '')
    setLoading(false)

    // Get signed URL for media player
    if (typedData.media_file?.file_path) {
      const { data: signedUrl } = await supabase.storage
        .from('workspace-media')
        .createSignedUrl(typedData.media_file.file_path, 3600)
      if (signedUrl) {
        setMediaUrl(signedUrl.signedUrl)
      }
    }
  }

  async function handleRegenerate() {
    setRegenerating(true)
    await regenerateTranscription(workspaceId, transcriptId)
    await fetchTranscription()
    setRegenerating(false)
  }

  async function handleSave() {
    setSaving(true)
    await updateTranscriptText(workspaceId, transcriptId, editedText)
    await fetchTranscription()
    setIsEditing(false)
    setSaving(false)
  }

  function handleCopy() {
    if (transcription?.transcript?.text) {
      navigator.clipboard.writeText(transcription.transcript.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  function handleSegmentClick(startTime: number) {
    if (mediaRef.current) {
      mediaRef.current.currentTime = startTime
      mediaRef.current.play()
      setIsPlaying(true)
    }
  }

  function togglePlayPause() {
    if (mediaRef.current) {
      if (isPlaying) {
        mediaRef.current.pause()
      } else {
        mediaRef.current.play()
      }
      setIsPlaying(!isPlaying)
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-stone-200 rounded w-1/3"></div>
          <div className="h-64 bg-stone-200 rounded"></div>
        </div>
      </div>
    )
  }

  if (!transcription) {
    return (
      <div className="max-w-4xl mx-auto text-center py-12">
        <p className="text-stone-500">Transcription not found</p>
        <Link href={`/workspace/${workspaceId}/projects`}>
          <Button variant="secondary" className="mt-4">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Files
          </Button>
        </Link>
      </div>
    )
  }

  const isProcessing = transcription.status === 'pending' || transcription.status === 'processing'
  const isFailed = transcription.status === 'failed'
  const isCompleted = transcription.status === 'completed'
  const isVideo = transcription.media_file?.mime_type?.startsWith('video/')

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <Link
          href={`/workspace/${workspaceId}/projects`}
          className="inline-flex items-center text-sm text-stone-500 hover:text-stone-900 mb-4"
        >
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to Files
        </Link>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold text-stone-900 truncate">
              {transcription.media_file?.file_name}
            </h1>
            <div className="flex items-center gap-4 mt-2 text-sm text-stone-500">
              {transcription.language && (
                <span className="flex items-center gap-1">
                  <Languages className="w-4 h-4" />
                  {transcription.language.toUpperCase()}
                </span>
              )}
              {transcription.metadata?.duration && (
                <span className="flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  {formatDuration(transcription.metadata.duration)}
                </span>
              )}
              {transcription.metadata?.word_count && (
                <span className="flex items-center gap-1">
                  <FileText className="w-4 h-4" />
                  {transcription.metadata.word_count.toLocaleString()} words
                </span>
              )}
            </div>
          </div>

          {isCompleted && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopy}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 mr-1" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 mr-1" />
                    Copy
                  </>
                )}
              </Button>

              {/* Download Dropdown */}
              <div className="relative" ref={downloadMenuRef}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowDownloadMenu(!showDownloadMenu)}
                >
                  <Download className="w-4 h-4 mr-1" />
                  Download
                  <ChevronDown className="w-4 h-4 ml-1" />
                </Button>

                {showDownloadMenu && (
                  <div className="absolute right-0 mt-2 w-64 bg-white rounded-lg shadow-lg border border-stone-200 py-1 z-20">
                    <div className="px-3 py-2 border-b border-stone-100">
                      <p className="text-xs font-medium text-stone-500 uppercase tracking-wide">
                        Download Format
                      </p>
                    </div>
                    {DOWNLOAD_FORMATS.map((format) => {
                      const hasSegments = transcription?.transcript?.segments?.length ?? 0 > 0
                      const isDisabled = format.requiresSegments && !hasSegments

                      return (
                        <a
                          key={format.id}
                          href={isDisabled ? undefined : `/api/transcript/${transcriptId}/download?format=${format.id}`}
                          className={`block px-3 py-2 transition-colors ${
                            isDisabled
                              ? 'text-stone-400 cursor-not-allowed'
                              : 'text-stone-700 hover:bg-stone-50'
                          }`}
                          onClick={(e) => {
                            if (isDisabled) {
                              e.preventDefault()
                            } else {
                              setShowDownloadMenu(false)
                            }
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">{format.label}</span>
                            {isDisabled && (
                              <span className="text-xs text-stone-400">No segments</span>
                            )}
                          </div>
                          <p className="text-xs text-stone-500 mt-0.5">
                            {format.description}
                          </p>
                        </a>
                      )
                    })}
                  </div>
                )}
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={handleRegenerate}
                isLoading={regenerating}
              >
                <RefreshCw className="w-4 h-4 mr-1" />
                Regenerate
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Media Player */}
        {mediaUrl && (
          <div className="lg:col-span-1">
            <Card className="sticky top-6">
              <CardContent className="p-4">
                {isVideo ? (
                  <video
                    ref={mediaRef as React.RefObject<HTMLVideoElement>}
                    src={mediaUrl}
                    className="w-full rounded-lg"
                    controls
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => setCurrentTime((e.target as HTMLVideoElement).currentTime)}
                  />
                ) : (
                  <div className="space-y-4">
                    <audio
                      ref={mediaRef as React.RefObject<HTMLAudioElement>}
                      src={mediaUrl}
                      className="w-full"
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onTimeUpdate={(e) => setCurrentTime((e.target as HTMLAudioElement).currentTime)}
                    />
                    <div className="flex items-center justify-center">
                      <Button onClick={togglePlayPause} variant="secondary">
                        {isPlaying ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5" />
                        )}
                      </Button>
                    </div>
                    <p className="text-center text-sm text-stone-500">
                      {formatDuration(currentTime)} / {formatDuration(transcription.metadata?.duration || 0)}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Transcript Content */}
        <div className={mediaUrl ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Transcript</CardTitle>
              {isCompleted && !isEditing && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                >
                  <Edit3 className="w-4 h-4 mr-1" />
                  Edit
                </Button>
              )}
              {isEditing && (
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setIsEditing(false)
                      setEditedText(transcription.transcript?.text || '')
                    }}
                  >
                    <X className="w-4 h-4 mr-1" />
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSave}
                    isLoading={saving}
                  >
                    <Save className="w-4 h-4 mr-1" />
                    Save
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {isProcessing && (
                <div className="text-center py-12">
                  <Loader2 className="w-12 h-12 text-stone-400 mx-auto mb-4 animate-spin" />
                  <p className="text-stone-500">Transcribing your file...</p>
                  <p className="text-sm text-stone-400 mt-1">This may take a few minutes</p>
                </div>
              )}

              {isFailed && (
                <div className="text-center py-12">
                  <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                    <X className="w-6 h-6 text-red-600" />
                  </div>
                  <p className="text-stone-700 font-medium">Transcription Failed</p>
                  <p className="text-sm text-stone-500 mt-1">
                    {transcription.metadata?.error || 'An error occurred during transcription'}
                  </p>
                  <Button
                    variant="secondary"
                    className="mt-4"
                    onClick={handleRegenerate}
                    isLoading={regenerating}
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Try Again
                  </Button>
                </div>
              )}

              {isCompleted && (
                <>
                  {isEditing ? (
                    <textarea
                      value={editedText}
                      onChange={(e) => setEditedText(e.target.value)}
                      className="w-full h-96 p-4 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-stone-200 font-mono text-sm"
                    />
                  ) : transcription.transcript?.segments?.length ? (
                    <div className="space-y-3 max-h-[600px] overflow-y-auto">
                      {transcription.transcript.segments.map((segment) => (
                        <div
                          key={segment.id}
                          className={`p-3 rounded-lg transition-colors cursor-pointer hover:bg-stone-50 ${
                            currentTime >= segment.start && currentTime < segment.end
                              ? 'bg-stone-100 border-l-4 border-stone-800'
                              : ''
                          }`}
                          onClick={() => handleSegmentClick(segment.start)}
                        >
                          <span className="text-xs text-stone-400 font-mono mr-3">
                            [{formatDuration(segment.start)}]
                          </span>
                          <span className="text-stone-700">{segment.text}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="prose prose-stone max-w-none">
                      <p className="whitespace-pre-wrap text-stone-700 leading-relaxed">
                        {transcription.transcript?.text}
                      </p>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
