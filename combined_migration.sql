-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- User profiles linked to auth.users
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  username TEXT UNIQUE,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT username_length CHECK (char_length(username) >= 3 OR username IS NULL)
);

-- Workspaces (multi-tenant container)
CREATE TABLE public.workspaces (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  plan_type TEXT NOT NULL DEFAULT 'free' CHECK (plan_type IN ('free', 'pro', 'enterprise')),
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Workspace members (many-to-many relationship)
CREATE TABLE public.workspace_members (
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);

-- Workspace invitations
CREATE TABLE public.workspace_invitations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('admin', 'editor', 'viewer')),
  token TEXT UNIQUE NOT NULL,
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 days'),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Projects within workspaces
CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'archived', 'deleted')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Media files metadata
CREATE TABLE public.media_files (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  mime_type TEXT NOT NULL,
  duration_seconds INTEGER,
  status TEXT DEFAULT 'uploading' CHECK (status IN ('uploading', 'uploaded', 'processing', 'ready', 'failed')),
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcriptions
CREATE TABLE public.transcriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  media_file_id UUID REFERENCES public.media_files(id) ON DELETE CASCADE NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  transcript JSONB,
  language TEXT,
  model TEXT DEFAULT 'whisper-1',
  metadata JSONB DEFAULT '{}',
  version INTEGER DEFAULT 1,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_workspace_members_user ON public.workspace_members(user_id);
CREATE INDEX idx_workspace_members_workspace ON public.workspace_members(workspace_id);
CREATE INDEX idx_workspace_invitations_token ON public.workspace_invitations(token) WHERE accepted_at IS NULL;
CREATE INDEX idx_workspace_invitations_email ON public.workspace_invitations(email) WHERE accepted_at IS NULL;
CREATE INDEX idx_projects_workspace ON public.projects(workspace_id);
CREATE INDEX idx_media_files_workspace ON public.media_files(workspace_id);
CREATE INDEX idx_media_files_project ON public.media_files(project_id);
CREATE INDEX idx_transcriptions_media_file ON public.transcriptions(media_file_id);

-- Function to create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users insert
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Add updated_at triggers
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at_column();

CREATE TRIGGER update_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at_column();

CREATE TRIGGER update_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at_column();

CREATE TRIGGER update_transcriptions_updated_at
  BEFORE UPDATE ON public.transcriptions
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at_column();
-- Enable RLS for all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transcriptions ENABLE ROW LEVEL SECURITY;

-- Helper function to check workspace membership
CREATE OR REPLACE FUNCTION public.is_workspace_member(workspace_uuid UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid
    AND user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to get workspace role
CREATE OR REPLACE FUNCTION public.get_workspace_role(workspace_uuid UUID)
RETURNS TEXT AS $$
BEGIN
  RETURN (
    SELECT role FROM public.workspace_members
    WHERE workspace_id = workspace_uuid
    AND user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- PROFILES POLICIES
-- ============================================

-- Profiles: Users can view all profiles
CREATE POLICY "Profiles are viewable by authenticated users"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

-- Profiles: Users can update their own profile
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Profiles: Users can insert their own profile
CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- ============================================
-- WORKSPACES POLICIES
-- ============================================

-- Workspaces: Members can view their workspaces
CREATE POLICY "Workspace members can view workspace"
  ON public.workspaces FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(id));

-- Workspaces: Anyone authenticated can create
CREATE POLICY "Authenticated users can create workspaces"
  ON public.workspaces FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- Workspaces: Only owners and admins can update
CREATE POLICY "Workspace admins can update workspace"
  ON public.workspaces FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(id) IN ('owner', 'admin'));

-- Workspaces: Only owners can delete
CREATE POLICY "Workspace owners can delete workspace"
  ON public.workspaces FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(id) = 'owner');

-- ============================================
-- WORKSPACE MEMBERS POLICIES
-- ============================================

-- Members: Workspace members can view other members
CREATE POLICY "Workspace members can view members"
  ON public.workspace_members FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- Members: Owners and admins can add members, OR user adding themselves as owner
CREATE POLICY "Admins can add members"
  ON public.workspace_members FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('owner', 'admin')
    OR (auth.uid() = user_id AND role = 'owner')
  );

-- Members: Only owners/admins can update roles
CREATE POLICY "Owners and admins can update roles"
  ON public.workspace_members FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) IN ('owner', 'admin'));

-- Members: Owners can remove members, or users can remove themselves
CREATE POLICY "Owners can remove members or self"
  ON public.workspace_members FOR DELETE
  TO authenticated
  USING (
    public.get_workspace_role(workspace_id) = 'owner'
    OR auth.uid() = user_id
  );

-- ============================================
-- WORKSPACE INVITATIONS POLICIES
-- ============================================

-- Invitations: Workspace members can view invitations
CREATE POLICY "Workspace members can view invitations"
  ON public.workspace_invitations FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- Invitations: Owners and admins can create invitations
CREATE POLICY "Admins can create invitations"
  ON public.workspace_invitations FOR INSERT
  TO authenticated
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('owner', 'admin'));

-- Invitations: Owners and admins can update invitations
CREATE POLICY "Admins can update invitations"
  ON public.workspace_invitations FOR UPDATE
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- Invitations: Owners and admins can delete invitations
CREATE POLICY "Admins can delete invitations"
  ON public.workspace_invitations FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) IN ('owner', 'admin'));

-- ============================================
-- PROJECTS POLICIES
-- ============================================

-- Projects: Workspace members can view projects
CREATE POLICY "Workspace members can view projects"
  ON public.projects FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- Projects: Members (not viewers) can create projects
CREATE POLICY "Members can create projects"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('owner', 'admin', 'editor'));

-- Projects: Creators, admins, and owners can update
CREATE POLICY "Project creators and admins can update"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.get_workspace_role(workspace_id) IN ('owner', 'admin')
  );

-- Projects: Only admins and owners can delete
CREATE POLICY "Admins can delete projects"
  ON public.projects FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) IN ('owner', 'admin'));

-- ============================================
-- MEDIA FILES POLICIES
-- ============================================

-- Media: Workspace members can view files
CREATE POLICY "Workspace members can view media"
  ON public.media_files FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- Media: Members (not viewers) can upload
CREATE POLICY "Members can upload media"
  ON public.media_files FOR INSERT
  TO authenticated
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('owner', 'admin', 'editor'));

-- Media: Members can update their own files or admins can update any
CREATE POLICY "Members can update media"
  ON public.media_files FOR UPDATE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR public.get_workspace_role(workspace_id) IN ('owner', 'admin')
  );

-- Media: Editors can delete their own, admins can delete any
CREATE POLICY "Members can delete own media"
  ON public.media_files FOR DELETE
  TO authenticated
  USING (
    (uploaded_by = auth.uid() AND public.get_workspace_role(workspace_id) = 'editor')
    OR public.get_workspace_role(workspace_id) IN ('owner', 'admin')
  );

-- ============================================
-- TRANSCRIPTIONS POLICIES
-- ============================================

-- Transcriptions: Workspace members can view (via media file relationship)
CREATE POLICY "Workspace members can view transcriptions"
  ON public.transcriptions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.media_files mf
      WHERE mf.id = media_file_id
      AND public.is_workspace_member(mf.workspace_id)
    )
  );

-- Transcriptions: Members (not viewers) can create
CREATE POLICY "Members can create transcriptions"
  ON public.transcriptions FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.media_files mf
      WHERE mf.id = media_file_id
      AND public.get_workspace_role(mf.workspace_id) IN ('owner', 'admin', 'editor')
    )
  );

-- Transcriptions: Members (not viewers) can update (for editing)
CREATE POLICY "Members can update transcriptions"
  ON public.transcriptions FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.media_files mf
      WHERE mf.id = media_file_id
      AND public.get_workspace_role(mf.workspace_id) IN ('owner', 'admin', 'editor')
    )
  );

-- Transcriptions: Admins can delete
CREATE POLICY "Admins can delete transcriptions"
  ON public.transcriptions FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.media_files mf
      WHERE mf.id = media_file_id
      AND public.get_workspace_role(mf.workspace_id) IN ('owner', 'admin')
    )
  );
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
      owner_id::uuid = auth.uid()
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
      (owner_id::uuid = auth.uid() AND public.get_workspace_role((storage.foldername(name))[1]::uuid) = 'editor')
      OR public.get_workspace_role((storage.foldername(name))[1]::uuid) IN ('owner', 'admin')
    )
  );
