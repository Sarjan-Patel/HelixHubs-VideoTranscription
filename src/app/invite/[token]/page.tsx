'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { KeyRound, ArrowRight } from 'lucide-react'

export default function InvitePage() {
  const params = useParams()
  const router = useRouter()
  const token = params.token as string

  useEffect(() => {
    // For code-based auth, we just need to redirect to login
    // The token IS the access code
    if (token) {
      // Store the code temporarily and redirect to login
      sessionStorage.setItem('invite_code', token.toUpperCase())
    }
  }, [token])

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="pt-8 pb-8 text-center">
          <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-4">
            <KeyRound className="w-8 h-8 text-stone-600" />
          </div>
          <h2 className="text-xl font-semibold text-stone-900 mb-2">
            You&apos;ve Been Invited!
          </h2>
          <p className="text-stone-500 mb-6">
            Use your access code to join the platform
          </p>

          <div className="bg-stone-100 rounded-xl p-4 mb-6">
            <p className="text-sm text-stone-500 mb-1">Your Access Code</p>
            <p className="text-2xl font-mono font-bold text-stone-900 tracking-wider">
              {token?.toUpperCase()}
            </p>
          </div>

          <Link href="/login">
            <Button className="w-full">
              Enter Code
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </Link>

          <p className="text-xs text-stone-400 mt-4">
            You can also enter this code directly on the login page
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
