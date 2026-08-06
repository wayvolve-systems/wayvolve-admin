export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          after_data: Json | null;
          before_data: Json | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
        };
        Relationships: [];
      };
      automation_events: {
        Row: {
          aggregate_id: string;
          aggregate_type: string;
          attempts: number;
          available_at: string;
          created_at: string;
          event_type: string;
          id: string;
          last_error: string | null;
          locked_at: string | null;
          locked_by: string | null;
          payload: Json;
          status: string;
          updated_at: string;
        };
        Insert: {
          aggregate_id: string;
          aggregate_type: string;
          attempts?: number;
          available_at?: string;
          created_at?: string;
          event_type: string;
          id?: string;
          last_error?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          payload?: Json;
          status?: string;
          updated_at?: string;
        };
        Update: {
          aggregate_id?: string;
          aggregate_type?: string;
          attempts?: number;
          available_at?: string;
          created_at?: string;
          event_type?: string;
          id?: string;
          last_error?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          payload?: Json;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      case_studies: {
        Row: {
          category: string;
          challenge: string | null;
          client_name: string | null;
          company_name: string | null;
          consent_confirmed: boolean;
          consent_confirmed_at: string | null;
          cover_image_path: string | null;
          created_at: string;
          created_by: string | null;
          display_order: number;
          featured: boolean;
          id: string;
          published_at: string | null;
          published_by: string | null;
          results: Json;
          slug: string;
          solution: string | null;
          status: string;
          summary: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category: string;
          challenge?: string | null;
          client_name?: string | null;
          company_name?: string | null;
          consent_confirmed?: boolean;
          consent_confirmed_at?: string | null;
          cover_image_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          featured?: boolean;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          results?: Json;
          slug: string;
          solution?: string | null;
          status?: string;
          summary: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category?: string;
          challenge?: string | null;
          client_name?: string | null;
          company_name?: string | null;
          consent_confirmed?: boolean;
          consent_confirmed_at?: string | null;
          cover_image_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          featured?: boolean;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          results?: Json;
          slug?: string;
          solution?: string | null;
          status?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      content_revisions: {
        Row: {
          created_at: string;
          created_by: string | null;
          entity_id: string;
          entity_type: string;
          id: string;
          snapshot: Json;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          entity_id: string;
          entity_type: string;
          id?: string;
          snapshot: Json;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          snapshot?: Json;
        };
        Relationships: [];
      };
      faqs: {
        Row: {
          answer: string;
          created_at: string;
          created_by: string | null;
          display_order: number;
          id: string;
          page_scope: string;
          published_at: string | null;
          published_by: string | null;
          question: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          answer: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          page_scope: string;
          published_at?: string | null;
          published_by?: string | null;
          question: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          answer?: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          page_scope?: string;
          published_at?: string | null;
          published_by?: string | null;
          question?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      industry_tags: {
        Row: {
          created_at: string;
          created_by: string | null;
          display_order: number;
          id: string;
          label: string;
          published_at: string | null;
          published_by: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          label: string;
          published_at?: string | null;
          published_by?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          label?: string;
          published_at?: string | null;
          published_by?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      lead_activity: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          lead_id: string;
          metadata: Json;
          summary: string;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          lead_id: string;
          metadata?: Json;
          summary: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          lead_id?: string;
          metadata?: Json;
          summary?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_activity_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_meetings: {
        Row: {
          assigned_to: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          client_issue_detail: string | null;
          completed_at: string | null;
          created_at: string;
          created_by: string;
          has_client_issue: boolean;
          id: string;
          internal_notes: string | null;
          lead_id: string;
          meeting_link: string | null;
          meeting_type: string;
          mode: string;
          outcome_summary: string | null;
          purpose_detail: string | null;
          scheduled_end: string;
          scheduled_start: string;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          assigned_to: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          client_issue_detail?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by: string;
          has_client_issue?: boolean;
          id?: string;
          internal_notes?: string | null;
          lead_id: string;
          meeting_link?: string | null;
          meeting_type: string;
          mode: string;
          outcome_summary?: string | null;
          purpose_detail?: string | null;
          scheduled_end: string;
          scheduled_start: string;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          assigned_to?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          client_issue_detail?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          has_client_issue?: boolean;
          id?: string;
          internal_notes?: string | null;
          lead_id?: string;
          meeting_link?: string | null;
          meeting_type?: string;
          mode?: string;
          outcome_summary?: string | null;
          purpose_detail?: string | null;
          scheduled_end?: string;
          scheduled_start?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lead_meetings_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_notes: {
        Row: {
          body: string;
          created_at: string;
          created_by: string;
          id: string;
          lead_id: string;
          updated_at: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          created_by: string;
          id?: string;
          lead_id: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          lead_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_notes_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_submission_attempts: {
        Row: {
          created_at: string;
          failure_reason: string | null;
          id: string;
          ip_hash: string | null;
          submission_fingerprint: string;
          successful: boolean;
        };
        Insert: {
          created_at?: string;
          failure_reason?: string | null;
          id?: string;
          ip_hash?: string | null;
          submission_fingerprint: string;
          successful?: boolean;
        };
        Update: {
          created_at?: string;
          failure_reason?: string | null;
          id?: string;
          ip_hash?: string | null;
          submission_fingerprint?: string;
          successful?: boolean;
        };
        Relationships: [];
      };
      lead_tasks: {
        Row: {
          assigned_to: string | null;
          completed_at: string | null;
          created_at: string;
          created_by: string;
          description: string | null;
          due_at: string | null;
          id: string;
          lead_id: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          assigned_to?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by: string;
          description?: string | null;
          due_at?: string | null;
          id?: string;
          lead_id: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          assigned_to?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          due_at?: string | null;
          id?: string;
          lead_id?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_tasks_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      leads: {
        Row: {
          archived_at: string | null;
          assigned_to: string | null;
          biggest_challenge: string | null;
          business_name: string;
          call_volume: string | null;
          consent_version: string;
          consented_at: string;
          created_at: string;
          duplicate_of: string | null;
          duplicate_reason: string | null;
          duplicate_reviewed_at: string | null;
          duplicate_reviewed_by: string | null;
          duplicate_status: string;
          email: string;
          email_normalized: string;
          id: string;
          idempotency_key: string;
          industry: string;
          ip_hash: string | null;
          is_possible_duplicate: boolean;
          last_contacted_at: string | null;
          name: string;
          next_follow_up_at: string | null;
          phone_country_code: string;
          phone_normalized: string;
          phone_number: string;
          priority: string;
          privacy_policy_version: string;
          referrer: string | null;
          services: string[];
          source: string | null;
          source_page: string | null;
          status: string;
          submission_fingerprint: string;
          updated_at: string;
          use_case: string | null;
          utm_campaign: string | null;
          utm_content: string | null;
          utm_medium: string | null;
          utm_source: string | null;
          utm_term: string | null;
          website: string | null;
        };
        Insert: {
          archived_at?: string | null;
          assigned_to?: string | null;
          biggest_challenge?: string | null;
          business_name: string;
          call_volume?: string | null;
          consent_version: string;
          consented_at?: string;
          created_at?: string;
          duplicate_of?: string | null;
          duplicate_reason?: string | null;
          duplicate_reviewed_at?: string | null;
          duplicate_reviewed_by?: string | null;
          duplicate_status?: string;
          email: string;
          email_normalized?: string;
          id?: string;
          idempotency_key: string;
          industry: string;
          ip_hash?: string | null;
          is_possible_duplicate?: boolean;
          last_contacted_at?: string | null;
          name: string;
          next_follow_up_at?: string | null;
          phone_country_code: string;
          phone_normalized: string;
          phone_number: string;
          priority?: string;
          privacy_policy_version: string;
          referrer?: string | null;
          services: string[];
          source?: string | null;
          source_page?: string | null;
          status?: string;
          submission_fingerprint: string;
          updated_at?: string;
          use_case?: string | null;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
          website?: string | null;
        };
        Update: {
          archived_at?: string | null;
          assigned_to?: string | null;
          biggest_challenge?: string | null;
          business_name?: string;
          call_volume?: string | null;
          consent_version?: string;
          consented_at?: string;
          created_at?: string;
          duplicate_of?: string | null;
          duplicate_reason?: string | null;
          duplicate_reviewed_at?: string | null;
          duplicate_reviewed_by?: string | null;
          duplicate_status?: string;
          email?: string;
          email_normalized?: string;
          id?: string;
          idempotency_key?: string;
          industry?: string;
          ip_hash?: string | null;
          is_possible_duplicate?: boolean;
          last_contacted_at?: string | null;
          name?: string;
          next_follow_up_at?: string | null;
          phone_country_code?: string;
          phone_normalized?: string;
          phone_number?: string;
          priority?: string;
          privacy_policy_version?: string;
          referrer?: string | null;
          services?: string[];
          source?: string | null;
          source_page?: string | null;
          status?: string;
          submission_fingerprint?: string;
          updated_at?: string;
          use_case?: string | null;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "leads_duplicate_of_fkey";
            columns: ["duplicate_of"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string | null;
          id: string;
          is_active: boolean;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          full_name?: string | null;
          id: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string | null;
          id?: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      site_settings: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          published_at: string | null;
          published_by: string | null;
          setting_key: string;
          setting_value: Json;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          setting_key: string;
          setting_value: Json;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          setting_key?: string;
          setting_value?: Json;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      systems: {
        Row: {
          best_for: Json;
          category: string;
          created_at: string;
          created_by: string | null;
          display_order: number;
          fix: string | null;
          id: string;
          impact_copy: string | null;
          included: Json;
          integrations: Json;
          problem: string | null;
          published_at: string | null;
          published_by: string | null;
          short_description: string;
          slug: string;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          best_for?: Json;
          category: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          fix?: string | null;
          id?: string;
          impact_copy?: string | null;
          included?: Json;
          integrations?: Json;
          problem?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          short_description: string;
          slug: string;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          best_for?: Json;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          fix?: string | null;
          id?: string;
          impact_copy?: string | null;
          included?: Json;
          integrations?: Json;
          problem?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          short_description?: string;
          slug?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          category: string;
          client_name: string;
          client_photo_path: string | null;
          client_role: string | null;
          company_logo_display_type: string;
          company_logo_path: string | null;
          company_name: string | null;
          consent_confirmed: boolean;
          consent_confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          display_order: number;
          featured: boolean;
          id: string;
          internal_notes: string | null;
          metric_1_label: string | null;
          metric_1_value: string | null;
          metric_2_label: string | null;
          metric_2_value: string | null;
          metrics: Json;
          published_at: string | null;
          published_by: string | null;
          quote: string;
          show_on_home: boolean;
          slug: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category: string;
          client_name: string;
          client_photo_path?: string | null;
          client_role?: string | null;
          company_logo_display_type?: string;
          company_logo_path?: string | null;
          company_name?: string | null;
          consent_confirmed?: boolean;
          consent_confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          featured?: boolean;
          id?: string;
          internal_notes?: string | null;
          metric_1_label?: string | null;
          metric_1_value?: string | null;
          metric_2_label?: string | null;
          metric_2_value?: string | null;
          metrics?: Json;
          published_at?: string | null;
          published_by?: string | null;
          quote: string;
          show_on_home?: boolean;
          slug: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category?: string;
          client_name?: string;
          client_photo_path?: string | null;
          client_role?: string | null;
          company_logo_display_type?: string;
          company_logo_path?: string | null;
          company_name?: string | null;
          consent_confirmed?: boolean;
          consent_confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          featured?: boolean;
          id?: string;
          internal_notes?: string | null;
          metric_1_label?: string | null;
          metric_1_value?: string | null;
          metric_2_label?: string | null;
          metric_2_value?: string | null;
          metrics?: Json;
          published_at?: string | null;
          published_by?: string | null;
          quote?: string;
          show_on_home?: boolean;
          slug?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          created_by: string | null;
          role: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      voice_samples: {
        Row: {
          audio_path: string;
          created_at: string;
          created_by: string | null;
          display_order: number;
          duration_seconds: number | null;
          id: string;
          language_code: string;
          language_label: string;
          published_at: string | null;
          published_by: string | null;
          slug: string;
          status: string;
          title: string | null;
          transcript: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          audio_path: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          duration_seconds?: number | null;
          id?: string;
          language_code: string;
          language_label: string;
          published_at?: string | null;
          published_by?: string | null;
          slug: string;
          status?: string;
          title?: string | null;
          transcript?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          audio_path?: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          duration_seconds?: number | null;
          id?: string;
          language_code?: string;
          language_label?: string;
          published_at?: string | null;
          published_by?: string | null;
          slug?: string;
          status?: string;
          title?: string | null;
          transcript?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      can_access_lead: { Args: { target_lead_id: string }; Returns: boolean };
      claim_automation_events: {
        Args: { p_limit?: number; p_worker_id: string };
        Returns: {
          aggregate_id: string;
          aggregate_type: string;
          attempts: number;
          available_at: string;
          created_at: string;
          event_type: string;
          id: string;
          last_error: string | null;
          locked_at: string | null;
          locked_by: string | null;
          payload: Json;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "automation_events";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      complete_automation_event: {
        Args: { p_error?: string; p_event_id: string; p_success: boolean };
        Returns: undefined;
      };
      confirm_duplicate_lead_group: {
        Args: { p_original_id: string };
        Returns: Json;
      };
      count_duplicate_lead_groups: {
        Args: { p_review_filter?: string };
        Returns: number;
      };
      current_app_role: { Args: never; Returns: string };
      has_any_role: { Args: { allowed_roles: string[] }; Returns: boolean };
      list_duplicate_lead_groups: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_review_filter?: string;
        };
        Returns: {
          confirmed_duplicate_count: number;
          group_key: string;
          has_multiple_originals: boolean;
          member_count: number;
          members: Json;
          newest_created_at: string;
          original_count: number;
          suggested_original_id: string;
          unreviewed_count: number;
        }[];
      };
      mark_duplicate_leads_not_duplicate: {
        Args: { p_lead_ids: string[] };
        Returns: Json;
      };
      submit_public_lead: {
        Args: {
          p_idempotency_key: string;
          p_ip_hash: string;
          p_payload: Json;
          p_submission_fingerprint: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
