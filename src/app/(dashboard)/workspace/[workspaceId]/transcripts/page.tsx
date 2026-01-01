'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  ArrowLeft,
  FileText,
  FileVideo,
  FileAudio,
  Clock,
  Languages,
  Loader2,
  Check,
  AlertCircle,
  Search,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { formatDuration } from '@/lib/transcription/whisper'

interface Transcription {
  id: string
  status: string
  language: string | null
  metadata: {
    duration?: number
    word_count?: number
  }
  created_at: string
  media_file: {
    id: string
    file_name: string
    mime_type: string
  }
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'completed':
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 flex items-center gap-1">
          <Check className="w-3 h-3" />
          Completed
        </span>
      )
    case 'processing':
    case 'pending':
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          Processing
        </span>
      )
    case 'failed':
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          Failed
        </span>
      )
    default:
      return null
  }
}

export default function TranscriptsPage() {
  const params = useParams()
  const workspaceId = params.workspaceId as string

  const [transcriptions, setTranscriptions] = useState<Transcription[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  useEffect(() => {
    fetchTranscriptions()
  }, [workspaceId])

  async function fetchTranscriptions() {
    setLoading(true)

    const { data } = await supabase
      .from('transcriptions')
      .select(`
        id,
        status,
        language,
        metadata,
        created_at,
        media_file:media_files!inner (
          id,
          file_name,
          mime_type,
          workspace_id
        )
      `)
      .eq('media_files.workspace_id', workspaceId)
      .order('created_at', { ascending: false })

    if (data) {
      const typedData = data.map((item) => ({
        ...item,
        media_file: Array.isArray(item.media_file) ? item.media_file[0] : item.media_file,
      })) as Transcription[]
      setTranscriptions(typedData)
    }

    setLoading(false)
  }

  const filteredTranscriptions = transcriptions.filter((t) =>
    t.media_file?.file_name?.toLowerCase().includes(searchQuery.toLowerCase())
  )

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

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <Link
          href={`/workspace/${workspaceId}`}
          className="inline-flex items-center text-sm text-stone-500 hover:text-stone-900 mb-4"
        >
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to workspace
        </Link>
        <h1 className="font-display text-3xl font-semibold text-stone-900">
          Transcripts
        </h1>
        <p className="text-stone-500 mt-1">
          View and manage all your transcriptions
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>All Transcripts ({transcriptions.length})</CardTitle>
            <div className="w-64">
              <Input
                placeholder="Search transcripts..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredTranscriptions.length > 0 ? (
            <div className="space-y-2">
              {filteredTranscriptions.map((transcription) => {
                const isVideo = transcription.media_file?.mime_type?.startsWith('video/')

                return (
                  <Link
                    key={transcription.id}
                    href={`/workspace/${workspaceId}/transcripts/${transcription.id}`}
                    className="flex items-center gap-3 p-3 rounded-lg hover:bg-stone-50 transition-colors group"
                  >
                    <div className="w-10 h-10 rounded-lg bg-stone-100 flex items-center justify-center">
                      {isVideo ? (
                        <FileVideo className="w-5 h-5 text-purple-500" />
                      ) : (
                        <FileAudio className="w-5 h-5 text-blue-500" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-stone-900 truncate">
                        {transcription.media_file?.file_name}
                      </p>
                      <div className="flex items-center gap-3 mt-0.5">
                        <StatusBadge status={transcription.status} />
                        {transcription.language && (
                          <span className="text-xs text-stone-400 flex items-center gap-1">
                            <Languages className="w-3 h-3" />
                            {transcription.language.toUpperCase()}
                          </span>
                        )}
                        {transcription.metadata?.duration && (
                          <span className="text-xs text-stone-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDuration(transcription.metadata.duration)}
                          </span>
                        )}
                        {transcription.metadata?.word_count && (
                          <span className="text-xs text-stone-400">
                            {transcription.metadata.word_count.toLocaleString()} words
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-xs text-stone-400">
                      {new Date(transcription.created_at).toLocaleDateString()}
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="text-center py-12">
              {searchQuery ? (
                <>
                  <Search className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                  <p className="text-stone-500">No transcripts match your search</p>
                </>
              ) : (
                <>
                  <FileText className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                  <p className="text-stone-500 mb-4">No transcripts yet</p>
                  <Link href={`/workspace/${workspaceId}/projects`}>
                    <Button variant="secondary">
                      Upload Files
                    </Button>
                  </Link>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
