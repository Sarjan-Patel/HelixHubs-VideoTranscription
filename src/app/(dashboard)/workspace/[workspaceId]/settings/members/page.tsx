'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Users,
  KeyRound,
  UserPlus,
  Crown,
  Shield,
  Edit3,
  Eye,
  MoreVertical,
  Trash2,
  Clock,
  X,
  Check,
  ArrowLeft,
  Copy,
} from 'lucide-react'
import Link from 'next/link'
import { createAccessCode, deactivateAccessCode, updateMemberRole, removeMember } from './actions'

type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer'

interface Member {
  user_id: string
  role: WorkspaceRole
  joined_at: string
  profile: {
    id: string
    full_name: string | null
    username: string | null
    avatar_url: string | null
  } | null
}

interface AccessCode {
  id: string
  code: string
  name: string | null
  role: 'admin' | 'editor' | 'viewer'
  is_active: boolean
  user_id: string | null
  last_used_at: string | null
  created_at: string
}

interface Workspace {
  id: string
  name: string
}

const roleIcons = {
  owner: Crown,
  admin: Shield,
  editor: Edit3,
  viewer: Eye,
}

const roleColors = {
  owner: 'text-amber-600 bg-amber-50',
  admin: 'text-purple-600 bg-purple-50',
  editor: 'text-blue-600 bg-blue-50',
  viewer: 'text-stone-600 bg-stone-100',
}

export default function MembersPage() {
  const params = useParams()
  const router = useRouter()
  const workspaceId = params.workspaceId as string

  const [members, setMembers] = useState<Member[]>([])
  const [accessCodes, setAccessCodes] = useState<AccessCode[]>([])
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [currentUserRole, setCurrentUserRole] = useState<WorkspaceRole | null>(null)
  const [loading, setLoading] = useState(true)

  // Create code form state
  const [showCreateCode, setShowCreateCode] = useState(false)
  const [codeName, setCodeName] = useState('')
  const [codeRole, setCodeRole] = useState<'admin' | 'editor' | 'viewer'>('editor')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createdCode, setCreatedCode] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // Action states
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  useEffect(() => {
    fetchData()
  }, [workspaceId])

  async function fetchData() {
    setLoading(true)

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }

    // Fetch workspace
    const { data: workspaceData } = await supabase
      .from('workspaces')
      .select('id, name')
      .eq('id', workspaceId)
      .single()

    if (workspaceData) {
      setWorkspace(workspaceData)
    }

    // Fetch members with profiles
    const { data: membersData } = await supabase
      .from('workspace_members')
      .select(`
        user_id,
        role,
        joined_at,
        profile:profiles(id, full_name, username, avatar_url)
      `)
      .eq('workspace_id', workspaceId)
      .order('role')

    if (membersData) {
      const typedMembers = membersData.map((m) => ({
        user_id: m.user_id,
        role: m.role as WorkspaceRole,
        joined_at: m.joined_at,
        profile: Array.isArray(m.profile) ? m.profile[0] : m.profile,
      }))
      setMembers(typedMembers)

      // Find current user's role
      const currentMember = typedMembers.find(m => m.user_id === user.id)
      setCurrentUserRole(currentMember?.role || null)
    }

    // Fetch access codes for this workspace
    const { data: codesData } = await supabase
      .from('access_codes')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('is_active', true)
      .order('created_at', { ascending: false })

    if (codesData) {
      setAccessCodes(codesData)
    }

    setLoading(false)
  }

  const canManageMembers = currentUserRole === 'owner' || currentUserRole === 'admin'

  async function handleCreateCode(e: React.FormEvent) {
    e.preventDefault()
    setCreateError('')
    setCreatedCode(null)
    setCreating(true)

    const result = await createAccessCode(workspaceId, codeName, codeRole)

    if (result.success && result.code) {
      setCreatedCode(result.code)
      setCodeName('')
      fetchData()
    } else {
      setCreateError(result.error || 'Failed to create code')
    }

    setCreating(false)
  }

  async function handleCopyCode(code: string) {
    await navigator.clipboard.writeText(code)
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 2000)
  }

  async function handleDeactivateCode(codeId: string) {
    setActionLoading(codeId)
    await deactivateAccessCode(workspaceId, codeId)
    fetchData()
    setActionLoading(null)
    setOpenDropdown(null)
  }

  async function handleUpdateRole(memberId: string, newRole: 'admin' | 'editor' | 'viewer') {
    setActionLoading(memberId)
    await updateMemberRole(workspaceId, memberId, newRole)
    fetchData()
    setActionLoading(null)
    setOpenDropdown(null)
  }

  async function handleRemoveMember(memberId: string) {
    if (!confirm('Are you sure you want to remove this member?')) return

    setActionLoading(memberId)
    await removeMember(workspaceId, memberId)
    fetchData()
    setActionLoading(null)
    setOpenDropdown(null)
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
          Team Members
        </h1>
        <p className="text-stone-500 mt-1">
          Manage access to {workspace?.name}
        </p>
      </div>

      <div className="space-y-6">
        {/* Create Access Code */}
        {canManageMembers && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="w-5 h-5" />
                Create Access Code
              </CardTitle>
              <CardDescription>
                Generate a code to invite someone to this workspace
              </CardDescription>
            </CardHeader>
            <CardContent>
              {createdCode ? (
                <div className="text-center py-4">
                  <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 mb-4">
                    <Check className="w-8 h-8 text-green-600" />
                  </div>
                  <p className="text-stone-700 font-medium mb-2">Access Code Created!</p>
                  <div className="bg-stone-100 rounded-xl p-4 inline-block mb-4">
                    <p className="text-2xl font-mono font-bold text-stone-900 tracking-wider">
                      {createdCode}
                    </p>
                  </div>
                  <div className="flex justify-center gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => handleCopyCode(createdCode)}
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-4 h-4 mr-2" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 mr-2" />
                          Copy Code
                        </>
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setCreatedCode(null)
                        setShowCreateCode(false)
                      }}
                    >
                      Done
                    </Button>
                  </div>
                </div>
              ) : showCreateCode ? (
                <form onSubmit={handleCreateCode} className="space-y-4">
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <Input
                        placeholder="Name (e.g., John Smith)"
                        value={codeName}
                        onChange={(e) => setCodeName(e.target.value)}
                        required
                        error={createError}
                      />
                    </div>
                    <select
                      value={codeRole}
                      onChange={(e) => setCodeRole(e.target.value as 'admin' | 'editor' | 'viewer')}
                      className="px-4 py-3 border border-stone-200 rounded-xl bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-200"
                    >
                      {currentUserRole === 'owner' && (
                        <option value="admin">Admin</option>
                      )}
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" isLoading={creating}>
                      <KeyRound className="w-4 h-4 mr-2" />
                      Generate Code
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setShowCreateCode(false)
                        setCodeName('')
                        setCreateError('')
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <Button onClick={() => setShowCreateCode(true)}>
                  <KeyRound className="w-4 h-4 mr-2" />
                  Create New Code
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Active Access Codes */}
        {accessCodes.length > 0 && canManageMembers && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="w-5 h-5" />
                Active Access Codes ({accessCodes.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {accessCodes.map((code) => {
                  const RoleIcon = roleIcons[code.role]
                  return (
                    <div
                      key={code.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-stone-50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-white border border-stone-200 flex items-center justify-center">
                          <KeyRound className="w-5 h-5 text-stone-500" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-mono font-medium text-stone-900">{code.code}</p>
                            {code.user_id && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                                In Use
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            {code.name && (
                              <span className="text-sm text-stone-600">{code.name}</span>
                            )}
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${roleColors[code.role]}`}>
                              <RoleIcon className="w-3 h-3" />
                              {code.role}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCopyCode(code.code)}
                        >
                          <Copy className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeactivateCode(code.id)}
                          isLoading={actionLoading === code.id}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Members List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-5 h-5" />
              Members ({members.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {members.map((member) => {
                const RoleIcon = roleIcons[member.role]
                const displayName = member.profile?.full_name || member.profile?.username || 'Unknown User'
                const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

                return (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-stone-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {member.profile?.avatar_url ? (
                        <img
                          src={member.profile.avatar_url}
                          alt={displayName}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-stone-200 flex items-center justify-center">
                          <span className="text-sm font-medium text-stone-600">{initials}</span>
                        </div>
                      )}
                      <div>
                        <p className="font-medium text-stone-900">{displayName}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${roleColors[member.role]}`}>
                            <RoleIcon className="w-3 h-3" />
                            {member.role}
                          </span>
                          <span className="text-xs text-stone-400">
                            Joined {new Date(member.joined_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions dropdown */}
                    {canManageMembers && member.role !== 'owner' && (
                      <div className="relative">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setOpenDropdown(openDropdown === member.user_id ? null : member.user_id)}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </Button>

                        {openDropdown === member.user_id && (
                          <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-stone-200 py-1 z-10">
                            <div className="px-3 py-2 text-xs font-medium text-stone-500 border-b border-stone-100">
                              Change Role
                            </div>
                            {currentUserRole === 'owner' && member.role !== 'admin' && (
                              <button
                                onClick={() => handleUpdateRole(member.user_id, 'admin')}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-stone-50 flex items-center gap-2"
                                disabled={actionLoading === member.user_id}
                              >
                                <Shield className="w-4 h-4 text-purple-600" />
                                Make Admin
                              </button>
                            )}
                            {member.role !== 'editor' && (
                              <button
                                onClick={() => handleUpdateRole(member.user_id, 'editor')}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-stone-50 flex items-center gap-2"
                                disabled={actionLoading === member.user_id}
                              >
                                <Edit3 className="w-4 h-4 text-blue-600" />
                                Make Editor
                              </button>
                            )}
                            {member.role !== 'viewer' && (
                              <button
                                onClick={() => handleUpdateRole(member.user_id, 'viewer')}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-stone-50 flex items-center gap-2"
                                disabled={actionLoading === member.user_id}
                              >
                                <Eye className="w-4 h-4 text-stone-600" />
                                Make Viewer
                              </button>
                            )}
                            <div className="border-t border-stone-100 mt-1 pt-1">
                              <button
                                onClick={() => handleRemoveMember(member.user_id)}
                                className="w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                                disabled={actionLoading === member.user_id}
                              >
                                <Trash2 className="w-4 h-4" />
                                Remove Member
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        {/* Role Legend */}
        <Card variant="glass">
          <CardContent className="py-4">
            <h4 className="text-sm font-medium text-stone-700 mb-3">Role Permissions</h4>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${roleColors.owner} mb-1`}>
                  <Crown className="w-3 h-3" />
                  Owner
                </div>
                <p className="text-xs text-stone-500">Full access, delete workspace</p>
              </div>
              <div>
                <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${roleColors.admin} mb-1`}>
                  <Shield className="w-3 h-3" />
                  Admin
                </div>
                <p className="text-xs text-stone-500">Manage members & settings</p>
              </div>
              <div>
                <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${roleColors.editor} mb-1`}>
                  <Edit3 className="w-3 h-3" />
                  Editor
                </div>
                <p className="text-xs text-stone-500">Upload & edit content</p>
              </div>
              <div>
                <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${roleColors.viewer} mb-1`}>
                  <Eye className="w-3 h-3" />
                  Viewer
                </div>
                <p className="text-xs text-stone-500">View only access</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
