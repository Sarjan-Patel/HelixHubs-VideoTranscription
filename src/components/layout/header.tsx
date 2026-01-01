'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import type { Profile } from '@/types/database'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { LogOut, User as UserIcon, Settings, ChevronDown } from 'lucide-react'

interface HeaderProps {
  user: User
  profile: Profile | null
}

export function Header({ user, profile }: HeaderProps) {
  const router = useRouter()
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)

  const handleSignOut = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  const displayName = profile?.full_name || profile?.username || user.email?.split('@')[0] || 'User'
  const initials = displayName.charAt(0).toUpperCase()

  return (
    <header className="fixed top-0 left-0 right-0 h-16 bg-white border-b border-stone-200 z-30 lg:left-64">
      <div className="h-full px-6 flex items-center justify-between">
        {/* Brand Logo */}
        <Link href="/dashboard" className="font-display text-xl font-semibold text-stone-900">
          HelixHubs
        </Link>

        {/* User dropdown */}
        <div className="relative">
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-3 p-2 rounded-lg hover:bg-stone-50 transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-stone-200 flex items-center justify-center text-sm font-semibold text-stone-600">
            {profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt={displayName} className="w-8 h-8 rounded-full" />
            ) : (
              initials
            )}
          </div>
          <span className="hidden sm:block text-sm font-medium text-stone-700">
            {displayName}
          </span>
          <ChevronDown className="w-4 h-4 text-stone-400" />
        </button>

        {isDropdownOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsDropdownOpen(false)}
            />
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-stone-200 z-50 py-2">
              <div className="px-4 py-2 border-b border-stone-100">
                <p className="text-sm font-medium text-stone-900">{displayName}</p>
                <p className="text-xs text-stone-500 truncate">{user.email}</p>
              </div>

              <div className="py-1">
                <Link
                  href="/dashboard/profile"
                  className="flex items-center px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                  onClick={() => setIsDropdownOpen(false)}
                >
                  <UserIcon className="w-4 h-4 mr-3" />
                  Profile
                </Link>
                <Link
                  href="/dashboard/settings"
                  className="flex items-center px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                  onClick={() => setIsDropdownOpen(false)}
                >
                  <Settings className="w-4 h-4 mr-3" />
                  Settings
                </Link>
              </div>

              <div className="border-t border-stone-100 py-1">
                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                >
                  <LogOut className="w-4 h-4 mr-3" />
                  Sign Out
                </button>
              </div>
            </div>
          </>
        )}
        </div>
      </div>
    </header>
  )
}
