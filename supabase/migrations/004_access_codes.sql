-- Access codes for simplified authentication
-- Admin creates codes, users enter them to get access

CREATE TABLE public.access_codes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT UNIQUE NOT NULL,
  name TEXT, -- Optional: display name for the user
  email TEXT, -- Optional: for reference only
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL, -- Linked after first use
  is_active BOOLEAN DEFAULT true,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast code lookup
CREATE INDEX idx_access_codes_code ON public.access_codes(code) WHERE is_active = true;

-- Enable RLS
ALTER TABLE public.access_codes ENABLE ROW LEVEL SECURITY;

-- Only service role can manage access codes (admin operations)
-- Users can only read their own linked code
CREATE POLICY "Users can view their own access code"
  ON public.access_codes FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Function to validate and link access code to user
CREATE OR REPLACE FUNCTION public.validate_access_code(input_code TEXT)
RETURNS JSON AS $$
DECLARE
  code_record RECORD;
  result JSON;
BEGIN
  -- Find active, non-expired code
  SELECT * INTO code_record
  FROM public.access_codes
  WHERE code = input_code
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > NOW());

  IF NOT FOUND THEN
    RETURN json_build_object('valid', false, 'error', 'Invalid or expired code');
  END IF;

  -- Update last used timestamp
  UPDATE public.access_codes
  SET last_used_at = NOW()
  WHERE id = code_record.id;

  RETURN json_build_object(
    'valid', true,
    'code_id', code_record.id,
    'name', code_record.name,
    'workspace_id', code_record.workspace_id,
    'role', code_record.role,
    'user_id', code_record.user_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to link access code to user after anonymous sign-in
CREATE OR REPLACE FUNCTION public.link_access_code(input_code TEXT, input_user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  UPDATE public.access_codes
  SET user_id = input_user_id,
      last_used_at = NOW()
  WHERE code = input_code
    AND is_active = true
    AND (user_id IS NULL OR user_id = input_user_id);

  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Add access_code_id to profiles for linking
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS access_code_id UUID REFERENCES public.access_codes(id);

-- Update profile creation trigger to handle anonymous users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', 'User'),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
