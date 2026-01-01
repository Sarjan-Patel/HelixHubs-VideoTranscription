'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { createWorkspace } from './actions'

export default function CreateWorkspacePage() {
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')

  // Generate slug from name
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    console.log('[CreateWorkspace] Form submitted')
    console.log('[CreateWorkspace] Input values:', { name, slug })

    setIsLoading(true)
    setError(null)

    const formData = new FormData()
    formData.append('name', name)
    formData.append('slug', slug)

    console.log('[CreateWorkspace] Calling createWorkspace action...')

    try {
      const result = await createWorkspace(formData)
      console.log('[CreateWorkspace] Result:', result)

      if (result?.error) {
        console.error('[CreateWorkspace] Error from server:', result.error)
        setError(result.error)
        setIsLoading(false)
      } else if (result?.workspaceId) {
        console.log('[CreateWorkspace] Success! Redirecting to:', `/workspace/${result.workspaceId}`)
        router.push(`/workspace/${result.workspaceId}`)
      } else {
        console.error('[CreateWorkspace] Unexpected result:', result)
        setError('Unexpected response from server')
        setIsLoading(false)
      }
    } catch (err) {
      console.error('[CreateWorkspace] Exception caught:', err)
      setError('An unexpected error occurred')
      setIsLoading(false)
    }
  }

  return (
    <div className="max-w-xl mx-auto py-8">
      <Link
        href="/dashboard"
        className="inline-flex items-center text-sm text-stone-500 hover:text-stone-900 mb-6"
      >
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to Dashboard
      </Link>

      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-stone-900">
          Create a Workspace
        </h1>
        <p className="text-stone-500 mt-1">
          Workspaces help you organize projects and collaborate with your team.
        </p>
      </div>

      <Card className="p-8">
        <CardContent className="p-0">
          <form onSubmit={handleSubmit} className="space-y-6">
            <Input
              label="Workspace Name"
              placeholder="My Production Team"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
              error={error || undefined}
            />

            <div>
              <label className="block text-sm font-medium text-stone-700 mb-2">
                Workspace URL
              </label>
              <div className="flex items-center">
                <span className="text-stone-400 text-sm mr-2">helixhubs.com/</span>
                <div className="flex-1 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl text-stone-600">
                  {slug || 'workspace-slug'}
                </div>
              </div>
              <p className="mt-1 text-xs text-stone-400">
                This will be your workspace&apos;s unique identifier.
              </p>
            </div>

            <div className="pt-4">
              <Button
                type="submit"
                className="w-full"
                size="lg"
                isLoading={isLoading}
                disabled={!name.trim()}
              >
                Create Workspace
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <p className="text-center text-sm text-stone-400 mt-6">
        You can invite team members after creating your workspace.
      </p>
    </div>
  )
}
