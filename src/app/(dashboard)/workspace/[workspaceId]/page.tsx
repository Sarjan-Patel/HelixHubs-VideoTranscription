import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Upload,
  FolderOpen,
  FileText,
  Users,
  Clock,
  ArrowRight,
  Plus
} from 'lucide-react'

interface WorkspacePageProps {
  params: Promise<{ workspaceId: string }>
}

export default async function WorkspacePage({ params }: WorkspacePageProps) {
  const { workspaceId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Fetch workspace with membership check
  const { data: workspaceData, error } = await supabase
    .from('workspaces')
    .select(`
      *,
      workspace_members!inner (
        role,
        user_id
      )
    `)
    .eq('id', workspaceId)
    .eq('workspace_members.user_id', user.id)
    .single()

  if (error || !workspaceData) {
    notFound()
  }

  const workspace = workspaceData as {
    id: string
    name: string
    slug: string
    plan_type: string
    settings: Record<string, unknown>
    created_at: string
    updated_at: string
    workspace_members: { role: string; user_id: string }[]
  }

  const userRole = workspace.workspace_members[0]?.role || 'viewer'
  const canEdit = ['owner', 'admin', 'editor'].includes(userRole)

  // Fetch stats
  const { count: projectCount } = await supabase
    .from('projects')
    .select('*', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)

  const { count: fileCount } = await supabase
    .from('media_files')
    .select('*', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)

  const { count: transcriptCount } = await supabase
    .from('transcriptions')
    .select('*, media_files!inner(workspace_id)', { count: 'exact', head: true })
    .eq('media_files.workspace_id', workspaceId)
    .eq('status', 'completed')

  const { count: memberCount } = await supabase
    .from('workspace_members')
    .select('*', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)

  // Fetch recent transcriptions
  const { data: recentTranscriptsData } = await supabase
    .from('transcriptions')
    .select(`
      *,
      media_files!inner (
        id,
        file_name,
        workspace_id
      )
    `)
    .eq('media_files.workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(5)

  const recentTranscripts = recentTranscriptsData as Array<{
    id: string
    media_file_id: string
    status: string
    transcript_text: string | null
    language: string | null
    duration_seconds: number | null
    word_count: number | null
    confidence_score: number | null
    segments: unknown
    metadata: Record<string, unknown>
    created_at: string
    updated_at: string
    media_files: {
      id: string
      file_name: string
      workspace_id: string
    }
  }> | null

  const stats = [
    { label: 'Projects', value: projectCount || 0, icon: FolderOpen },
    { label: 'Files', value: fileCount || 0, icon: Upload },
    { label: 'Transcripts', value: transcriptCount || 0, icon: FileText },
    { label: 'Members', value: memberCount || 0, icon: Users },
  ]

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold text-stone-900">
            {workspace.name}
          </h1>
          <p className="text-stone-500 mt-1">
            /{workspace.slug} · <span className="capitalize">{userRole}</span>
          </p>
        </div>
        {canEdit && (
          <Link href={`/workspace/${workspaceId}/projects`}>
            <Button>
              <Upload className="w-5 h-5 mr-2" />
              Upload Files
            </Button>
          </Link>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <CardContent className="p-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-stone-100 flex items-center justify-center">
                  <stat.icon className="w-5 h-5 text-stone-600" />
                </div>
                <div>
                  <p className="text-2xl font-semibold text-stone-900">{stat.value}</p>
                  <p className="text-sm text-stone-500">{stat.label}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick Actions */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Link
              href={`/workspace/${workspaceId}/projects`}
              className="flex items-center justify-between p-3 rounded-lg hover:bg-stone-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <FolderOpen className="w-5 h-5 text-stone-400" />
                <span className="text-sm font-medium text-stone-700">View Projects</span>
              </div>
              <ArrowRight className="w-4 h-4 text-stone-400" />
            </Link>
            <Link
              href={`/workspace/${workspaceId}/transcripts`}
              className="flex items-center justify-between p-3 rounded-lg hover:bg-stone-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-stone-400" />
                <span className="text-sm font-medium text-stone-700">All Transcripts</span>
              </div>
              <ArrowRight className="w-4 h-4 text-stone-400" />
            </Link>
            {['owner', 'admin'].includes(userRole) && (
              <Link
                href={`/workspace/${workspaceId}/settings/members`}
                className="flex items-center justify-between p-3 rounded-lg hover:bg-stone-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Users className="w-5 h-5 text-stone-400" />
                  <span className="text-sm font-medium text-stone-700">Manage Members</span>
                </div>
                <ArrowRight className="w-4 h-4 text-stone-400" />
              </Link>
            )}
          </CardContent>
        </Card>

        {/* Recent Transcripts */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Transcripts</CardTitle>
            <Link
              href={`/workspace/${workspaceId}/transcripts`}
              className="text-sm text-stone-500 hover:text-stone-900"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {recentTranscripts && recentTranscripts.length > 0 ? (
              <div className="space-y-3">
                {recentTranscripts.map((transcript) => (
                  <Link
                    key={transcript.id}
                    href={`/workspace/${workspaceId}/transcripts/${transcript.id}`}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-stone-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-stone-100 flex items-center justify-center">
                        <FileText className="w-5 h-5 text-stone-600" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-stone-700 truncate max-w-[200px]">
                          {transcript.media_files?.file_name || 'Untitled'}
                        </p>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            transcript.status === 'completed'
                              ? 'bg-green-100 text-green-700'
                              : transcript.status === 'processing'
                              ? 'bg-yellow-100 text-yellow-700'
                              : transcript.status === 'failed'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-stone-100 text-stone-600'
                          }`}>
                            {transcript.status}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-stone-400">
                      <Clock className="w-3 h-3" />
                      <span>
                        {new Date(transcript.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <FileText className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                <p className="text-stone-500 mb-4">No transcripts yet</p>
                {canEdit && (
                  <Link href={`/workspace/${workspaceId}/projects`}>
                    <Button variant="secondary" size="sm">
                      <Plus className="w-4 h-4 mr-2" />
                      Upload a file
                    </Button>
                  </Link>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
