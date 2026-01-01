import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'HelixHubs - Video & Audio Transcription Platform',
  description: 'Professional-grade AI-powered transcription for video and audio files. Support for Hollywood-standard formats, collaborative workspaces, and instant downloads.',
  keywords: ['transcription', 'video transcription', 'audio transcription', 'AI transcription', 'whisper', 'subtitles'],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  )
}
