'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  FolderOpen,
  FileText,
  Settings,
  Plus,
  ChevronDown,
  Menu,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'

interface WorkspaceWithMembers {
  id: string
  name: string
  slug: string
  plan_type: string
  settings: Record<string, unknown>
  created_at: string
  updated_at: string
  workspace_members: { role: string; user_id: string }[]
}

interface SidebarProps {
  workspaces: WorkspaceWithMembers[]
  user: User
}

export function Sidebar({ workspaces }: SidebarProps) {
  const pathname = usePathname()
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [isWorkspacesOpen, setIsWorkspacesOpen] = useState(true)

  // Get current workspace from URL
  const currentWorkspaceId = pathname.match(/\/workspace\/([^/]+)/)?.[1]
  const currentWorkspace = workspaces.find(w => w.id === currentWorkspaceId)

  const navigation = currentWorkspaceId ? [
    { name: 'Overview', href: `/workspace/${currentWorkspaceId}`, icon: LayoutDashboard },
    { name: 'Projects', href: `/workspace/${currentWorkspaceId}/projects`, icon: FolderOpen },
    { name: 'Transcripts', href: `/workspace/${currentWorkspaceId}/transcripts`, icon: FileText },
    { name: 'Settings', href: `/workspace/${currentWorkspaceId}/settings`, icon: Settings },
  ] : []

  return (
    <>
      {/* Mobile menu button - positioned to not conflict with fixed header */}
      <button
        type="button"
        className="lg:hidden fixed top-4 left-4 z-50 p-2 rounded-lg bg-white shadow-md border border-stone-200"
        onClick={() => setIsMobileOpen(!isMobileOpen)}
      >
        {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Backdrop */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-stone-200 transform transition-transform duration-200',
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex flex-col h-full">
          {/* Workspaces */}
          <div className="p-4">
            <button
              onClick={() => setIsWorkspacesOpen(!isWorkspacesOpen)}
              className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-50"
            >
              <span>Workspaces</span>
              <ChevronDown className={cn('w-4 h-4 transition-transform', isWorkspacesOpen && 'rotate-180')} />
            </button>

            {isWorkspacesOpen && (
              <div className="mt-2 space-y-1">
                {workspaces.map((workspace) => (
                  <Link
                    key={workspace.id}
                    href={`/workspace/${workspace.id}`}
                    className={cn(
                      'flex items-center px-3 py-2 text-sm rounded-lg transition-colors',
                      currentWorkspaceId === workspace.id
                        ? 'bg-stone-100 text-stone-900 font-medium'
                        : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                    )}
                  >
                    <div className="w-8 h-8 rounded-lg bg-stone-200 flex items-center justify-center mr-3 text-xs font-semibold text-stone-600">
                      {workspace.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate">{workspace.name}</span>
                  </Link>
                ))}

                <Link
                  href="/workspace/create"
                  className="flex items-center px-3 py-2 text-sm text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-50"
                >
                  <div className="w-8 h-8 rounded-lg border-2 border-dashed border-stone-300 flex items-center justify-center mr-3">
                    <Plus className="w-4 h-4" />
                  </div>
                  <span>New Workspace</span>
                </Link>
              </div>
            )}
          </div>

          {/* Navigation */}
          {currentWorkspace && (
            <nav className="flex-1 px-4 space-y-1">
              <div className="px-3 py-2 text-xs font-semibold text-stone-400 uppercase tracking-wider">
                {currentWorkspace.name}
              </div>
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    'flex items-center px-3 py-2 text-sm rounded-lg transition-colors',
                    pathname === item.href
                      ? 'bg-stone-100 text-stone-900 font-medium'
                      : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                  )}
                >
                  <item.icon className="w-5 h-5 mr-3" />
                  {item.name}
                </Link>
              ))}
            </nav>
          )}

          {/* Dashboard link when no workspace selected */}
          {!currentWorkspace && (
            <nav className="flex-1 px-4">
              <Link
                href="/dashboard"
                className={cn(
                  'flex items-center px-3 py-2 text-sm rounded-lg transition-colors',
                  pathname === '/dashboard'
                    ? 'bg-stone-100 text-stone-900 font-medium'
                    : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                )}
              >
                <LayoutDashboard className="w-5 h-5 mr-3" />
                Dashboard
              </Link>
            </nav>
          )}

          {/* Help */}
          <div className="p-4 border-t border-stone-100">
            <Button variant="secondary" className="w-full justify-center" size="sm">
              Need Help?
            </Button>
          </div>
        </div>
      </aside>
    </>
  )
}
