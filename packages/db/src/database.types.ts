export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ad_campaign_countries: {
        Row: {
          campaign_name: string
          country: string
          set_at: string
          set_by: string
        }
        Insert: {
          campaign_name: string
          country: string
          set_at?: string
          set_by: string
        }
        Update: {
          campaign_name?: string
          country?: string
          set_at?: string
          set_by?: string
        }
        Relationships: []
      }
      ad_campaign_defs: {
        Row: {
          active: boolean
          created_at: string | null
          google_campaign_id: string | null
          id: string
          key: string
          name: string
          platform: string
          sort_order: number
        }
        Insert: {
          active?: boolean
          created_at?: string | null
          google_campaign_id?: string | null
          id?: string
          key: string
          name: string
          platform: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string | null
          google_campaign_id?: string | null
          id?: string
          key?: string
          name?: string
          platform?: string
          sort_order?: number
        }
        Relationships: []
      }
      ad_campaigns: {
        Row: {
          avg_cpc: number
          campaign_name: string
          clicks: number
          created_at: string | null
          date: string
          id: string
          impressions: number
          platform: string
          spend: number
          spend_cents: number | null
        }
        Insert: {
          avg_cpc?: number
          campaign_name: string
          clicks?: number
          created_at?: string | null
          date: string
          id?: string
          impressions?: number
          platform?: string
          spend?: number
          spend_cents?: number | null
        }
        Update: {
          avg_cpc?: number
          campaign_name?: string
          clicks?: number
          created_at?: string | null
          date?: string
          id?: string
          impressions?: number
          platform?: string
          spend?: number
          spend_cents?: number | null
        }
        Relationships: []
      }
      agent_knowledge: {
        Row: {
          active: boolean
          body: string
          country: string | null
          created_at: string
          guide_id: string | null
          id: string
          kind: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          body: string
          country?: string | null
          created_at?: string
          guide_id?: string | null
          id?: string
          kind: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          body?: string
          country?: string | null
          created_at?: string
          guide_id?: string | null
          id?: string
          kind?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_knowledge_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      archive_chunks: {
        Row: {
          body: string
          content_hash: string
          conversation_id: string
          created_at: string
          document_id: string | null
          embedding: string
          first_at: string | null
          id: string
          last_at: string | null
          message_ids: string[]
          model: string
        }
        Insert: {
          body: string
          content_hash: string
          conversation_id: string
          created_at?: string
          document_id?: string | null
          embedding: string
          first_at?: string | null
          id?: string
          last_at?: string | null
          message_ids?: string[]
          model: string
        }
        Update: {
          body?: string
          content_hash?: string
          conversation_id?: string
          created_at?: string
          document_id?: string | null
          embedding?: string
          first_at?: string | null
          id?: string
          last_at?: string | null
          message_ids?: string[]
          model?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_chunks_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "archive_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "archive_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      archive_conversations: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          channel: string
          created_at: string
          first_at: string | null
          guide_id: string | null
          id: string
          inquiry_id: string | null
          is_group: boolean
          last_at: string | null
          match_key: string
          matched_by: string | null
          message_count: number
          participants: string[]
          person_kind: string
          title: string
        }
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          channel: string
          created_at?: string
          first_at?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id?: string | null
          is_group?: boolean
          last_at?: string | null
          match_key: string
          matched_by?: string | null
          message_count?: number
          participants?: string[]
          person_kind?: string
          title: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          channel?: string
          created_at?: string
          first_at?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id?: string | null
          is_group?: boolean
          last_at?: string | null
          match_key?: string
          matched_by?: string | null
          message_count?: number
          participants?: string[]
          person_kind?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_conversations_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_conversations_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_conversations_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      archive_documents: {
        Row: {
          body: string
          content_hash: string
          conversation_id: string
          created_at: string
          id: string
          import_id: string | null
        }
        Insert: {
          body: string
          content_hash: string
          conversation_id: string
          created_at?: string
          id?: string
          import_id?: string | null
        }
        Update: {
          body?: string
          content_hash?: string
          conversation_id?: string
          created_at?: string
          id?: string
          import_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "archive_documents_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "archive_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_documents_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      archive_import_conversations: {
        Row: {
          conversation_id: string
          import_id: string
          messages: number
          new_messages: number
        }
        Insert: {
          conversation_id: string
          import_id: string
          messages?: number
          new_messages?: number
        }
        Update: {
          conversation_id?: string
          import_id?: string
          messages?: number
          new_messages?: number
        }
        Relationships: [
          {
            foreignKeyName: "archive_import_conversations_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "archive_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_conversations_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      archive_imports: {
        Row: {
          channel: string | null
          conversations: number
          created_at: string
          failures: string[]
          file_name: string
          finished_at: string | null
          id: string
          imported_by: string | null
          messages: number
          new_messages: number
          status: string
          storage_path: string | null
        }
        Insert: {
          channel?: string | null
          conversations?: number
          created_at?: string
          failures?: string[]
          file_name: string
          finished_at?: string | null
          id?: string
          imported_by?: string | null
          messages?: number
          new_messages?: number
          status?: string
          storage_path?: string | null
        }
        Update: {
          channel?: string | null
          conversations?: number
          created_at?: string
          failures?: string[]
          file_name?: string
          finished_at?: string | null
          id?: string
          imported_by?: string | null
          messages?: number
          new_messages?: number
          status?: string
          storage_path?: string | null
        }
        Relationships: []
      }
      archive_index_state: {
        Row: {
          conversation_id: string
          documents: number
          indexed_at: string
          messages: number
          model: string
        }
        Insert: {
          conversation_id: string
          documents: number
          indexed_at?: string
          messages: number
          model: string
        }
        Update: {
          conversation_id?: string
          documents?: number
          indexed_at?: string
          messages?: number
          model?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_index_state_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "archive_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      archive_index_status: {
        Row: {
          failed_at: string | null
          last_error: string | null
          model: string
          succeeded_at: string | null
        }
        Insert: {
          failed_at?: string | null
          last_error?: string | null
          model: string
          succeeded_at?: string | null
        }
        Update: {
          failed_at?: string | null
          last_error?: string | null
          model?: string
          succeeded_at?: string | null
        }
        Relationships: []
      }
      archive_messages: {
        Row: {
          author: string
          body: string
          conversation_id: string
          created_at: string
          dedup_key: string
          direction: string | null
          external_id: string | null
          id: string
          import_id: string | null
          media: Json
          occurred_at: string
          position: number
          subject: string | null
        }
        Insert: {
          author: string
          body: string
          conversation_id: string
          created_at?: string
          dedup_key: string
          direction?: string | null
          external_id?: string | null
          id?: string
          import_id?: string | null
          media?: Json
          occurred_at: string
          position?: number
          subject?: string | null
        }
        Update: {
          author?: string
          body?: string
          conversation_id?: string
          created_at?: string
          dedup_key?: string
          direction?: string | null
          external_id?: string | null
          id?: string
          import_id?: string | null
          media?: Json
          occurred_at?: string
          position?: number
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "archive_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "archive_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_messages_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          changed_at: string | null
          changed_by: string | null
          id: string
          new_data: Json | null
          old_data: Json | null
          operation: string
          record_id: string | null
          table_name: string
        }
        Insert: {
          changed_at?: string | null
          changed_by?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          operation: string
          record_id?: string | null
          table_name: string
        }
        Update: {
          changed_at?: string | null
          changed_by?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          operation?: string
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          body_md: string
          category: string
          country: string | null
          created_at: string
          description: string | null
          guide_id: string | null
          id: string
          image_alt: string | null
          image_url: string | null
          published_at: string | null
          seo_title: string | null
          slug: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          body_md?: string
          category?: string
          country?: string | null
          created_at?: string
          description?: string | null
          guide_id?: string | null
          id?: string
          image_alt?: string | null
          image_url?: string | null
          published_at?: string | null
          seo_title?: string | null
          slug: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          body_md?: string
          category?: string
          country?: string | null
          created_at?: string
          description?: string | null
          guide_id?: string | null
          id?: string
          image_alt?: string | null
          image_url?: string | null
          published_at?: string | null
          seo_title?: string | null
          slug?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      client_offer_fields: {
        Row: {
          field: string
          file_id: string
          options: Json
          picked: number | null
          rev: number
          ticked_at: string | null
          ticked_by: string | null
          typed_at: string | null
          typed_by: string | null
          value: string | null
        }
        Insert: {
          field: string
          file_id: string
          options?: Json
          picked?: number | null
          rev?: number
          ticked_at?: string | null
          ticked_by?: string | null
          typed_at?: string | null
          typed_by?: string | null
          value?: string | null
        }
        Update: {
          field?: string
          file_id?: string
          options?: Json
          picked?: number | null
          rev?: number
          ticked_at?: string | null
          ticked_by?: string | null
          typed_at?: string | null
          typed_by?: string | null
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_offer_fields_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "client_offer_files"
            referencedColumns: ["id"]
          },
        ]
      }
      client_offer_files: {
        Row: {
          created_at: string
          id: string
          inquiry_id: string
          mime_type: string
          name: string
          path: string
          replaces_file_id: string | null
          retired_at: string | null
          retired_by: string | null
          size_bytes: number
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          id?: string
          inquiry_id: string
          mime_type: string
          name: string
          path: string
          replaces_file_id?: string | null
          retired_at?: string | null
          retired_by?: string | null
          size_bytes: number
          uploaded_by: string
        }
        Update: {
          created_at?: string
          id?: string
          inquiry_id?: string
          mime_type?: string
          name?: string
          path?: string
          replaces_file_id?: string | null
          retired_at?: string | null
          retired_by?: string | null
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_offer_files_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_offer_files_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
          {
            foreignKeyName: "client_offer_files_replaces_file_id_fkey"
            columns: ["replaces_file_id"]
            isOneToOne: false
            referencedRelation: "client_offer_files"
            referencedColumns: ["id"]
          },
        ]
      }
      client_offer_publications: {
        Row: {
          ended_at: string | null
          ended_by: string | null
          fields: Json
          file_id: string
          id: string
          inquiry_id: string
          published_at: string
          published_by: string
        }
        Insert: {
          ended_at?: string | null
          ended_by?: string | null
          fields: Json
          file_id: string
          id?: string
          inquiry_id: string
          published_at?: string
          published_by: string
        }
        Update: {
          ended_at?: string | null
          ended_by?: string | null
          fields?: Json
          file_id?: string
          id?: string
          inquiry_id?: string
          published_at?: string
          published_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_offer_publications_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "client_offer_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_offer_publications_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_offer_publications_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      client_offer_readings: {
        Row: {
          attempt: string
          file_id: string
          finished_at: string | null
          input_tokens: number | null
          model: string | null
          output_tokens: number | null
          rev: number
          started_at: string
          started_by: string
          state: string
        }
        Insert: {
          attempt: string
          file_id: string
          finished_at?: string | null
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          rev?: number
          started_at?: string
          started_by: string
          state: string
        }
        Update: {
          attempt?: string
          file_id?: string
          finished_at?: string | null
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          rev?: number
          started_at?: string
          started_by?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_offer_readings_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: true
            referencedRelation: "client_offer_files"
            referencedColumns: ["id"]
          },
        ]
      }
      countries: {
        Row: {
          created_at: string
          id: string
          intro: string | null
          iso_code: string | null
          name: string
          seo_description: string | null
          seo_title: string | null
          slug: string
          sort_order: number
          status: Database["public"]["Enums"]["publish_state"]
          tagline: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          intro?: string | null
          iso_code?: string | null
          name: string
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          tagline?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          intro?: string | null
          iso_code?: string | null
          name?: string
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          tagline?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      daily_rates: {
        Row: {
          created_at: string
          currency: string
          day: string
          per_eur: number
          published_on: string
        }
        Insert: {
          created_at?: string
          currency: string
          day: string
          per_eur: number
          published_on: string
        }
        Update: {
          created_at?: string
          currency?: string
          day?: string
          per_eur?: number
          published_on?: string
        }
        Relationships: []
      }
      deposit_refunds: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          inquiry_id: string
          marked_by: string | null
          refunded_on: string
          stripe_refund_id: string | null
          taken_back_at: string | null
          taken_back_by: string | null
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency: string
          id?: string
          inquiry_id: string
          marked_by?: string | null
          refunded_on: string
          stripe_refund_id?: string | null
          taken_back_at?: string | null
          taken_back_by?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          inquiry_id?: string
          marked_by?: string | null
          refunded_on?: string
          stripe_refund_id?: string | null
          taken_back_at?: string | null
          taken_back_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deposit_refunds_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposit_refunds_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      destination_hubs: {
        Row: {
          contact_email: string | null
          contact_name: string | null
          contact_whatsapp: string | null
          created_at: string
          faq: Json
          h1: string
          hero_image_url: string | null
          hero_quote_author: string | null
          hero_quote_country: string | null
          hero_quote_text: string | null
          id: string
          intro: string
          meta_description: string
          meta_title: string
          peak_months: number[]
          proof_note: string | null
          season_months: number[]
          season_note: string | null
          slug: string
          species: string[]
          updated_at: string
        }
        Insert: {
          contact_email?: string | null
          contact_name?: string | null
          contact_whatsapp?: string | null
          created_at?: string
          faq?: Json
          h1: string
          hero_image_url?: string | null
          hero_quote_author?: string | null
          hero_quote_country?: string | null
          hero_quote_text?: string | null
          id?: string
          intro: string
          meta_description: string
          meta_title: string
          peak_months?: number[]
          proof_note?: string | null
          season_months?: number[]
          season_note?: string | null
          slug: string
          species?: string[]
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_name?: string | null
          contact_whatsapp?: string | null
          created_at?: string
          faq?: Json
          h1?: string
          hero_image_url?: string | null
          hero_quote_author?: string | null
          hero_quote_country?: string | null
          hero_quote_text?: string | null
          id?: string
          intro?: string
          meta_description?: string
          meta_title?: string
          peak_months?: number[]
          proof_note?: string | null
          season_months?: number[]
          season_note?: string | null
          slug?: string
          species?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body: string
          cta_label: string | null
          eyebrow: string
          heading: string
          key: string
          preheader: string
          signature: string
          steps: Json | null
          subject: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body: string
          cta_label?: string | null
          eyebrow?: string
          heading: string
          key: string
          preheader?: string
          signature?: string
          steps?: Json | null
          subject: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          cta_label?: string | null
          eyebrow?: string
          heading?: string
          key?: string
          preheader?: string
          signature?: string
          steps?: Json | null
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      expedition_guides: {
        Row: {
          availability_confidence: string
          created_at: string
          excludes: string[]
          expedition_id: string
          gear_policy: string | null
          guide_id: string
          includes: string[]
          internal_notes: string | null
          is_lead: boolean
          last_confirmed_at: string | null
          licence_policy: string | null
          max_rods: number | null
          pickup_from: string | null
          rate_cents: number | null
          rate_unit: string | null
          updated_at: string
        }
        Insert: {
          availability_confidence?: string
          created_at?: string
          excludes?: string[]
          expedition_id: string
          gear_policy?: string | null
          guide_id: string
          includes?: string[]
          internal_notes?: string | null
          is_lead?: boolean
          last_confirmed_at?: string | null
          licence_policy?: string | null
          max_rods?: number | null
          pickup_from?: string | null
          rate_cents?: number | null
          rate_unit?: string | null
          updated_at?: string
        }
        Update: {
          availability_confidence?: string
          created_at?: string
          excludes?: string[]
          expedition_id?: string
          gear_policy?: string | null
          guide_id?: string
          includes?: string[]
          internal_notes?: string | null
          is_lead?: boolean
          last_confirmed_at?: string | null
          licence_policy?: string | null
          max_rods?: number | null
          pickup_from?: string | null
          rate_cents?: number | null
          rate_unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expedition_guides_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expedition_guides_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      expedition_options: {
        Row: {
          content_blocks: Json
          created_at: string
          currency: string
          description: string | null
          excludes: string[]
          expedition_id: string
          id: string
          includes: string[]
          label: string
          legacy_option_id: string | null
          peak_months: number[]
          price_from_cents: number | null
          price_type: string | null
          season_months: number[]
          sort_order: number
          target_species: string[]
          updated_at: string
        }
        Insert: {
          content_blocks?: Json
          created_at?: string
          currency?: string
          description?: string | null
          excludes?: string[]
          expedition_id: string
          id?: string
          includes?: string[]
          label: string
          legacy_option_id?: string | null
          peak_months?: number[]
          price_from_cents?: number | null
          price_type?: string | null
          season_months?: number[]
          sort_order?: number
          target_species?: string[]
          updated_at?: string
        }
        Update: {
          content_blocks?: Json
          created_at?: string
          currency?: string
          description?: string | null
          excludes?: string[]
          expedition_id?: string
          id?: string
          includes?: string[]
          label?: string
          legacy_option_id?: string | null
          peak_months?: number[]
          price_from_cents?: number | null
          price_type?: string | null
          season_months?: number[]
          sort_order?: number
          target_species?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expedition_options_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
        ]
      }
      expedition_waters: {
        Row: {
          confirmed_at: string | null
          confirmed_by_guide_id: string | null
          created_at: string
          expedition_id: string
          internal_notes: string | null
          is_primary: boolean
          is_public: boolean
          months: number[]
          source: string
          updated_at: string
          water_id: string
        }
        Insert: {
          confirmed_at?: string | null
          confirmed_by_guide_id?: string | null
          created_at?: string
          expedition_id: string
          internal_notes?: string | null
          is_primary?: boolean
          is_public?: boolean
          months?: number[]
          source?: string
          updated_at?: string
          water_id: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by_guide_id?: string | null
          created_at?: string
          expedition_id?: string
          internal_notes?: string | null
          is_primary?: boolean
          is_public?: boolean
          months?: number[]
          source?: string
          updated_at?: string
          water_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expedition_waters_confirmed_by_guide_id_fkey"
            columns: ["confirmed_by_guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expedition_waters_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expedition_waters_water_id_fkey"
            columns: ["water_id"]
            isOneToOne: false
            referencedRelation: "expedition_waters_public"
            referencedColumns: ["water_id"]
          },
          {
            foreignKeyName: "expedition_waters_water_id_fkey"
            columns: ["water_id"]
            isOneToOne: false
            referencedRelation: "waters"
            referencedColumns: ["id"]
          },
        ]
      }
      expeditions: {
        Row: {
          collection_type: string
          content_blocks: Json
          country_id: string
          created_at: string
          currency: string
          difficulty: string | null
          display_coords: string | null
          environment: string[]
          featured: boolean
          gallery_image_urls: string[]
          hero_image_url: string | null
          id: string
          intro: string | null
          legacy_content: Json
          legacy_page_id: string | null
          legacy_trip_id: string | null
          non_angler_friendly: boolean
          og_image_url: string | null
          peak_months: number[]
          physical_effort: string | null
          price_basis: string | null
          price_confirmed_at: string | null
          price_from_cents: number | null
          price_type: string | null
          region_id: string | null
          season_months: number[]
          seo_description: string | null
          seo_title: string | null
          slug: string
          sort_order: number
          status: Database["public"]["Enums"]["publish_state"]
          subtitle: string | null
          target_species: string[]
          technique: string[]
          title: string
          updated_at: string
          video_urls: string[]
        }
        Insert: {
          collection_type?: string
          content_blocks?: Json
          country_id: string
          created_at?: string
          currency?: string
          difficulty?: string | null
          display_coords?: string | null
          environment?: string[]
          featured?: boolean
          gallery_image_urls?: string[]
          hero_image_url?: string | null
          id?: string
          intro?: string | null
          legacy_content?: Json
          legacy_page_id?: string | null
          legacy_trip_id?: string | null
          non_angler_friendly?: boolean
          og_image_url?: string | null
          peak_months?: number[]
          physical_effort?: string | null
          price_basis?: string | null
          price_confirmed_at?: string | null
          price_from_cents?: number | null
          price_type?: string | null
          region_id?: string | null
          season_months?: number[]
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          subtitle?: string | null
          target_species?: string[]
          technique?: string[]
          title: string
          updated_at?: string
          video_urls?: string[]
        }
        Update: {
          collection_type?: string
          content_blocks?: Json
          country_id?: string
          created_at?: string
          currency?: string
          difficulty?: string | null
          display_coords?: string | null
          environment?: string[]
          featured?: boolean
          gallery_image_urls?: string[]
          hero_image_url?: string | null
          id?: string
          intro?: string | null
          legacy_content?: Json
          legacy_page_id?: string | null
          legacy_trip_id?: string | null
          non_angler_friendly?: boolean
          og_image_url?: string | null
          peak_months?: number[]
          physical_effort?: string | null
          price_basis?: string | null
          price_confirmed_at?: string | null
          price_from_cents?: number | null
          price_type?: string | null
          region_id?: string | null
          season_months?: number[]
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          subtitle?: string | null
          target_species?: string[]
          technique?: string[]
          title?: string
          updated_at?: string
          video_urls?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "expeditions_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expeditions_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_guides: {
        Row: {
          created_at: string
          experience_id: string
          guide_id: string
          guide_price_override_cents: number | null
          role: string
          show_on_page: boolean
          sort_order: number
          status: string
        }
        Insert: {
          created_at?: string
          experience_id: string
          guide_id: string
          guide_price_override_cents?: number | null
          role?: string
          show_on_page?: boolean
          sort_order?: number
          status?: string
        }
        Update: {
          created_at?: string
          experience_id?: string
          guide_id?: string
          guide_price_override_cents?: number | null
          role?: string
          show_on_page?: boolean
          sort_order?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_guides_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_guides_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_page_options: {
        Row: {
          boat_description: string | null
          boat_image_url: string | null
          boats: Json | null
          catches_text: string | null
          content_blocks: Json
          created_at: string
          currency: string | null
          description: string | null
          duration_days_max: number | null
          duration_days_min: number | null
          excludes: string[]
          experience_page_id: string
          id: string
          includes: string[]
          kind: string
          label: string
          location_lat: number | null
          location_lng: number | null
          meeting_point_description: string | null
          meeting_point_name: string | null
          peak_months: number[] | null
          price_from: number
          price_from_cents: number | null
          price_to_cents: number | null
          price_type: string
          sample_itinerary: Json
          season_months: number[] | null
          sort_order: number
          special_attractions: Json
          target_species: string[]
          updated_at: string
          what_to_bring: string[]
        }
        Insert: {
          boat_description?: string | null
          boat_image_url?: string | null
          boats?: Json | null
          catches_text?: string | null
          content_blocks?: Json
          created_at?: string
          currency?: string | null
          description?: string | null
          duration_days_max?: number | null
          duration_days_min?: number | null
          excludes?: string[]
          experience_page_id: string
          id?: string
          includes?: string[]
          kind?: string
          label?: string
          location_lat?: number | null
          location_lng?: number | null
          meeting_point_description?: string | null
          meeting_point_name?: string | null
          peak_months?: number[] | null
          price_from?: number
          price_from_cents?: number | null
          price_to_cents?: number | null
          price_type?: string
          sample_itinerary?: Json
          season_months?: number[] | null
          sort_order?: number
          special_attractions?: Json
          target_species?: string[]
          updated_at?: string
          what_to_bring?: string[]
        }
        Update: {
          boat_description?: string | null
          boat_image_url?: string | null
          boats?: Json | null
          catches_text?: string | null
          content_blocks?: Json
          created_at?: string
          currency?: string | null
          description?: string | null
          duration_days_max?: number | null
          duration_days_min?: number | null
          excludes?: string[]
          experience_page_id?: string
          id?: string
          includes?: string[]
          kind?: string
          label?: string
          location_lat?: number | null
          location_lng?: number | null
          meeting_point_description?: string | null
          meeting_point_name?: string | null
          peak_months?: number[] | null
          price_from?: number
          price_from_cents?: number | null
          price_to_cents?: number | null
          price_type?: string
          sample_itinerary?: Json
          season_months?: number[] | null
          sort_order?: number
          special_attractions?: Json
          target_species?: string[]
          updated_at?: string
          what_to_bring?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "experience_page_options_experience_page_id_fkey"
            columns: ["experience_page_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_pages: {
        Row: {
          accommodations: Json
          best_months: string | null
          boat_description: string | null
          boat_image_url: string | null
          boats: Json | null
          catches_text: string | null
          content_blocks: Json
          content_photo_urls: string[]
          country: string
          created_at: string
          currency: string
          day_schedule: Json
          difficulty: string | null
          environment: string[]
          excludes: string[]
          expectations_text: string | null
          experience_name: string
          faq: Json
          fee_pct: number
          gallery_image_urls: string[]
          guide_id: string | null
          hero_facts: Json | null
          hero_image_url: string | null
          id: string
          includes: string[]
          intro_text: string | null
          license_info: Json | null
          location_area: Json | null
          location_lat: number | null
          location_lng: number | null
          location_spots: Json | null
          max_anglers_per_guide: number
          max_days: number | null
          meeting_point_description: string | null
          meeting_point_name: string | null
          meta_description: string | null
          meta_title: string | null
          min_days: number
          nearest_airport: string | null
          non_angler_friendly: boolean
          not_suited_for: string[]
          offer_eta_text: string | null
          offer_mode: string
          og_image_url: string | null
          page_version: number
          peak_months: number[]
          physical_effort: string | null
          price_from: number
          price_from_cents: number | null
          price_to_cents: number | null
          price_type: string
          region: string
          response_sla_hours: number
          rod_setup: string | null
          season_end: string | null
          season_months: number[]
          season_periods: Json | null
          season_start: string | null
          skill_level: number | null
          slug: string
          special_attraction_image_url: string | null
          special_attraction_text: string | null
          special_attractions: Json
          species_details: Json
          status: string
          story_text: string | null
          suggested_lodging: Json
          suited_for: string[]
          target_species: string[]
          technique: string[]
          tip_guidance_text: string | null
          trip_id: string | null
          updated_at: string
          views_image_urls: string[] | null
          walking_km_max: number | null
          walking_km_min: number | null
          weather_policy_text: string | null
          what_to_bring: string[]
        }
        Insert: {
          accommodations?: Json
          best_months?: string | null
          boat_description?: string | null
          boat_image_url?: string | null
          boats?: Json | null
          catches_text?: string | null
          content_blocks?: Json
          content_photo_urls?: string[]
          country: string
          created_at?: string
          currency?: string
          day_schedule?: Json
          difficulty?: string | null
          environment?: string[]
          excludes?: string[]
          expectations_text?: string | null
          experience_name: string
          faq?: Json
          fee_pct?: number
          gallery_image_urls?: string[]
          guide_id?: string | null
          hero_facts?: Json | null
          hero_image_url?: string | null
          id?: string
          includes?: string[]
          intro_text?: string | null
          license_info?: Json | null
          location_area?: Json | null
          location_lat?: number | null
          location_lng?: number | null
          location_spots?: Json | null
          max_anglers_per_guide?: number
          max_days?: number | null
          meeting_point_description?: string | null
          meeting_point_name?: string | null
          meta_description?: string | null
          meta_title?: string | null
          min_days?: number
          nearest_airport?: string | null
          non_angler_friendly?: boolean
          not_suited_for?: string[]
          offer_eta_text?: string | null
          offer_mode?: string
          og_image_url?: string | null
          page_version?: number
          peak_months?: number[]
          physical_effort?: string | null
          price_from?: number
          price_from_cents?: number | null
          price_to_cents?: number | null
          price_type?: string
          region?: string
          response_sla_hours?: number
          rod_setup?: string | null
          season_end?: string | null
          season_months?: number[]
          season_periods?: Json | null
          season_start?: string | null
          skill_level?: number | null
          slug: string
          special_attraction_image_url?: string | null
          special_attraction_text?: string | null
          special_attractions?: Json
          species_details?: Json
          status?: string
          story_text?: string | null
          suggested_lodging?: Json
          suited_for?: string[]
          target_species?: string[]
          technique?: string[]
          tip_guidance_text?: string | null
          trip_id?: string | null
          updated_at?: string
          views_image_urls?: string[] | null
          walking_km_max?: number | null
          walking_km_min?: number | null
          weather_policy_text?: string | null
          what_to_bring?: string[]
        }
        Update: {
          accommodations?: Json
          best_months?: string | null
          boat_description?: string | null
          boat_image_url?: string | null
          boats?: Json | null
          catches_text?: string | null
          content_blocks?: Json
          content_photo_urls?: string[]
          country?: string
          created_at?: string
          currency?: string
          day_schedule?: Json
          difficulty?: string | null
          environment?: string[]
          excludes?: string[]
          expectations_text?: string | null
          experience_name?: string
          faq?: Json
          fee_pct?: number
          gallery_image_urls?: string[]
          guide_id?: string | null
          hero_facts?: Json | null
          hero_image_url?: string | null
          id?: string
          includes?: string[]
          intro_text?: string | null
          license_info?: Json | null
          location_area?: Json | null
          location_lat?: number | null
          location_lng?: number | null
          location_spots?: Json | null
          max_anglers_per_guide?: number
          max_days?: number | null
          meeting_point_description?: string | null
          meeting_point_name?: string | null
          meta_description?: string | null
          meta_title?: string | null
          min_days?: number
          nearest_airport?: string | null
          non_angler_friendly?: boolean
          not_suited_for?: string[]
          offer_eta_text?: string | null
          offer_mode?: string
          og_image_url?: string | null
          page_version?: number
          peak_months?: number[]
          physical_effort?: string | null
          price_from?: number
          price_from_cents?: number | null
          price_to_cents?: number | null
          price_type?: string
          region?: string
          response_sla_hours?: number
          rod_setup?: string | null
          season_end?: string | null
          season_months?: number[]
          season_periods?: Json | null
          season_start?: string | null
          skill_level?: number | null
          slug?: string
          special_attraction_image_url?: string | null
          special_attraction_text?: string | null
          special_attractions?: Json
          species_details?: Json
          status?: string
          story_text?: string | null
          suggested_lodging?: Json
          suited_for?: string[]
          target_species?: string[]
          technique?: string[]
          tip_guidance_text?: string | null
          trip_id?: string | null
          updated_at?: string
          views_image_urls?: string[] | null
          walking_km_max?: number | null
          walking_km_min?: number | null
          weather_policy_text?: string | null
          what_to_bring?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "experience_pages_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_prices: {
        Row: {
          anglers: number
          currency: string
          days: number
          experience_id: string
          guide_price_cents: number
          id: string
          valid_from: string | null
          valid_to: string | null
        }
        Insert: {
          anglers: number
          currency: string
          days: number
          experience_id: string
          guide_price_cents: number
          id?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          anglers?: number
          currency?: string
          days?: number
          experience_id?: string
          guide_price_cents?: number
          id?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "experience_prices_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_slug_aliases: {
        Row: {
          experience_id: string
          slug: string
        }
        Insert: {
          experience_id: string
          slug: string
        }
        Update: {
          experience_id?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_slug_aliases_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_settings: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      fixed_costs: {
        Row: {
          active: boolean
          amount_cents: number | null
          amount_pln: number
          billing_cycle: string
          category: string
          created_at: string
          first_month: string | null
          id: string
          last_month: string | null
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount_cents?: number | null
          amount_pln: number
          billing_cycle?: string
          category?: string
          created_at?: string
          first_month?: string | null
          id?: string
          last_month?: string | null
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_cents?: number | null
          amount_pln?: number
          billing_cycle?: string
          category?: string
          created_at?: string
          first_month?: string | null
          id?: string
          last_month?: string | null
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      guide_areas: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          guide_id: string
          id: string
          name: string
          shape: unknown
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          guide_id: string
          id?: string
          name: string
          shape: unknown
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          guide_id?: string
          id?: string
          name?: string
          shape?: unknown
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "guide_areas_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_calendar_connect_links: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          guide_id: string
          id: string
          revoked_at: string | null
          token_hash: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          expires_at: string
          guide_id: string
          id?: string
          revoked_at?: string | null
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          guide_id?: string
          id?: string
          revoked_at?: string | null
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_calendar_connect_links_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_calendar_connections: {
        Row: {
          connected_at: string
          connected_via: string | null
          created_at: string
          failure_count: number
          guide_id: string
          last_attempt_at: string | null
          last_error: string | null
          last_synced_at: string | null
          link_ciphertext: string | null
          link_host: string
          provider: string
          status: string
          token_ciphertext: string | null
          updated_at: string
        }
        Insert: {
          connected_at?: string
          connected_via?: string | null
          created_at?: string
          failure_count?: number
          guide_id: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          link_ciphertext?: string | null
          link_host: string
          provider: string
          status?: string
          token_ciphertext?: string | null
          updated_at?: string
        }
        Update: {
          connected_at?: string
          connected_via?: string | null
          created_at?: string
          failure_count?: number
          guide_id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          link_ciphertext?: string | null
          link_host?: string
          provider?: string
          status?: string
          token_ciphertext?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_calendar_connections_connected_via_fkey"
            columns: ["connected_via"]
            isOneToOne: false
            referencedRelation: "guide_calendar_connect_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_calendar_connections_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: true
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_calendar_oauth_states: {
        Row: {
          created_at: string
          entry: string
          expires_at: string
          guide_id: string
          id: string
          link_id: string | null
          state_hash: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          entry: string
          expires_at: string
          guide_id: string
          id?: string
          link_id?: string | null
          state_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          entry?: string
          expires_at?: string
          guide_id?: string
          id?: string
          link_id?: string | null
          state_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_calendar_oauth_states_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_calendar_oauth_states_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "guide_calendar_connect_links"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_contacts: {
        Row: {
          created_at: string
          guide_id: string
          phone_e164: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          guide_id: string
          phone_e164?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          guide_id?: string
          phone_e164?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_contacts_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: true
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_fact_runs: {
        Row: {
          cost_currency: string
          cost_micros: number
          failure: string | null
          finished_at: string | null
          guide_id: string
          id: string
          input_tokens: number
          model: string | null
          output_tokens: number
          proposals_written: number
          quotes_rejected: number
          started_at: string
          started_by: string | null
          status: string
        }
        Insert: {
          cost_currency?: string
          cost_micros?: number
          failure?: string | null
          finished_at?: string | null
          guide_id: string
          id?: string
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          proposals_written?: number
          quotes_rejected?: number
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Update: {
          cost_currency?: string
          cost_micros?: number
          failure?: string | null
          finished_at?: string | null
          guide_id?: string
          id?: string
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          proposals_written?: number
          quotes_rejected?: number
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_fact_runs_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_field_values: {
        Row: {
          corrects_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          field_key: string
          guide_id: string
          id: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          value: Json
        }
        Insert: {
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field_key: string
          guide_id: string
          id?: string
          source_kind: string
          source_quote?: string | null
          source_ref?: string | null
          state: string
          superseded_at?: string | null
          value: Json
        }
        Update: {
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field_key?: string
          guide_id?: string
          id?: string
          source_kind?: string
          source_quote?: string | null
          source_ref?: string | null
          state?: string
          superseded_at?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "guide_field_values_corrects_id_fkey"
            columns: ["corrects_id"]
            isOneToOne: false
            referencedRelation: "guide_field_values"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_field_values_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_files: {
        Row: {
          created_at: string
          guide_id: string
          id: string
          mime_type: string
          name: string
          path: string
          size_bytes: number
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          guide_id: string
          id?: string
          mime_type: string
          name: string
          path: string
          size_bytes: number
          uploaded_by: string
        }
        Update: {
          created_at?: string
          guide_id?: string
          id?: string
          mime_type?: string
          name?: string
          path?: string
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_files_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_images: {
        Row: {
          created_at: string
          guide_id: string
          id: string
          is_cover: boolean
          sort_order: number
          url: string
        }
        Insert: {
          created_at?: string
          guide_id: string
          id?: string
          is_cover?: boolean
          sort_order?: number
          url: string
        }
        Update: {
          created_at?: string
          guide_id?: string
          id?: string
          is_cover?: boolean
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_images_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_intake_forms: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          questions: Json
          title: string
          token: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          questions?: Json
          title: string
          token: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          questions?: Json
          title?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      guide_intake_responses: {
        Row: {
          answers: Json
          form_id: string
          id: string
          respondent_email: string
          respondent_name: string
          submitted_at: string
        }
        Insert: {
          answers?: Json
          form_id: string
          id?: string
          respondent_email: string
          respondent_name: string
          submitted_at?: string
        }
        Update: {
          answers?: Json
          form_id?: string
          id?: string
          respondent_email?: string
          respondent_name?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_intake_responses_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "guide_intake_forms"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_invites: {
        Row: {
          created_at: string
          created_by: string
          email: string
          expires_at: string
          guide_id: string
          id: string
          redeemed_at: string | null
          redeemed_by: string | null
          revoked_at: string | null
          revoked_by: string | null
          token_hash: string
        }
        Insert: {
          created_at?: string
          created_by: string
          email: string
          expires_at: string
          guide_id: string
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          guide_id?: string
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_invites_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_photos: {
        Row: {
          caption: string | null
          created_at: string
          guide_id: string
          id: string
          is_cover: boolean
          sort_order: number
          url: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          guide_id: string
          id?: string
          is_cover?: boolean
          sort_order?: number
          url: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          guide_id?: string
          id?: string
          is_cover?: boolean
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_photos_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_price_entries: {
        Row: {
          area_id: string | null
          corrects_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          days: number
          decided_at: string | null
          decided_by: string | null
          guide_id: string
          id: string
          name: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          valid_from: string | null
          valid_to: string | null
        }
        Insert: {
          area_id?: string | null
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          days?: number
          decided_at?: string | null
          decided_by?: string | null
          guide_id: string
          id?: string
          name: string
          source_kind: string
          source_quote?: string | null
          source_ref?: string | null
          state: string
          superseded_at?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          area_id?: string | null
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          days?: number
          decided_at?: string | null
          decided_by?: string | null
          guide_id?: string
          id?: string
          name?: string
          source_kind?: string
          source_quote?: string | null
          source_ref?: string | null
          state?: string
          superseded_at?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_price_entries_area_fkey"
            columns: ["guide_id", "area_id"]
            isOneToOne: false
            referencedRelation: "guide_areas"
            referencedColumns: ["guide_id", "id"]
          },
          {
            foreignKeyName: "guide_price_entries_corrects_id_fkey"
            columns: ["corrects_id"]
            isOneToOne: false
            referencedRelation: "guide_price_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_price_entries_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_price_entry_prices: {
        Row: {
          anglers: number
          entry_id: string
          price_cents: number
        }
        Insert: {
          anglers: number
          entry_id: string
          price_cents: number
        }
        Update: {
          anglers?: number
          entry_id?: string
          price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "guide_price_entry_prices_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "guide_price_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_private: {
        Row: {
          email: string | null
          guide_id: string
          iban: string | null
          iban_bank_name: string | null
          iban_bic: string | null
          iban_holder_name: string | null
          internal_notes: string | null
          invite_email: string | null
          phone: string | null
          updated_at: string
          whatsapp: string | null
        }
        Insert: {
          email?: string | null
          guide_id: string
          iban?: string | null
          iban_bank_name?: string | null
          iban_bic?: string | null
          iban_holder_name?: string | null
          internal_notes?: string | null
          invite_email?: string | null
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          email?: string | null
          guide_id?: string
          iban?: string | null
          iban_bank_name?: string | null
          iban_bic?: string | null
          iban_holder_name?: string | null
          internal_notes?: string | null
          invite_email?: string | null
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_private_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: true
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_profile_pages: {
        Row: {
          created_at: string
          guide_id: string
          page_id: string
          position: number
        }
        Insert: {
          created_at?: string
          guide_id: string
          page_id: string
          position: number
        }
        Update: {
          created_at?: string
          guide_id?: string
          page_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "guide_profile_pages_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_profile_pages_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "landing_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      guide_requests: {
        Row: {
          alt_dates: string[]
          answer: string | null
          answered_at: string | null
          channel: string
          created_at: string
          created_by: string
          first_opened_at: string | null
          guide_id: string | null
          id: string
          inquiry_id: string
          note: string | null
          reminded_at: string | null
          sent_at: string
          token_expires_at: string
          token_hash: string
          updated_at: string
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        Insert: {
          alt_dates?: string[]
          answer?: string | null
          answered_at?: string | null
          channel: string
          created_at?: string
          created_by: string
          first_opened_at?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id: string
          note?: string | null
          reminded_at?: string | null
          sent_at?: string
          token_expires_at: string
          token_hash: string
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          alt_dates?: string[]
          answer?: string | null
          answered_at?: string | null
          channel?: string
          created_at?: string
          created_by?: string
          first_opened_at?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id?: string
          note?: string | null
          reminded_at?: string | null
          sent_at?: string
          token_expires_at?: string
          token_hash?: string
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_requests_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_requests_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_requests_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      guide_submissions: {
        Row: {
          country: string
          created_at: string
          experience_id: string | null
          fa_notes: string | null
          fishing_methods: string[] | null
          guide_id: string
          id: string
          includes: string[] | null
          includes_notes: string | null
          location_name: string
          max_anglers: number | null
          personal_note: string | null
          price_approx_eur: number | null
          region: string | null
          season_months: number[] | null
          species: string[]
          status: string
          trip_types: string[] | null
          updated_at: string
        }
        Insert: {
          country: string
          created_at?: string
          experience_id?: string | null
          fa_notes?: string | null
          fishing_methods?: string[] | null
          guide_id: string
          id?: string
          includes?: string[] | null
          includes_notes?: string | null
          location_name: string
          max_anglers?: number | null
          personal_note?: string | null
          price_approx_eur?: number | null
          region?: string | null
          season_months?: number[] | null
          species?: string[]
          status?: string
          trip_types?: string[] | null
          updated_at?: string
        }
        Update: {
          country?: string
          created_at?: string
          experience_id?: string | null
          fa_notes?: string | null
          fishing_methods?: string[] | null
          guide_id?: string
          id?: string
          includes?: string[] | null
          includes_notes?: string | null
          location_name?: string
          max_anglers?: number | null
          personal_note?: string | null
          price_approx_eur?: number | null
          region?: string | null
          season_months?: number[] | null
          species?: string[]
          status?: string
          trip_types?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_submissions_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guide_submissions_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_unavailable_dates: {
        Row: {
          date: string
          guide_id: string
          source: string
        }
        Insert: {
          date: string
          guide_id: string
          source?: string
        }
        Update: {
          date?: string
          guide_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_available_dates_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      guides: {
        Row: {
          accepted_payment_methods: string[] | null
          association: string | null
          avatar_url: string | null
          average_rating: number | null
          bio: string | null
          boat_capacity: number | null
          boat_engine: string | null
          boat_length_m: number | null
          boat_name: string | null
          boat_type: string | null
          calendar_disabled: boolean
          calendar_mode: string
          cancellation_policy: string
          certifications: string[] | null
          city: string | null
          commission_rate: number
          country: string
          cover_url: string | null
          created_at: string
          default_balance_payment_method: string
          external_reviews: Json | null
          facebook_url: string | null
          fish_expertise: string[]
          founding_guide_until: string | null
          full_name: string
          gear_text: string | null
          google_profile_url: string | null
          google_rating: number | null
          google_review_count: number | null
          iban: string | null
          iban_bank_name: string | null
          iban_bic: string | null
          iban_holder_name: string | null
          id: string
          instagram_url: string | null
          invite_email: string | null
          is_beta_listing: boolean
          is_hidden: boolean
          landscape_url: string | null
          languages: string[]
          payment_ready: boolean | null
          photo_marketing_consent: boolean
          pricing_model: Database["public"]["Enums"]["pricing_model"]
          response_time_hours: number | null
          slug: string | null
          specialties: string[] | null
          status: Database["public"]["Enums"]["guide_status"]
          stripe_account_id: string | null
          stripe_charges_enabled: boolean
          stripe_payouts_enabled: boolean
          tagline: string | null
          terms_accepted_at: string | null
          total_reviews: number
          updated_at: string
          user_id: string | null
          verified_at: string | null
          website_url: string | null
          years_experience: number | null
          youtube_url: string | null
        }
        Insert: {
          accepted_payment_methods?: string[] | null
          association?: string | null
          avatar_url?: string | null
          average_rating?: number | null
          bio?: string | null
          boat_capacity?: number | null
          boat_engine?: string | null
          boat_length_m?: number | null
          boat_name?: string | null
          boat_type?: string | null
          calendar_disabled?: boolean
          calendar_mode?: string
          cancellation_policy?: string
          certifications?: string[] | null
          city?: string | null
          commission_rate?: number
          country: string
          cover_url?: string | null
          created_at?: string
          default_balance_payment_method?: string
          external_reviews?: Json | null
          facebook_url?: string | null
          fish_expertise?: string[]
          founding_guide_until?: string | null
          full_name: string
          gear_text?: string | null
          google_profile_url?: string | null
          google_rating?: number | null
          google_review_count?: number | null
          iban?: string | null
          iban_bank_name?: string | null
          iban_bic?: string | null
          iban_holder_name?: string | null
          id?: string
          instagram_url?: string | null
          invite_email?: string | null
          is_beta_listing?: boolean
          is_hidden?: boolean
          landscape_url?: string | null
          languages?: string[]
          payment_ready?: boolean | null
          photo_marketing_consent?: boolean
          pricing_model?: Database["public"]["Enums"]["pricing_model"]
          response_time_hours?: number | null
          slug?: string | null
          specialties?: string[] | null
          status?: Database["public"]["Enums"]["guide_status"]
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_payouts_enabled?: boolean
          tagline?: string | null
          terms_accepted_at?: string | null
          total_reviews?: number
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          website_url?: string | null
          years_experience?: number | null
          youtube_url?: string | null
        }
        Update: {
          accepted_payment_methods?: string[] | null
          association?: string | null
          avatar_url?: string | null
          average_rating?: number | null
          bio?: string | null
          boat_capacity?: number | null
          boat_engine?: string | null
          boat_length_m?: number | null
          boat_name?: string | null
          boat_type?: string | null
          calendar_disabled?: boolean
          calendar_mode?: string
          cancellation_policy?: string
          certifications?: string[] | null
          city?: string | null
          commission_rate?: number
          country?: string
          cover_url?: string | null
          created_at?: string
          default_balance_payment_method?: string
          external_reviews?: Json | null
          facebook_url?: string | null
          fish_expertise?: string[]
          founding_guide_until?: string | null
          full_name?: string
          gear_text?: string | null
          google_profile_url?: string | null
          google_rating?: number | null
          google_review_count?: number | null
          iban?: string | null
          iban_bank_name?: string | null
          iban_bic?: string | null
          iban_holder_name?: string | null
          id?: string
          instagram_url?: string | null
          invite_email?: string | null
          is_beta_listing?: boolean
          is_hidden?: boolean
          landscape_url?: string | null
          languages?: string[]
          payment_ready?: boolean | null
          photo_marketing_consent?: boolean
          pricing_model?: Database["public"]["Enums"]["pricing_model"]
          response_time_hours?: number | null
          slug?: string | null
          specialties?: string[] | null
          status?: Database["public"]["Enums"]["guide_status"]
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_payouts_enabled?: boolean
          tagline?: string | null
          terms_accepted_at?: string | null
          total_reviews?: number
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          website_url?: string | null
          years_experience?: number | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      hub_season_calendars: {
        Row: {
          created_at: string
          hub_slug: string
          id: string
          is_default: boolean
          months: Json
          name: string
          species: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          hub_slug: string
          id?: string
          is_default?: boolean
          months?: Json
          name?: string
          species?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          hub_slug?: string
          id?: string
          is_default?: boolean
          months?: Json
          name?: string
          species?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hub_season_calendars_hub_slug_fkey"
            columns: ["hub_slug"]
            isOneToOne: false
            referencedRelation: "destination_hubs"
            referencedColumns: ["slug"]
          },
        ]
      }
      inquiries: {
        Row: {
          agent_round: number
          agent_status: string | null
          angler_country: string | null
          angler_email: string | null
          angler_instagram: string | null
          angler_name: string
          angler_phone: string | null
          assigned_at: string | null
          assigned_guide_id: string | null
          brief: Json | null
          created_at: string
          deal_currency: string
          deposit_amount: number | null
          deposit_amount_cents: number | null
          deposit_currency: string | null
          deposit_eur_rate: number | null
          deposit_eur_rate_at: string | null
          deposit_paid_at: string | null
          deposit_payment_link_id: string | null
          deposit_payment_link_url: string | null
          deposit_stripe_session_id: string | null
          email_thread_message_id: string | null
          email_thread_subject: string | null
          experience_page_id: string | null
          external_offer_sent: boolean
          fa_notes: string | null
          first_referrer_host: string | null
          first_touch_at: string | null
          gclid: string | null
          guide_acceptance: string | null
          guide_assignment_no: number
          guide_decline_reason: string | null
          guide_id: string | null
          guide_offer_eta: string | null
          guide_responded_at: string | null
          handed_over_at: string | null
          handed_over_by: string | null
          has_custom_offer: boolean
          id: string
          internal_commission_eur: number | null
          internal_deal_total_eur: number | null
          internal_notes: string | null
          landing_path: string | null
          last_contact_at: string | null
          lost_reason: string | null
          lost_reason_code: string | null
          message: string | null
          next_action: string | null
          offer_answers: Json
          offer_deposit_eur: number | null
          offer_inclusions: Json
          offer_license_heading: string | null
          offer_license_info: string | null
          offer_location: string | null
          offer_location_geojson: Json | null
          offer_location_lat: number | null
          offer_location_lng: number | null
          offer_location_zoom: number | null
          offer_notes: string | null
          offer_options: Json | null
          offer_photos: Json
          offer_questions: Json
          offer_refund_reason: string | null
          offer_schedule: Json
          offer_sent_at: string | null
          offer_token: string | null
          offer_token_expires_at: string | null
          offer_total_eur: number | null
          offer_trip_plan: string | null
          offer_what_to_bring: Json
          page_slug: string | null
          page_version: number | null
          party_size: number | null
          postponed_client_wrote_at: string | null
          postponed_from: string | null
          postponed_until: string | null
          priority: string | null
          qualified: string
          qualified_set_at: string | null
          qualified_set_by: string | null
          requested_dates: string[] | null
          selected_option: string | null
          selected_option_id: string | null
          source: string | null
          stage_reached: string
          status: string
          trip_country: string | null
          trip_id: string | null
          trip_length: string | null
          trip_type: string | null
          updated_at: string
          utm: Json | null
        }
        Insert: {
          agent_round?: number
          agent_status?: string | null
          angler_country?: string | null
          angler_email?: string | null
          angler_instagram?: string | null
          angler_name: string
          angler_phone?: string | null
          assigned_at?: string | null
          assigned_guide_id?: string | null
          brief?: Json | null
          created_at?: string
          deal_currency?: string
          deposit_amount?: number | null
          deposit_amount_cents?: number | null
          deposit_currency?: string | null
          deposit_eur_rate?: number | null
          deposit_eur_rate_at?: string | null
          deposit_paid_at?: string | null
          deposit_payment_link_id?: string | null
          deposit_payment_link_url?: string | null
          deposit_stripe_session_id?: string | null
          email_thread_message_id?: string | null
          email_thread_subject?: string | null
          experience_page_id?: string | null
          external_offer_sent?: boolean
          fa_notes?: string | null
          first_referrer_host?: string | null
          first_touch_at?: string | null
          gclid?: string | null
          guide_acceptance?: string | null
          guide_assignment_no?: number
          guide_decline_reason?: string | null
          guide_id?: string | null
          guide_offer_eta?: string | null
          guide_responded_at?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          has_custom_offer?: boolean
          id?: string
          internal_commission_eur?: number | null
          internal_deal_total_eur?: number | null
          internal_notes?: string | null
          landing_path?: string | null
          last_contact_at?: string | null
          lost_reason?: string | null
          lost_reason_code?: string | null
          message?: string | null
          next_action?: string | null
          offer_answers?: Json
          offer_deposit_eur?: number | null
          offer_inclusions?: Json
          offer_license_heading?: string | null
          offer_license_info?: string | null
          offer_location?: string | null
          offer_location_geojson?: Json | null
          offer_location_lat?: number | null
          offer_location_lng?: number | null
          offer_location_zoom?: number | null
          offer_notes?: string | null
          offer_options?: Json | null
          offer_photos?: Json
          offer_questions?: Json
          offer_refund_reason?: string | null
          offer_schedule?: Json
          offer_sent_at?: string | null
          offer_token?: string | null
          offer_token_expires_at?: string | null
          offer_total_eur?: number | null
          offer_trip_plan?: string | null
          offer_what_to_bring?: Json
          page_slug?: string | null
          page_version?: number | null
          party_size?: number | null
          postponed_client_wrote_at?: string | null
          postponed_from?: string | null
          postponed_until?: string | null
          priority?: string | null
          qualified?: string
          qualified_set_at?: string | null
          qualified_set_by?: string | null
          requested_dates?: string[] | null
          selected_option?: string | null
          selected_option_id?: string | null
          source?: string | null
          stage_reached?: string
          status?: string
          trip_country?: string | null
          trip_id?: string | null
          trip_length?: string | null
          trip_type?: string | null
          updated_at?: string
          utm?: Json | null
        }
        Update: {
          agent_round?: number
          agent_status?: string | null
          angler_country?: string | null
          angler_email?: string | null
          angler_instagram?: string | null
          angler_name?: string
          angler_phone?: string | null
          assigned_at?: string | null
          assigned_guide_id?: string | null
          brief?: Json | null
          created_at?: string
          deal_currency?: string
          deposit_amount?: number | null
          deposit_amount_cents?: number | null
          deposit_currency?: string | null
          deposit_eur_rate?: number | null
          deposit_eur_rate_at?: string | null
          deposit_paid_at?: string | null
          deposit_payment_link_id?: string | null
          deposit_payment_link_url?: string | null
          deposit_stripe_session_id?: string | null
          email_thread_message_id?: string | null
          email_thread_subject?: string | null
          experience_page_id?: string | null
          external_offer_sent?: boolean
          fa_notes?: string | null
          first_referrer_host?: string | null
          first_touch_at?: string | null
          gclid?: string | null
          guide_acceptance?: string | null
          guide_assignment_no?: number
          guide_decline_reason?: string | null
          guide_id?: string | null
          guide_offer_eta?: string | null
          guide_responded_at?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          has_custom_offer?: boolean
          id?: string
          internal_commission_eur?: number | null
          internal_deal_total_eur?: number | null
          internal_notes?: string | null
          landing_path?: string | null
          last_contact_at?: string | null
          lost_reason?: string | null
          lost_reason_code?: string | null
          message?: string | null
          next_action?: string | null
          offer_answers?: Json
          offer_deposit_eur?: number | null
          offer_inclusions?: Json
          offer_license_heading?: string | null
          offer_license_info?: string | null
          offer_location?: string | null
          offer_location_geojson?: Json | null
          offer_location_lat?: number | null
          offer_location_lng?: number | null
          offer_location_zoom?: number | null
          offer_notes?: string | null
          offer_options?: Json | null
          offer_photos?: Json
          offer_questions?: Json
          offer_refund_reason?: string | null
          offer_schedule?: Json
          offer_sent_at?: string | null
          offer_token?: string | null
          offer_token_expires_at?: string | null
          offer_total_eur?: number | null
          offer_trip_plan?: string | null
          offer_what_to_bring?: Json
          page_slug?: string | null
          page_version?: number | null
          party_size?: number | null
          postponed_client_wrote_at?: string | null
          postponed_from?: string | null
          postponed_until?: string | null
          priority?: string | null
          qualified?: string
          qualified_set_at?: string | null
          qualified_set_by?: string | null
          requested_dates?: string[] | null
          selected_option?: string | null
          selected_option_id?: string | null
          source?: string | null
          stage_reached?: string
          status?: string
          trip_country?: string | null
          trip_id?: string | null
          trip_length?: string | null
          trip_type?: string | null
          updated_at?: string
          utm?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiries_assigned_guide_id_fkey"
            columns: ["assigned_guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_experience_page_id_fkey"
            columns: ["experience_page_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiries_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
        ]
      }
      inquiry_ai_summaries: {
        Row: {
          details: Json | null
          headline: string | null
          inquiry_id: string
          read_at: string | null
          saved_run: number
          started_at: string | null
          started_run: number
          trip_days: number | null
          trip_location: string | null
          trip_party_size: number | null
          up_to_message_id: string | null
          value_cents: number | null
          value_currency: string | null
          written_at: string | null
        }
        Insert: {
          details?: Json | null
          headline?: string | null
          inquiry_id: string
          read_at?: string | null
          saved_run?: number
          started_at?: string | null
          started_run?: number
          trip_days?: number | null
          trip_location?: string | null
          trip_party_size?: number | null
          up_to_message_id?: string | null
          value_cents?: number | null
          value_currency?: string | null
          written_at?: string | null
        }
        Update: {
          details?: Json | null
          headline?: string | null
          inquiry_id?: string
          read_at?: string | null
          saved_run?: number
          started_at?: string | null
          started_run?: number
          trip_days?: number | null
          trip_location?: string | null
          trip_party_size?: number | null
          up_to_message_id?: string | null
          value_cents?: number | null
          value_currency?: string | null
          written_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_ai_summaries_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_ai_summaries_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
          {
            foreignKeyName: "inquiry_ai_summaries_up_to_message_id_fkey"
            columns: ["up_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      inquiry_care: {
        Row: {
          after_trip_at: string | null
          after_trip_by: string | null
          before_30_at: string | null
          before_30_by: string | null
          before_7_at: string | null
          before_7_by: string | null
          cared_at: string | null
          cared_by: string | null
          created_at: string
          dates_confirmed_at: string | null
          dates_confirmed_by: string | null
          inquiry_id: string
          predates_care: boolean
          trip_end: string | null
          trip_start: string | null
        }
        Insert: {
          after_trip_at?: string | null
          after_trip_by?: string | null
          before_30_at?: string | null
          before_30_by?: string | null
          before_7_at?: string | null
          before_7_by?: string | null
          cared_at?: string | null
          cared_by?: string | null
          created_at?: string
          dates_confirmed_at?: string | null
          dates_confirmed_by?: string | null
          inquiry_id: string
          predates_care?: boolean
          trip_end?: string | null
          trip_start?: string | null
        }
        Update: {
          after_trip_at?: string | null
          after_trip_by?: string | null
          before_30_at?: string | null
          before_30_by?: string | null
          before_7_at?: string | null
          before_7_by?: string | null
          cared_at?: string | null
          cared_by?: string | null
          created_at?: string
          dates_confirmed_at?: string | null
          dates_confirmed_by?: string | null
          inquiry_id?: string
          predates_care?: boolean
          trip_end?: string | null
          trip_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_care_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_care_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      inquiry_events: {
        Row: {
          actor_id: string | null
          actor_kind: string
          channel: string | null
          created_at: string
          from_status: string | null
          id: string
          inquiry_id: string
          message_id: string | null
          occurred_at: string
          payload: Json
          source: string
          to_status: string | null
          type: string
        }
        Insert: {
          actor_id?: string | null
          actor_kind: string
          channel?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          inquiry_id: string
          message_id?: string | null
          occurred_at?: string
          payload?: Json
          source: string
          to_status?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          actor_kind?: string
          channel?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          inquiry_id?: string
          message_id?: string | null
          occurred_at?: string
          payload?: Json
          source?: string
          to_status?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_events_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_events_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
          {
            foreignKeyName: "inquiry_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      inquiry_guide_terms: {
        Row: {
          amount_assignment_no: number | null
          amount_cents: number | null
          amount_confirmed_at: string | null
          amount_confirmed_by: string | null
          created_at: string
          currency: string | null
          inquiry_id: string
          lines: Json
          no_dates_at: string | null
          no_dates_by: string | null
        }
        Insert: {
          amount_assignment_no?: number | null
          amount_cents?: number | null
          amount_confirmed_at?: string | null
          amount_confirmed_by?: string | null
          created_at?: string
          currency?: string | null
          inquiry_id: string
          lines?: Json
          no_dates_at?: string | null
          no_dates_by?: string | null
        }
        Update: {
          amount_assignment_no?: number | null
          amount_cents?: number | null
          amount_confirmed_at?: string | null
          amount_confirmed_by?: string | null
          created_at?: string
          currency?: string | null
          inquiry_id?: string
          lines?: Json
          no_dates_at?: string | null
          no_dates_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_guide_terms_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_guide_terms_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      inquiry_read_marks: {
        Row: {
          inquiry_id: string
          seen_through: string
          user_id: string
        }
        Insert: {
          inquiry_id: string
          seen_through: string
          user_id: string
        }
        Update: {
          inquiry_id?: string
          seen_through?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_read_marks_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_read_marks_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      inquiry_read_starts: {
        Row: {
          started_at: string
          user_id: string
        }
        Insert: {
          started_at?: string
          user_id: string
        }
        Update: {
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      inquiry_trip_details: {
        Row: {
          accommodation: string | null
          confirmed_date: string | null
          confirmed_party_size: number | null
          date_flexibility: string | null
          guide_final_dates: string | null
          guide_notes: string | null
          guide_options: Json
          inquiry_id: string
          licence_buyer: string | null
          licence_note: string | null
          price_range: string | null
          target_species: string | null
          updated_at: string | null
        }
        Insert: {
          accommodation?: string | null
          confirmed_date?: string | null
          confirmed_party_size?: number | null
          date_flexibility?: string | null
          guide_final_dates?: string | null
          guide_notes?: string | null
          guide_options?: Json
          inquiry_id: string
          licence_buyer?: string | null
          licence_note?: string | null
          price_range?: string | null
          target_species?: string | null
          updated_at?: string | null
        }
        Update: {
          accommodation?: string | null
          confirmed_date?: string | null
          confirmed_party_size?: number | null
          date_flexibility?: string | null
          guide_final_dates?: string | null
          guide_notes?: string | null
          guide_options?: Json
          inquiry_id?: string
          licence_buyer?: string | null
          licence_note?: string | null
          price_range?: string | null
          target_species?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inquiry_trip_details_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inquiry_trip_details_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      landing_pages: {
        Row: {
          back_href: string | null
          created_at: string
          cta_href: string | null
          cta_label: string | null
          cta2_href: string | null
          cta2_label: string | null
          experience_id: string | null
          first_published_at: string | null
          h1: string
          hero_description: string | null
          hero_gallery: Json
          hero_style: string
          hub_slug: string
          id: string
          kind: string
          location: string | null
          meta_description: string
          meta_title: string
          season_calendar_id: string | null
          show_on_trips_map: boolean
          slug: string | null
          updated_at: string
          visible: boolean
        }
        Insert: {
          back_href?: string | null
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          cta2_href?: string | null
          cta2_label?: string | null
          experience_id?: string | null
          first_published_at?: string | null
          h1: string
          hero_description?: string | null
          hero_gallery?: Json
          hero_style?: string
          hub_slug: string
          id?: string
          kind?: string
          location?: string | null
          meta_description: string
          meta_title: string
          season_calendar_id?: string | null
          show_on_trips_map?: boolean
          slug?: string | null
          updated_at?: string
          visible?: boolean
        }
        Update: {
          back_href?: string | null
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          cta2_href?: string | null
          cta2_label?: string | null
          experience_id?: string | null
          first_published_at?: string | null
          h1?: string
          hero_description?: string | null
          hero_gallery?: Json
          hero_style?: string
          hub_slug?: string
          id?: string
          kind?: string
          location?: string | null
          meta_description?: string
          meta_title?: string
          season_calendar_id?: string | null
          show_on_trips_map?: boolean
          slug?: string | null
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "landing_pages_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landing_pages_hub_slug_fkey"
            columns: ["hub_slug"]
            isOneToOne: false
            referencedRelation: "destination_hubs"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "landing_pages_season_calendar_fkey"
            columns: ["season_calendar_id", "hub_slug"]
            isOneToOne: false
            referencedRelation: "hub_season_calendars"
            referencedColumns: ["id", "hub_slug"]
          },
        ]
      }
      landing_retired_addresses: {
        Row: {
          hub_slug: string
          retired_at: string
          slug: string
        }
        Insert: {
          hub_slug: string
          retired_at?: string
          slug: string
        }
        Update: {
          hub_slug?: string
          retired_at?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "landing_retired_addresses_hub_slug_fkey"
            columns: ["hub_slug"]
            isOneToOne: false
            referencedRelation: "destination_hubs"
            referencedColumns: ["slug"]
          },
        ]
      }
      landing_sections: {
        Row: {
          background: string
          body: string | null
          created_at: string
          eyebrow: string | null
          form_texts: Json
          heading: string | null
          id: string
          items: Json
          page_id: string
          photos: Json
          position: number
          shared_section_id: string | null
          subtitle: string | null
          type: string
          updated_at: string
          visible: boolean
        }
        Insert: {
          background?: string
          body?: string | null
          created_at?: string
          eyebrow?: string | null
          form_texts?: Json
          heading?: string | null
          id?: string
          items?: Json
          page_id: string
          photos?: Json
          position: number
          shared_section_id?: string | null
          subtitle?: string | null
          type: string
          updated_at?: string
          visible?: boolean
        }
        Update: {
          background?: string
          body?: string | null
          created_at?: string
          eyebrow?: string | null
          form_texts?: Json
          heading?: string | null
          id?: string
          items?: Json
          page_id?: string
          photos?: Json
          position?: number
          shared_section_id?: string | null
          subtitle?: string | null
          type?: string
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "landing_sections_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "landing_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landing_sections_shared_section_fkey"
            columns: ["shared_section_id", "type"]
            isOneToOne: false
            referencedRelation: "landing_shared_sections"
            referencedColumns: ["id", "type"]
          },
        ]
      }
      landing_shared_sections: {
        Row: {
          body: string | null
          created_at: string
          eyebrow: string | null
          form_texts: Json
          heading: string | null
          id: string
          items: Json
          name: string
          photos: Json
          subtitle: string | null
          type: string
          updated_at: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          eyebrow?: string | null
          form_texts?: Json
          heading?: string | null
          id?: string
          items?: Json
          name: string
          photos?: Json
          subtitle?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          eyebrow?: string | null
          form_texts?: Json
          heading?: string | null
          id?: string
          items?: Json
          name?: string
          photos?: Json
          subtitle?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      location_fact_runs: {
        Row: {
          cost_currency: string
          cost_micros: number
          failure: string | null
          finished_at: string | null
          id: string
          input_tokens: number
          location_id: string
          messages_found: number
          messages_read: number
          model: string | null
          output_tokens: number
          proposals_dropped: number
          proposals_written: number
          started_at: string
          started_by: string | null
          status: string
        }
        Insert: {
          cost_currency?: string
          cost_micros?: number
          failure?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number
          location_id: string
          messages_found?: number
          messages_read?: number
          model?: string | null
          output_tokens?: number
          proposals_dropped?: number
          proposals_written?: number
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Update: {
          cost_currency?: string
          cost_micros?: number
          failure?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number
          location_id?: string
          messages_found?: number
          messages_read?: number
          model?: string | null
          output_tokens?: number
          proposals_dropped?: number
          proposals_written?: number
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_fact_runs_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_field_values: {
        Row: {
          corrects_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          field_key: string
          id: string
          location_id: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          value: Json
        }
        Insert: {
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field_key: string
          id?: string
          location_id: string
          source_kind: string
          source_quote?: string | null
          source_ref?: string | null
          state: string
          superseded_at?: string | null
          value: Json
        }
        Update: {
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field_key?: string
          id?: string
          location_id?: string
          source_kind?: string
          source_quote?: string | null
          source_ref?: string | null
          state?: string
          superseded_at?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "location_field_values_corrects_id_fkey"
            columns: ["corrects_id"]
            isOneToOne: false
            referencedRelation: "location_field_values"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_field_values_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_guides: {
        Row: {
          guide_id: string
          location_id: string
          rank: number
          set_at: string
          set_by: string | null
        }
        Insert: {
          guide_id: string
          location_id: string
          rank: number
          set_at?: string
          set_by?: string | null
        }
        Update: {
          guide_id?: string
          location_id?: string
          rank?: number
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_guides_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_guides_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          created_at: string
          created_by: string | null
          hidden_at: string | null
          hidden_by: string | null
          id: string
          kind: string
          name: string
          parent_id: string | null
          parent_kind: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          kind: string
          name: string
          parent_id?: string | null
          parent_kind?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          kind?: string
          name?: string
          parent_id?: string | null
          parent_kind?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_parent_is_country"
            columns: ["parent_id", "parent_kind"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id", "kind"]
          },
        ]
      }
      manual_cost_entries: {
        Row: {
          amount_cents: number | null
          amount_pln: number
          category: string
          created_at: string
          id: string
          month: string
          name: string
          notes: string | null
          spent_on: string | null
        }
        Insert: {
          amount_cents?: number | null
          amount_pln: number
          category?: string
          created_at?: string
          id?: string
          month: string
          name: string
          notes?: string | null
          spent_on?: string | null
        }
        Update: {
          amount_cents?: number | null
          amount_pln?: number
          category?: string
          created_at?: string
          id?: string
          month?: string
          name?: string
          notes?: string | null
          spent_on?: string | null
        }
        Relationships: []
      }
      map_water_pages: {
        Row: {
          created_at: string
          page_id: string
          position: number
          water_id: string
        }
        Insert: {
          created_at?: string
          page_id: string
          position: number
          water_id: string
        }
        Update: {
          created_at?: string
          page_id?: string
          position?: number
          water_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "map_water_pages_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "landing_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_water_pages_water_id_fkey"
            columns: ["water_id"]
            isOneToOne: false
            referencedRelation: "map_waters"
            referencedColumns: ["id"]
          },
        ]
      }
      map_waters: {
        Row: {
          created_at: string
          description: string | null
          geometry: Json
          guide_ids: string[]
          id: string
          kind: string
          marker_lat: number
          marker_lng: number
          name: string
          osm_name: string
          osm_ref: string
          photos: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          geometry: Json
          guide_ids?: string[]
          id?: string
          kind: string
          marker_lat: number
          marker_lng: number
          name: string
          osm_name: string
          osm_ref: string
          photos?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          geometry?: Json
          guide_ids?: string[]
          id?: string
          kind?: string
          marker_lat?: number
          marker_lng?: number
          name?: string
          osm_name?: string
          osm_ref?: string
          photos?: Json
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          automatic: boolean
          body: string
          channel: string
          counterpart: string
          counterpart_id: string | null
          created_at: string
          direction: string
          drafted_by: string | null
          email_in_reply_to: string | null
          email_message_id: string | null
          email_references: string[]
          external_id: string | null
          id: string
          inquiry_id: string
          media: Json
          occurred_at: string
          sent_by: string | null
          status: string
          subject: string | null
          thread_key: string | null
        }
        Insert: {
          automatic?: boolean
          body: string
          channel: string
          counterpart: string
          counterpart_id?: string | null
          created_at?: string
          direction: string
          drafted_by?: string | null
          email_in_reply_to?: string | null
          email_message_id?: string | null
          email_references?: string[]
          external_id?: string | null
          id?: string
          inquiry_id: string
          media?: Json
          occurred_at?: string
          sent_by?: string | null
          status: string
          subject?: string | null
          thread_key?: string | null
        }
        Update: {
          automatic?: boolean
          body?: string
          channel?: string
          counterpart?: string
          counterpart_id?: string | null
          created_at?: string
          direction?: string
          drafted_by?: string | null
          email_in_reply_to?: string | null
          email_message_id?: string | null
          email_references?: string[]
          external_id?: string | null
          id?: string
          inquiry_id?: string
          media?: Json
          occurred_at?: string
          sent_by?: string | null
          status?: string
          subject?: string | null
          thread_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_counterpart_id_fkey"
            columns: ["counterpart_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      newsletter_signups: {
        Row: {
          confirmed_at: string | null
          consent_text: string
          email: string
          id: string
          list: string
          requested_at: string
          source_path: string
          token_expires_at: string
          token_hash: string
        }
        Insert: {
          confirmed_at?: string | null
          consent_text: string
          email: string
          id?: string
          list: string
          requested_at?: string
          source_path: string
          token_expires_at: string
          token_hash: string
        }
        Update: {
          confirmed_at?: string | null
          consent_text?: string
          email?: string
          id?: string
          list?: string
          requested_at?: string
          source_path?: string
          token_expires_at?: string
          token_hash?: string
        }
        Relationships: []
      }
      newsletters: {
        Row: {
          body_text: string | null
          campaign_requested_at: string | null
          content: Json
          created_at: string
          created_by: string | null
          failure: string | null
          html: string | null
          id: string
          inbox_text: string
          recipient_count: number | null
          resend_broadcast_id: string | null
          scheduled_at: string | null
          sending_at: string | null
          sent_at: string | null
          sent_by: string | null
          signature: string
          status: string
          subject: string
          tested_at: string | null
          tested_hash: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body_text?: string | null
          campaign_requested_at?: string | null
          content: Json
          created_at?: string
          created_by?: string | null
          failure?: string | null
          html?: string | null
          id?: string
          inbox_text?: string
          recipient_count?: number | null
          resend_broadcast_id?: string | null
          scheduled_at?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          signature?: string
          status?: string
          subject?: string
          tested_at?: string | null
          tested_hash?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body_text?: string | null
          campaign_requested_at?: string | null
          content?: Json
          created_at?: string
          created_by?: string | null
          failure?: string | null
          html?: string | null
          id?: string
          inbox_text?: string
          recipient_count?: number | null
          resend_broadcast_id?: string | null
          scheduled_at?: string | null
          sending_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          signature?: string
          status?: string
          subject?: string
          tested_at?: string | null
          tested_hash?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      offer_options: {
        Row: {
          created_at: string
          currency: string
          date_from: string | null
          date_to: string | null
          deposit_cents: number | null
          guide_price_cents: number | null
          id: string
          includes: Json
          is_accepted: boolean
          label: string
          notes: string | null
          offer_id: string
          party_size: number | null
          price_cents: number
          price_entry_id: string | null
          trip_days: number | null
        }
        Insert: {
          created_at?: string
          currency: string
          date_from?: string | null
          date_to?: string | null
          deposit_cents?: number | null
          guide_price_cents?: number | null
          id?: string
          includes?: Json
          is_accepted?: boolean
          label: string
          notes?: string | null
          offer_id: string
          party_size?: number | null
          price_cents: number
          price_entry_id?: string | null
          trip_days?: number | null
        }
        Update: {
          created_at?: string
          currency?: string
          date_from?: string | null
          date_to?: string | null
          deposit_cents?: number | null
          guide_price_cents?: number | null
          id?: string
          includes?: Json
          is_accepted?: boolean
          label?: string
          notes?: string | null
          offer_id?: string
          party_size?: number | null
          price_cents?: number
          price_entry_id?: string | null
          trip_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "offer_options_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_options_price_entry_id_fkey"
            columns: ["price_entry_id"]
            isOneToOne: false
            referencedRelation: "guide_price_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_requests: {
        Row: {
          anglers: number | null
          asked_at: string
          asked_by: string
          assignee_id: string
          budget: string | null
          closed_at: string | null
          closed_by: string | null
          deadline: string
          email_started_at: string
          email_state: string
          id: string
          inquiry_id: string
          ready_at: string | null
          ready_by: string | null
          sent_message_id: string | null
          stale_file_id: string | null
          state: string
          trip_dates: string | null
          wants: string | null
        }
        Insert: {
          anglers?: number | null
          asked_at?: string
          asked_by: string
          assignee_id: string
          budget?: string | null
          closed_at?: string | null
          closed_by?: string | null
          deadline: string
          email_started_at?: string
          email_state?: string
          id?: string
          inquiry_id: string
          ready_at?: string | null
          ready_by?: string | null
          sent_message_id?: string | null
          stale_file_id?: string | null
          state?: string
          trip_dates?: string | null
          wants?: string | null
        }
        Update: {
          anglers?: number | null
          asked_at?: string
          asked_by?: string
          assignee_id?: string
          budget?: string | null
          closed_at?: string | null
          closed_by?: string | null
          deadline?: string
          email_started_at?: string
          email_state?: string
          id?: string
          inquiry_id?: string
          ready_at?: string | null
          ready_by?: string | null
          sent_message_id?: string | null
          stale_file_id?: string | null
          state?: string
          trip_dates?: string | null
          wants?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offer_requests_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_requests_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
          {
            foreignKeyName: "offer_requests_sent_message_id_fkey"
            columns: ["sent_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_requests_stale_file_id_fkey"
            columns: ["stale_file_id"]
            isOneToOne: false
            referencedRelation: "client_offer_files"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          created_at: string
          created_by: string | null
          guide_id: string | null
          id: string
          inquiry_id: string
          location: string | null
          notes: string | null
          source_message_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id: string
          location?: string | null
          notes?: string | null
          source_message_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          guide_id?: string | null
          id?: string
          inquiry_id?: string
          location?: string | null
          notes?: string | null
          source_message_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offers_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
          {
            foreignKeyName: "offers_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          role: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          role?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      regions: {
        Row: {
          country_id: string
          created_at: string
          id: string
          intro: string | null
          name: string
          slug: string
          sort_order: number
          status: Database["public"]["Enums"]["publish_state"]
          updated_at: string
        }
        Insert: {
          country_id: string
          created_at?: string
          id?: string
          intro?: string | null
          name: string
          slug: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          updated_at?: string
        }
        Update: {
          country_id?: string
          created_at?: string
          id?: string
          intro?: string | null
          name?: string
          slug?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["publish_state"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "regions_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      request_guides: {
        Row: {
          asked_at: string
          decline_reason: string | null
          guide_currency: string | null
          guide_id: string
          guide_price_cents: number | null
          id: string
          note: string | null
          offer_eta: string | null
          request_id: string
          responded_at: string | null
          state: Database["public"]["Enums"]["assign_state"]
        }
        Insert: {
          asked_at?: string
          decline_reason?: string | null
          guide_currency?: string | null
          guide_id: string
          guide_price_cents?: number | null
          id?: string
          note?: string | null
          offer_eta?: string | null
          request_id: string
          responded_at?: string | null
          state?: Database["public"]["Enums"]["assign_state"]
        }
        Update: {
          asked_at?: string
          decline_reason?: string | null
          guide_currency?: string | null
          guide_id?: string
          guide_price_cents?: number | null
          id?: string
          note?: string | null
          offer_eta?: string | null
          request_id?: string
          responded_at?: string | null
          state?: Database["public"]["Enums"]["assign_state"]
        }
        Relationships: [
          {
            foreignKeyName: "request_guides_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_guides_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      requests: {
        Row: {
          accommodation: string | null
          agent_round: number | null
          agent_status: string | null
          assigned_at: string | null
          assigned_guide_id: string | null
          client_country: string | null
          client_email: string
          client_name: string
          client_phone: string | null
          country_id: string | null
          created_at: string
          dates_flexible: boolean
          email_thread_message_id: string | null
          expedition_id: string | null
          expedition_option_id: string | null
          id: string
          internal_notes: string | null
          last_contact_at: string | null
          legacy_inquiry_id: string | null
          legacy_status: string | null
          lost_reason: string | null
          message: string | null
          next_action: string | null
          party_size: number | null
          preferred_end: string | null
          preferred_start: string | null
          price_range: string | null
          priority: string | null
          reference: string
          requested_dates_raw: string[]
          stage_reached: string | null
          status: Database["public"]["Enums"]["req_state"]
          target_species: string | null
          updated_at: string
        }
        Insert: {
          accommodation?: string | null
          agent_round?: number | null
          agent_status?: string | null
          assigned_at?: string | null
          assigned_guide_id?: string | null
          client_country?: string | null
          client_email: string
          client_name: string
          client_phone?: string | null
          country_id?: string | null
          created_at?: string
          dates_flexible?: boolean
          email_thread_message_id?: string | null
          expedition_id?: string | null
          expedition_option_id?: string | null
          id?: string
          internal_notes?: string | null
          last_contact_at?: string | null
          legacy_inquiry_id?: string | null
          legacy_status?: string | null
          lost_reason?: string | null
          message?: string | null
          next_action?: string | null
          party_size?: number | null
          preferred_end?: string | null
          preferred_start?: string | null
          price_range?: string | null
          priority?: string | null
          reference?: string
          requested_dates_raw?: string[]
          stage_reached?: string | null
          status?: Database["public"]["Enums"]["req_state"]
          target_species?: string | null
          updated_at?: string
        }
        Update: {
          accommodation?: string | null
          agent_round?: number | null
          agent_status?: string | null
          assigned_at?: string | null
          assigned_guide_id?: string | null
          client_country?: string | null
          client_email?: string
          client_name?: string
          client_phone?: string | null
          country_id?: string | null
          created_at?: string
          dates_flexible?: boolean
          email_thread_message_id?: string | null
          expedition_id?: string | null
          expedition_option_id?: string | null
          id?: string
          internal_notes?: string | null
          last_contact_at?: string | null
          legacy_inquiry_id?: string | null
          legacy_status?: string | null
          lost_reason?: string | null
          message?: string | null
          next_action?: string | null
          party_size?: number | null
          preferred_end?: string | null
          preferred_start?: string | null
          price_range?: string | null
          priority?: string | null
          reference?: string
          requested_dates_raw?: string[]
          stage_reached?: string | null
          status?: Database["public"]["Enums"]["req_state"]
          target_species?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_assigned_guide_id_fkey"
            columns: ["assigned_guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_expedition_option_id_fkey"
            columns: ["expedition_option_id"]
            isOneToOne: false
            referencedRelation: "expedition_options"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          comment: string | null
          created_at: string | null
          experience_id: string | null
          id: string
          inquiry_id: string
          media_urls: Json | null
          overall_rating: number | null
          publish_consent: boolean
          publish_consent_at: string | null
          submitted_at: string | null
          token: string
          token_expires_at: string
          trip_description: string | null
          would_recommend: boolean | null
        }
        Insert: {
          comment?: string | null
          created_at?: string | null
          experience_id?: string | null
          id?: string
          inquiry_id: string
          media_urls?: Json | null
          overall_rating?: number | null
          publish_consent?: boolean
          publish_consent_at?: string | null
          submitted_at?: string | null
          token: string
          token_expires_at?: string
          trip_description?: string | null
          would_recommend?: boolean | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          experience_id?: string | null
          id?: string
          inquiry_id?: string
          media_urls?: Json | null
          overall_rating?: number | null
          publish_consent?: boolean
          publish_consent_at?: string | null
          submitted_at?: string | null
          token?: string
          token_expires_at?: string
          trip_description?: string | null
          would_recommend?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "reviews_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experience_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      site_pages: {
        Row: {
          id: string
          slug: string
          texts: Json
          updated_at: string
          updated_by: string | null
          visible: boolean
        }
        Insert: {
          id?: string
          slug: string
          texts: Json
          updated_at?: string
          updated_by?: string | null
          visible?: boolean
        }
        Update: {
          id?: string
          slug?: string
          texts?: Json
          updated_at?: string
          updated_by?: string | null
          visible?: boolean
        }
        Relationships: []
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
      species_windows: {
        Row: {
          cr_policy: string | null
          created_at: string
          expedition_id: string
          method_note: string | null
          peak_months: number[]
          season_months: number[]
          sort_order: number
          species: string
          typical_size_note: string | null
          updated_at: string
        }
        Insert: {
          cr_policy?: string | null
          created_at?: string
          expedition_id: string
          method_note?: string | null
          peak_months?: number[]
          season_months?: number[]
          sort_order?: number
          species: string
          typical_size_note?: string | null
          updated_at?: string
        }
        Update: {
          cr_policy?: string | null
          created_at?: string
          expedition_id?: string
          method_note?: string | null
          peak_months?: number[]
          season_months?: number[]
          sort_order?: number
          species?: string
          typical_size_note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "species_windows_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_fees: {
        Row: {
          balance_transaction_id: string
          charged_at: string
          created_at: string
          currency: string
          fee_cents: number
          inquiry_id: string | null
        }
        Insert: {
          balance_transaction_id: string
          charged_at: string
          created_at?: string
          currency: string
          fee_cents: number
          inquiry_id?: string | null
        }
        Update: {
          balance_transaction_id?: string
          charged_at?: string
          created_at?: string
          currency?: string
          fee_cents?: number
          inquiry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stripe_fees_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stripe_fees_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: true
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      testimonials: {
        Row: {
          author_country: string | null
          author_name: string
          consent_confirmed_at: string | null
          consent_note: string | null
          created_at: string
          id: string
          inquiry_id: string | null
          is_active: boolean
          photo_layout: string
          photo_url: string | null
          quote: string
          rating: number | null
          sort_order: number
          source: string
          source_url: string | null
          trip_country: string | null
          updated_at: string
        }
        Insert: {
          author_country?: string | null
          author_name: string
          consent_confirmed_at?: string | null
          consent_note?: string | null
          created_at?: string
          id?: string
          inquiry_id?: string | null
          is_active?: boolean
          photo_layout?: string
          photo_url?: string | null
          quote: string
          rating?: number | null
          sort_order?: number
          source: string
          source_url?: string | null
          trip_country?: string | null
          updated_at?: string
        }
        Update: {
          author_country?: string | null
          author_name?: string
          consent_confirmed_at?: string | null
          consent_note?: string | null
          created_at?: string
          id?: string
          inquiry_id?: string | null
          is_active?: boolean
          photo_layout?: string
          photo_url?: string | null
          quote?: string
          rating?: number | null
          sort_order?: number
          source?: string
          source_url?: string | null
          trip_country?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "testimonials_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "testimonials_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      trip_incidents: {
        Row: {
          guide_id: string | null
          id: string
          inquiry_id: string
          opened_at: string
          opened_by: string
          outcome: string | null
          resolved_at: string | null
          resolved_by: string | null
          what: string
        }
        Insert: {
          guide_id?: string | null
          id?: string
          inquiry_id: string
          opened_at?: string
          opened_by: string
          outcome?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          what: string
        }
        Update: {
          guide_id?: string | null
          id?: string
          inquiry_id?: string
          opened_at?: string
          opened_by?: string
          outcome?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_incidents_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_incidents_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_incidents_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      unmatched_messages: {
        Row: {
          content: string
          created_at: string
          from_identifier: string
          id: string
          matched_at: string | null
          matched_by: string | null
          matched_inquiry_id: string | null
          raw_payload: Json | null
          sender_name: string
          source: string
        }
        Insert: {
          content: string
          created_at?: string
          from_identifier: string
          id?: string
          matched_at?: string | null
          matched_by?: string | null
          matched_inquiry_id?: string | null
          raw_payload?: Json | null
          sender_name?: string
          source: string
        }
        Update: {
          content?: string
          created_at?: string
          from_identifier?: string
          id?: string
          matched_at?: string | null
          matched_by?: string | null
          matched_inquiry_id?: string | null
          raw_payload?: Json | null
          sender_name?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "unmatched_messages_matched_inquiry_id_fkey"
            columns: ["matched_inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unmatched_messages_matched_inquiry_id_fkey"
            columns: ["matched_inquiry_id"]
            isOneToOne: false
            referencedRelation: "inquiry_acquisition_channel"
            referencedColumns: ["inquiry_id"]
          },
        ]
      }
      waters: {
        Row: {
          access_type: string
          centroid_lat: number | null
          centroid_lng: number | null
          country_id: string
          created_at: string
          id: string
          internal_notes: string | null
          licence_authority: string | null
          name: string
          name_local: string | null
          region_id: string | null
          updated_at: string
          water_type: string | null
        }
        Insert: {
          access_type?: string
          centroid_lat?: number | null
          centroid_lng?: number | null
          country_id: string
          created_at?: string
          id?: string
          internal_notes?: string | null
          licence_authority?: string | null
          name: string
          name_local?: string | null
          region_id?: string | null
          updated_at?: string
          water_type?: string | null
        }
        Update: {
          access_type?: string
          centroid_lat?: number | null
          centroid_lng?: number | null
          country_id?: string
          created_at?: string
          id?: string
          internal_notes?: string | null
          licence_authority?: string | null
          name?: string
          name_local?: string | null
          region_id?: string | null
          updated_at?: string
          water_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "waters_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waters_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
        ]
      }
      web_events: {
        Row: {
          country: string | null
          created_at: string
          device: string | null
          event: string
          form_type: string | null
          id: number
          path: string
          referrer_host: string | null
          step: number | null
          utm_campaign: string | null
          utm_content: string | null
        }
        Insert: {
          country?: string | null
          created_at?: string
          device?: string | null
          event: string
          form_type?: string | null
          id?: number
          path: string
          referrer_host?: string | null
          step?: number | null
          utm_campaign?: string | null
          utm_content?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          device?: string | null
          event?: string
          form_type?: string | null
          id?: number
          path?: string
          referrer_host?: string | null
          step?: number | null
          utm_campaign?: string | null
          utm_content?: string | null
        }
        Relationships: []
      }
      yearly_goals: {
        Row: {
          ads_max_percent: number | null
          bookings_per_month: number | null
          earned_eur_cents: number | null
          updated_at: string
          updated_by: string
          year: number
        }
        Insert: {
          ads_max_percent?: number | null
          bookings_per_month?: number | null
          earned_eur_cents?: number | null
          updated_at?: string
          updated_by: string
          year: number
        }
        Update: {
          ads_max_percent?: number | null
          bookings_per_month?: number | null
          earned_eur_cents?: number | null
          updated_at?: string
          updated_by?: string
          year?: number
        }
        Relationships: []
      }
    }
    Views: {
      expedition_waters_public: {
        Row: {
          expedition_id: string | null
          is_primary: boolean | null
          months: number[] | null
          name: string | null
          name_local: string | null
          region_id: string | null
          water_id: string | null
          water_type: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expedition_waters_expedition_id_fkey"
            columns: ["expedition_id"]
            isOneToOne: false
            referencedRelation: "expeditions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waters_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
        ]
      }
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
      inquiry_acquisition_channel: {
        Row: {
          channel: string | null
          created_at: string | null
          first_referrer_host: string | null
          first_touch_at: string | null
          inquiry_id: string | null
          landing_path: string | null
          source: string | null
        }
        Insert: {
          channel?: never
          created_at?: string | null
          first_referrer_host?: string | null
          first_touch_at?: string | null
          inquiry_id?: string | null
          landing_path?: string | null
          source?: string | null
        }
        Update: {
          channel?: never
          created_at?: string | null
          first_referrer_host?: string | null
          first_touch_at?: string | null
          inquiry_id?: string | null
          landing_path?: string | null
          source?: string | null
        }
        Relationships: []
      }
      landing_sections_resolved: {
        Row: {
          background: string | null
          body: string | null
          created_at: string | null
          eyebrow: string | null
          form_texts: Json | null
          heading: string | null
          id: string | null
          items: Json | null
          page_id: string | null
          photos: Json | null
          position: number | null
          shared_section_id: string | null
          subtitle: string | null
          type: string | null
          updated_at: string | null
          visible: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "landing_sections_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "landing_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "landing_sections_shared_section_fkey"
            columns: ["shared_section_id", "type"]
            isOneToOne: false
            referencedRelation: "landing_shared_sections"
            referencedColumns: ["id", "type"]
          },
        ]
      }
      web_funnel_daily: {
        Row: {
          day: string | null
          form_opens: number | null
          form_submits: number | null
          page_views: number | null
          path: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: { Args: never; Returns: string }
      _postgis_scripts_pgsql_version: { Args: never; Returns: string }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      accept_guide_request_on_behalf: {
        Args: { p_admin_id: string; p_request_id: string }
        Returns: {
          outcome: string
          summary_updated: boolean
        }[]
      }
      add_conversation_messages: {
        Args: {
          p_actor: string
          p_channel: string
          p_inquiry_id: string
          p_known: string[]
          p_messages: Json
        }
        Returns: number
      }
      add_fixed_fee: {
        Args: { p_amount_cents: number; p_first_month: string; p_name: string }
        Returns: string
      }
      add_one_off_cost: {
        Args: { p_amount_cents: number; p_name: string; p_spent_on: string }
        Returns: string
      }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      after_trip_message_sent: {
        Args: {
          p_actor: string
          p_inquiry_id: string
          p_message_id: string
          p_with_link: boolean
        }
        Returns: boolean
      }
      allow_no_dates: {
        Args: { p_actor: string; p_inquiry_id: string }
        Returns: undefined
      }
      answer_guide_request: {
        Args: {
          p_alt_dates: string[]
          p_answer: string
          p_note: string
          p_timezone: string
          p_token_hash: string
        }
        Returns: {
          alt_dates: string[]
          answer: string
          answered_at: string
          note: string
          outcome: string
          request_id: string
          summary_updated: boolean
        }[]
      }
      answer_guide_request_for_guide: {
        Args: {
          p_answer: string
          p_guide_id: string
          p_inquiry_id: string
          p_note: string
        }
        Returns: {
          alt_dates: string[]
          answer: string
          answered_at: string
          note: string
          outcome: string
          request_id: string
          summary_updated: boolean
        }[]
      }
      archive_assign_conversation: {
        Args: {
          p_actor: string
          p_conversation_id: string
          p_guide_id: string
          p_inquiry_id: string
        }
        Returns: undefined
      }
      archive_copy_inquiry_emails: { Args: never; Returns: number }
      archive_import_list: {
        Args: { p_limit: number }
        Returns: {
          channel: string
          conversations: number
          created_at: string
          failures: string[]
          file_name: string
          id: string
          imported_by: string
          messages: number
          new_messages: number
          only_conversation_id: string
          only_guide_id: string
          only_inquiry_id: string
          present: number
          status: string
          unassigned: number
        }[]
      }
      archive_index_counts: {
        Args: { p_guide_id: string; p_model: string }
        Returns: {
          indexed: number
          total: number
        }[]
      }
      archive_index_pending: {
        Args: { p_limit: number; p_model: string }
        Returns: {
          conversation_id: string
        }[]
      }
      archive_index_save: {
        Args: {
          p_chunks: Json
          p_conversation_id: string
          p_documents: number
          p_keep: string[]
          p_messages: number
          p_model: string
        }
        Returns: number
      }
      archive_save_conversation: {
        Args: {
          p_channel: string
          p_conversation_id: string
          p_document: Json
          p_guide_id: string
          p_import_id: string
          p_in_file: number
          p_inquiry_id: string
          p_is_group: boolean
          p_known: Json
          p_match_key: string
          p_matched_by: string
          p_messages: Json
          p_participants: string[]
          p_title: string
        }
        Returns: {
          added: number
          conversation_id: string
        }[]
      }
      archive_search: {
        Args: {
          p_channel: string
          p_embedding: string
          p_guide_id: string
          p_inquiry_id: string
          p_limit: number
          p_model: string
        }
        Returns: {
          body: string
          channel: string
          chunk_id: string
          conversation_id: string
          document_id: string
          first_at: string
          guide_id: string
          inquiry_id: string
          last_at: string
          message_ids: string[]
          similarity: number
          title: string
        }[]
      }
      archive_shared_conversations: {
        Args: { p_channel: string; p_dedup_keys: string[] }
        Returns: {
          conversation_id: string
          shared: number
          title: string
        }[]
      }
      archive_skip_conversation: {
        Args: { p_actor: string; p_conversation_id: string }
        Returns: number
      }
      archive_unassigned: {
        Args: { p_limit: number; p_offset: number }
        Returns: {
          channel: string
          first_at: string
          id: string
          is_group: boolean
          last_at: string
          latest: Json
          message_count: number
          participants: string[]
          title: string
          total: number
        }[]
      }
      assign_guide: {
        Args: {
          p_actor: string
          p_assignment_no: number
          p_guide_id: string
          p_inquiry_id: string
        }
        Returns: undefined
      }
      begin_google_calendar_connect: {
        Args: {
          p_guide_id?: string
          p_link_token_hash?: string
          p_state_hash: string
        }
        Returns: {
          guide_id: string
          refusal: string
        }[]
      }
      calendar_connect_link_refusal: {
        Args: { p_token_hash: string }
        Returns: string
      }
      care_change_dates: {
        Args: {
          p_actor: string
          p_end: string
          p_from_end: string
          p_from_start: string
          p_inquiry_id: string
          p_start: string
        }
        Returns: boolean
      }
      care_confirm_dates: {
        Args: {
          p_actor: string
          p_end: string
          p_inquiry_id: string
          p_start: string
        }
        Returns: undefined
      }
      care_event: {
        Args: {
          p_actor: string
          p_inquiry_id: string
          p_payload: Json
          p_type: string
        }
        Returns: undefined
      }
      care_mark_done: {
        Args: { p_actor: string; p_contact: string; p_inquiry_id: string }
        Returns: undefined
      }
      change_fixed_fee: {
        Args: { p_amount_cents: number; p_id: string }
        Returns: undefined
      }
      check_offer_deadline: { Args: { p_deadline: string }; Returns: undefined }
      claim_inquiry_deposit_link: {
        Args: {
          p_inquiry_id: string
          p_link_id: string
          p_link_url: string
          p_previous?: string
        }
        Returns: {
          active_url: string
          won: boolean
        }[]
      }
      client_offer_field_pick: {
        Args: {
          p_actor: string
          p_field: string
          p_file_id: string
          p_inquiry_id: string
          p_option: number
          p_rev: number
        }
        Returns: undefined
      }
      client_offer_field_tick: {
        Args: {
          p_actor: string
          p_field: string
          p_file_id: string
          p_inquiry_id: string
          p_on: boolean
          p_rev: number
        }
        Returns: undefined
      }
      client_offer_field_type: {
        Args: {
          p_actor: string
          p_field: string
          p_file_id: string
          p_inquiry_id: string
          p_rev: number
          p_value: string
        }
        Returns: undefined
      }
      client_offer_file_add: {
        Args: {
          p_actor: string
          p_expected_file_id?: string
          p_inquiry_id: string
          p_mime_type: string
          p_name: string
          p_path: string
          p_size_bytes: number
        }
        Returns: string
      }
      client_offer_file_withdraw: {
        Args: { p_actor: string; p_file_id: string; p_inquiry_id: string }
        Returns: undefined
      }
      client_offer_mark: {
        Args: { p_actor: string; p_inquiry_id: string; p_on: boolean }
        Returns: undefined
      }
      client_offer_options_ok: { Args: { p_options: Json }; Returns: boolean }
      client_offer_publish: {
        Args: {
          p_actor: string
          p_file_id: string
          p_inquiry_id: string
          p_rev: number
        }
        Returns: string
      }
      client_offer_read_finish: {
        Args: {
          p_attempt: string
          p_fields?: Json
          p_file_id: string
          p_input_tokens?: number
          p_inquiry_id: string
          p_model?: string
          p_output_tokens?: number
          p_state: string
        }
        Returns: undefined
      }
      client_offer_read_start: {
        Args: { p_actor: string; p_file_id: string; p_inquiry_id: string }
        Returns: string
      }
      client_offer_read_values: { Args: { p_options: Json }; Returns: string[] }
      column_fill: {
        Args: { p_schema: string; p_table: string }
        Returns: {
          col: string
          filled: number
          pct: number
        }[]
      }
      connect_calendar_with_link: {
        Args: {
          p_ciphertext: string
          p_dates: string[]
          p_host: string
          p_provider: string
          p_token_hash: string
        }
        Returns: {
          busy_days: number
          guide_id: string
          refusal: string
        }[]
      }
      connect_google_calendar: {
        Args: {
          p_ciphertext: string
          p_dates: string[]
          p_guide_id: string
          p_link_id?: string
        }
        Returns: {
          busy_days: number
          previous_provider: string
          refusal: string
        }[]
      }
      conversation_text: { Args: { p_text: string }; Returns: string }
      create_guide_request: {
        Args: {
          p_admin_id: string
          p_channel: string
          p_guide_id: string
          p_inquiry_id: string
          p_token_hash: string
        }
        Returns: {
          request_id: string
          sent_at: string
          token_expires_at: string
        }[]
      }
      create_inquiry_from_panel: {
        Args: {
          p_actor: string
          p_channel?: string
          p_email?: string
          p_id: string
          p_instagram?: string
          p_internal_notes?: string
          p_message?: string
          p_messages?: Json
          p_name: string
          p_party_size?: number
          p_phone?: string
          p_received_at?: string
          p_requested_dates?: string[]
          p_trip_country?: string
        }
        Returns: boolean
      }
      create_offer_with_options: {
        Args: {
          p_created_by: string
          p_guide_id: string
          p_inquiry_id: string
          p_options: Json
          p_source_message_id: string
        }
        Returns: string
      }
      delete_push_subscription: {
        Args: { p_endpoint: string; p_user_id: string }
        Returns: boolean
      }
      disablelongtransactions: { Args: never; Returns: string }
      disconnect_calendar: {
        Args: { p_actor: string; p_guide_id: string }
        Returns: {
          busy_days_removed: number
          provider: string
        }[]
      }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      enablelongtransactions: { Args: never; Returns: string }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      find_client_inquiries: {
        Args: {
          p_emails?: string[]
          p_instagrams?: string[]
          p_names?: string[]
          p_phones?: string[]
          p_texts?: string[]
        }
        Returns: {
          by_email: boolean
          by_instagram: boolean
          by_phone: boolean
          inquiry_id: string
          name_match: string
          other_instagram: boolean
          shared_texts: number
        }[]
      }
      find_guide_request: {
        Args: { p_token_hash: string }
        Returns: {
          alt_dates: string[]
          answer: string
          answered_at: string
          first_opened_at: string
          guide_id: string
          inquiry_id: string
          note: string
          outcome: string
          request_id: string
          sent_at: string
          token_expires_at: string
        }[]
      }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      get_licenses_for_point: {
        Args: { lat: number; lng: number }
        Returns: {
          country: string
          currency: string
          license_id: string
          license_name: string
          price_from: number
          purchase_url: string
          season_end: string
          season_start: string
          species: string[]
          zone_id: string
          zone_name: string
        }[]
      }
      gettransactionid: { Args: never; Returns: unknown }
      guide_amount_lines_ok: {
        Args: { p_amount_cents: number; p_lines: Json }
        Returns: boolean
      }
      guide_area_create: {
        Args: {
          p_actor: string
          p_guide_id: string
          p_name: string
          p_shape: Json
        }
        Returns: string
      }
      guide_area_delete: {
        Args: {
          p_actor: string
          p_choice?: string
          p_guide_id: string
          p_id: string
          p_pinned?: string[]
          p_redate?: Json
          p_replace?: string[]
          p_version: number
        }
        Returns: string
      }
      guide_area_lock: {
        Args: {
          p_actor: string
          p_guide_id: string
          p_id: string
          p_version: number
        }
        Returns: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          guide_id: string
          id: string
          name: string
          shape: unknown
          updated_at: string
          updated_by: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "guide_areas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guide_area_rename: {
        Args: {
          p_actor: string
          p_guide_id: string
          p_id: string
          p_name: string
          p_version: number
        }
        Returns: string
      }
      guide_area_require_current: {
        Args: { p_area_id: string; p_guide_id: string }
        Returns: undefined
      }
      guide_area_reshape: {
        Args: {
          p_actor: string
          p_guide_id: string
          p_id: string
          p_shape: Json
          p_version: number
        }
        Returns: string
      }
      guide_area_write: {
        Args: {
          p_actor: string
          p_new: Database["public"]["Tables"]["guide_areas"]["Row"]
          p_old: Database["public"]["Tables"]["guide_areas"]["Row"]
        }
        Returns: string
      }
      guide_fact_run_finish: {
        Args: {
          p_cost_micros: number
          p_failure?: string
          p_id: string
          p_input_tokens: number
          p_model: string
          p_output_tokens: number
          p_proposals_written: number
          p_quotes_rejected: number
          p_status: string
        }
        Returns: undefined
      }
      guide_fact_run_start: {
        Args: { p_actor: string; p_guide_id: string }
        Returns: string
      }
      guide_field_add: {
        Args: {
          p_actor: string
          p_field_key: string
          p_guide_id: string
          p_value: Json
        }
        Returns: string
      }
      guide_field_confirm: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_field_correct: {
        Args: { p_actor: string; p_id: string; p_value: Json }
        Returns: string
      }
      guide_field_lock: {
        Args: { p_actor: string; p_id: string; p_states: string[] }
        Returns: {
          corrects_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          field_key: string
          guide_id: string
          id: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          value: Json
        }
        SetofOptions: {
          from: "*"
          to: "guide_field_values"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guide_field_propose: {
        Args: {
          p_actor?: string
          p_field_key: string
          p_guide_id: string
          p_source_kind: string
          p_source_quote?: string
          p_source_ref?: string
          p_value: Json
        }
        Returns: string
      }
      guide_field_reject: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_field_set_state: {
        Args: { p_actor: string; p_id: string; p_state: string }
        Returns: undefined
      }
      guide_field_withdraw: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_file_add: {
        Args: {
          p_actor: string
          p_guide_id: string
          p_mime_type: string
          p_name: string
          p_path: string
          p_size_bytes: number
        }
        Returns: string
      }
      guide_file_delete: {
        Args: { p_actor: string; p_file_id: string; p_guide_id: string }
        Returns: string
      }
      guide_file_set_proof: {
        Args: { p_actor: string; p_file_id: string; p_guide_id: string }
        Returns: string
      }
      guide_mail_candidates: {
        Args: { p_emails: string[] }
        Returns: {
          guide_id: string
          inquiry_id: string
        }[]
      }
      guide_photo_add: {
        Args: { p_actor: string; p_guide_id: string; p_url: string }
        Returns: string
      }
      guide_photo_delete: {
        Args: { p_actor: string; p_guide_id: string; p_photo_id: string }
        Returns: string
      }
      guide_price_entry_confirm: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_price_entry_correct: {
        Args: {
          p_actor: string
          p_area_id?: string
          p_currency: string
          p_days?: number
          p_id: string
          p_name: string
          p_prices: Json
          p_valid_from?: string
          p_valid_to?: string
        }
        Returns: string
      }
      guide_price_entry_insert: {
        Args: {
          p_actor: string
          p_entry: Database["public"]["Tables"]["guide_price_entries"]["Row"]
          p_prices: Json
        }
        Returns: string
      }
      guide_price_entry_lock: {
        Args: { p_actor: string; p_id: string; p_states: string[] }
        Returns: {
          area_id: string | null
          corrects_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          days: number
          decided_at: string | null
          decided_by: string | null
          guide_id: string
          id: string
          name: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          valid_from: string | null
          valid_to: string | null
        }
        SetofOptions: {
          from: "*"
          to: "guide_price_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guide_price_entry_prices_json: {
        Args: { p_entry_id: string }
        Returns: Json
      }
      guide_price_entry_propose: {
        Args: {
          p_actor?: string
          p_area_id?: string
          p_currency: string
          p_days?: number
          p_guide_id: string
          p_name: string
          p_prices: Json
          p_source_kind: string
          p_source_quote?: string
          p_source_ref?: string
          p_valid_from?: string
          p_valid_to?: string
        }
        Returns: string
      }
      guide_price_entry_reject: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_price_entry_save: {
        Args: {
          p_actor: string
          p_area_id?: string
          p_currency?: string
          p_days?: number
          p_guide_id: string
          p_id?: string
          p_name?: string
          p_prices?: Json
          p_redate?: Json
          p_replace?: string[]
          p_valid_from?: string
          p_valid_to?: string
        }
        Returns: string
      }
      guide_price_entry_set_state: {
        Args: { p_actor: string; p_id: string; p_state: string }
        Returns: undefined
      }
      guide_price_entry_withdraw: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      guide_profile_pages_set: {
        Args: { p_actor: string; p_guide_id: string; p_page_ids: string[] }
        Returns: boolean
      }
      guide_request_apply_answer: {
        Args: {
          p_alt_dates: string[]
          p_answer: string
          p_note: string
          p_req: Database["public"]["Tables"]["guide_requests"]["Row"]
          p_timezone: string
        }
        Returns: {
          alt_dates: string[]
          answer: string
          answered_at: string
          note: string
          outcome: string
          request_id: string
          summary_updated: boolean
        }[]
      }
      guide_request_refusal: {
        Args: {
          p_check_expiry: boolean
          p_req: Database["public"]["Tables"]["guide_requests"]["Row"]
        }
        Returns: string
      }
      import_license_zone: {
        Args: {
          p_country: string
          p_geojson: string
          p_name: string
          p_region: string
          p_river_system: string
          p_source_url?: string
        }
        Returns: string
      }
      incident_open: {
        Args: { p_actor: string; p_inquiry_id: string; p_what: string }
        Returns: string
      }
      incident_resolve: {
        Args: {
          p_actor: string
          p_incident_id: string
          p_inquiry_id: string
          p_outcome: string
        }
        Returns: undefined
      }
      inquiry_ai_begin: {
        Args: { p_inquiry_id: string; p_only_if_due?: boolean }
        Returns: {
          read_at: string
          run: number
        }[]
      }
      inquiry_ai_due: { Args: { p_limit: number }; Returns: string[] }
      inquiry_ai_is_due: { Args: { p_inquiry_id: string }; Returns: boolean }
      inquiry_delete: {
        Args: {
          p_actor: string
          p_inquiry_id: string
          p_link_off?: string
          p_name: string
        }
        Returns: Json
      }
      inquiry_delete_check: {
        Args: { p_inquiry_id: string }
        Returns: {
          groups: Json
          has_deposit: boolean
          other_inquiry: string
        }[]
      }
      is_panel_staff: { Args: never; Returns: boolean }
      issue_calendar_connect_link: {
        Args: { p_admin_id: string; p_guide_id: string; p_token_hash: string }
        Returns: {
          expires_at: string
          link_id: string
        }[]
      }
      issue_guide_invite: {
        Args: {
          p_admin_id: string
          p_email: string
          p_guide_id: string
          p_token_hash: string
        }
        Returns: string
      }
      landing_page_create: {
        Args: {
          p_actor: string
          p_copied_from?: string
          p_page: Json
          p_sections: Json
          p_waters: Json
        }
        Returns: string
      }
      landing_page_delete: {
        Args: { p_actor: string; p_id: string }
        Returns: boolean
      }
      location_create: {
        Args: { p_actor: string; p_name: string; p_parent_id?: string }
        Returns: string
      }
      location_fact_run_finish: {
        Args: {
          p_cost_micros: number
          p_failure?: string
          p_id: string
          p_input_tokens: number
          p_messages_found: number
          p_messages_read: number
          p_model?: string
          p_output_tokens: number
          p_proposals_dropped: number
          p_proposals_written: number
          p_status: string
        }
        Returns: undefined
      }
      location_fact_run_start: {
        Args: { p_actor: string; p_location_id: string }
        Returns: string
      }
      location_field_add: {
        Args: {
          p_actor: string
          p_field_key: string
          p_location_id: string
          p_value: Json
        }
        Returns: string
      }
      location_field_confirm: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      location_field_correct: {
        Args: { p_actor: string; p_id: string; p_value: Json }
        Returns: string
      }
      location_field_lock: {
        Args: { p_actor: string; p_id: string; p_states: string[] }
        Returns: {
          corrects_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          field_key: string
          id: string
          location_id: string
          source_kind: string
          source_quote: string | null
          source_ref: string | null
          state: string
          superseded_at: string | null
          value: Json
        }
        SetofOptions: {
          from: "*"
          to: "location_field_values"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      location_field_propose: {
        Args: {
          p_actor?: string
          p_field_key: string
          p_location_id: string
          p_source_quote: string
          p_source_ref: string
          p_value: Json
        }
        Returns: string
      }
      location_field_reject: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      location_field_set_state: {
        Args: { p_actor: string; p_id: string; p_state: string }
        Returns: undefined
      }
      location_field_withdraw: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      location_guides_set: {
        Args: {
          p_actor: string
          p_expected: string[]
          p_guide_ids: string[]
          p_location_id: string
        }
        Returns: undefined
      }
      location_hide: {
        Args: { p_actor: string; p_id: string; p_places?: string[] }
        Returns: undefined
      }
      location_require_actor: { Args: { p_actor: string }; Returns: undefined }
      location_require_visible: { Args: { p_id: string }; Returns: undefined }
      lock_client_offer: {
        Args: { p_actor: string; p_inquiry_id: string }
        Returns: boolean
      }
      lock_client_offer_field: {
        Args: {
          p_actor: string
          p_field: string
          p_file_id: string
          p_inquiry_id: string
          p_rev: number
        }
        Returns: {
          field: string
          file_id: string
          options: Json
          picked: number | null
          rev: number
          ticked_at: string | null
          ticked_by: string | null
          typed_at: string | null
          typed_by: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "client_offer_fields"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      lock_client_offer_file: {
        Args: { p_actor: string; p_file_id: string; p_inquiry_id: string }
        Returns: undefined
      }
      lock_offer_request: {
        Args: {
          p_actor: string
          p_inquiry_id: string
          p_request_id: string
          p_states: string[]
        }
        Returns: {
          anglers: number | null
          asked_at: string
          asked_by: string
          assignee_id: string
          budget: string | null
          closed_at: string | null
          closed_by: string | null
          deadline: string
          email_started_at: string
          email_state: string
          id: string
          inquiry_id: string
          ready_at: string | null
          ready_by: string | null
          sent_message_id: string | null
          stale_file_id: string | null
          state: string
          trip_dates: string | null
          wants: string | null
        }
        SetofOptions: {
          from: "*"
          to: "offer_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      lock_ready_trip: {
        Args: { p_actor: string; p_inquiry_id: string }
        Returns: {
          agent_round: number
          agent_status: string | null
          angler_country: string | null
          angler_email: string | null
          angler_instagram: string | null
          angler_name: string
          angler_phone: string | null
          assigned_at: string | null
          assigned_guide_id: string | null
          brief: Json | null
          created_at: string
          deal_currency: string
          deposit_amount: number | null
          deposit_amount_cents: number | null
          deposit_currency: string | null
          deposit_eur_rate: number | null
          deposit_eur_rate_at: string | null
          deposit_paid_at: string | null
          deposit_payment_link_id: string | null
          deposit_payment_link_url: string | null
          deposit_stripe_session_id: string | null
          email_thread_message_id: string | null
          email_thread_subject: string | null
          experience_page_id: string | null
          external_offer_sent: boolean
          fa_notes: string | null
          first_referrer_host: string | null
          first_touch_at: string | null
          gclid: string | null
          guide_acceptance: string | null
          guide_assignment_no: number
          guide_decline_reason: string | null
          guide_id: string | null
          guide_offer_eta: string | null
          guide_responded_at: string | null
          handed_over_at: string | null
          handed_over_by: string | null
          has_custom_offer: boolean
          id: string
          internal_commission_eur: number | null
          internal_deal_total_eur: number | null
          internal_notes: string | null
          landing_path: string | null
          last_contact_at: string | null
          lost_reason: string | null
          lost_reason_code: string | null
          message: string | null
          next_action: string | null
          offer_answers: Json
          offer_deposit_eur: number | null
          offer_inclusions: Json
          offer_license_heading: string | null
          offer_license_info: string | null
          offer_location: string | null
          offer_location_geojson: Json | null
          offer_location_lat: number | null
          offer_location_lng: number | null
          offer_location_zoom: number | null
          offer_notes: string | null
          offer_options: Json | null
          offer_photos: Json
          offer_questions: Json
          offer_refund_reason: string | null
          offer_schedule: Json
          offer_sent_at: string | null
          offer_token: string | null
          offer_token_expires_at: string | null
          offer_total_eur: number | null
          offer_trip_plan: string | null
          offer_what_to_bring: Json
          page_slug: string | null
          page_version: number | null
          party_size: number | null
          postponed_client_wrote_at: string | null
          postponed_from: string | null
          postponed_until: string | null
          priority: string | null
          qualified: string
          qualified_set_at: string | null
          qualified_set_by: string | null
          requested_dates: string[] | null
          selected_option: string | null
          selected_option_id: string | null
          source: string | null
          stage_reached: string
          status: string
          trip_country: string | null
          trip_id: string | null
          trip_length: string | null
          trip_type: string | null
          updated_at: string
          utm: Json | null
        }
        SetofOptions: {
          from: "*"
          to: "inquiries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      longtransactionsenabled: { Args: never; Returns: boolean }
      mark_inquiry_seen: {
        Args: { p_at: string; p_inquiry_id: string; p_user: string }
        Returns: undefined
      }
      mark_refund: {
        Args: {
          p_actor: string
          p_amount_cents: number
          p_inquiry_id: string
          p_refunded_on: string
        }
        Returns: string
      }
      name_words: { Args: { p_name: string }; Returns: string[] }
      newsletter_content_hash: {
        Args: {
          p_body_text: string
          p_html: string
          p_inbox_text: string
          p_subject: string
        }
        Returns: string
      }
      newsletter_delete_draft: {
        Args: { p_actor: string; p_id: string }
        Returns: boolean
      }
      offer_card_accept: {
        Args: { p_actor: string; p_inquiry_id: string; p_offer_id: string }
        Returns: boolean
      }
      offer_card_event: {
        Args: {
          p_actor: string
          p_inquiry_id: string
          p_payload: Json
          p_type: string
        }
        Returns: undefined
      }
      offer_card_option_json: {
        Args: { p_option: Database["public"]["Tables"]["offer_options"]["Row"] }
        Returns: Json
      }
      offer_card_save: {
        Args: {
          p_actor: string
          p_client_cents: number
          p_currency: string
          p_date_from?: string
          p_date_to?: string
          p_eur_rate: number
          p_expected_offer_id?: string
          p_guide_cents: number
          p_guide_id: string
          p_inquiry_id: string
          p_label: string
          p_link_switched_off?: string
          p_location?: string
          p_new: boolean
          p_party_size: number
          p_price_entry_id?: string
          p_trip_days: number
        }
        Returns: string
      }
      offer_request_add: {
        Args: {
          p_actor: string
          p_anglers?: number
          p_assignee: string
          p_budget?: string
          p_deadline: string
          p_inquiry_id: string
          p_trip_dates?: string
          p_wants?: string
        }
        Returns: string
      }
      offer_request_deadline: {
        Args: {
          p_actor: string
          p_deadline: string
          p_inquiry_id: string
          p_request_id: string
        }
        Returns: undefined
      }
      offer_request_email_again: {
        Args: { p_actor: string; p_inquiry_id: string; p_request_id: string }
        Returns: undefined
      }
      offer_request_email_done: {
        Args: { p_inquiry_id: string; p_request_id: string; p_sent: boolean }
        Returns: undefined
      }
      offer_request_mark_sent: {
        Args: { p_actor: string; p_inquiry_id: string; p_request_id: string }
        Returns: undefined
      }
      offer_request_ready: {
        Args: { p_actor: string; p_inquiry_id: string; p_request_id: string }
        Returns: undefined
      }
      offer_request_sent_with: {
        Args: {
          p_actor: string
          p_file_id: string
          p_inquiry_id: string
          p_message_id: string
        }
        Returns: boolean
      }
      offer_request_withdraw: {
        Args: { p_actor: string; p_inquiry_id: string; p_request_id: string }
        Returns: undefined
      }
      open_guide_request: {
        Args: { p_token_hash: string }
        Returns: {
          first_open: boolean
          outcome: string
          request_id: string
        }[]
      }
      phone_digits: { Args: { p_phone: string }; Returns: string }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: { Args: never; Returns: string }
      postgis_full_version: { Args: never; Returns: string }
      postgis_geos_version: { Args: never; Returns: string }
      postgis_lib_build_date: { Args: never; Returns: string }
      postgis_lib_revision: { Args: never; Returns: string }
      postgis_lib_version: { Args: never; Returns: string }
      postgis_libjson_version: { Args: never; Returns: string }
      postgis_liblwgeom_version: { Args: never; Returns: string }
      postgis_libprotobuf_version: { Args: never; Returns: string }
      postgis_libxml_version: { Args: never; Returns: string }
      postgis_proj_version: { Args: never; Returns: string }
      postgis_scripts_build_date: { Args: never; Returns: string }
      postgis_scripts_installed: { Args: never; Returns: string }
      postgis_scripts_released: { Args: never; Returns: string }
      postgis_svn_version: { Args: never; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: never; Returns: string }
      postgis_wagyu_version: { Args: never; Returns: string }
      record_calendar_sync: {
        Args: {
          p_connected_at: string
          p_dates: string[]
          p_error?: string
          p_guide_id: string
        }
        Returns: string
      }
      record_email: {
        Args: {
          p_body: string
          p_counterpart: string
          p_counterpart_id?: string
          p_direction: string
          p_external_id: string
          p_in_reply_to?: string
          p_inquiry_id: string
          p_message_id?: string
          p_references?: string[]
          p_sent_at?: string
          p_subject?: string
        }
        Returns: string
      }
      record_guide_request_reminder: {
        Args: { p_admin_id: string; p_request_id: string }
        Returns: {
          outcome: string
          reminded_at: string
        }[]
      }
      record_inbound_sms: {
        Args: {
          p_body: string
          p_counterpart: string
          p_counterpart_id?: string
          p_inquiry_id: string
          p_message_sid: string
        }
        Returns: string
      }
      record_payment_fee: {
        Args: {
          p_balance_transaction_id: string
          p_charged_at: string
          p_currency: string
          p_fee_cents: number
          p_inquiry_id: string
          p_stripe_session_id: string
        }
        Returns: boolean
      }
      record_stripe_refund: {
        Args: {
          p_amount_cents: number
          p_currency: string
          p_failed: boolean
          p_inquiry_id: string
          p_refunded_at: string
          p_source: string
          p_stripe_refund_id: string
          p_stripe_session_id: string
        }
        Returns: string
      }
      redeem_guide_invite: {
        Args: { p_token_hash: string; p_user_email: string; p_user_id: string }
        Returns: {
          bound_guide_id: string
          outcome: string
        }[]
      }
      remove_gone_push_subscriptions: {
        Args: { p_ids: string[] }
        Returns: number
      }
      replace_calendar_busy_days: {
        Args: { p_dates: string[]; p_guide_id: string }
        Returns: number
      }
      revoke_guide_invite: {
        Args: { p_admin_id: string; p_invite_id: string }
        Returns: boolean
      }
      same_person_name: { Args: { p_a: string; p_b: string }; Returns: boolean }
      save_push_subscription: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_id: string
        }
        Returns: string
      }
      search_trips_near: {
        Args: {
          filter_species?: string
          filter_technique?: string
          lat: number
          lng: number
          radius_km?: number
        }
        Returns: {
          currency: string
          distance_km: number
          guide_id: string
          guide_name: string
          location_name: string
          price_from: number
          species: string[]
          techniques: string[]
          trip_id: string
          trip_title: string
        }[]
      }
      set_guide_amount: {
        Args: {
          p_actor: string
          p_amount_cents: number
          p_assignment_no: number
          p_currency: string
          p_inquiry_id: string
          p_lines: Json
        }
        Returns: undefined
      }
      set_inquiry_email: {
        Args: { p_actor: string; p_email: string; p_inquiry_id: string }
        Returns: undefined
      }
      set_inquiry_requested_dates: {
        Args: { p_admin_id: string; p_dates: string[]; p_inquiry_id: string }
        Returns: boolean
      }
      slugify: { Args: { txt: string }; Returns: string }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      take_back_refund: {
        Args: { p_actor: string; p_refund_id: string }
        Returns: undefined
      }
      take_google_calendar_state: {
        Args: { p_state_hash: string }
        Returns: {
          entry: string
          guide_id: string
          link_id: string
          refusal: string
        }[]
      }
      unassign_guide_without_request: {
        Args: { p_admin_id: string; p_inquiry_id: string }
        Returns: string
      }
      unlockrows: { Args: { "": string }; Returns: number }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
      withdraw_guide_request: {
        Args: { p_admin_id: string; p_request_id: string }
        Returns: string
      }
      write_conversation_messages: {
        Args: {
          p_actor: string
          p_at: string
          p_channel: string
          p_inquiry_id: string
          p_messages: Json
        }
        Returns: number
      }
    }
    Enums: {
      assign_state: "pending" | "accepted" | "declined" | "withdrawn"
      guide_status: "pending" | "verified" | "active" | "suspended"
      media_entity: "country" | "region" | "expedition" | "guide"
      media_role: "hero" | "card" | "gallery" | "portrait"
      pricing_model: "flat_fee" | "commission"
      publish_state: "draft" | "published" | "archived"
      req_state:
        | "new"
        | "reviewing"
        | "guide_outreach"
        | "offer_sent"
        | "deposit_pending"
        | "confirmed"
        | "completed"
        | "lost"
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      assign_state: ["pending", "accepted", "declined", "withdrawn"],
      guide_status: ["pending", "verified", "active", "suspended"],
      media_entity: ["country", "region", "expedition", "guide"],
      media_role: ["hero", "card", "gallery", "portrait"],
      pricing_model: ["flat_fee", "commission"],
      publish_state: ["draft", "published", "archived"],
      req_state: [
        "new",
        "reviewing",
        "guide_outreach",
        "offer_sent",
        "deposit_pending",
        "confirmed",
        "completed",
        "lost",
      ],
    },
  },
} as const

