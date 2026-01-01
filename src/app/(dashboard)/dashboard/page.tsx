import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Plus, FolderOpen, FileText, Clock } from 'lucide-react'

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Fetch user's workspaces with member count
  const { data: workspacesData } = await supabase
    .from('workspaces')
    .select(`
      *,
      workspace_members!inner (
        role,
        user_id
      )
    `)
    .eq('workspace_members.user_id', user.id)
    .order('created_at', { ascending: false })

  const workspaces = workspacesData as Array<{
    id: string
    name: string
    slug: string
    plan_type: string
    settings: Record<string, unknown>
    created_at: string
    updated_at: string
    workspace_members: Array<{ role: string; user_id: string }>
  }> | null

  // If user has only one workspace, redirect to it
  if (workspaces && workspaces.length === 1) {
    redirect(`/workspace/${workspaces[0].id}`)
  }

  // If no workspaces, show onboarding
  if (!workspaces || workspaces.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="text-center mb-8">
          <h1 className="font-display text-3xl font-semibold text-stone-900 mb-2">
            Welcome to HelixHubs
          </h1>
          <p className="text-stone-500">
            Create your first workspace to get started with transcription.
          </p>
        </div>

        <Card className="p-8">
          <CardContent className="p-0 text-center">
            <div className="w-16 h-16 bg-stone-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <Plus className="w-8 h-8 text-stone-600" />
            </div>
            <h2 className="text-xl font-semibold text-stone-900 mb-2">
              Create a Workspace
            </h2>
            <p className="text-stone-500 mb-6">
              Workspaces help you organize your transcription projects and collaborate with your team.
            </p>
            <Link href="/workspace/create">
              <Button size="lg">
                <Plus className="w-5 h-5 mr-2" />
                Create Workspace
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold text-stone-900">
            Your Workspaces
          </h1>
          <p className="text-stone-500 mt-1">
            Select a workspace to view your projects and transcripts.
          </p>
        </div>
        <Link href="/workspace/create">
          <Button>
            <Plus className="w-5 h-5 mr-2" />
            New Workspace
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {workspaces.map((workspace) => {
          const memberRole = workspace.workspace_members[0]?.role || 'member'

          return (
            <Link key={workspace.id} href={`/workspace/${workspace.id}`}>
              <Card variant="hover" className="p-6 h-full">
                <CardContent className="p-0">
                  <div className="flex items-start justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-stone-100 flex items-center justify-center text-lg font-semibold text-stone-600">
                      {workspace.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs px-2 py-1 bg-stone-100 text-stone-600 rounded-full capitalize">
                      {memberRole}
                    </span>
                  </div>

                  <h3 className="text-lg font-semibold text-stone-900 mb-1">
                    {workspace.name}
                  </h3>
                  <p className="text-sm text-stone-500 mb-4">
                    /{workspace.slug}
                  </p>

                  <div className="flex items-center gap-4 text-sm text-stone-400">
                    <div className="flex items-center gap-1">
                      <FolderOpen className="w-4 h-4" />
                      <span>Projects</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <FileText className="w-4 h-4" />
                      <span>Transcripts</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 mt-4 text-xs text-stone-400">
                    <Clock className="w-3 h-3" />
                    <span>
                      Created {new Date(workspace.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
