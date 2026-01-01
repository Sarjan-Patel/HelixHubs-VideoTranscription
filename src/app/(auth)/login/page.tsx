'use client'

import { useState } from 'react'
import { KeyRound, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { loginWithCode } from './actions'

export default function LoginPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsLoading(true)
    setError(null)

    const formData = new FormData()
    formData.set('code', code)

    const result = await loginWithCode(formData)

    if (result?.error) {
      setError(result.error)
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6">
      {/* Background decoration */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-stone-200/50 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-stone-200/50 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative z-10">
        {/* Logo/Brand */}
        <div className="text-center mb-8">
          <h1 className="font-display text-4xl font-semibold text-stone-900 tracking-tight">
            HelixHubs
          </h1>
          <p className="text-stone-500 mt-2">
            Video & Audio Transcription Platform
          </p>
        </div>

        {/* Login Card */}
        <Card variant="glass" className="p-8">
          <CardContent className="p-0">
            <div className="text-center mb-6">
              <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-4">
                <KeyRound className="w-8 h-8 text-stone-600" />
              </div>
              <h2 className="text-2xl font-semibold text-stone-900">
                Enter Access Code
              </h2>
              <p className="text-stone-500 mt-1">
                Enter your code to access the platform
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                type="text"
                name="code"
                label="Access Code"
                placeholder="XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                autoComplete="off"
                autoFocus
                error={error || undefined}
                className="text-center text-xl tracking-widest font-mono"
              />

              <Button
                type="submit"
                className="w-full"
                size="lg"
                isLoading={isLoading}
              >
                <KeyRound className="w-5 h-5 mr-2" />
                Access Platform
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
            </form>

            <div className="mt-6 text-center">
              <p className="text-sm text-stone-500">
                Don&apos;t have a code?{' '}
                <a
                  href="mailto:support@helixhubs.com"
                  className="text-stone-900 font-medium hover:underline"
                >
                  Contact us
                </a>
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Footer */}
        <p className="text-center text-xs text-stone-400 mt-8">
          By continuing, you agree to our Terms of Service and Privacy Policy
        </p>
      </div>
    </div>
  )
}
