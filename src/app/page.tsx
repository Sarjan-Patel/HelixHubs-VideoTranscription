import Link from 'next/link'
import { ArrowRight, FileVideo, Users, Download, Zap, Shield, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

const features = [
  {
    icon: FileVideo,
    title: 'Hollywood-Standard Formats',
    description: 'Support for ProRes, MP4, MOV, WAV, AIFF and more professional formats.',
  },
  {
    icon: Zap,
    title: 'AI-Powered Accuracy',
    description: 'Powered by OpenAI Whisper with industry-leading 7.4% word error rate.',
  },
  {
    icon: Users,
    title: 'Team Workspaces',
    description: 'Collaborate with your team. Invite members with role-based access control.',
  },
  {
    icon: Download,
    title: 'Export Anywhere',
    description: 'Download transcripts in TXT, SRT, VTT, or JSON format.',
  },
  {
    icon: Shield,
    title: 'Secure & Private',
    description: 'Your files are encrypted and isolated in your workspace.',
  },
  {
    icon: Globe,
    title: '99+ Languages',
    description: 'Transcribe content in virtually any language with automatic detection.',
  },
]

export default function HomePage() {
  return (
    <div className="min-h-screen bg-stone-50">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 glass border-b border-stone-200/50">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="font-display text-2xl font-semibold text-stone-900">
            HelixHubs
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/login">
              <Button variant="ghost">Sign In</Button>
            </Link>
            <Link href="/signup">
              <Button>Get Started</Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-32 pb-24 px-6">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-block px-4 py-2 bg-stone-100 rounded-full text-sm text-stone-600 mb-6">
            Professional Transcription Platform
          </div>

          <h1 className="font-display text-5xl md:text-7xl font-semibold text-stone-900 tracking-tight leading-[1.1] mb-6">
            Transform your
            <br />
            <span className="text-stone-500">media into text</span>
          </h1>

          <p className="text-xl text-stone-500 max-w-2xl mx-auto mb-10">
            AI-powered transcription for video and audio files. Built for production teams,
            content creators, and media professionals who demand accuracy.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/signup">
              <Button size="lg" className="min-w-[200px]">
                Start Transcribing
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
            </Link>
            <Link href="/login">
              <Button variant="secondary" size="lg" className="min-w-[200px]">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="py-16 px-6 bg-white border-y border-stone-200">
        <div className="max-w-4xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <div className="font-display text-4xl font-semibold text-stone-900">99+</div>
              <div className="text-stone-500 mt-1">Languages</div>
            </div>
            <div>
              <div className="font-display text-4xl font-semibold text-stone-900">7.4%</div>
              <div className="text-stone-500 mt-1">Error Rate</div>
            </div>
            <div>
              <div className="font-display text-4xl font-semibold text-stone-900">5GB</div>
              <div className="text-stone-500 mt-1">Max File Size</div>
            </div>
            <div>
              <div className="font-display text-4xl font-semibold text-stone-900">100%</div>
              <div className="text-stone-500 mt-1">Free</div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display text-4xl font-semibold text-stone-900 mb-4">
              Everything you need
            </h2>
            <p className="text-lg text-stone-500 max-w-2xl mx-auto">
              Professional transcription tools designed for serious work.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature) => (
              <Card key={feature.title} variant="hover" className="p-6">
                <CardContent className="p-0">
                  <div className="w-12 h-12 bg-stone-100 rounded-xl flex items-center justify-center mb-4">
                    <feature.icon className="w-6 h-6 text-stone-600" />
                  </div>
                  <h3 className="text-lg font-semibold text-stone-900 mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-stone-500">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-6 bg-stone-900">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="font-display text-4xl md:text-5xl font-semibold text-white mb-6">
            Ready to get started?
          </h2>
          <p className="text-xl text-stone-400 mb-10 max-w-2xl mx-auto">
            Join teams who trust HelixHubs for their transcription needs.
            No credit card required.
          </p>
          <Link href="/signup">
            <Button size="lg" className="bg-white text-stone-900 hover:bg-stone-100">
              Create Free Account
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 bg-stone-50 border-t border-stone-200">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="font-display text-xl font-semibold text-stone-900">
            HelixHubs
          </div>
          <div className="text-sm text-stone-500">
            &copy; {new Date().getFullYear()} HelixHubs. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  )
}
