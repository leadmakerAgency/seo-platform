export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          actor_id: string | null
          client_id: string | null
          created_at: string
          id: number
          meta: Json
          request_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          id?: never
          meta?: Json
          request_id?: string | null
          task_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          id?: never
          meta?: Json
          request_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "client_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_answers: {
        Row: {
          check_id: string
          cited_url: string | null
          client_id: string
          keyword_id: string
          mentioned: boolean
          position: number | null
          run_no: number
          tool: Database["public"]["Enums"]["ai_tool"]
        }
        ComputedFields: never
        Insert: {
          check_id: string
          cited_url?: string | null
          client_id: string
          keyword_id: string
          mentioned: boolean
          position?: number | null
          run_no: number
          tool: Database["public"]["Enums"]["ai_tool"]
        }
        Update: {
          check_id?: string
          cited_url?: string | null
          client_id?: string
          keyword_id?: string
          mentioned?: boolean
          position?: number | null
          run_no?: number
          tool?: Database["public"]["Enums"]["ai_tool"]
        }
        Relationships: [
          {
            foreignKeyName: "ai_answers_check_id_client_id_fkey"
            columns: ["check_id", "client_id"]
            isOneToOne: false
            referencedRelation: "ai_checks"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "ai_answers_keyword_id_client_id_fkey"
            columns: ["keyword_id", "client_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id", "client_id"]
          },
        ]
      }
      ai_calls: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          client_id: string | null
          client_ref: string | null
          cost_usd: number
          created_at: string
          error: string | null
          feature: string
          id: number
          input_tokens: number
          model: string
          ms: number | null
          ok: boolean
          output_tokens: number
          ref: string | null
          stage: string | null
          task_id: string | null
          web_searches: number
        }
        ComputedFields: never
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          client_id?: string | null
          client_ref?: string | null
          cost_usd?: number
          created_at?: string
          error?: string | null
          feature: string
          id?: never
          input_tokens?: number
          model: string
          ms?: number | null
          ok?: boolean
          output_tokens?: number
          ref?: string | null
          stage?: string | null
          task_id?: string | null
          web_searches?: number
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          client_id?: string | null
          client_ref?: string | null
          cost_usd?: number
          created_at?: string
          error?: string | null
          feature?: string
          id?: never
          input_tokens?: number
          model?: string
          ms?: number | null
          ok?: boolean
          output_tokens?: number
          ref?: string | null
          stage?: string | null
          task_id?: string | null
          web_searches?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_calls_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_checks: {
        Row: {
          checked_at: string | null
          client_id: string
          cost_usd: number | null
          error: string | null
          id: string
          runs: number
          source: string
          started_at: string
          status: Database["public"]["Enums"]["check_status"]
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          client_id: string
          cost_usd?: number | null
          error?: string | null
          id?: string
          runs?: number
          source?: string
          started_at?: string
          status?: Database["public"]["Enums"]["check_status"]
        }
        Update: {
          checked_at?: string | null
          client_id?: string
          cost_usd?: number | null
          error?: string | null
          id?: string
          runs?: number
          source?: string
          started_at?: string
          status?: Database["public"]["Enums"]["check_status"]
        }
        Relationships: [
          {
            foreignKeyName: "ai_checks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_client_dossiers: {
        Row: {
          brief_version: number | null
          client_id: string
          competitors: Json
          dossier: Json
          ranking_map: Json
          run_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brief_version?: number | null
          client_id: string
          competitors?: Json
          dossier?: Json
          ranking_map?: Json
          run_id?: string | null
          updated_at?: string
        }
        Update: {
          brief_version?: number | null
          client_id?: string
          competitors?: Json
          dossier?: Json
          ranking_map?: Json
          run_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_client_dossiers_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_client_dossiers_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "ai_search_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_link_prospects: {
        Row: {
          action: string | null
          authority: number | null
          category: string
          client_id: string
          competitor_links: Json
          cost_type: string | null
          country_fit: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          directory_id: string
          effort: string | null
          evidence: Json
          filter_reason: string | null
          first_run_id: string | null
          fit: number | null
          found_by: string[]
          id: string
          last_run_id: string | null
          link_kind: string | null
          link_type: string | null
          matches: string | null
          notes: string | null
          page_title: string | null
          page_url: string | null
          reason: string | null
          reject_note: string | null
          reject_reason:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          repeatable: boolean | null
          replicability: string | null
          scores: Json
          shared_count: number | null
          shortlist_rank: number | null
          status: Database["public"]["Enums"]["opportunity_status"]
          target_ids: string[]
          updated_at: string
          verdict: string | null
          verification: Json
          what_to_do: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          authority?: number | null
          category?: string
          client_id: string
          competitor_links?: Json
          cost_type?: string | null
          country_fit?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_id: string
          effort?: string | null
          evidence?: Json
          filter_reason?: string | null
          first_run_id?: string | null
          fit?: number | null
          found_by?: string[]
          id?: string
          last_run_id?: string | null
          link_kind?: string | null
          link_type?: string | null
          matches?: string | null
          notes?: string | null
          page_title?: string | null
          page_url?: string | null
          reason?: string | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          repeatable?: boolean | null
          replicability?: string | null
          scores?: Json
          shared_count?: number | null
          shortlist_rank?: number | null
          status?: Database["public"]["Enums"]["opportunity_status"]
          target_ids?: string[]
          updated_at?: string
          verdict?: string | null
          verification?: Json
          what_to_do?: string | null
        }
        Update: {
          action?: string | null
          authority?: number | null
          category?: string
          client_id?: string
          competitor_links?: Json
          cost_type?: string | null
          country_fit?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_id?: string
          effort?: string | null
          evidence?: Json
          filter_reason?: string | null
          first_run_id?: string | null
          fit?: number | null
          found_by?: string[]
          id?: string
          last_run_id?: string | null
          link_kind?: string | null
          link_type?: string | null
          matches?: string | null
          notes?: string | null
          page_title?: string | null
          page_url?: string | null
          reason?: string | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          repeatable?: boolean | null
          replicability?: string | null
          scores?: Json
          shared_count?: number | null
          shortlist_rank?: number | null
          status?: Database["public"]["Enums"]["opportunity_status"]
          target_ids?: string[]
          updated_at?: string
          verdict?: string | null
          verification?: Json
          what_to_do?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_link_prospects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_link_prospects_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_link_prospects_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_link_prospects_first_run_id_fkey"
            columns: ["first_run_id"]
            isOneToOne: false
            referencedRelation: "ai_search_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_link_prospects_last_run_id_fkey"
            columns: ["last_run_id"]
            isOneToOne: false
            referencedRelation: "ai_search_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_search_runs: {
        Row: {
          attempts: number
          brief_version: number | null
          client_id: string
          competitors: string[]
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          estimate_usd: number
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          kind: string
          looks_for: string
          params: Json
          released_at: string | null
          stage: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          target_ids: string[]
          web_searches: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          brief_version?: number | null
          client_id: string
          competitors?: string[]
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          estimate_usd?: number
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          kind?: string
          looks_for?: string
          params?: Json
          released_at?: string | null
          stage?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          target_ids?: string[]
          web_searches?: number
        }
        Update: {
          attempts?: number
          brief_version?: number | null
          client_id?: string
          competitors?: string[]
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          estimate_usd?: number
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          kind?: string
          looks_for?: string
          params?: Json
          released_at?: string | null
          stage?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          target_ids?: string[]
          web_searches?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_search_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_search_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_search_tasks: {
        Row: {
          attempts: number
          client_id: string
          cost_usd: number
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          input: Json
          key: string
          kind: string
          model: string | null
          output: Json | null
          prompt_version: string | null
          run_id: string
          stage: number
          started_at: string | null
          status: string
          tokens_in: number
          tokens_out: number
          web_searches: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          cost_usd?: number
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json
          key: string
          kind: string
          model?: string | null
          output?: Json | null
          prompt_version?: string | null
          run_id: string
          stage: number
          started_at?: string | null
          status?: string
          tokens_in?: number
          tokens_out?: number
          web_searches?: number
        }
        Update: {
          attempts?: number
          client_id?: string
          cost_usd?: number
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json
          key?: string
          kind?: string
          model?: string | null
          output?: Json | null
          prompt_version?: string | null
          run_id?: string
          stage?: number
          started_at?: string | null
          status?: string
          tokens_in?: number
          tokens_out?: number
          web_searches?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_search_tasks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_search_tasks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "ai_search_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_actions: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          created_run_id: string | null
          detail: string | null
          domain: string | null
          done_at: string | null
          done_by: string | null
          evidence: Json
          group: string
          id: string
          impact: string
          opportunity_id: string | null
          source: string
          status: string
          title: string
          updated_at: string
          url: string | null
          work_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          created_run_id?: string | null
          detail?: string | null
          domain?: string | null
          done_at?: string | null
          done_by?: string | null
          evidence?: Json
          group: string
          id?: string
          impact?: string
          opportunity_id?: string | null
          source?: string
          status?: string
          title: string
          updated_at?: string
          url?: string | null
          work_item_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          created_run_id?: string | null
          detail?: string | null
          domain?: string | null
          done_at?: string | null
          done_by?: string | null
          evidence?: Json
          group?: string
          id?: string
          impact?: string
          opportunity_id?: string | null
          source?: string
          status?: string
          title?: string
          updated_at?: string
          url?: string | null
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aiv_actions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_actions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_actions_created_run_id_fkey"
            columns: ["created_run_id"]
            isOneToOne: false
            referencedRelation: "aiv_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_actions_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_actions_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "backlink_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_actions_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_ads: {
        Row: {
          advertiser: string | null
          chat_id: string
          client_id: string
          domain: string | null
          id: number
          run_date: string
          title: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          advertiser?: string | null
          chat_id: string
          client_id: string
          domain?: string | null
          id?: never
          run_date: string
          title?: string | null
          url?: string | null
        }
        Update: {
          advertiser?: string | null
          chat_id?: string
          client_id?: string
          domain?: string | null
          id?: never
          run_date?: string
          title?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aiv_ads_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "aiv_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_ads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_brands: {
        Row: {
          active: boolean
          client_id: string
          color_slot: number
          created_at: string
          created_by: string | null
          display_name: string
          domains: string[]
          id: string
          is_own: boolean
          pattern: string | null
          source: string
          tracked_names: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_id: string
          color_slot?: number
          created_at?: string
          created_by?: string | null
          display_name: string
          domains?: string[]
          id?: string
          is_own?: boolean
          pattern?: string | null
          source?: string
          tracked_names: string[]
          updated_at?: string
        }
        Update: {
          active?: boolean
          client_id?: string
          color_slot?: number
          created_at?: string
          created_by?: string | null
          display_name?: string
          domains?: string[]
          id?: string
          is_own?: boolean
          pattern?: string | null
          source?: string
          tracked_names?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aiv_brands_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_brands_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_chats: {
        Row: {
          analysis_version: string | null
          analyzed_at: string | null
          answer: string | null
          brand_hints: string[]
          check_url: string | null
          client_id: string
          country: string
          country_fallback: boolean
          created_at: string
          error: string | null
          fan_out: string[]
          fetched_at: string
          has_ads: boolean
          id: string
          model: Database["public"]["Enums"]["aiv_model"]
          model_version: string | null
          prompt_id: string
          run_date: string
          run_id: string
          status: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_version?: string | null
          analyzed_at?: string | null
          answer?: string | null
          brand_hints?: string[]
          check_url?: string | null
          client_id: string
          country: string
          country_fallback?: boolean
          created_at?: string
          error?: string | null
          fan_out?: string[]
          fetched_at?: string
          has_ads?: boolean
          id?: string
          model: Database["public"]["Enums"]["aiv_model"]
          model_version?: string | null
          prompt_id: string
          run_date: string
          run_id: string
          status: string
          task_id?: string | null
        }
        Update: {
          analysis_version?: string | null
          analyzed_at?: string | null
          answer?: string | null
          brand_hints?: string[]
          check_url?: string | null
          client_id?: string
          country?: string
          country_fallback?: boolean
          created_at?: string
          error?: string | null
          fan_out?: string[]
          fetched_at?: string
          has_ads?: boolean
          id?: string
          model?: Database["public"]["Enums"]["aiv_model"]
          model_version?: string | null
          prompt_id?: string
          run_date?: string
          run_id?: string
          status?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aiv_chats_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_chats_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "aiv_prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_chats_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "aiv_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_chats_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "aiv_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_domains: {
        Row: {
          by: string
          classified_at: string
          domain: string
          type: string
        }
        ComputedFields: never
        Insert: {
          by: string
          classified_at?: string
          domain: string
          type: string
        }
        Update: {
          by?: string
          classified_at?: string
          domain?: string
          type?: string
        }
        Relationships: []
      }
      aiv_locations: {
        Row: {
          country_iso: string
          family: string
          location_code: number
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          country_iso: string
          family: string
          location_code: number
          synced_at?: string
        }
        Update: {
          country_iso?: string
          family?: string
          location_code?: number
          synced_at?: string
        }
        Relationships: []
      }
      aiv_mentions: {
        Row: {
          brand_id: string | null
          chat_id: string
          client_id: string
          id: number
          model: Database["public"]["Enums"]["aiv_model"]
          name: string
          name_key: string
          position: number
          quote: string | null
          run_date: string
          sentiment: number | null
        }
        ComputedFields: never
        Insert: {
          brand_id?: string | null
          chat_id: string
          client_id: string
          id?: never
          model: Database["public"]["Enums"]["aiv_model"]
          name: string
          name_key: string
          position: number
          quote?: string | null
          run_date: string
          sentiment?: number | null
        }
        Update: {
          brand_id?: string | null
          chat_id?: string
          client_id?: string
          id?: never
          model?: Database["public"]["Enums"]["aiv_model"]
          name?: string
          name_key?: string
          position?: number
          quote?: string | null
          run_date?: string
          sentiment?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "aiv_mentions_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "aiv_brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_mentions_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "aiv_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_mentions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_projects: {
        Row: {
          brand_identity: string[]
          brand_name: string
          client_id: string
          countries: string[]
          created_at: string
          description: string | null
          frequency: string
          industry: string | null
          language: string
          models: Database["public"]["Enums"]["aiv_model"][]
          next_run_at: string | null
          paused: boolean
          personas: string[]
          places: string[]
          run_weekday: number
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          brand_identity?: string[]
          brand_name: string
          client_id: string
          countries?: string[]
          created_at?: string
          description?: string | null
          frequency?: string
          industry?: string | null
          language?: string
          models?: Database["public"]["Enums"]["aiv_model"][]
          next_run_at?: string | null
          paused?: boolean
          personas?: string[]
          places?: string[]
          run_weekday?: number
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          brand_identity?: string[]
          brand_name?: string
          client_id?: string
          countries?: string[]
          created_at?: string
          description?: string | null
          frequency?: string
          industry?: string | null
          language?: string
          models?: Database["public"]["Enums"]["aiv_model"][]
          next_run_at?: string | null
          paused?: boolean
          personas?: string[]
          places?: string[]
          run_weekday?: number
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "aiv_projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_projects_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_prompts: {
        Row: {
          archived_at: string | null
          branded: boolean
          client_id: string
          country: string
          created_at: string
          created_by: string | null
          head_phrase: string | null
          id: string
          intent: Database["public"]["Enums"]["aiv_intent"] | null
          language: string
          persona: string | null
          source: string
          status: string
          tags: string[]
          text: string
          topic_id: string | null
          volume: number | null
          volume_at: string | null
          volume_raw: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          branded?: boolean
          client_id: string
          country: string
          created_at?: string
          created_by?: string | null
          head_phrase?: string | null
          id?: string
          intent?: Database["public"]["Enums"]["aiv_intent"] | null
          language?: string
          persona?: string | null
          source?: string
          status?: string
          tags?: string[]
          text: string
          topic_id?: string | null
          volume?: number | null
          volume_at?: string | null
          volume_raw?: number | null
        }
        Update: {
          archived_at?: string | null
          branded?: boolean
          client_id?: string
          country?: string
          created_at?: string
          created_by?: string | null
          head_phrase?: string | null
          id?: string
          intent?: Database["public"]["Enums"]["aiv_intent"] | null
          language?: string
          persona?: string | null
          source?: string
          status?: string
          tags?: string[]
          text?: string
          topic_id?: string | null
          volume?: number | null
          volume_at?: string | null
          volume_raw?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "aiv_prompts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_prompts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_prompts_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "aiv_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_runs: {
        Row: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          estimate_usd: number
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          params: Json
          released_at: string | null
          stage: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          trigger: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          estimate_usd?: number
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          params?: Json
          released_at?: string | null
          stage?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          trigger: string
        }
        Update: {
          attempts?: number
          client_id?: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          estimate_usd?: number
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          params?: Json
          released_at?: string | null
          stage?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "aiv_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_sources: {
        Row: {
          chat_id: string
          cite_rank: number | null
          cited: boolean
          client_id: string
          domain: string
          id: number
          model: Database["public"]["Enums"]["aiv_model"]
          retrieved: boolean
          run_date: string
          title: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          chat_id: string
          cite_rank?: number | null
          cited?: boolean
          client_id: string
          domain: string
          id?: never
          model: Database["public"]["Enums"]["aiv_model"]
          retrieved?: boolean
          run_date: string
          title?: string | null
          url: string
        }
        Update: {
          chat_id?: string
          cite_rank?: number | null
          cited?: boolean
          client_id?: string
          domain?: string
          id?: never
          model?: Database["public"]["Enums"]["aiv_model"]
          retrieved?: boolean
          run_date?: string
          title?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "aiv_sources_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "aiv_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_sources_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_suggestions: {
        Row: {
          client_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          key: string
          kind: string
          mentions: number
          payload: Json
          reason: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          key: string
          kind: string
          mentions?: number
          payload?: Json
          reason?: string | null
          status?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          key?: string
          kind?: string
          mentions?: number
          payload?: Json
          reason?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "aiv_suggestions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_suggestions_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_tasks: {
        Row: {
          attempts: number
          client_id: string
          collected_at: string | null
          cost_usd: number
          country: string
          dfs_task_id: string | null
          error: string | null
          id: string
          key: string
          model: Database["public"]["Enums"]["aiv_model"]
          posted_at: string | null
          prompt_id: string
          run_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          collected_at?: string | null
          cost_usd?: number
          country: string
          dfs_task_id?: string | null
          error?: string | null
          id?: string
          key: string
          model: Database["public"]["Enums"]["aiv_model"]
          posted_at?: string | null
          prompt_id: string
          run_id: string
          status?: string
        }
        Update: {
          attempts?: number
          client_id?: string
          collected_at?: string | null
          cost_usd?: number
          country?: string
          dfs_task_id?: string | null
          error?: string | null
          id?: string
          key?: string
          model?: Database["public"]["Enums"]["aiv_model"]
          posted_at?: string | null
          prompt_id?: string
          run_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "aiv_tasks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_tasks_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "aiv_prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aiv_tasks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "aiv_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      aiv_topics: {
        Row: {
          client_id: string
          created_at: string
          id: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "aiv_topics_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      alerts: {
        Row: {
          action_href: string | null
          action_label: string | null
          client_id: string
          created_at: string
          detail: string | null
          id: string
          resolved_at: string | null
          severity: Database["public"]["Enums"]["alert_severity"]
          source_key: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          action_href?: string | null
          action_label?: string | null
          client_id: string
          created_at?: string
          detail?: string | null
          id?: string
          resolved_at?: string | null
          severity: Database["public"]["Enums"]["alert_severity"]
          source_key?: string | null
          title: string
        }
        Update: {
          action_href?: string | null
          action_label?: string | null
          client_id?: string
          created_at?: string
          detail?: string | null
          id?: string
          resolved_at?: string | null
          severity?: Database["public"]["Enums"]["alert_severity"]
          source_key?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_briefs: {
        Row: {
          adjacent_topics: string[]
          audience: string | null
          buyer: string[]
          client_id: string
          competitors: string[]
          core_topics: string[]
          created_at: string
          exclude_terms: string[]
          notes: string | null
          offering: string[]
          reach: string[]
          site_types: string[]
          trusted_sites: string[]
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          adjacent_topics?: string[]
          audience?: string | null
          buyer: string[]
          client_id: string
          competitors?: string[]
          core_topics: string[]
          created_at?: string
          exclude_terms?: string[]
          notes?: string | null
          offering: string[]
          reach: string[]
          site_types?: string[]
          trusted_sites?: string[]
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          adjacent_topics?: string[]
          audience?: string | null
          buyer?: string[]
          client_id?: string
          competitors?: string[]
          core_topics?: string[]
          created_at?: string
          exclude_terms?: string[]
          notes?: string | null
          offering?: string[]
          reach?: string[]
          site_types?: string[]
          trusted_sites?: string[]
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "backlink_briefs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_briefs_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_catalog: {
        Row: {
          active: boolean
          benefits: string[]
          buyer: string[]
          cadence: string
          category: Database["public"]["Enums"]["catalog_category"]
          countries: string[]
          created_at: string
          created_by: string | null
          directory_id: string
          home_url: string | null
          how_to: string | null
          id: string
          industries: string[]
          kind: Database["public"]["Enums"]["catalog_kind"]
          name: string
          needs: string[]
          notes: string | null
          offering: string[]
          post_types: Database["public"]["Enums"]["backlink_post_type"][]
          price_note: string | null
          pricing: Database["public"]["Enums"]["catalog_pricing"]
          priority: number
          problem_at: string | null
          problem_by: string | null
          problem_note: string | null
          reach: string[]
          rules_note: string | null
          rules_url: string | null
          sort: number
          submit_url: string | null
          suggested_by: string | null
          suggested_client_id: string | null
          suggestion_status: string | null
          typical_link: Database["public"]["Enums"]["link_kind"]
          updated_at: string
          updated_by: string | null
          verified_at: string | null
          verified_by: string | null
          warnings: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          benefits?: string[]
          buyer?: string[]
          cadence?: string
          category: Database["public"]["Enums"]["catalog_category"]
          countries?: string[]
          created_at?: string
          created_by?: string | null
          directory_id: string
          home_url?: string | null
          how_to?: string | null
          id?: string
          industries?: string[]
          kind?: Database["public"]["Enums"]["catalog_kind"]
          name: string
          needs?: string[]
          notes?: string | null
          offering?: string[]
          post_types?: Database["public"]["Enums"]["backlink_post_type"][]
          price_note?: string | null
          pricing?: Database["public"]["Enums"]["catalog_pricing"]
          priority?: number
          problem_at?: string | null
          problem_by?: string | null
          problem_note?: string | null
          reach?: string[]
          rules_note?: string | null
          rules_url?: string | null
          sort?: number
          submit_url?: string | null
          suggested_by?: string | null
          suggested_client_id?: string | null
          suggestion_status?: string | null
          typical_link?: Database["public"]["Enums"]["link_kind"]
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          warnings?: string | null
        }
        Update: {
          active?: boolean
          benefits?: string[]
          buyer?: string[]
          cadence?: string
          category?: Database["public"]["Enums"]["catalog_category"]
          countries?: string[]
          created_at?: string
          created_by?: string | null
          directory_id?: string
          home_url?: string | null
          how_to?: string | null
          id?: string
          industries?: string[]
          kind?: Database["public"]["Enums"]["catalog_kind"]
          name?: string
          needs?: string[]
          notes?: string | null
          offering?: string[]
          post_types?: Database["public"]["Enums"]["backlink_post_type"][]
          price_note?: string | null
          pricing?: Database["public"]["Enums"]["catalog_pricing"]
          priority?: number
          problem_at?: string | null
          problem_by?: string | null
          problem_note?: string | null
          reach?: string[]
          rules_note?: string | null
          rules_url?: string | null
          sort?: number
          submit_url?: string | null
          suggested_by?: string | null
          suggested_client_id?: string | null
          suggestion_status?: string | null
          typical_link?: Database["public"]["Enums"]["link_kind"]
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          warnings?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_catalog_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: true
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_problem_by_fkey"
            columns: ["problem_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_suggested_by_fkey"
            columns: ["suggested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_suggested_client_id_fkey"
            columns: ["suggested_client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_catalog_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_footprints: {
        Row: {
          active: boolean
          buyer: string[]
          id: string
          links: string
          note: string | null
          offering: string[]
          priority: number
          reach: string[]
          scope: Database["public"]["Enums"]["footprint_scope"]
          site_type: string | null
          sort: number
          template: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buyer?: string[]
          id?: string
          links?: string
          note?: string | null
          offering?: string[]
          priority?: number
          reach?: string[]
          scope: Database["public"]["Enums"]["footprint_scope"]
          site_type?: string | null
          sort?: number
          template: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          buyer?: string[]
          id?: string
          links?: string
          note?: string | null
          offering?: string[]
          priority?: number
          reach?: string[]
          scope?: Database["public"]["Enums"]["footprint_scope"]
          site_type?: string | null
          sort?: number
          template?: string
          updated_at?: string
        }
        Relationships: []
      }
      backlink_gap_cache: {
        Row: {
          client_domain: string | null
          client_id: string | null
          competitors: string[]
          cost_usd: number
          fetched_at: string
          id: string
          intersection: Json
          key: string
          pages: Json
          rows: number
        }
        ComputedFields: never
        Insert: {
          client_domain?: string | null
          client_id?: string | null
          competitors: string[]
          cost_usd?: number
          fetched_at?: string
          id?: string
          intersection?: Json
          key: string
          pages?: Json
          rows?: number
        }
        Update: {
          client_domain?: string | null
          client_id?: string | null
          competitors?: string[]
          cost_usd?: number
          fetched_at?: string
          id?: string
          intersection?: Json
          key?: string
          pages?: Json
          rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "backlink_gap_cache_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_link_imports: {
        Row: {
          added: number
          client_id: string
          created_at: string
          created_by: string | null
          file_name: string | null
          id: string
          made_by: string
          skipped: number
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          added?: number
          client_id: string
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          made_by: string
          skipped?: number
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          added?: number
          client_id?: string
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          made_by?: string
          skipped?: number
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_link_imports_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_link_imports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_link_imports_undone_by_fkey"
            columns: ["undone_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_opportunities: {
        Row: {
          ai_fit: number | null
          ai_reason: string | null
          ai_verdict: string | null
          best_position: number | null
          client_id: string
          country_fit: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          directory_id: string
          filter_reason: string | null
          first_run_id: string | null
          found_snippet: string | null
          found_title: string | null
          found_url: string | null
          id: string
          is_core: boolean
          is_local: boolean
          last_run_id: string | null
          matched_topic: string | null
          matches: string | null
          notes: string | null
          reject_note: string | null
          reject_reason:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          relevance: number
          repeatable: boolean | null
          rule_score: number | null
          shortlist_rank: number | null
          source: string
          status: Database["public"]["Enums"]["opportunity_status"]
          target_ids: string[]
          topic_fit: number | null
          updated_at: string
          what_to_do: string | null
        }
        ComputedFields: never
        Insert: {
          ai_fit?: number | null
          ai_reason?: string | null
          ai_verdict?: string | null
          best_position?: number | null
          client_id: string
          country_fit?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_id: string
          filter_reason?: string | null
          first_run_id?: string | null
          found_snippet?: string | null
          found_title?: string | null
          found_url?: string | null
          id?: string
          is_core?: boolean
          is_local?: boolean
          last_run_id?: string | null
          matched_topic?: string | null
          matches?: string | null
          notes?: string | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          relevance?: number
          repeatable?: boolean | null
          rule_score?: number | null
          shortlist_rank?: number | null
          source?: string
          status?: Database["public"]["Enums"]["opportunity_status"]
          target_ids?: string[]
          topic_fit?: number | null
          updated_at?: string
          what_to_do?: string | null
        }
        Update: {
          ai_fit?: number | null
          ai_reason?: string | null
          ai_verdict?: string | null
          best_position?: number | null
          client_id?: string
          country_fit?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_id?: string
          filter_reason?: string | null
          first_run_id?: string | null
          found_snippet?: string | null
          found_title?: string | null
          found_url?: string | null
          id?: string
          is_core?: boolean
          is_local?: boolean
          last_run_id?: string | null
          matched_topic?: string | null
          matches?: string | null
          notes?: string | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          relevance?: number
          repeatable?: boolean | null
          rule_score?: number | null
          shortlist_rank?: number | null
          source?: string
          status?: Database["public"]["Enums"]["opportunity_status"]
          target_ids?: string[]
          topic_fit?: number | null
          updated_at?: string
          what_to_do?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_opportunities_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunities_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunities_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunities_first_run_id_fkey"
            columns: ["first_run_id"]
            isOneToOne: false
            referencedRelation: "backlink_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunities_last_run_id_fkey"
            columns: ["last_run_id"]
            isOneToOne: false
            referencedRelation: "backlink_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_opportunity_hits: {
        Row: {
          client_id: string
          created_at: string
          footprint_id: string | null
          id: number
          opportunity_id: string
          position: number | null
          query: string
          query_id: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          footprint_id?: string | null
          id?: never
          opportunity_id: string
          position?: number | null
          query: string
          query_id: string
          url?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          footprint_id?: string | null
          id?: never
          opportunity_id?: string
          position?: number | null
          query?: string
          query_id?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_opportunity_hits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunity_hits_footprint_id_fkey"
            columns: ["footprint_id"]
            isOneToOne: false
            referencedRelation: "backlink_footprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunity_hits_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "backlink_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_opportunity_hits_query_id_fkey"
            columns: ["query_id"]
            isOneToOne: false
            referencedRelation: "backlink_run_queries"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_post_sites: {
        Row: {
          added_from: string
          ai_run_id: string | null
          catalog_id: string | null
          checked_page: boolean
          client_id: string
          country_fit: number | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          directory_id: string
          evidence: Json
          filter_reason: string | null
          found_in: string[]
          found_title: string | null
          found_url: string | null
          id: string
          login_id: string | null
          matches: string | null
          max_per_week: number
          min_gap_days: number
          notes: string | null
          on_topic: boolean | null
          post_types: Database["public"]["Enums"]["backlink_post_type"][]
          rank_ai: number | null
          rank_standard: number | null
          reject_note: string | null
          reject_reason:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          rules_note: string | null
          rules_url: string | null
          space_key: string
          space_name: string | null
          space_url: string | null
          standard_run_id: string | null
          status: Database["public"]["Enums"]["post_site_status"]
          target_ids: string[]
          topic_fit: number | null
          updated_at: string
          updated_by: string | null
          verdict: string | null
          why: string | null
        }
        ComputedFields: never
        Insert: {
          added_from?: string
          ai_run_id?: string | null
          catalog_id?: string | null
          checked_page?: boolean
          client_id: string
          country_fit?: number | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          directory_id: string
          evidence?: Json
          filter_reason?: string | null
          found_in?: string[]
          found_title?: string | null
          found_url?: string | null
          id?: string
          login_id?: string | null
          matches?: string | null
          max_per_week?: number
          min_gap_days?: number
          notes?: string | null
          on_topic?: never
          post_types?: Database["public"]["Enums"]["backlink_post_type"][]
          rank_ai?: number | null
          rank_standard?: number | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          rules_note?: string | null
          rules_url?: string | null
          space_key?: string
          space_name?: string | null
          space_url?: string | null
          standard_run_id?: string | null
          status?: Database["public"]["Enums"]["post_site_status"]
          target_ids?: string[]
          topic_fit?: number | null
          updated_at?: string
          updated_by?: string | null
          verdict?: string | null
          why?: string | null
        }
        Update: {
          added_from?: string
          ai_run_id?: string | null
          catalog_id?: string | null
          checked_page?: boolean
          client_id?: string
          country_fit?: number | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          directory_id?: string
          evidence?: Json
          filter_reason?: string | null
          found_in?: string[]
          found_title?: string | null
          found_url?: string | null
          id?: string
          login_id?: string | null
          matches?: string | null
          max_per_week?: number
          min_gap_days?: number
          notes?: string | null
          on_topic?: never
          post_types?: Database["public"]["Enums"]["backlink_post_type"][]
          rank_ai?: number | null
          rank_standard?: number | null
          reject_note?: string | null
          reject_reason?:
            | Database["public"]["Enums"]["backlink_reject_reason"]
            | null
          rules_note?: string | null
          rules_url?: string | null
          space_key?: string
          space_name?: string | null
          space_url?: string | null
          standard_run_id?: string | null
          status?: Database["public"]["Enums"]["post_site_status"]
          target_ids?: string[]
          topic_fit?: number | null
          updated_at?: string
          updated_by?: string | null
          verdict?: string | null
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_post_sites_ai_run_id_fkey"
            columns: ["ai_run_id"]
            isOneToOne: false
            referencedRelation: "ai_search_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "backlink_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_login_id_fkey"
            columns: ["login_id"]
            isOneToOne: false
            referencedRelation: "client_logins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_standard_run_id_fkey"
            columns: ["standard_run_id"]
            isOneToOne: false
            referencedRelation: "backlink_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_post_sites_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_posts: {
        Row: {
          anchor: string | null
          article_id: string | null
          assigned_to: string | null
          brief: string | null
          check_fails: number
          check_note: string | null
          checked_at: string | null
          client_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          content_target_id: string | null
          cost_usd: number | null
          counted: boolean
          created_at: string
          created_by: string | null
          directory_id: string | null
          draft: string | null
          draft_by: string | null
          draft_note: string | null
          due_on: string | null
          final_url: string | null
          id: string
          import_id: string | null
          indexable: boolean | null
          link_state: Database["public"]["Enums"]["link_found_state"] | null
          live_key: string | null
          live_on: string | null
          live_url: string | null
          made_by: string
          media_id: string | null
          minutes: number | null
          next_check_at: string | null
          notes: string | null
          page_state: Database["public"]["Enums"]["link_page_state"] | null
          post_site_id: string | null
          site_name: string
          status: Database["public"]["Enums"]["backlink_post_status"]
          target_url: string | null
          title: string | null
          topic_ok: boolean | null
          type: Database["public"]["Enums"]["backlink_post_type"]
          updated_at: string
          updated_by: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          anchor?: string | null
          article_id?: string | null
          assigned_to?: string | null
          brief?: string | null
          check_fails?: number
          check_note?: string | null
          checked_at?: string | null
          client_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          content_target_id?: string | null
          cost_usd?: number | null
          counted?: boolean
          created_at?: string
          created_by?: string | null
          directory_id?: string | null
          draft?: string | null
          draft_by?: string | null
          draft_note?: string | null
          due_on?: string | null
          final_url?: string | null
          id?: string
          import_id?: string | null
          indexable?: boolean | null
          link_state?: Database["public"]["Enums"]["link_found_state"] | null
          live_key?: string | null
          live_on?: string | null
          live_url?: string | null
          made_by?: string
          media_id?: string | null
          minutes?: number | null
          next_check_at?: string | null
          notes?: string | null
          page_state?: Database["public"]["Enums"]["link_page_state"] | null
          post_site_id?: string | null
          site_name: string
          status?: Database["public"]["Enums"]["backlink_post_status"]
          target_url?: string | null
          title?: string | null
          topic_ok?: boolean | null
          type: Database["public"]["Enums"]["backlink_post_type"]
          updated_at?: string
          updated_by?: string | null
          week_start: string
        }
        Update: {
          anchor?: string | null
          article_id?: string | null
          assigned_to?: string | null
          brief?: string | null
          check_fails?: number
          check_note?: string | null
          checked_at?: string | null
          client_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          content_target_id?: string | null
          cost_usd?: number | null
          counted?: boolean
          created_at?: string
          created_by?: string | null
          directory_id?: string | null
          draft?: string | null
          draft_by?: string | null
          draft_note?: string | null
          due_on?: string | null
          final_url?: string | null
          id?: string
          import_id?: string | null
          indexable?: boolean | null
          link_state?: Database["public"]["Enums"]["link_found_state"] | null
          live_key?: string | null
          live_on?: string | null
          live_url?: string | null
          made_by?: string
          media_id?: string | null
          minutes?: number | null
          next_check_at?: string | null
          notes?: string | null
          page_state?: Database["public"]["Enums"]["link_page_state"] | null
          post_site_id?: string | null
          site_name?: string
          status?: Database["public"]["Enums"]["backlink_post_status"]
          target_url?: string | null
          title?: string | null
          topic_ok?: boolean | null
          type?: Database["public"]["Enums"]["backlink_post_type"]
          updated_at?: string
          updated_by?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlink_posts_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_content_target_id_fkey"
            columns: ["content_target_id"]
            isOneToOne: false
            referencedRelation: "content_post_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "backlink_link_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "content_media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_post_site_id_fkey"
            columns: ["post_site_id"]
            isOneToOne: false
            referencedRelation: "backlink_post_sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_posts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_run_queries: {
        Row: {
          cache_id: string | null
          client_id: string
          cost_usd: number
          done_at: string | null
          error: string | null
          footprint_id: string | null
          id: string
          items_count: number
          query: string
          query_norm: string
          run_id: string
          scope: Database["public"]["Enums"]["footprint_scope"]
          status: Database["public"]["Enums"]["discovery_query_status"]
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_id?: string | null
          client_id: string
          cost_usd?: number
          done_at?: string | null
          error?: string | null
          footprint_id?: string | null
          id?: string
          items_count?: number
          query: string
          query_norm: string
          run_id: string
          scope: Database["public"]["Enums"]["footprint_scope"]
          status?: Database["public"]["Enums"]["discovery_query_status"]
          target_id?: string | null
        }
        Update: {
          cache_id?: string | null
          client_id?: string
          cost_usd?: number
          done_at?: string | null
          error?: string | null
          footprint_id?: string | null
          id?: string
          items_count?: number
          query?: string
          query_norm?: string
          run_id?: string
          scope?: Database["public"]["Enums"]["footprint_scope"]
          status?: Database["public"]["Enums"]["discovery_query_status"]
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_run_queries_cache_id_fkey"
            columns: ["cache_id"]
            isOneToOne: false
            referencedRelation: "serp_result_cache"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_run_queries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_run_queries_footprint_id_fkey"
            columns: ["footprint_id"]
            isOneToOne: false
            referencedRelation: "backlink_footprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_run_queries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "backlink_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_run_queries_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "backlink_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_runs: {
        Row: {
          attempts: number
          brief_version: number | null
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          kind: string
          looks_for: string
          params: Json
          queries_done: number
          queries_total: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          step: number
          target_ids: string[]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          brief_version?: number | null
          client_id: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          kind?: string
          looks_for?: string
          params?: Json
          queries_done?: number
          queries_total?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          step?: number
          target_ids?: string[]
        }
        Update: {
          attempts?: number
          brief_version?: number | null
          client_id?: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          kind?: string
          looks_for?: string
          params?: Json
          queries_done?: number
          queries_total?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["backlink_run_status"]
          step?: number
          target_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "backlink_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_strength_checks: {
        Row: {
          client_id: string
          cost_usd: number
          created_at: string
          created_by: string | null
          domains: number
          error: string | null
          finished_at: string | null
          forced: boolean
          id: string
          run_id: string | null
          status: Database["public"]["Enums"]["strength_check_status"]
          targets: string[]
        }
        ComputedFields: never
        Insert: {
          client_id: string
          cost_usd?: number
          created_at?: string
          created_by?: string | null
          domains?: number
          error?: string | null
          finished_at?: string | null
          forced?: boolean
          id?: string
          run_id?: string | null
          status?: Database["public"]["Enums"]["strength_check_status"]
          targets?: string[]
        }
        Update: {
          client_id?: string
          cost_usd?: number
          created_at?: string
          created_by?: string | null
          domains?: number
          error?: string | null
          finished_at?: string | null
          forced?: boolean
          id?: string
          run_id?: string | null
          status?: Database["public"]["Enums"]["strength_check_status"]
          targets?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "backlink_strength_checks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_strength_checks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_strength_checks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "backlink_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_submission_events: {
        Row: {
          actor_id: string | null
          at: string
          change: Json
          client_id: string
          from_status: Database["public"]["Enums"]["submission_status"] | null
          id: number
          note: string | null
          submission_id: string
          to_status: Database["public"]["Enums"]["submission_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          at?: string
          change?: Json
          client_id: string
          from_status?: Database["public"]["Enums"]["submission_status"] | null
          id?: never
          note?: string | null
          submission_id: string
          to_status?: Database["public"]["Enums"]["submission_status"] | null
        }
        Update: {
          actor_id?: string | null
          at?: string
          change?: Json
          client_id?: string
          from_status?: Database["public"]["Enums"]["submission_status"] | null
          id?: never
          note?: string | null
          submission_id?: string
          to_status?: Database["public"]["Enums"]["submission_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_submission_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submission_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submission_events_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "backlink_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_submissions: {
        Row: {
          assigned_to: string | null
          block_note: string | null
          block_reason: Database["public"]["Enums"]["submission_block"] | null
          catalog_id: string | null
          check_fails: number
          check_note: string | null
          checked_at: string | null
          client_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          contact_email: string | null
          contact_name: string | null
          contact_url: string | null
          contacted_on: string | null
          cost_note: string | null
          cost_usd: number | null
          created_at: string
          created_by: string | null
          directory_id: string
          final_url: string | null
          follow_up_on: string | null
          id: string
          indexable: boolean | null
          link_kind: Database["public"]["Enums"]["link_kind"] | null
          link_state: Database["public"]["Enums"]["link_found_state"] | null
          listing_url: string | null
          live_on: string | null
          login_id: string | null
          next_check_at: string | null
          notes: string | null
          opportunity_id: string
          outreach_status: string
          page_state: Database["public"]["Enums"]["link_page_state"] | null
          pitch: string | null
          pitch_subject: string | null
          price_asked: number | null
          status: Database["public"]["Enums"]["submission_status"]
          submitted_on: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          block_note?: string | null
          block_reason?: Database["public"]["Enums"]["submission_block"] | null
          catalog_id?: string | null
          check_fails?: number
          check_note?: string | null
          checked_at?: string | null
          client_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_url?: string | null
          contacted_on?: string | null
          cost_note?: string | null
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          directory_id: string
          final_url?: string | null
          follow_up_on?: string | null
          id?: string
          indexable?: boolean | null
          link_kind?: Database["public"]["Enums"]["link_kind"] | null
          link_state?: Database["public"]["Enums"]["link_found_state"] | null
          listing_url?: string | null
          live_on?: string | null
          login_id?: string | null
          next_check_at?: string | null
          notes?: string | null
          opportunity_id: string
          outreach_status?: string
          page_state?: Database["public"]["Enums"]["link_page_state"] | null
          pitch?: string | null
          pitch_subject?: string | null
          price_asked?: number | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitted_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_to?: string | null
          block_note?: string | null
          block_reason?: Database["public"]["Enums"]["submission_block"] | null
          catalog_id?: string | null
          check_fails?: number
          check_note?: string | null
          checked_at?: string | null
          client_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_url?: string | null
          contacted_on?: string | null
          cost_note?: string | null
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          directory_id?: string
          final_url?: string | null
          follow_up_on?: string | null
          id?: string
          indexable?: boolean | null
          link_kind?: Database["public"]["Enums"]["link_kind"] | null
          link_state?: Database["public"]["Enums"]["link_found_state"] | null
          listing_url?: string | null
          live_on?: string | null
          login_id?: string | null
          next_check_at?: string | null
          notes?: string | null
          opportunity_id?: string
          outreach_status?: string
          page_state?: Database["public"]["Enums"]["link_page_state"] | null
          pitch?: string | null
          pitch_subject?: string | null
          price_asked?: number | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitted_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlink_submissions_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "backlink_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "directories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_login_id_fkey"
            columns: ["login_id"]
            isOneToOne: false
            referencedRelation: "client_logins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: true
            referencedRelation: "backlink_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_submissions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_targets: {
        Row: {
          active: boolean
          city: string | null
          client_id: string
          country_iso: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          label: string
          location_code: number
          location_name: string
          region_code: string | null
          region_name: string | null
          search_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          city?: string | null
          client_id: string
          country_iso: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          label: string
          location_code: number
          location_name: string
          region_code?: string | null
          region_name?: string | null
          search_name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          city?: string | null
          client_id?: string
          country_iso?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          label?: string
          location_code?: number
          location_name?: string
          region_code?: string | null
          region_name?: string | null
          search_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlink_targets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_targets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      backlink_weekly_reports: {
        Row: {
          ai_error: string | null
          approved_at: string | null
          approved_by: string | null
          cc: string[]
          client_id: string
          created_at: string
          created_by: string | null
          email_message_id: string | null
          id: string
          message: string | null
          note: string | null
          note_at: string | null
          note_by: string | null
          note_claimed_at: string | null
          note_source: string | null
          pdf_path: string | null
          recipients: string[]
          rows: Json
          rows_at: string
          send_attempts: number
          send_error: string | null
          sending_at: string | null
          sent_at: string | null
          sent_by: string | null
          sent_to: string[]
          status: Database["public"]["Enums"]["report_status"]
          updated_at: string
          view_token: string | null
          viewed_at: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          ai_error?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cc?: string[]
          client_id: string
          created_at?: string
          created_by?: string | null
          email_message_id?: string | null
          id?: string
          message?: string | null
          note?: string | null
          note_at?: string | null
          note_by?: string | null
          note_claimed_at?: string | null
          note_source?: string | null
          pdf_path?: string | null
          recipients?: string[]
          rows?: Json
          rows_at?: string
          send_attempts?: number
          send_error?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_to?: string[]
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
          view_token?: string | null
          viewed_at?: string | null
          week_start: string
        }
        Update: {
          ai_error?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cc?: string[]
          client_id?: string
          created_at?: string
          created_by?: string | null
          email_message_id?: string | null
          id?: string
          message?: string | null
          note?: string | null
          note_at?: string | null
          note_by?: string | null
          note_claimed_at?: string | null
          note_source?: string | null
          pdf_path?: string | null
          recipients?: string[]
          rows?: Json
          rows_at?: string
          send_attempts?: number
          send_error?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_to?: string[]
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
          view_token?: string | null
          viewed_at?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlink_weekly_reports_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_weekly_reports_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_weekly_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_weekly_reports_note_by_fkey"
            columns: ["note_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlink_weekly_reports_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_business_profiles: {
        Row: {
          business_name: string | null
          city: string | null
          client_id: string
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_role: string | null
          country_code: string | null
          description: string | null
          hours: Json | null
          legal_name: string | null
          other_categories: string[]
          phone: string | null
          postal_code: string | null
          preferred_contact: string | null
          primary_category: string | null
          public_email: string | null
          region: string | null
          service_area_business: boolean
          service_areas: string[]
          services: string[]
          street: string | null
          updated_at: string
          updated_by: string | null
          website: string | null
          year_founded: number | null
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          city?: string | null
          client_id: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          country_code?: string | null
          description?: string | null
          hours?: Json | null
          legal_name?: string | null
          other_categories?: string[]
          phone?: string | null
          postal_code?: string | null
          preferred_contact?: string | null
          primary_category?: string | null
          public_email?: string | null
          region?: string | null
          service_area_business?: boolean
          service_areas?: string[]
          services?: string[]
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          website?: string | null
          year_founded?: number | null
        }
        Update: {
          business_name?: string | null
          city?: string | null
          client_id?: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          country_code?: string | null
          description?: string | null
          hours?: Json | null
          legal_name?: string | null
          other_categories?: string[]
          phone?: string | null
          postal_code?: string | null
          preferred_contact?: string | null
          primary_category?: string | null
          public_email?: string | null
          region?: string | null
          service_area_business?: boolean
          service_areas?: string[]
          services?: string[]
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          website?: string | null
          year_founded?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "client_business_profiles_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_business_profiles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_competitors: {
        Row: {
          active: boolean
          added_by: string | null
          client_id: string
          created_at: string
          domain: string
          evidence: Json
          id: string
          name: string | null
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          added_by?: string | null
          client_id: string
          created_at?: string
          domain: string
          evidence?: Json
          id?: string
          name?: string | null
          source?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          added_by?: string | null
          client_id?: string
          created_at?: string
          domain?: string
          evidence?: Json
          id?: string
          name?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_competitors_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_competitors_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_logins: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          has_2fa: boolean
          id: string
          last_viewed_at: string | null
          last_viewed_by: string | null
          notes: string | null
          secret_id: string
          site_name: string
          site_url: string | null
          source: Database["public"]["Enums"]["login_source"]
          username: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          has_2fa?: boolean
          id?: string
          last_viewed_at?: string | null
          last_viewed_by?: string | null
          notes?: string | null
          secret_id: string
          site_name: string
          site_url?: string | null
          source: Database["public"]["Enums"]["login_source"]
          username: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          has_2fa?: boolean
          id?: string
          last_viewed_at?: string | null
          last_viewed_by?: string | null
          notes?: string | null
          secret_id?: string
          site_name?: string
          site_url?: string | null
          source?: Database["public"]["Enums"]["login_source"]
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_logins_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_logins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_logins_last_viewed_by_fkey"
            columns: ["last_viewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_month_plans: {
        Row: {
          client_id: string
          created_at: string
          kind: Database["public"]["Enums"]["deliverable_kind"]
          month: string
          prorated: boolean
          target: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          kind: Database["public"]["Enums"]["deliverable_kind"]
          month: string
          prorated?: boolean
          target: number
        }
        Update: {
          client_id?: string
          created_at?: string
          kind?: Database["public"]["Enums"]["deliverable_kind"]
          month?: string
          prorated?: boolean
          target?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_month_plans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_onboarding: {
        Row: {
          business_status: Database["public"]["Enums"]["onboarding_step_status"]
          client_id: string
          google_access_status: Database["public"]["Enums"]["onboarding_step_status"]
          logins_skipped: boolean
          logins_status: Database["public"]["Enums"]["onboarding_step_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          social_status: Database["public"]["Enums"]["onboarding_step_status"]
          started_at: string | null
          status: Database["public"]["Enums"]["onboarding_status"]
          submitted_at: string | null
          updated_at: string
          website_status: Database["public"]["Enums"]["onboarding_step_status"]
        }
        ComputedFields: never
        Insert: {
          business_status?: Database["public"]["Enums"]["onboarding_step_status"]
          client_id: string
          google_access_status?: Database["public"]["Enums"]["onboarding_step_status"]
          logins_skipped?: boolean
          logins_status?: Database["public"]["Enums"]["onboarding_step_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          social_status?: Database["public"]["Enums"]["onboarding_step_status"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["onboarding_status"]
          submitted_at?: string | null
          updated_at?: string
          website_status?: Database["public"]["Enums"]["onboarding_step_status"]
        }
        Update: {
          business_status?: Database["public"]["Enums"]["onboarding_step_status"]
          client_id?: string
          google_access_status?: Database["public"]["Enums"]["onboarding_step_status"]
          logins_skipped?: boolean
          logins_status?: Database["public"]["Enums"]["onboarding_step_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          social_status?: Database["public"]["Enums"]["onboarding_step_status"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["onboarding_status"]
          submitted_at?: string | null
          updated_at?: string
          website_status?: Database["public"]["Enums"]["onboarding_step_status"]
        }
        Relationships: [
          {
            foreignKeyName: "client_onboarding_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_onboarding_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portal_links: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          last_opened_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          last_opened_at?: string | null
          token: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          last_opened_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_portal_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_reports: {
        Row: {
          ai_error: string | null
          approved_at: string | null
          approved_by: string | null
          attempts: number
          cc: string[]
          claimed_at: string | null
          client_id: string
          created_at: string
          data: Json | null
          data_at: string | null
          data_version: number | null
          email_message_id: string | null
          gen_error: string | null
          hidden_sections: string[]
          id: string
          message: string | null
          month: string
          narrative: Json | null
          narrative_at: string | null
          narrative_by: string | null
          narrative_source: string | null
          pdf_bytes: number | null
          pdf_path: string | null
          recipients: string[]
          requested_at: string
          requested_by: string | null
          send_attempts: number
          send_error: string | null
          sending_at: string | null
          sent_at: string | null
          sent_by: string | null
          sent_to: string[]
          status: Database["public"]["Enums"]["report_status"]
          updated_at: string
          view_token: string | null
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          ai_error?: string | null
          approved_at?: string | null
          approved_by?: string | null
          attempts?: number
          cc?: string[]
          claimed_at?: string | null
          client_id: string
          created_at?: string
          data?: Json | null
          data_at?: string | null
          data_version?: number | null
          email_message_id?: string | null
          gen_error?: string | null
          hidden_sections?: string[]
          id?: string
          message?: string | null
          month: string
          narrative?: Json | null
          narrative_at?: string | null
          narrative_by?: string | null
          narrative_source?: string | null
          pdf_bytes?: number | null
          pdf_path?: string | null
          recipients?: string[]
          requested_at?: string
          requested_by?: string | null
          send_attempts?: number
          send_error?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_to?: string[]
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
          view_token?: string | null
          viewed_at?: string | null
        }
        Update: {
          ai_error?: string | null
          approved_at?: string | null
          approved_by?: string | null
          attempts?: number
          cc?: string[]
          claimed_at?: string | null
          client_id?: string
          created_at?: string
          data?: Json | null
          data_at?: string | null
          data_version?: number | null
          email_message_id?: string | null
          gen_error?: string | null
          hidden_sections?: string[]
          id?: string
          message?: string | null
          month?: string
          narrative?: Json | null
          narrative_at?: string | null
          narrative_by?: string | null
          narrative_source?: string | null
          pdf_bytes?: number | null
          pdf_path?: string | null
          recipients?: string[]
          requested_at?: string
          requested_by?: string | null
          send_attempts?: number
          send_error?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_to?: string[]
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
          view_token?: string | null
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_reports_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_narrative_by_fkey"
            columns: ["narrative_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_request_files: {
        Row: {
          client_id: string
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          request_id: string
          size_bytes: number | null
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          request_id: string
          size_bytes?: number | null
          storage_path: string
        }
        Update: {
          client_id?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          request_id?: string
          size_bytes?: number | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_request_files_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_request_files_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "client_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      client_requests: {
        Row: {
          ask_again_note: string | null
          auto_complete: boolean
          client_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          decision: Database["public"]["Enums"]["request_decision"] | null
          due_on: string | null
          id: string
          instructions: string | null
          internal_note: string | null
          kind: Database["public"]["Enums"]["request_kind"]
          number: number
          options: Json
          owner_id: string | null
          reopen_count: number
          responded_at: string | null
          responder_name: string | null
          response_text: string | null
          status: Database["public"]["Enums"]["request_status"]
          task_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ask_again_note?: string | null
          auto_complete?: boolean
          client_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          decision?: Database["public"]["Enums"]["request_decision"] | null
          due_on?: string | null
          id?: string
          instructions?: string | null
          internal_note?: string | null
          kind: Database["public"]["Enums"]["request_kind"]
          number?: never
          options?: Json
          owner_id?: string | null
          reopen_count?: number
          responded_at?: string | null
          responder_name?: string | null
          response_text?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          task_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          ask_again_note?: string | null
          auto_complete?: boolean
          client_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          decision?: Database["public"]["Enums"]["request_decision"] | null
          due_on?: string | null
          id?: string
          instructions?: string | null
          internal_note?: string | null
          kind?: Database["public"]["Enums"]["request_kind"]
          number?: never
          options?: Json
          owner_id?: string | null
          reopen_count?: number
          responded_at?: string | null
          responder_name?: string | null
          response_text?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          task_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requests_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requests_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      client_services: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          is_main: boolean
          kind: string
          name: string
          page_id: string | null
          position: number
          synonyms: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_main?: boolean
          kind: string
          name: string
          page_id?: string | null
          position?: number
          synonyms?: string[]
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_main?: boolean
          kind?: string
          name?: string
          page_id?: string | null
          position?: number
          synonyms?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_services_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_services_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_services_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "site_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          ai_fixes_target: number
          articles_target: number
          avatar_path: string | null
          backlinks_target: number
          city: string | null
          country_code: string
          created_at: string
          created_by: string | null
          delete_after: string | null
          gbp_posts_target: number
          health: Database["public"]["Enums"]["client_health"]
          health_changed_at: string | null
          health_reason: string | null
          id: string
          industry: string | null
          keywords_target: number
          name: string
          owner_id: string | null
          package: Database["public"]["Enums"]["package_kind"]
          region: string | null
          review_requests_target: number
          slug: string
          stage: Database["public"]["Enums"]["client_stage"]
          started_on: string
          updated_at: string
          website: string | null
          weekly_links_target: number
          weekly_report_on: boolean
        }
        ComputedFields: never
        Insert: {
          ai_fixes_target?: number
          articles_target?: number
          avatar_path?: string | null
          backlinks_target?: number
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          delete_after?: string | null
          gbp_posts_target?: number
          health?: Database["public"]["Enums"]["client_health"]
          health_changed_at?: string | null
          health_reason?: string | null
          id?: string
          industry?: string | null
          keywords_target?: number
          name: string
          owner_id?: string | null
          package?: Database["public"]["Enums"]["package_kind"]
          region?: string | null
          review_requests_target?: number
          slug: string
          stage?: Database["public"]["Enums"]["client_stage"]
          started_on?: string
          updated_at?: string
          website?: string | null
          weekly_links_target?: number
          weekly_report_on?: boolean
        }
        Update: {
          ai_fixes_target?: number
          articles_target?: number
          avatar_path?: string | null
          backlinks_target?: number
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          delete_after?: string | null
          gbp_posts_target?: number
          health?: Database["public"]["Enums"]["client_health"]
          health_changed_at?: string | null
          health_reason?: string | null
          id?: string
          industry?: string | null
          keywords_target?: number
          name?: string
          owner_id?: string | null
          package?: Database["public"]["Enums"]["package_kind"]
          region?: string | null
          review_requests_target?: number
          slug?: string
          stage?: Database["public"]["Enums"]["client_stage"]
          started_on?: string
          updated_at?: string
          website?: string | null
          weekly_links_target?: number
          weekly_report_on?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_articles: {
        Row: {
          approval: Database["public"]["Enums"]["content_approval"]
          approval_by_name: string | null
          approval_decided_at: string | null
          approval_note: string | null
          approval_reminded_at: string | null
          approval_requested_at: string | null
          approved_version: number | null
          assignee_id: string | null
          author: string | null
          author_name: string | null
          body_html: string
          client_id: string
          created_at: string
          created_by: string | null
          delete_after: string | null
          excerpt: string | null
          featured_media_id: string | null
          focus_keyword: string | null
          git_blob_sha: string | null
          git_commit_sha: string | null
          git_committed_at: string | null
          git_connection_id: string | null
          git_deploy_checked_at: string | null
          git_deploy_error: string | null
          git_deploy_state: Database["public"]["Enums"]["git_deploy_state"]
          git_deploy_url: string | null
          git_media: string[]
          git_path: string | null
          id: string
          keyword_id: string | null
          label_id: string | null
          last_error: string | null
          last_synced_at: string | null
          live_url: string | null
          meta_description: string | null
          publish_at: string | null
          published_at: string | null
          removed_at: string | null
          removed_by: string | null
          removed_from: Json | null
          removed_how: string | null
          removed_ref: string | null
          sending_at: string | null
          sent_version: number | null
          seo_pasted_at: string | null
          seo_title: string | null
          site_checked_at: string | null
          site_kind: Database["public"]["Enums"]["content_site_kind"]
          site_missed_at: string | null
          site_misses: number
          site_seen: string | null
          site_state: string
          slug: string | null
          status: Database["public"]["Enums"]["content_status"]
          tags: string[]
          title: string
          topic: string | null
          updated_at: string
          updated_by: string | null
          version: number
          word_count: number
          wp_account_id: string | null
          wp_article_id: string | null
          wp_blog_id: string | null
          wp_categories: number[]
          wp_connection_id: string | null
          wp_modified_gmt: string | null
          wp_post_id: number | null
          wp_status: string | null
          wp_url: string | null
        }
        ComputedFields: never
        Insert: {
          approval?: Database["public"]["Enums"]["content_approval"]
          approval_by_name?: string | null
          approval_decided_at?: string | null
          approval_note?: string | null
          approval_reminded_at?: string | null
          approval_requested_at?: string | null
          approved_version?: number | null
          assignee_id?: string | null
          author?: string | null
          author_name?: string | null
          body_html?: string
          client_id: string
          created_at?: string
          created_by?: string | null
          delete_after?: string | null
          excerpt?: string | null
          featured_media_id?: string | null
          focus_keyword?: string | null
          git_blob_sha?: string | null
          git_commit_sha?: string | null
          git_committed_at?: string | null
          git_connection_id?: string | null
          git_deploy_checked_at?: string | null
          git_deploy_error?: string | null
          git_deploy_state?: Database["public"]["Enums"]["git_deploy_state"]
          git_deploy_url?: string | null
          git_media?: string[]
          git_path?: string | null
          id?: string
          keyword_id?: string | null
          label_id?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          live_url?: string | null
          meta_description?: string | null
          publish_at?: string | null
          published_at?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_from?: Json | null
          removed_how?: string | null
          removed_ref?: string | null
          sending_at?: string | null
          sent_version?: number | null
          seo_pasted_at?: string | null
          seo_title?: string | null
          site_checked_at?: string | null
          site_kind?: Database["public"]["Enums"]["content_site_kind"]
          site_missed_at?: string | null
          site_misses?: number
          site_seen?: string | null
          site_state?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          tags?: string[]
          title?: string
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          word_count?: number
          wp_account_id?: string | null
          wp_article_id?: string | null
          wp_blog_id?: string | null
          wp_categories?: number[]
          wp_connection_id?: string | null
          wp_modified_gmt?: string | null
          wp_post_id?: number | null
          wp_status?: string | null
          wp_url?: string | null
        }
        Update: {
          approval?: Database["public"]["Enums"]["content_approval"]
          approval_by_name?: string | null
          approval_decided_at?: string | null
          approval_note?: string | null
          approval_reminded_at?: string | null
          approval_requested_at?: string | null
          approved_version?: number | null
          assignee_id?: string | null
          author?: string | null
          author_name?: string | null
          body_html?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          delete_after?: string | null
          excerpt?: string | null
          featured_media_id?: string | null
          focus_keyword?: string | null
          git_blob_sha?: string | null
          git_commit_sha?: string | null
          git_committed_at?: string | null
          git_connection_id?: string | null
          git_deploy_checked_at?: string | null
          git_deploy_error?: string | null
          git_deploy_state?: Database["public"]["Enums"]["git_deploy_state"]
          git_deploy_url?: string | null
          git_media?: string[]
          git_path?: string | null
          id?: string
          keyword_id?: string | null
          label_id?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          live_url?: string | null
          meta_description?: string | null
          publish_at?: string | null
          published_at?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_from?: Json | null
          removed_how?: string | null
          removed_ref?: string | null
          sending_at?: string | null
          sent_version?: number | null
          seo_pasted_at?: string | null
          seo_title?: string | null
          site_checked_at?: string | null
          site_kind?: Database["public"]["Enums"]["content_site_kind"]
          site_missed_at?: string | null
          site_misses?: number
          site_seen?: string | null
          site_state?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          tags?: string[]
          title?: string
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          word_count?: number
          wp_account_id?: string | null
          wp_article_id?: string | null
          wp_blog_id?: string | null
          wp_categories?: number[]
          wp_connection_id?: string | null
          wp_modified_gmt?: string | null
          wp_post_id?: number | null
          wp_status?: string | null
          wp_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_articles_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_featured_media_id_fkey"
            columns: ["featured_media_id"]
            isOneToOne: false
            referencedRelation: "content_media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_git_connection_id_fkey"
            columns: ["git_connection_id"]
            isOneToOne: false
            referencedRelation: "git_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "content_labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_wp_account_id_fkey"
            columns: ["wp_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_articles_wp_connection_id_fkey"
            columns: ["wp_connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      content_comments: {
        Row: {
          article_id: string | null
          author_id: string | null
          body: string
          client_id: string
          client_name: string | null
          created_at: string
          from_client: boolean
          id: string
          idea_id: string | null
          post_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          article_id?: string | null
          author_id?: string | null
          body: string
          client_id: string
          client_name?: string | null
          created_at?: string
          from_client?: boolean
          id?: string
          idea_id?: string | null
          post_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          visibility?: string
        }
        Update: {
          article_id?: string | null
          author_id?: string | null
          body?: string
          client_id?: string
          client_name?: string | null
          created_at?: string
          from_client?: boolean
          id?: string
          idea_id?: string | null
          post_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_comments_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_comments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_comments_idea_id_fkey"
            columns: ["idea_id"]
            isOneToOne: false
            referencedRelation: "content_ideas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_comments_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_events: {
        Row: {
          actor_id: string | null
          article_id: string | null
          at: string
          client_id: string
          detail: Json
          id: number
          kind: string
          post_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          article_id?: string | null
          at?: string
          client_id: string
          detail?: Json
          id?: never
          kind: string
          post_id?: string | null
        }
        Update: {
          actor_id?: string | null
          article_id?: string | null
          at?: string
          client_id?: string
          detail?: Json
          id?: never
          kind?: string
          post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_events_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_events_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      content_ideas: {
        Row: {
          article_id: string | null
          assignee_id: string | null
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          keyword_id: string | null
          kind: Database["public"]["Enums"]["content_idea_kind"]
          label_id: string | null
          month: string
          note: string | null
          planned_on: string | null
          post_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article_id?: string | null
          assignee_id?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          keyword_id?: string | null
          kind: Database["public"]["Enums"]["content_idea_kind"]
          label_id?: string | null
          month: string
          note?: string | null
          planned_on?: string | null
          post_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          article_id?: string | null
          assignee_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          keyword_id?: string | null
          kind?: Database["public"]["Enums"]["content_idea_kind"]
          label_id?: string | null
          month?: string
          note?: string | null
          planned_on?: string | null
          post_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_ideas_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "content_labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_ideas_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      content_labels: {
        Row: {
          archived_at: string | null
          client_id: string
          color_slot: number
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          client_id: string
          color_slot?: number
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          client_id?: string
          color_slot?: number
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_labels_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_labels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_media: {
        Row: {
          alt_text: string | null
          bytes: number
          client_id: string
          created_at: string
          created_by: string | null
          duration_s: number | null
          file_name: string
          height: number | null
          id: string
          kind: Database["public"]["Enums"]["content_media_kind"]
          mime: string
          storage_path: string
          tags: string[]
          thumb_path: string | null
          title: string | null
          width: number | null
          zernio_uploaded_at: string | null
          zernio_url: string | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          bytes: number
          client_id: string
          created_at?: string
          created_by?: string | null
          duration_s?: number | null
          file_name: string
          height?: number | null
          id?: string
          kind: Database["public"]["Enums"]["content_media_kind"]
          mime: string
          storage_path: string
          tags?: string[]
          thumb_path?: string | null
          title?: string | null
          width?: number | null
          zernio_uploaded_at?: string | null
          zernio_url?: string | null
        }
        Update: {
          alt_text?: string | null
          bytes?: number
          client_id?: string
          created_at?: string
          created_by?: string | null
          duration_s?: number | null
          file_name?: string
          height?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["content_media_kind"]
          mime?: string
          storage_path?: string
          tags?: string[]
          thumb_path?: string | null
          title?: string | null
          width?: number | null
          zernio_uploaded_at?: string | null
          zernio_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_media_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_media_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_post_metrics: {
        Row: {
          clicks: number | null
          client_id: string
          comments: number | null
          engagement_rate: number | null
          impressions: number | null
          likes: number | null
          post_id: string
          reach: number | null
          saves: number | null
          shares: number | null
          synced_at: string
          target_id: string
          views: number | null
        }
        ComputedFields: never
        Insert: {
          clicks?: number | null
          client_id: string
          comments?: number | null
          engagement_rate?: number | null
          impressions?: number | null
          likes?: number | null
          post_id: string
          reach?: number | null
          saves?: number | null
          shares?: number | null
          synced_at?: string
          target_id: string
          views?: number | null
        }
        Update: {
          clicks?: number | null
          client_id?: string
          comments?: number | null
          engagement_rate?: number | null
          impressions?: number | null
          likes?: number | null
          post_id?: string
          reach?: number | null
          saves?: number | null
          shares?: number | null
          synced_at?: string
          target_id?: string
          views?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "content_post_metrics_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_post_metrics_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_post_metrics_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: true
            referencedRelation: "content_post_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      content_post_targets: {
        Row: {
          account_name: string | null
          client_id: string
          custom_content: string | null
          custom_media_ids: string[] | null
          error_category: string | null
          error_message: string | null
          error_source: string | null
          id: string
          platform: Database["public"]["Enums"]["social_platform"]
          platform_post_id: string | null
          platform_post_url: string | null
          post_id: string
          published_at: string | null
          settings: Json
          social_account_id: string | null
          status: Database["public"]["Enums"]["content_target_status"]
          updated_at: string
          zernio_account_id: string
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          client_id: string
          custom_content?: string | null
          custom_media_ids?: string[] | null
          error_category?: string | null
          error_message?: string | null
          error_source?: string | null
          id?: string
          platform: Database["public"]["Enums"]["social_platform"]
          platform_post_id?: string | null
          platform_post_url?: string | null
          post_id: string
          published_at?: string | null
          settings?: Json
          social_account_id?: string | null
          status?: Database["public"]["Enums"]["content_target_status"]
          updated_at?: string
          zernio_account_id: string
        }
        Update: {
          account_name?: string | null
          client_id?: string
          custom_content?: string | null
          custom_media_ids?: string[] | null
          error_category?: string | null
          error_message?: string | null
          error_source?: string | null
          id?: string
          platform?: Database["public"]["Enums"]["social_platform"]
          platform_post_id?: string | null
          platform_post_url?: string | null
          post_id?: string
          published_at?: string | null
          settings?: Json
          social_account_id?: string | null
          status?: Database["public"]["Enums"]["content_target_status"]
          updated_at?: string
          zernio_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_post_targets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_post_targets_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_post_targets_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      content_posts: {
        Row: {
          approval: Database["public"]["Enums"]["content_approval"]
          approval_by_name: string | null
          approval_decided_at: string | null
          approval_note: string | null
          approval_reminded_at: string | null
          approval_requested_at: string | null
          approved_version: number | null
          assignee_id: string | null
          client_id: string
          content: string
          created_at: string
          created_by: string | null
          id: string
          label_id: string | null
          last_error: string | null
          last_event_at: string | null
          last_synced_at: string | null
          media_ids: string[]
          published_at: string | null
          scheduled_for: string | null
          sending_at: string | null
          sent_version: number | null
          series_id: string | null
          status: Database["public"]["Enums"]["content_status"]
          timezone: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
          version: number
          zernio_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval?: Database["public"]["Enums"]["content_approval"]
          approval_by_name?: string | null
          approval_decided_at?: string | null
          approval_note?: string | null
          approval_reminded_at?: string | null
          approval_requested_at?: string | null
          approved_version?: number | null
          assignee_id?: string | null
          client_id: string
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label_id?: string | null
          last_error?: string | null
          last_event_at?: string | null
          last_synced_at?: string | null
          media_ids?: string[]
          published_at?: string | null
          scheduled_for?: string | null
          sending_at?: string | null
          sent_version?: number | null
          series_id?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          timezone?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          zernio_post_id?: string | null
        }
        Update: {
          approval?: Database["public"]["Enums"]["content_approval"]
          approval_by_name?: string | null
          approval_decided_at?: string | null
          approval_note?: string | null
          approval_reminded_at?: string | null
          approval_requested_at?: string | null
          approved_version?: number | null
          assignee_id?: string | null
          client_id?: string
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label_id?: string | null
          last_error?: string | null
          last_event_at?: string | null
          last_synced_at?: string | null
          media_ids?: string[]
          published_at?: string | null
          scheduled_for?: string | null
          sending_at?: string | null
          sent_version?: number | null
          series_id?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          timezone?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          zernio_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_posts_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_posts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_posts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_posts_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "content_labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_posts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_settings: {
        Row: {
          approval_articles: string
          approval_overdue: string
          approval_posts: string
          best_times: Json | null
          best_times_at: string | null
          client_id: string
          default_cta_url: string | null
          git_connection_id: string | null
          git_default_author: string | null
          git_default_tags: string[]
          pending_removals: string[]
          signature: string | null
          site_kind: Database["public"]["Enums"]["content_site_kind"]
          timezone: string
          updated_at: string
          updated_by: string | null
          utm_campaign: string | null
          utm_enabled: boolean
          voice: string | null
          voice_avoid: string | null
          wp_account_id: string | null
          wp_blog_id: string | null
          wp_blog_name: string | null
          wp_connector_connection_id: string | null
          wp_default_author: string | null
          wp_default_categories: number[]
          wp_default_tags: string[]
          wp_site_url: string | null
        }
        ComputedFields: never
        Insert: {
          approval_articles?: string
          approval_overdue?: string
          approval_posts?: string
          best_times?: Json | null
          best_times_at?: string | null
          client_id: string
          default_cta_url?: string | null
          git_connection_id?: string | null
          git_default_author?: string | null
          git_default_tags?: string[]
          pending_removals?: string[]
          signature?: string | null
          site_kind?: Database["public"]["Enums"]["content_site_kind"]
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          utm_campaign?: string | null
          utm_enabled?: boolean
          voice?: string | null
          voice_avoid?: string | null
          wp_account_id?: string | null
          wp_blog_id?: string | null
          wp_blog_name?: string | null
          wp_connector_connection_id?: string | null
          wp_default_author?: string | null
          wp_default_categories?: number[]
          wp_default_tags?: string[]
          wp_site_url?: string | null
        }
        Update: {
          approval_articles?: string
          approval_overdue?: string
          approval_posts?: string
          best_times?: Json | null
          best_times_at?: string | null
          client_id?: string
          default_cta_url?: string | null
          git_connection_id?: string | null
          git_default_author?: string | null
          git_default_tags?: string[]
          pending_removals?: string[]
          signature?: string | null
          site_kind?: Database["public"]["Enums"]["content_site_kind"]
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          utm_campaign?: string | null
          utm_enabled?: boolean
          voice?: string | null
          voice_avoid?: string | null
          wp_account_id?: string | null
          wp_blog_id?: string | null
          wp_blog_name?: string | null
          wp_connector_connection_id?: string | null
          wp_default_author?: string | null
          wp_default_categories?: number[]
          wp_default_tags?: string[]
          wp_site_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_settings_git_connection_id_fkey"
            columns: ["git_connection_id"]
            isOneToOne: false
            referencedRelation: "git_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_settings_wp_account_id_fkey"
            columns: ["wp_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_settings_wp_connector_connection_id_fkey"
            columns: ["wp_connector_connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      content_snippets: {
        Row: {
          body: string
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          name: string
          updated_at?: string
        }
        Update: {
          body?: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_snippets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_snippets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_versions: {
        Row: {
          actor_id: string | null
          article_id: string | null
          client_id: string
          created_at: string
          id: number
          post_id: string | null
          snapshot: Json
          version: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          article_id?: string | null
          client_id: string
          created_at?: string
          id?: never
          post_id?: string | null
          snapshot: Json
          version: number
        }
        Update: {
          actor_id?: string | null
          article_id?: string | null
          client_id?: string
          created_at?: string
          id?: never
          post_id?: string | null
          snapshot?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "content_versions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_versions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_versions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_versions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_alerts: {
        Row: {
          key: string
          kind: string
          month: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          key: string
          kind: string
          month: string
          sent_at?: string
        }
        Update: {
          key?: string
          kind?: string
          month?: string
          sent_at?: string
        }
        Relationships: []
      }
      deleted_clients: {
        Row: {
          attempts: number
          cancelled: Json
          client_id: string
          delete_after: string
          deleted_at: string | null
          id: string
          kept_files: string[]
          last_attempt_at: string | null
          last_error: string | null
          name: string
          previous_stage: Database["public"]["Enums"]["client_stage"]
          requested_at: string
          requested_by: string | null
          restored_at: string | null
          restored_by: string | null
          slug: string
          status: string
          summary: Json
          website: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          cancelled?: Json
          client_id: string
          delete_after: string
          deleted_at?: string | null
          id?: string
          kept_files?: string[]
          last_attempt_at?: string | null
          last_error?: string | null
          name: string
          previous_stage: Database["public"]["Enums"]["client_stage"]
          requested_at?: string
          requested_by?: string | null
          restored_at?: string | null
          restored_by?: string | null
          slug: string
          status?: string
          summary?: Json
          website?: string | null
        }
        Update: {
          attempts?: number
          cancelled?: Json
          client_id?: string
          delete_after?: string
          deleted_at?: string | null
          id?: string
          kept_files?: string[]
          last_attempt_at?: string | null
          last_error?: string | null
          name?: string
          previous_stage?: Database["public"]["Enums"]["client_stage"]
          requested_at?: string
          requested_by?: string | null
          restored_at?: string | null
          restored_by?: string | null
          slug?: string
          status?: string
          summary?: Json
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deleted_clients_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deleted_clients_restored_by_fkey"
            columns: ["restored_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      dfs_calls: {
        Row: {
          api: Database["public"]["Enums"]["dfs_api"]
          client_id: string | null
          client_ref: string | null
          cost_usd: number
          created_at: string
          endpoint: string
          error: string | null
          feature: string | null
          http_status: number | null
          id: number
          items: number
          ms: number | null
          ref: string | null
          status_code: number | null
          tasks: number
        }
        ComputedFields: never
        Insert: {
          api: Database["public"]["Enums"]["dfs_api"]
          client_id?: string | null
          client_ref?: string | null
          cost_usd?: number
          created_at?: string
          endpoint: string
          error?: string | null
          feature?: string | null
          http_status?: number | null
          id?: never
          items?: number
          ms?: number | null
          ref?: string | null
          status_code?: number | null
          tasks?: number
        }
        Update: {
          api?: Database["public"]["Enums"]["dfs_api"]
          client_id?: string | null
          client_ref?: string | null
          cost_usd?: number
          created_at?: string
          endpoint?: string
          error?: string | null
          feature?: string | null
          http_status?: number | null
          id?: never
          items?: number
          ms?: number | null
          ref?: string | null
          status_code?: number | null
          tasks?: number
        }
        Relationships: [
          {
            foreignKeyName: "dfs_calls_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      dfs_locations: {
        Row: {
          code: number
          country_iso: string | null
          name: string
          parent_code: number | null
          source: string
          synced_at: string
          type: string | null
        }
        ComputedFields: never
        Insert: {
          code: number
          country_iso?: string | null
          name: string
          parent_code?: number | null
          source: string
          synced_at?: string
          type?: string | null
        }
        Update: {
          code?: number
          country_iso?: string | null
          name?: string
          parent_code?: number | null
          source?: string
          synced_at?: string
          type?: string | null
        }
        Relationships: []
      }
      dfs_settings: {
        Row: {
          ai_gap_max_sites: number
          ai_gap_min_shared: number
          ai_gap_runs_per_client_month: number
          ai_monthly_budget_usd: number
          ai_search_max_run_usd: number
          ai_search_max_web_searches: number
          ai_search_monthly_budget_usd: number
          ai_search_runs_per_client_month: number
          aiv_access: string
          aiv_access_checked_at: string | null
          aiv_answer_retention_days: number
          aiv_claude_model: string | null
          aiv_last_cleanup_at: string | null
          aiv_manual_runs_per_client_month: number
          aiv_max_run_usd: number
          aiv_monthly_budget_usd: number
          aiv_perplexity_model: string | null
          aiv_prompts_per_client: number
          anthropic_credit_at: string | null
          anthropic_credit_usd: number | null
          backlink_runs_per_client_month: number
          backlinks_access: string
          backlinks_access_checked_at: string | null
          backlinks_budget_usd: number
          id: boolean
          last_balance_at: string | null
          last_balance_usd: number | null
          last_locations_sync_at: string | null
          low_balance_usd: number
          monthly_budget_usd: number
          rank_scans_per_client_month: number
          research_runs_per_client_month: number
          updated_at: string
          updated_by: string | null
          web_search_price_usd: number
          zernio_accounts: number | null
          zernio_costs_at: string | null
          zernio_costs_error: string | null
          zernio_credit_usd: number | null
          zernio_month_usd: number | null
          zernio_x_limit_usd: number | null
          zernio_x_spend_usd: number | null
        }
        ComputedFields: never
        Insert: {
          ai_gap_max_sites?: number
          ai_gap_min_shared?: number
          ai_gap_runs_per_client_month?: number
          ai_monthly_budget_usd?: number
          ai_search_max_run_usd?: number
          ai_search_max_web_searches?: number
          ai_search_monthly_budget_usd?: number
          ai_search_runs_per_client_month?: number
          aiv_access?: string
          aiv_access_checked_at?: string | null
          aiv_answer_retention_days?: number
          aiv_claude_model?: string | null
          aiv_last_cleanup_at?: string | null
          aiv_manual_runs_per_client_month?: number
          aiv_max_run_usd?: number
          aiv_monthly_budget_usd?: number
          aiv_perplexity_model?: string | null
          aiv_prompts_per_client?: number
          anthropic_credit_at?: string | null
          anthropic_credit_usd?: number | null
          backlink_runs_per_client_month?: number
          backlinks_access?: string
          backlinks_access_checked_at?: string | null
          backlinks_budget_usd?: number
          id?: boolean
          last_balance_at?: string | null
          last_balance_usd?: number | null
          last_locations_sync_at?: string | null
          low_balance_usd?: number
          monthly_budget_usd?: number
          rank_scans_per_client_month?: number
          research_runs_per_client_month?: number
          updated_at?: string
          updated_by?: string | null
          web_search_price_usd?: number
          zernio_accounts?: number | null
          zernio_costs_at?: string | null
          zernio_costs_error?: string | null
          zernio_credit_usd?: number | null
          zernio_month_usd?: number | null
          zernio_x_limit_usd?: number | null
          zernio_x_spend_usd?: number | null
        }
        Update: {
          ai_gap_max_sites?: number
          ai_gap_min_shared?: number
          ai_gap_runs_per_client_month?: number
          ai_monthly_budget_usd?: number
          ai_search_max_run_usd?: number
          ai_search_max_web_searches?: number
          ai_search_monthly_budget_usd?: number
          ai_search_runs_per_client_month?: number
          aiv_access?: string
          aiv_access_checked_at?: string | null
          aiv_answer_retention_days?: number
          aiv_claude_model?: string | null
          aiv_last_cleanup_at?: string | null
          aiv_manual_runs_per_client_month?: number
          aiv_max_run_usd?: number
          aiv_monthly_budget_usd?: number
          aiv_perplexity_model?: string | null
          aiv_prompts_per_client?: number
          anthropic_credit_at?: string | null
          anthropic_credit_usd?: number | null
          backlink_runs_per_client_month?: number
          backlinks_access?: string
          backlinks_access_checked_at?: string | null
          backlinks_budget_usd?: number
          id?: boolean
          last_balance_at?: string | null
          last_balance_usd?: number | null
          last_locations_sync_at?: string | null
          low_balance_usd?: number
          monthly_budget_usd?: number
          rank_scans_per_client_month?: number
          research_runs_per_client_month?: number
          updated_at?: string
          updated_by?: string | null
          web_search_price_usd?: number
          zernio_accounts?: number | null
          zernio_costs_at?: string | null
          zernio_costs_error?: string | null
          zernio_credit_usd?: number | null
          zernio_month_usd?: number | null
          zernio_x_limit_usd?: number | null
          zernio_x_spend_usd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "dfs_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      directories: {
        Row: {
          authority: number | null
          authority_checked_at: string | null
          authority_raw: number | null
          authority_source: string | null
          authority_status: string | null
          blocked_at: string | null
          blocked_by: string | null
          blocked_reason: string | null
          city: string | null
          core_buyer: string[]
          core_countries: string[]
          core_industries: string[]
          core_offering: string[]
          core_reach: string[]
          cost_type: string
          country_code: string | null
          domain: string
          first_seen_at: string
          geo_scope: string
          id: string
          industries: string[]
          is_core: boolean
          last_seen_at: string
          name: string
          notes: string | null
          rank_target: string
          region: string | null
          site_key: string
          spam_score: number | null
          status: Database["public"]["Enums"]["directory_status"]
          submit_url: string | null
          type: Database["public"]["Enums"]["directory_type"]
          type_source: string
          updated_at: string
          updated_by: string | null
          weekly_ok: boolean
        }
        ComputedFields: never
        Insert: {
          authority?: never
          authority_checked_at?: string | null
          authority_raw?: number | null
          authority_source?: string | null
          authority_status?: string | null
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          city?: string | null
          core_buyer?: string[]
          core_countries?: string[]
          core_industries?: string[]
          core_offering?: string[]
          core_reach?: string[]
          cost_type?: string
          country_code?: string | null
          domain: string
          first_seen_at?: string
          geo_scope?: string
          id?: string
          industries?: string[]
          is_core?: boolean
          last_seen_at?: string
          name: string
          notes?: string | null
          rank_target: string
          region?: string | null
          site_key: string
          spam_score?: number | null
          status?: Database["public"]["Enums"]["directory_status"]
          submit_url?: string | null
          type?: Database["public"]["Enums"]["directory_type"]
          type_source?: string
          updated_at?: string
          updated_by?: string | null
          weekly_ok?: boolean
        }
        Update: {
          authority?: never
          authority_checked_at?: string | null
          authority_raw?: number | null
          authority_source?: string | null
          authority_status?: string | null
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          city?: string | null
          core_buyer?: string[]
          core_countries?: string[]
          core_industries?: string[]
          core_offering?: string[]
          core_reach?: string[]
          cost_type?: string
          country_code?: string | null
          domain?: string
          first_seen_at?: string
          geo_scope?: string
          id?: string
          industries?: string[]
          is_core?: boolean
          last_seen_at?: string
          name?: string
          notes?: string | null
          rank_target?: string
          region?: string | null
          site_key?: string
          spam_score?: number | null
          status?: Database["public"]["Enums"]["directory_status"]
          submit_url?: string | null
          type?: Database["public"]["Enums"]["directory_type"]
          type_source?: string
          updated_at?: string
          updated_by?: string | null
          weekly_ok?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "directories_blocked_by_fkey"
            columns: ["blocked_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "directories_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_costs: {
        Row: {
          amount_usd: number
          created_at: string
          created_by: string | null
          ends_month: string | null
          id: string
          name: string
          note: string | null
          split: string
          starts_month: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_usd: number
          created_at?: string
          created_by?: string | null
          ends_month?: string | null
          id?: string
          name: string
          note?: string | null
          split?: string
          starts_month: string
          updated_at?: string
        }
        Update: {
          amount_usd?: number
          created_at?: string
          created_by?: string | null
          ends_month?: string | null
          id?: string
          name?: string
          note?: string | null
          split?: string
          starts_month?: string
          updated_at?: string
        }
        Relationships: []
      }
      git_connect_attempts: {
        Row: {
          client_id: string
          connection_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          installation_id: number | null
          key_hash: string
          onboarding_link_id: string | null
          origin: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          installation_id?: number | null
          key_hash: string
          onboarding_link_id?: string | null
          origin: string
          used_at?: string | null
        }
        Update: {
          client_id?: string
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          installation_id?: number | null
          key_hash?: string
          onboarding_link_id?: string | null
          origin?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "git_connect_attempts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "git_connect_attempts_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "git_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "git_connect_attempts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "git_connect_attempts_onboarding_link_id_fkey"
            columns: ["onboarding_link_id"]
            isOneToOne: false
            referencedRelation: "onboarding_links"
            referencedColumns: ["id"]
          },
        ]
      }
      git_connection_secrets: {
        Row: {
          connection_id: string
          deploy_hook_secret_id: string | null
          token_secret_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          deploy_hook_secret_id?: string | null
          token_secret_id?: string | null
          updated_at?: string
        }
        Update: {
          connection_id?: string
          deploy_hook_secret_id?: string | null
          token_secret_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "git_connection_secrets_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: true
            referencedRelation: "git_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      git_connections: {
        Row: {
          auth_method: Database["public"]["Enums"]["git_auth_method"]
          branch: string
          client_id: string
          collection: string | null
          commit_email: string | null
          commit_name: string | null
          config_path: string | null
          created_at: string
          created_by: string | null
          date_format: string | null
          detected: Json
          extension: string
          field_map: Json
          folder: string | null
          format: string
          id: string
          installation_id: number | null
          last_checked_at: string | null
          last_error: string | null
          media_folder: string | null
          owner: string
          pending_removals: string[]
          posts_checked_at: string | null
          public_folder: string | null
          repo: string
          repo_id: number | null
          seen_head: string | null
          site_url: string | null
          slug_template: string
          status: Database["public"]["Enums"]["git_connection_status"]
          token_expires_at: string | null
          updated_at: string
          url_pattern: string | null
        }
        ComputedFields: never
        Insert: {
          auth_method: Database["public"]["Enums"]["git_auth_method"]
          branch?: string
          client_id: string
          collection?: string | null
          commit_email?: string | null
          commit_name?: string | null
          config_path?: string | null
          created_at?: string
          created_by?: string | null
          date_format?: string | null
          detected?: Json
          extension?: string
          field_map?: Json
          folder?: string | null
          format?: string
          id?: string
          installation_id?: number | null
          last_checked_at?: string | null
          last_error?: string | null
          media_folder?: string | null
          owner: string
          pending_removals?: string[]
          posts_checked_at?: string | null
          public_folder?: string | null
          repo: string
          repo_id?: number | null
          seen_head?: string | null
          site_url?: string | null
          slug_template?: string
          status?: Database["public"]["Enums"]["git_connection_status"]
          token_expires_at?: string | null
          updated_at?: string
          url_pattern?: string | null
        }
        Update: {
          auth_method?: Database["public"]["Enums"]["git_auth_method"]
          branch?: string
          client_id?: string
          collection?: string | null
          commit_email?: string | null
          commit_name?: string | null
          config_path?: string | null
          created_at?: string
          created_by?: string | null
          date_format?: string | null
          detected?: Json
          extension?: string
          field_map?: Json
          folder?: string | null
          format?: string
          id?: string
          installation_id?: number | null
          last_checked_at?: string | null
          last_error?: string | null
          media_folder?: string | null
          owner?: string
          pending_removals?: string[]
          posts_checked_at?: string | null
          public_folder?: string | null
          repo?: string
          repo_id?: number | null
          seen_head?: string | null
          site_url?: string | null
          slug_template?: string
          status?: Database["public"]["Enums"]["git_connection_status"]
          token_expires_at?: string | null
          updated_at?: string
          url_pattern?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "git_connections_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "git_connections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_article_hits: {
        Row: {
          article_id: string
          client_id: string
          close: number
          early: boolean
          exact: number
          keyword_id: string
          level: string
          matched_at: string
          quotes: Json
          zones: Json
        }
        ComputedFields: never
        Insert: {
          article_id: string
          client_id: string
          close?: number
          early?: boolean
          exact?: number
          keyword_id: string
          level: string
          matched_at?: string
          quotes?: Json
          zones?: Json
        }
        Update: {
          article_id?: string
          client_id?: string
          close?: number
          early?: boolean
          exact?: number
          keyword_id?: string
          level?: string
          matched_at?: string
          quotes?: Json
          zones?: Json
        }
        Relationships: [
          {
            foreignKeyName: "keyword_article_hits_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_article_hits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_article_hits_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_article_queue: {
        Row: {
          article_id: string
          client_id: string
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          client_id: string
          queued_at?: string
        }
        Update: {
          article_id?: string
          client_id?: string
          queued_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "keyword_article_queue_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: true
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_article_queue_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_candidates: {
        Row: {
          client_id: string
          competition: number | null
          competitor_domains: string[]
          core_keyword: string | null
          cpc: number | null
          decided_at: string | null
          decided_by: string | null
          difficulty: number | null
          dismiss_reason: string | null
          first_seen_run: string | null
          intent: string | null
          keyword_norm: string
          last_seen_run: string | null
          local_volume: number | null
          market_id: string
          national_volume: number | null
          phrase: string
          ranked_position: number | null
          ranked_url: string | null
          score: number
          score_parts: Json
          sources: string[]
          status: Database["public"]["Enums"]["candidate_status"]
          topic: string | null
          trend_yearly: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          competition?: number | null
          competitor_domains?: string[]
          core_keyword?: string | null
          cpc?: number | null
          decided_at?: string | null
          decided_by?: string | null
          difficulty?: number | null
          dismiss_reason?: string | null
          first_seen_run?: string | null
          intent?: string | null
          keyword_norm: string
          last_seen_run?: string | null
          local_volume?: number | null
          market_id: string
          national_volume?: number | null
          phrase: string
          ranked_position?: number | null
          ranked_url?: string | null
          score?: number
          score_parts?: Json
          sources?: string[]
          status?: Database["public"]["Enums"]["candidate_status"]
          topic?: string | null
          trend_yearly?: number | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          competition?: number | null
          competitor_domains?: string[]
          core_keyword?: string | null
          cpc?: number | null
          decided_at?: string | null
          decided_by?: string | null
          difficulty?: number | null
          dismiss_reason?: string | null
          first_seen_run?: string | null
          intent?: string | null
          keyword_norm?: string
          last_seen_run?: string | null
          local_volume?: number | null
          market_id?: string
          national_volume?: number | null
          phrase?: string
          ranked_position?: number | null
          ranked_url?: string | null
          score?: number
          score_parts?: Json
          sources?: string[]
          status?: Database["public"]["Enums"]["candidate_status"]
          topic?: string | null
          trend_yearly?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "keyword_candidates_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_candidates_first_seen_run_fkey"
            columns: ["first_seen_run"]
            isOneToOne: false
            referencedRelation: "keyword_research_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_candidates_last_seen_run_fkey"
            columns: ["last_seen_run"]
            isOneToOne: false
            referencedRelation: "keyword_research_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_candidates_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_markets: {
        Row: {
          client_id: string
          created_at: string
          keyword_id: string
          market_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          keyword_id: string
          market_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          keyword_id?: string
          market_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "keyword_markets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_markets_keyword_id_client_id_fkey"
            columns: ["keyword_id", "client_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "keyword_markets_market_id_client_id_fkey"
            columns: ["market_id", "client_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id", "client_id"]
          },
        ]
      }
      keyword_metrics: {
        Row: {
          competition: number | null
          competition_level: string | null
          core_keyword: string | null
          cpc: number | null
          fetched_at: string
          keyword_difficulty: number | null
          keyword_norm: string
          language_code: string
          location_code: number
          main_intent: string | null
          monthly_searches: Json | null
          search_volume: number | null
          source: string
          trend_yearly: number | null
        }
        ComputedFields: never
        Insert: {
          competition?: number | null
          competition_level?: string | null
          core_keyword?: string | null
          cpc?: number | null
          fetched_at?: string
          keyword_difficulty?: number | null
          keyword_norm: string
          language_code: string
          location_code: number
          main_intent?: string | null
          monthly_searches?: Json | null
          search_volume?: number | null
          source: string
          trend_yearly?: number | null
        }
        Update: {
          competition?: number | null
          competition_level?: string | null
          core_keyword?: string | null
          cpc?: number | null
          fetched_at?: string
          keyword_difficulty?: number | null
          keyword_norm?: string
          language_code?: string
          location_code?: number
          main_intent?: string | null
          monthly_searches?: Json | null
          search_volume?: number | null
          source?: string
          trend_yearly?: number | null
        }
        Relationships: []
      }
      keyword_page_hits: {
        Row: {
          client_id: string
          close: number
          early: boolean
          exact: number
          first_seen_at: string
          keyword_id: string
          level: string
          matched_at: string
          page_id: string
          quotes: Json
          zones: Json
        }
        ComputedFields: never
        Insert: {
          client_id: string
          close?: number
          early?: boolean
          exact?: number
          first_seen_at?: string
          keyword_id: string
          level: string
          matched_at?: string
          page_id: string
          quotes?: Json
          zones?: Json
        }
        Update: {
          client_id?: string
          close?: number
          early?: boolean
          exact?: number
          first_seen_at?: string
          keyword_id?: string
          level?: string
          matched_at?: string
          page_id?: string
          quotes?: Json
          zones?: Json
        }
        Relationships: [
          {
            foreignKeyName: "keyword_page_hits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_page_hits_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_page_hits_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "site_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_placement_events: {
        Row: {
          actor_id: string | null
          client_id: string
          created_at: string
          id: number
          keyword_id: string
          kind: string
          meta: Json
          page_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          client_id: string
          created_at?: string
          id?: never
          keyword_id: string
          kind: string
          meta?: Json
          page_id?: string | null
        }
        Update: {
          actor_id?: string | null
          client_id?: string
          created_at?: string
          id?: never
          keyword_id?: string
          kind?: string
          meta?: Json
          page_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "keyword_placement_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_placement_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_placement_events_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_placement_events_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "site_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_ranks: {
        Row: {
          check_id: string
          check_url: string | null
          client_id: string
          engine: Database["public"]["Enums"]["rank_engine"]
          in_ai_overview: boolean
          keyword_id: string
          local_pack_position: number | null
          maps_rating: number | null
          maps_reviews: number | null
          matched_domain: string | null
          position: number | null
          rank_absolute: number | null
          serp_features: string[]
          title: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          check_id: string
          check_url?: string | null
          client_id: string
          engine: Database["public"]["Enums"]["rank_engine"]
          in_ai_overview?: boolean
          keyword_id: string
          local_pack_position?: number | null
          maps_rating?: number | null
          maps_reviews?: number | null
          matched_domain?: string | null
          position?: number | null
          rank_absolute?: number | null
          serp_features?: string[]
          title?: string | null
          url?: string | null
        }
        Update: {
          check_id?: string
          check_url?: string | null
          client_id?: string
          engine?: Database["public"]["Enums"]["rank_engine"]
          in_ai_overview?: boolean
          keyword_id?: string
          local_pack_position?: number | null
          maps_rating?: number | null
          maps_reviews?: number | null
          matched_domain?: string | null
          position?: number | null
          rank_absolute?: number | null
          serp_features?: string[]
          title?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "keyword_ranks_check_id_client_id_engine_fkey"
            columns: ["check_id", "client_id", "engine"]
            isOneToOne: false
            referencedRelation: "rank_checks"
            referencedColumns: ["id", "client_id", "engine"]
          },
          {
            foreignKeyName: "keyword_ranks_keyword_id_client_id_fkey"
            columns: ["keyword_id", "client_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id", "client_id"]
          },
        ]
      }
      keyword_research_runs: {
        Row: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          market_id: string | null
          params: Json
          started_at: string | null
          status: Database["public"]["Enums"]["research_status"]
          step: number
          trigger: Database["public"]["Enums"]["research_trigger"]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          market_id?: string | null
          params?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["research_status"]
          step?: number
          trigger?: Database["public"]["Enums"]["research_trigger"]
        }
        Update: {
          attempts?: number
          client_id?: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          market_id?: string | null
          params?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["research_status"]
          step?: number
          trigger?: Database["public"]["Enums"]["research_trigger"]
        }
        Relationships: [
          {
            foreignKeyName: "keyword_research_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_research_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_research_runs_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_role_events: {
        Row: {
          actor_id: string | null
          client_id: string
          created_at: string
          from_role: Database["public"]["Enums"]["keyword_role"] | null
          id: number
          keyword_id: string
          kind: string
          reason: string | null
          to_role: Database["public"]["Enums"]["keyword_role"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          client_id: string
          created_at?: string
          from_role?: Database["public"]["Enums"]["keyword_role"] | null
          id?: never
          keyword_id: string
          kind: string
          reason?: string | null
          to_role?: Database["public"]["Enums"]["keyword_role"] | null
        }
        Update: {
          actor_id?: string | null
          client_id?: string
          created_at?: string
          from_role?: Database["public"]["Enums"]["keyword_role"] | null
          id?: never
          keyword_id?: string
          kind?: string
          reason?: string | null
          to_role?: Database["public"]["Enums"]["keyword_role"] | null
        }
        Relationships: [
          {
            foreignKeyName: "keyword_role_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_role_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_role_events_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_serps: {
        Row: {
          check_id: string | null
          checked_at: string
          client_id: string
          featured_snippet: boolean
          keyword_id: string
          local_pack_at: number | null
          market_id: string
          people_also_ask: boolean
          top: Json
        }
        ComputedFields: never
        Insert: {
          check_id?: string | null
          checked_at?: string
          client_id: string
          featured_snippet?: boolean
          keyword_id: string
          local_pack_at?: number | null
          market_id: string
          people_also_ask?: boolean
          top?: Json
        }
        Update: {
          check_id?: string | null
          checked_at?: string
          client_id?: string
          featured_snippet?: boolean
          keyword_id?: string
          local_pack_at?: number | null
          market_id?: string
          people_also_ask?: boolean
          top?: Json
        }
        Relationships: [
          {
            foreignKeyName: "keyword_serps_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "rank_checks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_serps_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_serps_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_serps_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      keywords: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          archived_reason: string | null
          client_id: string
          created_at: string
          created_by: string | null
          first_checked_at: string | null
          id: string
          notes: string | null
          phrase: string
          replaced_by: string | null
          role: Database["public"]["Enums"]["keyword_role"] | null
          role_auto: Database["public"]["Enums"]["keyword_role"] | null
          role_checked_at: string | null
          role_confidence: string | null
          role_due: boolean
          role_evidence: Json | null
          role_note: string | null
          role_page: string | null
          role_page_auto: string | null
          role_reason: string | null
          role_set_at: string | null
          role_set_by: string | null
          role_source: string
          source: Database["public"]["Enums"]["keyword_source"]
          target_article_id: string | null
          target_page_id: string | null
          target_set_at: string | null
          target_set_by: string | null
          target_url: string | null
          target_url_key: string | null
          topic: string | null
          tracked: boolean
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          archived_reason?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          first_checked_at?: string | null
          id?: string
          notes?: string | null
          phrase: string
          replaced_by?: string | null
          role?: Database["public"]["Enums"]["keyword_role"] | null
          role_auto?: Database["public"]["Enums"]["keyword_role"] | null
          role_checked_at?: string | null
          role_confidence?: string | null
          role_due?: boolean
          role_evidence?: Json | null
          role_note?: string | null
          role_page?: string | null
          role_page_auto?: string | null
          role_reason?: string | null
          role_set_at?: string | null
          role_set_by?: string | null
          role_source?: string
          source?: Database["public"]["Enums"]["keyword_source"]
          target_article_id?: string | null
          target_page_id?: string | null
          target_set_at?: string | null
          target_set_by?: string | null
          target_url?: string | null
          target_url_key?: string | null
          topic?: string | null
          tracked?: boolean
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          archived_reason?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          first_checked_at?: string | null
          id?: string
          notes?: string | null
          phrase?: string
          replaced_by?: string | null
          role?: Database["public"]["Enums"]["keyword_role"] | null
          role_auto?: Database["public"]["Enums"]["keyword_role"] | null
          role_checked_at?: string | null
          role_confidence?: string | null
          role_due?: boolean
          role_evidence?: Json | null
          role_note?: string | null
          role_page?: string | null
          role_page_auto?: string | null
          role_reason?: string | null
          role_set_at?: string | null
          role_set_by?: string | null
          role_source?: string
          source?: Database["public"]["Enums"]["keyword_source"]
          target_article_id?: string | null
          target_page_id?: string | null
          target_set_at?: string | null
          target_set_by?: string | null
          target_url?: string | null
          target_url_key?: string | null
          topic?: string | null
          tracked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "keywords_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_role_set_by_fkey"
            columns: ["role_set_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_target_article_id_fkey"
            columns: ["target_article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_target_page_id_fkey"
            columns: ["target_page_id"]
            isOneToOne: false
            referencedRelation: "site_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keywords_target_set_by_fkey"
            columns: ["target_set_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          client_id: string | null
          content_article_id: string | null
          content_post_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          read_at: string | null
          recipient_id: string
          request_id: string | null
          social_account_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          client_id?: string | null
          content_article_id?: string | null
          content_post_id?: string | null
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["notification_kind"]
          read_at?: string | null
          recipient_id: string
          request_id?: string | null
          social_account_id?: string | null
          task_id?: string | null
        }
        Update: {
          actor_id?: string | null
          client_id?: string | null
          content_article_id?: string | null
          content_post_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          read_at?: string | null
          recipient_id?: string
          request_id?: string | null
          social_account_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_content_article_id_fkey"
            columns: ["content_article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_content_post_id_fkey"
            columns: ["content_post_id"]
            isOneToOne: false
            referencedRelation: "content_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "client_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_business_details: {
        Row: {
          applied_at: string | null
          applied_by: string | null
          business_name: string | null
          city: string | null
          client_id: string
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_role: string | null
          country_code: string | null
          description: string | null
          hours: Json | null
          legal_name: string | null
          notes: string | null
          other_categories: string[]
          phone: string | null
          postal_code: string | null
          preferred_contact: string | null
          primary_category: string | null
          public_email: string | null
          region: string | null
          service_area_business: boolean
          service_areas: string[]
          services: string[]
          street: string | null
          updated_at: string
          website: string | null
          year_founded: number | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          applied_by?: string | null
          business_name?: string | null
          city?: string | null
          client_id: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          country_code?: string | null
          description?: string | null
          hours?: Json | null
          legal_name?: string | null
          notes?: string | null
          other_categories?: string[]
          phone?: string | null
          postal_code?: string | null
          preferred_contact?: string | null
          primary_category?: string | null
          public_email?: string | null
          region?: string | null
          service_area_business?: boolean
          service_areas?: string[]
          services?: string[]
          street?: string | null
          updated_at?: string
          website?: string | null
          year_founded?: number | null
        }
        Update: {
          applied_at?: string | null
          applied_by?: string | null
          business_name?: string | null
          city?: string | null
          client_id?: string
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_role?: string | null
          country_code?: string | null
          description?: string | null
          hours?: Json | null
          legal_name?: string | null
          notes?: string | null
          other_categories?: string[]
          phone?: string | null
          postal_code?: string | null
          preferred_contact?: string | null
          primary_category?: string | null
          public_email?: string | null
          region?: string | null
          service_area_business?: boolean
          service_areas?: string[]
          services?: string[]
          street?: string | null
          updated_at?: string
          website?: string | null
          year_founded?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_business_details_applied_by_fkey"
            columns: ["applied_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_business_details_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_google_access: {
        Row: {
          client_id: string
          ga4_property: string | null
          ga4_status: Database["public"]["Enums"]["google_access_status"]
          ga4_verified_at: string | null
          notes: string | null
          sc_property: string | null
          sc_status: Database["public"]["Enums"]["google_access_status"]
          sc_verified_at: string | null
          updated_at: string
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          ga4_property?: string | null
          ga4_status?: Database["public"]["Enums"]["google_access_status"]
          ga4_verified_at?: string | null
          notes?: string | null
          sc_property?: string | null
          sc_status?: Database["public"]["Enums"]["google_access_status"]
          sc_verified_at?: string | null
          updated_at?: string
          verified_by?: string | null
        }
        Update: {
          client_id?: string
          ga4_property?: string | null
          ga4_status?: Database["public"]["Enums"]["google_access_status"]
          ga4_verified_at?: string | null
          notes?: string | null
          sc_property?: string | null
          sc_status?: Database["public"]["Enums"]["google_access_status"]
          sc_verified_at?: string | null
          updated_at?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_google_access_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_google_access_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_links: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          first_opened_at: string | null
          id: string
          last_opened_at: string | null
          revoked_at: string | null
          status: Database["public"]["Enums"]["onboarding_link_status"]
          token: string
          writes_count: number
          writes_window_start: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          first_opened_at?: string | null
          id?: string
          last_opened_at?: string | null
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["onboarding_link_status"]
          token: string
          writes_count?: number
          writes_window_start?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          first_opened_at?: string | null
          id?: string
          last_opened_at?: string | null
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["onboarding_link_status"]
          token?: string
          writes_count?: number
          writes_window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_social_choices: {
        Row: {
          client_id: string
          platform: Database["public"]["Enums"]["social_platform"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          platform: Database["public"]["Enums"]["social_platform"]
          updated_at?: string
        }
        Update: {
          client_id?: string
          platform?: Database["public"]["Enums"]["social_platform"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_social_choices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_website: {
        Row: {
          access_status: Database["public"]["Enums"]["website_access_status"]
          client_id: string
          developer_email: string | null
          developer_name: string | null
          managed_by: Database["public"]["Enums"]["website_manager"] | null
          notes: string | null
          platform: Database["public"]["Enums"]["website_platform"] | null
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          access_status?: Database["public"]["Enums"]["website_access_status"]
          client_id: string
          developer_email?: string | null
          developer_name?: string | null
          managed_by?: Database["public"]["Enums"]["website_manager"] | null
          notes?: string | null
          platform?: Database["public"]["Enums"]["website_platform"] | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          access_status?: Database["public"]["Enums"]["website_access_status"]
          client_id?: string
          developer_email?: string | null
          developer_name?: string | null
          managed_by?: Database["public"]["Enums"]["website_manager"] | null
          notes?: string | null
          platform?: Database["public"]["Enums"]["website_platform"] | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_website_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_checks: {
        Row: {
          checked_at: string | null
          client_id: string
          cost_usd: number | null
          device: string | null
          engine: Database["public"]["Enums"]["rank_engine"]
          error: string | null
          id: string
          location: string | null
          market_id: string
          run_id: string | null
          scope: Database["public"]["Enums"]["check_scope"]
          source: string
          started_at: string
          status: Database["public"]["Enums"]["check_status"]
          summary: Json | null
          tasks_done: number
          tasks_failed: number
          tasks_total: number
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          client_id: string
          cost_usd?: number | null
          device?: string | null
          engine: Database["public"]["Enums"]["rank_engine"]
          error?: string | null
          id?: string
          location?: string | null
          market_id: string
          run_id?: string | null
          scope?: Database["public"]["Enums"]["check_scope"]
          source?: string
          started_at?: string
          status?: Database["public"]["Enums"]["check_status"]
          summary?: Json | null
          tasks_done?: number
          tasks_failed?: number
          tasks_total?: number
        }
        Update: {
          checked_at?: string | null
          client_id?: string
          cost_usd?: number | null
          device?: string | null
          engine?: Database["public"]["Enums"]["rank_engine"]
          error?: string | null
          id?: string
          location?: string | null
          market_id?: string
          run_id?: string | null
          scope?: Database["public"]["Enums"]["check_scope"]
          source?: string
          started_at?: string
          status?: Database["public"]["Enums"]["check_status"]
          summary?: Json | null
          tasks_done?: number
          tasks_failed?: number
          tasks_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "rank_checks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_checks_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_checks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "rank_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_markets: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          bing_location_code: number | null
          client_id: string
          country_iso: string
          country_location_code: number | null
          created_at: string
          created_by: string | null
          engines: Database["public"]["Enums"]["rank_engine"][]
          id: string
          is_home: boolean
          language_code: string
          location_code: number
          location_name: string
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          bing_location_code?: number | null
          client_id: string
          country_iso: string
          country_location_code?: number | null
          created_at?: string
          created_by?: string | null
          engines?: Database["public"]["Enums"]["rank_engine"][]
          id?: string
          is_home?: boolean
          language_code?: string
          location_code: number
          location_name: string
          position?: number
          slug: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          bing_location_code?: number | null
          client_id?: string
          country_iso?: string
          country_location_code?: number | null
          created_at?: string
          created_by?: string | null
          engines?: Database["public"]["Enums"]["rank_engine"][]
          id?: string
          is_home?: boolean
          language_code?: string
          location_code?: number
          location_name?: string
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rank_markets_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_markets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_markets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_runs: {
        Row: {
          client_id: string
          cost_usd: number
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          id: string
          keyword_ids: string[] | null
          keywords_count: number
          market_ids: string[] | null
          posted_at: string | null
          scope: Database["public"]["Enums"]["check_scope"]
          started_at: string | null
          status: Database["public"]["Enums"]["rank_run_status"]
          trigger: Database["public"]["Enums"]["rank_run_trigger"]
        }
        ComputedFields: never
        Insert: {
          client_id: string
          cost_usd?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          keyword_ids?: string[] | null
          keywords_count?: number
          market_ids?: string[] | null
          posted_at?: string | null
          scope: Database["public"]["Enums"]["check_scope"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["rank_run_status"]
          trigger: Database["public"]["Enums"]["rank_run_trigger"]
        }
        Update: {
          client_id?: string
          cost_usd?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          keyword_ids?: string[] | null
          keywords_count?: number
          market_ids?: string[] | null
          posted_at?: string | null
          scope?: Database["public"]["Enums"]["check_scope"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["rank_run_status"]
          trigger?: Database["public"]["Enums"]["rank_run_trigger"]
        }
        Relationships: [
          {
            foreignKeyName: "rank_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_scan_keywords: {
        Row: {
          city_volume: number | null
          client_id: string
          cpc: number | null
          dfs_check_url: string | null
          dfs_etv: number | null
          dfs_position: number | null
          dfs_previous_position: number | null
          dfs_type: string | null
          dfs_updated_at: string | null
          dfs_url: string | null
          dfs_volume: number | null
          difficulty: number | null
          gbp_below_threshold: boolean
          gbp_reach: number | null
          gsc_clicks: number | null
          gsc_ctr: number | null
          gsc_impressions: number | null
          gsc_page: string | null
          gsc_position: number | null
          intent: string | null
          is_brand: boolean
          keyword_norm: string
          low_ctr: boolean
          national_volume: number | null
          other_language: boolean
          phrase: string
          position: number | null
          reasons: string[]
          scan_id: string
          score: number | null
          sources: Database["public"]["Enums"]["rank_scan_source"][]
          topic: string | null
          verdict: Database["public"]["Enums"]["rank_verdict"] | null
        }
        ComputedFields: never
        Insert: {
          city_volume?: number | null
          client_id: string
          cpc?: number | null
          dfs_check_url?: string | null
          dfs_etv?: number | null
          dfs_position?: number | null
          dfs_previous_position?: number | null
          dfs_type?: string | null
          dfs_updated_at?: string | null
          dfs_url?: string | null
          dfs_volume?: number | null
          difficulty?: number | null
          gbp_below_threshold?: boolean
          gbp_reach?: number | null
          gsc_clicks?: number | null
          gsc_ctr?: number | null
          gsc_impressions?: number | null
          gsc_page?: string | null
          gsc_position?: number | null
          intent?: string | null
          is_brand?: boolean
          keyword_norm: string
          low_ctr?: boolean
          national_volume?: number | null
          other_language?: boolean
          phrase: string
          position?: number | null
          reasons?: string[]
          scan_id: string
          score?: number | null
          sources?: Database["public"]["Enums"]["rank_scan_source"][]
          topic?: string | null
          verdict?: Database["public"]["Enums"]["rank_verdict"] | null
        }
        Update: {
          city_volume?: number | null
          client_id?: string
          cpc?: number | null
          dfs_check_url?: string | null
          dfs_etv?: number | null
          dfs_position?: number | null
          dfs_previous_position?: number | null
          dfs_type?: string | null
          dfs_updated_at?: string | null
          dfs_url?: string | null
          dfs_volume?: number | null
          difficulty?: number | null
          gbp_below_threshold?: boolean
          gbp_reach?: number | null
          gsc_clicks?: number | null
          gsc_ctr?: number | null
          gsc_impressions?: number | null
          gsc_page?: string | null
          gsc_position?: number | null
          intent?: string | null
          is_brand?: boolean
          keyword_norm?: string
          low_ctr?: boolean
          national_volume?: number | null
          other_language?: boolean
          phrase?: string
          position?: number | null
          reasons?: string[]
          scan_id?: string
          score?: number | null
          sources?: Database["public"]["Enums"]["rank_scan_source"][]
          topic?: string | null
          verdict?: Database["public"]["Enums"]["rank_verdict"] | null
        }
        Relationships: [
          {
            foreignKeyName: "rank_scan_keywords_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_scan_keywords_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "rank_scans"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_scans: {
        Row: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          market_id: string | null
          params: Json
          sources: Json
          started_at: string | null
          status: Database["public"]["Enums"]["rank_scan_status"]
          step: number
          trigger: Database["public"]["Enums"]["rank_scan_trigger"]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          market_id?: string | null
          params?: Json
          sources?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["rank_scan_status"]
          step?: number
          trigger?: Database["public"]["Enums"]["rank_scan_trigger"]
        }
        Update: {
          attempts?: number
          client_id?: string
          cost_usd?: number
          counts?: Json
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          market_id?: string | null
          params?: Json
          sources?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["rank_scan_status"]
          step?: number
          trigger?: Database["public"]["Enums"]["rank_scan_trigger"]
        }
        Relationships: [
          {
            foreignKeyName: "rank_scans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_scans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_scans_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "rank_markets"
            referencedColumns: ["id"]
          },
        ]
      }
      rank_settings: {
        Row: {
          brand_terms: string[]
          check_weekday: number
          client_id: string
          created_at: string
          depth: number
          device: string
          gsc_account_id: string | null
          gsc_country_only: boolean
          last_scan_id: string | null
          maps_cid: string | null
          maps_name: string | null
          maps_place_id: string | null
          negative_terms: string[]
          next_run_at: string | null
          paused: boolean
          scan_auto: boolean
          scan_next_at: string | null
          services_saved_at: string | null
          topic_terms: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          brand_terms?: string[]
          check_weekday?: number
          client_id: string
          created_at?: string
          depth?: number
          device?: string
          gsc_account_id?: string | null
          gsc_country_only?: boolean
          last_scan_id?: string | null
          maps_cid?: string | null
          maps_name?: string | null
          maps_place_id?: string | null
          negative_terms?: string[]
          next_run_at?: string | null
          paused?: boolean
          scan_auto?: boolean
          scan_next_at?: string | null
          services_saved_at?: string | null
          topic_terms?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          brand_terms?: string[]
          check_weekday?: number
          client_id?: string
          created_at?: string
          depth?: number
          device?: string
          gsc_account_id?: string | null
          gsc_country_only?: boolean
          last_scan_id?: string | null
          maps_cid?: string | null
          maps_name?: string | null
          maps_place_id?: string | null
          negative_terms?: string[]
          next_run_at?: string | null
          paused?: boolean
          scan_auto?: boolean
          scan_next_at?: string | null
          services_saved_at?: string | null
          topic_terms?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rank_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_settings_gsc_account_id_fkey"
            columns: ["gsc_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_settings_last_scan_id_fkey"
            columns: ["last_scan_id"]
            isOneToOne: false
            referencedRelation: "rank_scans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rank_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      review_opt_outs: {
        Row: {
          address: string
          client_id: string
          created_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          address: string
          client_id: string
          created_at?: string
          source: string
        }
        Update: {
          address?: string
          client_id?: string
          created_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_opt_outs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      review_requests: {
        Row: {
          attempts: number
          channels: string[]
          claimed_at: string | null
          client_id: string
          contact_ok: boolean | null
          created_at: string
          created_by: string | null
          customer_name: string
          email: string | null
          email_message_id: string | null
          email_sent_at: string | null
          facebook_clicked_at: string | null
          feedback: string | null
          feedback_at: string | null
          feedback_emailed_at: string | null
          feedback_handled_at: string | null
          feedback_handled_by: string | null
          feedback_note: string | null
          google_clicked_at: string | null
          id: string
          job_note: string | null
          last_error: string | null
          link_base: string
          opened_at: string | null
          page_writes: number
          phone: string | null
          rated_at: string | null
          rating: number | null
          reminder_due_at: string | null
          reminder_sent_at: string | null
          send_after: string
          sent_at: string | null
          sms_message_id: string | null
          sms_sent_at: string | null
          source: string
          status: Database["public"]["Enums"]["review_request_status"]
          stopped_at: string | null
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channels?: string[]
          claimed_at?: string | null
          client_id: string
          contact_ok?: boolean | null
          created_at?: string
          created_by?: string | null
          customer_name: string
          email?: string | null
          email_message_id?: string | null
          email_sent_at?: string | null
          facebook_clicked_at?: string | null
          feedback?: string | null
          feedback_at?: string | null
          feedback_emailed_at?: string | null
          feedback_handled_at?: string | null
          feedback_handled_by?: string | null
          feedback_note?: string | null
          google_clicked_at?: string | null
          id?: string
          job_note?: string | null
          last_error?: string | null
          link_base: string
          opened_at?: string | null
          page_writes?: number
          phone?: string | null
          rated_at?: string | null
          rating?: number | null
          reminder_due_at?: string | null
          reminder_sent_at?: string | null
          send_after?: string
          sent_at?: string | null
          sms_message_id?: string | null
          sms_sent_at?: string | null
          source: string
          status?: Database["public"]["Enums"]["review_request_status"]
          stopped_at?: string | null
          token: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          channels?: string[]
          claimed_at?: string | null
          client_id?: string
          contact_ok?: boolean | null
          created_at?: string
          created_by?: string | null
          customer_name?: string
          email?: string | null
          email_message_id?: string | null
          email_sent_at?: string | null
          facebook_clicked_at?: string | null
          feedback?: string | null
          feedback_at?: string | null
          feedback_emailed_at?: string | null
          feedback_handled_at?: string | null
          feedback_handled_by?: string | null
          feedback_note?: string | null
          google_clicked_at?: string | null
          id?: string
          job_note?: string | null
          last_error?: string | null
          link_base?: string
          opened_at?: string | null
          page_writes?: number
          phone?: string | null
          rated_at?: string | null
          rating?: number | null
          reminder_due_at?: string | null
          reminder_sent_at?: string | null
          send_after?: string
          sent_at?: string | null
          sms_message_id?: string | null
          sms_sent_at?: string | null
          source?: string
          status?: Database["public"]["Enums"]["review_request_status"]
          stopped_at?: string | null
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_requests_feedback_handled_by_fkey"
            columns: ["feedback_handled_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      review_settings: {
        Row: {
          auto_draft: boolean
          client_id: string
          email_body: string
          email_subject: string
          facebook_review_url: string | null
          feedback_email: string | null
          google_review_url: string | null
          intake_token: string | null
          reminder_days: number
          reply_signoff: string | null
          reply_to_email: string | null
          reply_tone: string | null
          reviews_imported_at: string | null
          reviews_synced_at: string | null
          sender_name: string | null
          sms_body: string
          sync_error: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto_draft?: boolean
          client_id: string
          email_body?: string
          email_subject?: string
          facebook_review_url?: string | null
          feedback_email?: string | null
          google_review_url?: string | null
          intake_token?: string | null
          reminder_days?: number
          reply_signoff?: string | null
          reply_to_email?: string | null
          reply_tone?: string | null
          reviews_imported_at?: string | null
          reviews_synced_at?: string | null
          sender_name?: string | null
          sms_body?: string
          sync_error?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_draft?: boolean
          client_id?: string
          email_body?: string
          email_subject?: string
          facebook_review_url?: string | null
          feedback_email?: string | null
          google_review_url?: string | null
          intake_token?: string | null
          reminder_days?: number
          reply_signoff?: string | null
          reply_to_email?: string | null
          reply_tone?: string | null
          reviews_imported_at?: string | null
          reviews_synced_at?: string | null
          sender_name?: string | null
          sms_body?: string
          sync_error?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "review_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          anonymous: boolean
          body: string | null
          client_id: string
          deleted_at: string | null
          draft_at: string | null
          draft_by: string | null
          draft_source: string | null
          draft_text: string | null
          edited_at: string | null
          first_seen_at: string
          has_reply: boolean
          id: string
          photos: string[]
          platform: Database["public"]["Enums"]["social_platform"]
          posted_at: string
          posting_at: string | null
          rating: number | null
          recommendation: boolean | null
          replied_by: string | null
          reply_at: string | null
          reply_error: string | null
          reply_text: string | null
          reviewer_name: string | null
          reviewer_photo_url: string | null
          social_account_id: string | null
          synced_at: string
          zernio_account_id: string
          zernio_review_id: string
        }
        ComputedFields: never
        Insert: {
          anonymous?: boolean
          body?: string | null
          client_id: string
          deleted_at?: string | null
          draft_at?: string | null
          draft_by?: string | null
          draft_source?: string | null
          draft_text?: string | null
          edited_at?: string | null
          first_seen_at?: string
          has_reply?: boolean
          id?: string
          photos?: string[]
          platform: Database["public"]["Enums"]["social_platform"]
          posted_at: string
          posting_at?: string | null
          rating?: number | null
          recommendation?: boolean | null
          replied_by?: string | null
          reply_at?: string | null
          reply_error?: string | null
          reply_text?: string | null
          reviewer_name?: string | null
          reviewer_photo_url?: string | null
          social_account_id?: string | null
          synced_at?: string
          zernio_account_id: string
          zernio_review_id: string
        }
        Update: {
          anonymous?: boolean
          body?: string | null
          client_id?: string
          deleted_at?: string | null
          draft_at?: string | null
          draft_by?: string | null
          draft_source?: string | null
          draft_text?: string | null
          edited_at?: string | null
          first_seen_at?: string
          has_reply?: boolean
          id?: string
          photos?: string[]
          platform?: Database["public"]["Enums"]["social_platform"]
          posted_at?: string
          posting_at?: string | null
          rating?: number | null
          recommendation?: boolean | null
          replied_by?: string | null
          reply_at?: string | null
          reply_error?: string | null
          reply_text?: string | null
          reviewer_name?: string | null
          reviewer_photo_url?: string | null
          social_account_id?: string | null
          synced_at?: string
          zernio_account_id?: string
          zernio_review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_draft_by_fkey"
            columns: ["draft_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_replied_by_fkey"
            columns: ["replied_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      serp_result_cache: {
        Row: {
          competitors: string[]
          cost_usd: number
          depth: number
          device: string
          engine: string
          fetched_at: string
          id: string
          items: Json
          items_count: number
          language_code: string
          location_code: number
          query_norm: string
        }
        ComputedFields: never
        Insert: {
          competitors?: string[]
          cost_usd?: number
          depth: number
          device: string
          engine: string
          fetched_at?: string
          id?: string
          items?: Json
          items_count?: number
          language_code: string
          location_code: number
          query_norm: string
        }
        Update: {
          competitors?: string[]
          cost_usd?: number
          depth?: number
          device?: string
          engine?: string
          fetched_at?: string
          id?: string
          items?: Json
          items_count?: number
          language_code?: string
          location_code?: number
          query_norm?: string
        }
        Relationships: []
      }
      serp_tasks: {
        Row: {
          attempts: number
          check_id: string
          client_id: string
          completed_at: string | null
          cost_usd: number | null
          engine: Database["public"]["Enums"]["rank_engine"]
          error_code: number | null
          error_message: string | null
          id: string
          keyword_id: string
          posted_at: string
          status: Database["public"]["Enums"]["serp_task_status"]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          check_id: string
          client_id: string
          completed_at?: string | null
          cost_usd?: number | null
          engine: Database["public"]["Enums"]["rank_engine"]
          error_code?: number | null
          error_message?: string | null
          id: string
          keyword_id: string
          posted_at?: string
          status?: Database["public"]["Enums"]["serp_task_status"]
        }
        Update: {
          attempts?: number
          check_id?: string
          client_id?: string
          completed_at?: string | null
          cost_usd?: number | null
          engine?: Database["public"]["Enums"]["rank_engine"]
          error_code?: number | null
          error_message?: string | null
          id?: string
          keyword_id?: string
          posted_at?: string
          status?: Database["public"]["Enums"]["serp_task_status"]
        }
        Relationships: [
          {
            foreignKeyName: "serp_tasks_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "rank_checks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "serp_tasks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "serp_tasks_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
        ]
      }
      site_page_texts: {
        Row: {
          client_id: string
          links: Json
          page_id: string
          updated_at: string
          zones: Json
        }
        ComputedFields: never
        Insert: {
          client_id: string
          links?: Json
          page_id: string
          updated_at?: string
          zones: Json
        }
        Update: {
          client_id?: string
          links?: Json
          page_id?: string
          updated_at?: string
          zones?: Json
        }
        Relationships: [
          {
            foreignKeyName: "site_page_texts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_page_texts_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: true
            referencedRelation: "site_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      site_pages: {
        Row: {
          article_id: string | null
          canonical_url: string | null
          client_id: string
          cut: boolean
          etag: string | null
          failures: number
          fingerprint: string | null
          first_seen_at: string
          gone_at: string | null
          h1: string | null
          hidden_at: string | null
          http_status: number | null
          id: string
          kind: string
          lang: string | null
          last_changed_at: string | null
          last_modified: string | null
          last_read_at: string | null
          meta_description: string | null
          next_read_at: string | null
          noindex: boolean
          page_type: Database["public"]["Enums"]["site_page_type"] | null
          page_type_source: string
          path: string
          priority: number
          schema_types: string[]
          seo_title: string | null
          sources: string[]
          state: string
          url: string
          url_key: string
          via: string | null
          words: number | null
          wp_connection_id: string | null
          wp_id: number | null
        }
        ComputedFields: never
        Insert: {
          article_id?: string | null
          canonical_url?: string | null
          client_id: string
          cut?: boolean
          etag?: string | null
          failures?: number
          fingerprint?: string | null
          first_seen_at?: string
          gone_at?: string | null
          h1?: string | null
          hidden_at?: string | null
          http_status?: number | null
          id?: string
          kind?: string
          lang?: string | null
          last_changed_at?: string | null
          last_modified?: string | null
          last_read_at?: string | null
          meta_description?: string | null
          next_read_at?: string | null
          noindex?: boolean
          page_type?: Database["public"]["Enums"]["site_page_type"] | null
          page_type_source?: string
          path?: string
          priority?: number
          schema_types?: string[]
          seo_title?: string | null
          sources?: string[]
          state?: string
          url: string
          url_key: string
          via?: string | null
          words?: number | null
          wp_connection_id?: string | null
          wp_id?: number | null
        }
        Update: {
          article_id?: string | null
          canonical_url?: string | null
          client_id?: string
          cut?: boolean
          etag?: string | null
          failures?: number
          fingerprint?: string | null
          first_seen_at?: string
          gone_at?: string | null
          h1?: string | null
          hidden_at?: string | null
          http_status?: number | null
          id?: string
          kind?: string
          lang?: string | null
          last_changed_at?: string | null
          last_modified?: string | null
          last_read_at?: string | null
          meta_description?: string | null
          next_read_at?: string | null
          noindex?: boolean
          page_type?: Database["public"]["Enums"]["site_page_type"] | null
          page_type_source?: string
          path?: string
          priority?: number
          schema_types?: string[]
          seo_title?: string | null
          sources?: string[]
          state?: string
          url?: string
          url_key?: string
          via?: string | null
          words?: number | null
          wp_connection_id?: string | null
          wp_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "site_pages_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_pages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_pages_wp_connection_id_fkey"
            columns: ["wp_connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      site_scan_runs: {
        Row: {
          attempts: number
          changed: number
          client_id: string
          created_at: string
          error: string | null
          failed: number
          finished_at: string | null
          found: number
          id: string
          read: number
          requested_by: string | null
          state: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          changed?: number
          client_id: string
          created_at?: string
          error?: string | null
          failed?: number
          finished_at?: string | null
          found?: number
          id?: string
          read?: number
          requested_by?: string | null
          state?: string
          trigger: string
        }
        Update: {
          attempts?: number
          changed?: number
          client_id?: string
          created_at?: string
          error?: string | null
          failed?: number
          finished_at?: string | null
          found?: number
          id?: string
          read?: number
          requested_by?: string | null
          state?: string
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_scan_runs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_scan_runs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      site_scan_settings: {
        Row: {
          client_id: string
          enabled: boolean
          extra_sitemaps: string[]
          last_scan_at: string | null
          left_out: number
          lock_id: string | null
          locked_at: string | null
          next_scan_at: string | null
          page_limit: number
          problem: string | null
          problem_notified_at: string | null
          rematch_at: string | null
          rematch_lock_at: string | null
          skip_patterns: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          enabled?: boolean
          extra_sitemaps?: string[]
          last_scan_at?: string | null
          left_out?: number
          lock_id?: string | null
          locked_at?: string | null
          next_scan_at?: string | null
          page_limit?: number
          problem?: string | null
          problem_notified_at?: string | null
          rematch_at?: string | null
          rematch_lock_at?: string | null
          skip_patterns?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          enabled?: boolean
          extra_sitemaps?: string[]
          last_scan_at?: string | null
          left_out?: number
          lock_id?: string | null
          locked_at?: string | null
          next_scan_at?: string | null
          page_limit?: number
          problem?: string | null
          problem_notified_at?: string | null
          rematch_at?: string | null
          rematch_lock_at?: string | null
          skip_patterns?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_scan_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_scan_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      social_accounts: {
        Row: {
          avatar_url: string | null
          can_fetch_analytics: boolean | null
          can_post: boolean | null
          client_id: string
          connected_at: string
          connected_by: string | null
          created_at: string
          disconnect_reason: string | null
          display_name: string | null
          id: string
          issues: string[]
          last_checked_at: string | null
          location_id: string | null
          location_name: string | null
          platform: Database["public"]["Enums"]["social_platform"]
          platform_user_id: string | null
          profile_url: string | null
          removal_grace_ends_at: string | null
          removed_at: string | null
          status: Database["public"]["Enums"]["social_account_status"]
          token_expires_at: string | null
          unhealthy_since: string | null
          updated_at: string
          username: string | null
          zernio_account_id: string
          zernio_profile_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          can_fetch_analytics?: boolean | null
          can_post?: boolean | null
          client_id: string
          connected_at?: string
          connected_by?: string | null
          created_at?: string
          disconnect_reason?: string | null
          display_name?: string | null
          id?: string
          issues?: string[]
          last_checked_at?: string | null
          location_id?: string | null
          location_name?: string | null
          platform: Database["public"]["Enums"]["social_platform"]
          platform_user_id?: string | null
          profile_url?: string | null
          removal_grace_ends_at?: string | null
          removed_at?: string | null
          status?: Database["public"]["Enums"]["social_account_status"]
          token_expires_at?: string | null
          unhealthy_since?: string | null
          updated_at?: string
          username?: string | null
          zernio_account_id: string
          zernio_profile_id: string
        }
        Update: {
          avatar_url?: string | null
          can_fetch_analytics?: boolean | null
          can_post?: boolean | null
          client_id?: string
          connected_at?: string
          connected_by?: string | null
          created_at?: string
          disconnect_reason?: string | null
          display_name?: string | null
          id?: string
          issues?: string[]
          last_checked_at?: string | null
          location_id?: string | null
          location_name?: string | null
          platform?: Database["public"]["Enums"]["social_platform"]
          platform_user_id?: string | null
          profile_url?: string | null
          removal_grace_ends_at?: string | null
          removed_at?: string | null
          status?: Database["public"]["Enums"]["social_account_status"]
          token_expires_at?: string | null
          unhealthy_since?: string | null
          updated_at?: string
          username?: string | null
          zernio_account_id?: string
          zernio_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_accounts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_accounts_client_id_zernio_profile_id_fkey"
            columns: ["client_id", "zernio_profile_id"]
            isOneToOne: false
            referencedRelation: "zernio_profiles"
            referencedColumns: ["client_id", "zernio_profile_id"]
          },
          {
            foreignKeyName: "social_accounts_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      social_connect_attempts: {
        Row: {
          callback_key_hash: string | null
          client_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          error_code: string | null
          error_message: string | null
          expires_at: string
          id: string
          invite_url: string | null
          method: Database["public"]["Enums"]["connect_method"]
          platform: Database["public"]["Enums"]["social_platform"]
          reconnect_account_id: string | null
          result_account_id: string | null
          source: Database["public"]["Enums"]["connect_source"]
          status: Database["public"]["Enums"]["connect_attempt_status"]
          zernio_request_id: string | null
        }
        ComputedFields: never
        Insert: {
          callback_key_hash?: string | null
          client_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_code?: string | null
          error_message?: string | null
          expires_at: string
          id?: string
          invite_url?: string | null
          method: Database["public"]["Enums"]["connect_method"]
          platform: Database["public"]["Enums"]["social_platform"]
          reconnect_account_id?: string | null
          result_account_id?: string | null
          source?: Database["public"]["Enums"]["connect_source"]
          status?: Database["public"]["Enums"]["connect_attempt_status"]
          zernio_request_id?: string | null
        }
        Update: {
          callback_key_hash?: string | null
          client_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_code?: string | null
          error_message?: string | null
          expires_at?: string
          id?: string
          invite_url?: string | null
          method?: Database["public"]["Enums"]["connect_method"]
          platform?: Database["public"]["Enums"]["social_platform"]
          reconnect_account_id?: string | null
          result_account_id?: string | null
          source?: Database["public"]["Enums"]["connect_source"]
          status?: Database["public"]["Enums"]["connect_attempt_status"]
          zernio_request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_connect_attempts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_connect_attempts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_connect_attempts_reconnect_account_id_fkey"
            columns: ["reconnect_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_connect_attempts_result_account_id_fkey"
            columns: ["result_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      task_clients: {
        Row: {
          client_id: string
          created_at: string
          done_at: string | null
          done_by: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          task_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_clients_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_clients_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_clients_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          mentions: string[]
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          mentions?: string[]
          task_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          mentions?: string[]
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          completed_at: string | null
          counts_as: Database["public"]["Enums"]["deliverable_kind"] | null
          created_at: string
          created_by: string | null
          description: string | null
          due_on: string | null
          id: string
          number: number
          previous_task_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          repeat: Database["public"]["Enums"]["task_repeat"]
          status: Database["public"]["Enums"]["task_status"]
          steps: string[]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          units: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed_at?: string | null
          counts_as?: Database["public"]["Enums"]["deliverable_kind"] | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          number?: never
          previous_task_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          repeat?: Database["public"]["Enums"]["task_repeat"]
          status?: Database["public"]["Enums"]["task_status"]
          steps?: string[]
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          units?: number
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          completed_at?: string | null
          counts_as?: Database["public"]["Enums"]["deliverable_kind"] | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          number?: never
          previous_task_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          repeat?: Database["public"]["Enums"]["task_repeat"]
          status?: Database["public"]["Enums"]["task_status"]
          steps?: string[]
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
          units?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_previous_task_id_fkey"
            columns: ["previous_task_id"]
            isOneToOne: true
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_previous_task_id_fkey"
            columns: ["previous_task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          status: Database["public"]["Enums"]["member_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name?: string
          id: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["member_status"]
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["member_status"]
        }
        Relationships: []
      }
      vendor_costs: {
        Row: {
          amount_usd: number
          client_ref: string | null
          id: number
          month: string
          product: string
          read_at: string
          vendor: string
        }
        ComputedFields: never
        Insert: {
          amount_usd?: number
          client_ref?: string | null
          id?: never
          month: string
          product: string
          read_at?: string
          vendor: string
        }
        Update: {
          amount_usd?: number
          client_ref?: string | null
          id?: never
          month?: string
          product?: string
          read_at?: string
          vendor?: string
        }
        Relationships: []
      }
      work_items: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          delivered_on: string
          id: string
          kind: Database["public"]["Enums"]["deliverable_kind"]
          month: string | null
          note: string | null
          quantity: number
          source: Database["public"]["Enums"]["work_source"]
          source_id: string | null
          task_id: string | null
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          delivered_on: string
          id?: string
          kind: Database["public"]["Enums"]["deliverable_kind"]
          month?: never
          note?: string | null
          quantity?: number
          source: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          task_id?: string | null
          title: string
          url?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          delivered_on?: string
          id?: string
          kind?: Database["public"]["Enums"]["deliverable_kind"]
          month?: never
          note?: string | null
          quantity?: number
          source?: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          task_id?: string | null
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "work_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_changes: {
        Row: {
          actor_id: string | null
          after: Json | null
          applied_at: string | null
          before: Json | null
          client_id: string
          connection_id: string
          created_at: string
          error: string | null
          expect: Json | null
          fields: Json
          id: string
          kind: string
          reverted_by_change_id: string | null
          reverts_change_id: string | null
          status: string
          wp_id: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after?: Json | null
          applied_at?: string | null
          before?: Json | null
          client_id: string
          connection_id: string
          created_at?: string
          error?: string | null
          expect?: Json | null
          fields: Json
          id?: string
          kind?: string
          reverted_by_change_id?: string | null
          reverts_change_id?: string | null
          status?: string
          wp_id: number
        }
        Update: {
          actor_id?: string | null
          after?: Json | null
          applied_at?: string | null
          before?: Json | null
          client_id?: string
          connection_id?: string
          created_at?: string
          error?: string | null
          expect?: Json | null
          fields?: Json
          id?: string
          kind?: string
          reverted_by_change_id?: string | null
          reverts_change_id?: string | null
          status?: string
          wp_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "wp_changes_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_changes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_changes_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_changes_reverted_by_change_id_fkey"
            columns: ["reverted_by_change_id"]
            isOneToOne: false
            referencedRelation: "wp_changes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_changes_reverts_change_id_fkey"
            columns: ["reverts_change_id"]
            isOneToOne: false
            referencedRelation: "wp_changes"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_connect_codes: {
        Row: {
          attempts: number
          client_id: string
          code_hash: string
          connection_id: string | null
          created_at: string
          created_by: string | null
          expected_host: string
          expires_at: string
          id: string
          onboarding_link_id: string | null
          origin: string
          site_url: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id: string
          code_hash: string
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_host: string
          expires_at?: string
          id?: string
          onboarding_link_id?: string | null
          origin: string
          site_url: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          client_id?: string
          code_hash?: string
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_host?: string
          expires_at?: string
          id?: string
          onboarding_link_id?: string | null
          origin?: string
          site_url?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wp_connect_codes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_connect_codes_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_connect_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_connect_codes_onboarding_link_id_fkey"
            columns: ["onboarding_link_id"]
            isOneToOne: false
            referencedRelation: "onboarding_links"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_connection_secrets: {
        Row: {
          connection_id: string
          secret_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          secret_id: string
          updated_at?: string
        }
        Update: {
          connection_id?: string
          secret_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wp_connection_secrets_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: true
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_connections: {
        Row: {
          ajax_url: string | null
          client_id: string
          created_at: string
          created_by: string | null
          detected: Json
          home_url: string
          id: string
          is_multisite: boolean
          last_checked_at: string | null
          last_error: string | null
          last_seen_at: string | null
          page_builder: string | null
          pending_removals: string[]
          permalinks_pretty: boolean
          php_version: string | null
          plugin_version: string | null
          posts_checked_at: string | null
          rest_url: string | null
          scopes: string[]
          seo_plugin: Database["public"]["Enums"]["wp_seo_plugin"]
          seo_plugin_version: string | null
          site_key: string
          site_url: string | null
          status: Database["public"]["Enums"]["wp_connection_status"]
          transport: Database["public"]["Enums"]["wp_transport"] | null
          updated_at: string
          wp_user_id: number | null
          wp_user_login: string | null
          wp_version: string | null
        }
        ComputedFields: never
        Insert: {
          ajax_url?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          detected?: Json
          home_url: string
          id?: string
          is_multisite?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_seen_at?: string | null
          page_builder?: string | null
          pending_removals?: string[]
          permalinks_pretty?: boolean
          php_version?: string | null
          plugin_version?: string | null
          posts_checked_at?: string | null
          rest_url?: string | null
          scopes?: string[]
          seo_plugin?: Database["public"]["Enums"]["wp_seo_plugin"]
          seo_plugin_version?: string | null
          site_key: string
          site_url?: string | null
          status?: Database["public"]["Enums"]["wp_connection_status"]
          transport?: Database["public"]["Enums"]["wp_transport"] | null
          updated_at?: string
          wp_user_id?: number | null
          wp_user_login?: string | null
          wp_version?: string | null
        }
        Update: {
          ajax_url?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          detected?: Json
          home_url?: string
          id?: string
          is_multisite?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_seen_at?: string | null
          page_builder?: string | null
          pending_removals?: string[]
          permalinks_pretty?: boolean
          php_version?: string | null
          plugin_version?: string | null
          posts_checked_at?: string | null
          rest_url?: string | null
          scopes?: string[]
          seo_plugin?: Database["public"]["Enums"]["wp_seo_plugin"]
          seo_plugin_version?: string | null
          site_key?: string
          site_url?: string | null
          status?: Database["public"]["Enums"]["wp_connection_status"]
          transport?: Database["public"]["Enums"]["wp_transport"] | null
          updated_at?: string
          wp_user_id?: number | null
          wp_user_login?: string | null
          wp_version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wp_connections_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_connections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_pages: {
        Row: {
          author_name: string | null
          builder: string | null
          canonical: string | null
          client_id: string
          connection_id: string
          deleted_at: string | null
          featured_image_url: string | null
          focus_keyword: string | null
          in_menu: boolean
          is_front_page: boolean
          is_posts_page: boolean
          issue_score: number | null
          issues: string[]
          menu_order: number | null
          modified_at: string | null
          nofollow: boolean
          noindex: boolean
          parent_id: number | null
          password_protected: boolean
          published_at: string | null
          seo_description: string | null
          seo_template: boolean
          seo_title: string | null
          slug: string | null
          status: string
          synced_at: string
          template: string | null
          title: string
          type: string
          url: string | null
          word_count: number | null
          wp_id: number
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          builder?: string | null
          canonical?: string | null
          client_id: string
          connection_id: string
          deleted_at?: string | null
          featured_image_url?: string | null
          focus_keyword?: string | null
          in_menu?: boolean
          is_front_page?: boolean
          is_posts_page?: boolean
          issue_score?: never
          issues?: string[]
          menu_order?: number | null
          modified_at?: string | null
          nofollow?: boolean
          noindex?: boolean
          parent_id?: number | null
          password_protected?: boolean
          published_at?: string | null
          seo_description?: string | null
          seo_template?: boolean
          seo_title?: string | null
          slug?: string | null
          status: string
          synced_at?: string
          template?: string | null
          title?: string
          type: string
          url?: string | null
          word_count?: number | null
          wp_id: number
        }
        Update: {
          author_name?: string | null
          builder?: string | null
          canonical?: string | null
          client_id?: string
          connection_id?: string
          deleted_at?: string | null
          featured_image_url?: string | null
          focus_keyword?: string | null
          in_menu?: boolean
          is_front_page?: boolean
          is_posts_page?: boolean
          issue_score?: never
          issues?: string[]
          menu_order?: number | null
          modified_at?: string | null
          nofollow?: boolean
          noindex?: boolean
          parent_id?: number | null
          password_protected?: boolean
          published_at?: string | null
          seo_description?: string | null
          seo_template?: boolean
          seo_title?: string | null
          slug?: string | null
          status?: string
          synced_at?: string
          template?: string | null
          title?: string
          type?: string
          url?: string | null
          word_count?: number | null
          wp_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "wp_pages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wp_pages_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "wp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      wp_plugin_releases: {
        Row: {
          changelog: string
          channel: string
          id: string
          released_at: string
          requires_php: string
          requires_wp: string
          sha384: string
          signature: string
          size_bytes: number
          tested_wp: string | null
          version: string
          yanked_at: string | null
          zip_path: string
        }
        ComputedFields: never
        Insert: {
          changelog?: string
          channel?: string
          id?: string
          released_at?: string
          requires_php: string
          requires_wp: string
          sha384: string
          signature: string
          size_bytes: number
          tested_wp?: string | null
          version: string
          yanked_at?: string | null
          zip_path: string
        }
        Update: {
          changelog?: string
          channel?: string
          id?: string
          released_at?: string
          requires_php?: string
          requires_wp?: string
          sha384?: string
          signature?: string
          size_bytes?: number
          tested_wp?: string | null
          version?: string
          yanked_at?: string | null
          zip_path?: string
        }
        Relationships: []
      }
      zernio_profiles: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          zernio_profile_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          zernio_profile_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          zernio_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "zernio_profiles_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zernio_profiles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      zernio_webhook_events: {
        Row: {
          attempts: number
          client_id: string | null
          event: string
          id: string
          last_error: string | null
          payload: Json
          processed_at: string | null
          received_at: string
          zernio_account_id: string | null
          zernio_profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_id?: string | null
          event: string
          id: string
          last_error?: string | null
          payload: Json
          processed_at?: string | null
          received_at?: string
          zernio_account_id?: string | null
          zernio_profile_id?: string | null
        }
        Update: {
          attempts?: number
          client_id?: string | null
          event?: string
          id?: string
          last_error?: string | null
          payload?: Json
          processed_at?: string | null
          received_at?: string
          zernio_account_id?: string | null
          zernio_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "zernio_webhook_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      task_list: {
        Row: {
          assignee_id: string | null
          assignee_name: string | null
          client_preview: string[] | null
          client_search: string | null
          clients_done: number | null
          clients_total: number | null
          completed_at: string | null
          created_at: string | null
          due_on: string | null
          id: string | null
          number: number | null
          priority: Database["public"]["Enums"]["task_priority"] | null
          repeat: Database["public"]["Enums"]["task_repeat"] | null
          status: Database["public"]["Enums"]["task_status"] | null
          title: string | null
          type: Database["public"]["Enums"]["task_type"] | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      account_balances: { Args: Record<PropertyKey, never>; Returns: Json }
      add_aiv_action: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      add_backlink_login: {
        Args: {
          p_has_2fa: boolean
          p_password: string
          p_site_name: string
          p_site_url: string
          p_submission_id: string
          p_username: string
        }
        Returns: string
      }
      add_backlink_target: {
        Args: {
          p_client_id: string
          p_label: string
          p_location_code: number
          p_region_code?: string
          p_search_name: string
        }
        Returns: string
      }
      add_client_login: {
        Args: {
          p_client_id: string
          p_has_2fa: boolean
          p_notes: string
          p_password: string
          p_site_name: string
          p_site_url: string
          p_username: string
        }
        Returns: string
      }
      add_content_comment: {
        Args: {
          p_body: string
          p_id: string
          p_kind: string
          p_visibility: string
        }
        Returns: string
      }
      add_keywords: {
        Args: {
          p_client_id: string
          p_phrases: string[]
          p_source?: Database["public"]["Enums"]["keyword_source"]
          p_topic?: string
        }
        Returns: Json
      }
      add_manual_site: { Args: { p: Json; p_client_id: string }; Returns: Json }
      add_pin_link: { Args: { p_target_id: string }; Returns: string }
      add_post_site_login: {
        Args: {
          p_has_2fa: boolean
          p_password: string
          p_post_site_id: string
          p_site_name: string
          p_site_url: string
          p_username: string
        }
        Returns: string
      }
      add_rank_market: {
        Args: {
          p_check_all?: boolean
          p_client_id: string
          p_engines: string[]
          p_language: string
          p_location_code: number
        }
        Returns: string
      }
      add_site_page: {
        Args: {
          p_client_id: string
          p_path: string
          p_url: string
          p_url_key: string
        }
        Returns: string
      }
      ai_search_quota: { Args: { p_client_id: string }; Returns: Json }
      aiv_brand_insight: {
        Args: {
          f: Json
          p_brand_id: string
          p_bucket: string
          p_client_id: string
        }
        Returns: Json
      }
      aiv_budget_problem: { Args: Record<PropertyKey, never>; Returns: string }
      aiv_chat: { Args: { p_chat_id: string }; Returns: Json }
      aiv_chats_page: {
        Args: {
          f: Json
          p_brand?: string
          p_client_id: string
          p_limit?: number
          p_offset?: number
          p_q?: string
        }
        Returns: Json
      }
      aiv_cleanup: { Args: Record<PropertyKey, never>; Returns: undefined }
      aiv_gap: {
        Args: { f: Json; p_client_id: string; p_limit?: number }
        Returns: Json
      }
      aiv_matrix: {
        Args: { f: Json; p_client_id: string; p_cols: string; p_rows: string }
        Returns: {
          answers: number
          avg_position: number
          col_key: string
          mentioned: number
          row_key: string
          sentiment: number
          visibility: number
          win_rate: number
        }[]
      }
      aiv_overview: { Args: { f: Json; p_client_id: string }; Returns: Json }
      aiv_prompt_detail: { Args: { p_prompt_id: string }; Returns: Json }
      aiv_prompt_table: {
        Args: { f: Json; p_client_id: string }
        Returns: {
          answers: number
          avg_position: number
          last_date: string
          mentioned: number
          prompt_id: string
          sentiment: number
          visibility: number
        }[]
      }
      aiv_quota: { Args: { p_client_id: string }; Returns: Json }
      aiv_run_history: {
        Args: { p_client_id: string; p_limit?: number }
        Returns: Json
      }
      aiv_source_detail: {
        Args: { f: Json; p_client_id: string; p_domain: string }
        Returns: Json
      }
      aiv_sources_domains: {
        Args: {
          f: Json
          p_client_id: string
          p_limit?: number
          p_offset?: number
          p_type?: string
        }
        Returns: Json
      }
      aiv_sources_urls: {
        Args: {
          f: Json
          p_client_id: string
          p_domain?: string
          p_limit?: number
          p_offset?: number
        }
        Returns: Json
      }
      aiv_trend: {
        Args: { f: Json; p_bucket: string; p_client_id: string }
        Returns: {
          answers: number
          avg_position: number
          brand_id: string
          brand_total: number
          bucket: string
          mentioned: number
          named: number
          sentiment: number
          wins: number
        }[]
      }
      apply_onboarding_profile: {
        Args: { p_client_id: string; p_fields: string[] }
        Returns: undefined
      }
      archive_content_label: { Args: { p_id: string }; Returns: undefined }
      archive_keyword: {
        Args: { p_keyword_id: string; p_reason?: string }
        Returns: undefined
      }
      archive_rank_market: { Args: { p_id: string }; Returns: undefined }
      backlink_quota: { Args: { p_client_id: string }; Returns: Json }
      backlink_run_history: {
        Args: { p_client_id: string; p_limit?: number }
        Returns: Json
      }
      backlink_setup: { Args: { p_client_id: string }; Returns: Json }
      block_directory: {
        Args: { p_id: string; p_reason: string }
        Returns: number
      }
      bulk_update_content_posts: {
        Args: { p: Json; p_client_id: string; p_ids: string[] }
        Returns: number
      }
      bulk_update_submissions: {
        Args: { p: Json; p_ids: string[] }
        Returns: number
      }
      cancel_review_request: { Args: { p_id: string }; Returns: undefined }
      claim_link_checks: {
        Args: { p_limit?: number }
        Returns: {
          client_id: string
          client_name: string
          id: string
          source: string
          url: string
          website: string
        }[]
      }
      clear_keyword_role: { Args: { p_keyword_id: string }; Returns: undefined }
      client_activity: {
        Args: { p_before?: number; p_client_id: string; p_limit?: number }
        Returns: {
          action: string
          actor_name: string
          created_at: string
          id: number
          meta: Json
        }[]
      }
      client_delete_preview: { Args: { p_client_id: string }; Returns: Json }
      client_health_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          health: Database["public"]["Enums"]["client_health"]
          total: number
        }[]
      }
      client_month_progress: {
        Args: { p_client_id: string; p_month?: string }
        Returns: {
          done: number
          expected: number
          kind: Database["public"]["Enums"]["deliverable_kind"]
          prorated: boolean
          status: string
          target: number
        }[]
      }
      client_purge_claim: {
        Args: { p_id?: string; p_limit?: number }
        Returns: {
          attempts: number
          cancelled: Json
          client_id: string
          delete_after: string
          deleted_at: string | null
          id: string
          kept_files: string[]
          last_attempt_at: string | null
          last_error: string | null
          name: string
          previous_stage: Database["public"]["Enums"]["client_stage"]
          requested_at: string
          requested_by: string | null
          restored_at: string | null
          restored_by: string | null
          slug: string
          status: string
          summary: Json
          website: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "deleted_clients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      client_purge_failed: {
        Args: { p_error: string; p_id: string }
        Returns: undefined
      }
      client_storage_paths: {
        Args: { p_client_id: string }
        Returns: {
          bucket: string
          keep: boolean
          path: string
        }[]
      }
      client_visibility: { Args: { p_client_id: string }; Returns: Json }
      configure_zernio_cron: {
        Args: { p_base_url: string }
        Returns: undefined
      }
      content_ai_problem: { Args: { p_client_id: string }; Returns: string }
      content_approval_due: { Args: Record<PropertyKey, never>; Returns: Json }
      content_approval_reminders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      content_article_keep: { Args: { p_id: string }; Returns: undefined }
      content_article_site_result: {
        Args: { p: Json; p_article_id: string }
        Returns: string
      }
      content_articles_expire: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      content_claim_send: {
        Args: { p_id: string; p_kind: string }
        Returns: Json
      }
      content_flag_stuck_posts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      content_media_usage: { Args: { p_client_id: string }; Returns: Json }
      content_overview: { Args: { p_month: string }; Returns: Json }
      content_publish_cron_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      content_removals_pending: {
        Args: { p_articles: string[]; p_connection_id: string; p_kind: string }
        Returns: boolean
      }
      content_store_best_times: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      content_summary: {
        Args: { p_client_id: string; p_month: string }
        Returns: Json
      }
      cost_alerts_run: { Args: Record<PropertyKey, never>; Returns: number }
      costs_budgets: { Args: Record<PropertyKey, never>; Returns: Json }
      costs_client_month: {
        Args: { p_client: string; p_month: string }
        Returns: Json
      }
      costs_client_total: {
        Args: { p_client: string; p_month: string }
        Returns: number
      }
      costs_history: { Args: { p_months?: number }; Returns: Json }
      costs_month: { Args: { p_month: string }; Returns: Json }
      create_client: {
        Args: { p: Json; p_link_token?: string; p_slug: string }
        Returns: Json
      }
      create_review_requests: {
        Args: {
          p_channels: string[]
          p_client_id: string
          p_consent: boolean
          p_link_base: string
          p_rows: Json
          p_source: string
        }
        Returns: Json
      }
      create_wp_connect_code: {
        Args: { p_client_id: string; p_site_url: string }
        Returns: Json
      }
      decide_link_check: {
        Args: { p_gone: boolean; p_id: string; p_source: string }
        Returns: undefined
      }
      delete_backlink_post: { Args: { p_id: string }; Returns: undefined }
      delete_client: { Args: { p_id: string }; Returns: Json }
      delete_content_article: { Args: { p_id: string }; Returns: undefined }
      delete_content_idea: { Args: { p_id: string }; Returns: undefined }
      delete_content_media: { Args: { p_id: string }; Returns: string[] }
      delete_content_post: { Args: { p_id: string }; Returns: undefined }
      delete_content_snippet: { Args: { p_id: string }; Returns: undefined }
      dfs_ai_budget_problem: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      dfs_ai_search_budget_problem: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      dfs_apply_ai_shortlist: {
        Args: { p_items: Json; p_run_id: string }
        Returns: Json
      }
      dfs_apply_shortlist: {
        Args: { p_items: Json; p_run_id: string }
        Returns: Json
      }
      dfs_backlinks_budget_problem: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      dfs_backlinks_cleanup: { Args: Record<PropertyKey, never>; Returns: Json }
      dfs_budget_status: { Args: Record<PropertyKey, never>; Returns: Json }
      dfs_claim_ai_search_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          brief_version: number | null
          client_id: string
          competitors: string[]
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          estimate_usd: number
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          kind: string
          looks_for: string
          params: Json
          released_at: string | null
          stage: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          target_ids: string[]
          web_searches: number
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_search_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_claim_aiv_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          estimate_usd: number
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          params: Json
          released_at: string | null
          stage: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          trigger: string
        }[]
        SetofOptions: {
          from: "*"
          to: "aiv_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_claim_backlink_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          brief_version: number | null
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          kind: string
          looks_for: string
          params: Json
          queries_done: number
          queries_total: number
          started_at: string | null
          status: Database["public"]["Enums"]["backlink_run_status"]
          step: number
          target_ids: string[]
        }[]
        SetofOptions: {
          from: "*"
          to: "backlink_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_claim_rank_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
          cost_usd: number
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          id: string
          keyword_ids: string[] | null
          keywords_count: number
          market_ids: string[] | null
          posted_at: string | null
          scope: Database["public"]["Enums"]["check_scope"]
          started_at: string | null
          status: Database["public"]["Enums"]["rank_run_status"]
          trigger: Database["public"]["Enums"]["rank_run_trigger"]
        }[]
        SetofOptions: {
          from: "*"
          to: "rank_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_claim_rank_scan: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          market_id: string | null
          params: Json
          sources: Json
          started_at: string | null
          status: Database["public"]["Enums"]["rank_scan_status"]
          step: number
          trigger: Database["public"]["Enums"]["rank_scan_trigger"]
        }[]
        SetofOptions: {
          from: "*"
          to: "rank_scans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_claim_research_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          client_id: string
          cost_usd: number
          counts: Json
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          market_id: string | null
          params: Json
          started_at: string | null
          status: Database["public"]["Enums"]["research_status"]
          step: number
          trigger: Database["public"]["Enums"]["research_trigger"]
        }[]
        SetofOptions: {
          from: "*"
          to: "keyword_research_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      dfs_fail_task: {
        Args: {
          p_code: number
          p_message: string
          p_status: Database["public"]["Enums"]["serp_task_status"]
          p_task_id: string
        }
        Returns: string
      }
      dfs_finalize_runs: { Args: Record<PropertyKey, never>; Returns: string[] }
      dfs_postback_config: { Args: Record<PropertyKey, never>; Returns: Json }
      dfs_queue_aiv_runs: { Args: { p_limit?: number }; Returns: string[] }
      dfs_queue_due_runs: { Args: { p_limit?: number }; Returns: number }
      dfs_queue_monthly_scans: { Args: { p_limit?: number }; Returns: number }
      dfs_release_ai_search_run: {
        Args: { p_run_id: string }
        Returns: undefined
      }
      dfs_release_aiv_run: { Args: { p_run_id: string }; Returns: undefined }
      dfs_save_found_competitors: {
        Args: { p_client_id: string; p_items: Json; p_source: string }
        Returns: number
      }
      dfs_store_ai_prospects: {
        Args: { p_items: Json; p_run_id: string }
        Returns: Json
      }
      dfs_store_aiv_actions: {
        Args: { p: Json; p_client_id: string; p_run_id: string }
        Returns: number
      }
      dfs_store_aiv_analysis: {
        Args: { p: Json; p_chat_id: string }
        Returns: undefined
      }
      dfs_store_aiv_chat: {
        Args: { p: Json; p_task_id: string }
        Returns: string
      }
      dfs_store_aiv_suggestions: {
        Args: { p: Json; p_client_id: string }
        Returns: number
      }
      dfs_store_backlink_candidates: {
        Args: { p_items: Json; p_run_id: string }
        Returns: Json
      }
      dfs_store_rank: {
        Args: { p_cost?: number; p_rank: Json; p_task_id: string }
        Returns: string
      }
      dfs_store_site_strength: {
        Args: { p_ranks: Json; p_spam: Json }
        Returns: number
      }
      dfs_store_strength: {
        Args: {
          p_check_id: string
          p_cost?: number
          p_error?: string
          p_ranks: Json
          p_spam: Json
        }
        Returns: undefined
      }
      expire_wp_changes: { Args: Record<PropertyKey, never>; Returns: number }
      finish_rank_scan: {
        Args: { p: Json; p_scan_id: string }
        Returns: undefined
      }
      finish_wp_change: {
        Args: {
          p_after: Json
          p_before: Json
          p_error: string
          p_id: string
          p_status: string
        }
        Returns: undefined
      }
      finish_wp_full_sync: {
        Args: { p_connection_id: string; p_started_at: string }
        Returns: number
      }
      git_attempt_set_installation: {
        Args: { p_attempt_id: string; p_installation_id: number; p_key: string }
        Returns: boolean
      }
      git_check_connect_attempt: {
        Args: { p_attempt_id: string; p_key: string }
        Returns: Json
      }
      git_connection_secret: {
        Args: { p_id: string; p_kind: string }
        Returns: string
      }
      git_finish_connect: {
        Args: { p: Json; p_attempt_id: string; p_key: string }
        Returns: Json
      }
      git_set_connection_status: {
        Args: {
          p?: Json
          p_error: string
          p_id: string
          p_status: Database["public"]["Enums"]["git_connection_status"]
        }
        Returns: undefined
      }
      git_store_article_result: {
        Args: { p: Json; p_article_id: string }
        Returns: Json
      }
      handle_review_feedback: {
        Args: { p_handled: boolean; p_id: string; p_note: string }
        Returns: undefined
      }
      hide_site_page: {
        Args: { p_hidden: boolean; p_page_id: string }
        Returns: undefined
      }
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      keyword_article_store: {
        Args: { p_article_id: string; p_hits: Json; p_queued_at?: string }
        Returns: undefined
      }
      keyword_first_ranks: {
        Args: { p_client_id: string; p_market_id?: string }
        Returns: {
          checked_at: string
          engine: Database["public"]["Enums"]["rank_engine"]
          first_position: number
          keyword_id: string
          market_id: string
        }[]
      }
      keyword_placement: { Args: { p_client_id: string }; Returns: Json }
      keyword_placement_summary: {
        Args: { p_client_id: string }
        Returns: Json
      }
      keyword_places: { Args: { p_keyword_id: string }; Returns: Json }
      link_content_idea: {
        Args: { p_id: string; p_item: string; p_kind: string }
        Returns: undefined
      }
      link_report: {
        Args: { p_client_id: string; p_from: string; p_to: string }
        Returns: {
          assigned_to: string
          check_fails: number
          check_note: string
          checked_at: string
          confirmed_at: string
          counted: boolean
          created_by: string
          gone: boolean
          id: string
          import_id: string
          indexable: boolean
          link_state: Database["public"]["Enums"]["link_found_state"]
          live_on: string
          made_by: string
          minutes: number
          on_topic: boolean
          own_site: boolean
          page_state: Database["public"]["Enums"]["link_page_state"]
          sheet: string
          site_name: string
          source: string
          target_url: string
          title: string
          url: string
          week_start: string
        }[]
      }
      log_backlink_posts: {
        Args: {
          p_client_id: string
          p_file_name?: string
          p_import_id?: string
          p_made_by?: string
          p_rows: Json
        }
        Returns: Json
      }
      make_weekly_report: {
        Args: { p_client_id: string; p_week: string }
        Returns: string
      }
      month_progress_summary: {
        Args: { p_client_ids: string[] }
        Returns: {
          client_id: string
          done: number
          kind: Database["public"]["Enums"]["deliverable_kind"]
          status: string
          target: number
        }[]
      }
      move_link_kind: {
        Args: { p_from: string; p_id: string }
        Returns: string
      }
      onboarding_add_login: {
        Args: {
          p_has_2fa: boolean
          p_notes: string
          p_password: string
          p_site_name: string
          p_site_url: string
          p_token: string
          p_username: string
        }
        Returns: Json
      }
      onboarding_create_wp_connect_code: {
        Args: { p_site_url: string; p_token: string }
        Returns: Json
      }
      onboarding_get: { Args: { p_token: string }; Returns: Json }
      onboarding_git_status: { Args: { p_token: string }; Returns: Json }
      onboarding_mark_reviewed: {
        Args: { p_activate: boolean; p_client_id: string }
        Returns: undefined
      }
      onboarding_mark_verified: {
        Args: { p_client_id: string; p_verified: boolean; p_which: string }
        Returns: undefined
      }
      onboarding_remove_login: {
        Args: { p_login_id: string; p_token: string }
        Returns: Json
      }
      onboarding_reopen: { Args: { p_client_id: string }; Returns: undefined }
      onboarding_save_business: {
        Args: { p_data: Json; p_token: string }
        Returns: Json
      }
      onboarding_save_git_token: {
        Args: {
          p_owner: string
          p_repo: string
          p_token: string
          p_value: string
        }
        Returns: Json
      }
      onboarding_save_google_access: {
        Args: { p_data: Json; p_token: string }
        Returns: Json
      }
      onboarding_save_website: {
        Args: { p_data: Json; p_token: string }
        Returns: Json
      }
      onboarding_set_not_using: {
        Args: {
          p_not_using: boolean
          p_platforms: Database["public"]["Enums"]["social_platform"][]
          p_token: string
        }
        Returns: Json
      }
      onboarding_skip_logins: {
        Args: { p_skip: boolean; p_token: string }
        Returns: Json
      }
      onboarding_start_git_connect: { Args: { p_token: string }; Returns: Json }
      onboarding_submit: { Args: { p_token: string }; Returns: Json }
      onboarding_wp_status: { Args: { p_token: string }; Returns: Json }
      pick_catalog_sites: {
        Args: { p_catalog_ids: string[]; p_client_id: string }
        Returns: Json
      }
      plan_backlink_week: {
        Args: { p_client_id: string; p_lines: Json; p_week: string }
        Returns: number
      }
      portal_attach_file: {
        Args: {
          p_mime: string
          p_name: string
          p_path: string
          p_request_id: string
          p_size: number
          p_token: string
        }
        Returns: string
      }
      portal_content_decide: {
        Args: {
          p_decision: string
          p_id: string
          p_kind: string
          p_name: string
          p_note: string
          p_token: string
        }
        Returns: string
      }
      portal_content_get: { Args: { p_token: string }; Returns: Json }
      portal_get: { Args: { p_token: string }; Returns: Json }
      portal_remove_file: {
        Args: { p_file_id: string; p_token: string }
        Returns: undefined
      }
      portal_respond: {
        Args: {
          p_decision: Database["public"]["Enums"]["request_decision"]
          p_name: string
          p_request_id: string
          p_text: string
          p_token: string
        }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      rank_scan_lost: {
        Args: { p_client_id: string; p_scan_id: string }
        Returns: Json
      }
      rank_scan_page: {
        Args: {
          p_client_id: string
          p_limit?: number
          p_offset?: number
          p_q?: string
          p_scan_id: string
          p_source?: string
          p_untracked?: boolean
          p_verdict?: Database["public"]["Enums"]["rank_verdict"]
        }
        Returns: Json
      }
      rank_scan_previous: {
        Args: { p_client_id: string; p_scan_id: string }
        Returns: string
      }
      rankings_cron_status: { Args: Record<PropertyKey, never>; Returns: Json }
      remove_backlink_target: { Args: { p_id: string }; Returns: undefined }
      remove_client_login: { Args: { p_login_id: string }; Returns: undefined }
      remove_git_connection: { Args: { p_id: string }; Returns: undefined }
      remove_wp_connection: { Args: { p_id: string }; Returns: undefined }
      repeat_content_post: {
        Args: { p_count: number; p_every: string; p_id: string }
        Returns: number
      }
      replace_keyword: {
        Args: { p_keyword_id: string; p_new_phrase: string }
        Returns: Json
      }
      report_approve: { Args: { p_id: string }; Returns: undefined }
      report_catalog_problem: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      report_claim: {
        Args: { p_id?: string; p_limit: number }
        Returns: {
          attempts: number
          client_id: string
          id: string
          keep_narrative: boolean
          month: string
        }[]
      }
      report_fail: {
        Args: { p_error: string; p_id: string }
        Returns: undefined
      }
      report_finish_send: {
        Args: { p: Json; p_id: string }
        Returns: undefined
      }
      report_page_get: { Args: { p_token: string }; Returns: Json }
      report_queue_monthly: { Args: { p_limit: number }; Returns: number }
      report_reopen: { Args: { p_id: string }; Returns: undefined }
      report_save_narrative: {
        Args: { p: Json; p_id: string }
        Returns: undefined
      }
      report_set_delivery: {
        Args: {
          p_cc: string[]
          p_id: string
          p_message: string
          p_to: string[]
        }
        Returns: undefined
      }
      report_set_hidden: {
        Args: { p_id: string; p_sections: string[] }
        Returns: undefined
      }
      report_start_send: { Args: { p_id: string }; Returns: Json }
      report_store: {
        Args: {
          p_ai_error: string
          p_data: Json
          p_id: string
          p_narrative: Json
          p_version: number
        }
        Returns: undefined
      }
      request_ai_search:
        | {
            Args: {
              p_brief_version: number
              p_client_id: string
              p_estimate: number
              p_options: Json
              p_target_ids: string[]
            }
            Returns: string
          }
        | {
            Args: {
              p_brief_version: number
              p_client_id: string
              p_competitors: string[]
              p_estimate: number
              p_kind: string
              p_options: Json
              p_target_ids: string[]
            }
            Returns: string
          }
        | {
            Args: {
              p_brief_version: number
              p_client_id: string
              p_competitors: string[]
              p_estimate: number
              p_kind: string
              p_looks_for: string
              p_options: Json
              p_target_ids: string[]
            }
            Returns: string
          }
      request_aiv_run: {
        Args: {
          p_client_id: string
          p_estimate: number
          p_prompt_ids?: string[]
        }
        Returns: string
      }
      request_backlink_discovery:
        | {
            Args: { p_client_id: string; p_target_ids: string[] }
            Returns: string
          }
        | {
            Args: {
              p_brief_version: number
              p_client_id: string
              p_looks_for?: string
              p_queries: Json
              p_target_ids: string[]
            }
            Returns: string
          }
      request_client_delete: {
        Args: { p_client_id: string; p_name: string; p_now?: boolean }
        Returns: Json
      }
      request_content_approval: {
        Args: { p_articles: string[]; p_client_id: string; p_posts: string[] }
        Returns: number
      }
      request_keyword_research: {
        Args: {
          p_client_id: string
          p_market_id?: string
          p_trigger?: Database["public"]["Enums"]["research_trigger"]
        }
        Returns: string
      }
      request_link_checks: {
        Args: { p_client_id: string; p_listings: string[]; p_posts: string[] }
        Returns: {
          client_id: string
          client_name: string
          id: string
          source: string
          url: string
          website: string
        }[]
      }
      request_rank_check: { Args: { p_client_id: string }; Returns: string }
      request_rank_scan: {
        Args: { p_client_id: string; p_market_id?: string }
        Returns: string
      }
      request_report: {
        Args: { p_client_id: string; p_month: string }
        Returns: string
      }
      request_site_scan: { Args: { p_client_id: string }; Returns: string }
      request_strength_check: {
        Args: { p_client_id: string; p_force?: boolean; p_ids?: string[] }
        Returns: Json
      }
      rerank_backlinks: { Args: { p_client_id: string }; Returns: string }
      reschedule_content: {
        Args: { p_id: string; p_kind: string; p_when: string }
        Returns: undefined
      }
      research_quota: { Args: { p_client_id: string }; Returns: Json }
      resolve_content_comment: {
        Args: { p_done: boolean; p_id: string }
        Returns: undefined
      }
      restore_client: { Args: { p_client_id: string }; Returns: undefined }
      retry_review_request: { Args: { p_id: string }; Returns: undefined }
      reveal_client_login: { Args: { p_login_id: string }; Returns: string }
      review_ai_prospects: {
        Args: {
          p_decision: string
          p_ids: string[]
          p_note?: string
          p_reason?: Database["public"]["Enums"]["backlink_reject_reason"]
        }
        Returns: number
      }
      review_aiv_suggestion: {
        Args: { p_accept: boolean; p_id: string }
        Returns: Json
      }
      review_backlink_opportunities: {
        Args: {
          p_decision: string
          p_ids: string[]
          p_note?: string
          p_reason?: Database["public"]["Enums"]["backlink_reject_reason"]
        }
        Returns: number
      }
      review_catalog_suggestion: {
        Args: { p_accept: boolean; p_id: string }
        Returns: undefined
      }
      review_claim_feedback_emails: { Args: { p_limit: number }; Returns: Json }
      review_claim_reminders: { Args: { p_limit: number }; Returns: Json }
      review_claim_reply: { Args: { p_review_id: string }; Returns: Json }
      review_claim_sends: {
        Args: { p_ids?: string[]; p_limit: number }
        Returns: Json
      }
      review_finish_reply: {
        Args: {
          p_action: string
          p_actor: string
          p_error: string
          p_review_id: string
        }
        Returns: undefined
      }
      review_intake_create: {
        Args: {
          p_channels: string[]
          p_link_base: string
          p_row: Json
          p_token: string
        }
        Returns: Json
      }
      review_mark_synced: {
        Args: { p_client_id: string; p_error: string; p_full: boolean }
        Returns: undefined
      }
      review_page_click: {
        Args: { p_target: string; p_token: string }
        Returns: string
      }
      review_page_feedback: {
        Args: { p_contact_ok: boolean; p_text: string; p_token: string }
        Returns: Json
      }
      review_page_get: { Args: { p_token: string }; Returns: Json }
      review_page_rate: {
        Args: { p_rating: number; p_token: string }
        Returns: Json
      }
      review_page_stop: { Args: { p_token: string }; Returns: Json }
      review_post_sites: {
        Args: {
          p_decision: string
          p_ids: string[]
          p_note?: string
          p_reason?: Database["public"]["Enums"]["backlink_reject_reason"]
          p_search?: string
        }
        Returns: number
      }
      review_store_send: { Args: { p: Json; p_id: string }; Returns: undefined }
      save_aiv_brand: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_aiv_project: {
        Args: { p: Json; p_client_id: string }
        Returns: Json
      }
      save_aiv_prompts: {
        Args: { p_client_id: string; p_items: Json }
        Returns: Json
      }
      save_aiv_topic: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_backlink_brief: {
        Args: { p: Json; p_client_id: string }
        Returns: number
      }
      save_backlink_post: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_catalog_site: { Args: { p: Json }; Returns: string }
      save_client_competitors: {
        Args: { p_client_id: string; p_items: Json }
        Returns: number
      }
      save_client_services: {
        Args: { p_client_id: string; p_rows: Json }
        Returns: undefined
      }
      save_content_article: {
        Args: { p: Json; p_client_id: string }
        Returns: Json
      }
      save_content_idea: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_content_label: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_content_media: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_content_post: {
        Args: { p: Json; p_client_id: string }
        Returns: Json
      }
      save_content_settings: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      save_content_snippet: { Args: { p: Json }; Returns: string }
      save_content_upgrade_settings: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      save_git_connection: {
        Args: { p: Json; p_id: string }
        Returns: undefined
      }
      save_git_deploy_hook: {
        Args: { p_id: string; p_url: string }
        Returns: undefined
      }
      save_git_token: {
        Args: {
          p_client_id: string
          p_connection_id: string
          p_owner: string
          p_repo: string
          p_token: string
        }
        Returns: string
      }
      save_post_site: {
        Args: { p: Json; p_client_id: string }
        Returns: string
      }
      save_rank_scan_settings: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      save_review_draft: {
        Args: { p_review_id: string; p_source: string; p_text: string }
        Returns: undefined
      }
      save_review_settings: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      save_site_scan_settings: {
        Args: { p: Json; p_client_id: string }
        Returns: undefined
      }
      send_aiv_source_to_backlinks: {
        Args: { p: Json; p_client_id: string }
        Returns: Json
      }
      set_anthropic_credit: { Args: { p_amount: number }; Returns: undefined }
      set_candidate_status: {
        Args: {
          p_client_id: string
          p_dismiss: boolean
          p_keyword_norm: string
          p_market_id?: string
          p_reason?: string
        }
        Returns: undefined
      }
      set_content_article_seo: {
        Args: { p_done: boolean; p_id: string }
        Returns: undefined
      }
      set_content_media_tags: {
        Args: { p_id: string; p_tags: string[] }
        Returns: string[]
      }
      set_content_meta: {
        Args: { p: Json; p_id: string; p_kind: string }
        Returns: undefined
      }
      set_directory: {
        Args: {
          p_cost_type: string
          p_id: string
          p_notes: string
          p_submit_url: string
          p_type: Database["public"]["Enums"]["directory_type"]
        }
        Returns: undefined
      }
      set_home_market: { Args: { p_id: string }; Returns: undefined }
      set_keyword_markets: {
        Args: {
          p_client_id: string
          p_keyword_ids: string[]
          p_market_ids: string[]
          p_mode: string
        }
        Returns: number
      }
      set_keyword_role: {
        Args: {
          p_keyword_id: string
          p_note?: string
          p_page?: string
          p_role: Database["public"]["Enums"]["keyword_role"]
        }
        Returns: undefined
      }
      set_keyword_target: {
        Args: {
          p_article_id?: string
          p_keyword_id: string
          p_page_id?: string
          p_url?: string
          p_url_key?: string
        }
        Returns: undefined
      }
      set_link_topic: {
        Args: { p_on_topic: boolean; p_post_id: string }
        Returns: number
      }
      set_review_intake: {
        Args: { p_client_id: string; p_on: boolean }
        Returns: string
      }
      set_site_page_type: {
        Args: {
          p_page_id: string
          p_type: Database["public"]["Enums"]["site_page_type"] | null
        }
        Returns: undefined
      }
      set_weekly_report_on: {
        Args: { p_client_id: string; p_on: boolean }
        Returns: undefined
      }
      set_wp_page_issues: {
        Args: { p_connection_id: string; p_rows: Json }
        Returns: number
      }
      setup_required: { Args: Record<PropertyKey, never>; Returns: boolean }
      site_page_detail: { Args: { p_page_id: string }; Returns: Json }
      site_page_store: {
        Args: {
          p: Json
          p_hits?: Json
          p_links?: Json
          p_page_id: string
          p_zones?: Json
        }
        Returns: undefined
      }
      site_pages_list: { Args: { p_client_id: string }; Returns: Json }
      site_rematch_claim: { Args: { p_client_id?: string }; Returns: Json }
      site_rematch_done: {
        Args: { p_client_id: string; p_rematch_at: string }
        Returns: undefined
      }
      site_rematch_store: {
        Args: { p_client_id: string; p_items: Json }
        Returns: undefined
      }
      site_scan_claim: { Args: { p_client_id?: string }; Returns: Json }
      site_scan_found: {
        Args: {
          p_client_id: string
          p_left_out: number
          p_pages: Json
          p_remove: string[]
          p_run_id: string
        }
        Returns: number
      }
      site_scan_release: {
        Args: {
          p?: Json
          p_client_id: string
          p_done: boolean
          p_lock: string
          p_run_id: string
        }
        Returns: undefined
      }
      skip_content_approval: {
        Args: { p_id: string; p_kind: string }
        Returns: undefined
      }
      start_aiv_project: {
        Args: { p_client_id: string; p_countries: string[]; p_places: string[] }
        Returns: boolean
      }
      start_git_connect: { Args: { p_client_id: string }; Returns: Json }
      start_wp_seo_change: {
        Args: {
          p_connection_id: string
          p_fields: Json
          p_overwrite?: boolean
          p_wp_id: number
        }
        Returns: Json
      }
      start_wp_seo_revert: { Args: { p_change_id: string }; Returns: Json }
      start_wp_site_change: {
        Args: {
          p_connection_id: string
          p_fields: Json
          p_kind: string
          p_reverts?: string
        }
        Returns: string
      }
      store_keyword_roles: {
        Args: { p_client_id: string; p_rows: Json }
        Returns: number
      }
      store_link_checks: { Args: { p_rows: Json }; Returns: number }
      store_post_sites: {
        Args: { p_items: Json; p_run_id: string; p_search: string }
        Returns: Json
      }
      store_rank_scan_rows: {
        Args: { p_rows: Json; p_scan_id: string }
        Returns: number
      }
      store_site_page_types: {
        Args: { p_client_id: string; p_rows: Json }
        Returns: number
      }
      store_wp_pages: {
        Args: { p_connection_id: string; p_rows: Json }
        Returns: number
      }
      task_counts: {
        Args: { p_mine?: boolean }
        Returns: {
          done: number
          due_this_week: number
          due_today: number
          mine_open: number
          my_attention: number
          overdue: number
          team_open: number
          waiting: number
        }[]
      }
      track_candidate: {
        Args: {
          p_client_id: string
          p_keyword_norm: string
          p_market_id?: string
        }
        Returns: Json
      }
      track_keywords_here: {
        Args: {
          p_client_id: string
          p_market_id?: string
          p_phrases: string[]
          p_source: Database["public"]["Enums"]["keyword_source"]
          p_topic?: string
        }
        Returns: Json
      }
      unblock_directory: { Args: { p_id: string }; Returns: number }
      undo_link_import: { Args: { p_import_id: string }; Returns: number }
      update_aiv_action: { Args: { p: Json; p_id: string }; Returns: undefined }
      update_aiv_prompts: {
        Args: { p: Json; p_ids: string[] }
        Returns: number
      }
      update_aiv_settings: { Args: { p: Json }; Returns: undefined }
      update_backlink_target: {
        Args: { p_active: boolean; p_id: string; p_search_name: string }
        Returns: undefined
      }
      update_rank_market: {
        Args: { p: Json; p_id: string }
        Returns: undefined
      }
      update_rank_settings: {
        Args: { p_client_id: string; p_data: Json }
        Returns: undefined
      }
      update_submission: { Args: { p: Json; p_id: string }; Returns: undefined }
      verify_aiv_token: { Args: { p_token: string }; Returns: boolean }
      verify_backlinks_token: { Args: { p_token: string }; Returns: boolean }
      verify_catalog_site: { Args: { p_id: string }; Returns: undefined }
      verify_content_cron_token: { Args: { p_token: string }; Returns: boolean }
      verify_rankings_token: {
        Args: { p_kind: string; p_token: string }
        Returns: boolean
      }
      verify_reports_cron_token: { Args: { p_token: string }; Returns: boolean }
      verify_reviews_cron_token: { Args: { p_token: string }; Returns: boolean }
      verify_site_scan_cron_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      verify_zernio_cron_token: { Args: { p_token: string }; Returns: boolean }
      weekly_links_summary: {
        Args: { p_client_ids?: string[]; p_day?: string }
        Returns: {
          avatar_path: string
          behind: boolean
          client_id: string
          done: number
          gone: number
          month: string
          month_done: number
          month_status: string
          month_target: number
          month_weekly: number
          name: string
          on_topic: number
          planned: number
          slug: string
          stage: Database["public"]["Enums"]["client_stage"]
          target: number
          to_check: number
          week_start: string
          workers: string[]
        }[]
      }
      weekly_report_approve: { Args: { p_id: string }; Returns: undefined }
      weekly_report_claim_notes: {
        Args: { p_id?: string; p_limit: number }
        Returns: {
          client_id: string
          id: string
          rows: Json
          week_start: string
        }[]
      }
      weekly_report_finish_send: {
        Args: { p: Json; p_id: string }
        Returns: undefined
      }
      weekly_report_page_get: { Args: { p_token: string }; Returns: Json }
      weekly_report_queue: { Args: Record<PropertyKey, never>; Returns: number }
      weekly_report_reopen: { Args: { p_id: string }; Returns: undefined }
      weekly_report_save_note: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      weekly_report_start_send: {
        Args: {
          p_cc: string[]
          p_id: string
          p_message: string
          p_to: string[]
        }
        Returns: Json
      }
      weekly_report_store_note: {
        Args: { p_error: string; p_id: string; p_note: string }
        Returns: undefined
      }
      withdraw_content_approval: {
        Args: { p_id: string; p_kind: string }
        Returns: undefined
      }
      wp_connect_preview: { Args: { p_code: string }; Returns: Json }
      wp_connection_secret: { Args: { p_id: string }; Returns: string }
      wp_finish_connect: { Args: { p: Json; p_code: string }; Returns: Json }
      wp_issue_counts: { Args: { p_connection_id: string }; Returns: Json }
      wp_merge_detected: { Args: { p: Json; p_id: string }; Returns: undefined }
      wp_set_status: {
        Args: {
          p?: Json
          p_error: string
          p_id: string
          p_status: Database["public"]["Enums"]["wp_connection_status"]
        }
        Returns: undefined
      }
      wp_store_article_result: {
        Args: { p: Json; p_article_id: string }
        Returns: Json
      }
      zernio_costs_failed: { Args: { p_error: string }; Returns: undefined }
      zernio_costs_store: {
        Args: { p_month: string; p_rows: Json; p_snapshot: Json }
        Returns: number
      }
      zernio_cron_status: { Args: Record<PropertyKey, never>; Returns: Json }
      zernio_store_article_result: {
        Args: { p: Json; p_article_id: string }
        Returns: Json
      }
      zernio_store_post_metrics: { Args: { p_rows: Json }; Returns: number }
      zernio_store_post_result: {
        Args: { p: Json; p_post_id: string }
        Returns: Json
      }
      zernio_store_reviews: {
        Args: { p_client_id: string; p_quiet: boolean; p_rows: Json }
        Returns: Json
      }
    }
    Enums: {
      ai_tool: "chatgpt" | "perplexity" | "gemini" | "ai_overviews" | "claude"
      aiv_intent:
        | "informational"
        | "commercial"
        | "transactional"
        | "navigational"
      aiv_model:
        | "chatgpt"
        | "gemini"
        | "ai_overview"
        | "ai_mode"
        | "claude"
        | "perplexity"
      alert_severity: "needs_look" | "action_needed"
      app_role: "admin" | "manager" | "va" | "writer" | "viewer"
      backlink_post_status: "planned" | "doing" | "live" | "gone" | "skipped"
      backlink_post_type:
        | "blog_submission"
        | "blog_sharing"
        | "image_sharing"
        | "profile_creation"
        | "qa_submission"
        | "community_post"
        | "video_sharing"
        | "document_sharing"
        | "guest_article"
        | "other"
      backlink_reject_reason:
        | "not_relevant"
        | "competitor"
        | "paid_only"
        | "not_accepting"
        | "duplicate"
        | "spam"
        | "broken"
        | "other"
      backlink_run_status: "queued" | "running" | "done" | "failed"
      candidate_status: "new" | "tracked" | "dismissed"
      catalog_category:
        | "maps_core"
        | "citation"
        | "local_country"
        | "home_services"
        | "professional"
        | "b2b_reviews"
        | "software"
        | "company_profile"
        | "social_profile"
        | "publishing"
        | "journalist_requests"
        | "press_release"
        | "podcast"
        | "local_play"
        | "community"
        | "ecommerce"
        | "marketplace_paid"
      catalog_kind: "site" | "play"
      catalog_pricing:
        | "free"
        | "freemium"
        | "trial"
        | "paid"
        | "lead_fees"
        | "membership"
        | "selection"
        | "retired"
      check_scope: "full" | "partial"
      check_status: "running" | "done" | "failed"
      client_health: "on_track" | "needs_look" | "action_needed"
      client_stage: "onboarding" | "active" | "paused" | "churned"
      connect_attempt_status:
        | "pending"
        | "connected"
        | "failed"
        | "expired"
        | "cancelled"
      connect_method: "oauth" | "invite"
      connect_source: "team" | "onboarding"
      content_approval: "none" | "pending" | "approved" | "changes_requested"
      content_idea_kind: "article" | "gbp_post" | "social_post"
      content_media_kind: "image" | "video" | "document"
      content_site_kind: "wordpress" | "git" | "wp_connector"
      content_status:
        | "draft"
        | "scheduled"
        | "publishing"
        | "published"
        | "partial"
        | "failed"
        | "cancelled"
      content_target_status:
        | "pending"
        | "publishing"
        | "published"
        | "failed"
        | "cancelled"
        | "deleted"
      deliverable_kind:
        | "backlinks"
        | "articles"
        | "gbp_posts"
        | "review_requests"
        | "ai_fixes"
      dfs_api:
        | "serp_google"
        | "serp_maps"
        | "serp_bing"
        | "labs"
        | "google_ads"
        | "appendix"
        | "backlinks"
        | "ai_optimization"
      directory_status: "active" | "blocked"
      directory_type:
        | "business_directory"
        | "industry_directory"
        | "maps"
        | "chamber"
        | "association"
        | "review_site"
        | "news_blog"
        | "guest_post"
        | "social"
        | "government"
        | "aggregator"
        | "other"
        | "marketplace"
        | "podcast"
        | "community"
        | "sponsorship"
        | "resource_page"
      discovery_query_status: "queued" | "done" | "cached" | "failed"
      footprint_scope: "geo" | "service" | "industry" | "topic" | "buyer"
      git_auth_method: "github_app" | "token"
      git_connection_status: "connected" | "needs_attention" | "removed"
      git_deploy_state: "none" | "waiting" | "building" | "live" | "failed"
      google_access_status:
        | "todo"
        | "added"
        | "no_access"
        | "not_using"
        | "help"
      keyword_role:
        | "home"
        | "service"
        | "city"
        | "contact"
        | "faq"
        | "article"
        | "mixed"
        | "off_topic"
      keyword_source: "manual" | "research" | "onboarding" | "ranked"
      link_found_state:
        | "followed"
        | "nofollow"
        | "ugc"
        | "sponsored"
        | "text_only"
        | "not_found"
        | "unknown"
      link_kind: "follow" | "nofollow" | "mixed" | "varies" | "none" | "unknown"
      link_page_state:
        | "open"
        | "gone"
        | "blocked"
        | "login_wall"
        | "needs_js"
        | "error"
      login_source: "onboarding" | "team"
      member_status: "active" | "invited" | "disabled"
      notification_kind:
        | "task_assigned"
        | "task_mentioned"
        | "task_commented"
        | "request_answered"
        | "connection_lost"
        | "onboarding_opened"
        | "onboarding_submitted"
        | "research_finished"
        | "dfs_low_balance"
        | "backlinks_found"
        | "backlinks_failed"
        | "backlink_follow_up"
        | "ai_visibility_ready"
        | "ai_visibility_failed"
        | "content_failed"
        | "content_published"
        | "rank_scan_finished"
        | "site_connection_problem"
        | "review_low"
        | "review_feedback"
        | "report_ready"
        | "report_failed"
        | "client_deleting"
        | "client_delete_failed"
        | "content_approved"
        | "content_changes"
        | "content_overdue"
        | "content_comment"
        | "cost_spike"
        | "cost_x_spend"
        | "cost_over_budget"
        | "keyword_dropped"
        | "site_unreadable"
        | "content_removed"
        | "content_removal_check"
        | "content_stuck"
        | "weekly_links_due"
        | "weekly_report_ready"
        | "backlink_gone"
        | "weekly_report_failed"
      onboarding_link_status: "active" | "revoked" | "expired"
      onboarding_status:
        | "not_started"
        | "in_progress"
        | "submitted"
        | "reviewed"
      onboarding_step_status: "todo" | "in_progress" | "done" | "skipped"
      opportunity_status:
        | "pending_review"
        | "approved"
        | "rejected"
        | "filtered"
        | "reserve"
      package_kind: "seo" | "geo" | "seo_geo" | "custom"
      post_site_status:
        | "suggested"
        | "more"
        | "active"
        | "paused"
        | "rejected"
        | "hidden"
      rank_engine: "google" | "bing" | "google_maps"
      rank_run_status: "queued" | "running" | "done" | "partial" | "failed"
      rank_run_trigger: "schedule" | "manual" | "new_keywords"
      rank_scan_source: "dataforseo" | "search_console" | "google_business"
      rank_scan_status: "queued" | "running" | "done" | "partial" | "failed"
      rank_scan_trigger: "manual" | "monthly" | "connected"
      rank_verdict: "keep" | "quick_win" | "brand" | "watch" | "skip"
      report_status:
        | "generating"
        | "draft"
        | "approved"
        | "sending"
        | "sent"
        | "failed"
      request_decision: "approved" | "changes_requested"
      request_kind: "question" | "code" | "files" | "approval" | "action"
      request_status: "open" | "answered" | "done" | "cancelled"
      research_status: "queued" | "running" | "done" | "failed"
      research_trigger: "manual" | "setup" | "monthly"
      review_request_status: "queued" | "sent" | "failed" | "cancelled"
      serp_task_status: "posted" | "done" | "failed" | "expired"
      site_page_type:
        | "home"
        | "service"
        | "city"
        | "about"
        | "contact"
        | "faq"
        | "pricing"
        | "article"
        | "legal"
        | "other"
      social_account_status: "connected" | "needs_reconnect" | "removed"
      social_platform:
        | "googlebusiness"
        | "facebook"
        | "instagram"
        | "linkedin"
        | "youtube"
        | "twitter"
        | "tiktok"
        | "pinterest"
        | "threads"
        | "wordpress"
        | "googlesearchconsole"
      strength_check_status: "running" | "done" | "failed"
      submission_block:
        | "verification"
        | "needs_client_info"
        | "needs_payment"
        | "site_rejected"
        | "site_broken"
        | "duplicate_found"
        | "other"
      submission_status:
        | "todo"
        | "doing"
        | "submitted"
        | "live"
        | "blocked"
        | "skipped"
      task_priority: "low" | "normal" | "high"
      task_repeat: "none" | "weekdays" | "weekly" | "monthly"
      task_status: "todo" | "in_progress" | "waiting_on_client" | "done"
      task_type:
        | "backlinks"
        | "google_profile"
        | "content"
        | "reviews"
        | "connections"
        | "reports"
        | "client_follow_up"
        | "other"
      website_access_status:
        | "todo"
        | "invited_us"
        | "login_in_vault"
        | "later"
        | "connected"
      website_manager: "self" | "developer" | "agency" | "unknown"
      website_platform:
        | "wordpress"
        | "webflow"
        | "shopify"
        | "wix"
        | "squarespace"
        | "godaddy"
        | "other"
        | "none"
        | "unknown"
        | "git_cms"
      work_source:
        | "task"
        | "manual"
        | "backlink"
        | "article"
        | "gbp_post"
        | "review_request"
        | "ai_fix"
        | "backlink_post"
      wp_connection_status: "connected" | "needs_attention" | "removed"
      wp_seo_plugin:
        | "yoast"
        | "rankmath"
        | "aioseo"
        | "seopress"
        | "tsf"
        | "none"
        | "other"
      wp_transport: "rest" | "rest_route" | "ajax"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      ai_tool: ["chatgpt", "perplexity", "gemini", "ai_overviews", "claude"],
      aiv_intent: [
        "informational",
        "commercial",
        "transactional",
        "navigational",
      ],
      aiv_model: [
        "chatgpt",
        "gemini",
        "ai_overview",
        "ai_mode",
        "claude",
        "perplexity",
      ],
      alert_severity: ["needs_look", "action_needed"],
      app_role: ["admin", "manager", "va", "writer", "viewer"],
      backlink_post_status: ["planned", "doing", "live", "gone", "skipped"],
      backlink_post_type: [
        "blog_submission",
        "blog_sharing",
        "image_sharing",
        "profile_creation",
        "qa_submission",
        "community_post",
        "video_sharing",
        "document_sharing",
        "guest_article",
        "other",
      ],
      backlink_reject_reason: [
        "not_relevant",
        "competitor",
        "paid_only",
        "not_accepting",
        "duplicate",
        "spam",
        "broken",
        "other",
      ],
      backlink_run_status: ["queued", "running", "done", "failed"],
      candidate_status: ["new", "tracked", "dismissed"],
      catalog_category: [
        "maps_core",
        "citation",
        "local_country",
        "home_services",
        "professional",
        "b2b_reviews",
        "software",
        "company_profile",
        "social_profile",
        "publishing",
        "journalist_requests",
        "press_release",
        "podcast",
        "local_play",
        "community",
        "ecommerce",
        "marketplace_paid",
      ],
      catalog_kind: ["site", "play"],
      catalog_pricing: [
        "free",
        "freemium",
        "trial",
        "paid",
        "lead_fees",
        "membership",
        "selection",
        "retired",
      ],
      check_scope: ["full", "partial"],
      check_status: ["running", "done", "failed"],
      client_health: ["on_track", "needs_look", "action_needed"],
      client_stage: ["onboarding", "active", "paused", "churned"],
      connect_attempt_status: [
        "pending",
        "connected",
        "failed",
        "expired",
        "cancelled",
      ],
      connect_method: ["oauth", "invite"],
      connect_source: ["team", "onboarding"],
      content_approval: ["none", "pending", "approved", "changes_requested"],
      content_idea_kind: ["article", "gbp_post", "social_post"],
      content_media_kind: ["image", "video", "document"],
      content_site_kind: ["wordpress", "git", "wp_connector"],
      content_status: [
        "draft",
        "scheduled",
        "publishing",
        "published",
        "partial",
        "failed",
        "cancelled",
      ],
      content_target_status: [
        "pending",
        "publishing",
        "published",
        "failed",
        "cancelled",
        "deleted",
      ],
      deliverable_kind: [
        "backlinks",
        "articles",
        "gbp_posts",
        "review_requests",
        "ai_fixes",
      ],
      dfs_api: [
        "serp_google",
        "serp_maps",
        "serp_bing",
        "labs",
        "google_ads",
        "appendix",
        "backlinks",
        "ai_optimization",
      ],
      directory_status: ["active", "blocked"],
      directory_type: [
        "business_directory",
        "industry_directory",
        "maps",
        "chamber",
        "association",
        "review_site",
        "news_blog",
        "guest_post",
        "social",
        "government",
        "aggregator",
        "other",
        "marketplace",
        "podcast",
        "community",
        "sponsorship",
        "resource_page",
      ],
      discovery_query_status: ["queued", "done", "cached", "failed"],
      footprint_scope: ["geo", "service", "industry", "topic", "buyer"],
      git_auth_method: ["github_app", "token"],
      git_connection_status: ["connected", "needs_attention", "removed"],
      git_deploy_state: ["none", "waiting", "building", "live", "failed"],
      google_access_status: ["todo", "added", "no_access", "not_using", "help"],
      keyword_role: [
        "home",
        "service",
        "city",
        "contact",
        "faq",
        "article",
        "mixed",
        "off_topic",
      ],
      keyword_source: ["manual", "research", "onboarding", "ranked"],
      link_found_state: [
        "followed",
        "nofollow",
        "ugc",
        "sponsored",
        "text_only",
        "not_found",
        "unknown",
      ],
      link_kind: ["follow", "nofollow", "mixed", "varies", "none", "unknown"],
      link_page_state: [
        "open",
        "gone",
        "blocked",
        "login_wall",
        "needs_js",
        "error",
      ],
      login_source: ["onboarding", "team"],
      member_status: ["active", "invited", "disabled"],
      notification_kind: [
        "task_assigned",
        "task_mentioned",
        "task_commented",
        "request_answered",
        "connection_lost",
        "onboarding_opened",
        "onboarding_submitted",
        "research_finished",
        "dfs_low_balance",
        "backlinks_found",
        "backlinks_failed",
        "backlink_follow_up",
        "ai_visibility_ready",
        "ai_visibility_failed",
        "content_failed",
        "content_published",
        "rank_scan_finished",
        "site_connection_problem",
        "review_low",
        "review_feedback",
        "report_ready",
        "report_failed",
        "client_deleting",
        "client_delete_failed",
        "content_approved",
        "content_changes",
        "content_overdue",
        "content_comment",
        "cost_spike",
        "cost_x_spend",
        "cost_over_budget",
        "keyword_dropped",
        "site_unreadable",
        "content_removed",
        "content_removal_check",
        "content_stuck",
        "weekly_links_due",
        "weekly_report_ready",
        "backlink_gone",
        "weekly_report_failed",
      ],
      onboarding_link_status: ["active", "revoked", "expired"],
      onboarding_status: [
        "not_started",
        "in_progress",
        "submitted",
        "reviewed",
      ],
      onboarding_step_status: ["todo", "in_progress", "done", "skipped"],
      opportunity_status: [
        "pending_review",
        "approved",
        "rejected",
        "filtered",
        "reserve",
      ],
      package_kind: ["seo", "geo", "seo_geo", "custom"],
      post_site_status: [
        "suggested",
        "more",
        "active",
        "paused",
        "rejected",
        "hidden",
      ],
      rank_engine: ["google", "bing", "google_maps"],
      rank_run_status: ["queued", "running", "done", "partial", "failed"],
      rank_run_trigger: ["schedule", "manual", "new_keywords"],
      rank_scan_source: ["dataforseo", "search_console", "google_business"],
      rank_scan_status: ["queued", "running", "done", "partial", "failed"],
      rank_scan_trigger: ["manual", "monthly", "connected"],
      rank_verdict: ["keep", "quick_win", "brand", "watch", "skip"],
      report_status: [
        "generating",
        "draft",
        "approved",
        "sending",
        "sent",
        "failed",
      ],
      request_decision: ["approved", "changes_requested"],
      request_kind: ["question", "code", "files", "approval", "action"],
      request_status: ["open", "answered", "done", "cancelled"],
      research_status: ["queued", "running", "done", "failed"],
      research_trigger: ["manual", "setup", "monthly"],
      review_request_status: ["queued", "sent", "failed", "cancelled"],
      serp_task_status: ["posted", "done", "failed", "expired"],
      site_page_type: [
        "home",
        "service",
        "city",
        "about",
        "contact",
        "faq",
        "pricing",
        "article",
        "legal",
        "other",
      ],
      social_account_status: ["connected", "needs_reconnect", "removed"],
      social_platform: [
        "googlebusiness",
        "facebook",
        "instagram",
        "linkedin",
        "youtube",
        "twitter",
        "tiktok",
        "pinterest",
        "threads",
        "wordpress",
        "googlesearchconsole",
      ],
      strength_check_status: ["running", "done", "failed"],
      submission_block: [
        "verification",
        "needs_client_info",
        "needs_payment",
        "site_rejected",
        "site_broken",
        "duplicate_found",
        "other",
      ],
      submission_status: [
        "todo",
        "doing",
        "submitted",
        "live",
        "blocked",
        "skipped",
      ],
      task_priority: ["low", "normal", "high"],
      task_repeat: ["none", "weekdays", "weekly", "monthly"],
      task_status: ["todo", "in_progress", "waiting_on_client", "done"],
      task_type: [
        "backlinks",
        "google_profile",
        "content",
        "reviews",
        "connections",
        "reports",
        "client_follow_up",
        "other",
      ],
      website_access_status: [
        "todo",
        "invited_us",
        "login_in_vault",
        "later",
        "connected",
      ],
      website_manager: ["self", "developer", "agency", "unknown"],
      website_platform: [
        "wordpress",
        "webflow",
        "shopify",
        "wix",
        "squarespace",
        "godaddy",
        "other",
        "none",
        "unknown",
        "git_cms",
      ],
      work_source: [
        "task",
        "manual",
        "backlink",
        "article",
        "gbp_post",
        "review_request",
        "ai_fix",
        "backlink_post",
      ],
      wp_connection_status: ["connected", "needs_attention", "removed"],
      wp_seo_plugin: [
        "yoast",
        "rankmath",
        "aioseo",
        "seopress",
        "tsf",
        "none",
        "other",
      ],
      wp_transport: ["rest", "rest_route", "ajax"],
    },
  },
} as const
