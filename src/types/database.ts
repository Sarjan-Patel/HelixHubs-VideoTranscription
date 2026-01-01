export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          username: string | null
          full_name: string | null
          avatar_url: string | null
          access_code_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          username?: string | null
          full_name?: string | null
          avatar_url?: string | null
          access_code_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          username?: string | null
          full_name?: string | null
          avatar_url?: string | null
          access_code_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          id: string
          name: string
          slug: string
          plan_type: 'free' | 'pro' | 'enterprise'
          settings: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          plan_type?: 'free' | 'pro' | 'enterprise'
          settings?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          plan_type?: 'free' | 'pro' | 'enterprise'
          settings?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          workspace_id: string
          user_id: string
          role: 'owner' | 'admin' | 'editor' | 'viewer'
          joined_at: string
        }
        Insert: {
          workspace_id: string
          user_id: string
          role?: 'owner' | 'admin' | 'editor' | 'viewer'
          joined_at?: string
        }
        Update: {
          workspace_id?: string
          user_id?: string
          role?: 'owner' | 'admin' | 'editor' | 'viewer'
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      projects: {
        Row: {
          id: string
          workspace_id: string
          name: string
          description: string | null
          status: 'active' | 'archived' | 'deleted'
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          description?: string | null
          status?: 'active' | 'archived' | 'deleted'
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          description?: string | null
          status?: 'active' | 'archived' | 'deleted'
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      media_files: {
        Row: {
          id: string
          workspace_id: string
          project_id: string | null
          file_name: string
          file_path: string
          file_size: number
          mime_type: string
          duration_seconds: number | null
          status: 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed'
          uploaded_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          project_id?: string | null
          file_name: string
          file_path: string
          file_size: number
          mime_type: string
          duration_seconds?: number | null
          status?: 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed'
          uploaded_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          project_id?: string | null
          file_name?: string
          file_path?: string
          file_size?: number
          mime_type?: string
          duration_seconds?: number | null
          status?: 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed'
          uploaded_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          }
        ]
      }
      transcriptions: {
        Row: {
          id: string
          media_file_id: string
          status: 'pending' | 'processing' | 'completed' | 'failed'
          transcript: Json | null
          language: string | null
          model: string
          metadata: Json
          version: number
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          media_file_id: string
          status?: 'pending' | 'processing' | 'completed' | 'failed'
          transcript?: Json | null
          language?: string | null
          model?: string
          metadata?: Json
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          media_file_id?: string
          status?: 'pending' | 'processing' | 'completed' | 'failed'
          transcript?: Json | null
          language?: string | null
          model?: string
          metadata?: Json
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transcriptions_media_file_id_fkey"
            columns: ["media_file_id"]
            isOneToOne: false
            referencedRelation: "media_files"
            referencedColumns: ["id"]
          }
        ]
      }
      access_codes: {
        Row: {
          id: string
          code: string
          name: string | null
          email: string | null
          workspace_id: string | null
          role: 'owner' | 'admin' | 'editor' | 'viewer'
          user_id: string | null
          is_active: boolean
          expires_at: string | null
          last_used_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          code: string
          name?: string | null
          email?: string | null
          workspace_id?: string | null
          role?: 'owner' | 'admin' | 'editor' | 'viewer'
          user_id?: string | null
          is_active?: boolean
          expires_at?: string | null
          last_used_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          code?: string
          name?: string | null
          email?: string | null
          workspace_id?: string | null
          role?: 'owner' | 'admin' | 'editor' | 'viewer'
          user_id?: string | null
          is_active?: boolean
          expires_at?: string | null
          last_used_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_codes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_workspace_member: {
        Args: { workspace_uuid: string }
        Returns: boolean
      }
      get_workspace_role: {
        Args: { workspace_uuid: string }
        Returns: string
      }
      validate_access_code: {
        Args: { input_code: string }
        Returns: Json
      }
      link_access_code: {
        Args: { input_code: string; input_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// Helper types for easier usage
export type Profile = Database['public']['Tables']['profiles']['Row']
export type Workspace = Database['public']['Tables']['workspaces']['Row']
export type WorkspaceMember = Database['public']['Tables']['workspace_members']['Row']
export type Project = Database['public']['Tables']['projects']['Row']
export type MediaFile = Database['public']['Tables']['media_files']['Row']
export type Transcription = Database['public']['Tables']['transcriptions']['Row']
export type AccessCode = Database['public']['Tables']['access_codes']['Row']

export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer'
export type TranscriptionStatus = 'pending' | 'processing' | 'completed' | 'failed'
export type MediaFileStatus = 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed'
