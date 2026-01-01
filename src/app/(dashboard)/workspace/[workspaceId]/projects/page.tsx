'use client'

import { useState, useEffect, useMemo, useCallback, memo } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ResumableUploader } from '@/components/upload/resumable-uploader'
import { useTranscriptionProgress } from '@/hooks/use-transcription-progress'
import {
  ArrowLeft,
  FolderPlus,
  FileVideo,
  FileAudio,
  Clock,
  MoreVertical,
  Trash2,
  Play,
  Loader2,
  Check,
  AlertCircle,
  X,
} from 'lucide-react'
import { createProject, saveFileMetadata, deleteFile, startTranscription } from './actions'

interface MediaFile {
  id: string
  file_name: string
  file_path: string
  file_size: number
  mime_type: string
  status: string
  created_at: string
  project_id: string | null
  transcriptions: Array<{
    id: string
    status: string
  }>
}

interface Project {
  id: string
  name: string
  description: string | null
  created_at: string
  media_files: MediaFile[]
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

// Component to show transcription progress with polling
function TranscriptionProgressBadge({
  transcriptionId,
  onComplete,
}: {
  transcriptionId: string
  onComplete?: () => void
}) {
  const { status, progress } = useTranscriptionProgress({
    transcriptionId,
    pollInterval: 1000, // Poll every second for smoother progress
    onComplete,
  })

  if (status === 'completed') {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 flex items-center gap-1">
        <Check className="w-3 h-3" />
        Transcribed
      </span>
    )
  }

  if (status === 'failed') {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
        <AlertCircle className="w-3 h-3" />
        Failed
      </span>
    )
  }

  // Show progress bar for pending/processing
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-1.5 bg-stone-200 rounded-full overflow-hidden">
        <div
          className="h-full bg-yellow-500 transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      <span className="text-xs text-yellow-700 font-medium whitespace-nowrap">
        {progress}%
      </span>
    </div>
  )
}

function FileStatusBadge({
  status,
  hasTranscription,
  transcriptionId,
  onTranscriptionComplete,
}: {
  status: string
  hasTranscription: boolean
  transcriptionId?: string
  onTranscriptionComplete?: () => void
}) {
  if (hasTranscription) {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 flex items-center gap-1">
        <Check className="w-3 h-3" />
        Transcribed
      </span>
    )
  }

  // Show progress for processing transcriptions
  if (status === 'processing' && transcriptionId) {
    return (
      <TranscriptionProgressBadge
        transcriptionId={transcriptionId}
        onComplete={onTranscriptionComplete}
      />
    )
  }

  switch (status) {
    case 'processing':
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
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
          Ready
        </span>
      )
  }
}

// Extracted FileRow component to prevent re-creation on parent re-render
interface FileRowProps {
  file: MediaFile
  workspaceId: string
  actionLoading: string | null
  openDropdown: string | null
  setOpenDropdown: (id: string | null) => void
  onStartTranscription: (fileId: string) => void
  onDeleteFile: (fileId: string) => void
  onTranscriptionComplete: () => void
}

const FileRow = memo(function FileRow({
  file,
  workspaceId,
  actionLoading,
  openDropdown,
  setOpenDropdown,
  onStartTranscription,
  onDeleteFile,
  onTranscriptionComplete,
}: FileRowProps) {
  const hasCompletedTranscription = file.transcriptions?.some(t => t.status === 'completed')
  const hasPendingTranscription = file.transcriptions?.some(t => ['pending', 'processing'].includes(t.status))
  const latestTranscription = file.transcriptions?.[0]
  const processingTranscription = file.transcriptions?.find(t => ['pending', 'processing'].includes(t.status))

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg hover:bg-stone-50 transition-colors group">
      <div className="w-10 h-10 rounded-lg bg-stone-100 flex items-center justify-center">
        {getFileIcon(file.mime_type)}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-stone-900 truncate">
          {file.file_name}
        </p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-stone-400">
            {formatFileSize(file.file_size)}
          </span>
          <FileStatusBadge
            status={file.status}
            hasTranscription={hasCompletedTranscription}
            transcriptionId={processingTranscription?.id}
            onTranscriptionComplete={onTranscriptionComplete}
          />
        </div>
      </div>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {hasCompletedTranscription && latestTranscription && (
          <Link href={`/workspace/${workspaceId}/transcripts/${latestTranscription.id}`}>
            <Button variant="ghost" size="sm">
              View Transcript
            </Button>
          </Link>
        )}

        {!hasPendingTranscription && !hasCompletedTranscription && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onStartTranscription(file.id)}
            disabled={actionLoading === file.id}
          >
            {actionLoading === file.id ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Play className="w-4 h-4 mr-1" />
                Transcribe
              </>
            )}
          </Button>
        )}

        <div className="relative">
          <button
            onClick={() => setOpenDropdown(openDropdown === file.id ? null : file.id)}
            className="p-1.5 rounded-lg hover:bg-stone-200 transition-colors"
          >
            <MoreVertical className="w-4 h-4 text-stone-400" />
          </button>

          {openDropdown === file.id && (
            <div className="absolute right-0 mt-1 w-40 bg-white rounded-lg shadow-lg border border-stone-200 py-1 z-10">
              <button
                onClick={() => onDeleteFile(file.id)}
                className="w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                disabled={actionLoading === file.id}
              >
                <Trash2 className="w-4 h-4" />
                Delete File
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-stone-400 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        {new Date(file.created_at).toLocaleDateString()}
      </div>
    </div>
  )
})

export default function ProjectsPage() {
  const params = useParams()
  const workspaceId = params.workspaceId as string

  const [projects, setProjects] = useState<Project[]>([])
  const [unsortedFiles, setUnsortedFiles] = useState<MediaFile[]>([])
  const [loading, setLoading] = useState(true)
  const [showNewProject, setShowNewProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [creating, setCreating] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)

  // Memoize supabase client to prevent re-renders
  const supabase = useMemo(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  ), [])

  // Memoize fetchData to prevent re-renders
  const fetchData = useCallback(async () => {
    setLoading(true)

    // Fetch projects with their files
    const { data: projectsData } = await supabase
      .from('projects')
      .select(`
        id,
        name,
        description,
        created_at,
        media_files (
          id,
          file_name,
          file_path,
          file_size,
          mime_type,
          status,
          created_at,
          project_id,
          transcriptions (
            id,
            status
          )
        )
      `)
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })

    if (projectsData) {
      setProjects(projectsData as Project[])
    }

    // Fetch unsorted files (no project)
    const { data: filesData } = await supabase
      .from('media_files')
      .select(`
        id,
        file_name,
        file_path,
        file_size,
        mime_type,
        status,
        created_at,
        project_id,
        transcriptions (
          id,
          status
        )
      `)
      .eq('workspace_id', workspaceId)
      .is('project_id', null)
      .order('created_at', { ascending: false })

    if (filesData) {
      setUnsortedFiles(filesData as MediaFile[])
    }

    setLoading(false)
  }, [supabase, workspaceId])

  // Fetch data when workspaceId changes
  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleCreateProject = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newProjectName.trim()) return

    setCreating(true)
    const result = await createProject(workspaceId, newProjectName.trim())
    if (result.success) {
      setNewProjectName('')
      setShowNewProject(false)
      fetchData()
    }
    setCreating(false)
  }, [workspaceId, newProjectName, fetchData])

  const handleFileUploaded = useCallback(async (storagePath: string, file: File) => {
    await saveFileMetadata(
      workspaceId,
      null, // No project
      file.name,
      storagePath,
      file.size,
      file.type
    )
    fetchData()
  }, [workspaceId, fetchData])

  const handleDeleteFile = useCallback(async (fileId: string) => {
    if (!confirm('Are you sure you want to delete this file?')) return

    setActionLoading(fileId)
    await deleteFile(workspaceId, fileId)
    fetchData()
    setActionLoading(null)
    setOpenDropdown(null)
  }, [workspaceId, fetchData])

  const handleStartTranscription = useCallback(async (fileId: string) => {
    setActionLoading(fileId)
    await startTranscription(workspaceId, fileId)
    fetchData()
    setActionLoading(null)
    setOpenDropdown(null)
  }, [workspaceId, fetchData])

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
          Files & Projects
        </h1>
        <p className="text-stone-500 mt-1">
          Upload media files and organize them into projects
        </p>
      </div>

      <div className="space-y-6">
        {/* Upload Section */}
        <Card>
          <CardHeader>
            <CardTitle>Upload Files</CardTitle>
          </CardHeader>
          <CardContent>
            <ResumableUploader
              workspaceId={workspaceId}
              onFileUploaded={handleFileUploaded}
              onDirectTranscription={fetchData}
            />
          </CardContent>
        </Card>

        {/* Unsorted Files */}
        {unsortedFiles.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Unsorted Files ({unsortedFiles.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {unsortedFiles.map((file) => (
                  <FileRow
                    key={file.id}
                    file={file}
                    workspaceId={workspaceId}
                    actionLoading={actionLoading}
                    openDropdown={openDropdown}
                    setOpenDropdown={setOpenDropdown}
                    onStartTranscription={handleStartTranscription}
                    onDeleteFile={handleDeleteFile}
                    onTranscriptionComplete={fetchData}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Projects Section */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Projects ({projects.length})</CardTitle>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowNewProject(true)}
            >
              <FolderPlus className="w-4 h-4 mr-2" />
              New Project
            </Button>
          </CardHeader>
          <CardContent>
            {/* New Project Form */}
            {showNewProject && (
              <form onSubmit={handleCreateProject} className="mb-4 p-4 bg-stone-50 rounded-lg">
                <div className="flex gap-2">
                  <Input
                    placeholder="Project name"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    autoFocus
                  />
                  <Button type="submit" isLoading={creating}>
                    Create
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setShowNewProject(false)
                      setNewProjectName('')
                    }}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              </form>
            )}

            {/* Project List */}
            {projects.length > 0 ? (
              <div className="space-y-4">
                {projects.map((project) => (
                  <div key={project.id} className="border border-stone-200 rounded-lg">
                    <div className="p-4 border-b border-stone-100">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="font-medium text-stone-900">{project.name}</h4>
                          {project.description && (
                            <p className="text-sm text-stone-500">{project.description}</p>
                          )}
                        </div>
                        <span className="text-sm text-stone-400">
                          {project.media_files?.length || 0} files
                        </span>
                      </div>
                    </div>
                    {project.media_files && project.media_files.length > 0 && (
                      <div className="p-2">
                        {project.media_files.map((file) => (
                          <FileRow
                            key={file.id}
                            file={file}
                            workspaceId={workspaceId}
                            actionLoading={actionLoading}
                            openDropdown={openDropdown}
                            setOpenDropdown={setOpenDropdown}
                            onStartTranscription={handleStartTranscription}
                            onDeleteFile={handleDeleteFile}
                            onTranscriptionComplete={fetchData}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              !showNewProject && (
                <div className="text-center py-8">
                  <FolderPlus className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                  <p className="text-stone-500 mb-4">No projects yet</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowNewProject(true)}
                  >
                    <FolderPlus className="w-4 h-4 mr-2" />
                    Create Your First Project
                  </Button>
                </div>
              )
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
