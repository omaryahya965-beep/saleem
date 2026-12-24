export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      ai_settings: {
        Row: {
          asr_model: string;
          frames_to_llm: number;
          id: number;
          llm_model: string;
          prompt_version: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          asr_model?: string;
          frames_to_llm?: number;
          id?: number;
          llm_model?: string;
          prompt_version?: string;
          updated_at?: string;
        };
        Update: {
          asr_model?: string;
          frames_to_llm?: number;
          id?: number;
          llm_model?: string;
          prompt_version?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          attempts: number | null;
          capability: string;
          created_at: string;
          duration_ms: number | null;
          est_cost_usd: number | null;
          failure: string | null;
          fallback: boolean | null;
          id: number;
          model: string | null;
          org_id: string | null;
          provider: string | null;
          ref_id: string | null;
          settled_at: string | null;
          status: string;
          tokens: Json | null;
          trace: Json | null;
          units: number;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number | null;
          capability: string;
          created_at?: string;
          duration_ms?: number | null;
          est_cost_usd?: number | null;
          failure?: string | null;
          fallback?: boolean | null;
          id?: never;
          model?: string | null;
          org_id?: string | null;
          provider?: string | null;
          ref_id?: string | null;
          settled_at?: string | null;
          status?: string;
          tokens?: Json | null;
          trace?: Json | null;
          units?: number;
          user_id?: string | null;
        };
        Update: {
          attempts?: number | null;
          capability?: string;
          created_at?: string;
          duration_ms?: number | null;
          est_cost_usd?: number | null;
          failure?: string | null;
          fallback?: boolean | null;
          id?: never;
          model?: string | null;
          org_id?: string | null;
          provider?: string | null;
          ref_id?: string | null;
          settled_at?: string | null;
          status?: string;
          tokens?: Json | null;
          trace?: Json | null;
          units?: number;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      analysis_runs: {
        Row: {
          asr_model: string | null;
          asr_provider: string | null;
          audio_mode: string | null;
          context_snapshot: Json | null;
          cost_usd: number | null;
          coverage: Json | null;
          durations_ms: NonNullable<Json>;
          error: string | null;
          fallback_used: boolean;
          finished_at: string | null;
          frames_count: number | null;
          id: string;
          llm_model: string | null;
          llm_provider: string | null;
          on_screen_text: NonNullable<Json>;
          prompt_version: string | null;
          provider_trace: Json | null;
          raw_llm_output: Json | null;
          rulebook_version: string | null;
          rulebook_version_id: string | null;
          started_at: string;
          status: string;
          step_outputs: NonNullable<Json>;
          submission_id: string;
          token_usage: Json | null;
        };
        ComputedFields: never;
        Insert: {
          asr_model?: string | null;
          asr_provider?: string | null;
          audio_mode?: string | null;
          context_snapshot?: Json | null;
          cost_usd?: number | null;
          coverage?: Json | null;
          durations_ms?: NonNullable<Json>;
          error?: string | null;
          fallback_used?: boolean;
          finished_at?: string | null;
          frames_count?: number | null;
          id?: string;
          llm_model?: string | null;
          llm_provider?: string | null;
          on_screen_text?: NonNullable<Json>;
          prompt_version?: string | null;
          provider_trace?: Json | null;
          raw_llm_output?: Json | null;
          rulebook_version?: string | null;
          rulebook_version_id?: string | null;
          started_at?: string;
          status?: string;
          step_outputs?: NonNullable<Json>;
          submission_id: string;
          token_usage?: Json | null;
        };
        Update: {
          asr_model?: string | null;
          asr_provider?: string | null;
          audio_mode?: string | null;
          context_snapshot?: Json | null;
          cost_usd?: number | null;
          coverage?: Json | null;
          durations_ms?: NonNullable<Json>;
          error?: string | null;
          fallback_used?: boolean;
          finished_at?: string | null;
          frames_count?: number | null;
          id?: string;
          llm_model?: string | null;
          llm_provider?: string | null;
          on_screen_text?: NonNullable<Json>;
          prompt_version?: string | null;
          provider_trace?: Json | null;
          raw_llm_output?: Json | null;
          rulebook_version?: string | null;
          rulebook_version_id?: string | null;
          started_at?: string;
          status?: string;
          step_outputs?: NonNullable<Json>;
          submission_id?: string;
          token_usage?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "analysis_runs_rulebook_version_id_fkey";
            columns: ["rulebook_version_id"];
            isOneToOne: false;
            referencedRelation: "rulebook_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "analysis_runs_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      api_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string;
          id: string;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          name: string;
          org_id: string;
          revoked_at: string | null;
          scopes: string[];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          id?: string;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          name: string;
          org_id: string;
          revoked_at?: string | null;
          scopes: string[];
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          id?: string;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          name?: string;
          org_id?: string;
          revoked_at?: string | null;
          scopes?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "api_keys_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      api_rate: {
        Row: {
          hits: number;
          key_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          hits?: number;
          key_id: string;
          window_start: string;
        };
        Update: {
          hits?: number;
          key_id?: string;
          window_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "api_rate_key_id_fkey";
            columns: ["key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_conditions: {
        Row: {
          created_at: string;
          decision_id: string;
          description: string;
          due_on: string | null;
          evidence_links: string[];
          evidence_paths: string[];
          evidence_required: boolean;
          fulfilled_at: string | null;
          fulfilled_by: string | null;
          fulfillment_note: string | null;
          id: string;
          position: number;
          promotion_id: string;
          required_action: string | null;
          responsible_user_id: string | null;
          status: string;
          submission_id: string;
          updated_at: string;
          verified_at: string | null;
          verified_by: string | null;
          verifier_note: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decision_id: string;
          description: string;
          due_on?: string | null;
          evidence_links?: string[];
          evidence_paths?: string[];
          evidence_required?: boolean;
          fulfilled_at?: string | null;
          fulfilled_by?: string | null;
          fulfillment_note?: string | null;
          id?: string;
          position?: number;
          promotion_id: string;
          required_action?: string | null;
          responsible_user_id?: string | null;
          status?: string;
          submission_id: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
          verifier_note?: string | null;
        };
        Update: {
          created_at?: string;
          decision_id?: string;
          description?: string;
          due_on?: string | null;
          evidence_links?: string[];
          evidence_paths?: string[];
          evidence_required?: boolean;
          fulfilled_at?: string | null;
          fulfilled_by?: string | null;
          fulfillment_note?: string | null;
          id?: string;
          position?: number;
          promotion_id?: string;
          required_action?: string | null;
          responsible_user_id?: string | null;
          status?: string;
          submission_id?: string;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
          verifier_note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "approval_conditions_decision_id_fkey";
            columns: ["decision_id"];
            isOneToOne: false;
            referencedRelation: "review_decisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_conditions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_conditions_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_preset_steps: {
        Row: {
          id: string;
          label_ar: string;
          position: number;
          preset_id: string;
          role: Database["public"]["Enums"]["org_role"] | null;
          user_ids: string[];
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          label_ar: string;
          position: number;
          preset_id: string;
          role?: Database["public"]["Enums"]["org_role"] | null;
          user_ids?: string[];
        };
        Update: {
          id?: string;
          label_ar?: string;
          position?: number;
          preset_id?: string;
          role?: Database["public"]["Enums"]["org_role"] | null;
          user_ids?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "approval_preset_steps_preset_id_fkey";
            columns: ["preset_id"];
            isOneToOne: false;
            referencedRelation: "approval_presets";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_presets: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          id: string;
          is_default: boolean;
          mode: string;
          name: string;
          org_id: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_default?: boolean;
          mode: string;
          name: string;
          org_id: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_default?: boolean;
          mode?: string;
          name?: string;
          org_id?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "approval_presets_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_events: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          meta: NonNullable<Json>;
          target_id: string | null;
          target_table: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          meta?: NonNullable<Json>;
          target_id?: string | null;
          target_table: string;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          meta?: NonNullable<Json>;
          target_id?: string | null;
          target_table?: string;
        };
        Relationships: [];
      };
      batches: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      billing_events: {
        Row: {
          amount_sar: number;
          created_at: string;
          currency: string;
          id: string;
          invoice_no: string | null;
          kind: string;
          meta: NonNullable<Json>;
          status: string;
          subscription_id: string;
          total_sar: number;
          vat_sar: number;
        };
        ComputedFields: never;
        Insert: {
          amount_sar?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          invoice_no?: string | null;
          kind: string;
          meta?: NonNullable<Json>;
          status?: string;
          subscription_id: string;
          total_sar?: number;
          vat_sar?: number;
        };
        Update: {
          amount_sar?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          invoice_no?: string | null;
          kind?: string;
          meta?: NonNullable<Json>;
          status?: string;
          subscription_id?: string;
          total_sar?: number;
          vat_sar?: number;
        };
        Relationships: [
          {
            foreignKeyName: "billing_events_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_guidelines: {
        Row: {
          created_at: string;
          created_by: string | null;
          file_path: string | null;
          id: string;
          org_id: string;
          text_ar: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          file_path?: string | null;
          id?: string;
          org_id: string;
          text_ar: string;
          title: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          file_path?: string | null;
          id?: string;
          org_id?: string;
          text_ar?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_guidelines_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      calibration_notes: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          note: string;
          rule_code: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          note: string;
          rule_code: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          note?: string;
          rule_code?: string;
        };
        Relationships: [];
      };
      campaigns: {
        Row: {
          brand: string | null;
          created_at: string;
          created_by: string;
          ends_on: string | null;
          id: string;
          name: string;
          org_id: string;
          starts_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          brand?: string | null;
          created_at?: string;
          created_by: string;
          ends_on?: string | null;
          id?: string;
          name: string;
          org_id: string;
          starts_on?: string | null;
        };
        Update: {
          brand?: string | null;
          created_at?: string;
          created_by?: string;
          ends_on?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          starts_on?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "campaigns_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      claims: {
        Row: {
          channels: string[];
          claim_key: string;
          communication_types: string[];
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          name: string;
          next_review_at: string | null;
          normalized_text: string;
          numbers: NonNullable<Json>;
          org_id: string;
          product_ids: string[];
          review_comment: string | null;
          review_reason_ids: string[];
          reviewed_at: string | null;
          reviewed_by: string | null;
          source_finding_id: string | null;
          status: string;
          substantiation: NonNullable<Json>;
          supersedes_id: string | null;
          text_ar: string;
          text_en: string | null;
          updated_at: string;
          version: number;
          resolve_claim_findings: number | null;
        };
        ComputedFields: "resolve_claim_findings";
        Insert: {
          channels?: string[];
          claim_key?: string;
          communication_types?: string[];
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          name: string;
          next_review_at?: string | null;
          normalized_text?: string;
          numbers?: NonNullable<Json>;
          org_id: string;
          product_ids?: string[];
          review_comment?: string | null;
          review_reason_ids?: string[];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          source_finding_id?: string | null;
          status?: string;
          substantiation?: NonNullable<Json>;
          supersedes_id?: string | null;
          text_ar: string;
          text_en?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          channels?: string[];
          claim_key?: string;
          communication_types?: string[];
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          name?: string;
          next_review_at?: string | null;
          normalized_text?: string;
          numbers?: NonNullable<Json>;
          org_id?: string;
          product_ids?: string[];
          review_comment?: string | null;
          review_reason_ids?: string[];
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          source_finding_id?: string | null;
          status?: string;
          substantiation?: NonNullable<Json>;
          supersedes_id?: string | null;
          text_ar?: string;
          text_en?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "claims_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "claims_source_finding_id_fkey";
            columns: ["source_finding_id"];
            isOneToOne: false;
            referencedRelation: "findings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "claims_supersedes_id_fkey";
            columns: ["supersedes_id"];
            isOneToOne: false;
            referencedRelation: "claims";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          anchor: Json | null;
          attachment_links: string[];
          author_id: string;
          body: string;
          carried_from_comment_id: string | null;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          kind: string;
          mentions: string[];
          parent_id: string | null;
          promotion_id: string;
          resolved_at: string | null;
          resolved_by: string | null;
          submission_id: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          anchor?: Json | null;
          attachment_links?: string[];
          author_id?: string;
          body: string;
          carried_from_comment_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          kind?: string;
          mentions?: string[];
          parent_id?: string | null;
          promotion_id: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          submission_id: string;
          visibility?: string;
        };
        Update: {
          anchor?: Json | null;
          attachment_links?: string[];
          author_id?: string;
          body?: string;
          carried_from_comment_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          kind?: string;
          mentions?: string[];
          parent_id?: string | null;
          promotion_id?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          submission_id?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_carried_from_comment_id_fkey";
            columns: ["carried_from_comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      compliance_logs: {
        Row: {
          content_hash: string;
          generated_at: string;
          hash_version: number;
          report_hash: string | null;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          content_hash: string;
          generated_at?: string;
          hash_version?: number;
          report_hash?: string | null;
          submission_id: string;
        };
        Update: {
          content_hash?: string;
          generated_at?: string;
          hash_version?: number;
          report_hash?: string | null;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "compliance_logs_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: true;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      correction_jobs: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          attempts: number;
          created_at: string;
          created_by: string;
          edited_proposal: Json | null;
          error_code: string | null;
          estimated_cost_usd: number | null;
          id: string;
          idempotency_key: string;
          instructions: string | null;
          method: string;
          model: string | null;
          org_id: string | null;
          plan: Json | null;
          preferences: NonNullable<Json>;
          promotion_id: string;
          proposal: Json | null;
          provider: string | null;
          result_submission_id: string | null;
          selected_finding_ids: string[];
          source_submission_id: string;
          status: string;
          updated_at: string;
          usage: Json | null;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          attempts?: number;
          created_at?: string;
          created_by?: string;
          edited_proposal?: Json | null;
          error_code?: string | null;
          estimated_cost_usd?: number | null;
          id?: string;
          idempotency_key: string;
          instructions?: string | null;
          method: string;
          model?: string | null;
          org_id?: string | null;
          plan?: Json | null;
          preferences?: NonNullable<Json>;
          promotion_id: string;
          proposal?: Json | null;
          provider?: string | null;
          result_submission_id?: string | null;
          selected_finding_ids?: string[];
          source_submission_id: string;
          status?: string;
          updated_at?: string;
          usage?: Json | null;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          attempts?: number;
          created_at?: string;
          created_by?: string;
          edited_proposal?: Json | null;
          error_code?: string | null;
          estimated_cost_usd?: number | null;
          id?: string;
          idempotency_key?: string;
          instructions?: string | null;
          method?: string;
          model?: string | null;
          org_id?: string | null;
          plan?: Json | null;
          preferences?: NonNullable<Json>;
          promotion_id?: string;
          proposal?: Json | null;
          provider?: string | null;
          result_submission_id?: string | null;
          selected_finding_ids?: string[];
          source_submission_id?: string;
          status?: string;
          updated_at?: string;
          usage?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "correction_jobs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_jobs_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_jobs_result_submission_id_fkey";
            columns: ["result_submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_jobs_source_submission_id_fkey";
            columns: ["source_submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      demo_auth_unlocks: {
        Row: {
          until: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          until: string;
          user_id: string;
        };
        Update: {
          until?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      demo_sandbox_orgs: {
        Row: {
          created_at: string;
          org_id: string;
          seeded_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          org_id: string;
          seeded_at?: string | null;
        };
        Update: {
          created_at?: string;
          org_id?: string;
          seeded_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "demo_sandbox_orgs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      demo_sessions: {
        Row: {
          created_at: string;
          id: number;
          ip_hash: string;
          persona: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          ip_hash: string;
          persona: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          ip_hash?: string;
          persona?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      disclaimers: {
        Row: {
          channels: string[];
          check_prominence: boolean;
          communication_types: string[];
          created_at: string;
          created_by: string | null;
          disclaimer_key: string;
          id: string;
          is_template: boolean;
          name: string;
          normalized_text: string;
          org_id: string | null;
          product_types: string[];
          required_by_rule_codes: string[];
          status: string;
          supersedes_id: string | null;
          text_ar: string;
          text_en: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          channels?: string[];
          check_prominence?: boolean;
          communication_types?: string[];
          created_at?: string;
          created_by?: string | null;
          disclaimer_key?: string;
          id?: string;
          is_template?: boolean;
          name?: string;
          normalized_text?: string;
          org_id?: string | null;
          product_types?: string[];
          required_by_rule_codes?: string[];
          status?: string;
          supersedes_id?: string | null;
          text_ar: string;
          text_en?: string | null;
          version?: number;
        };
        Update: {
          channels?: string[];
          check_prominence?: boolean;
          communication_types?: string[];
          created_at?: string;
          created_by?: string | null;
          disclaimer_key?: string;
          id?: string;
          is_template?: boolean;
          name?: string;
          normalized_text?: string;
          org_id?: string | null;
          product_types?: string[];
          required_by_rule_codes?: string[];
          status?: string;
          supersedes_id?: string | null;
          text_ar?: string;
          text_en?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "disclaimers_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "disclaimers_supersedes_id_fkey";
            columns: ["supersedes_id"];
            isOneToOne: false;
            referencedRelation: "disclaimers";
            referencedColumns: ["id"];
          },
        ];
      };
      eval_cases: {
        Row: {
          created_at: string;
          created_by: string;
          expected: NonNullable<Json>;
          id: string;
          name: string;
          submission_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          expected?: NonNullable<Json>;
          id?: string;
          name: string;
          submission_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          expected?: NonNullable<Json>;
          id?: string;
          name?: string;
          submission_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "eval_cases_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      eval_runs: {
        Row: {
          asr_model: string | null;
          cases: NonNullable<Json>;
          created_at: string;
          id: string;
          label: string;
          llm_model: string | null;
          mode: string;
          per_rule: NonNullable<Json>;
          prompt_version: string | null;
          rulebook_version: string | null;
          summary: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          asr_model?: string | null;
          cases?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          label: string;
          llm_model?: string | null;
          mode?: string;
          per_rule?: NonNullable<Json>;
          prompt_version?: string | null;
          rulebook_version?: string | null;
          summary?: NonNullable<Json>;
        };
        Update: {
          asr_model?: string | null;
          cases?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          label?: string;
          llm_model?: string | null;
          mode?: string;
          per_rule?: NonNullable<Json>;
          prompt_version?: string | null;
          rulebook_version?: string | null;
          summary?: NonNullable<Json>;
        };
        Relationships: [];
      };
      finding_feedback: {
        Row: {
          created_at: string;
          finding_id: string;
          id: string;
          reason: string | null;
          submission_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          finding_id: string;
          id?: string;
          reason?: string | null;
          submission_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          finding_id?: string;
          id?: string;
          reason?: string | null;
          submission_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "finding_feedback_finding_id_fkey";
            columns: ["finding_id"];
            isOneToOne: false;
            referencedRelation: "findings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finding_feedback_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      finding_responses: {
        Row: {
          action: string;
          actor_id: string;
          actor_role: string;
          comment: string | null;
          created_at: string;
          finding_id: string;
          id: string;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id: string;
          actor_role: string;
          comment?: string | null;
          created_at?: string;
          finding_id: string;
          id?: string;
          submission_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string;
          actor_role?: string;
          comment?: string | null;
          created_at?: string;
          finding_id?: string;
          id?: string;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "finding_responses_finding_id_fkey";
            columns: ["finding_id"];
            isOneToOne: false;
            referencedRelation: "findings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "finding_responses_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      findings: {
        Row: {
          advisory: boolean;
          carried_from_finding_id: string | null;
          citation: Json | null;
          confidence: number;
          evidence_frame_id: string | null;
          evidence_status: string | null;
          evidence_text: string | null;
          evidence_type: Database["public"]["Enums"]["evidence_type"];
          explanation_ar: string | null;
          explanation_en: string | null;
          finding_type: string | null;
          fix_ar: string | null;
          fix_en: string | null;
          id: string;
          location: Json | null;
          missing_information_ar: string | null;
          resolved_in_submission_id: string | null;
          rule_code: string;
          rule_draft: boolean;
          rule_id: string | null;
          run_id: string;
          severity: Database["public"]["Enums"]["severity"];
          source: Database["public"]["Enums"]["finding_source"];
          status: string;
          submission_id: string;
          t_end: number | null;
          t_start: number | null;
        };
        ComputedFields: never;
        Insert: {
          advisory?: boolean;
          carried_from_finding_id?: string | null;
          citation?: Json | null;
          confidence?: number;
          evidence_frame_id?: string | null;
          evidence_status?: string | null;
          evidence_text?: string | null;
          evidence_type: Database["public"]["Enums"]["evidence_type"];
          explanation_ar?: string | null;
          explanation_en?: string | null;
          finding_type?: string | null;
          fix_ar?: string | null;
          fix_en?: string | null;
          id?: string;
          location?: Json | null;
          missing_information_ar?: string | null;
          resolved_in_submission_id?: string | null;
          rule_code: string;
          rule_draft?: boolean;
          rule_id?: string | null;
          run_id: string;
          severity: Database["public"]["Enums"]["severity"];
          source: Database["public"]["Enums"]["finding_source"];
          status?: string;
          submission_id: string;
          t_end?: number | null;
          t_start?: number | null;
        };
        Update: {
          advisory?: boolean;
          carried_from_finding_id?: string | null;
          citation?: Json | null;
          confidence?: number;
          evidence_frame_id?: string | null;
          evidence_status?: string | null;
          evidence_text?: string | null;
          evidence_type?: Database["public"]["Enums"]["evidence_type"];
          explanation_ar?: string | null;
          explanation_en?: string | null;
          finding_type?: string | null;
          fix_ar?: string | null;
          fix_en?: string | null;
          id?: string;
          location?: Json | null;
          missing_information_ar?: string | null;
          resolved_in_submission_id?: string | null;
          rule_code?: string;
          rule_draft?: boolean;
          rule_id?: string | null;
          run_id?: string;
          severity?: Database["public"]["Enums"]["severity"];
          source?: Database["public"]["Enums"]["finding_source"];
          status?: string;
          submission_id?: string;
          t_end?: number | null;
          t_start?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "findings_carried_from_finding_id_fkey";
            columns: ["carried_from_finding_id"];
            isOneToOne: false;
            referencedRelation: "findings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "findings_evidence_frame_id_fkey";
            columns: ["evidence_frame_id"];
            isOneToOne: false;
            referencedRelation: "frames";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "findings_resolved_in_submission_id_fkey";
            columns: ["resolved_in_submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "findings_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "rules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "findings_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "analysis_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "findings_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      frames: {
        Row: {
          asset_id: string | null;
          blurred: boolean;
          id: string;
          image_path: string | null;
          ocr_text: string | null;
          page_no: number | null;
          submission_id: string;
          t_seconds: number;
          text_source: string | null;
        };
        ComputedFields: never;
        Insert: {
          asset_id?: string | null;
          blurred?: boolean;
          id?: string;
          image_path?: string | null;
          ocr_text?: string | null;
          page_no?: number | null;
          submission_id: string;
          t_seconds: number;
          text_source?: string | null;
        };
        Update: {
          asset_id?: string | null;
          blurred?: boolean;
          id?: string;
          image_path?: string | null;
          ocr_text?: string | null;
          page_no?: number | null;
          submission_id?: string;
          t_seconds?: number;
          text_source?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "frames_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "submission_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "frames_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      internal_rule_versions: {
        Row: {
          approved_at: string;
          approved_by: string;
          category: string | null;
          code: string;
          edited_at: string | null;
          edited_by: string | null;
          id: string;
          instruction_ar: string;
          org_id: string;
          rule_id: string;
          severity: string;
          title_ar: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          approved_at: string;
          approved_by: string;
          category?: string | null;
          code: string;
          edited_at?: string | null;
          edited_by?: string | null;
          id?: string;
          instruction_ar: string;
          org_id: string;
          rule_id: string;
          severity: string;
          title_ar: string;
          version: number;
        };
        Update: {
          approved_at?: string;
          approved_by?: string;
          category?: string | null;
          code?: string;
          edited_at?: string | null;
          edited_by?: string | null;
          id?: string;
          instruction_ar?: string;
          org_id?: string;
          rule_id?: string;
          severity?: string;
          title_ar?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "internal_rule_versions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_rule_versions_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "internal_rules";
            referencedColumns: ["id"];
          },
        ];
      };
      internal_rules: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          category: string;
          code: string;
          created_at: string;
          edited_at: string | null;
          edited_by: string | null;
          guideline_id: string | null;
          id: string;
          instruction_ar: string;
          org_id: string;
          severity: string;
          source: string;
          status: string;
          title_ar: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          category?: string;
          code: string;
          created_at?: string;
          edited_at?: string | null;
          edited_by?: string | null;
          guideline_id?: string | null;
          id?: string;
          instruction_ar: string;
          org_id: string;
          severity?: string;
          source: string;
          status?: string;
          title_ar: string;
          version?: number;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          category?: string;
          code?: string;
          created_at?: string;
          edited_at?: string | null;
          edited_by?: string | null;
          guideline_id?: string | null;
          id?: string;
          instruction_ar?: string;
          org_id?: string;
          severity?: string;
          source?: string;
          status?: string;
          title_ar?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "internal_rules_guideline_id_fkey";
            columns: ["guideline_id"];
            isOneToOne: false;
            referencedRelation: "brand_guidelines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_rules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          created_at: string;
          emailed_at: string | null;
          id: string;
          kind: string;
          payload: NonNullable<Json>;
          read_at: string | null;
          submission_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emailed_at?: string | null;
          id?: string;
          kind: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          submission_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          emailed_at?: string | null;
          id?: string;
          kind?: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          submission_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      org_invites: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string;
          org_id: string;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["org_role"];
          token: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by: string;
          org_id: string;
          revoked_at?: string | null;
          role: Database["public"]["Enums"]["org_role"];
          token?: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string;
          org_id?: string;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["org_role"];
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_invites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      org_members: {
        Row: {
          access_status: string;
          can_accept_risk: boolean;
          created_at: string;
          display_name: string | null;
          email: string | null;
          org_id: string;
          partner_link_id: string | null;
          role: Database["public"]["Enums"]["org_role"];
          terms_accepted_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_status?: string;
          can_accept_risk?: boolean;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          org_id: string;
          partner_link_id?: string | null;
          role: Database["public"]["Enums"]["org_role"];
          terms_accepted_at?: string | null;
          user_id: string;
        };
        Update: {
          access_status?: string;
          can_accept_risk?: boolean;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          org_id?: string;
          partner_link_id?: string | null;
          role?: Database["public"]["Enums"]["org_role"];
          terms_accepted_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      org_rule_overrides: {
        Row: {
          applicability_patch: NonNullable<Json>;
          archived_at: string | null;
          created_at: string;
          created_by: string;
          id: string;
          org_id: string;
          reason: string;
          rule_code: string;
        };
        ComputedFields: never;
        Insert: {
          applicability_patch: NonNullable<Json>;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          org_id: string;
          reason: string;
          rule_code: string;
        };
        Update: {
          applicability_patch?: NonNullable<Json>;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          org_id?: string;
          reason?: string;
          rule_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_rule_overrides_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      org_rule_packs: {
        Row: {
          enabled: boolean;
          include_draft_rules: boolean;
          org_id: string;
          pack_code: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          include_draft_rules?: boolean;
          org_id: string;
          pack_code: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          enabled?: boolean;
          include_draft_rules?: boolean;
          org_id?: string;
          pack_code?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "org_rule_packs_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "org_rule_packs_pack_code_fkey";
            columns: ["pack_code"];
            isOneToOne: false;
            referencedRelation: "rule_packs";
            referencedColumns: ["code"];
          },
        ];
      };
      org_settings: {
        Row: {
          brand_aliases: string[];
          business_holidays: string[];
          features: NonNullable<Json>;
          hide_comments_from_external: boolean;
          media_retention: NonNullable<Json>;
          org_id: string;
          require_reviewer_responses: boolean;
          require_uploader_responses: boolean;
          review_sla_business_days: number;
          sector: string | null;
          self_approval_blocked_packs: string[];
          updated_at: string;
          updated_by: string | null;
          weekend_days: number[];
        };
        ComputedFields: never;
        Insert: {
          brand_aliases?: string[];
          business_holidays?: string[];
          features?: NonNullable<Json>;
          hide_comments_from_external?: boolean;
          media_retention?: NonNullable<Json>;
          org_id: string;
          require_reviewer_responses?: boolean;
          require_uploader_responses?: boolean;
          review_sla_business_days?: number;
          sector?: string | null;
          self_approval_blocked_packs?: string[];
          updated_at?: string;
          updated_by?: string | null;
          weekend_days?: number[];
        };
        Update: {
          brand_aliases?: string[];
          business_holidays?: string[];
          features?: NonNullable<Json>;
          hide_comments_from_external?: boolean;
          media_retention?: NonNullable<Json>;
          org_id?: string;
          require_reviewer_responses?: boolean;
          require_uploader_responses?: boolean;
          review_sla_business_days?: number;
          sector?: string | null;
          self_approval_blocked_packs?: string[];
          updated_at?: string;
          updated_by?: string | null;
          weekend_days?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "org_settings_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      partner_links: {
        Row: {
          active: boolean;
          allowed_channels: string[];
          allowed_communication_types: string[];
          allowed_partner_ids: string[];
          allowed_product_ids: string[];
          campaign_id: string | null;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          instructions_ar: string | null;
          intro_ar: string | null;
          label: string;
          max_active_submissions: number;
          org_id: string;
          rotated_at: string | null;
          terms_ar: string;
          token_hash: string;
          partner_link_payload: Json | null;
        };
        ComputedFields: "partner_link_payload";
        Insert: {
          active?: boolean;
          allowed_channels?: string[];
          allowed_communication_types?: string[];
          allowed_partner_ids?: string[];
          allowed_product_ids?: string[];
          campaign_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          instructions_ar?: string | null;
          intro_ar?: string | null;
          label: string;
          max_active_submissions?: number;
          org_id: string;
          rotated_at?: string | null;
          terms_ar: string;
          token_hash: string;
        };
        Update: {
          active?: boolean;
          allowed_channels?: string[];
          allowed_communication_types?: string[];
          allowed_partner_ids?: string[];
          allowed_product_ids?: string[];
          campaign_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          instructions_ar?: string | null;
          intro_ar?: string | null;
          label?: string;
          max_active_submissions?: number;
          org_id?: string;
          rotated_at?: string | null;
          terms_ar?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_links_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_links_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      personal_workspaces: {
        Row: {
          created_at: string;
          default_authorities: string[];
          display_name: string | null;
          expires_at: string | null;
          is_demo: boolean;
          purged_at: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_authorities?: string[];
          display_name?: string | null;
          expires_at?: string | null;
          is_demo?: boolean;
          purged_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          default_authorities?: string[];
          display_name?: string | null;
          expires_at?: string | null;
          is_demo?: boolean;
          purged_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          audience: string | null;
          contact_sales: boolean;
          features: NonNullable<Json>;
          id: string;
          is_public: boolean;
          limits: NonNullable<Json>;
          max_batch: number;
          max_clip_seconds: number;
          monthly_checks: number;
          name_ar: string;
          name_en: string;
          orgs_allowed: boolean;
          price_monthly_sar: number | null;
          price_yearly_sar: number | null;
          seats: number | null;
          sort: number;
          tagline_ar: string | null;
          tagline_en: string | null;
        };
        ComputedFields: never;
        Insert: {
          audience?: string | null;
          contact_sales?: boolean;
          features?: NonNullable<Json>;
          id: string;
          is_public?: boolean;
          limits?: NonNullable<Json>;
          max_batch: number;
          max_clip_seconds?: number;
          monthly_checks: number;
          name_ar: string;
          name_en: string;
          orgs_allowed?: boolean;
          price_monthly_sar?: number | null;
          price_yearly_sar?: number | null;
          seats?: number | null;
          sort?: number;
          tagline_ar?: string | null;
          tagline_en?: string | null;
        };
        Update: {
          audience?: string | null;
          contact_sales?: boolean;
          features?: NonNullable<Json>;
          id?: string;
          is_public?: boolean;
          limits?: NonNullable<Json>;
          max_batch?: number;
          max_clip_seconds?: number;
          monthly_checks?: number;
          name_ar?: string;
          name_en?: string;
          orgs_allowed?: boolean;
          price_monthly_sar?: number | null;
          price_yearly_sar?: number | null;
          seats?: number | null;
          sort?: number;
          tagline_ar?: string | null;
          tagline_en?: string | null;
        };
        Relationships: [];
      };
      preset_auto_apply: {
        Row: {
          id: string;
          market: string;
          org_id: string;
          preset_id: string;
          product_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          market: string;
          org_id: string;
          preset_id: string;
          product_type?: string | null;
        };
        Update: {
          id?: string;
          market?: string;
          org_id?: string;
          preset_id?: string;
          product_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "preset_auto_apply_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "preset_auto_apply_preset_id_fkey";
            columns: ["preset_id"];
            isOneToOne: false;
            referencedRelation: "approval_presets";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          aliases: string[];
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          id: string;
          key_facts: NonNullable<Json>;
          name_ar: string;
          name_en: string | null;
          org_id: string;
          product_type: string;
          regulator: string;
          sector: string;
          status: string;
          supersedes_id: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          aliases?: string[];
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          key_facts?: NonNullable<Json>;
          name_ar: string;
          name_en?: string | null;
          org_id: string;
          product_type: string;
          regulator: string;
          sector: string;
          status?: string;
          supersedes_id?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          aliases?: string[];
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          key_facts?: NonNullable<Json>;
          name_ar?: string;
          name_en?: string | null;
          org_id?: string;
          product_type?: string;
          regulator?: string;
          sector?: string;
          status?: string;
          supersedes_id?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "products_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_supersedes_id_fkey";
            columns: ["supersedes_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          mawthooq_license_no: string | null;
          notify_email: boolean;
          plan_id: string;
          platforms: Database["public"]["Enums"]["platform"][];
          preferred_lang: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          mawthooq_license_no?: string | null;
          notify_email?: boolean;
          plan_id?: string;
          platforms?: Database["public"]["Enums"]["platform"][];
          preferred_lang?: string | null;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          mawthooq_license_no?: string | null;
          notify_email?: boolean;
          plan_id?: string;
          platforms?: Database["public"]["Enums"]["platform"][];
          preferred_lang?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      promotion_claims: {
        Row: {
          claim_id: string;
          link_source: string;
          linked_at: string;
          linked_by: string | null;
          promotion_id: string;
        };
        ComputedFields: never;
        Insert: {
          claim_id: string;
          link_source: string;
          linked_at?: string;
          linked_by?: string | null;
          promotion_id: string;
        };
        Update: {
          claim_id?: string;
          link_source?: string;
          linked_at?: string;
          linked_by?: string | null;
          promotion_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "promotion_claims_claim_id_fkey";
            columns: ["claim_id"];
            isOneToOne: false;
            referencedRelation: "claims";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_claims_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
        ];
      };
      promotion_review_steps: {
        Row: {
          assignee_ids: string[];
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_id: string | null;
          flow_no: number;
          fresh_required: boolean;
          id: string;
          label_ar: string;
          mode: string;
          preset_id: string | null;
          preset_version: number;
          promotion_id: string;
          role: Database["public"]["Enums"]["org_role"] | null;
          status: string;
          step_no: number;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_ids?: string[];
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_id?: string | null;
          flow_no: number;
          fresh_required?: boolean;
          id?: string;
          label_ar: string;
          mode: string;
          preset_id?: string | null;
          preset_version: number;
          promotion_id: string;
          role?: Database["public"]["Enums"]["org_role"] | null;
          status: string;
          step_no: number;
          submission_id: string;
        };
        Update: {
          assignee_ids?: string[];
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_id?: string | null;
          flow_no?: number;
          fresh_required?: boolean;
          id?: string;
          label_ar?: string;
          mode?: string;
          preset_id?: string | null;
          preset_version?: number;
          promotion_id?: string;
          role?: Database["public"]["Enums"]["org_role"] | null;
          status?: string;
          step_no?: number;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "promotion_review_steps_decision_id_fkey";
            columns: ["decision_id"];
            isOneToOne: false;
            referencedRelation: "review_decisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_review_steps_preset_id_fkey";
            columns: ["preset_id"];
            isOneToOne: false;
            referencedRelation: "approval_presets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_review_steps_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_review_steps_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      promotions: {
        Row: {
          approved_at: string | null;
          approved_version_id: string | null;
          assigned_reviewer_id: string | null;
          audience: string[];
          campaign_id: string | null;
          caption: string | null;
          channels: string[];
          communication_type: Database["public"]["Enums"]["communication_type"];
          created_at: string;
          creator_license_checked_at: string | null;
          creator_license_checked_by: string | null;
          creator_license_no: string | null;
          creator_license_note: string | null;
          creator_license_status: string;
          current_version_id: string | null;
          deadline_at: string | null;
          distribution: string | null;
          escalated_to: string | null;
          evergreen: boolean;
          first_decision_at: string | null;
          id: string;
          is_demo: boolean;
          is_paid: boolean | null;
          market: string;
          next_review_at: string | null;
          org_id: string | null;
          owner_id: string | null;
          partner_link_id: string | null;
          product_id: string | null;
          published_at: string | null;
          regulator_notice_at: string | null;
          review_status: Database["public"]["Enums"]["promotion_review_status"];
          reviewer_notes: string | null;
          risk_acceptor_id: string | null;
          risk_from_status: Database["public"]["Enums"]["promotion_review_status"] | null;
          sector: string | null;
          selected_authorities: string[] | null;
          submitted_at: string | null;
          tags: string[];
          taken_down_at: string | null;
          title: string;
          updated_at: string;
          upload_type: string;
          variation_group_id: string | null;
          withdrawal_due_at: string | null;
          withdrawal_reason: string | null;
          withdrawn_at: string | null;
          condition_decider: boolean | null;
          condition_uploader_side: boolean | null;
          lifecycle_can_edit: boolean | null;
        };
        ComputedFields: "condition_decider" | "condition_uploader_side" | "lifecycle_can_edit";
        Insert: {
          approved_at?: string | null;
          approved_version_id?: string | null;
          assigned_reviewer_id?: string | null;
          audience?: string[];
          campaign_id?: string | null;
          caption?: string | null;
          channels?: string[];
          communication_type?: Database["public"]["Enums"]["communication_type"];
          created_at?: string;
          creator_license_checked_at?: string | null;
          creator_license_checked_by?: string | null;
          creator_license_no?: string | null;
          creator_license_note?: string | null;
          creator_license_status?: string;
          current_version_id?: string | null;
          deadline_at?: string | null;
          distribution?: string | null;
          escalated_to?: string | null;
          evergreen?: boolean;
          first_decision_at?: string | null;
          id?: string;
          is_demo?: boolean;
          is_paid?: boolean | null;
          market?: string;
          next_review_at?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          partner_link_id?: string | null;
          product_id?: string | null;
          published_at?: string | null;
          regulator_notice_at?: string | null;
          review_status?: Database["public"]["Enums"]["promotion_review_status"];
          reviewer_notes?: string | null;
          risk_acceptor_id?: string | null;
          risk_from_status?: Database["public"]["Enums"]["promotion_review_status"] | null;
          sector?: string | null;
          selected_authorities?: string[] | null;
          submitted_at?: string | null;
          tags?: string[];
          taken_down_at?: string | null;
          title: string;
          updated_at?: string;
          upload_type?: string;
          variation_group_id?: string | null;
          withdrawal_due_at?: string | null;
          withdrawal_reason?: string | null;
          withdrawn_at?: string | null;
        };
        Update: {
          approved_at?: string | null;
          approved_version_id?: string | null;
          assigned_reviewer_id?: string | null;
          audience?: string[];
          campaign_id?: string | null;
          caption?: string | null;
          channels?: string[];
          communication_type?: Database["public"]["Enums"]["communication_type"];
          created_at?: string;
          creator_license_checked_at?: string | null;
          creator_license_checked_by?: string | null;
          creator_license_no?: string | null;
          creator_license_note?: string | null;
          creator_license_status?: string;
          current_version_id?: string | null;
          deadline_at?: string | null;
          distribution?: string | null;
          escalated_to?: string | null;
          evergreen?: boolean;
          first_decision_at?: string | null;
          id?: string;
          is_demo?: boolean;
          is_paid?: boolean | null;
          market?: string;
          next_review_at?: string | null;
          org_id?: string | null;
          owner_id?: string | null;
          partner_link_id?: string | null;
          product_id?: string | null;
          published_at?: string | null;
          regulator_notice_at?: string | null;
          review_status?: Database["public"]["Enums"]["promotion_review_status"];
          reviewer_notes?: string | null;
          risk_acceptor_id?: string | null;
          risk_from_status?: Database["public"]["Enums"]["promotion_review_status"] | null;
          sector?: string | null;
          selected_authorities?: string[] | null;
          submitted_at?: string | null;
          tags?: string[];
          taken_down_at?: string | null;
          title?: string;
          updated_at?: string;
          upload_type?: string;
          variation_group_id?: string | null;
          withdrawal_due_at?: string | null;
          withdrawal_reason?: string | null;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "promotions_approved_version_fk";
            columns: ["approved_version_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotions_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotions_current_version_fk";
            columns: ["current_version_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotions_partner_link_id_fkey";
            columns: ["partner_link_id"];
            isOneToOne: false;
            referencedRelation: "partner_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotions_product_fk";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      regulatory_sources: {
        Row: {
          authority: string;
          id: string;
          identifiers: string | null;
          notes: string | null;
          research_note_ar: string | null;
          status: string;
          title_ar: string;
          title_en: string | null;
          url: string;
          verification: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          authority: string;
          id: string;
          identifiers?: string | null;
          notes?: string | null;
          research_note_ar?: string | null;
          status: string;
          title_ar: string;
          title_en?: string | null;
          url: string;
          verification: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          authority?: string;
          id?: string;
          identifiers?: string | null;
          notes?: string | null;
          research_note_ar?: string | null;
          status?: string;
          title_ar?: string;
          title_en?: string | null;
          url?: string;
          verification?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [];
      };
      rejection_reasons: {
        Row: {
          archived: boolean;
          id: string;
          is_default: boolean;
          is_other: boolean;
          kind: string;
          label_ar: string;
          label_en: string;
          org_id: string | null;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          archived?: boolean;
          id?: string;
          is_default?: boolean;
          is_other?: boolean;
          kind: string;
          label_ar: string;
          label_en: string;
          org_id?: string | null;
          sort_order?: number;
        };
        Update: {
          archived?: boolean;
          id?: string;
          is_default?: boolean;
          is_other?: boolean;
          kind?: string;
          label_ar?: string;
          label_en?: string;
          org_id?: string | null;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "rejection_reasons_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      review_decisions: {
        Row: {
          actor_id: string;
          actor_role: string;
          asset_sha256: string;
          comment: string | null;
          condition_ar: string | null;
          created_at: string;
          decision: string;
          findings_snapshot: NonNullable<Json>;
          from_status: Database["public"]["Enums"]["promotion_review_status"];
          hash: string;
          id: string;
          prev_hash: string | null;
          promotion_id: string;
          reason_ids: string[];
          reason_other: string | null;
          rulebook_version_id: string | null;
          step_id: string | null;
          submission_id: string;
          to_status: Database["public"]["Enums"]["promotion_review_status"];
          decision_payload: Json | null;
        };
        ComputedFields: "decision_payload";
        Insert: {
          actor_id: string;
          actor_role: string;
          asset_sha256: string;
          comment?: string | null;
          condition_ar?: string | null;
          created_at?: string;
          decision: string;
          findings_snapshot: NonNullable<Json>;
          from_status: Database["public"]["Enums"]["promotion_review_status"];
          hash: string;
          id?: string;
          prev_hash?: string | null;
          promotion_id: string;
          reason_ids?: string[];
          reason_other?: string | null;
          rulebook_version_id?: string | null;
          step_id?: string | null;
          submission_id: string;
          to_status: Database["public"]["Enums"]["promotion_review_status"];
        };
        Update: {
          actor_id?: string;
          actor_role?: string;
          asset_sha256?: string;
          comment?: string | null;
          condition_ar?: string | null;
          created_at?: string;
          decision?: string;
          findings_snapshot?: NonNullable<Json>;
          from_status?: Database["public"]["Enums"]["promotion_review_status"];
          hash?: string;
          id?: string;
          prev_hash?: string | null;
          promotion_id?: string;
          reason_ids?: string[];
          reason_other?: string | null;
          rulebook_version_id?: string | null;
          step_id?: string | null;
          submission_id?: string;
          to_status?: Database["public"]["Enums"]["promotion_review_status"];
        };
        Relationships: [
          {
            foreignKeyName: "review_decisions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "review_decisions_step_id_fkey";
            columns: ["step_id"];
            isOneToOne: false;
            referencedRelation: "promotion_review_steps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "review_decisions_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      review_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          from_status: string | null;
          id: number;
          org_id: string | null;
          payload: NonNullable<Json>;
          promotion_id: string;
          submission_id: string | null;
          to_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          from_status?: string | null;
          id?: never;
          org_id?: string | null;
          payload?: NonNullable<Json>;
          promotion_id: string;
          submission_id?: string | null;
          to_status?: string | null;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          from_status?: string | null;
          id?: never;
          org_id?: string | null;
          payload?: NonNullable<Json>;
          promotion_id?: string;
          submission_id?: string | null;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "review_events_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "review_events_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      rule_checks: {
        Row: {
          created_at: string;
          finding_ids: string[];
          id: number;
          outcome: string;
          reason_code: string | null;
          rule_id: string;
          run_id: string;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          finding_ids?: string[];
          id?: never;
          outcome: string;
          reason_code?: string | null;
          rule_id: string;
          run_id: string;
          submission_id: string;
        };
        Update: {
          created_at?: string;
          finding_ids?: string[];
          id?: never;
          outcome?: string;
          reason_code?: string | null;
          rule_id?: string;
          run_id?: string;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rule_checks_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "rules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rule_checks_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "analysis_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rule_checks_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      rule_mappings: {
        Row: {
          classification: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: number;
          new_code: string;
          note: string | null;
          official_evidence: string | null;
          old_code: string;
          similarity: number | null;
          status: string;
          verified_against: string | null;
          verified_classification: string | null;
          verified_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          classification: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: never;
          new_code: string;
          note?: string | null;
          official_evidence?: string | null;
          old_code: string;
          similarity?: number | null;
          status?: string;
          verified_against?: string | null;
          verified_classification?: string | null;
          verified_on?: string | null;
        };
        Update: {
          classification?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: never;
          new_code?: string;
          note?: string | null;
          official_evidence?: string | null;
          old_code?: string;
          similarity?: number | null;
          status?: string;
          verified_against?: string | null;
          verified_classification?: string | null;
          verified_on?: string | null;
        };
        Relationships: [];
      };
      rule_packs: {
        Row: {
          always_enabled: boolean;
          authority: string;
          code: string;
          default_sectors: string[];
          description_ar: string | null;
          enabled_by_default: boolean;
          name_ar: string;
          name_en: string;
        };
        ComputedFields: never;
        Insert: {
          always_enabled?: boolean;
          authority: string;
          code: string;
          default_sectors?: string[];
          description_ar?: string | null;
          enabled_by_default?: boolean;
          name_ar: string;
          name_en: string;
        };
        Update: {
          always_enabled?: boolean;
          authority?: string;
          code?: string;
          default_sectors?: string[];
          description_ar?: string | null;
          enabled_by_default?: boolean;
          name_ar?: string;
          name_en?: string;
        };
        Relationships: [];
      };
      rule_source_verifications: {
        Row: {
          action: string | null;
          advisory_eligible: boolean | null;
          article_ref: string | null;
          batch: string | null;
          change_kind: string;
          document_page: number | null;
          effective_date: string | null;
          evidence: string | null;
          id: number;
          legal_review: string | null;
          link_status: string | null;
          notes: string | null;
          original_url: string | null;
          previous_additional_citations: Json | null;
          previous_article_ref: string | null;
          previous_review_state: string | null;
          previous_source_url: string | null;
          recorded_at: string;
          recorded_by: string;
          review_state: string | null;
          rule_code: string;
          rule_id: string;
          rulebook_version_id: string | null;
          source_title: string | null;
          source_url: string | null;
          source_version: string | null;
          verification: string;
          verified_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          action?: string | null;
          advisory_eligible?: boolean | null;
          article_ref?: string | null;
          batch?: string | null;
          change_kind: string;
          document_page?: number | null;
          effective_date?: string | null;
          evidence?: string | null;
          id?: never;
          legal_review?: string | null;
          link_status?: string | null;
          notes?: string | null;
          original_url?: string | null;
          previous_additional_citations?: Json | null;
          previous_article_ref?: string | null;
          previous_review_state?: string | null;
          previous_source_url?: string | null;
          recorded_at?: string;
          recorded_by: string;
          review_state?: string | null;
          rule_code: string;
          rule_id: string;
          rulebook_version_id?: string | null;
          source_title?: string | null;
          source_url?: string | null;
          source_version?: string | null;
          verification: string;
          verified_url?: string | null;
        };
        Update: {
          action?: string | null;
          advisory_eligible?: boolean | null;
          article_ref?: string | null;
          batch?: string | null;
          change_kind?: string;
          document_page?: number | null;
          effective_date?: string | null;
          evidence?: string | null;
          id?: never;
          legal_review?: string | null;
          link_status?: string | null;
          notes?: string | null;
          original_url?: string | null;
          previous_additional_citations?: Json | null;
          previous_article_ref?: string | null;
          previous_review_state?: string | null;
          previous_source_url?: string | null;
          recorded_at?: string;
          recorded_by?: string;
          review_state?: string | null;
          rule_code?: string;
          rule_id?: string;
          rulebook_version_id?: string | null;
          source_title?: string | null;
          source_url?: string | null;
          source_version?: string | null;
          verification?: string;
          verified_url?: string | null;
        };
        Relationships: [];
      };
      rulebook_versions: {
        Row: {
          changelog: string | null;
          created_at: string;
          created_by: string | null;
          effective_from: string | null;
          id: string;
          is_active: boolean;
          notes: string | null;
          published_at: string | null;
          status: string;
          version_label: string;
        };
        ComputedFields: never;
        Insert: {
          changelog?: string | null;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string | null;
          id?: string;
          is_active?: boolean;
          notes?: string | null;
          published_at?: string | null;
          status?: string;
          version_label: string;
        };
        Update: {
          changelog?: string | null;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string | null;
          id?: string;
          is_active?: boolean;
          notes?: string | null;
          published_at?: string | null;
          status?: string;
          version_label?: string;
        };
        Relationships: [];
      };
      rules: {
        Row: {
          additional_citations: NonNullable<Json>;
          applicability: NonNullable<Json>;
          applicability_ar: string | null;
          applies_to_categories: Database["public"]["Enums"]["product_category"][];
          article_ref: string | null;
          category: Database["public"]["Enums"]["rule_category"];
          change_reason: string | null;
          check_kind: string | null;
          check_mode: string | null;
          check_type: Database["public"]["Enums"]["check_type"];
          citation_scope: string | null;
          code: string;
          content_triggers: string[];
          csv_activation_status: string | null;
          default_severity: Database["public"]["Enums"]["severity"];
          description_ar: string;
          description_en: string;
          deterministic_check: string | null;
          evidence_policy_ar: string | null;
          finding_type_on_fail: string | null;
          id: string;
          is_active: boolean;
          legal_reviewed_at: string | null;
          legal_reviewed_by: string | null;
          legal_status: string;
          llm_instructions: string;
          official_text_ar: string | null;
          pack: string | null;
          possible_duplicate_of: string | null;
          regulatory_source_id: string | null;
          review_state: string;
          rulebook_version_id: string;
          source_advisory_candidate: boolean;
          source_date: string | null;
          source_document_page: number | null;
          source_effective_date: string | null;
          source_evidence: string | null;
          source_link_status: string;
          source_name: string;
          source_name_en: string | null;
          source_original_url: string | null;
          source_title: string | null;
          source_url: string;
          source_verification: string;
          source_verification_notes: string | null;
          source_verified: boolean;
          source_verified_at: string | null;
          source_verified_url: string | null;
          source_version: string | null;
          summary_ar: string | null;
          summary_en: string | null;
          supersedes_rule_id: string | null;
          title_ar: string;
          title_en: string;
        };
        ComputedFields: never;
        Insert: {
          additional_citations?: NonNullable<Json>;
          applicability?: NonNullable<Json>;
          applicability_ar?: string | null;
          applies_to_categories?: Database["public"]["Enums"]["product_category"][];
          article_ref?: string | null;
          category: Database["public"]["Enums"]["rule_category"];
          change_reason?: string | null;
          check_kind?: string | null;
          check_mode?: string | null;
          check_type: Database["public"]["Enums"]["check_type"];
          citation_scope?: never;
          code: string;
          content_triggers?: string[];
          csv_activation_status?: string | null;
          default_severity: Database["public"]["Enums"]["severity"];
          description_ar: string;
          description_en: string;
          deterministic_check?: string | null;
          evidence_policy_ar?: string | null;
          finding_type_on_fail?: string | null;
          id?: string;
          is_active?: boolean;
          legal_reviewed_at?: string | null;
          legal_reviewed_by?: string | null;
          legal_status?: string;
          llm_instructions: string;
          official_text_ar?: string | null;
          pack?: string | null;
          possible_duplicate_of?: string | null;
          regulatory_source_id?: string | null;
          review_state?: string;
          rulebook_version_id: string;
          source_advisory_candidate?: boolean;
          source_date?: string | null;
          source_document_page?: number | null;
          source_effective_date?: string | null;
          source_evidence?: string | null;
          source_link_status?: string;
          source_name: string;
          source_name_en?: string | null;
          source_original_url?: string | null;
          source_title?: string | null;
          source_url: string;
          source_verification?: string;
          source_verification_notes?: string | null;
          source_verified?: boolean;
          source_verified_at?: string | null;
          source_verified_url?: string | null;
          source_version?: string | null;
          summary_ar?: string | null;
          summary_en?: string | null;
          supersedes_rule_id?: string | null;
          title_ar: string;
          title_en: string;
        };
        Update: {
          additional_citations?: NonNullable<Json>;
          applicability?: NonNullable<Json>;
          applicability_ar?: string | null;
          applies_to_categories?: Database["public"]["Enums"]["product_category"][];
          article_ref?: string | null;
          category?: Database["public"]["Enums"]["rule_category"];
          change_reason?: string | null;
          check_kind?: string | null;
          check_mode?: string | null;
          check_type?: Database["public"]["Enums"]["check_type"];
          citation_scope?: never;
          code?: string;
          content_triggers?: string[];
          csv_activation_status?: string | null;
          default_severity?: Database["public"]["Enums"]["severity"];
          description_ar?: string;
          description_en?: string;
          deterministic_check?: string | null;
          evidence_policy_ar?: string | null;
          finding_type_on_fail?: string | null;
          id?: string;
          is_active?: boolean;
          legal_reviewed_at?: string | null;
          legal_reviewed_by?: string | null;
          legal_status?: string;
          llm_instructions?: string;
          official_text_ar?: string | null;
          pack?: string | null;
          possible_duplicate_of?: string | null;
          regulatory_source_id?: string | null;
          review_state?: string;
          rulebook_version_id?: string;
          source_advisory_candidate?: boolean;
          source_date?: string | null;
          source_document_page?: number | null;
          source_effective_date?: string | null;
          source_evidence?: string | null;
          source_link_status?: string;
          source_name?: string;
          source_name_en?: string | null;
          source_original_url?: string | null;
          source_title?: string | null;
          source_url?: string;
          source_verification?: string;
          source_verification_notes?: string | null;
          source_verified?: boolean;
          source_verified_at?: string | null;
          source_verified_url?: string | null;
          source_version?: string | null;
          summary_ar?: string | null;
          summary_en?: string | null;
          supersedes_rule_id?: string | null;
          title_ar?: string;
          title_en?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rules_pack_fkey";
            columns: ["pack"];
            isOneToOne: false;
            referencedRelation: "rule_packs";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "rules_regulatory_source_id_fkey";
            columns: ["regulatory_source_id"];
            isOneToOne: false;
            referencedRelation: "regulatory_sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rules_rulebook_version_id_fkey";
            columns: ["rulebook_version_id"];
            isOneToOne: false;
            referencedRelation: "rulebook_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rules_supersedes_rule_id_fkey";
            columns: ["supersedes_rule_id"];
            isOneToOne: false;
            referencedRelation: "rules";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_views: {
        Row: {
          created_at: string;
          filters: NonNullable<Json>;
          id: string;
          name: string;
          org_id: string | null;
          owner_id: string;
          scope: string;
          shared: boolean;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          filters: NonNullable<Json>;
          id?: string;
          name: string;
          org_id?: string | null;
          owner_id?: string;
          scope: string;
          shared?: boolean;
        };
        Update: {
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          name?: string;
          org_id?: string | null;
          owner_id?: string;
          scope?: string;
          shared?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "saved_views_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      self_approval_rules: {
        Row: {
          active: boolean;
          ai_requirement: string;
          channels: string[];
          created_at: string;
          created_by: string | null;
          id: string;
          markets: string[];
          name: string;
          org_id: string;
          product_types: string[];
          roles: Database["public"]["Enums"]["org_role"][];
          user_ids: string[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          ai_requirement?: string;
          channels?: string[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          markets?: string[];
          name: string;
          org_id: string;
          product_types?: string[];
          roles?: Database["public"]["Enums"]["org_role"][];
          user_ids?: string[];
        };
        Update: {
          active?: boolean;
          ai_requirement?: string;
          channels?: string[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          markets?: string[];
          name?: string;
          org_id?: string;
          product_types?: string[];
          roles?: Database["public"]["Enums"]["org_role"][];
          user_ids?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "self_approval_rules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      share_links: {
        Row: {
          created_at: string;
          created_by: string;
          expires_at: string;
          id: string;
          revoked_at: string | null;
          submission_id: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          expires_at: string;
          id?: string;
          revoked_at?: string | null;
          submission_id: string;
          token?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          id?: string;
          revoked_at?: string | null;
          submission_id?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "share_links_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      share_reviews: {
        Row: {
          comment: string | null;
          created_at: string;
          decision: string;
          id: string;
          reviewer_name: string;
          share_link_id: string;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment?: string | null;
          created_at?: string;
          decision: string;
          id?: string;
          reviewer_name: string;
          share_link_id: string;
          submission_id: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          decision?: string;
          id?: string;
          reviewer_name?: string;
          share_link_id?: string;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "share_reviews_share_link_id_fkey";
            columns: ["share_link_id"];
            isOneToOne: false;
            referencedRelation: "share_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "share_reviews_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      studio_drafts: {
        Row: {
          attempts: number;
          brief: NonNullable<Json>;
          campaign_id: string | null;
          created_at: string;
          created_by: string;
          error_code: string | null;
          id: string;
          mode: string;
          org_id: string | null;
          product_id: string | null;
          render_provider: string | null;
          result_promotion_id: string | null;
          result_submission_id: string | null;
          review: Json | null;
          script: Json | null;
          script_provider: string | null;
          source_promotion_id: string | null;
          status: string;
          updated_at: string;
          voice_provider: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          brief?: NonNullable<Json>;
          campaign_id?: string | null;
          created_at?: string;
          created_by?: string;
          error_code?: string | null;
          id?: string;
          mode?: string;
          org_id?: string | null;
          product_id?: string | null;
          render_provider?: string | null;
          result_promotion_id?: string | null;
          result_submission_id?: string | null;
          review?: Json | null;
          script?: Json | null;
          script_provider?: string | null;
          source_promotion_id?: string | null;
          status?: string;
          updated_at?: string;
          voice_provider?: string | null;
        };
        Update: {
          attempts?: number;
          brief?: NonNullable<Json>;
          campaign_id?: string | null;
          created_at?: string;
          created_by?: string;
          error_code?: string | null;
          id?: string;
          mode?: string;
          org_id?: string | null;
          product_id?: string | null;
          render_provider?: string | null;
          result_promotion_id?: string | null;
          result_submission_id?: string | null;
          review?: Json | null;
          script?: Json | null;
          script_provider?: string | null;
          source_promotion_id?: string | null;
          status?: string;
          updated_at?: string;
          voice_provider?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "studio_drafts_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "studio_drafts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "studio_drafts_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "studio_drafts_result_promotion_id_fkey";
            columns: ["result_promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "studio_drafts_result_submission_id_fkey";
            columns: ["result_submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "studio_drafts_source_promotion_id_fkey";
            columns: ["source_promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
        ];
      };
      submission_assets: {
        Row: {
          duration_s: number | null;
          file_path: string;
          height: number | null;
          id: string;
          kind: string;
          page_count: number | null;
          position: number;
          sha256: string;
          submission_id: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          duration_s?: number | null;
          file_path: string;
          height?: number | null;
          id?: string;
          kind: string;
          page_count?: number | null;
          position: number;
          sha256: string;
          submission_id: string;
          width?: number | null;
        };
        Update: {
          duration_s?: number | null;
          file_path?: string;
          height?: number | null;
          id?: string;
          kind?: string;
          page_count?: number | null;
          position?: number;
          sha256?: string;
          submission_id?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "submission_assets_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      submissions: {
        Row: {
          ai_used: boolean;
          analyzed_at: string | null;
          attempts: number;
          audio_path: string | null;
          audio_probe: Json | null;
          batch_id: string | null;
          campaign_id: string | null;
          caption: string;
          correction_job_id: string | null;
          created_at: string;
          current_step: Database["public"]["Enums"]["pipeline_step"];
          duration_seconds: number | null;
          error_message: string | null;
          file_path: string | null;
          has_written_contract: boolean;
          heartbeat_at: string | null;
          id: string;
          image_count: number;
          is_demo: boolean;
          is_paid_ad: boolean;
          kind: Database["public"]["Enums"]["submission_kind"];
          mawthooq_license_no: string | null;
          media_deleted_at: string | null;
          org_id: string | null;
          overall_status: Database["public"]["Enums"]["overall_status"] | null;
          parent_id: string | null;
          platform: Database["public"]["Enums"]["platform"];
          product_category: Database["public"]["Enums"]["product_category"];
          progress: number;
          promotion_id: string | null;
          sha256: string | null;
          status: Database["public"]["Enums"]["submission_status"];
          text_content: string | null;
          thumbnail_path: string | null;
          title: string | null;
          user_id: string | null;
          version_no: number | null;
        };
        ComputedFields: never;
        Insert: {
          ai_used?: boolean;
          analyzed_at?: string | null;
          attempts?: number;
          audio_path?: string | null;
          audio_probe?: Json | null;
          batch_id?: string | null;
          campaign_id?: string | null;
          caption?: string;
          correction_job_id?: string | null;
          created_at?: string;
          current_step?: Database["public"]["Enums"]["pipeline_step"];
          duration_seconds?: number | null;
          error_message?: string | null;
          file_path?: string | null;
          has_written_contract?: boolean;
          heartbeat_at?: string | null;
          id?: string;
          image_count?: number;
          is_demo?: boolean;
          is_paid_ad?: boolean;
          kind: Database["public"]["Enums"]["submission_kind"];
          mawthooq_license_no?: string | null;
          media_deleted_at?: string | null;
          org_id?: string | null;
          overall_status?: Database["public"]["Enums"]["overall_status"] | null;
          parent_id?: string | null;
          platform: Database["public"]["Enums"]["platform"];
          product_category: Database["public"]["Enums"]["product_category"];
          progress?: number;
          promotion_id?: string | null;
          sha256?: string | null;
          status?: Database["public"]["Enums"]["submission_status"];
          text_content?: string | null;
          thumbnail_path?: string | null;
          title?: string | null;
          user_id?: string | null;
          version_no?: number | null;
        };
        Update: {
          ai_used?: boolean;
          analyzed_at?: string | null;
          attempts?: number;
          audio_path?: string | null;
          audio_probe?: Json | null;
          batch_id?: string | null;
          campaign_id?: string | null;
          caption?: string;
          correction_job_id?: string | null;
          created_at?: string;
          current_step?: Database["public"]["Enums"]["pipeline_step"];
          duration_seconds?: number | null;
          error_message?: string | null;
          file_path?: string | null;
          has_written_contract?: boolean;
          heartbeat_at?: string | null;
          id?: string;
          image_count?: number;
          is_demo?: boolean;
          is_paid_ad?: boolean;
          kind?: Database["public"]["Enums"]["submission_kind"];
          mawthooq_license_no?: string | null;
          media_deleted_at?: string | null;
          org_id?: string | null;
          overall_status?: Database["public"]["Enums"]["overall_status"] | null;
          parent_id?: string | null;
          platform?: Database["public"]["Enums"]["platform"];
          product_category?: Database["public"]["Enums"]["product_category"];
          progress?: number;
          promotion_id?: string | null;
          sha256?: string | null;
          status?: Database["public"]["Enums"]["submission_status"];
          text_content?: string | null;
          thumbnail_path?: string | null;
          title?: string | null;
          user_id?: string | null;
          version_no?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "submissions_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_correction_job_id_fkey";
            columns: ["correction_job_id"];
            isOneToOne: false;
            referencedRelation: "correction_jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean;
          created_at: string;
          current_period_end: string;
          current_period_start: string;
          id: string;
          interval: string;
          org_id: string | null;
          plan_id: string;
          scheduled_interval: string | null;
          scheduled_plan_id: string | null;
          simulated: boolean;
          status: string;
          trial_ends_at: string | null;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end: string;
          current_period_start?: string;
          id?: string;
          interval?: string;
          org_id?: string | null;
          plan_id: string;
          scheduled_interval?: string | null;
          scheduled_plan_id?: string | null;
          simulated?: boolean;
          status: string;
          trial_ends_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string;
          current_period_start?: string;
          id?: string;
          interval?: string;
          org_id?: string | null;
          plan_id?: string;
          scheduled_interval?: string | null;
          scheduled_plan_id?: string | null;
          simulated?: boolean;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_scheduled_plan_id_fkey";
            columns: ["scheduled_plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      transcripts: {
        Row: {
          full_text: string;
          language: string | null;
          provider: string | null;
          requires_human_review: boolean;
          segments: NonNullable<Json>;
          submission_id: string;
          uncertain_segments: number | null;
        };
        ComputedFields: never;
        Insert: {
          full_text?: string;
          language?: string | null;
          provider?: string | null;
          requires_human_review?: boolean;
          segments?: NonNullable<Json>;
          submission_id: string;
          uncertain_segments?: number | null;
        };
        Update: {
          full_text?: string;
          language?: string | null;
          provider?: string | null;
          requires_human_review?: boolean;
          segments?: NonNullable<Json>;
          submission_id?: string;
          uncertain_segments?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "transcripts_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: true;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      webhook_deliveries: {
        Row: {
          attempts: number;
          created_at: string;
          delivered_at: string | null;
          endpoint_id: string;
          event: string;
          id: number;
          last_error: string | null;
          last_status_code: number | null;
          next_attempt_at: string;
          payload: NonNullable<Json>;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          delivered_at?: string | null;
          endpoint_id: string;
          event: string;
          id?: never;
          last_error?: string | null;
          last_status_code?: number | null;
          next_attempt_at?: string;
          payload: NonNullable<Json>;
          status?: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          delivered_at?: string | null;
          endpoint_id?: string;
          event?: string;
          id?: never;
          last_error?: string | null;
          last_status_code?: number | null;
          next_attempt_at?: string;
          payload?: NonNullable<Json>;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_endpoint_id_fkey";
            columns: ["endpoint_id"];
            isOneToOne: false;
            referencedRelation: "webhook_endpoints";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_endpoints: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          events: string[];
          id: string;
          kind: string;
          org_id: string;
          secret: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          events: string[];
          id?: string;
          kind: string;
          org_id: string;
          secret: string;
          url: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          events?: string[];
          id?: string;
          kind?: string;
          org_id?: string;
          secret?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      abort_accept_correction: { Args: { _id: string | null }; Returns: undefined };
      accept_org_invite: { Args: { _token: string | null }; Returns: string };
      accept_studio_draft: {
        Args: { _id: string | null; _promotion: string | null; _submission: string | null };
        Returns: undefined;
      };
      add_calibration_note: {
        Args: { _note: string | null; _rule_code: string | null };
        Returns: string;
      };
      add_comment: {
        Args: {
          _anchor?: Json | null;
          _body: string | null;
          _kind?: string | null;
          _links?: string[] | null;
          _mentions?: string[] | null;
          _parent?: string | null;
          _pid: string | null;
          _sid: string | null;
        };
        Returns: string;
      };
      admin_metrics: { Args: { _days?: number | null }; Returns: Json };
      ai_allowance: {
        Args: { _capability: string | null; _org: string | null; _user?: string | null };
        Returns: Json;
      };
      ai_limit: {
        Args: { _capability: string | null; _org: string | null; _user: string | null };
        Returns: number;
      };
      ai_plan_limit: {
        Args: { _capability: string | null; _org: string | null; _user: string | null };
        Returns: number;
      };
      ai_release_stale: { Args: Record<PropertyKey, never>; Returns: number };
      ai_reserve: {
        Args: {
          _capability: string | null;
          _demo_daily_cap?: number | null;
          _hourly_cap?: number | null;
          _org: string | null;
          _ref: string | null;
          _units?: number | null;
          _user: string | null;
        };
        Returns: Json;
      };
      ai_settle: {
        Args: {
          _attempts: number | null;
          _cost_usd: number | null;
          _duration_ms: number | null;
          _failure: string | null;
          _fallback: boolean | null;
          _model: string | null;
          _provider: string | null;
          _status: string | null;
          _tokens: Json | null;
          _trace: Json | null;
          _usage_id: number | null;
        };
        Returns: undefined;
      };
      ai_used: {
        Args: { _capability: string | null; _org: string | null; _user: string | null };
        Returns: number;
      };
      api_hash: { Args: { _key: string | null }; Returns: string };
      api_key_check: { Args: { _key: string | null; _limit?: number | null }; Returns: Json };
      approval_blockers: { Args: { _pid: string | null }; Returns: string[] };
      approve_internal_rule: { Args: { _id: string | null }; Returns: undefined };
      approve_product: { Args: { _id: string | null }; Returns: undefined };
      ar_token: { Args: { _w: string | null }; Returns: string };
      archive_approval_preset: { Args: { _id: string | null }; Returns: undefined };
      archive_claim: { Args: { _id: string | null }; Returns: undefined };
      archive_internal_rule: { Args: { _id: string | null }; Returns: undefined };
      archive_product: { Args: { _id: string | null }; Returns: undefined };
      archive_promotion: {
        Args: { _pid: string | null; _reason: string | null };
        Returns: undefined;
      };
      archive_rule_override: { Args: { _id: string | null }; Returns: undefined };
      assign_reviewer: { Args: { _pid: string | null; _user: string | null }; Returns: undefined };
      authority_coverage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          active_rules: number;
          advisory_rules: number;
          authority: string;
          draft_rules: number;
          in_force_sources: number;
          packs: Json;
        }[];
      };
      begin_accept_correction: {
        Args: { _edited: Json | null; _id: string | null };
        Returns: undefined;
      };
      billing_history: {
        Args: { _org?: string | null };
        Returns: {
          amount_sar: number;
          created_at: string;
          currency: string;
          id: string;
          invoice_no: string | null;
          kind: string;
          meta: NonNullable<Json>;
          status: string;
          subscription_id: string;
          total_sar: number;
          vat_sar: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "billing_events";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      billing_lifecycle: { Args: Record<PropertyKey, never>; Returns: Json };
      billing_record: {
        Args: {
          _amount: number | null;
          _kind: string | null;
          _meta: Json | null;
          _sub: string | null;
        };
        Returns: {
          amount_sar: number;
          created_at: string;
          currency: string;
          id: string;
          invoice_no: string | null;
          kind: string;
          meta: NonNullable<Json>;
          status: string;
          subscription_id: string;
          total_sar: number;
          vat_sar: number;
        };
        SetofOptions: {
          from: "*";
          to: "billing_events";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      billing_subject_guard: { Args: { _org: string | null }; Returns: undefined };
      business_days_between: {
        Args: { _from: string | null; _to: string | null; _weekend?: number[] | null };
        Returns: number;
      };
      c3_fix_rule_metadata: { Args: Record<PropertyKey, never>; Returns: undefined };
      calibration_report: { Args: { _from: string | null; _to: string | null }; Returns: Json };
      can_act_on_step: { Args: { _step: string | null }; Returns: Json };
      can_decide: { Args: { _pid: string | null }; Returns: Json };
      can_fix_promotion: { Args: { _pid: string | null }; Returns: Json };
      can_manage_internal_rules: { Args: { _org: string | null }; Returns: boolean };
      can_read_promotion: { Args: { _pid: string | null }; Returns: boolean };
      can_read_submission: { Args: { _sid: string | null }; Returns: boolean };
      can_self_approve: { Args: { _pid: string | null }; Returns: Json };
      can_submit: {
        Args: { _ack_failed?: boolean | null; _note?: string | null; _pid: string | null };
        Returns: Json;
      };
      can_use_studio: { Args: { _org: string | null }; Returns: boolean };
      cancel_correction_job: { Args: { _id: string | null }; Returns: undefined };
      cancel_draft_promotion: {
        Args: { _pid: string | null; _reason?: string | null };
        Returns: undefined;
      };
      cancel_submission: { Args: { _sid: string | null }; Returns: undefined };
      claim_add_from_finding: {
        Args: {
          _approve?: boolean | null;
          _finding: string | null;
          _name: string | null;
          _substantiation: Json | null;
          _text_ar: string | null;
        };
        Returns: string;
      };
      claims_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      comment_authors: { Args: { _pid: string | null }; Returns: Json };
      comment_participants: { Args: { _pid: string | null }; Returns: Json };
      complete_rereview: {
        Args: {
          _comment: string | null;
          _next_review: string | null;
          _pid: string | null;
          _still_valid: boolean | null;
        };
        Returns: string;
      };
      compute_report_hash: { Args: { _sid: string | null }; Returns: string };
      compute_report_hash_v1: { Args: { _sid: string | null }; Returns: string };
      compute_report_hash_v2: { Args: { _sid: string | null }; Returns: string };
      condition_decider: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          > | null;
        };
        Returns: boolean;
      };
      condition_uploader_side: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          > | null;
        };
        Returns: boolean;
      };
      create_api_key: {
        Args: {
          _days?: number | null;
          _name: string | null;
          _org: string | null;
          _scopes: string[] | null;
        };
        Returns: string;
      };
      create_correction_job: {
        Args: {
          _findings: string[] | null;
          _instructions: string | null;
          _key: string | null;
          _method: string | null;
          _pid: string | null;
          _preferences: Json | null;
        };
        Returns: string;
      };
      create_org_invite: {
        Args: {
          _email: string | null;
          _org: string | null;
          _role: Database["public"]["Enums"]["org_role"] | null;
        };
        Returns: string;
      };
      create_organization: { Args: { _name: string | null }; Returns: string };
      create_partner_link: {
        Args: {
          _channels: string[] | null;
          _intro: string | null;
          _label: string | null;
          _org: string | null;
          _products: string[] | null;
          _terms: string | null;
        };
        Returns: string;
      };
      create_partner_link_v2: {
        Args: { _org: string | null; _payload: Json | null };
        Returns: Json;
      };
      create_rulebook_draft: {
        Args: { _label: string | null; _notes?: string | null };
        Returns: string;
      };
      create_share_link: { Args: { _days?: number | null; _sid: string | null }; Returns: string };
      create_variation: { Args: { _pid: string | null; _title: string | null }; Returns: string };
      current_flow_no: { Args: { _pid: string | null }; Returns: number };
      decide_partner_access: {
        Args: { _approve: boolean | null; _org: string | null; _user: string | null };
        Returns: undefined;
      };
      decide_promotion: {
        Args: {
          _comment?: string | null;
          _condition?: string | null;
          _conditions?: Json | null;
          _decision: string | null;
          _pid: string | null;
          _reason_ids?: string[] | null;
          _reason_other?: string | null;
        };
        Returns: string;
      };
      decide_promotion_step: {
        Args: {
          _comment?: string | null;
          _decision: string | null;
          _fresh_review?: boolean | null;
          _pid: string | null;
          _reason_ids?: string[] | null;
          _reason_other?: string | null;
          _step: string | null;
        };
        Returns: string;
      };
      decide_risk: {
        Args: { _accept: boolean | null; _pid: string | null; _reason: string | null };
        Returns: string;
      };
      decision_hash: { Args: { _payload: Json | null; _prev: string | null }; Returns: string };
      decision_payload: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["review_decisions"]["Row"],
            Database["public"]["Tables"]["review_decisions"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      delete_account_data: { Args: { _user: string | null }; Returns: Json };
      delete_comment: { Args: { _id: string | null }; Returns: undefined };
      delete_draft_version: { Args: { _sid: string | null }; Returns: undefined };
      demo_ai_runs_today: { Args: Record<PropertyKey, never>; Returns: number };
      demo_ai_used_24h: { Args: Record<PropertyKey, never>; Returns: number };
      demo_persona_emails: { Args: Record<PropertyKey, never>; Returns: string[] };
      demo_reset_subscriptions: { Args: Record<PropertyKey, never>; Returns: number };
      demo_sandbox_purge: { Args: Record<PropertyKey, never>; Returns: Json };
      demo_unlock_auth: {
        Args: { _seconds?: number | null; _user: string | null };
        Returns: undefined;
      };
      demo_user_id: { Args: { _email: string | null }; Returns: string };
      discard_studio_draft: { Args: { _id: string | null }; Returns: undefined };
      effective_plan: { Args: { _org: string | null; _user: string | null }; Returns: string };
      eligible_reviewers: { Args: { _pid: string | null }; Returns: Json };
      enqueue_webhook: {
        Args: { _event: string | null; _org: string | null; _payload: Json | null };
        Returns: undefined;
      };
      ensure_personal_workspace: { Args: { _display_name?: string | null }; Returns: undefined };
      erase_promotions: { Args: { _ids: string[] | null }; Returns: number };
      escalate_promotion: {
        Args: { _legal_user: string | null; _pid: string | null; _question: string | null };
        Returns: string;
      };
      fail_stuck_submissions: { Args: Record<PropertyKey, never>; Returns: number };
      finalize_conditional_approval: {
        Args: { _comment?: string | null; _pid: string | null };
        Returns: string;
      };
      findings_snapshot: { Args: { _sid: string | null }; Returns: Json };
      finish_accept_correction: {
        Args: { _id: string | null; _sid: string | null };
        Returns: undefined;
      };
      flow_is_live: { Args: { _pid: string | null }; Returns: boolean };
      get_shared_report: { Args: { _token: string | null }; Returns: Json };
      guess_rule_category: {
        Args: { _instruction: string | null; _title: string | null };
        Returns: string;
      };
      has_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"] | null; _user_id: string | null };
        Returns: boolean;
      };
      history_actors: { Args: { _pid: string | null }; Returns: Json };
      internal_rule_duplicates: {
        Args: {
          _exclude?: string | null;
          _instruction: string | null;
          _org: string | null;
          _title: string | null;
        };
        Returns: Json;
      };
      invoke_cleanup_media: { Args: Record<PropertyKey, never>; Returns: undefined };
      invoke_webhooks_deliver: { Args: Record<PropertyKey, never>; Returns: undefined };
      is_demo_persona: { Args: { _user: string | null }; Returns: boolean };
      is_demo_sandbox_user: { Args: { _user: string | null }; Returns: boolean };
      is_external_member: { Args: { _org: string | null }; Returns: boolean };
      is_org_member: {
        Args: { _org: string | null; _roles?: Database["public"]["Enums"]["org_role"][] | null };
        Returns: boolean;
      };
      latest_run_id: { Args: { _sid: string | null }; Returns: string };
      legal_can_read_claim: { Args: { _cid: string | null }; Returns: boolean };
      legal_can_read_disclaimer: { Args: { _did: string | null }; Returns: boolean };
      legal_can_read_product: { Args: { _prid: string | null }; Returns: boolean };
      legal_case: { Args: { _pid: string | null }; Returns: boolean };
      lib_role: { Args: { _org: string | null }; Returns: Database["public"]["Enums"]["org_role"] };
      lifecycle_can_edit: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          > | null;
        };
        Returns: boolean;
      };
      lifecycle_daily: { Args: Record<PropertyKey, never>; Returns: Json };
      link_claim: {
        Args: { _claim: string | null; _link?: boolean | null; _pid: string | null };
        Returns: undefined;
      };
      live_subscription: {
        Args: { _org: string | null; _user: string | null };
        Returns: {
          cancel_at_period_end: boolean;
          created_at: string;
          current_period_end: string;
          current_period_start: string;
          id: string;
          interval: string;
          org_id: string | null;
          plan_id: string;
          scheduled_interval: string | null;
          scheduled_plan_id: string | null;
          simulated: boolean;
          status: string;
          trial_ends_at: string | null;
          updated_at: string;
          user_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "subscriptions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      log_review_event: {
        Args: {
          _from: string | null;
          _payload?: Json | null;
          _pid: string | null;
          _sid: string | null;
          _to: string | null;
          _type: string | null;
        };
        Returns: undefined;
      };
      mark_withdrawn: { Args: { _pid: string | null; _reason: string | null }; Returns: undefined };
      media_retention_candidates: {
        Args: { _limit?: number | null };
        Returns: {
          id: string;
          user_id: string;
        }[];
      };
      my_org_ids: {
        Args: { _roles: Database["public"]["Enums"]["org_role"][] | null };
        Returns: string[];
      };
      my_partner_links: { Args: Record<PropertyKey, never>; Returns: Json };
      my_subscription: { Args: { _org?: string | null }; Returns: Json };
      my_usage: { Args: Record<PropertyKey, never>; Returns: Json };
      new_claim_version: { Args: { _id: string | null }; Returns: string };
      normalize_ar_sql: { Args: { _t: string | null }; Returns: string };
      notify_org: {
        Args: {
          _kind: string | null;
          _org: string | null;
          _payload: Json | null;
          _roles: Database["public"]["Enums"]["org_role"][] | null;
          _sid: string | null;
        };
        Returns: undefined;
      };
      notify_step_open: { Args: { _flow: number | null; _pid: string | null }; Returns: undefined };
      notify_user: {
        Args: {
          _kind: string | null;
          _payload: Json | null;
          _sid: string | null;
          _user: string | null;
        };
        Returns: undefined;
      };
      open_review: { Args: { _pid: string | null }; Returns: undefined };
      org_can: { Args: { _action: string | null; _org: string | null }; Returns: string };
      org_feature: { Args: { _key: string | null; _org: string | null }; Returns: boolean };
      org_metrics: {
        Args: {
          _filters?: Json | null;
          _from: string | null;
          _org: string | null;
          _to: string | null;
        };
        Returns: Json;
      };
      org_role_can: {
        Args: { _action: string | null; _role: Database["public"]["Enums"]["org_role"] | null };
        Returns: string;
      };
      org_role_enabled: {
        Args: { _org: string | null; _role: Database["public"]["Enums"]["org_role"] | null };
        Returns: boolean;
      };
      org_role_of: {
        Args: { _org: string | null; _uid?: string | null };
        Returns: Database["public"]["Enums"]["org_role"];
      };
      org_seat_limit: { Args: { _org: string | null }; Returns: number };
      org_seat_lock: { Args: { _org: string | null }; Returns: undefined };
      org_seats_reserved: { Args: { _org: string | null }; Returns: number };
      org_seats_used: {
        Args: { _except_user?: string | null; _org: string | null };
        Returns: number;
      };
      owns_submission: { Args: { _sid: string | null }; Returns: boolean };
      partner_create_promotion: {
        Args: {
          _channels: string[] | null;
          _communication_type: Database["public"]["Enums"]["communication_type"] | null;
          _product: string | null;
          _title: string | null;
          _token: string | null;
        };
        Returns: string;
      };
      partner_create_promotion_v2: {
        Args: {
          _channels: string[] | null;
          _communication_type: Database["public"]["Enums"]["communication_type"] | null;
          _link: string | null;
          _product: string | null;
          _title: string | null;
          _token: string | null;
        };
        Returns: string;
      };
      partner_join: {
        Args: { _accept_terms: boolean | null; _token: string | null };
        Returns: string;
      };
      partner_link_by_token: {
        Args: { _token: string | null };
        Returns: {
          active: boolean;
          allowed_channels: string[];
          allowed_communication_types: string[];
          allowed_partner_ids: string[];
          allowed_product_ids: string[];
          campaign_id: string | null;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          instructions_ar: string | null;
          intro_ar: string | null;
          label: string;
          max_active_submissions: number;
          org_id: string;
          rotated_at: string | null;
          terms_ar: string;
          token_hash: string;
        };
        SetofOptions: {
          from: "*";
          to: "partner_links";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      partner_link_for_me: {
        Args: { _id: string | null };
        Returns: {
          active: boolean;
          allowed_channels: string[];
          allowed_communication_types: string[];
          allowed_partner_ids: string[];
          allowed_product_ids: string[];
          campaign_id: string | null;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          instructions_ar: string | null;
          intro_ar: string | null;
          label: string;
          max_active_submissions: number;
          org_id: string;
          rotated_at: string | null;
          terms_ar: string;
          token_hash: string;
        };
        SetofOptions: {
          from: "*";
          to: "partner_links";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      partner_link_info: { Args: { _token: string | null }; Returns: Json };
      partner_link_info_by_id: { Args: { _id: string | null }; Returns: Json };
      partner_link_payload: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["partner_links"]["Row"],
            Database["public"]["Tables"]["partner_links"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      partner_link_stats: { Args: { _org: string | null }; Returns: Json };
      partner_open_states: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["promotion_review_status"][];
      };
      partner_token_hash: { Args: { _token: string | null }; Returns: string };
      personal_ai_allowances: { Args: Record<PropertyKey, never>; Returns: Json };
      plan_allows: { Args: { _feature: string | null; _org: string | null }; Returns: boolean };
      plan_catalog: {
        Args: Record<PropertyKey, never>;
        Returns: {
          audience: string | null;
          contact_sales: boolean;
          features: NonNullable<Json>;
          id: string;
          is_public: boolean;
          limits: NonNullable<Json>;
          max_batch: number;
          max_clip_seconds: number;
          monthly_checks: number;
          name_ar: string;
          name_en: string;
          orgs_allowed: boolean;
          price_monthly_sar: number | null;
          price_yearly_sar: number | null;
          seats: number | null;
          sort: number;
          tagline_ar: string | null;
          tagline_en: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "plans";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      plan_feature: {
        Args: { _feature: string | null; _org: string | null; _user?: string | null };
        Returns: boolean;
      };
      preset_for: { Args: { _pid: string | null }; Returns: string };
      preset_preview: { Args: { _pid: string | null }; Returns: Json };
      promotion_is_open: {
        Args: { _status: Database["public"]["Enums"]["promotion_review_status"] | null };
        Returns: boolean;
      };
      promotion_reader: { Args: { _pid: string | null; _user: string | null }; Returns: boolean };
      promotion_uploader: { Args: { _pid: string | null }; Returns: string };
      recommend_authorities: {
        Args: {
          _ai_used: boolean | null;
          _category: string | null;
          _channels: string[] | null;
          _communication_type: string | null;
          _is_paid: boolean | null;
          _sector: string | null;
        };
        Returns: string[];
      };
      record_lifecycle: {
        Args: { _at: string | null; _event: string | null; _pid: string | null };
        Returns: undefined;
      };
      reg_apply_rule_source_verification: { Args: Record<PropertyKey, never>; Returns: number };
      remove_org_member: {
        Args: { _org: string | null; _user: string | null };
        Returns: undefined;
      };
      replace_review_flow: {
        Args: { _pid: string | null; _preset: string | null };
        Returns: number;
      };
      request_risk_acceptance: {
        Args: { _acceptor: string | null; _pid: string | null; _reason: string | null };
        Returns: undefined;
      };
      request_withdrawal: {
        Args: { _notice_at: string | null; _pid: string | null; _reason: string | null };
        Returns: string;
      };
      rerun_submission: { Args: { _sid: string | null }; Returns: undefined };
      resolve_claim_findings: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["claims"]["Row"],
            Database["public"]["Tables"]["claims"]["ComputedFields"]
          > | null;
        };
        Returns: number;
      };
      resolve_comment: {
        Args: { _id: string | null; _resolved: boolean | null };
        Returns: undefined;
      };
      respond_escalation: {
        Args: { _pid: string | null; _response: string | null };
        Returns: string;
      };
      respond_finding: {
        Args: { _action: string | null; _comment?: string | null; _finding: string | null };
        Returns: string;
      };
      response_status: { Args: { _action: string | null }; Returns: string };
      retry_submission: { Args: { _sid: string | null }; Returns: undefined };
      review_claim: {
        Args: {
          _comment?: string | null;
          _decision: string | null;
          _id: string | null;
          _reason_ids?: string[] | null;
        };
        Returns: undefined;
      };
      review_overdue: {
        Args: {
          _deadline: string | null;
          _sla: number | null;
          _status: Database["public"]["Enums"]["promotion_review_status"] | null;
          _submitted: string | null;
          _weekend: number[] | null;
        };
        Returns: boolean;
      };
      revoke_api_key: { Args: { _id: string | null }; Returns: undefined };
      revoke_org_invite: { Args: { _invite: string | null }; Returns: undefined };
      revoke_share_link: { Args: { _id: string | null }; Returns: undefined };
      role_member_counts: { Args: { _org: string | null }; Returns: Json };
      rotate_partner_link: { Args: { _id: string | null }; Returns: string };
      rule_effective_status: {
        Args: {
          _is_active: boolean | null;
          _legal_status: string | null;
          _pack: string | null;
          _review_state: string | null;
        };
        Returns: string;
      };
      rulebook_coverage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          authority: string;
          effective_status: string;
          rules: number;
          sector: string;
        }[];
      };
      saudi_business_day_after: {
        Args: { _at: string | null; _holidays?: string[] | null };
        Returns: string;
      };
      save_approval_preset: {
        Args: {
          _id: string | null;
          _is_default: boolean | null;
          _mode: string | null;
          _name: string | null;
          _org: string | null;
          _steps: Json | null;
        };
        Returns: string;
      };
      save_brand_guideline: {
        Args: {
          _file?: string | null;
          _org: string | null;
          _text: string | null;
          _title: string | null;
        };
        Returns: string;
      };
      save_claim: {
        Args: {
          _channels: string[] | null;
          _communication_types: string[] | null;
          _expires: string | null;
          _id: string | null;
          _name: string | null;
          _next_review: string | null;
          _org: string | null;
          _product_ids: string[] | null;
          _substantiation: Json | null;
          _text_ar: string | null;
          _text_en: string | null;
        };
        Returns: string;
      };
      save_condition_response: {
        Args: {
          _id: string | null;
          _links?: string[] | null;
          _note: string | null;
          _paths?: string[] | null;
        };
        Returns: undefined;
      };
      save_disclaimer: {
        Args: {
          _channels: string[] | null;
          _communication_types: string[] | null;
          _id: string | null;
          _name: string | null;
          _org: string | null;
          _product_types: string[] | null;
          _prominence: boolean | null;
          _required_by: string[] | null;
          _status: string | null;
          _text_ar: string | null;
          _text_en: string | null;
        };
        Returns: string;
      };
      save_internal_rule: {
        Args: {
          _code: string | null;
          _id: string | null;
          _instruction: string | null;
          _org: string | null;
          _severity: string | null;
          _title: string | null;
        };
        Returns: string;
      };
      save_internal_rule_v2: {
        Args: {
          _category: string | null;
          _code: string | null;
          _id: string | null;
          _instruction: string | null;
          _org: string | null;
          _severity: string | null;
          _title: string | null;
        };
        Returns: string;
      };
      save_personal_preferences: {
        Args: { _authorities: string[] | null; _display_name: string | null };
        Returns: undefined;
      };
      save_self_approval_rule: {
        Args: {
          _active: boolean | null;
          _ai: string | null;
          _channels: string[] | null;
          _id: string | null;
          _markets: string[] | null;
          _name: string | null;
          _org: string | null;
          _product_types: string[] | null;
          _roles: Database["public"]["Enums"]["org_role"][] | null;
          _users: string[] | null;
        };
        Returns: string;
      };
      save_webhook_endpoint: {
        Args: {
          _events: string[] | null;
          _kind: string | null;
          _org: string | null;
          _url: string | null;
        };
        Returns: string;
      };
      seal_compliance_log: { Args: { _sid: string | null }; Returns: undefined };
      seat_check_applies: { Args: Record<PropertyKey, never>; Returns: boolean };
      seat_limit_error: {
        Args: { _limit: number | null; _reserved: number | null; _used: number | null };
        Returns: undefined;
      };
      self_approval_default_blocked_packs: { Args: Record<PropertyKey, never>; Returns: string[] };
      self_approve: { Args: { _comment?: string | null; _pid: string | null }; Returns: string };
      set_ai_limit: {
        Args: { _capability: string | null; _limit: number | null; _org: string | null };
        Returns: undefined;
      };
      set_enabled_roles: {
        Args: { _org: string | null; _roles: Database["public"]["Enums"]["org_role"][] | null };
        Returns: Json;
      };
      set_evergreen: {
        Args: { _evergreen: boolean | null; _next_review: string | null; _pid: string | null };
        Returns: undefined;
      };
      set_fix_monthly_limit: {
        Args: { _limit: number | null; _org: string | null };
        Returns: undefined;
      };
      set_org_member_role: {
        Args: {
          _org: string | null;
          _role: Database["public"]["Enums"]["org_role"] | null;
          _user: string | null;
        };
        Returns: undefined;
      };
      set_org_rule_pack: {
        Args: {
          _enabled: boolean | null;
          _include_drafts: boolean | null;
          _org: string | null;
          _pack: string | null;
        };
        Returns: undefined;
      };
      set_partner_link_active: {
        Args: { _active: boolean | null; _id: string | null };
        Returns: undefined;
      };
      set_preset_auto_apply: {
        Args: {
          _market: string | null;
          _org: string | null;
          _preset: string | null;
          _product_type: string | null;
        };
        Returns: undefined;
      };
      set_risk_acceptor: {
        Args: { _on: boolean | null; _org: string | null; _user: string | null };
        Returns: undefined;
      };
      set_rule_override: {
        Args: {
          _org: string | null;
          _patch: Json | null;
          _reason: string | null;
          _rule_code: string | null;
        };
        Returns: string;
      };
      set_rule_review_state: {
        Args: {
          _official_text_ar?: string | null;
          _reason: string | null;
          _reviewer?: string | null;
          _rule: string | null;
          _state: string | null;
        };
        Returns: undefined;
      };
      set_rulebook_status: {
        Args: { _status: string | null; _version: string | null };
        Returns: undefined;
      };
      set_webhook_active: {
        Args: { _active: boolean | null; _id: string | null };
        Returns: undefined;
      };
      simulate_cancel: { Args: { _org?: string | null }; Returns: Json };
      simulate_checkout: {
        Args: { _interval: string | null; _org?: string | null; _plan: string | null };
        Returns: Json;
      };
      simulate_resume: { Args: { _org?: string | null }; Returns: Json };
      start_review_flow: {
        Args: { _carry: number[] | null; _pid: string | null; _preset?: string | null };
        Returns: number;
      };
      submit_claim: { Args: { _id: string | null }; Returns: undefined };
      submit_conditions: { Args: { _pid: string | null }; Returns: number };
      submit_promotion: {
        Args: { _ack_failed?: boolean | null; _note?: string | null; _pid: string | null };
        Returns: undefined;
      };
      submit_promotion_carry: {
        Args: {
          _ack_failed?: boolean | null;
          _carry?: number[] | null;
          _note?: string | null;
          _pid: string | null;
        };
        Returns: undefined;
      };
      submit_share_review: {
        Args: {
          _comment: string | null;
          _decision: string | null;
          _name: string | null;
          _token: string | null;
        };
        Returns: undefined;
      };
      submit_variations: { Args: { _group: string | null; _note?: string | null }; Returns: Json };
      text_overlap: { Args: { _a: string | null; _b: string | null }; Returns: number };
      update_partner_link: {
        Args: { _id: string | null; _payload: Json | null };
        Returns: undefined;
      };
      v2_backfill_promotions: { Args: Record<PropertyKey, never>; Returns: number };
      v2_publish_rulebook: { Args: Record<PropertyKey, never>; Returns: number };
      v2_rule_scope_fixes: { Args: Record<PropertyKey, never>; Returns: undefined };
      valid_anchor: { Args: { a: Json | null }; Returns: boolean };
      valid_authorities: { Args: { _a: string[] | null }; Returns: boolean };
      verify_compliance_log: { Args: { _sid: string | null }; Returns: Json };
      verify_condition: {
        Args: { _id: string | null; _note?: string | null; _verdict: string | null };
        Returns: undefined;
      };
      verify_creator_license: {
        Args: { _note: string | null; _pid: string | null; _status: string | null };
        Returns: undefined;
      };
      verify_cron_secret: { Args: { _secret: string | null }; Returns: boolean };
      verify_decision_chain: { Args: { _pid: string | null }; Returns: Json };
      webhook_attempt: {
        Args: {
          _code: number | null;
          _error: string | null;
          _id: number | null;
          _ok: boolean | null;
        };
        Returns: undefined;
      };
      webhook_claim: {
        Args: { _limit?: number | null };
        Returns: {
          active: boolean;
          event: string;
          id: number;
          kind: string;
          payload: Json;
          secret: string;
          url: string;
        }[];
      };
      webhook_secret: { Args: { _id: string | null }; Returns: string };
      webhook_url_allowed: { Args: { _url: string | null }; Returns: boolean };
      workspace_overview: { Args: { _org: string | null }; Returns: Json };
      write_decision: {
        Args: {
          _comment: string | null;
          _condition: string | null;
          _decision: string | null;
          _reason_ids: string[] | null;
          _reason_other: string | null;
          _role: string | null;
          _to: Database["public"]["Enums"]["promotion_review_status"] | null;
          p: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          > | null;
        };
        Returns: {
          actor_id: string;
          actor_role: string;
          asset_sha256: string;
          comment: string | null;
          condition_ar: string | null;
          created_at: string;
          decision: string;
          findings_snapshot: NonNullable<Json>;
          from_status: Database["public"]["Enums"]["promotion_review_status"];
          hash: string;
          id: string;
          prev_hash: string | null;
          promotion_id: string;
          reason_ids: string[];
          reason_other: string | null;
          rulebook_version_id: string | null;
          step_id: string | null;
          submission_id: string;
          to_status: Database["public"]["Enums"]["promotion_review_status"];
        };
        SetofOptions: {
          from: "*";
          to: "review_decisions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      write_decision_step: {
        Args: {
          _comment: string | null;
          _condition: string | null;
          _decision: string | null;
          _reason_ids: string[] | null;
          _reason_other: string | null;
          _role: string | null;
          _step: string | null;
          _to: Database["public"]["Enums"]["promotion_review_status"] | null;
          p: Omit<
            Database["public"]["Tables"]["promotions"]["Row"],
            Database["public"]["Tables"]["promotions"]["ComputedFields"]
          > | null;
        };
        Returns: {
          actor_id: string;
          actor_role: string;
          asset_sha256: string;
          comment: string | null;
          condition_ar: string | null;
          created_at: string;
          decision: string;
          findings_snapshot: NonNullable<Json>;
          from_status: Database["public"]["Enums"]["promotion_review_status"];
          hash: string;
          id: string;
          prev_hash: string | null;
          promotion_id: string;
          reason_ids: string[];
          reason_other: string | null;
          rulebook_version_id: string | null;
          step_id: string | null;
          submission_id: string;
          to_status: Database["public"]["Enums"]["promotion_review_status"];
        };
        SetofOptions: {
          from: "*";
          to: "review_decisions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      app_role: "admin" | "user";
      check_type: "audio" | "visual" | "text" | "metadata" | "hybrid";
      communication_type:
        "financial_promotion" | "general_commercial" | "creator_sponsored" | "internal";
      evidence_type: "transcript" | "frame" | "caption" | "metadata";
      finding_source: "deterministic" | "llm";
      org_role:
        | "owner"
        | "admin"
        | "reviewer"
        | "creator"
        | "legal"
        | "external_uploader"
        | "external_reviewer"
        | "compliance_lead"
        | "viewer";
      overall_status: "ready" | "needs_fixes" | "review";
      pipeline_step: "transcribe" | "deterministic" | "llm" | "merge" | "done";
      platform: "snapchat" | "tiktok" | "instagram" | "x" | "youtube";
      product_category: "food" | "health" | "beauty" | "finance" | "real_estate" | "other";
      promotion_review_status:
        | "draft"
        | "pending_review"
        | "in_review"
        | "changes_requested"
        | "conditionally_approved"
        | "approved"
        | "rejected"
        | "escalated"
        | "withdrawn"
        | "archived"
        | "reviewing_risk"
        | "risk_accepted"
        | "due_for_rereview";
      rule_category:
        "mawthooq" | "content" | "ai" | "commerce" | "finance" | "securities" | "system";
      severity: "violation" | "warning";
      submission_kind: "video" | "image" | "text" | "pdf";
      submission_status: "queued" | "extracting" | "transcribing" | "analyzing" | "done" | "failed";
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      check_type: ["audio", "visual", "text", "metadata", "hybrid"],
      communication_type: [
        "financial_promotion",
        "general_commercial",
        "creator_sponsored",
        "internal",
      ],
      evidence_type: ["transcript", "frame", "caption", "metadata"],
      finding_source: ["deterministic", "llm"],
      org_role: [
        "owner",
        "admin",
        "reviewer",
        "creator",
        "legal",
        "external_uploader",
        "external_reviewer",
        "compliance_lead",
        "viewer",
      ],
      overall_status: ["ready", "needs_fixes", "review"],
      pipeline_step: ["transcribe", "deterministic", "llm", "merge", "done"],
      platform: ["snapchat", "tiktok", "instagram", "x", "youtube"],
      product_category: ["food", "health", "beauty", "finance", "real_estate", "other"],
      promotion_review_status: [
        "draft",
        "pending_review",
        "in_review",
        "changes_requested",
        "conditionally_approved",
        "approved",
        "rejected",
        "escalated",
        "withdrawn",
        "archived",
        "reviewing_risk",
        "risk_accepted",
        "due_for_rereview",
      ],
      rule_category: ["mawthooq", "content", "ai", "commerce", "finance", "securities", "system"],
      severity: ["violation", "warning"],
      submission_kind: ["video", "image", "text", "pdf"],
      submission_status: ["queued", "extracting", "transcribing", "analyzing", "done", "failed"],
    },
  },
} as const;
