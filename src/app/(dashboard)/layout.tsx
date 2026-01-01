import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Fetch user's workspaces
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

  const workspaces = (workspacesData || []) as Array<{
    id: string
    name: string
    slug: string
    plan_type: string
    settings: Record<string, unknown>
    created_at: string
    updated_at: string
    workspace_members: Array<{ role: string; user_id: string }>
  }>

  // Fetch user profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  return (
    <div className="min-h-screen bg-stone-50">
      <Sidebar workspaces={workspaces || []} user={user} />
      <div className="lg:pl-64">
        <Header user={user} profile={profile} />
        <main className="p-6 pt-20">
          {children}
        </main>
      </div>
    </div>
  )
}
