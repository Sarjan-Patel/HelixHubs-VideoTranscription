-- Create storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'workspace-media',
  'workspace-media',
  false,
  5368709120, -- 5GB limit
  ARRAY[
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-msvideo',
    'video/x-matroska',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'audio/aiff',
    'audio/x-aiff',
    'audio/mp4',
    'audio/x-m4a',
    'audio/flac',
    'audio/ogg'
  ]
) ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  5242880, -- 5MB limit
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp'
  ]
) ON CONFLICT (id) DO NOTHING;

-- ============================================
-- AVATAR STORAGE POLICIES
-- ============================================

-- Avatar images are publicly accessible
CREATE POLICY "Avatar images are publicly accessible"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

-- Users can upload their own avatar
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Users can update their own avatar
CREATE POLICY "Users can update their own avatar"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Users can delete their own avatar
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================
-- WORKSPACE MEDIA STORAGE POLICIES
-- ============================================

-- Workspace members can view media files
CREATE POLICY "Workspace members can view media files"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'workspace-media'
    AND public.is_workspace_member((storage.foldername(name))[1]::uuid)
  );

-- Workspace members (not viewers) can upload media files
CREATE POLICY "Workspace members can upload media files"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'workspace-media'
    AND public.get_workspace_role((storage.foldername(name))[1]::uuid) IN ('owner', 'admin', 'editor')
  );

-- Workspace members can update their own uploads
CREATE POLICY "Workspace members can update media files"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'workspace-media'
    AND (
      owner_id = auth.uid()
      OR public.get_workspace_role((storage.foldername(name))[1]::uuid) IN ('owner', 'admin')
    )
  );

-- Editors can delete their own, admins can delete any
CREATE POLICY "Workspace members can delete media files"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'workspace-media'
    AND (
      (owner_id = auth.uid() AND public.get_workspace_role((storage.foldername(name))[1]::uuid) = 'editor')
      OR public.get_workspace_role((storage.foldername(name))[1]::uuid) IN ('owner', 'admin')
    )
  );
