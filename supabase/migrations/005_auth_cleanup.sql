-- Cleanup migration: Remove email-based invitations, update for code-based auth

-- Drop the workspace_invitations table (replaced by access_codes)
DROP TABLE IF EXISTS public.workspace_invitations CASCADE;

-- Add access_code_id to profiles
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS access_code_id UUID REFERENCES public.access_codes(id) ON DELETE SET NULL;

-- Update the handle_new_user function to include access code info
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url, access_code_id)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url',
    NULL -- Will be updated after code linking
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Allow admins/owners to manage access codes for their workspace
CREATE POLICY "Workspace admins can manage access codes"
  ON public.access_codes FOR ALL
  TO authenticated
  USING (
    workspace_id IS NULL
    OR EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_members.workspace_id = access_codes.workspace_id
        AND workspace_members.user_id = auth.uid()
        AND workspace_members.role IN ('owner', 'admin')
    )
  );

-- Drop old invitation-related RLS policies if they exist
DROP POLICY IF EXISTS "Users can view invitations for their email" ON public.workspace_invitations;
DROP POLICY IF EXISTS "Workspace admins can create invitations" ON public.workspace_invitations;
DROP POLICY IF EXISTS "Workspace admins can manage invitations" ON public.workspace_invitations;
