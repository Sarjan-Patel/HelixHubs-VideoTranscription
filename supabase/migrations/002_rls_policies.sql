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
